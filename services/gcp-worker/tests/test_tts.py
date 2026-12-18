import base64
import re
import shutil
import struct

import pytest

from app import tts
from tests.conftest import make_pdf

SR = tts.SAMPLE_RATE
MARK_RE = re.compile(r'<mark name="(\d+)"/>')


def wav(seconds: float) -> bytes:
    """WAV mono 16 bits de `seconds` secondes de silence (avec un bloc LIST avant `data`)."""
    pcm = b"\x00\x00" * int(SR * seconds)
    fmt = struct.pack("<HHIIHH", 1, 1, SR, SR * 2, 2, 16)
    lst = b"INFOtest"
    return (
        b"RIFF" + struct.pack("<I", 4 + 8 + len(fmt) + 8 + len(lst) + 8 + len(pcm)) + b"WAVE"
        + b"fmt " + struct.pack("<I", len(fmt)) + fmt
        + b"LIST" + struct.pack("<I", len(lst)) + lst
        + b"data" + struct.pack("<I", len(pcm)) + pcm
    )  # fmt: skip


@pytest.fixture
def fake_google(monkeypatch):
    """Simule v1beta1 : 0,3 s par mot, une timepoint par mark reçue."""
    calls: list[dict] = []

    def fake_request(body, timeout=120, **_):
        calls.append(body)
        ssml = body["input"]["ssml"]
        marks = [int(m) for m in MARK_RE.findall(ssml)]
        words = len(re.sub(r"<[^>]+>", " ", ssml).split())
        timepoints = [{"markName": str(m), "timeSeconds": 0.3 * k} for k, m in enumerate(marks)]
        return {"audioContent": base64.b64encode(wav(0.3 * max(words, 1))).decode(), "timepoints": timepoints}

    monkeypatch.setattr(tts, "synthesize_request", fake_request)
    return calls


def units(n: int, sentence_every: int = 10) -> list[dict]:
    out = []
    for i in range(n):
        word = f"mot{i}" + ("." if (i + 1) % sentence_every == 0 else "")
        out.append({"word": word, "ssml": word})
    return out


# ---------------------------------------------------------------------------
# Unités
# ---------------------------------------------------------------------------


def test_pcm_of_finds_data_chunk_after_list():
    assert len(tts.pcm_of(wav(0.5))) == SR  # 0,5 s × 24 000 × 2 octets
    assert tts.pcm_of(b"\x01\x02") == b"\x01\x02"


def test_chunks_respect_limit_and_cut_at_sentence_end():
    us = [tts.Unit(u["word"], u["ssml"]) for u in units(600)]
    chunks = tts.build_chunks(us, 1)
    assert len(chunks) > 1
    assert all(c.bytes <= tts.SAFE_REQUEST_BYTES for c in chunks)
    assert [i for c in chunks for i in c.indexes] == list(range(600))  # ni perte ni doublon
    for c in chunks[:-1]:
        assert us[c.indexes[-1]].word.endswith(".")


def test_single_huge_word_is_permanent_error():
    with pytest.raises(tts.TtsError) as err:
        tts.build_chunks([tts.Unit("x", "a" * 5000)], 1)
    assert err.value.permanent


def test_chunks_recheck_limit_after_early_sentence_cut():
    # Fin de phrase à ~1/3 du buffer suivie d'une longue queue et d'un mot volumineux :
    # une seule coupe ne suffit pas, build_chunks doit continuer à vider le buffer.
    us = [
        tts.Unit("a.", "a" * 30 + "."),
        tts.Unit("b", "b" * 30),
        tts.Unit("c", "c" * 30),
        tts.Unit("d", "d" * 80),
    ]
    chunks = tts.build_chunks(us, 0, safe_bytes=120)
    assert all(c.bytes <= 120 for c in chunks)
    assert [i for c in chunks for i in c.indexes] == [0, 1, 2, 3]


def test_fragment_whitelist():
    tts.validate_units([tts.Unit("l'ATP", '<sub alias="l\'a té pé">l\'ATP</sub>'), tts.Unit("3'.", '<sub alias="trois prime">3\'</sub>.')])
    for bad in ('<break time="1s"/>', '<audio src="x"/>', "<sub>x</sub>", "a < b"):
        with pytest.raises(tts.TtsError):
            tts.validate_units([tts.Unit("x", bad)])


def test_word_timings_interpolate_between_sparse_marks():
    words = ["a", "bb", "c", "dddd"]
    out = tts.word_timings(words, {0: 0.0, 2: 1.0}, 2.0)
    assert [w["start_ms"] for w in out][0::2] == [0, 1000]
    assert 0 < out[1]["start_ms"] < 1000 and 1000 < out[3]["start_ms"] < 2000
    assert out[-1]["end_ms"] == 2000
    assert [w["exact"] for w in out] == [True, False, True, False]


def test_word_timings_stay_sorted_when_marks_regress():
    marks = {0: 0.0, 1: 0.6, 2: 0.4}
    out = tts.word_timings(["a", "b", "c"], marks, 1.0)
    starts = [w["start_ms"] for w in out]
    assert starts == sorted(starts)
    v = tts.verdict(out, marks, 3)
    assert not v["ok"] and not v["monotonic"] and "timestamps non monotones" in v["fails"]


def test_verdict_flags_missing_marks():
    timings = tts.word_timings(["a", "b", "c"], {0: 0.0, 1: 0.4}, 1.2)
    v = tts.verdict(timings, {0: 0.0, 1: 0.4}, 3)
    assert not v["ok"] and "marks manquantes" in v["fails"]


# ---------------------------------------------------------------------------
# POST /tts
# ---------------------------------------------------------------------------


@pytest.mark.skipif(shutil.which("ffmpeg") is None, reason="ffmpeg absent")
def test_tts_endpoint_offsets_marks_across_requests(client, fake_google):
    res = client.post("/tts", json={"units": units(400), "voice": "fr-FR-Neural2-F"})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["requests"] == len(fake_google) > 1
    assert all(c["enableTimePointing"] == ["SSML_MARK"] for c in fake_google)
    assert all(c["audioConfig"]["audioEncoding"] == "LINEAR16" for c in fake_google)
    timings = body["word_timings"]
    assert len(timings) == 400
    starts = [w["start_ms"] for w in timings]
    assert starts == sorted(starts)
    # 0,3 s par mot, décalage correct au passage d'une requête à l'autre.
    assert starts[-1] == pytest.approx(399 * 300, abs=2)
    assert body["duration_ms"] == pytest.approx(400 * 300, abs=2)
    assert body["verdict"]["ok"] and body["verdict"]["mark_coverage_pct"] == 100
    mp3 = base64.b64decode(body["audio_base64"])
    assert body["mime_type"] == "audio/mpeg" and len(mp3) == body["bytes"] > 1000
    assert mp3[:3] == b"ID3" or mp3[0] == 0xFF
    assert body["billable_chars"] > body["billable_chars_without_marks"]


def test_tts_derives_language_code_from_voice(client, fake_google, monkeypatch):
    monkeypatch.setattr(tts, "encode_mp3", lambda pcm, sr, kbps: b"ID3fake")
    res = client.post("/tts", json={"units": units(3), "voice": "en-US-Neural2-F"})
    assert res.status_code == 200, res.text
    assert fake_google[0]["voice"]["languageCode"] == "en-US"


def test_tts_rejects_injected_ssml(client, fake_google):
    res = client.post("/tts", json={"units": [{"word": "x", "ssml": '<audio src="https://x"/>'}]})
    assert res.status_code == 422
    assert not fake_google


def test_tts_google_errors(client, monkeypatch):
    def bad_request(body, timeout=120, **_):
        raise tts.TtsError("TTS 400 : SSML invalide", permanent=True)

    monkeypatch.setattr(tts, "synthesize_request", bad_request)
    assert client.post("/tts", json={"units": units(3)}).status_code == 422

    def unavailable(body, timeout=120, **_):
        raise tts.TtsError("TTS 503")

    monkeypatch.setattr(tts, "synthesize_request", unavailable)
    assert client.post("/tts", json={"units": units(3)}).status_code == 502


def test_tts_requires_secret(client):
    assert client.post("/tts", json={}, headers={"X-Worker-Secret": "faux"}).status_code == 401


# ---------------------------------------------------------------------------
# POST /page-text
# ---------------------------------------------------------------------------


def test_page_text(client, fake_r2, tmp_path):
    url = fake_r2.add("lot.pdf", make_pdf(tmp_path / "lot.pdf", 5))
    res = client.post("/page-text", json={"source_url": url, "pages": [4, 2, 2, 9]})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["page_count"] == 5
    assert [p["page"] for p in body["pages"]] == [2, 4]
    assert "Contenu de la page 4." in body["pages"][1]["text"]


# ---------------------------------------------------------------------------
# Chirp 3 HD : phrase par phrase, ancres acoustiques
# ---------------------------------------------------------------------------

WORD_S = 0.25
COMMA_PAUSE_S = 0.2
LEAD_SILENCE_S = 0.2
TAIL_SILENCE_S = 0.35


def tone(seconds: float, amp: int = 8000) -> bytes:
    """Signal « voisé » : créneau ±amp à 200 Hz."""
    n = int(SR * seconds)
    period = SR // 200
    return b"".join(struct.pack("<h", amp if (k // (period // 2)) % 2 else -amp) for k in range(n))


def silence(seconds: float) -> bytes:
    return b"\x00\x00" * int(SR * seconds)


@pytest.fixture
def fake_chirp(monkeypatch):
    """Simule Chirp 3 HD : 0,2 s de silence, 0,25 s par mot, 0,2 s de pause après une virgule, 0,35 s de fin."""
    calls: list[dict] = []

    def fake_request(body, timeout=120, endpoint=tts.ENDPOINT):
        calls.append({"body": body, "endpoint": endpoint})
        assert "<mark" not in body["input"]["ssml"]
        text = re.sub(r"<[^>]+>", " ", body["input"]["ssml"]).split()
        pcm = silence(LEAD_SILENCE_S)
        for w in text:
            pcm += tone(WORD_S)
            if w.endswith(","):
                pcm += silence(COMMA_PAUSE_S)
        pcm += silence(TAIL_SILENCE_S)
        return {"audioContent": base64.b64encode(pcm).decode()}

    monkeypatch.setattr(tts, "synthesize_request", fake_request)
    monkeypatch.setattr(tts, "encode_mp3", lambda pcm, sr, kbps: b"ID3fake")
    return calls


def chirp_units() -> list[dict]:
    words = ["Imagine", "une", "cellule,", "puis", "deux.", "Pourquoi", "?", "Parce", "que", "l'ATP", "manque."]
    out = [{"word": w, "ssml": w} for w in words]
    out[9] = {"word": "l'ATP", "ssml": '<sub alias="l\'a té pé">l\'ATP</sub>'}
    return out


def test_is_chirp_voice():
    assert tts.is_chirp_voice("fr-FR-Chirp3-HD-Leda")
    assert not tts.is_chirp_voice("fr-FR-Neural2-F")


def test_sentence_groups_split_at_sentence_end():
    us = [tts.Unit(u["word"], u["ssml"]) for u in chirp_units()]
    assert tts.sentence_groups(us) == [[0, 1, 2, 3, 4], [5, 6], [7, 8, 9, 10]]


def _groups(text: str) -> list[str]:
    us = [tts.Unit(w, w) for w in text.split()]
    return [" ".join(us[i].word for i in g) for g in tts.sentence_groups(us)]


def test_sentence_groups_keep_abbreviations_and_lowercase_continuations():
    assert _groups("M. Dupont arrive. cf. la figure 2. Fin") == ["M. Dupont arrive. cf. la figure 2.", "Fin"]
    assert _groups("Sauf que… tout change. Et là ?") == ["Sauf que… tout change.", "Et là ?"]
    assert _groups("J. Watson et F. Crick. Voilà.") == ["J. Watson et F. Crick.", "Voilà."]
    # Ponctuation détachée : la coupe se fait après le guillemet fermant, pas avant.
    assert _groups("« Pourquoi ? » demande-t-il. « Pourquoi ? » Parce que.") == [
        "« Pourquoi ? » demande-t-il.",
        "« Pourquoi ? »",
        "Parce que.",
    ]
    # Dernier mot sans ponctuation : il forme quand même un groupe.
    assert _groups("Une phrase. sans fin") == ["Une phrase. sans fin"]


def test_speech_bounds_keep_soft_word_endings():
    """Une consonne finale faible (≈ -28 dB du pic) compte encore comme parole."""
    pcm = silence(0.2) + tone(0.5) + tone(0.1, amp=320) + silence(0.4)
    b = tts.speech_bounds(pcm, SR)
    assert b.end_s == pytest.approx(0.8, abs=0.02)


def test_speech_bounds_find_onset_end_and_inner_pause():
    pcm = silence(0.2) + tone(0.5) + silence(0.2) + tone(0.3) + silence(0.4)
    b = tts.speech_bounds(pcm, SR)
    assert b.found
    assert b.start_s == pytest.approx(0.2, abs=0.02)
    assert b.end_s == pytest.approx(1.2, abs=0.02)
    assert len(b.pauses) == 1
    assert b.pauses[0][0] == pytest.approx(0.7, abs=0.02)
    assert b.pauses[0][1] == pytest.approx(0.9, abs=0.02)


def test_spoken_form_uses_alias():
    assert tts.spoken_form(tts.Unit("ATP", '<sub alias="a té pé">ATP</sub>')).split() == ["a", "té", "pé"]
    assert tts.syllables("a té pé") == 3


def test_chirp_endpoint_sentence_by_sentence(client, fake_chirp):
    res = client.post("/tts", json={"units": chirp_units(), "voice": "fr-FR-Chirp3-HD-Leda"})
    assert res.status_code == 200, res.text
    body = res.json()
    # Une requête par phrase, en v1, sans timepoints ni speakingRate par défaut.
    assert body["requests"] == len(fake_chirp) == 3
    assert all(c["endpoint"] == tts.ENDPOINT_V1 for c in fake_chirp)
    assert all("enableTimePointing" not in c["body"] for c in fake_chirp)
    assert all("speakingRate" not in c["body"]["audioConfig"] for c in fake_chirp)
    timings = body["word_timings"]
    assert [w["word"] for w in timings] == [u["word"] for u in chirp_units()]
    starts = [w["start_ms"] for w in timings]
    assert starts == sorted(starts)
    # Le silence de tête est coupé : la parole commence après LEAD_S.
    assert starts[0] == pytest.approx(tts.LEAD_S * 1000, abs=15)
    # Pause après « cellule, » détectée : « puis » démarre à la fin de la pause.
    s1 = tts.LEAD_S
    assert timings[3]["start_ms"] == pytest.approx((s1 + 3 * WORD_S + COMMA_PAUSE_S) * 1000, abs=25)
    assert timings[2]["end_ms"] == pytest.approx((s1 + 3 * WORD_S) * 1000, abs=25)
    # Début de la 2e phrase : fin de la 1re + marge + silence inséré + marge.
    end1 = s1 + 5 * WORD_S + COMMA_PAUSE_S
    expected2 = end1 + tts.TAIL_S + tts.SENTENCE_GAP_S + tts.LEAD_S
    assert timings[5]["start_ms"] == pytest.approx(expected2 * 1000, abs=25)
    assert timings[5]["exact"] and timings[0]["exact"]
    assert body["verdict"]["ok"], body["verdict"]
    assert body["billable_chars"] == body["billable_chars_without_marks"]


def test_chirp_passes_speaking_rate_when_set(client, fake_chirp):
    res = client.post("/tts", json={"units": chirp_units(), "voice": "fr-FR-Chirp3-HD-Leda", "speaking_rate": 1.1})
    assert res.status_code == 200, res.text
    assert all(c["body"]["audioConfig"]["speakingRate"] == 1.1 for c in fake_chirp)
