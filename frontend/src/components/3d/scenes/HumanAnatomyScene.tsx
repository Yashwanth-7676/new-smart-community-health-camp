"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  THREE_PALETTE,
  createBeaconMaterial,
  createHologramShellMaterial,
  createWireframeOverlayMaterial,
  disposeObject3D,
} from "@/lib/three/materials";

interface HumanAnatomySceneProps {
  reducedMotion?: boolean;
  scale?: number;
  position?: [number, number, number];
}

const RIB_LEVELS = [0.68, 0.52, 0.36, 0.2] as const;
const VERTEBRA_OFFSETS = [0.86, 0.72, 0.58, 0.44, 0.3, 0.16, 0.02, -0.12, -0.26] as const;

/**
 * Procedural holographic human anatomy visualization.
 * Spatial & architectural representation only — not a diagnostic tool.
 */
export function HumanAnatomyScene({
  reducedMotion = false,
  scale = 1,
  position = [0, -0.15, 0],
}: HumanAnatomySceneProps) {
  const rootRef = useRef<THREE.Group>(null);
  const scanRingRef = useRef<THREE.Mesh>(null);
  const cardiacCoreRef = useRef<THREE.Mesh>(null);

  const materials = useMemo(() => {
    return {
      shell: createHologramShellMaterial(THREE_PALETTE.neonCyan, 0.18),
      wire: createWireframeOverlayMaterial("#38BDF8", 0.22),
      spine: createBeaconMaterial("#3B82F6", 0.65),
      core: createBeaconMaterial(THREE_PALETTE.neonCyan, 1.35),
      ring: new THREE.MeshBasicMaterial({
        color: new THREE.Color(THREE_PALETTE.neonCyan),
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
      }),
    };
  }, []);

  // Anatomical sculpted torso silhouette using LatheGeometry
  const torsoGeometry = useMemo(() => {
    const profile = [
      new THREE.Vector2(0.01, -0.42),
      new THREE.Vector2(0.28, -0.36), // pelvis
      new THREE.Vector2(0.24, -0.12), // waist
      new THREE.Vector2(0.35, 0.26), // lower ribcage
      new THREE.Vector2(0.42, 0.64), // chest / shoulders
      new THREE.Vector2(0.18, 0.84), // trapezius / neck base
      new THREE.Vector2(0.11, 0.96), // neck
    ];
    return new THREE.LatheGeometry(profile, 28);
  }, []);

  useEffect(() => {
    const group = rootRef.current;
    return () => {
      torsoGeometry.dispose();
      Object.values(materials).forEach((m) => m.dispose());
      disposeObject3D(group);
    };
  }, [torsoGeometry, materials]);

  useFrame((state, delta) => {
    if (reducedMotion) return;
    const t = state.clock.elapsedTime;

    if (rootRef.current) {
      rootRef.current.rotation.y += delta * 0.22;
    }

    if (scanRingRef.current) {
      scanRingRef.current.position.y = Math.sin(t * 0.9) * 1.15;
    }

    if (cardiacCoreRef.current) {
      const pulse = 1 + Math.sin(t * 3.1) * 0.08;
      cardiacCoreRef.current.scale.setScalar(pulse);
    }
  });

  return (
    <group ref={rootRef} position={position} scale={scale}>
      {/* Cranium & Neural Halo */}
      <mesh position={[0, 1.24, 0]} material={materials.shell}>
        <sphereGeometry args={[0.22, 24, 24]} />
      </mesh>
      <mesh position={[0, 1.24, 0]} material={materials.wire}>
        <sphereGeometry args={[0.224, 14, 14]} />
      </mesh>
      <mesh
        position={[0, 1.26, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        material={materials.ring}
      >
        <torusGeometry args={[0.31, 0.008, 12, 48]} />
      </mesh>

      {/* Translucent Anatomical Torso Shell + Wireframe Mesh */}
      <mesh geometry={torsoGeometry} scale={[1, 1, 0.68]} material={materials.shell} />
      <mesh geometry={torsoGeometry} scale={[1.01, 1, 0.69]} material={materials.wire} />

      {/* Cervical & Thoracic Spine Column */}
      {VERTEBRA_OFFSETS.map((yPos, idx) => (
        <mesh
          key={`vertebra-${idx}`}
          position={[0, yPos, -0.08]}
          material={materials.spine}
        >
          <cylinderGeometry args={[0.045, 0.045, 0.075, 12]} />
        </mesh>
      ))}

      {/* Ribcage Contours */}
      {RIB_LEVELS.map((yPos, idx) => (
        <mesh
          key={`rib-${idx}`}
          position={[0, yPos, 0.02]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[1, 0.68, 1]}
          material={materials.spine}
        >
          <torusGeometry args={[0.32 - idx * 0.025, 0.011, 10, 36]} />
        </mesh>
      ))}

      {/* Circulatory / Cardiac Telemetry Core */}
      <mesh ref={cardiacCoreRef} position={[0.08, 0.52, 0.06]} material={materials.core}>
        <icosahedronGeometry args={[0.085, 2]} />
      </mesh>

      {/* Upper Limbs (Shoulders & Arms) */}
      {([-1, 1] as const).map((side) => (
        <group key={`arm-${side}`}>
          <mesh position={[side * 0.48, 0.62, 0]} material={materials.shell}>
            <sphereGeometry args={[0.1, 16, 16]} />
          </mesh>
          <mesh
            position={[side * 0.56, 0.16, 0.02]}
            rotation={[0, 0, side * -0.14]}
            material={materials.shell}
          >
            <capsuleGeometry args={[0.072, 0.68, 8, 16]} />
          </mesh>
        </group>
      ))}

      {/* Pelvis Ring & Lower Limbs */}
      <mesh
        position={[0, -0.4, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={[1, 0.68, 1]}
        material={materials.spine}
      >
        <torusGeometry args={[0.26, 0.018, 10, 32]} />
      </mesh>

      {([-1, 1] as const).map((side) => (
        <mesh
          key={`leg-${side}`}
          position={[side * 0.18, -0.96, 0]}
          rotation={[0, 0, side * 0.04]}
          material={materials.shell}
        >
          <capsuleGeometry args={[0.09, 0.92, 8, 16]} />
        </mesh>
      ))}

      {/* Subtle Vertical Diagnostic-Free Holographic Scan Ring */}
      <mesh ref={scanRingRef} rotation={[Math.PI / 2, 0, 0]} material={materials.ring}>
        <torusGeometry args={[0.78, 0.009, 12, 64]} />
      </mesh>

      {/* Base Pedestal Ring */}
      <mesh
        position={[0, -1.55, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        material={materials.ring}
      >
        <ringGeometry args={[0.75, 0.82, 64]} />
      </mesh>
    </group>
  );
}
