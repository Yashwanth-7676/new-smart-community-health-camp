"use client";

import type { ReactNode } from "react";
import { LayoutGrid, Pill, QrCode, ShieldCheck, Stethoscope, Users } from "lucide-react";
import type { CampZoneId, CommandTone } from "@/components/command-center/types";
import { cn } from "@/components/ui/cn";

export interface Camp2DZoneSummary {
  id: CampZoneId;
  label: string;
  shortLabel: string;
  statusLabel: string;
  tone: CommandTone;
  metricValue?: string;
}

interface CampSite2DFallbackProps {
  activeZone: CampZoneId;
  onSelectZone?: (zone: CampZoneId) => void;
  zones?: Camp2DZoneSummary[];
  reasonLabel: string;
}

const DEFAULT_ZONES: Camp2DZoneSummary[] = [
  {
    id: "overview",
    label: "Camp Command Pavilion",
    shortLabel: "Overview",
    statusLabel: "Synced",
    tone: "cyan",
  },
  {
    id: "registration",
    label: "Registration Desk",
    shortLabel: "Registration",
    statusLabel: "Open",
    tone: "emerald",
  },
  {
    id: "consultation",
    label: "Consultation Rooms",
    shortLabel: "Doctors",
    statusLabel: "Active",
    tone: "blue",
  },
  {
    id: "waiting",
    label: "Waiting & Triage",
    shortLabel: "Waiting",
    statusLabel: "Monitoring",
    tone: "amber",
  },
  {
    id: "pharmacy",
    label: "Pharmacy & Supply",
    shortLabel: "Pharmacy",
    statusLabel: "Ready",
    tone: "emerald",
  },
];

const ZONE_ICONS: Record<CampZoneId, ReactNode> = {
  overview: <LayoutGrid className="h-4 w-4" aria-hidden="true" />,
  registration: <QrCode className="h-4 w-4" aria-hidden="true" />,
  consultation: <Stethoscope className="h-4 w-4" aria-hidden="true" />,
  waiting: <Users className="h-4 w-4" aria-hidden="true" />,
  pharmacy: <Pill className="h-4 w-4" aria-hidden="true" />,
};

const TONE_PILL: Record<CommandTone, string> = {
  cyan: "border-brand-turquoise/35 bg-mint-surface text-clinical-teal",
  blue: "border-teal-200 bg-teal-50 text-teal-800",
  emerald: "border-emerald-200 bg-emerald-50 text-emerald-800",
  amber: "border-amber-200 bg-amber-50 text-amber-800",
  crimson: "border-red-200 bg-red-50 text-red-700",
};

const ZONE_POSITIONS: Record<CampZoneId, string> = {
  consultation: "sm:col-start-1 sm:row-start-1",
  pharmacy: "sm:col-start-3 sm:row-start-1",
  overview: "sm:col-start-2 sm:row-start-2",
  registration: "sm:col-start-1 sm:row-start-3",
  waiting: "sm:col-start-3 sm:row-start-3",
};

/**
 * Interactive flat 2D camp schematic fallback for no-WebGL, low-end hardware,
 * prefers-reduced-motion, and mobile viewports. Always syncs with ZoneRail & DetailPanelCard.
 */
export function CampSite2DFallback({
  activeZone,
  onSelectZone,
  zones,
  reasonLabel,
}: CampSite2DFallbackProps) {
  const list = zones && zones.length > 0 ? zones : DEFAULT_ZONES;

  return (
    <div className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-2xl border border-clinical-border bg-soft-bg p-4 sm:p-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(13,148,136,0.08),transparent_52%),radial-gradient(circle_at_75%_80%,rgba(11,59,54,0.08),transparent_55%)]"
      />
      <div
        aria-hidden="true"
        className="bg-telemetry-grid pointer-events-none absolute inset-0 opacity-65"
      />

      {/* SVG Pathway Lines Connecting Zones */}
      <svg
        aria-hidden="true"
        viewBox="0 0 600 320"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 hidden h-full w-full opacity-40 sm:block"
      >
        <line
          x1="120"
          y1="65"
          x2="300"
          y2="160"
          stroke="#0D9488"
          strokeOpacity="0.35"
          strokeWidth="1.5"
          strokeDasharray="6 6"
        />
        <line
          x1="480"
          y1="65"
          x2="300"
          y2="160"
          stroke="#0D9488"
          strokeOpacity="0.35"
          strokeWidth="1.5"
          strokeDasharray="6 6"
        />
        <line
          x1="120"
          y1="255"
          x2="300"
          y2="160"
          stroke="#0F524C"
          strokeOpacity="0.35"
          strokeWidth="1.5"
          strokeDasharray="6 6"
        />
        <line
          x1="480"
          y1="255"
          x2="300"
          y2="160"
          stroke="#0F524C"
          strokeOpacity="0.35"
          strokeWidth="1.5"
          strokeDasharray="6 6"
        />
      </svg>

      {/* Top Fallback Status Badge */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-ink-secondary">
          Interactive 2D Camp Map
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          {reasonLabel}
        </span>
      </div>

      {/* 5 Clickable Tactical Zones */}
      <div className="relative z-10 my-auto grid gap-3 py-3 sm:grid-cols-3 sm:grid-rows-3 sm:gap-3.5">
        {list.map((zone) => {
          const selected = zone.id === activeZone;
          return (
            <button
              key={zone.id}
              type="button"
              aria-pressed={selected}
              aria-label={`Select ${zone.label} (${zone.statusLabel})`}
              onClick={() => onSelectZone?.(zone.id)}
              className={cn(
                "flex flex-col justify-between gap-2 rounded-xl border p-3 text-left backdrop-blur-md transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan",
                ZONE_POSITIONS[zone.id],
                selected
                  ? "border-neon-cyan/70 bg-surface-elevated/90 shadow-cyan-glow ring-1 ring-inset ring-neon-cyan/30"
                  : "border-white/12 bg-obsidian/80 hover:border-neon-cyan/40 hover:bg-surface/85"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    "inline-flex h-7 w-7 items-center justify-center rounded-lg border",
                    TONE_PILL[zone.tone]
                  )}
                >
                  {ZONE_ICONS[zone.id]}
                </span>
                <span
                  className={cn(
                    "rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                    TONE_PILL[zone.tone]
                  )}
                >
                  {zone.statusLabel}
                </span>
              </div>

              <div>
                <p className="font-display text-xs font-bold text-ink-primary sm:text-sm">
                  {zone.label}
                </p>
                {zone.metricValue ? (
                  <p className="text-clinical-value mt-0.5 text-xs font-semibold text-neon-cyan">
                    {zone.metricValue}
                  </p>
                ) : null}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
