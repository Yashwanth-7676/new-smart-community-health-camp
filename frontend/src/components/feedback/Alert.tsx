import type { ReactNode } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Stethoscope,
} from "lucide-react";
import { cn } from "@/components/ui/cn";

export type AlertVariant = "info" | "success" | "warning" | "error" | "medical";

interface AlertProps {
  variant?: AlertVariant;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

const ALERT_STYLES: Record<
  AlertVariant,
  { container: string; iconColor: string; Icon: typeof Info }
> = {
  info: {
    container: "border-clinical-info/35 bg-clinical-info/10 text-sky-100",
    iconColor: "text-clinical-info",
    Icon: Info,
  },
  success: {
    container: "border-clinical-emerald/35 bg-clinical-emerald/10 text-emerald-100",
    iconColor: "text-clinical-emerald",
    Icon: CheckCircle2,
  },
  warning: {
    container: "border-triage-amber/35 bg-triage-amber/10 text-amber-100",
    iconColor: "text-triage-amber",
    Icon: AlertTriangle,
  },
  error: {
    container: "border-critical-crimson/40 bg-critical-crimson/12 text-rose-100",
    iconColor: "text-critical-crimson",
    Icon: AlertCircle,
  },
  medical: {
    container: "border-neon-cyan/35 bg-neon-cyan/10 text-cyan-50",
    iconColor: "text-neon-cyan",
    Icon: Stethoscope,
  },
};

export function Alert({
  variant = "info",
  title,
  description,
  action,
  className,
}: AlertProps) {
  const { container, iconColor, Icon } = ALERT_STYLES[variant];

  return (
    <div
      role={variant === "error" || variant === "warning" ? "alert" : "status"}
      className={cn(
        "flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-start sm:justify-between",
        container,
        className
      )}
    >
      <div className="flex items-start gap-3">
        <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", iconColor)} aria-hidden="true" />
        <div>
          <p className="text-sm font-semibold">{title}</p>
          {description ? (
            <p className="mt-1 text-xs leading-relaxed opacity-85 sm:text-sm">
              {description}
            </p>
          ) : null}
        </div>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
