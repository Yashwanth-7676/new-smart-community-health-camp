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
    container: "border-teal-200 bg-mint-surface text-forest-teal",
    iconColor: "text-brand-turquoise",
    Icon: Info,
  },
  success: {
    container: "border-emerald-200 bg-emerald-50 text-emerald-950",
    iconColor: "text-emerald-600",
    Icon: CheckCircle2,
  },
  warning: {
    container: "border-amber-200 bg-amber-50 text-amber-950",
    iconColor: "text-amber-600",
    Icon: AlertTriangle,
  },
  error: {
    container: "border-red-200 bg-red-50 text-red-950",
    iconColor: "text-red-600",
    Icon: AlertCircle,
  },
  medical: {
    container: "border-teal-200 bg-mint-surface text-forest-teal",
    iconColor: "text-clinical-teal",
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
