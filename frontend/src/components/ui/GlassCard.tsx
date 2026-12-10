import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/components/ui/cn";

export type GlassCardVariant =
  "default" | "floating" | "interactive" | "elevated" | "subtle";

interface GlassCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  variant?: GlassCardVariant;
  className?: string;
}

const VARIANT_CLASSES: Record<GlassCardVariant, string> = {
  default: "bg-white border border-clinical-border shadow-teal-sm",
  floating: "bg-white border border-clinical-border shadow-teal-md",
  interactive:
    "bg-white border border-clinical-border shadow-teal-sm transition-all duration-200 ease-premium hover:-translate-y-0.5 hover:border-brand-turquoise/45 hover:shadow-teal-md",
  elevated: "bg-white border border-clinical-border shadow-teal-md",
  subtle: "bg-mint-surface/70 border border-clinical-border",
};

export function GlassCard({
  children,
  variant = "default",
  className,
  ...props
}: GlassCardProps) {
  return (
    <div
      className={cn("rounded-2xl p-6", VARIANT_CLASSES[variant], className)}
      {...props}
    >
      {children}
    </div>
  );
}
