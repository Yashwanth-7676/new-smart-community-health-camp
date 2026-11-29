import type { ReactNode } from "react";
import { Badge, type BadgeTone } from "@/components/data-display/Badge";
import { cn } from "@/components/ui/cn";

export type HeadingAccent = "aurora" | "cyan" | "violet" | "mint" | "warm";

interface SectionHeadingProps {
  badge?: string;
  badgeTone?: BadgeTone;
  badgeDot?: boolean;
  title: string;
  description?: string;
  align?: "left" | "center";
  accent?: HeadingAccent;
  action?: ReactNode;
  className?: string;
}

const TITLE_ACCENTS: Record<HeadingAccent, string> = {
  aurora:
    "bg-gradient-to-r from-ink-primary via-neon-cyan to-accent-violet bg-clip-text text-transparent",
  cyan: "text-ink-primary",
  violet:
    "bg-gradient-to-r from-ink-primary via-violet-200 to-accent-magenta bg-clip-text text-transparent",
  mint: "bg-gradient-to-r from-ink-primary via-emerald-200 to-neon-cyan bg-clip-text text-transparent",
  warm: "bg-gradient-to-r from-ink-primary via-amber-200 to-accent-coral bg-clip-text text-transparent",
};

/**
 * Reusable typographic section header with optional multi-accent gradient display
 * and WCAG AA text contrast tokens.
 */
export function SectionHeading({
  badge,
  badgeTone = "cyan",
  badgeDot = false,
  title,
  description,
  align = "left",
  accent = "aurora",
  action,
  className,
}: SectionHeadingProps) {
  const centered = align === "center";

  return (
    <div
      className={cn(
        centered
          ? "mx-auto max-w-2xl text-center"
          : "flex flex-wrap items-end justify-between gap-4",
        className
      )}
    >
      <div className={cn("space-y-3", centered ? "mx-auto" : "max-w-2xl")}>
        {badge ? <Badge label={badge} tone={badgeTone} dot={badgeDot} /> : null}
        <h2 className={cn("text-page-title", TITLE_ACCENTS[accent])}>{title}</h2>
        {description ? (
          <p className="text-sm leading-relaxed text-ink-secondary sm:text-base">
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div>{action}</div> : null}
    </div>
  );
}
