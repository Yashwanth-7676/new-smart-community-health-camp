"use client";

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/components/ui/cn";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";

export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "border border-neon-cyan/40 bg-gradient-to-r from-electric-blue to-blue-500 text-ink-primary shadow-blue-glow hover:from-blue-500 hover:to-cyan-500 hover:border-neon-cyan/70",
  secondary:
    "border border-white/15 bg-surface-elevated text-ink-primary hover:bg-[#1e334d] hover:border-neon-cyan/35",
  outline:
    "glass-control text-ink-primary hover:border-neon-cyan/55 hover:text-neon-cyan hover:bg-neon-cyan/5",
  ghost:
    "border border-transparent bg-transparent text-ink-secondary hover:bg-white/5 hover:text-ink-primary",
  danger:
    "border border-critical-crimson/45 bg-critical-crimson/15 text-rose-200 hover:bg-critical-crimson/25 hover:border-critical-crimson/70",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-9 px-3.5 text-xs gap-1.5 rounded-lg",
  md: "h-10 px-4 text-sm gap-2 rounded-xl",
  lg: "h-12 px-6 text-base gap-2.5 rounded-xl",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "primary",
      size = "md",
      loading = false,
      disabled = false,
      leftIcon,
      rightIcon,
      children,
      className,
      type = "button",
      ...props
    },
    ref
  ) => {
    const isDisabled = disabled || loading;

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={cn(
          "inline-flex items-center justify-center font-medium transition-all duration-200 ease-premium active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45",
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          className
        )}
        {...props}
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          leftIcon
        )}
        <span>{children}</span>
        {!loading ? rightIcon : null}
      </button>
    );
  }
);

Button.displayName = "Button";

export interface IconButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "children"
> {
  icon: ReactNode;
  "aria-label": string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const ICON_SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "h-9 w-9 rounded-lg",
  md: "h-10 w-10 rounded-xl",
  lg: "h-12 w-12 rounded-xl",
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  (
    {
      icon,
      variant = "outline",
      size = "md",
      loading = false,
      disabled = false,
      className,
      type = "button",
      ...props
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        className={cn(
          "inline-flex items-center justify-center transition-all duration-200 ease-premium active:scale-[0.96] disabled:pointer-events-none disabled:opacity-45",
          VARIANT_CLASSES[variant],
          ICON_SIZE_CLASSES[size],
          className
        )}
        {...props}
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : icon}
      </button>
    );
  }
);

IconButton.displayName = "IconButton";
