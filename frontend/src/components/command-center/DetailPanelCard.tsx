"use client";

import Link from "next/link";
import { ArrowUpRight, ChevronUp, X } from "lucide-react";
import { Badge, type BadgeTone } from "@/components/data-display/Badge";
import { SegmentedBar } from "@/components/command-center/SegmentedBar";
import { StatusToggle } from "@/components/command-center/StatusToggle";
import type {
  CommandCenterZoneData,
  CommandTone,
} from "@/components/command-center/types";
import { cn } from "@/components/ui/cn";

interface DetailPanelCardProps {
  zone: CommandCenterZoneData;
  mobileOpen?: boolean;
  onMobileOpenChange?: (open: boolean) => void;
  className?: string;
}

const TONE_TO_BADGE: Record<CommandTone, BadgeTone> = {
  cyan: "cyan",
  blue: "blue",
  emerald: "emerald",
  amber: "amber",
  crimson: "crimson",
};

function DetailPanelBody({ zone }: { zone: CommandCenterZoneData }) {
  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/10 pb-3.5">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neon-cyan">
            {zone.shortLabel} Zone
          </p>
          <h2 className="mt-0.5 font-display text-lg font-bold text-ink-primary">
            {zone.label}
          </h2>
          <p className="text-xs text-ink-secondary">{zone.subtitle}</p>
        </div>
        <Badge label={zone.statusLabel} tone={TONE_TO_BADGE[zone.tone]} dot />
      </div>

      {/* Primary KPI Strip */}
      <div className="flex items-baseline justify-between rounded-xl border border-white/10 bg-midnight/75 px-3.5 py-2.5">
        <span className="text-[11px] uppercase tracking-wider text-ink-muted">
          {zone.summaryLabel}
        </span>
        <span className="text-clinical-value text-lg font-bold text-ink-primary">
          {zone.summaryValue}
        </span>
      </div>

      {/* Segmented Dot-Bars */}
      {zone.metrics.length > 0 ? (
        <div className="space-y-3.5">
          {zone.metrics.map((metric) => (
            <SegmentedBar
              key={metric.id}
              label={metric.label}
              valueLabel={metric.valueLabel}
              value={metric.value}
              max={metric.max}
              segments={metric.segments ?? 12}
              tone={metric.tone ?? zone.tone}
              supportingText={metric.supportingText}
            />
          ))}
        </div>
      ) : null}

      {/* Role-Controlled Operational Toggles */}
      {zone.toggles && zone.toggles.length > 0 ? (
        <div className="space-y-2 border-t border-white/10 pt-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Operational Controls
          </p>
          <div className="space-y-2">
            {zone.toggles.map((toggle) => (
              <StatusToggle
                key={toggle.id}
                label={toggle.label}
                description={toggle.description}
                checked={toggle.checked}
                statusText={toggle.statusText}
                canEdit={toggle.canEdit}
                loading={toggle.loading}
                tone={toggle.tone ?? zone.tone}
                onToggle={toggle.onToggle}
              />
            ))}
          </div>
        </div>
      ) : null}

      {/* Real Highlight Rows */}
      <div className="space-y-2 border-t border-white/10 pt-3.5">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Live Zone Telemetry
          </p>
          {zone.actionHref ? (
            <Link
              href={zone.actionHref}
              className="inline-flex items-center gap-1 text-xs font-semibold text-neon-cyan hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan"
            >
              <span>{zone.actionLabel ?? "Open Workspace"}</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : null}
        </div>

        {zone.highlights && zone.highlights.length > 0 ? (
          <ul className="space-y-2">
            {zone.highlights.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2.5 rounded-xl border border-white/10 bg-midnight/70 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-ink-primary">{item.title}</p>
                  {item.subtitle ? (
                    <p className="truncate text-[11px] text-ink-secondary">
                      {item.subtitle}
                    </p>
                  ) : null}
                </div>
                {item.badgeLabel ? (
                  <Badge
                    label={item.badgeLabel}
                    tone={TONE_TO_BADGE[item.tone ?? "cyan"]}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed border-white/10 bg-midnight/50 px-3 py-3 text-xs text-ink-muted">
            {zone.emptyMessage ?? "No active zone items recorded yet."}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Stacked operational detail card on desktop (`lg+`), adapting cleanly into a
 * toggleable bottom sheet above the mobile zone bar on narrow screens.
 */
export function DetailPanelCard({
  zone,
  mobileOpen = false,
  onMobileOpenChange,
  className,
}: DetailPanelCardProps) {
  return (
    <>
      {/* Desktop Stacked Card */}
      <aside
        aria-label={`${zone.label} details`}
        className={cn(
          "hidden rounded-2xl border border-white/12 bg-obsidian/88 p-5 shadow-glass backdrop-blur-xl ring-1 ring-inset ring-white/[0.05] lg:block",
          className
        )}
      >
        <DetailPanelBody zone={zone} />
      </aside>

      {/* Mobile Compact Bottom Sheet Trigger */}
      <div className="lg:hidden">
        <button
          type="button"
          onClick={() => onMobileOpenChange?.(!mobileOpen)}
          aria-expanded={mobileOpen}
          className="flex w-full items-center justify-between rounded-2xl border border-white/12 bg-obsidian/88 px-4 py-3 text-left shadow-glass backdrop-blur-xl"
        >
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-neon-cyan">
              Selected Zone · {zone.statusLabel}
            </p>
            <p className="truncate font-display text-sm font-bold text-ink-primary">
              {zone.label} — {zone.summaryValue}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-neon-cyan/35 bg-neon-cyan/10 px-2.5 py-1 text-[11px] font-semibold text-neon-cyan">
            <ChevronUp
              className={cn(
                "h-3.5 w-3.5 transition-transform",
                mobileOpen && "rotate-180"
              )}
              aria-hidden="true"
            />
            {mobileOpen ? "Hide" : "Inspect"}
          </span>
        </button>

        {mobileOpen ? (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${zone.label} mobile detail sheet`}
            className="fixed inset-x-0 bottom-[4.75rem] z-40 mx-3 max-h-[68vh] overflow-y-auto rounded-2xl border border-neon-cyan/30 bg-obsidian/95 p-4 shadow-glass backdrop-blur-2xl ring-1 ring-inset ring-white/[0.08]"
          >
            <div
              className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20"
              aria-hidden="true"
            />
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                aria-label="Close zone detail sheet"
                onClick={() => onMobileOpenChange?.(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-ink-secondary hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <DetailPanelBody zone={zone} />
          </div>
        ) : null}
      </div>
    </>
  );
}
