"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import type { AuroraThemeVec4 } from "@/components/layout/AuroraGridCanvas";
import { use3DRuntime } from "@/hooks/use3DRuntime";

const LazyAuroraGridCanvas = dynamic(
  () => import("@/components/layout/AuroraGridCanvas"),
  {
    ssr: false,
    loading: () => null,
  }
);

export type BackgroundMode = "landing" | "auth" | "dashboard";

function resolveMode(pathname: string): BackgroundMode {
  if (pathname === "/") return "landing";
  if (pathname.startsWith("/auth")) return "auth";
  return "dashboard";
}

function StaticAuroraGridFallback({ mode }: { mode: BackgroundMode }) {
  const isCalm = mode === "dashboard";
  return (
    <div
      data-testid="ambient-static-fallback"
      className="pointer-events-none absolute inset-0 overflow-hidden bg-midnight"
    >
      <div
        className={
          isCalm
            ? "absolute inset-0 bg-[radial-gradient(ellipse_75%_55%_at_22%_18%,rgba(139,92,246,0.10),transparent_60%),radial-gradient(ellipse_70%_55%_at_78%_28%,rgba(0,217,255,0.09),transparent_62%),radial-gradient(ellipse_70%_50%_at_52%_82%,rgba(45,212,160,0.07),transparent_62%)]"
            : "absolute inset-0 bg-[radial-gradient(ellipse_75%_55%_at_18%_20%,rgba(232,121,249,0.18),transparent_58%),radial-gradient(ellipse_72%_55%_at_78%_26%,rgba(139,92,246,0.22),transparent_60%),radial-gradient(ellipse_70%_50%_at_48%_78%,rgba(45,212,160,0.16),transparent_62%)]"
        }
      />
      <div
        className="bg-telemetry-grid absolute inset-0"
        style={{
          opacity: isCalm ? 0.35 : 0.72,
          maskImage:
            "radial-gradient(ellipse 80% 70% at 50% 42%, black 35%, transparent 100%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 80% 70% at 50% 42%, black 35%, transparent 100%)",
        }}
      />
    </div>
  );
}

/**
 * Shared fixed full-viewport "Aurora + Community Grid" background:
 * - One shared lazy-loaded WebGL canvas across routes (zero layout shift, under 30 kB gzip)
 * - Static CSS gradient + telemetry grid fallback for no-WebGL, low-end, saveData, and reduced-motion
 * - Landing scroll shifts color emphasis softly (hero -> violet About -> mint Services -> coral Camps)
 * - Dashboards render a calmer, dimmer scrimmed mode so data stays WCAG AA readable
 */
export function AmbientBackground() {
  const pathname = usePathname() || "/";
  const mode = resolveMode(pathname);
  const containerRef = useRef<HTMLDivElement>(null);
  const runtime = use3DRuntime(containerRef);
  const [contextLost, setContextLost] = useState(false);

  // [hero, aboutViolet, servicesMint, campsCoral]
  const themeTargetRef = useRef<AuroraThemeVec4>([1, 0, 0, 0]);

  useEffect(() => {
    if (mode !== "landing") {
      themeTargetRef.current = mode === "auth" ? [0.6, 0.4, 0, 0] : [0.5, 0.25, 0.25, 0];
      return;
    }

    const updateSectionEmphasis = () => {
      const vh = window.innerHeight || 800;
      const midY = vh * 0.48;
      const aboutEl = document.getElementById("about");
      const servicesEl = document.getElementById("services");
      const campsEl = document.getElementById("camps");

      let next: AuroraThemeVec4 = [1, 0, 0, 0];
      if (campsEl && campsEl.getBoundingClientRect().top <= midY) {
        next = [0.2, 0.15, 0, 0.85];
      } else if (servicesEl && servicesEl.getBoundingClientRect().top <= midY) {
        next = [0.2, 0, 0.85, 0];
      } else if (aboutEl && aboutEl.getBoundingClientRect().top <= midY) {
        next = [0.25, 0.85, 0, 0];
      }
      themeTargetRef.current = next;
    };

    updateSectionEmphasis();
    window.addEventListener("scroll", updateSectionEmphasis, { passive: true });
    return () => window.removeEventListener("scroll", updateSectionEmphasis);
  }, [mode]);

  const canRenderCanvas =
    runtime.webglSupported &&
    !runtime.reducedMotion &&
    !runtime.isLowEndDevice &&
    !contextLost;

  const shouldAnimate = canRenderCanvas && runtime.isVisible && !runtime.isTabHidden;

  const intensity = mode === "landing" ? 1.0 : mode === "auth" ? 0.9 : 0.24;

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      data-aurora-mode={mode}
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-midnight"
    >
      {/* Always-present static aurora & grid base prevents flash & serves low-end/reduced-motion */}
      <StaticAuroraGridFallback mode={mode} />

      {canRenderCanvas ? (
        <div className="absolute inset-0">
          <LazyAuroraGridCanvas
            intensity={intensity}
            maxDpr={runtime.dpr[1]}
            animate={shouldAnimate}
            isMobile={runtime.deviceTier === "mobile"}
            themeTargetRef={themeTargetRef}
            onContextLost={() => setContextLost(true)}
          />
        </div>
      ) : null}

      {/* Contrast-protecting scrim so foreground text always meets WCAG AA */}
      <div
        className={
          mode === "dashboard"
            ? "absolute inset-0 bg-midnight/60"
            : "absolute inset-0 bg-gradient-to-b from-midnight/20 via-transparent to-midnight/45"
        }
      />
    </div>
  );
}
