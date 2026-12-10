import { cn } from "@/components/ui/cn";

export type BadgeTone =
  | "neutral"
  | "cyan"
  | "blue"
  | "emerald"
  | "mint"
  | "amber"
  | "crimson"
  | "coral"
  | "violet"
  | "magenta"
  | "info";

export type MedicalStatus =
  "ROUTINE" | "URGENT" | "CRITICAL" | "IN_CONSULTATION" | "COMPLETED" | "SCHEDULED";

interface BadgeProps {
  label?: string;
  tone?: BadgeTone;
  status?: MedicalStatus;
  dot?: boolean;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "border-clinical-border bg-soft-bg text-ink-secondary",
  cyan: "border-brand-turquoise/30 bg-mint-surface text-clinical-teal",
  blue: "border-teal-200 bg-teal-50 text-teal-800",
  emerald: "border-emerald-200 bg-emerald-50 text-emerald-800",
  mint: "border-brand-turquoise/30 bg-mint-surface text-clinical-teal",
  amber: "border-amber-200 bg-amber-50 text-amber-800",
  crimson: "border-red-200 bg-red-50 text-red-700",
  coral: "border-red-200 bg-red-50 text-red-700",
  violet: "border-clinical-border bg-mint-surface text-forest-teal",
  magenta: "border-teal-200 bg-teal-50 text-teal-800",
  info: "border-brand-turquoise/30 bg-mint-surface text-clinical-teal",
};

const DOT_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-ink-muted",
  cyan: "bg-neon-cyan",
  blue: "bg-electric-blue",
  emerald: "bg-accent-mint",
  mint: "bg-accent-mint",
  amber: "bg-accent-amber",
  crimson: "bg-accent-coral",
  coral: "bg-accent-coral",
  violet: "bg-accent-violet",
  magenta: "bg-accent-magenta",
  info: "bg-neon-cyan",
};

const MEDICAL_STATUS_MAP: Record<MedicalStatus, { label: string; tone: BadgeTone }> = {
  ROUTINE: { label: "Routine", tone: "mint" },
  URGENT: { label: "Urgent Triage", tone: "amber" },
  CRITICAL: { label: "Critical", tone: "coral" },
  IN_CONSULTATION: { label: "In Consultation", tone: "cyan" },
  COMPLETED: { label: "Completed", tone: "violet" },
  SCHEDULED: { label: "Scheduled", tone: "neutral" },
};

export function Badge({
  label,
  tone = "neutral",
  status,
  dot = false,
  className,
}: BadgeProps) {
  const resolvedTone = status ? MEDICAL_STATUS_MAP[status].tone : tone;
  const resolvedLabel = label ?? (status ? MEDICAL_STATUS_MAP[status].label : "");

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-wide",
        TONE_CLASSES[resolvedTone],
        className
      )}
    >
      {dot ? (
        <span
          aria-hidden="true"
          className={cn("h-1.5 w-1.5 rounded-full", DOT_CLASSES[resolvedTone])}
        />
      ) : null}
      <span>{resolvedLabel}</span>
    </span>
  );
}
