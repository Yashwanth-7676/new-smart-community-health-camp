"use client";

import { useId, type InputHTMLAttributes } from "react";
import { Check } from "lucide-react";
import { cn } from "@/components/ui/cn";

export interface CheckboxProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type"
> {
  label: string;
  description?: string;
}

export function Checkbox({
  id,
  label,
  description,
  checked,
  disabled,
  className,
  ...props
}: CheckboxProps) {
  const generatedId = useId();
  const controlId = id ?? generatedId;

  return (
    <label
      htmlFor={controlId}
      className={cn(
        "flex min-h-[40px] cursor-pointer items-start gap-3 rounded-xl border border-transparent p-2 transition hover:bg-white/[0.03]",
        disabled && "cursor-not-allowed opacity-45",
        className
      )}
    >
      <span className="relative mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
        <input
          id={controlId}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          className="peer sr-only"
          {...props}
        />
        <span className="h-5 w-5 rounded-md border border-white/20 bg-surface transition peer-checked:border-neon-cyan peer-checked:bg-electric-blue peer-focus-visible:ring-2 peer-focus-visible:ring-neon-cyan" />
        <Check
          aria-hidden="true"
          className="pointer-events-none absolute h-3.5 w-3.5 text-white opacity-0 transition peer-checked:opacity-100"
        />
      </span>
      <span className="flex flex-col">
        <span className="text-sm font-medium text-ink-primary">{label}</span>
        {description ? (
          <span className="text-xs text-ink-muted">{description}</span>
        ) : null}
      </span>
    </label>
  );
}

export interface RadioOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

interface RadioGroupProps {
  name: string;
  legend: string;
  value: string;
  onChange: (value: string) => void;
  options: RadioOption[];
  className?: string;
}

export function RadioGroup({
  name,
  legend,
  value,
  onChange,
  options,
  className,
}: RadioGroupProps) {
  return (
    <fieldset className={cn("flex flex-col gap-2", className)}>
      <legend className="mb-1 text-xs font-semibold tracking-wide text-ink-secondary">
        {legend}
      </legend>
      {options.map((opt) => {
        const selected = value === opt.value;
        return (
          <label
            key={opt.value}
            className={cn(
              "flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border p-3 transition",
              selected
                ? "border-neon-cyan/50 bg-neon-cyan/10"
                : "border-white/10 bg-surface/60 hover:border-white/20",
              opt.disabled && "cursor-not-allowed opacity-45"
            )}
          >
            <input
              type="radio"
              name={name}
              value={opt.value}
              checked={selected}
              disabled={opt.disabled}
              onChange={() => onChange(opt.value)}
              className="mt-1 h-4 w-4 accent-[#00D9FF]"
            />
            <span className="flex flex-col">
              <span className="text-sm font-medium text-ink-primary">{opt.label}</span>
              {opt.description ? (
                <span className="text-xs text-ink-muted">{opt.description}</span>
              ) : null}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
