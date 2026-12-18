"""Synthèse vocale Google Cloud TTS avec horodatage par mot.

Deux modes, choisis d'après la voix :

- **Neural2 / WaveNet** (`synthesize_marks`) : méthode validée en S.3, une
  `<mark>` par mot et `enableTimePointing` (v1beta1). Horodatage exact, mais
  ces voix sont plates : intonation monotone sur une capsule de 80 s.
- **Chirp 3 HD** (`synthesize_sentences`) : voix bien plus expressive, mais
  sans `<mark>` ni timepoints (seules `<sub>`, `<p>`, `<s>`, `<say-as>` et
  `<phoneme>` sont acceptées). Chaque phrase est synthétisée à part : son début
  et sa fin, mesurés sur le signal, sont des ancres exactes ; les pauses
  internes détectées sont rattachées aux virgules, et les mots entre deux
  ancres sont interpolés au prorata des syllabes prononcées.

Mode Neural2 — reprend la méthode validée en S.3 (`spikes/s3_tts_align.py`) :
1. une `<mark name="i"/>` tous les `mark_every` mots AFFICHÉS (1 par défaut :
   l'interpolation « 1 mark tous les 4 mots » a échoué en S.3) ;
2. découpe en requêtes de 4 500 octets au plus, de préférence en fin de phrase ;
3. `v1beta1/text:synthesize` en LINEAR16 avec `enableTimePointing: ["SSML_MARK"]`
   (les timepoints n'existent pas en v1) ;
4. concaténation du PCM, décalage des timepoints, interpolation des mots sans mark ;
5. encodage MP3 mono par ffmpeg.

L'appelant (Trigger.dev) fournit les mots déjà convertis en fragments SSML
(`toSsmlUnits()` côté TypeScript : `<sub alias>` pour les sigles, nombres et
unités). Seule la balise `<sub alias="…">` est acceptée dans un fragment.

Authentification : ADC, c'est-à-dire le compte de service attaché au service
Cloud Run (aucune clé JSON). La doc officielle ne prévoit pas de clé API pour TTS.
"""
from __future__ import annotations

import base64
import difflib
import os
import re
import struct
import subprocess
import threading
import time
import unicodedata
from array import array
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field

import requests

ENDPOINT = "https://texttospeech.googleapis.com/v1beta1/text:synthesize"
# Chirp 3 HD : pas de timepoints, l'API v1 suffit.
ENDPOINT_V1 = "https://texttospeech.googleapis.com/v1/text:synthesize"
# Alignement forcé du mode paragraphe : reconnaissance synchrone avec horodatage des mots.
STT_ENDPOINT = "https://speech.googleapis.com/v1/speech:recognize"
MAX_REQUEST_BYTES = 5000  # limite officielle par requête (SSML compris)
SAFE_REQUEST_BYTES = 4500  # marge pour <speak></speak>
SAMPLE_RATE = 24000
FFMPEG_TIMEOUT_SEC = 120
RETRY_STATUSES = {429, 500, 502, 503, 504}

# Seuils de S.3 (spikes/RESULTS.md), recalculés à chaque synthèse.
THRESHOLDS = {"mark_coverage_pct_min": 98, "words_under_50ms_max": 2}

# Fragment autorisé : texte échappé (aucun < ni >) et balises <sub alias="…">…</sub>.
FRAGMENT_RE = re.compile(r'^(?:[^<>]|<sub alias="[^"<>]*">[^<>]*</sub>)*$')
SENTENCE_END_RE = re.compile(r"[.!?…]\W*$")
CLAUSE_END_RE = re.compile(r"[,;:]\W*$")
ALIAS_RE = re.compile(r'<sub alias="([^"]*)">[^<]*</sub>')
VOWEL_GROUP_RE = re.compile(r"[aeiouyàâäéèêëîïôöùûüÿœæ]+", re.IGNORECASE)

# Mode phrase par phrase (Chirp 3 HD).
FRAME_S = 0.01  # analyse d'énergie par trames de 10 ms
# Seuil bas (≈ -30 dB) : les fins douces (« -s », « -f », souffle) restent comptées comme parole.
SILENCE_RATIO = 0.03  # trame silencieuse : énergie RMS < 3 % du pic de la phrase
SILENCE_FLOOR = 120  # … et sous ce plancher absolu (bruit de fond du LINEAR16)
INNER_PAUSE_MIN_S = 0.09  # pause interne retenue comme ancre potentielle
LEAD_S = 0.04  # marge gardée avant l'attaque de la phrase
TAIL_S = 0.14  # marge gardée après sa dernière syllabe (décroissance des consonnes finales)
# Silence inséré entre deux phrases, en plus de TAIL_S + LEAD_S (≈ 0,40 s de pause perçue).
SENTENCE_GAP_S = 0.22
QUESTION_GAP_S = 0.30  # un peu plus après « ? » et « ! » (le temps de l'effet)
PARALLEL_REQUESTS = 4

# Mode paragraphe (Chirp 3 HD, défaut) : plusieurs phrases par requête, mots alignés par STT.
CHIRP_MODES = ("paragraph", "sentence")
PARAGRAPH_MAX_WORDS = 55  # ≈ 20 à 25 s de parole : intonation suivie, sous la limite STT d'1 min
STT_MAX_CLIP_S = 55.0  # au-delà, pas de reconnaissance synchrone : horodatage acoustique
ALIGN_MIN_MATCH = 0.7  # part minimale de mots retrouvés par STT, sinon horodatage acoustique
ALIGN_MODEL = "latest_long"
CONTIGUOUS_GAP_S = 0.25  # écart STT entre deux mots en deçà duquel la parole est jugée continue
# Abréviations suivies d'un point qui ne terminent pas la phrase (comparées en minuscules).
ABBREVIATIONS = frozenset(
    "m. mm. mme. mmes. mlle. mlles. dr. pr. me. st. ste. cf. ex. p. pp. vol. fig. chap. éd. env. "
    "art. n°. no. av. apr. j.-c. c.-à-d. resp. tél. min. max. approx.".split()
)
INITIAL_RE = re.compile(r"^[A-ZÀ-Ý]\.$")  # initiale : « J. Watson »


class TtsError(Exception):
    """Erreur de synthèse. `permanent` : la requête est en cause (→ 422), sinon 502."""

    def __init__(self, message: str, permanent: bool = False):
        super().__init__(message)
        self.permanent = permanent


@dataclass
class Unit:
    """Un mot affiché et son fragment SSML (sans mark)."""

    word: str
    ssml: str


@dataclass
class Chunk:
    ssml: str
    indexes: list[int] = field(default_factory=list)

    @property
    def bytes(self) -> int:
        return len(self.ssml.encode("utf-8"))


# ---------------------------------------------------------------------------
# Construction du SSML
# ---------------------------------------------------------------------------


def validate_units(units: list[Unit]) -> None:
    for i, u in enumerate(units):
        if not u.word.strip():
            raise TtsError(f"mot {i} vide", permanent=True)
        if not FRAGMENT_RE.match(u.ssml):
            raise TtsError(f"fragment SSML {i} refusé (seule <sub alias> est permise) : {u.ssml[:80]!r}", True)


def _piece(i: int, unit: Unit, mark_every: int) -> str:
    mark = f'<mark name="{i}"/>' if mark_every and i % mark_every == 0 else ""
    return f"{mark}{unit.ssml} "


def build_chunks(units: list[Unit], mark_every: int, safe_bytes: int = SAFE_REQUEST_BYTES) -> list[Chunk]:
    """Découpe en requêtes ≤ `safe_bytes`, en coupant en fin de phrase, sinon de proposition."""
    pieces = [(i, _piece(i, u, mark_every)) for i, u in enumerate(units)]
    overhead = len("<speak></speak>")
    chunks: list[list[tuple[int, str]]] = []
    cur: list[tuple[int, str]] = []
    cur_bytes = overhead
    for i, piece in pieces:
        size = len(piece.encode("utf-8"))
        if size + overhead > safe_bytes:
            raise TtsError(f"le mot {i} dépasse à lui seul {safe_bytes} octets", permanent=True)
        while cur and cur_bytes + size > safe_bytes:
            cut = _cut_index(cur, units)
            chunks.append(cur[: cut + 1])
            cur = cur[cut + 1 :]
            cur_bytes = overhead + sum(len(p.encode("utf-8")) for _, p in cur)
        cur.append((i, piece))
        cur_bytes += size
    if cur:
        chunks.append(cur)
    return [Chunk("<speak>" + "".join(p for _, p in c).strip() + "</speak>", [i for i, _ in c]) for c in chunks]


def _cut_index(cur: list[tuple[int, str]], units: list[Unit]) -> int:
    """Dernier mot du segment après lequel couper : fin de phrase > fin de proposition > dernier mot."""
    for pattern in (SENTENCE_END_RE, CLAUSE_END_RE):
        hits = [k for k, (i, _) in enumerate(cur) if pattern.search(units[i].word)]
        # Ne pas laisser un segment minuscule si la seule coupure est tout au début.
        if hits and hits[-1] >= len(cur) // 3:
            return hits[-1]
    return len(cur) - 1


def plain_ssml_bytes(units: list[Unit]) -> int:
    """Octets SSML sans les marks (pour mesurer leur surcoût éventuel)."""
    return len(("<speak>" + " ".join(u.ssml for u in units) + "</speak>").encode("utf-8"))


# ---------------------------------------------------------------------------
# Appels Google
# ---------------------------------------------------------------------------

_creds_lock = threading.Lock()
_creds = None
_project: str | None = None


def _auth_headers() -> dict[str, str]:
    """Jeton OAuth du compte de service attaché (ADC), rafraîchi si besoin."""
    global _creds, _project
    with _creds_lock:
        if _creds is None:
            import google.auth

            _creds, _project = google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
        if not _creds.valid:
            import google.auth.transport.requests

            _creds.refresh(google.auth.transport.requests.Request())
        headers = {"Authorization": f"Bearer {_creds.token}"}
        quota_project = getattr(_creds, "quota_project_id", None) or os.environ.get("GOOGLE_CLOUD_PROJECT") or _project
        if quota_project:
            headers["x-goog-user-project"] = quota_project
        return headers


def synthesize_request(body: dict, timeout: float = 120, endpoint: str = ENDPOINT) -> dict:
    """POST text:synthesize (v1beta1 par défaut), avec 2 nouveaux essais sur 429/5xx."""
    return _post_google(endpoint, body, timeout, "TTS")


def recognize_request(body: dict, timeout: float = 120) -> dict:
    """POST speech:recognize (Speech-to-Text v1, synchrone : 1 min d'audio au plus)."""
    return _post_google(STT_ENDPOINT, body, timeout, "STT")


def _post_google(endpoint: str, body: dict, timeout: float, label: str) -> dict:
    last = ""
    for attempt in range(3):
        try:
            headers = _auth_headers()
        except Exception as exc:  # google.auth : identifiants absents ou jeton non rafraîchi
            raise TtsError(f"authentification Google impossible : {type(exc).__name__}") from exc
        try:
            res = requests.post(endpoint, headers=headers, json=body, timeout=(10, timeout))
        except requests.RequestException as exc:
            last = f"{label} injoignable : {type(exc).__name__}"
        else:
            if res.status_code < 400:
                return res.json()
            last = f"{label} {res.status_code} : {res.text[:400]}"
            if res.status_code not in RETRY_STATUSES:
                raise TtsError(last, permanent=400 <= res.status_code < 500 and res.status_code not in (401, 403))
        time.sleep(1.5 * (attempt + 1))
    raise TtsError(last)


def pcm_of(wav: bytes) -> bytes:
    """Données PCM d'un WAV (bloc `data`), ou les octets tels quels s'il n'y a pas d'en-tête."""
    if wav[:4] != b"RIFF":
        return wav
    pos = 12
    while pos + 8 <= len(wav):
        chunk_id, size = wav[pos : pos + 4], struct.unpack("<I", wav[pos + 4 : pos + 8])[0]
        if chunk_id == b"data":
            return wav[pos + 8 : pos + 8 + size]
        pos += 8 + size + (size & 1)
    raise TtsError("réponse TTS sans bloc audio")


# ---------------------------------------------------------------------------
# Horodatage
# ---------------------------------------------------------------------------


def word_timings(words: list[str], marks: dict[int, float], total_s: float) -> list[dict]:
    """Début de chaque mot : mark exacte, sinon interpolation au prorata des caractères."""
    n = len(words)
    if n == 0:
        return []
    raw_anchors = sorted((i, t) for i, t in marks.items() if 0 <= i < n)
    if not raw_anchors or raw_anchors[0][0] != 0:
        raw_anchors.insert(0, (0, 0.0))
    raw_anchors.append((n, total_s))
    anchors: list[tuple[int, float]] = []
    prev_t = 0.0
    for idx, t in raw_anchors:
        clamped = max(prev_t, min(t, total_s))
        anchors.append((idx, clamped))
        prev_t = clamped
    starts = [0.0] * n
    for (a, ta), (b, tb) in zip(anchors, anchors[1:]):
        if b <= a:
            continue
        lens = [len(words[k]) + 1 for k in range(a, b)]
        tot, acc = sum(lens), 0
        for k in range(a, b):
            starts[k] = ta + (tb - ta) * acc / tot
            acc += lens[k - a]
    out = []
    for k in range(n):
        end = starts[k + 1] if k + 1 < n else total_s
        out.append(
            {
                "word": words[k],
                "start_ms": round(starts[k] * 1000),
                "end_ms": round(max(end, starts[k]) * 1000),
                "exact": k in marks,
            }
        )
    return out


def verdict(timings: list[dict], marks: dict[int, float], expected_marks: int) -> dict:
    """Critères objectifs de S.3 sur la synthèse réelle (hors écart de durée, qui exigerait une 2e synthèse)."""
    coverage = round(100 * len(marks) / expected_marks, 1) if expected_marks else 100.0
    ordered = [marks[i] for i in sorted(marks)]
    monotonic = all(x <= y for x, y in zip(ordered, ordered[1:]))
    under_50 = sum(1 for w in timings if w["end_ms"] - w["start_ms"] < 50)
    fails = []
    if coverage < THRESHOLDS["mark_coverage_pct_min"]:
        fails.append("marks manquantes")
    if not monotonic:
        fails.append("timestamps non monotones")
    if under_50 > THRESHOLDS["words_under_50ms_max"]:
        fails.append("mots de durée < 50 ms")
    return {
        "ok": not fails,
        "fails": fails,
        "mark_coverage_pct": coverage,
        "monotonic": monotonic,
        "words_under_50ms": under_50,
        "thresholds": THRESHOLDS,
    }


# ---------------------------------------------------------------------------
# Encodage
# ---------------------------------------------------------------------------


def encode_mp3(pcm: bytes, sample_rate: int, kbps: int) -> bytes:
    """PCM s16le mono → MP3 CBR mono (libmp3lame)."""
    cmd = [
        "ffmpeg", "-hide_banner", "-loglevel", "error",
        "-f", "s16le", "-ar", str(sample_rate), "-ac", "1", "-i", "pipe:0",
        "-codec:a", "libmp3lame", "-b:a", f"{kbps}k", "-ac", "1",
        "-f", "mp3", "pipe:1",
    ]  # fmt: skip
    try:
        proc = subprocess.run(cmd, input=pcm, capture_output=True, timeout=FFMPEG_TIMEOUT_SEC, check=False)
    except FileNotFoundError as exc:
        raise TtsError("ffmpeg absent de l'image") from exc
    except subprocess.TimeoutExpired as exc:
        raise TtsError("encodage MP3 trop long") from exc
    if proc.returncode != 0 or not proc.stdout:
        raise TtsError(f"échec de l'encodage MP3 : {proc.stderr.decode(errors='replace')[:300]}")
    return proc.stdout


# ---------------------------------------------------------------------------
# Point d'entrée
# ---------------------------------------------------------------------------


def is_chirp_voice(voice: str) -> bool:
    """Voix Chirp (3 HD) : pas de `<mark>`, horodatage par phrase."""
    return "-chirp" in voice.lower()


def synthesize(
    units: list[Unit],
    *,
    voice: str,
    language_code: str | None = None,
    speaking_rate: float = 1.0,
    mark_every: int = 1,
    sample_rate: int = SAMPLE_RATE,
    mp3_kbps: int = 64,
) -> dict:
    validate_units(units)
    if is_chirp_voice(voice):
        return synthesize_sentences(
            units,
            voice=voice,
            language_code=language_code,
            speaking_rate=speaking_rate,
            sample_rate=sample_rate,
            mp3_kbps=mp3_kbps,
        )
    return synthesize_marks(
        units,
        voice=voice,
        language_code=language_code,
        speaking_rate=speaking_rate,
        mark_every=mark_every,
        sample_rate=sample_rate,
        mp3_kbps=mp3_kbps,
    )


def synthesize_marks(
    units: list[Unit],
    *,
    voice: str,
    language_code: str | None = None,
    speaking_rate: float = 1.0,
    mark_every: int = 1,
    sample_rate: int = SAMPLE_RATE,
    mp3_kbps: int = 64,
) -> dict:
    """Neural2 / WaveNet : une `<mark>` tous les `mark_every` mots (méthode S.3)."""
    resolved_lang = language_code or "-".join(voice.split("-")[:2])
    chunks = build_chunks(units, mark_every)
    pcm_parts: list[bytes] = []
    marks: dict[int, float] = {}
    offset_s, latency_s = 0.0, 0.0
    for chunk in chunks:
        if chunk.bytes > MAX_REQUEST_BYTES:  # garde-fou : build_chunks vise SAFE_REQUEST_BYTES
            raise TtsError(f"requête de {chunk.bytes} octets > {MAX_REQUEST_BYTES}", permanent=True)
        body = {
            "input": {"ssml": chunk.ssml},
            "voice": {"languageCode": resolved_lang, "name": voice},
            "audioConfig": {
                "audioEncoding": "LINEAR16",
                "sampleRateHertz": sample_rate,
                "speakingRate": speaking_rate,
            },
        }
        if mark_every:
            body["enableTimePointing"] = ["SSML_MARK"]
        t0 = time.monotonic()
        res = synthesize_request(body)
        latency_s += time.monotonic() - t0
        if not res.get("audioContent"):
            raise TtsError("réponse TTS sans audioContent")
        pcm = pcm_of(base64.b64decode(res["audioContent"]))
        allowed = set(chunk.indexes)
        for tp in res.get("timepoints", []) or []:
            try:
                idx = int(tp["markName"])
            except (KeyError, ValueError):
                continue
            if idx in allowed:
                marks[idx] = offset_s + float(tp.get("timeSeconds", 0.0))
        pcm_parts.append(pcm)
        offset_s += len(pcm) / 2 / sample_rate

    pcm_all = b"".join(pcm_parts)
    total_s = len(pcm_all) / 2 / sample_rate
    timings = word_timings([u.word for u in units], marks, total_s)
    expected = len(range(0, len(units), mark_every)) if mark_every else 0
    mp3 = encode_mp3(pcm_all, sample_rate, mp3_kbps)
    ssml_bytes = [c.bytes for c in chunks]
    return {
        "voice": voice,
        "mime_type": "audio/mpeg",
        "duration_ms": round(total_s * 1000),
        "bytes": len(mp3),
        "audio_base64": base64.b64encode(mp3).decode("ascii"),
        "word_timings": timings,
        "requests": len(chunks),
        "ssml_bytes_per_request": ssml_bytes,
        # Estimation des caractères facturés : SSML envoyé, marks comprises (prudent).
        "billable_chars": sum(ssml_bytes),
        "billable_chars_without_marks": plain_ssml_bytes(units),
        "latency_ms": round(latency_s * 1000),
        "verdict": verdict(timings, marks, expected) if mark_every else None,
    }


# ---------------------------------------------------------------------------
# Mode phrase par phrase (Chirp 3 HD)
# ---------------------------------------------------------------------------


def ends_sentence(units: list[Unit], i: int) -> bool:
    """Vraie fin de phrase : ponctuation finale, hors abréviation et hors suite en minuscule.

    Couper au mauvais endroit casse l'intonation (chaque requête Chirp repart à zéro)
    et insère un silence au milieu d'une phrase : « M. Dupont », « cf. la figure »,
    « Sauf que… tout change », « « Pourquoi ? » demande-t-il ».
    """
    if _is_opening(units[i].word):
        return False  # « « » ouvre la phrase suivante, il ne termine rien
    if i < len(units) - 1 and not _has_alnum(units[i + 1].word) and not _is_opening(units[i + 1].word):
        return False  # ponctuation détachée qui suit (« ? », « » ») : la décision lui revient
    # Mot porteur, en remontant la ponctuation détachée : « Pourquoi ? » → « Pourquoi ».
    k, text = i, units[i].word
    while k > 0 and not _has_alnum(units[k].word):
        k -= 1
        text = units[k].word + " " + text
    if not SENTENCE_END_RE.search(text):
        return False
    if i == len(units) - 1:
        return True
    bare = units[k].word.lstrip("«“\"'(").rstrip("»”\"')")
    if bare.lower() in ABBREVIATIONS or INITIAL_RE.match(bare):
        return False
    nxt = units[i + 1].word.lstrip("«“\"'(—–- ")
    return not (nxt[:1].isalpha() and nxt[:1].islower())


def _has_alnum(word: str) -> bool:
    return any(c.isalnum() for c in word)


def _is_opening(word: str) -> bool:
    return not _has_alnum(word) and word.startswith(("«", "“", "‘", "("))


def sentence_groups(units: list[Unit], safe_bytes: int = SAFE_REQUEST_BYTES) -> list[list[int]]:
    """Index des mots de chaque phrase ; une phrase trop longue est recoupée (proposition, puis mot)."""
    groups: list[list[int]] = []
    cur: list[int] = []
    for i, u in enumerate(units):
        cur.append(i)
        if ends_sentence(units, i) or i == len(units) - 1:
            groups.append(cur)
            cur = []
    out: list[list[int]] = []
    for g in groups:
        sub = [units[i] for i in g]
        if len(("<speak>" + " ".join(u.ssml for u in sub) + "</speak>").encode("utf-8")) <= safe_bytes:
            out.append(g)
            continue
        for chunk in build_chunks(sub, 0, safe_bytes):
            out.append([g[k] for k in chunk.indexes])
    return out


def spoken_form(unit: Unit) -> str:
    """Texte réellement prononcé : alias des `<sub>`, sinon le fragment sans balise."""
    text = ALIAS_RE.sub(lambda m: f" {m.group(1)} ", unit.ssml)
    return re.sub(r"<[^>]+>", " ", text).replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")


def syllables(text: str) -> float:
    """Poids de durée d'un mot : groupes de voyelles (≈ syllabes), chiffres comptés à part."""
    n = len(VOWEL_GROUP_RE.findall(text)) + 1.2 * len(re.findall(r"\d", text))
    return max(1.0, float(n))


def frame_energies(pcm: bytes, sample_rate: int) -> list[float]:
    """RMS de chaque trame de 10 ms (sous-échantillonnée ×3 : l'énergie suffit)."""
    samples = array("h")
    samples.frombytes(pcm[: len(pcm) - (len(pcm) % 2)])
    if struct.pack("=h", 1) != struct.pack("<h", 1):  # LINEAR16 est little-endian
        samples.byteswap()
    step = max(1, int(sample_rate * FRAME_S))
    out = []
    for start in range(0, len(samples), step):
        frame = samples[start : start + step : 3]
        out.append((sum(v * v for v in frame) / max(1, len(frame))) ** 0.5)
    return out


@dataclass
class SpeechBounds:
    start_s: float
    end_s: float
    pauses: list[tuple[float, float]]  # pauses internes (début, fin), en s depuis le début du clip
    found: bool


def speech_bounds(pcm: bytes, sample_rate: int) -> SpeechBounds:
    """Attaque, fin de parole et pauses internes d'un clip mono 16 bits."""
    energies = frame_energies(pcm, sample_rate)
    total = len(pcm) / 2 / sample_rate
    if not energies:
        return SpeechBounds(0.0, total, [], False)
    threshold = max(SILENCE_FLOOR, SILENCE_RATIO * max(energies))
    voiced = [e >= threshold for e in energies]
    if not any(voiced):
        return SpeechBounds(0.0, total, [], False)
    first = voiced.index(True)
    last = len(voiced) - 1 - voiced[::-1].index(True)
    pauses: list[tuple[float, float]] = []
    run_start = None
    for k in range(first, last + 1):
        if not voiced[k]:
            run_start = k if run_start is None else run_start
        elif run_start is not None:
            if (k - run_start) * FRAME_S >= INNER_PAUSE_MIN_S:
                pauses.append((run_start * FRAME_S, k * FRAME_S))
            run_start = None
    return SpeechBounds(first * FRAME_S, min(total, (last + 1) * FRAME_S), pauses, True)


def _match_pauses(
    candidates: list[int], naive: dict[int, float], pauses: list[tuple[float, float]], span: float
) -> dict[int, tuple[float, float]]:
    """Rattache les pauses détectées aux fins de proposition (ordre conservé, plus proche d'abord)."""
    if not candidates or not pauses:
        return {}
    tolerance = max(0.6, 0.35 * span)
    pairs = sorted(
        ((abs((p[0] + p[1]) / 2 - naive[c]), c, p) for c in candidates for p in pauses),
        key=lambda x: x[0],
    )
    chosen: dict[int, tuple[float, float]] = {}
    for dist, c, p in pairs:
        if dist > tolerance or c in chosen or p in chosen.values():
            continue
        # Monotonie : une fin de proposition plus tardive doit tomber sur une pause plus tardive.
        if all((c2 < c) == (p2[0] < p[0]) for c2, p2 in chosen.items()):
            chosen[c] = p
    return chosen


def sentence_word_timings(words: list[Unit], bounds: SpeechBounds) -> list[tuple[float, float, bool]]:
    """(début, fin, exact) de chaque mot d'une phrase, en s depuis le début du clip."""
    n = len(words)
    start, end = bounds.start_s, max(bounds.end_s, bounds.start_s + 0.05 * n)
    weights = [syllables(spoken_form(w)) for w in words]
    # Fins de proposition (hors dernier mot) : pause probable, pondérée dans l'estimation naïve.
    candidates = [
        k
        for k in range(n - 1)
        if CLAUSE_END_RE.search(words[k].word)
        or SENTENCE_END_RE.search(words[k].word)  # fin de phrase interne (mode paragraphe)
        or words[k].word.endswith(("—", "–"))
    ]
    pause_weight = 1.0
    total_w = sum(weights) + pause_weight * len(candidates)
    naive: dict[int, float] = {}
    acc = 0.0
    for k in range(n):
        acc += weights[k]
        if k in candidates:
            naive[k] = start + (end - start) * (acc + pause_weight / 2) / total_w
            acc += pause_weight
    matched = _match_pauses(candidates, naive, bounds.pauses, end - start)

    # Ancres : (index du mot qui commence, instant), plus les fins de mots qui précèdent une pause.
    anchors: list[tuple[int, float]] = [(0, start)]
    word_end_override: dict[int, float] = {}
    for k in sorted(matched):
        p_start, p_end = matched[k]
        word_end_override[k] = p_start
        anchors.append((k + 1, p_end))
    anchors.append((n, end))

    starts = [0.0] * n
    ends = [0.0] * n
    for (a, ta), (b, tb) in zip(anchors, anchors[1:]):
        seg_end = word_end_override.get(b - 1, tb)
        w = weights[a:b]
        tot = sum(w) or 1.0
        t = ta
        for k in range(a, b):
            starts[k] = t
            t += (seg_end - ta) * weights[k] / tot
            ends[k] = t
    exact = {a for a, _ in anchors if a < n}
    return [(starts[k], max(ends[k], starts[k]), k in exact) for k in range(n)]


def _sentence_gap(last_word: str, is_last: bool) -> float:
    if is_last:
        return 0.0
    # last_word peut finir par de la ponctuation détachée : « Pourquoi ? » ».
    return QUESTION_GAP_S if re.search(r"[?!]\W*$", last_word) else SENTENCE_GAP_S


def paragraph_groups(units: list[Unit], max_words: int = PARAGRAPH_MAX_WORDS) -> list[list[int]]:
    """Phrases consécutives regroupées (≤ max_words mots et ≤ SAFE_REQUEST_BYTES) : une requête chacune.

    Chirp enchaîne alors les phrases avec une intonation suivie (une question et
    sa réponse, un contraste) au lieu de repartir à zéro à chaque phrase.
    """
    out: list[list[int]] = []
    cur: list[int] = []
    for g in sentence_groups(units):
        merged = cur + g
        size = len(("<speak>" + " ".join(units[i].ssml for i in merged) + "</speak>").encode("utf-8"))
        if cur and (len(merged) > max_words or size > SAFE_REQUEST_BYTES):
            out.append(cur)
            merged = g
        cur = merged
    if cur:
        out.append(cur)
    return out


# --- Alignement forcé (Speech-to-Text) --------------------------------------


def norm_tokens(text: str) -> list[str]:
    """Jetons comparables : minuscules, sans accents, coupés aux apostrophes, tirets et espaces."""
    text = unicodedata.normalize("NFD", text.lower().replace("’", "'"))
    text = "".join(c for c in text if not unicodedata.combining(c))
    return re.findall(r"[0-9]+|[^\W\d_]+", text)


def _seconds(value) -> float:
    """Durée protobuf JSON (« 1.300s ») ou objet {seconds, nanos}."""
    if isinstance(value, dict):
        return float(value.get("seconds", 0)) + float(value.get("nanos", 0)) / 1e9
    return float(str(value or "0").rstrip("s") or 0)


def recognize_words(pcm: bytes, sample_rate: int, language_code: str, phrases: list[str]) -> list[tuple[str, float, float]]:
    """Mots reconnus dans un clip LINEAR16, avec début et fin (s depuis le début du clip)."""
    config: dict = {
        "encoding": "LINEAR16",
        "sampleRateHertz": sample_rate,
        "languageCode": language_code,
        "enableWordTimeOffsets": True,
        "enableAutomaticPunctuation": False,
        "model": os.environ.get("TTS_ALIGN_MODEL", ALIGN_MODEL),
    }
    if phrases:  # le texte est connu : on oriente la reconnaissance (sigles prononcés, termes du cours)
        config["speechContexts"] = [{"phrases": phrases[:500]}]
    res = recognize_request({"config": config, "audio": {"content": base64.b64encode(pcm).decode("ascii")}})
    words: list[tuple[str, float, float]] = []
    for result in res.get("results", []):
        alts = result.get("alternatives") or []
        for w in alts[0].get("words", []) if alts else []:
            words.append((w.get("word", ""), _seconds(w.get("startTime")), _seconds(w.get("endTime"))))
    return words


def align_words(words: list[Unit], recognized: list[tuple[str, float, float]]) -> list[tuple[float, float] | None]:
    """(début, fin) de chaque mot affiché retrouvé dans la reconnaissance, None sinon.

    Le texte prononcé est connu : on aligne ses jetons sur ceux reconnus (difflib),
    en acceptant les quasi-homonymes (« pé » / « p ») quand les deux côtés ont autant
    de jetons à cet endroit.
    """
    ours: list[tuple[str, int]] = [(t, wi) for wi, w in enumerate(words) for t in norm_tokens(spoken_form(w))]
    theirs: list[tuple[str, float, float]] = []
    for text, start, end in recognized:
        toks = norm_tokens(text)
        if not toks:
            continue
        # Un mot reconnu coupé en plusieurs jetons (« l'atp ») : durée répartie selon la longueur.
        total = sum(len(t) for t in toks)
        t = start
        for tok in toks:
            dt = (end - start) * len(tok) / total
            theirs.append((tok, t, t + dt))
            t += dt
    pairs: list[tuple[int, int]] = []
    sm = difflib.SequenceMatcher(None, [t for t, _ in ours], [t for t, *_ in theirs], autojunk=False)
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            pairs.extend(zip(range(i1, i2), range(j1, j2)))
        elif tag == "replace" and i2 - i1 == j2 - j1:
            for a, b in zip(range(i1, i2), range(j1, j2)):
                if difflib.SequenceMatcher(None, ours[a][0], theirs[b][0]).ratio() >= 0.5:
                    pairs.append((a, b))
        elif tag == "replace" and len({ours[a][1] for a in range(i1, i2)}) == 1:
            # Découpe différente d'un même mot (« l a té pé » / « la té p ») : tout lui revient.
            pairs.extend((i1, b) for b in range(j1, j2))
    spans: list[tuple[float, float] | None] = [None] * len(words)
    for a, b in pairs:
        wi = ours[a][1]
        _, ts, te = theirs[b]
        cur = spans[wi]
        spans[wi] = (ts, te) if cur is None else (min(cur[0], ts), max(cur[1], te))
    return spans


def stt_word_timings(
    words: list[Unit], spans: list[tuple[float, float] | None], bounds: SpeechBounds
) -> list[tuple[float, float, bool]]:
    """(début, fin, exact) : mots retrouvés = ancres ; les autres, interpolés entre elles par syllabes."""
    n = len(words)
    weights = [syllables(spoken_form(w)) for w in words]
    out: list[tuple[float, float, bool]] = [(0.0, 0.0, False)] * n
    floor = bounds.start_s
    k = 0
    while k < n:
        span = spans[k]
        if span is not None:
            start = max(span[0], floor)
            end = span[1]
            nxt = spans[k + 1] if k + 1 < n else None
            if nxt is not None and 0 <= nxt[0] - end < CONTIGUOUS_GAP_S:
                end = nxt[0]  # parole continue : le mot court jusqu'au suivant (karaoké sans trou)
            end = max(end, start + 0.05)
            out[k] = (start, end, True)
            floor = start
            k += 1
            continue
        j = k
        while j < n and spans[j] is None:
            j += 1
        seg_start = out[k - 1][1] if k > 0 else bounds.start_s
        seg_end = spans[j][0] if j < n else bounds.end_s
        seg_end = max(seg_end, seg_start + 0.05 * (j - k))
        tot = sum(weights[k:j]) or 1.0
        t = seg_start
        for m in range(k, j):
            dt = (seg_end - seg_start) * weights[m] / tot
            out[m] = (t, t + dt, False)
            t += dt
        floor = max(floor, out[j - 1][0])
        k = j
    return out


def _sentence_gap(last_word: str, is_last: bool) -> float:
    if is_last:
        return 0.0
    # last_word peut finir par de la ponctuation détachée : « Pourquoi ? » ».
    return QUESTION_GAP_S if re.search(r"[?!]\W*$", last_word) else SENTENCE_GAP_S


def chirp_mode() -> str:
    mode = os.environ.get("TTS_CHIRP_MODE", "paragraph").strip().lower()
    return mode if mode in CHIRP_MODES else "paragraph"


def synthesize_sentences(
    units: list[Unit],
    *,
    voice: str,
    language_code: str | None = None,
    speaking_rate: float = 1.0,
    sample_rate: int = SAMPLE_RATE,
    mp3_kbps: int = 64,
    mode: str | None = None,
) -> dict:
    """Chirp 3 HD, deux découpes (`TTS_CHIRP_MODE`) :

    - `paragraph` (défaut) : plusieurs phrases par requête ; chaque mot est daté par
      alignement forcé (Speech-to-Text sur l'audio produit). Si la reconnaissance
      échoue ou retrouve moins de ALIGN_MIN_MATCH des mots d'un groupe, ce groupe est
      daté par ancres acoustiques (pauses mesurées, fins de phrase comprises).
    - `sentence` : une requête par phrase, ancres acoustiques seules (sans STT).
    """
    mode = mode or chirp_mode()
    resolved_lang = language_code or "-".join(voice.split("-")[:2])
    groups = paragraph_groups(units) if mode == "paragraph" else sentence_groups(units)
    ssml_per_group = ["<speak>" + " ".join(units[i].ssml for i in g) + "</speak>" for g in groups]

    def request(ssml: str) -> tuple[bytes, float]:
        audio_config: dict = {"audioEncoding": "LINEAR16", "sampleRateHertz": sample_rate}
        if abs(speaking_rate - 1.0) > 1e-6:
            audio_config["speakingRate"] = speaking_rate
        body = {
            "input": {"ssml": ssml},
            "voice": {"languageCode": resolved_lang, "name": voice},
            "audioConfig": audio_config,
        }
        t0 = time.monotonic()
        res = synthesize_request(body, endpoint=ENDPOINT_V1)
        latency = time.monotonic() - t0
        if not res.get("audioContent"):
            raise TtsError("réponse TTS sans audioContent")
        return pcm_of(base64.b64decode(res["audioContent"])), latency

    bytes_per_s = 2 * sample_rate
    align_errors: list[str] = []
    align_billed_s = 0.0

    def align(job: tuple[list[int], bytes]) -> list[tuple[float, float] | None] | None:
        g, pcm = job
        if len(pcm) / bytes_per_s > STT_MAX_CLIP_S:
            return None
        words = [units[i] for i in g]
        phrases = sorted({spoken_form(w).strip() for w in words if "<sub" in w.ssml})
        try:
            return align_words(words, recognize_words(pcm, sample_rate, resolved_lang, phrases))
        except TtsError as exc:  # STT indisponible (API non activée, droits, quota) : repli acoustique
            align_errors.append(str(exc)[:200])
            return None

    with ThreadPoolExecutor(max_workers=PARALLEL_REQUESTS) as pool:
        results = list(pool.map(request, ssml_per_group))
        if mode == "paragraph":
            all_spans = list(pool.map(align, [(g, pcm) for g, (pcm, _) in zip(groups, results)]))
            # Facturé à la seconde entamée, par requête envoyée.
            align_billed_s = float(
                sum(-(-len(pcm) // bytes_per_s) for (pcm, _), sp in zip(results, all_spans) if sp is not None)
            )
        else:
            all_spans = [None] * len(groups)

    pcm_parts: list[bytes] = []
    timings: list[dict] = []
    offset_s = 0.0
    found = 0
    stt_groups = 0
    matched_words = 0
    for gi, (g, (pcm, _), spans) in enumerate(zip(groups, results, all_spans)):
        bounds = speech_bounds(pcm, sample_rate)
        found += bounds.found
        clip_total = len(pcm) / bytes_per_s
        cut_start = max(0.0, bounds.start_s - LEAD_S)
        cut_end = min(clip_total, bounds.end_s + TAIL_S)
        a, b = int(cut_start * sample_rate) * 2, int(cut_end * sample_rate) * 2
        clip = pcm[a:b]
        words = [units[i] for i in g]
        hits = sum(s is not None for s in spans) if spans else 0
        if spans and hits >= ALIGN_MIN_MATCH * len(words):
            per_word = stt_word_timings(words, spans, bounds)
            stt_groups += 1
            matched_words += hits
        else:
            per_word = sentence_word_timings(words, bounds)
        for unit, (ws, we, ex) in zip(words, per_word):
            ws, we = min(max(ws, cut_start), cut_end), min(max(we, cut_start), cut_end)
            timings.append(
                {
                    "word": unit.word,
                    "start_ms": round((offset_s + ws - cut_start) * 1000),
                    "end_ms": round((offset_s + we - cut_start) * 1000),
                    "exact": ex,
                }
            )
        gap = _sentence_gap(" ".join(w.word for w in words[-3:]), gi == len(groups) - 1)
        pcm_parts.append(clip + b"\x00\x00" * int(gap * sample_rate))
        offset_s += len(clip) / bytes_per_s + int(gap * sample_rate) / sample_rate

    pcm_all = b"".join(pcm_parts)
    total_s = len(pcm_all) / bytes_per_s
    mp3 = encode_mp3(pcm_all, sample_rate, mp3_kbps)
    ssml_bytes = [len(x.encode("utf-8")) for x in ssml_per_group]
    starts = [w["start_ms"] for w in timings]
    monotonic = all(x <= y for x, y in zip(starts, starts[1:]))
    under_50 = sum(1 for w in timings if w["end_ms"] - w["start_ms"] < 50)
    coverage = round(100 * found / len(groups), 1) if groups else 100.0
    fails = []
    if coverage < THRESHOLDS["mark_coverage_pct_min"]:
        fails.append("phrases sans parole détectée")
    if not monotonic:
        fails.append("timestamps non monotones")
    # Seuil relatif : l'interpolation par syllabes donne des mots plus courts que les marks.
    if under_50 > max(THRESHOLDS["words_under_50ms_max"], len(timings) // 50):
        fails.append("mots de durée < 50 ms")
    if mode != "paragraph":
        method = "acoustic"
    elif stt_groups == len(groups):
        method = "stt"
    else:
        method = "mixed" if stt_groups else "acoustic"
    return {
        "voice": voice,
        "mime_type": "audio/mpeg",
        "duration_ms": round(total_s * 1000),
        "bytes": len(mp3),
        "audio_base64": base64.b64encode(mp3).decode("ascii"),
        "word_timings": timings,
        "requests": len(groups),
        "ssml_bytes_per_request": ssml_bytes,
        "billable_chars": sum(ssml_bytes),
        "billable_chars_without_marks": sum(ssml_bytes),
        "align_billed_seconds": align_billed_s,
        "latency_ms": round(max((lat for _, lat in results), default=0) * 1000),
        "verdict": {
            "ok": not fails,
            "fails": fails,
            # Part des groupes dont la parole a été localisée (ancres de début et de fin).
            "mark_coverage_pct": coverage,
            "monotonic": monotonic,
            "words_under_50ms": under_50,
            "thresholds": THRESHOLDS,
            "alignment": {
                "mode": mode,
                "method": method,
                "groups": len(groups),
                "stt_groups": stt_groups,
                "stt_match_pct": round(100 * matched_words / len(units), 1) if units else 0.0,
                "errors": align_errors[:3],
            },
        },
    }
