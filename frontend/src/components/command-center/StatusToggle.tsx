"use client";

import { Lock } from "lucide-react";
import { Spinner } from "@/components/feedback/Spinner";
import { cn } from "@/components/ui/cn";
import type { CommandTone } from "@/components/command-center/types";

interface StatusToggleProps {
  label: string;
  description?: string;
  checked: boolean;
  statusText: string;
  canEdit?: boolean;
  loading?: boolean;
  tone?: CommandTone;
  onToggle?: (next: boolean) => void | Promise<void>;
  className?: string;
}

const TRACK_ON_CLASSES: Record<CommandTone, string> = {
  cyan: "border-neon-cyan/50 bg-neon-cyan/25",
  blue: "border-electric-blue/60 bg-electric-blue/30",
  emerald: "border-clinical-emerald/55 bg-clinical-emerald/25",
  amber: "border-triage-amber/55 bg-triage-amber/25",
  crimson: "border-critical-crimson/55 bg-critical-crimson/25",
};

const STATUS_BADGE_CLASSES: Record<CommandTone, string> = {
  cyan: "border-neon-cyan/30 bg-neon-cyan/10 text-neon-cyan",
  blue: "border-electric-blue/35 bg-electric-blue/15 text-sky-200",
  emerald: "border-clinical-emerald/35 bg-clinical-emerald/15 text-emerald-200",
  amber: "border-triage-amber/35 bg-triage-amber/15 text-amber-200",
  crimson: "border-critical-crimson/35 bg-critical-crimson/15 text-rose-200",
};

/**
 * Accessible switch control for camp operational states. Remains strictly read-only
 * unless `canEdit` is true and an authorized callback is provided.
 */
export function StatusToggle({
  label,
  description,
  checked,
  statusText,
  canEdit = false,
  loading = false,
  tone = "cyan",
  onToggle,
  className,
}: StatusToggleProps) {
  const interactive = Boolean(canEdit && onToggle);

  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-obsidian/70 px-3.5 py-3",
        className
      )}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-xs font-semibold text-ink-primary">{label}</span>
          <span
            className={cn(
              "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
              STATUS_BADGE_CLASSES[tone]
            )}
          >
            {statusText}
          </span>
          {!interactive ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-ink-muted">
              <Lock className="h-2.5 w-2.5" aria-hidden="true" />
              Read-only
            </span>
          ) : null}
        </div>
        {description ? (
          <p className="text-[11px] leading-relaxed text-ink-secondary">{description}</p>
        ) : null}
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={!interactive || loading}
        onClick={() => {
          if (interactive && onToggle) {
            void onToggle(!checked);
          }
        }}
        className={cn(
          "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border p-0.5 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan focus-visible:ring-offset-2 focus-visible:ring-offset-midnight",
          checked ? TRACK_ON_CLASSES[tone] : "border-white/15 bg-surface-elevated/90",
          interactive
            ? "cursor-pointer hover:border-neon-cyan/50"
            : "cursor-not-allowed opacity-70"
        )}
      >
        <span className="sr-only">
          {label}: {statusText}
        </span>
        {loading ? (
          <span className="mx-auto">
            <Spinner size="sm" />
          </span>
        ) : (
          <span
            aria-hidden="true"
            className={cn(
              "inline-block h-5 w-5 rounded-full shadow-sm transition-transform duration-200 motion-reduce:transition-none",
              checked
                ? "translate-x-5 bg-ink-primary shadow-[0_0_10px_rgba(0,217,255,0.45)]"
                : "translate-x-0 bg-ink-secondary"
            )}
          />
        )}
      </button>
    </div>
  );
}
