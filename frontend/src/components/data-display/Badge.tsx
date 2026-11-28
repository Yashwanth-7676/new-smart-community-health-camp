import { cn } from "@/components/ui/cn";

export type BadgeTone =
  "neutral" | "cyan" | "blue" | "emerald" | "amber" | "crimson" | "info";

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
  neutral: "border-white/15 bg-white/5 text-ink-secondary",
  cyan: "border-neon-cyan/35 bg-neon-cyan/10 text-neon-cyan",
  blue: "border-electric-blue/40 bg-electric-blue/15 text-blue-300",
  emerald: "border-clinical-emerald/35 bg-clinical-emerald/12 text-emerald-300",
  amber: "border-triage-amber/35 bg-triage-amber/12 text-amber-300",
  crimson: "border-critical-crimson/40 bg-critical-crimson/15 text-rose-300",
  info: "border-clinical-info/35 bg-clinical-info/12 text-sky-300",
};

const DOT_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-ink-muted",
  cyan: "bg-neon-cyan",
  blue: "bg-electric-blue",
  emerald: "bg-clinical-emerald",
  amber: "bg-triage-amber",
  crimson: "bg-medical-critical",
  info: "bg-clinical-info",
};

const MEDICAL_STATUS_MAP: Record<MedicalStatus, { label: string; tone: BadgeTone }> = {
  ROUTINE: { label: "Routine", tone: "emerald" },
  URGENT: { label: "Urgent Triage", tone: "amber" },
  CRITICAL: { label: "Critical", tone: "crimson" },
  IN_CONSULTATION: { label: "In Consultation", tone: "cyan" },
  COMPLETED: { label: "Completed", tone: "blue" },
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
