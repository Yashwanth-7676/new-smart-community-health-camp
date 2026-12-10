import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import type { RoleAccent } from "@/components/command-center/ZoneRail";
import type { CommandTone } from "@/components/command-center/types";

interface FloatingStatCardProps {
  label: string;
  value: string;
  unit?: string;
  statusLabel?: string;
  tone?: CommandTone;
  roleAccent?: RoleAccent;
  icon?: ReactNode;
  meta?: string;
  active?: boolean;
  onClick?: () => void;
  className?: string;
}

const TONE_ACCENTS: Record<CommandTone, string> = {
  cyan: "text-brand-turquoise border-teal-200 bg-mint-surface",
  blue: "text-clinical-teal border-teal-200 bg-mint-surface",
  emerald: "text-emerald-700 border-emerald-200 bg-emerald-50",
  amber: "text-amber-700 border-amber-200 bg-amber-50",
  crimson: "text-red-700 border-red-200 bg-red-50",
};

const ACTIVE_CARD_RING: Record<RoleAccent, string> = {
  cyan: "border-brand-turquoise ring-brand-turquoise/20 shadow-teal-md",
  violet: "border-forest-teal ring-forest-teal/15 shadow-teal-md",
  amber: "border-amber-400 ring-amber-200 shadow-teal-md",
  mint: "border-brand-turquoise ring-brand-turquoise/20 shadow-teal-md",
  coral: "border-red-300 ring-red-200 shadow-teal-md",
};

/**
 * Compact dark-glass metric tile layered around the isometric camp command viewport.
 */
export function FloatingStatCard({
  label,
  value,
  unit,
  statusLabel,
  tone = "cyan",
  roleAccent = "cyan",
  icon,
  meta,
  active = false,
  onClick,
  className,
}: FloatingStatCardProps) {
  const content = (
    <>
      <div className="flex items-start justify-between gap-2.5">
        <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
          {label}
        </span>
        {icon ? (
          <span
            aria-hidden="true"
            className={cn(
              "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border",
              TONE_ACCENTS[tone]
            )}
          >
            {icon}
          </span>
        ) : null}
      </div>

      <div className="mt-2 flex flex-wrap items-baseline gap-1.5">
        <span className="text-clinical-value text-xl font-bold text-ink-primary sm:text-2xl">
          {value}
        </span>
        {unit ? (
          <span className="text-xs font-medium text-ink-secondary">{unit}</span>
        ) : null}
      </div>

      {statusLabel || meta ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          {statusLabel ? (
            <span
              className={cn(
                "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                TONE_ACCENTS[tone]
              )}
            >
              {statusLabel}
            </span>
          ) : null}
          {meta ? (
            <span className="truncate text-[11px] text-ink-secondary">{meta}</span>
          ) : null}
        </div>
      ) : null}
    </>
  );

  const sharedClasses = cn(
    "rounded-2xl border bg-obsidian/80 p-3.5 text-left backdrop-blur-xl ring-1 ring-inset transition-all duration-200 shadow-glass",
    active ? ACTIVE_CARD_RING[roleAccent] : "border-white/12 ring-white/[0.04]",
    onClick &&
      "hover:border-neon-cyan/45 hover:bg-surface/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan",
    className
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={sharedClasses}>
        {content}
      </button>
    );
  }

  return <div className={sharedClasses}>{content}</div>;
}
