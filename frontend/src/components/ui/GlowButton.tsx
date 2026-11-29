"use client";

import Link from "next/link";
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/components/ui/cn";

export type GlowButtonVariant = "primary" | "secondary" | "cyan-outline";
export type GlowButtonSize = "sm" | "md" | "lg";

interface SharedProps {
  variant?: GlowButtonVariant;
  size?: GlowButtonSize;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  children: ReactNode;
  className?: string;
}

const GLOW_VARIANTS: Record<GlowButtonVariant, string> = {
  primary:
    "border border-neon-cyan/45 bg-gradient-to-r from-electric-blue via-accent-violet to-neon-cyan text-ink-primary shadow-glow-button hover:shadow-aurora-glow hover:border-neon-cyan/80 hover:brightness-110",
  secondary:
    "border border-accent-violet/40 bg-surface-elevated/80 text-ink-primary backdrop-blur-md shadow-violet-glow hover:border-neon-cyan/70 hover:text-neon-cyan hover:bg-neon-cyan/10",
  "cyan-outline":
    "glass-control border-neon-cyan/40 text-neon-cyan shadow-cyan-glow hover:border-accent-mint hover:text-accent-mint hover:bg-accent-mint/10",
};

const GLOW_SIZES: Record<GlowButtonSize, string> = {
  sm: "h-9 px-4 text-xs gap-1.5 rounded-xl",
  md: "h-11 px-5 text-sm gap-2 rounded-xl",
  lg: "h-12 px-6 text-sm sm:text-base gap-2.5 rounded-xl",
};

export interface GlowButtonProps
  extends SharedProps, Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  href?: string;
  loading?: boolean;
}

/**
 * High-visibility futuristic CTA button or Next.js Link with neon-cyan glow,
 * keyboard focus ring, and reduced-motion friendly transition.
 */
export const GlowButton = forwardRef<HTMLButtonElement, GlowButtonProps>(
  (
    {
      href,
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
    const classes = cn(
      "group relative inline-flex items-center justify-center font-semibold tracking-tight transition-all duration-300 ease-premium active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45",
      GLOW_VARIANTS[variant],
      GLOW_SIZES[size],
      className
    );

    if (href) {
      return (
        <Link href={href} className={classes}>
          {leftIcon ? <span aria-hidden="true">{leftIcon}</span> : null}
          <span>{children}</span>
          {rightIcon ? (
            <span
              aria-hidden="true"
              className="transition-transform duration-300 group-hover:translate-x-0.5"
            >
              {rightIcon}
            </span>
          ) : null}
        </Link>
      );
    }

    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        className={classes}
        {...props}
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : leftIcon ? (
          <span aria-hidden="true">{leftIcon}</span>
        ) : null}
        <span>{children}</span>
        {!loading && rightIcon ? <span aria-hidden="true">{rightIcon}</span> : null}
      </button>
    );
  }
);

GlowButton.displayName = "GlowButton";
