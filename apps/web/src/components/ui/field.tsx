"use client";
import { createContext, useContext, useState, type ComponentPropsWithRef, type ReactNode } from "react";
import { IconAlert, IconEye, IconEyeOff } from "./icons";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/** Ce que `Field` transmet au champ qu'il enveloppe (id, description, état d'erreur). */
type FieldContextValue = { id: string; describedBy: string | undefined; invalid: boolean };

const FieldContext = createContext<FieldContextValue | null>(null);

type FieldProps = {
  /** Id du champ : relie le `<label>`, l'aide (`{id}-hint`) et l'erreur (`{id}-error`). */
  id: string;
  /** Libellé visible, toujours au-dessus du champ (jamais remplacé par le placeholder). */
  label: ReactNode;
  /** Aide sous le champ, en `text-fg-muted`. */
  hint?: ReactNode;
  /** Message d'erreur : passe le champ en `aria-invalid` et l'annonce (`role="alert"`). */
  error?: ReactNode;
  /** Le champ lui-même, en général un `<TextInput>` qui se câble tout seul. */
  children: ReactNode;
  className?: string;
};

/**
 * Champ de formulaire (DESIGN.md §6.5) : libellé au-dessus, aide puis erreur en dessous.
 * Un `<TextInput>` placé dedans reçoit automatiquement `id`, `aria-invalid` et
 * `aria-describedby="{id}-hint {id}-error"`.
 */
export function Field({ id, label, hint, error, children, className }: FieldProps) {
  const hintId = hint ? `${id}-hint` : null;
  const errorId = error ? `${id}-error` : null;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-small font-medium text-fg">
        {label}
      </label>
      <FieldContext.Provider value={{ id, describedBy, invalid: Boolean(error) }}>{children}</FieldContext.Provider>
      {hint && (
        <p id={hintId ?? undefined} className="text-small text-fg-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId ?? undefined} role="alert" className="flex items-start gap-1.5 text-small text-danger">
          <IconAlert size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

type TextInputProps = ComponentPropsWithRef<"input"> & {
  /** Force l'état d'erreur hors d'un `Field` (dans un `Field`, c'est la présence de `error` qui décide). */
  invalid?: boolean;
};

/**
 * Champ texte de 48 px, police 16 px (pas de zoom iOS). Au focus : bordure Bic et halo
 * `--primary-soft` à la place de l'anneau global. En erreur : bordure `danger`.
 */
export function TextInput({ invalid, className, id, "aria-describedby": describedBy, ...props }: TextInputProps) {
  const field = useContext(FieldContext);
  const isInvalid = invalid ?? field?.invalid ?? false;
  const describedByAll = [describedBy, field?.describedBy].filter(Boolean).join(" ") || undefined;

  return (
    <input
      id={id ?? field?.id}
      aria-invalid={isInvalid || undefined}
      aria-describedby={describedByAll}
      className={cx(
        // `!` : la règle globale `:focus-visible` (non « layered ») imposerait sinon son anneau et son rayon de 4 px.
        "h-12 w-full min-w-0 rounded-[var(--radius-field)]! border-[1.5px] bg-surface px-3.5 text-body text-fg",
        "placeholder:text-fg-muted transition-[border-color,box-shadow] duration-100",
        "focus-visible:outline-hidden! focus:border-primary focus:shadow-[0_0_0_3px_var(--primary-soft)]",
        "disabled:cursor-not-allowed disabled:opacity-50",
        isInvalid ? "border-danger" : "border-border-strong",
        className,
      )}
      {...props}
    />
  );
}

type PasswordFieldProps = Omit<ComponentPropsWithRef<"input">, "type" | "id" | "autoComplete"> & {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  /** `current-password` à la connexion, `new-password` à la création de compte. */
  autoComplete: "current-password" | "new-password";
  /** Classe du conteneur `Field`. */
  className?: string;
};

/**
 * Mot de passe avec bouton œil de 44 × 44 collé à droite dans le champ.
 * Le bouton bascule l'input entre `password` et `text` et expose son état via `aria-pressed`.
 */
export function PasswordField({ id, label, hint, error, autoComplete, className, disabled, ...input }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <Field id={id} label={label} hint={hint} error={error} className={className}>
      <div className="relative">
        <TextInput
          {...input}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          disabled={disabled}
          className="pr-12"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          disabled={disabled}
          aria-pressed={visible}
          aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
          aria-controls={id}
          className="absolute inset-y-0.5 right-0.5 grid w-11 place-items-center rounded-[6px]! text-fg-muted transition-colors duration-100 hover:text-fg disabled:cursor-not-allowed disabled:opacity-50"
        >
          {visible ? <IconEyeOff size={20} /> : <IconEye size={20} />}
        </button>
      </div>
    </Field>
  );
}
