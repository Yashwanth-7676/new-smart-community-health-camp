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
  cyan: "text-neon-cyan border-neon-cyan/35 bg-neon-cyan/10",
  blue: "text-sky-300 border-electric-blue/35 bg-electric-blue/15",
  emerald: "text-accent-mint border-accent-mint/35 bg-accent-mint/12",
  amber: "text-amber-200 border-accent-amber/40 bg-accent-amber/12",
  crimson: "text-rose-200 border-accent-coral/45 bg-accent-coral/15",
};

const ACTIVE_CARD_RING: Record<RoleAccent, string> = {
  cyan: "border-neon-cyan/55 ring-neon-cyan/25 shadow-cyan-glow",
  violet: "border-accent-violet/60 ring-accent-violet/25 shadow-violet-glow",
  amber: "border-accent-amber/60 ring-accent-amber/25 shadow-amber-glow",
  mint: "border-accent-mint/60 ring-accent-mint/25 shadow-mint-glow",
  coral: "border-accent-coral/60 ring-accent-coral/25 shadow-coral-glow",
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
