"use client";

import { useEffect, useState, type RefObject } from "react";

export type DeviceTier = "desktop" | "tablet" | "mobile";

export interface ThreeRuntimeProfile {
  webglSupported: boolean;
  reducedMotion: boolean;
  isLowEndDevice: boolean;
  isTabHidden: boolean;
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

function detectLowEndDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  if (nav.connection?.saveData) return true;
  if (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 2) {
    return true;
  }
  if (typeof nav.deviceMemory === "number" && nav.deviceMemory <= 2) {
    return true;
  }
  return false;
}

function resolveTier(width: number): DeviceTier {
  if (width < 640) return "mobile";
  if (width < 1024) return "tablet";
  return "desktop";
}

/**
 * Adaptive 3D runtime profiler: detects WebGL availability, reduced-motion,
 * low-end device constraints, hidden browser tabs, device tier, and viewport visibility.
 */
export function use3DRuntime(
  containerRef: RefObject<HTMLElement | null>,
  forceReducedMotion = false
): ThreeRuntimeProfile {
  const [webglSupported, setWebglSupported] = useState(true);
  const [systemReducedMotion, setSystemReducedMotion] = useState(false);
  const [isLowEndDevice, setIsLowEndDevice] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(false);
  const [deviceTier, setDeviceTier] = useState<DeviceTier>("desktop");
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    setWebglSupported(detectWebGLSupport());
    setIsLowEndDevice(detectLowEndDevice());
    setIsTabHidden(document.visibilityState === "hidden");

    const motionQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    if (motionQuery) {
      setSystemReducedMotion(motionQuery.matches);
    }
    const onMotionChange = (e: MediaQueryListEvent) => setSystemReducedMotion(e.matches);
    motionQuery?.addEventListener("change", onMotionChange);

    const onVisibility = () => setIsTabHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onVisibility);

    const updateTier = () => setDeviceTier(resolveTier(window.innerWidth));
    updateTier();
    window.addEventListener("resize", updateTier);

    return () => {
      motionQuery?.removeEventListener("change", onMotionChange);
      document.removeEventListener("visibilitychange", onVisibility);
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
    deviceTier === "mobile" ? [1, 1.25] : deviceTier === "tablet" ? [1, 1.5] : [1, 2];

  const particleCount =
    deviceTier === "mobile" ? 60 : deviceTier === "tablet" ? 120 : 190;

  const sphereDotCount =
    deviceTier === "mobile" ? 420 : deviceTier === "tablet" ? 720 : 1050;

  return {
    webglSupported,
    reducedMotion,
    isLowEndDevice,
    isTabHidden,
    deviceTier,
    dpr,
    particleCount,
    sphereDotCount,
    isVisible,
  };
}
