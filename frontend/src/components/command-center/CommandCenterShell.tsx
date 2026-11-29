"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LayoutGrid, Pill, QrCode, RefreshCw, Stethoscope, Users } from "lucide-react";
import { Scene3DShell } from "@/components/3d/Scene3DShell";
import type { Camp2DZoneSummary } from "@/components/3d/scenes/CampSite2DFallback";
import type { CampSiteZoneStatusMap } from "@/components/3d/scenes/CampSiteScene3D";
import { Badge, type BadgeTone } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { Skeleton } from "@/components/feedback/States";
import { DetailPanelCard } from "@/components/command-center/DetailPanelCard";
import { FloatingStatCard } from "@/components/command-center/FloatingStatCard";
import {
  ZoneRail,
  type RoleAccent,
  type ZoneRailItem,
} from "@/components/command-center/ZoneRail";
import type {
  CampZoneId,
  CommandCenterCampChoice,
  CommandCenterStatCardData,
  CommandCenterZoneData,
  CommandTone,
} from "@/components/command-center/types";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { cn } from "@/components/ui/cn";

interface CommandCenterShellProps {
  badgeLabel: string;
  badgeTone?: BadgeTone;
  roleAccent?: RoleAccent;
  title: string;
  subtitle: string;
  loading: boolean;
  hasData: boolean;
  errorMsg?: string | null;
  onRefresh: () => void;
  camps?: CommandCenterCampChoice[];
  selectedCampId?: string;
  onSelectCamp?: (campId: string) => void;
  initialZone?: CampZoneId;
  zones: CommandCenterZoneData[];
  floatingStats: CommandCenterStatCardData[];
  headerActions?: ReactNode;
  topAlert?: ReactNode;
  children?: ReactNode;
}

const ZONE_ICONS: Record<CampZoneId, ReactNode> = {
  overview: <LayoutGrid className="h-4 w-4" aria-hidden="true" />,
  registration: <QrCode className="h-4 w-4" aria-hidden="true" />,
  consultation: <Stethoscope className="h-4 w-4" aria-hidden="true" />,
  waiting: <Users className="h-4 w-4" aria-hidden="true" />,
  pharmacy: <Pill className="h-4 w-4" aria-hidden="true" />,
};

const TONE_TO_BADGE: Record<CommandTone, BadgeTone> = {
  cyan: "cyan",
  blue: "blue",
  emerald: "mint",
  amber: "amber",
  crimson: "coral",
};

/**
 * Shared spatial Camp Command Center container:
 * - Midnight `#080D18` surface with soft cyan/electric-blue corner glows
 * - Top status strip with active camp switcher & live telemetry sync
 * - Left pill `ZoneRail` (bottom dock on mobile)
 * - Center isometric `CampSiteScene3D` (2D camp-map fallback on no-WebGL/reduced-motion/mobile)
 * - Floating glass `FloatingStatCard` corners
 * - Right stacked `DetailPanelCard` (mobile bottom sheet on `< lg`)
 * - Flat lower container slot (`children`) for tables, schedules, and audit logs
 */
const CORNER_GLOW_PRIMARY: Record<RoleAccent, string> = {
  cyan: "bg-neon-cyan/[0.13]",
  violet: "bg-accent-violet/[0.16]",
  amber: "bg-accent-amber/[0.14]",
  mint: "bg-accent-mint/[0.14]",
  coral: "bg-accent-coral/[0.14]",
};

const CORNER_GLOW_SECONDARY: Record<RoleAccent, string> = {
  cyan: "bg-electric-blue/[0.16]",
  violet: "bg-neon-cyan/[0.12]",
  amber: "bg-accent-coral/[0.13]",
  mint: "bg-neon-cyan/[0.13]",
  coral: "bg-accent-amber/[0.13]",
};

const ACTIVE_PILL_ACCENT: Record<RoleAccent, string> = {
  cyan: "bg-neon-cyan/20 text-neon-cyan ring-1 ring-inset ring-neon-cyan/45",
  violet: "bg-accent-violet/20 text-violet-200 ring-1 ring-inset ring-accent-violet/50",
  amber: "bg-accent-amber/20 text-amber-200 ring-1 ring-inset ring-accent-amber/50",
  mint: "bg-accent-mint/20 text-accent-mint ring-1 ring-inset ring-accent-mint/50",
  coral: "bg-accent-coral/20 text-rose-200 ring-1 ring-inset ring-accent-coral/50",
};

export function CommandCenterShell({
  badgeLabel,
  badgeTone = "cyan",
  roleAccent = "cyan",
  title,
  subtitle,
  loading,
  hasData,
  errorMsg,
  onRefresh,
  camps = [],
  selectedCampId,
  onSelectCamp,
  initialZone = "overview",
  zones,
  floatingStats,
  headerActions,
  topAlert,
  children,
}: CommandCenterShellProps) {
  const [activeZoneId, setActiveZoneId] = useState<CampZoneId>(initialZone);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const userSelectedZoneRef = useRef(false);

  useEffect(() => {
    if (!userSelectedZoneRef.current) {
      setActiveZoneId(initialZone);
    }
  }, [initialZone]);

  const activeZone = zones.find((z) => z.id === activeZoneId) ?? zones[0];

  const selectedCamp = camps.find((c) => c.id === selectedCampId) ?? camps[0];

  useEffect(() => {
    if (!mobileSheetOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileSheetOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileSheetOpen]);

  const railItems: ZoneRailItem[] = useMemo(
    () =>
      zones.map((z) => ({
        id: z.id,
        label: z.label,
        shortLabel: z.shortLabel,
        statusLabel: z.statusLabel,
        tone: z.tone,
        icon: ZONE_ICONS[z.id],
      })),
    [zones]
  );

  const zoneTones: CampSiteZoneStatusMap = useMemo(() => {
    const map: CampSiteZoneStatusMap = {};
    zones.forEach((z) => {
      map[z.id] = z.tone;
    });
    return map;
  }, [zones]);

  const camp2DZones: Camp2DZoneSummary[] = useMemo(
    () =>
      zones.map((z) => ({
        id: z.id,
        label: z.label,
        shortLabel: z.shortLabel,
        statusLabel: z.statusLabel,
        tone: z.tone,
        metricValue: z.summaryValue,
      })),
    [zones]
  );

  const handleSelectZone = (zoneId: CampZoneId, openMobileSheet = false) => {
    userSelectedZoneRef.current = true;
    setActiveZoneId(zoneId);
    if (openMobileSheet) {
      setMobileSheetOpen(true);
    }
  };

  return (
    <div className="space-y-6 pb-20 lg:pb-0">
      {/* Main Spatial Command Center Canvas */}
      <section
        aria-label="Camp Command Center"
        className="relative overflow-hidden rounded-3xl border border-white/12 bg-midnight p-4 shadow-glass sm:p-5 lg:p-6"
      >
        {/* Corner Atmospheric Glows */}
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full blur-3xl",
            CORNER_GLOW_PRIMARY[roleAccent]
          )}
        />
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full blur-3xl",
            CORNER_GLOW_SECONDARY[roleAccent]
          )}
        />
        <div
          aria-hidden="true"
          className="bg-telemetry-grid pointer-events-none absolute inset-0 opacity-45"
        />

        <div className="relative z-10 space-y-5">
          {/* Top Status Strip */}
          <header className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-obsidian/75 px-4 py-3.5 backdrop-blur-xl sm:px-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge label={badgeLabel} tone={badgeTone} dot />
                {selectedCamp ? (
                  <Badge
                    label={selectedCamp.lifecycleLabel}
                    tone={TONE_TO_BADGE[selectedCamp.tone]}
                  />
                ) : null}
              </div>
              <h1 className="font-display text-xl font-bold tracking-tight text-ink-primary sm:text-2xl">
                {title}
              </h1>
              <p className="text-xs text-ink-secondary sm:text-sm">{subtitle}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {camps.length > 0 && onSelectCamp ? (
                <div className="flex flex-col">
                  <label htmlFor="command-center-camp-select" className="sr-only">
                    Active command center camp
                  </label>
                  <select
                    id="command-center-camp-select"
                    aria-label="Select active health camp"
                    value={selectedCamp?.id ?? ""}
                    onChange={(e) => onSelectCamp(e.target.value)}
                    className="glass-control h-9 max-w-[260px] rounded-xl px-3 text-xs font-medium text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan"
                  >
                    {camps.map((camp) => (
                      <option key={camp.id} value={camp.id} className="bg-obsidian">
                        {camp.title} ({camp.locationLabel})
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              {headerActions}

              <Button
                size="sm"
                variant="outline"
                loading={loading}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={onRefresh}
              >
                Refresh Telemetry
              </Button>
            </div>
          </header>

          {errorMsg ? (
            <Alert variant="error" title="Telemetry Unavailable" description={errorMsg} />
          ) : null}

          {topAlert}

          {/* Main Spatial Grid: ZoneRail | Isometric 3D Camp + Floating Cards | DetailPanelCard */}
          {loading && !hasData ? (
            <div className="grid gap-4 lg:grid-cols-12">
              <Skeleton className="h-[360px] w-full rounded-2xl lg:col-span-8" />
              <div className="space-y-4 lg:col-span-4">
                <Skeleton className="h-40 w-full rounded-2xl" />
                <Skeleton className="h-48 w-full rounded-2xl" />
              </div>
            </div>
          ) : activeZone ? (
            <div className="flex flex-col gap-4 lg:flex-row lg:items-stretch">
              <ZoneRail
                items={railItems}
                activeZone={activeZone.id}
                roleAccent={roleAccent}
                onSelectZone={(z) => handleSelectZone(z, true)}
              />

              {/* Center Isometric Viewport + Floating Glass Stat Cards */}
              <div className="relative flex min-h-[380px] flex-1 flex-col justify-between overflow-hidden rounded-2xl border border-white/12 bg-obsidian/70 sm:min-h-[450px] lg:min-h-[520px]">
                {/* Screen-reader announcement of active zone */}
                <p className="sr-only" aria-live="polite">
                  Active camp zone: {activeZone.label}, status {activeZone.statusLabel},{" "}
                  {activeZone.summaryLabel} {activeZone.summaryValue}.
                </p>

                <div className="absolute inset-0">
                  <Scene3DShell
                    scene="camp"
                    activeZone={activeZone.id}
                    onSelectZone={(z) => handleSelectZone(z, true)}
                    zoneTones={zoneTones}
                    camp2DZones={camp2DZones}
                    prefer2DOnMobile
                    ariaLabel="Interactive isometric health camp site showing Overview Pavilion, Registration Gate, Consultation Cabins, Waiting Bay, and Pharmacy Tent"
                  />
                </div>

                {/* Top Floating Stat Cards */}
                <div
                  className={cn(
                    "pointer-events-none relative z-20 grid gap-2.5 p-3 sm:gap-3 sm:p-4",
                    floatingStats.length === 3
                      ? "grid-cols-1 sm:grid-cols-3"
                      : "grid-cols-2 xl:grid-cols-4"
                  )}
                >
                  {floatingStats.slice(0, 4).map((stat) => (
                    <div key={stat.id} className="pointer-events-auto">
                      <FloatingStatCard
                        label={stat.label}
                        value={stat.value}
                        unit={stat.unit}
                        statusLabel={stat.statusLabel}
                        tone={stat.tone}
                        roleAccent={roleAccent}
                        icon={stat.icon}
                        meta={stat.meta}
                        active={stat.zoneId ? stat.zoneId === activeZone.id : false}
                        onClick={
                          stat.zoneId
                            ? () => handleSelectZone(stat.zoneId!, false)
                            : undefined
                        }
                      />
                    </div>
                  ))}
                </div>

                {/* Bottom Accessible Interactive Zone Pill Strip (Keyboard Parity with 3D Meshes) */}
                <div className="pointer-events-none relative z-20 hidden items-center justify-center p-3 sm:flex">
                  <div className="pointer-events-auto inline-flex flex-wrap items-center gap-1.5 rounded-full border border-white/12 bg-midnight/85 px-2.5 py-1.5 backdrop-blur-xl shadow-glass">
                    {zones.map((z) => {
                      const active = z.id === activeZone.id;
                      return (
                        <button
                          key={z.id}
                          type="button"
                          onClick={() => handleSelectZone(z.id, false)}
                          aria-pressed={active}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan",
                            active
                              ? ACTIVE_PILL_ACCENT[roleAccent]
                              : "text-ink-secondary hover:bg-white/[0.06] hover:text-ink-primary"
                          )}
                        >
                          {ZONE_ICONS[z.id]}
                          <span>{z.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <DetailPanelCard
                zone={activeZone}
                mobileOpen={mobileSheetOpen}
                onMobileOpenChange={setMobileSheetOpen}
                className="w-full shrink-0 lg:w-[345px] xl:w-[380px]"
              />
            </div>
          ) : (
            <GlassCard className="p-6 text-center text-sm text-ink-secondary">
              Command center telemetry is unavailable.
            </GlassCard>
          )}
        </div>
      </section>

      {/* Flat Structured Lower Panels (Tables, Schedules, Audit Feeds) */}
      {children}
    </div>
  );
}
