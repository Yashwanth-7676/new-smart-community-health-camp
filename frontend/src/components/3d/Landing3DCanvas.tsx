"use client";

import { ResponsiveCanvas } from "@/components/3d/core/ResponsiveCanvas";
import { CameraRig } from "@/components/3d/environment/CameraRig";
import { CinematicLighting } from "@/components/3d/environment/CinematicLighting";
import { ParticleBackground } from "@/components/3d/environment/ParticleBackground";
import {
  DEMO_GLOBE_NODES,
  HealthcareGlobe,
} from "@/components/3d/scenes/HealthcareGlobe";
import { MedicalHeroScene } from "@/components/3d/scenes/MedicalHeroScene";

interface HeroMedicalCanvasProps {
  variant?: "hero" | "globe";
}

/**
 * Lazy-loaded 3D viewport tailored for landing page sections:
 * Disables scroll-wheel zoom so page scrolling remains smooth and uninterrupted.
 */
export default function Landing3DCanvas({ variant = "hero" }: HeroMedicalCanvasProps) {
  return (
    <ResponsiveCanvas
      cameraPosition={variant === "globe" ? [0, 0.35, 4.9] : [0, 0.2, 5.2]}
      fov={42}
      ariaLabel={
        variant === "globe"
          ? "3D community healthcare network globe visualization"
          : "3D medical hero visualization"
      }
      className="h-full w-full"
    >
      {(profile) => (
        <>
          <CinematicLighting enableShadows={profile.deviceTier !== "mobile"} />
          <ParticleBackground
            count={Math.round(profile.particleCount * 0.8)}
            reducedMotion={profile.reducedMotion}
          />
          <CameraRig
            enableZoom={false}
            reducedMotion={profile.reducedMotion}
            pointerParallax={profile.deviceTier === "desktop"}
          />
          {variant === "globe" ? (
            <HealthcareGlobe
              locations={DEMO_GLOBE_NODES}
              dotCount={profile.sphereDotCount}
              reducedMotion={profile.reducedMotion}
            />
          ) : (
            <MedicalHeroScene
              reducedMotion={profile.reducedMotion}
              compact={profile.deviceTier === "mobile"}
            />
          )}
        </>
      )}
    </ResponsiveCanvas>
  );
}
