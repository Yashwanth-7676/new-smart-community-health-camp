"use client";

import { Suspense, type ComponentProps } from "react";
import { Canvas } from "@react-three/fiber";
import { Medical3DLoader } from "@/components/3d/core/Medical3DLoader";
import { SceneErrorBoundary } from "@/components/3d/core/SceneErrorBoundary";
import { CameraRig } from "@/components/3d/environment/CameraRig";
import { CinematicLighting } from "@/components/3d/environment/CinematicLighting";
import { ParticleBackground } from "@/components/3d/environment/ParticleBackground";
import { FloatingGlassClinicScene } from "@/components/3d/scenes/FloatingGlassClinicScene";
import {
  CampSiteScene3D,
  type CampSiteZoneStatusMap,
} from "@/components/3d/scenes/CampSiteScene3D";
import {
  DEMO_GLOBE_NODES,
  HealthcareGlobe,
} from "@/components/3d/scenes/HealthcareGlobe";
import type { CampZoneId } from "@/components/command-center/types";
import type { ThreeRuntimeProfile } from "@/hooks/use3DRuntime";

export type Shared3DSceneKind = "clinic" | "globe" | "auth" | "camp";

interface Scene3DShellInnerProps {
  scene: Shared3DSceneKind;
  profile: ThreeRuntimeProfile;
  scrollLinked?: boolean;
  activeZone?: CampZoneId;
  onSelectZone?: (zone: CampZoneId) => void;
  zoneTones?: CampSiteZoneStatusMap;
  onContextLost: () => void;
}

export default function Scene3DShellInner({
  scene,
  profile,
  scrollLinked = false,
  activeZone,
  onSelectZone,
  zoneTones,
  onContextLost,
}: Scene3DShellInnerProps) {
  const isAmbient = scene === "auth";
  const isCamp = scene === "camp";
  const isMobile = profile.deviceTier === "mobile";
  const shouldAnimate =
    profile.isVisible && !profile.isTabHidden && !profile.reducedMotion;
  const frameloop: ComponentProps<typeof Canvas>["frameloop"] = shouldAnimate
    ? "always"
    : "demand";

  const cameraPosition: [number, number, number] = isCamp
    ? [5.3, 4.15, 5.3]
    : scene === "globe"
      ? [0, 0.35, 4.9]
      : scene === "auth"
        ? [0, 0.35, 6.2]
        : [0, 0.45, 5.15];
  const cameraFov = isCamp ? 35 : 42;

  return (
    <SceneErrorBoundary
      fallbackTitle="3D Clinic Viewport Recovered"
      fallback={isAmbient ? null : undefined}
    >
      <Suspense
        fallback={
          isAmbient ? null : <Medical3DLoader label="Loading 3D Clinic Environment..." />
        }
      >
        <Canvas
          shadows={!isMobile && !isAmbient ? "percentage" : false}
          dpr={profile.dpr}
          frameloop={frameloop}
          camera={{ position: cameraPosition, fov: cameraFov, near: 0.1, far: 60 }}
          gl={{
            antialias: !isMobile,
            alpha: true,
            powerPreference: isAmbient ? "low-power" : "high-performance",
          }}
          onCreated={({ gl }) => {
            gl.domElement.addEventListener("webglcontextlost", (e) => {
              e.preventDefault();
              onContextLost();
            });
          }}
        >
          <CinematicLighting enableShadows={!isMobile && !isAmbient} />
          <ParticleBackground
            count={
              isAmbient
                ? Math.round(profile.particleCount * 0.55)
                : isCamp
                  ? Math.round(profile.particleCount * 0.4)
                  : Math.round(profile.particleCount * 0.85)
            }
            reducedMotion={!shouldAnimate}
          />
          {!isAmbient ? (
            <CameraRig
              enableZoom={false}
              reducedMotion={!shouldAnimate}
              pointerParallax={profile.deviceTier === "desktop" && !isCamp}
            />
          ) : null}

          {scene === "camp" ? (
            <CampSiteScene3D
              activeZone={activeZone}
              onSelectZone={onSelectZone}
              zoneTones={zoneTones}
              compact={isMobile}
              reducedMotion={!shouldAnimate}
            />
          ) : scene === "globe" ? (
            <HealthcareGlobe
              locations={DEMO_GLOBE_NODES}
              dotCount={profile.sphereDotCount}
              reducedMotion={!shouldAnimate}
            />
          ) : (
            <FloatingGlassClinicScene
              compact={isMobile}
              ambientMode={isAmbient}
              scrollLinked={scrollLinked && !isMobile && !isAmbient}
              reducedMotion={!shouldAnimate}
            />
          )}
        </Canvas>
      </Suspense>
    </SceneErrorBoundary>
  );
}
