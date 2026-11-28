import { cn } from "@/components/ui/cn";

interface ProgressBarProps {
  value: number;
  label?: string;
  showValue?: boolean;
  tone?: "cyan" | "emerald" | "amber";
  className?: string;
}

const FILL_CLASSES = {
  cyan: "from-electric-blue to-neon-cyan",
  emerald: "from-emerald-500 to-teal-300",
  amber: "from-amber-500 to-yellow-300",
};

export function ProgressBar({
  value,
  label,
  showValue = true,
  tone = "cyan",
  className,
}: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, value));

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label || showValue ? (
        <div className="flex items-center justify-between text-xs">
          {label ? (
            <span className="font-medium text-ink-secondary">{label}</span>
          ) : (
            <span />
          )}
          {showValue ? (
            <span className="text-clinical-value font-semibold text-ink-primary">
              {clamped}%
            </span>
          ) : null}
        </div>
      ) : null}
      <div
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label || "Progress"}
        className="h-2.5 w-full overflow-hidden rounded-full border border-white/10 bg-obsidian"
      >
        <div
          className={cn(
            "h-full rounded-full bg-gradient-to-r transition-all duration-500",
            FILL_CLASSES[tone]
          )}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}

interface CircularProgressProps {
  value: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
}

export function CircularProgress({
  value,
  size = 76,
  strokeWidth = 6,
  label,
}: CircularProgressProps) {
  const clamped = Math.max(0, Math.min(100, value));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="inline-flex flex-col items-center gap-1.5">
      <div
        className="relative inline-flex items-center justify-center"
        style={{ width: size, height: size }}
      >
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="rgba(244, 248, 255, 0.1)"
            strokeWidth={strokeWidth}
            fill="transparent"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke="#00D9FF"
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            fill="transparent"
          />
        </svg>
        <span className="text-clinical-value absolute text-xs font-bold text-ink-primary">
          {clamped}%
        </span>
      </div>
      {label ? <span className="text-xs text-ink-secondary">{label}</span> : null}
    </div>
  );
}
