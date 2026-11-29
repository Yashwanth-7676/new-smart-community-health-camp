"use client";

import { Suspense, useCallback, useState, type ComponentProps } from "react";
import { Canvas } from "@react-three/fiber";
import { Medical3DLoader } from "@/components/3d/core/Medical3DLoader";
import { SceneErrorBoundary } from "@/components/3d/core/SceneErrorBoundary";
import { CameraRig, type CameraPreset } from "@/components/3d/environment/CameraRig";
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
import { LandingEarthGlobe } from "@/components/3d/scenes/LandingEarthGlobe";
import type { CampZoneId } from "@/components/command-center/types";
import type { EarthCamp } from "@/components/landing/earthCampData";
import type { ThreeRuntimeProfile } from "@/hooks/use3DRuntime";

export type Shared3DSceneKind = "clinic" | "globe" | "earth" | "auth" | "camp";

interface Scene3DShellInnerProps {
  scene: Shared3DSceneKind;
  profile: ThreeRuntimeProfile;
  scrollLinked?: boolean;
  activeZone?: CampZoneId;
  onSelectZone?: (zone: CampZoneId) => void;
  zoneTones?: CampSiteZoneStatusMap;
  camps?: EarthCamp[];
  selectedCampId?: string | null;
  onSelectCamp?: (campId: string) => void;
  onContextLost: () => void;
}

export default function Scene3DShellInner({
  scene,
  profile,
  scrollLinked = false,
  activeZone,
  onSelectZone,
  zoneTones,
  camps = [],
  selectedCampId,
  onSelectCamp,
  onContextLost,
}: Scene3DShellInnerProps) {
  const isAmbient = scene === "auth";
  const isCamp = scene === "camp";
  const isEarth = scene === "earth";
  const isMobile = profile.deviceTier === "mobile";
  const [earthCameraPreset, setEarthCameraPreset] = useState<CameraPreset>();
  const handleEarthCampSelect = useCallback(
    (campId: string) => {
      if (!onSelectCamp) {
        throw new Error("The landing Earth scene requires an onSelectCamp handler.");
      }
      onSelectCamp(campId);
    },
    [onSelectCamp]
  );
  const shouldAnimate =
    profile.isVisible && !profile.isTabHidden && !profile.reducedMotion;
  const frameloop: ComponentProps<typeof Canvas>["frameloop"] = shouldAnimate
    ? "always"
    : "demand";

  const cameraPosition: [number, number, number] = isCamp
    ? [5.3, 4.15, 5.3]
    : isEarth
      ? [0, 0.25, 6.3]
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
          {!isEarth ? (
            <CinematicLighting enableShadows={!isMobile && !isAmbient} />
          ) : null}
          {!isEarth ? (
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
          ) : null}
          {!isAmbient ? (
            <CameraRig
              preset={isEarth ? earthCameraPreset : undefined}
              enableZoom={isEarth}
              minDistance={2.8}
              maxDistance={isEarth ? 6.5 : 8.5}
              reducedMotion={!shouldAnimate}
              pointerParallax={profile.deviceTier === "desktop" && !isCamp && !isEarth}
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
          ) : scene === "earth" ? (
            <LandingEarthGlobe
              camps={camps}
              selectedCampId={selectedCampId}
              onSelectCamp={handleEarthCampSelect}
              onCameraPreset={setEarthCameraPreset}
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
