"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dropzone, FileCard } from "@/components/ui/dropzone";
import { Field, TextInput } from "@/components/ui/field";
import { IconRefresh, IconUpload } from "@/components/ui/icons";
import { ProgressBar, Stepper } from "@/components/ui/progress";
import { ACCEPT_ATTRIBUTE, MAX_UPLOAD_BYTES, titleFromFilename, uploadExtension } from "@/lib/ingest/uploads";
import { NBSP, pct } from "@/lib/ui/fr";

type Phase = "idle" | "uploading" | "registering";

const STEPS = ["Envoi", "Lecture", "Chapitres"] as const;

/** Textes du §9 (Import), espaces insécables comprises. */
const MSG = {
  format: "Ce format n'est pas pris en charge. Essaie un PDF, PPTX, PPT ou ODP.",
  empty: "Ce fichier est vide.",
  tooBig: `Fichier trop lourd${NBSP}: 300${NBSP}Mo maximum. Tu peux l'exporter en PDF compressé.`,
  interrupted: "L'envoi a été interrompu. Vérifie ta connexion et réessaie.",
  session: "Ta session a expiré. Reconnecte-toi, puis réessaie.",
  rejected: "Ce fichier n'a pas été accepté. Vérifie son format et sa taille, puis réessaie.",
  storage: "Le stockage a refusé le fichier. Réessaie dans quelques minutes.",
  server: "Le serveur n'a pas pu préparer l'envoi. Réessaie dans quelques minutes.",
  launch: "Ton fichier est bien arrivé, mais le serveur n'a pas pu lancer sa lecture. Réessaie dans quelques minutes.",
} as const;

/** Réponse HTTP en erreur (serveur ou stockage), par opposition à une coupure réseau. */
class StatusError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/**
 * Message affiché selon l'étape (0 = envoi, 1 = lecture) et la cause : sans statut HTTP,
 * c'est la connexion ; sinon le serveur a répondu, et la connexion n'y est pour rien.
 */
function submitErrorText(err: unknown, step: number, fromStorage: boolean): string {
  if (!(err instanceof StatusError)) return MSG.interrupted;
  if (fromStorage) return MSG.storage;
  if (err.status === 401) return MSG.session;
  if (err.status < 500) return MSG.rejected;
  return step === 1 ? MSG.launch : MSG.server;
}

/** PUT direct vers R2 avec suivi de progression (fetch ne l'expose pas). */
function putWithProgress(url: string, headers: Record<string, string>, file: File, onProgress: (pct: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new StatusError(`Envoi refusé par le stockage (${xhr.status})`, xhr.status));
    xhr.onerror = () => reject(new Error("Envoi interrompu (réseau ou CORS du bucket R2)"));
    xhr.send(file);
  });
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new StatusError(data.error ?? `Erreur ${res.status}`, res.status);
  return data;
}

export function UploadForm() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const [fileError, setFileError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  /** Étape du Stepper où l'envoi a échoué (0 = Envoi, 1 = Lecture), pour l'afficher en rouge. */
  const [failedStep, setFailedStep] = useState<number | null>(null);

  function onFile(f: File | null) {
    setFileError(null);
    setSubmitError(null);
    setFailedStep(null);
    setFile(f);
    if (f && !uploadExtension(f.name)) setFileError(MSG.format);
    else if (f && f.size === 0) setFileError(MSG.empty);
    else if (f && f.size > MAX_UPLOAD_BYTES) setFileError(MSG.tooBig);
    // Le champ titre n'apparaît qu'avec un fichier valide : on ne le préremplit qu'à ce moment-là.
    else if (f && !title) setTitle(titleFromFilename(f.name));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!file || fileError) return;
    setSubmitError(null);
    setFailedStep(null);
    setProgress(0);
    let step = 0;
    let fromStorage = false;
    try {
      setPhase("uploading");
      const upload = await postJson<{ url: string; key: string; headers: Record<string, string> }>(
        "/api/courses/upload-url",
        { filename: file.name, size: file.size },
      );
      fromStorage = true;
      await putWithProgress(upload.url, upload.headers, file, setProgress);
      fromStorage = false;
      step = 1;
      setPhase("registering");
      const { courseId } = await postJson<{ courseId: string }>("/api/courses/ingest", {
        key: upload.key,
        title: title.trim() || undefined,
      });
      router.push(`/courses/${courseId}`);
    } catch (err) {
      // Le détail technique (R2, Trigger.dev…) reste dans la console : à l'écran, une consigne claire.
      console.error("[upload]", err);
      setSubmitError(submitErrorText(err, step, fromStorage));
      setFailedStep(step);
      setPhase("idle");
    }
  }

  const busy = phase !== "idle";
  const validFile = file && !fileError ? file : null;
  const showSteps = busy || failedStep !== null;

  // La Dropzone et la FileCard s'échangent : l'élément qui avait le focus disparaît. On le
  // replace sur la carte (fichier accepté) ou sur la zone (fichier refusé) pour le clavier.
  const hasValidFile = validFile !== null;
  const zoneInputRef = useRef<HTMLInputElement>(null);
  const fileCardRef = useRef<HTMLDivElement>(null);
  const hadValidFile = useRef(hasValidFile);
  useEffect(() => {
    if (hadValidFile.current === hasValidFile) return;
    hadValidFile.current = hasValidFile;
    if (hasValidFile) fileCardRef.current?.focus();
    else zoneInputRef.current?.focus();
  }, [hasValidFile]);
  const stepIndex = phase === "registering" ? 1 : phase === "uploading" ? 0 : (failedStep ?? 0);

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6">
      {validFile ? (
        <div
          ref={fileCardRef}
          tabIndex={-1}
          className="scroll-mb-24 rounded-[var(--radius-fiche)] focus-visible:rounded-[var(--radius-fiche)]! lg:scroll-mb-0"
        >
          <FileCard file={validFile} accept={ACCEPT_ATTRIBUTE} onFile={onFile} disabled={busy} />
        </div>
      ) : (
        <Dropzone accept={ACCEPT_ATTRIBUTE} inputRef={zoneInputRef} onFile={onFile} error={fileError} disabled={busy} />
      )}

      {validFile && (
        <Field id="upload-title" label="Titre du cours" hint="C'est le nom que tu verras dans Mes cours.">
          <TextInput
            name="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={160}
            autoComplete="off"
            disabled={busy}
            // Mobile : le CTA collant (≈ 76 px) ne doit pas masquer le champ au focus (§11, 2.4.11).
            className="scroll-mb-24 lg:scroll-mb-0"
          />
        </Field>
      )}

      {showSteps && (
        <div className="flex flex-col gap-4">
          <Stepper steps={STEPS} current={stepIndex} failed={!busy && failedStep !== null} />
          {phase === "uploading" && (
            <ProgressBar value={progress} label="Envoi du fichier" valueText={`${pct(progress)} envoyés`} />
          )}
          {phase === "registering" && <ProgressBar value={null} label="Lecture du document" />}
        </div>
      )}

      {/* Annonce de fin d'envoi (§11) : la barre se charge du pourcentage. */}
      <p role="status" className="sr-only">
        {phase === "registering" ? "Lecture du document…" : ""}
      </p>

      {submitError && (
        <Alert tone="danger" live>
          {submitError}
        </Alert>
      )}

      {/* Mobile : CTA collé au-dessus de la TabBar (64 px + filet + zone sûre). Desktop : dans le flux. */}
      <div className="sticky bottom-[calc(65px+max(env(safe-area-inset-bottom),12px))] z-30 -mx-5 bg-bg/90 px-5 py-3 backdrop-blur-md lg:static lg:mx-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
        <Button
          type="submit"
          variant="primary"
          size="lg"
          full
          icon={submitError ? <IconRefresh size={20} /> : <IconUpload size={20} />}
          loading={busy}
          loadingLabel={phase === "uploading" ? `Envoi…${NBSP}${pct(progress)}` : "Lecture du document…"}
          disabled={!validFile}
        >
          {submitError ? "Réessayer" : "Importer le cours"}
        </Button>
      </div>
    </form>
  );
}
