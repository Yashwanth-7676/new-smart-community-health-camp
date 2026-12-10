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
  headingAs?: "h1" | "h2";
  className?: string;
}

const TITLE_ACCENTS: Record<HeadingAccent, string> = {
  aurora: "text-forest-teal",
  cyan: "text-forest-teal",
  violet: "text-forest-teal",
  mint: "text-forest-teal",
  warm: "text-forest-teal",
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
  headingAs = "h2",
  className,
}: SectionHeadingProps) {
  const centered = align === "center";
  const HeadingTag = headingAs;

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
        <HeadingTag className={cn("text-page-title", TITLE_ACCENTS[accent])}>
          {title}
        </HeadingTag>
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
