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
  default: "glass-card",
  floating: "glass-floating",
  interactive:
    "glass-card transition-all duration-300 ease-premium hover:-translate-y-0.5 hover:border-neon-cyan/35 hover:shadow-cyan-glow",
  elevated: "border border-white/10 bg-surface-elevated/85 backdrop-blur-xl shadow-glass",
  subtle: "border border-white/10 bg-obsidian/75 backdrop-blur-md",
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
