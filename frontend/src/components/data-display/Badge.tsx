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
  neutral: "border-white/15 bg-white/5 text-ink-secondary",
  cyan: "border-neon-cyan/35 bg-neon-cyan/10 text-neon-cyan",
  blue: "border-electric-blue/40 bg-electric-blue/15 text-blue-300",
  emerald: "border-accent-mint/40 bg-accent-mint/12 text-accent-mint",
  mint: "border-accent-mint/40 bg-accent-mint/12 text-accent-mint",
  amber: "border-accent-amber/40 bg-accent-amber/12 text-amber-300",
  crimson: "border-accent-coral/45 bg-accent-coral/15 text-rose-200",
  coral: "border-accent-coral/45 bg-accent-coral/15 text-rose-200",
  violet: "border-accent-violet/45 bg-accent-violet/15 text-violet-300",
  magenta: "border-accent-magenta/45 bg-accent-magenta/12 text-fuchsia-300",
  info: "border-neon-cyan/35 bg-neon-cyan/10 text-sky-300",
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
