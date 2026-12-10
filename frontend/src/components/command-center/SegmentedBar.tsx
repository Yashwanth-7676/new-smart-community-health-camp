import { cn } from "@/components/ui/cn";
import type { CommandTone } from "@/components/command-center/types";

interface SegmentedBarProps {
  label: string;
  valueLabel: string;
  value: number;
  max?: number;
  segments?: number;
  tone?: CommandTone;
  supportingText?: string;
  className?: string;
}

const ACTIVE_SEGMENT_CLASSES: Record<CommandTone, string> = {
  cyan: "bg-brand-turquoise",
  blue: "bg-clinical-teal",
  emerald: "bg-emerald-600",
  amber: "bg-amber-500",
  crimson: "bg-red-600",
};

const VALUE_TONE_CLASSES: Record<CommandTone, string> = {
  cyan: "text-brand-turquoise",
  blue: "text-clinical-teal",
  emerald: "text-emerald-700",
  amber: "text-amber-700",
  crimson: "text-red-700",
};

/**
 * Segmented capsule dot-bar gauge for real camp metrics (never color-only: includes
 * explicit numeric text and ARIA progressbar semantics).
 */
export function SegmentedBar({
  label,
  valueLabel,
  value,
  max = 100,
  segments = 12,
  tone = "cyan",
  supportingText,
  className,
}: SegmentedBarProps) {
  const safeMax = Math.max(1, max);
  const clamped = Math.max(0, Math.min(safeMax, value));
  const ratio = clamped / safeMax;
  const activeCount = clamped > 0 ? Math.max(1, Math.round(ratio * segments)) : 0;

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted">
          {label}
        </span>
        <span
          className={cn(
            "text-clinical-value text-xs font-bold",
            VALUE_TONE_CLASSES[tone]
          )}
        >
          {valueLabel}
        </span>
      </div>

      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={Math.round(clamped)}
        aria-valuetext={valueLabel}
        className="grid gap-1.5"
        style={{ gridTemplateColumns: `repeat(${segments}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: segments }).map((_, index) => {
          const filled = index < activeCount;
          return (
            <span
              key={index}
              aria-hidden="true"
              className={cn(
                "h-2 rounded-full transition-colors duration-200",
                filled
                  ? ACTIVE_SEGMENT_CLASSES[tone]
                  : "bg-white/[0.08] ring-1 ring-inset ring-white/[0.06]"
              )}
            />
          );
        })}
      </div>

      {supportingText ? (
        <p className="text-[11px] text-ink-secondary">{supportingText}</p>
      ) : null}
    </div>
  );
}
