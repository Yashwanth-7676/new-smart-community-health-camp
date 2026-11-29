"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  THREE_PALETTE,
  createBeaconMaterial,
  createHologramShellMaterial,
  createMetallicFrameMaterial,
  createWireframeOverlayMaterial,
  disposeObject3D,
} from "@/lib/three/materials";

interface FloatingGlassClinicSceneProps {
  reducedMotion?: boolean;
  compact?: boolean;
  ambientMode?: boolean;
  scrollLinked?: boolean;
}

/**
 * Low-poly floating glass community clinic centerpiece with glowing neon-cyan
 * medical cross beacon, translucent clinical wings, and optional scroll-linked camera drift.
 */
export function FloatingGlassClinicScene({
  reducedMotion = false,
  compact = false,
  ambientMode = false,
  scrollLinked = false,
}: FloatingGlassClinicSceneProps) {
  const clinicGroupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const crossRef = useRef<THREE.Group>(null);
  const scrollProgressRef = useRef(0);
  const { camera } = useThree();

  const materials = useMemo(() => {
    return {
      glass: createHologramShellMaterial(
        THREE_PALETTE.neonCyan,
        ambientMode ? 0.14 : 0.28
      ),
      wingGlass: createHologramShellMaterial("#2DD4A0", ambientMode ? 0.12 : 0.24),
      wire: createWireframeOverlayMaterial(THREE_PALETTE.neonCyan, 0.28),
      violetWire: createWireframeOverlayMaterial("#8B5CF6", 0.34),
      frame: createMetallicFrameMaterial(THREE_PALETTE.elevated),
      obsidianBase: createMetallicFrameMaterial(THREE_PALETTE.obsidian),
      cyanBeacon: createBeaconMaterial(THREE_PALETTE.neonCyan, 1.45),
      mintBeacon: createBeaconMaterial("#2DD4A0", 1.25),
      blueBeacon: createBeaconMaterial("#8B5CF6", 1.2),
      ring: new THREE.MeshBasicMaterial({
        color: new THREE.Color("#FFB020"),
        transparent: true,
        opacity: ambientMode ? 0.18 : 0.36,
        side: THREE.DoubleSide,
      }),
    };
  }, [ambientMode]);

  useEffect(() => {
    if (!scrollLinked || typeof window === "undefined") return;
    const onScroll = () => {
      const denom = Math.max(480, window.innerHeight * 0.9);
      scrollProgressRef.current = Math.min(1, Math.max(0, window.scrollY / denom));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [scrollLinked]);

  useEffect(() => {
    const group = clinicGroupRef.current;
    return () => {
      Object.values(materials).forEach((m) => m.dispose());
      disposeObject3D(group);
    };
  }, [materials]);

  useFrame((state, delta) => {
    if (reducedMotion) return;
    const t = state.clock.elapsedTime;
    const scrollP = scrollLinked ? scrollProgressRef.current : 0;

    if (clinicGroupRef.current) {
      const baseHover = Math.sin(t * 1.1) * 0.08;
      clinicGroupRef.current.position.y = baseHover - scrollP * 0.16;
      const targetRotY = ambientMode
        ? t * 0.12
        : Math.sin(t * 0.35) * 0.28 + scrollP * 0.55;
      clinicGroupRef.current.rotation.y = THREE.MathUtils.damp(
        clinicGroupRef.current.rotation.y,
        targetRotY,
        4,
        delta
      );
    }

    if (scrollLinked && !ambientMode) {
      const targetCamY = 0.45 + scrollP * 0.42;
      const targetCamZ = 5.15 - scrollP * 0.45;
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamY, 3.5, delta);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamZ, 3.5, delta);
    }

    if (ringRef.current) {
      ringRef.current.rotation.z += delta * 0.28;
    }

    if (crossRef.current) {
      const pulse = 1 + Math.sin(t * 2.4) * 0.05;
      crossRef.current.scale.setScalar(pulse);
    }
  });

  const baseScale = ambientMode ? 1.15 : compact ? 0.88 : 1;

  return (
    <group ref={clinicGroupRef} position={[0, -0.05, 0]} scale={baseScale}>
      {/* Floating Low-Poly Hexagonal Anti-Gravity Platform */}
      <mesh position={[0, -0.78, 0]} material={materials.obsidianBase}>
        <cylinderGeometry args={[1.62, 1.38, 0.16, 6]} />
      </mesh>
      <mesh position={[0, -0.7, 0]} material={materials.wire}>
        <cylinderGeometry args={[1.65, 1.4, 0.17, 6]} />
      </mesh>
      <mesh
        position={[0, -0.89, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        material={materials.blueBeacon}
      >
        <torusGeometry args={[1.18, 0.02, 8, 6]} />
      </mesh>

      {/* Central Translucent Glass Clinic Core */}
      <mesh position={[0, 0.02, 0]} material={materials.glass}>
        <boxGeometry args={[1.42, 1.12, 1.04]} />
      </mesh>
      <mesh position={[0, 0.02, 0]} material={materials.wire}>
        <boxGeometry args={[1.44, 1.14, 1.06]} />
      </mesh>

      {/* Angled Metallic Roof Pavilion */}
      <mesh
        position={[0, 0.72, 0]}
        rotation={[0, Math.PI / 4, 0]}
        material={materials.frame}
      >
        <cylinderGeometry args={[0.96, 1.14, 0.26, 4]} />
      </mesh>

      {/* Flanking Low-Poly Triage & Telemetry Wings */}
      <mesh position={[-1.02, -0.14, 0.04]} material={materials.wingGlass}>
        <boxGeometry args={[0.64, 0.76, 0.82]} />
      </mesh>
      <mesh position={[-1.02, -0.14, 0.04]} material={materials.violetWire}>
        <boxGeometry args={[0.65, 0.77, 0.83]} />
      </mesh>
      <mesh position={[1.02, -0.14, 0.04]} material={materials.wingGlass}>
        <boxGeometry args={[0.64, 0.76, 0.82]} />
      </mesh>
      <mesh position={[1.02, -0.14, 0.04]} material={materials.violetWire}>
        <boxGeometry args={[0.65, 0.77, 0.83]} />
      </mesh>

      {/* Luminous Mint Entrance Portal */}
      <mesh position={[0, -0.22, 0.54]} material={materials.mintBeacon}>
        <boxGeometry args={[0.38, 0.58, 0.04]} />
      </mesh>

      {/* Floating Neon Cyan Medical Cross Rooftop Beacon */}
      <group ref={crossRef} position={[0, 1.18, 0]}>
        <mesh material={materials.cyanBeacon}>
          <boxGeometry args={[0.14, 0.44, 0.1]} />
        </mesh>
        <mesh material={materials.cyanBeacon}>
          <boxGeometry args={[0.44, 0.14, 0.1]} />
        </mesh>
        <pointLight intensity={1.8} distance={5} color="#00D9FF" />
      </group>

      {/* Orbital Telemetry Ring (hidden on mobile compact tier) */}
      {!compact ? (
        <mesh
          ref={ringRef}
          position={[0, 0.08, 0]}
          rotation={[Math.PI / 2.25, 0.14, 0]}
          material={materials.ring}
        >
          <torusGeometry args={[1.95, 0.014, 10, 48]} />
        </mesh>
      ) : null}
    </group>
  );
}
