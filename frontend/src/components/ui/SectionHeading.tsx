import type { ReactNode } from "react";
import { Badge, type BadgeTone } from "@/components/data-display/Badge";
import { cn } from "@/components/ui/cn";

interface SectionHeadingProps {
  badge?: string;
  badgeTone?: BadgeTone;
  badgeDot?: boolean;
  title: string;
  description?: string;
  align?: "left" | "center";
  action?: ReactNode;
  className?: string;
}

/**
 * Reusable typographic section header aligned with Midnight/Cyan visual hierarchy
 * and WCAG AA text contrast tokens.
 */
export function SectionHeading({
  badge,
  badgeTone = "cyan",
  badgeDot = false,
  title,
  description,
  align = "left",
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
        <h2 className="text-page-title">{title}</h2>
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
