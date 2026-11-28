import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

interface FormFieldProps {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  success?: string;
  children: ReactNode;
  className?: string;
}

export function FormField({
  id,
  label,
  required = false,
  hint,
  error,
  success,
  children,
  className,
}: FormFieldProps) {
  const messageId = error
    ? `${id}-error`
    : success
      ? `${id}-success`
      : hint
        ? `${id}-hint`
        : undefined;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label
        htmlFor={id}
        className="text-xs font-semibold tracking-wide text-ink-secondary"
      >
        {label}
        {required ? (
          <span className="ml-1 text-neon-cyan" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>

      {children}

      {error ? (
        <p id={messageId} role="alert" className="text-xs font-medium text-rose-300">
          {error}
        </p>
      ) : success ? (
        <p id={messageId} className="text-xs font-medium text-emerald-300">
          {success}
        </p>
      ) : hint ? (
        <p id={messageId} className="text-xs text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
