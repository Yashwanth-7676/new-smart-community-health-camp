"use client";

import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type TextareaHTMLAttributes,
  type SelectHTMLAttributes,
} from "react";
import { ChevronDown } from "lucide-react";
import { FormField } from "@/components/ui/FormField";
import { cn } from "@/components/ui/cn";

const CONTROL_BASE =
  "w-full rounded-xl glass-control px-3.5 text-sm text-ink-primary placeholder:text-ink-muted transition-colors duration-200 focus:border-neon-cyan focus:outline-none disabled:cursor-not-allowed disabled:opacity-45";

function getValidationClass(error?: string, success?: string): string {
  if (error) return "border-critical-crimson/70 focus:border-critical-crimson";
  if (success) return "border-clinical-emerald/60 focus:border-clinical-emerald";
  return "";
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
  success?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ id, label, hint, error, success, required, className, ...props }, ref) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const describedBy = error
      ? `${inputId}-error`
      : success
        ? `${inputId}-success`
        : hint
          ? `${inputId}-hint`
          : undefined;

    return (
      <FormField
        id={inputId}
        label={label}
        required={required}
        hint={hint}
        error={error}
        success={success}
      >
        <input
          ref={ref}
          id={inputId}
          required={required}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
          className={cn(
            CONTROL_BASE,
            "min-h-[42px]",
            getValidationClass(error, success),
            className
          )}
          {...props}
        />
      </FormField>
    );
  }
);
Input.displayName = "Input";

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  hint?: string;
  error?: string;
  success?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ id, label, hint, error, success, required, rows = 3, className, ...props }, ref) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const describedBy = error
      ? `${inputId}-error`
      : success
        ? `${inputId}-success`
        : hint
          ? `${inputId}-hint`
          : undefined;

    return (
      <FormField
        id={inputId}
        label={label}
        required={required}
        hint={hint}
        error={error}
        success={success}
      >
        <textarea
          ref={ref}
          id={inputId}
          rows={rows}
          required={required}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
          className={cn(
            CONTROL_BASE,
            "py-2.5 leading-relaxed",
            getValidationClass(error, success),
            className
          )}
          {...props}
        />
      </FormField>
    );
  }
);
Textarea.displayName = "Textarea";

export interface SelectOption {
  label: string;
  value: string;
  disabled?: boolean;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: SelectOption[];
  placeholder?: string;
  hint?: string;
  error?: string;
  success?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      id,
      label,
      options,
      placeholder,
      hint,
      error,
      success,
      required,
      className,
      ...props
    },
    ref
  ) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const describedBy = error
      ? `${inputId}-error`
      : success
        ? `${inputId}-success`
        : hint
          ? `${inputId}-hint`
          : undefined;

    return (
      <FormField
        id={inputId}
        label={label}
        required={required}
        hint={hint}
        error={error}
        success={success}
      >
        <div className="relative">
          <select
            ref={ref}
            id={inputId}
            required={required}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={describedBy}
            className={cn(
              CONTROL_BASE,
              "min-h-[42px] appearance-none pr-10",
              getValidationClass(error, success),
              className
            )}
            {...props}
          >
            {placeholder ? (
              <option value="" className="bg-obsidian text-ink-muted">
                {placeholder}
              </option>
            ) : null}
            {options.map((opt) => (
              <option
                key={opt.value}
                value={opt.value}
                disabled={opt.disabled}
                className="bg-obsidian text-ink-primary"
              >
                {opt.label}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
          />
        </div>
      </FormField>
    );
  }
);
Select.displayName = "Select";
