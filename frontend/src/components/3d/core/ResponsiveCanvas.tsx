"use client";

import { Suspense, useRef, useState, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { Fallback3DVisual } from "@/components/3d/core/Fallback3DVisual";
import { Medical3DLoader } from "@/components/3d/core/Medical3DLoader";
import { SceneErrorBoundary } from "@/components/3d/core/SceneErrorBoundary";
import { use3DRuntime, type ThreeRuntimeProfile } from "@/hooks/use3DRuntime";
import { cn } from "@/components/ui/cn";

interface ResponsiveCanvasProps {
  children: (profile: ThreeRuntimeProfile) => ReactNode;
  cameraPosition?: [number, number, number];
  fov?: number;
  forceReducedMotion?: boolean;
  ariaLabel?: string;
  className?: string;
}

/**
 * Adaptive R3F canvas container:
 * - Verifies WebGL support and renders Fallback3DVisual if unavailable
 * - Pauses continuous rendering when scrolled out of viewport
 * - Clamps DPR per device tier (mobile/tablet/desktop)
 * - Recovers cleanly from WebGL context loss or runtime exceptions
 */
export function ResponsiveCanvas({
  children,
  cameraPosition = [0, 0.2, 5.5],
  fov = 42,
  forceReducedMotion = false,
  ariaLabel = "Interactive 3D healthcare visualization",
  className,
}: ResponsiveCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const profile = use3DRuntime(containerRef, forceReducedMotion);
  const [contextLost, setContextLost] = useState(false);

  const frameloop = profile.isVisible && !profile.reducedMotion ? "always" : "demand";

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label={ariaLabel}
      className={cn("relative h-full w-full overflow-hidden rounded-2xl", className)}
    >
      {!profile.webglSupported || contextLost ? (
        <Fallback3DVisual
          onRetry={() => setContextLost(false)}
          subtitle={
            contextLost
              ? "The browser reclaimed the WebGL context to conserve GPU memory."
              : "WebGL is disabled or unsupported in this browser."
          }
        />
      ) : (
        <SceneErrorBoundary>
          <Suspense fallback={<Medical3DLoader />}>
            <Canvas
              shadows={profile.deviceTier !== "mobile" ? "percentage" : false}
              dpr={profile.dpr}
              frameloop={frameloop}
              camera={{ position: cameraPosition, fov, near: 0.1, far: 60 }}
              gl={{
                antialias: profile.deviceTier !== "mobile",
                alpha: true,
                powerPreference: "high-performance",
              }}
              onCreated={({ gl }) => {
                gl.domElement.addEventListener("webglcontextlost", (e) => {
                  e.preventDefault();
                  setContextLost(true);
                });
                gl.domElement.addEventListener("webglcontextrestored", () => {
                  setContextLost(false);
                });
              }}
            >
              {children(profile)}
            </Canvas>
          </Suspense>
        </SceneErrorBoundary>
      )}
    </div>
  );
}
