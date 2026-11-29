"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { Activity, ShieldCheck } from "lucide-react";
import type { Shared3DSceneKind } from "@/components/3d/core/Scene3DShellInner";
import {
  CampSite2DFallback,
  type Camp2DZoneSummary,
} from "@/components/3d/scenes/CampSite2DFallback";
import type { CampSiteZoneStatusMap } from "@/components/3d/scenes/CampSiteScene3D";
import type { CampZoneId } from "@/components/command-center/types";
import type { EarthCamp } from "@/components/landing/earthCampData";
import { cn } from "@/components/ui/cn";
import { use3DRuntime } from "@/hooks/use3DRuntime";

const LazyScene3DInner = dynamic(() => import("@/components/3d/core/Scene3DShellInner"), {
  ssr: false,
  loading: () => (
    <div className="relative h-full w-full overflow-hidden bg-midnight">
      <div
        aria-hidden="true"
        className="bg-hero-radial pointer-events-none absolute inset-0"
      />
      <div
        aria-hidden="true"
        className="bg-telemetry-grid pointer-events-none absolute inset-0 opacity-50"
      />
    </div>
  ),
});

interface Scene3DShellProps {
  scene: Shared3DSceneKind;
  scrollLinked?: boolean;
  activeZone?: CampZoneId;
  onSelectZone?: (zone: CampZoneId) => void;
  zoneTones?: CampSiteZoneStatusMap;
  camp2DZones?: Camp2DZoneSummary[];
  prefer2DOnMobile?: boolean;
  ariaLabel?: string;
  decorative?: boolean;
  className?: string;
  camps?: EarthCamp[];
  selectedCampId?: string | null;
  onSelectCamp?: (campId: string) => void;
}

function EarthStaticFallback() {
  return (
    <Image
      src="/images/globe/earth-static.webp"
      alt=""
      fill
      unoptimized
      sizes="(max-width: 1024px) 100vw, 50vw"
      className="object-contain"
    />
  );
}

function StaticCssGradientFallback({
  decorative = false,
  reasonLabel,
}: {
  decorative?: boolean;
  reasonLabel: string;
}) {
  return (
    <div
      className={cn(
        "relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-midnight",
        !decorative && "p-6 text-center"
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_35%_30%,rgba(0,217,255,0.22),transparent_55%),radial-gradient(circle_at_75%_70%,rgba(37,99,235,0.24),transparent_60%)]"
      />
      <div
        aria-hidden="true"
        className="bg-telemetry-grid pointer-events-none absolute inset-0 opacity-60"
      />
      {!decorative ? (
        <div className="relative flex flex-col items-center gap-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-neon-cyan/35 bg-surface/80 text-neon-cyan shadow-cyan-glow">
            <Activity className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="font-display text-sm font-semibold text-ink-primary">
            PulseCamp Spatial Healthcare View
          </p>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-clinical-emerald/35 bg-clinical-emerald/10 px-3 py-1 text-[11px] font-medium text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {reasonLabel}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Shared R3F/Drei 3D Scene Shell:
 * - Dynamically loaded client-only (`ssr: false`)
 * - DPR capped at `[1, 2]` (lighter on tablet/mobile)
 * - Paused automatically when browser tab is hidden or scrolled off-screen
 * - Renders static CSS gradient fallback for no-WebGL, low-end devices, and `prefers-reduced-motion`
 */
export function Scene3DShell({
  scene,
  scrollLinked = false,
  activeZone = "overview",
  onSelectZone,
  zoneTones,
  camp2DZones,
  prefer2DOnMobile = true,
  ariaLabel = "Interactive 3D healthcare visualization",
  decorative = false,
  className,
  camps,
  selectedCampId,
  onSelectCamp,
}: Scene3DShellProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const profile = use3DRuntime(containerRef);
  const [contextLost, setContextLost] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isCampMobileFallback =
    scene === "camp" && prefer2DOnMobile && profile.deviceTier === "mobile";

  const useStaticFallback =
    !profile.webglSupported ||
    profile.isLowEndDevice ||
    profile.reducedMotion ||
    contextLost ||
    isCampMobileFallback;

  const reasonLabel = profile.reducedMotion
    ? "Reduced-Motion Static View"
    : isCampMobileFallback
      ? "Mobile 2D Camp Map"
      : profile.isLowEndDevice
        ? "Power-Saving Static View"
        : "Accessible Gradient View";

  return (
    <div
      ref={containerRef}
      role={decorative ? undefined : "region"}
      aria-label={decorative ? undefined : ariaLabel}
      aria-hidden={decorative ? "true" : undefined}
      className={cn("relative h-full w-full overflow-hidden", className)}
    >
      {useStaticFallback ? (
        scene === "camp" ? (
          <CampSite2DFallback
            activeZone={activeZone}
            onSelectZone={onSelectZone}
            zones={camp2DZones}
            reasonLabel={reasonLabel}
          />
        ) : scene === "earth" ? (
          <EarthStaticFallback />
        ) : (
          <StaticCssGradientFallback decorative={decorative} reasonLabel={reasonLabel} />
        )
      ) : mounted ? (
        <LazyScene3DInner
          scene={scene}
          profile={profile}
          scrollLinked={scrollLinked}
          activeZone={activeZone}
          onSelectZone={onSelectZone}
          zoneTones={zoneTones}
          camps={camps}
          selectedCampId={selectedCampId}
          onSelectCamp={onSelectCamp}
          onContextLost={() => setContextLost(true)}
        />
      ) : scene === "earth" ? (
        <EarthStaticFallback />
      ) : (
        <StaticCssGradientFallback
          decorative={decorative}
          reasonLabel="Initializing View"
        />
      )}
    </div>
  );
}
