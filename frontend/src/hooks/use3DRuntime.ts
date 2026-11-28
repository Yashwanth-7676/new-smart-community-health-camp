"use client";

import { useEffect, useState, type RefObject } from "react";

export type DeviceTier = "desktop" | "tablet" | "mobile";

export interface ThreeRuntimeProfile {
  webglSupported: boolean;
  reducedMotion: boolean;
  deviceTier: DeviceTier;
  dpr: [number, number];
  particleCount: number;
  sphereDotCount: number;
  isVisible: boolean;
}

function detectWebGLSupport(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
      (canvas.getContext("webgl2") || canvas.getContext("webgl"))
    );
  } catch {
    return false;
  }
}

function resolveTier(width: number): DeviceTier {
  if (width < 640) return "mobile";
  if (width < 1024) return "tablet";
  return "desktop";
}

/**
 * Adaptive 3D runtime profiler: detects WebGL availability, reduced-motion
 * preferences, responsive device tier, and IntersectionObserver visibility.
 */
export function use3DRuntime(
  containerRef: RefObject<HTMLElement | null>,
  forceReducedMotion = false
): ThreeRuntimeProfile {
  const [webglSupported, setWebglSupported] = useState(true);
  const [systemReducedMotion, setSystemReducedMotion] = useState(false);
  const [deviceTier, setDeviceTier] = useState<DeviceTier>("desktop");
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    setWebglSupported(detectWebGLSupport());

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    setSystemReducedMotion(motionQuery.matches);
    const onMotionChange = (e: MediaQueryListEvent) => setSystemReducedMotion(e.matches);
    motionQuery.addEventListener("change", onMotionChange);

    const updateTier = () => setDeviceTier(resolveTier(window.innerWidth));
    updateTier();
    window.addEventListener("resize", updateTier);

    return () => {
      motionQuery.removeEventListener("change", onMotionChange);
      window.removeEventListener("resize", updateTier);
    };
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsVisible(entry.isIntersecting);
      },
      { threshold: 0.05 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [containerRef]);

  const reducedMotion = systemReducedMotion || forceReducedMotion;

  const dpr: [number, number] =
    deviceTier === "mobile" ? [1, 1.25] : deviceTier === "tablet" ? [1, 1.5] : [1, 1.75];

  const particleCount =
    deviceTier === "mobile" ? 70 : deviceTier === "tablet" ? 140 : 220;

  const sphereDotCount =
    deviceTier === "mobile" ? 420 : deviceTier === "tablet" ? 720 : 1050;

  return {
    webglSupported,
    reducedMotion,
    deviceTier,
    dpr,
    particleCount,
    sphereDotCount,
    isVisible,
  };
}
