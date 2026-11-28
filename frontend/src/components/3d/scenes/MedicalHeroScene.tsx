"use client";

import {
  HealthcareShield3D,
  HolographicRings3D,
  MedicalCapsule3D,
  MedicalCross3D,
} from "@/components/3d/scenes/FloatingMedicalObjects";
import { HumanAnatomyScene } from "@/components/3d/scenes/HumanAnatomyScene";

interface MedicalHeroSceneProps {
  reducedMotion?: boolean;
  compact?: boolean;
}

/**
 * Flagship hero 3D composition combining holographic anatomy with
 * restrained orbiting healthcare telemetry objects.
 */
export function MedicalHeroScene({
  reducedMotion = false,
  compact = false,
}: MedicalHeroSceneProps) {
  return (
    <group>
      <HumanAnatomyScene
        reducedMotion={reducedMotion}
        scale={compact ? 0.85 : 0.96}
        position={[0, -0.2, 0]}
      />

      {!compact ? (
        <>
          <MedicalCross3D
            position={[-2.1, 0.7, -0.4]}
            scale={0.62}
            reducedMotion={reducedMotion}
          />
          <HealthcareShield3D
            position={[2.1, 0.65, -0.3]}
            scale={0.65}
            reducedMotion={reducedMotion}
          />
          <MedicalCapsule3D
            position={[-1.85, -0.85, 0.45]}
            scale={0.58}
            reducedMotion={reducedMotion}
          />
          <HolographicRings3D
            position={[1.95, -0.75, 0.4]}
            scale={0.68}
            reducedMotion={reducedMotion}
          />
        </>
      ) : null}
    </group>
  );
}
