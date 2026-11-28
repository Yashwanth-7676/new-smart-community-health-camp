"use client";

import { ResponsiveCanvas } from "@/components/3d/core/ResponsiveCanvas";
import { CameraRig, type CameraPreset } from "@/components/3d/environment/CameraRig";
import { CinematicLighting } from "@/components/3d/environment/CinematicLighting";
import { ParticleBackground } from "@/components/3d/environment/ParticleBackground";
import {
  FloatingMedicalObjects,
  type MedicalObjectKind,
} from "@/components/3d/scenes/FloatingMedicalObjects";
import {
  DEMO_GLOBE_NODES,
  HealthcareGlobe,
} from "@/components/3d/scenes/HealthcareGlobe";
import { HumanAnatomyScene } from "@/components/3d/scenes/HumanAnatomyScene";
import { MedicalHeroScene } from "@/components/3d/scenes/MedicalHeroScene";
import { Badge } from "@/components/data-display/Badge";

export type ShowcaseSceneMode = "hero" | "anatomy" | "globe" | "objects";

interface ShowcaseStageProps {
  mode: ShowcaseSceneMode;
  objectFocus: MedicalObjectKind;
  cameraPreset: CameraPreset;
  showParticles: boolean;
  forceReducedMotion: boolean;
}

export default function ShowcaseStage({
  mode,
  objectFocus,
  cameraPreset,
  showParticles,
  forceReducedMotion,
}: ShowcaseStageProps) {
  return (
    <div className="glass-floating relative h-[380px] w-full overflow-hidden rounded-2xl sm:h-[460px] lg:h-[540px]">
      <ResponsiveCanvas
        cameraPosition={cameraPreset.position}
        forceReducedMotion={forceReducedMotion}
        ariaLabel={`Interactive 3D ${mode} scene`}
      >
        {(profile) => (
          <>
            <CinematicLighting enableShadows={profile.deviceTier !== "mobile"} />

            {showParticles ? (
              <ParticleBackground
                count={profile.particleCount}
                reducedMotion={profile.reducedMotion}
              />
            ) : null}

            <CameraRig
              preset={cameraPreset}
              reducedMotion={profile.reducedMotion}
              minDistance={2.8}
              maxDistance={8.5}
            />

            {mode === "hero" ? (
              <MedicalHeroScene
                reducedMotion={profile.reducedMotion}
                compact={profile.deviceTier === "mobile"}
              />
            ) : null}

            {mode === "anatomy" ? (
              <HumanAnatomyScene reducedMotion={profile.reducedMotion} scale={1.05} />
            ) : null}

            {mode === "globe" ? (
              <HealthcareGlobe
                locations={DEMO_GLOBE_NODES}
                dotCount={profile.sphereDotCount}
                reducedMotion={profile.reducedMotion}
              />
            ) : null}

            {mode === "objects" ? (
              <FloatingMedicalObjects
                focus={objectFocus}
                reducedMotion={profile.reducedMotion}
              />
            ) : null}
          </>
        )}
      </ResponsiveCanvas>

      {/* Non-intrusive HUD Overlay */}
      <div className="pointer-events-none absolute left-4 top-4 flex flex-wrap items-center gap-2">
        <Badge
          label={
            mode === "globe" ? "TEMPORARY DEMO HUB NODES" : "NON-DIAGNOSTIC VISUALIZATION"
          }
          tone="cyan"
          dot
        />
      </div>

      <div className="pointer-events-none absolute bottom-4 right-4 hidden rounded-xl border border-white/10 bg-midnight/75 px-3 py-1.5 font-mono text-[11px] text-ink-secondary backdrop-blur-md sm:block">
        Drag to orbit · Scroll to zoom
      </div>
    </div>
  );
}
