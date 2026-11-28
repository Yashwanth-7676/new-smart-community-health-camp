import type { ReactNode } from "react";
import { Badge, type BadgeTone } from "@/components/data-display/Badge";
import { GlassCard } from "@/components/ui/GlassCard";
import { cn } from "@/components/ui/cn";

interface StatCardProps {
  label: string;
  value: string;
  delta?: string;
  deltaTone?: BadgeTone;
  icon?: ReactNode;
  supportingText?: string;
  className?: string;
}

export function StatCard({
  label,
  value,
  delta,
  deltaTone = "cyan",
  icon,
  supportingText,
  className,
}: StatCardProps) {
  return (
    <GlassCard variant="interactive" className={cn("p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
          {label}
        </span>
        {icon ? (
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-neon-cyan/25 bg-neon-cyan/10 text-neon-cyan">
            {icon}
          </span>
        ) : null}
      </div>

      <div className="mt-3 flex items-baseline gap-3">
        <span className="text-clinical-value text-2xl font-bold text-ink-primary sm:text-3xl">
          {value}
        </span>
        {delta ? <Badge label={delta} tone={deltaTone} /> : null}
      </div>

      {supportingText ? (
        <p className="mt-2 text-xs text-ink-muted">{supportingText}</p>
      ) : null}
    </GlassCard>
  );
}

interface InfoCardProps {
  title: string;
  description: string;
  icon?: ReactNode;
  badge?: string;
  badgeTone?: BadgeTone;
  footer?: ReactNode;
  className?: string;
}

export function InfoCard({
  title,
  description,
  icon,
  badge,
  badgeTone = "blue",
  footer,
  className,
}: InfoCardProps) {
  return (
    <GlassCard
      variant="default"
      className={cn("flex flex-col justify-between p-5", className)}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            {icon ? <span className="text-neon-cyan">{icon}</span> : null}
            <h3 className="font-display text-base font-semibold text-ink-primary">
              {title}
            </h3>
          </div>
          {badge ? <Badge label={badge} tone={badgeTone} /> : null}
        </div>
        <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">{description}</p>
      </div>
      {footer ? <div className="mt-4 border-t border-white/10 pt-3">{footer}</div> : null}
    </GlassCard>
  );
}
