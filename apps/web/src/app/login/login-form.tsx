"use client";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, PasswordField, TextInput } from "@/components/ui/field";
import { IconGoogle } from "@/components/ui/icons";
import { Segmented } from "@/components/ui/segmented";
import { signIn, signUp } from "@/lib/auth/client";
import { NBSP } from "@/lib/ui/fr";

type Mode = "signin" | "signup";
type FieldName = "email" | "password";
type FieldErrors = Partial<Record<FieldName, string>>;

const MODES = [
  { value: "signin", label: "Connexion" },
  { value: "signup", label: "Inscription" },
] as const;

/** Textes du §9 (Connexion), espaces insécables comprises. */
const MSG = {
  wrongCredentials: "E-mail ou mot de passe incorrect.",
  invalidEmail: "Cette adresse e-mail n'a pas l'air valide.",
  passwordTooShort: `Ce mot de passe est trop court${NBSP}: 10${NBSP}caractères minimum.`,
  userExists: "Un compte existe déjà avec cet e-mail. Connecte-toi plutôt.",
  notAllowed: "Cet e-mail n'est pas autorisé à accéder à cette application.",
  generic: "Connexion impossible pour l'instant. Vérifie ta connexion et réessaie.",
  google: "La connexion avec Google n'a pas abouti.",
} as const;

/** Erreur Better Auth → message humain : soit sous un champ, soit en bannière. */
function mapAuthError(error: { code?: string; message?: string }): { field?: FieldName; text: string } {
  switch (error.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
    case "INVALID_PASSWORD":
    case "USER_NOT_FOUND":
    case "CREDENTIAL_ACCOUNT_NOT_FOUND":
      return { text: MSG.wrongCredentials };
    case "INVALID_EMAIL":
      return { field: "email", text: MSG.invalidEmail };
    case "PASSWORD_TOO_SHORT":
      return { field: "password", text: MSG.passwordTooShort };
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return { text: MSG.userExists };
    case "EMAIL_NOT_ALLOWED":
      return { text: MSG.notAllowed };
    default:
      return { text: MSG.generic };
  }
}

export function LoginForm({ googleEnabled, initialErrorCode }: { googleEnabled: boolean; initialErrorCode?: string }) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [mode, setMode] = useState<Mode>("signin");
  const [error, setError] = useState<string | null>(() => {
    if (!initialErrorCode) return null;
    return initialErrorCode === "EMAIL_NOT_ALLOWED" ? MSG.notAllowed : MSG.google;
  });
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [pending, setPending] = useState<null | "email" | "google">(null);
  // Premier champ invalide d'une tentative : reçoit le focus (la bulle native est remplacée).
  const focusedInvalid = useRef(false);

  const signup = mode === "signup";
  const busy = pending !== null;

  function clearFieldError(name: FieldName) {
    setFieldErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev));
  }

  /**
   * Validation native conservée (`required`, `type=email`, `minLength`) : on remplace seulement
   * la bulle du navigateur par le message du §9 sous le champ concerné.
   */
  function onInvalid(e: FormEvent<HTMLFormElement>) {
    const target = e.target as HTMLInputElement;
    const name = target.name as FieldName;
    if (name !== "email" && name !== "password") return;
    e.preventDefault();
    setFieldErrors((prev) => ({ ...prev, [name]: name === "email" ? MSG.invalidEmail : MSG.passwordTooShort }));
    if (!focusedInvalid.current) {
      focusedInvalid.current = true;
      target.focus();
      requestAnimationFrame(() => {
        focusedInvalid.current = false;
      });
    }
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Lu avant `setPending` : les champs sont désactivés pendant l'envoi (exclus du FormData).
    const form = new FormData(e.currentTarget);
    setError(null);
    setFieldErrors({});
    setPending("email");
    try {
      const email = String(form.get("email"));
      const password = String(form.get("password"));
      const { error } =
        mode === "signin"
          ? await signIn.email({ email, password })
          : await signUp.email({ email, password, name: String(form.get("name") || email) });
      if (error) {
        const mapped = mapAuthError(error);
        if (mapped.field) setFieldErrors({ [mapped.field]: mapped.text });
        else setError(mapped.text);
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError(MSG.generic);
    } finally {
      setPending(null);
    }
  }

  async function onGoogleSignIn() {
    setError(null);
    setFieldErrors({});
    setPending("google");
    try {
      const { error } = await signIn.social({
        provider: "google",
        callbackURL: "/",
        errorCallbackURL: "/login",
      });
      if (error) {
        setError(MSG.google);
        setPending(null);
      }
    } catch {
      setError(MSG.generic);
      setPending(null);
    }
  }

  function onModeChange(next: Mode) {
    setError(null);
    setFieldErrors({});
    setMode(next);
  }

  return (
    <Card variant="lined" className="flex flex-col gap-5">
      <Segmented
        label="Connexion ou création de compte"
        value={mode}
        options={MODES}
        onChange={onModeChange}
        full
        disabled={busy}
      />

      <h1 className="font-display text-title text-fg">{signup ? "Crée ton compte" : "Content de te revoir"}</h1>

      {googleEnabled && (
        <>
          <Button
            type="button"
            variant="secondary"
            size="lg"
            full
            icon={<IconGoogle size={20} />}
            loading={pending === "google"}
            disabled={busy}
            onClick={onGoogleSignIn}
          >
            Continuer avec Google
          </Button>
          <div className="flex items-center gap-3 text-small text-fg-muted">
            <span aria-hidden className="h-px flex-1 bg-border" />
            <span>ou</span>
            <span aria-hidden className="h-px flex-1 bg-border" />
          </div>
        </>
      )}

      <form onSubmit={onSubmit} onInvalidCapture={onInvalid} className="flex flex-col gap-4">
        <AnimatePresence initial={false}>
          {signup && (
            <motion.div
              key="name"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={reduce ? { duration: 0.12 } : { duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
              // Le halo de focus du champ déborde de 3 px : marge négative compensée par le padding.
              className="-m-1 overflow-hidden p-1"
            >
              <Field id="login-name" label="Prénom">
                <TextInput name="name" autoComplete="given-name" autoCapitalize="words" disabled={busy} />
              </Field>
            </motion.div>
          )}
        </AnimatePresence>

        <Field id="login-email" label="E-mail" error={fieldErrors.email}>
          <TextInput
            name="email"
            type="email"
            required
            autoComplete="username"
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            disabled={busy}
            onChange={() => clearFieldError("email")}
          />
        </Field>

        <PasswordField
          id="login-password"
          name="password"
          label="Mot de passe"
          required
          minLength={10}
          autoComplete={signup ? "new-password" : "current-password"}
          hint={signup ? `10${NBSP}caractères minimum` : undefined}
          error={fieldErrors.password}
          disabled={busy}
          onChange={() => clearFieldError("password")}
        />

        {error && (
          <Alert tone="danger" live>
            {error}
          </Alert>
        )}

        <Button
          type="submit"
          variant="primary"
          size="lg"
          full
          loading={pending === "email"}
          loadingLabel={signup ? "Création…" : "Connexion…"}
          disabled={busy}
          className="mt-1"
        >
          {signup ? "Créer mon compte" : "Se connecter"}
        </Button>
      </form>
    </Card>
  );
}
