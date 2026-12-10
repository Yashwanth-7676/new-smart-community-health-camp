import type { ReactNode } from "react";
import { GlassCard } from "@/components/ui/GlassCard";
import { cn } from "@/components/ui/cn";

interface ChartContainerProps {
  title: string;
  subtitle?: string;
  legend?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function ChartContainer({
  title,
  subtitle,
  legend,
  children,
  className,
}: ChartContainerProps) {
  return (
    <GlassCard className={cn("p-6", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-clinical-border pb-4">
        <div>
          <h3 className="font-display text-base font-semibold text-forest-teal">
            {title}
          </h3>
          {subtitle ? (
            <p className="mt-0.5 text-xs text-ink-secondary">{subtitle}</p>
          ) : null}
        </div>
        {legend ? <div className="flex items-center gap-3">{legend}</div> : null}
      </div>
      <div className="mt-5 h-64 w-full">{children}</div>
    </GlassCard>
  );
}
