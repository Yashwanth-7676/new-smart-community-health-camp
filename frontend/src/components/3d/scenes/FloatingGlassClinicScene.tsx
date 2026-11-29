"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { createChamferedBoxGeometry } from "@/lib/three/geo";
import {
  THREE_PALETTE,
  createBeaconMaterial,
  createEdgeLineMaterial,
  createFresnelGlassMaterial,
  createHologramShellMaterial,
  disposeObject3D,
} from "@/lib/three/materials";

interface FloatingGlassClinicSceneProps {
  reducedMotion?: boolean;
  compact?: boolean;
  ambientMode?: boolean;
  scrollLinked?: boolean;
}

/**
 * Low-poly chamfered glass community clinic centerpiece with:
 * - Translucent beveled pavilions & additive Fresnel cyan/violet edge glow
 * - Warm amber interior atrium & lit entrance framed by mint beacon doorway
 * - Luminous brushed skylight canopy roof & soft-reflective thin hover platform
 * - Outer orbital telemetry track strictly outside the building envelope
 */
export function FloatingGlassClinicScene({
  reducedMotion = false,
  compact = false,
  ambientMode = false,
  scrollLinked = false,
}: FloatingGlassClinicSceneProps) {
  const clinicGroupRef = useRef<THREE.Group>(null);
  const ringGroupRef = useRef<THREE.Group>(null);
  const crossRef = useRef<THREE.Group>(null);
  const scrollProgressRef = useRef(0);
  const { camera } = useThree();

  const geometries = useMemo(() => {
    const core = createChamferedBoxGeometry(1.18, 0.94, 0.88, 0.09, 0.035);
    const wing = createChamferedBoxGeometry(0.48, 0.62, 0.68, 0.07, 0.028);
    const roof = createChamferedBoxGeometry(1.38, 0.11, 1.04, 0.08, 0.03);
    const skylight = createChamferedBoxGeometry(0.84, 0.09, 0.6, 0.07, 0.024);
    const entranceFrame = createChamferedBoxGeometry(0.42, 0.5, 0.12, 0.06, 0.02);
    const crossV = createChamferedBoxGeometry(0.13, 0.42, 0.1, 0.03, 0.015);
    const crossH = createChamferedBoxGeometry(0.42, 0.13, 0.1, 0.03, 0.015);

    return {
      core,
      coreEdges: new THREE.EdgesGeometry(core, 24),
      wing,
      wingEdges: new THREE.EdgesGeometry(wing, 24),
      roof,
      roofEdges: new THREE.EdgesGeometry(roof, 24),
      skylight,
      entranceFrame,
      crossV,
      crossH,
    };
  }, []);

  const materials = useMemo(() => {
    const glassOpacity = ambientMode ? 0.18 : 0.34;
    const fresnelOpacity = ambientMode ? 0.35 : 0.72;

    return {
      coreGlass: createHologramShellMaterial("#0E3A5E", glassOpacity),
      wingGlass: createHologramShellMaterial("#2E1F63", glassOpacity * 0.95),
      coreFresnel: createFresnelGlassMaterial(
        THREE_PALETTE.neonCyan,
        THREE_PALETTE.violet,
        fresnelOpacity
      ),
      wingFresnel: createFresnelGlassMaterial(
        THREE_PALETTE.violet,
        THREE_PALETTE.neonCyan,
        fresnelOpacity * 0.9
      ),
      cyanEdges: createEdgeLineMaterial(
        THREE_PALETTE.neonCyan,
        ambientMode ? 0.28 : 0.56
      ),
      violetEdges: createEdgeLineMaterial(
        THREE_PALETTE.violet,
        ambientMode ? 0.25 : 0.52
      ),
      luminousRoof: new THREE.MeshPhysicalMaterial({
        color: new THREE.Color("#496C96"),
        emissive: new THREE.Color("#1D4E7A"),
        emissiveIntensity: 0.62,
        metalness: 0.48,
        roughness: 0.22,
        clearcoat: 0.9,
        clearcoatRoughness: 0.14,
      }),
      skylightBeacon: createBeaconMaterial("#7DD3FC", 0.95),
      reflectiveDeck: new THREE.MeshPhysicalMaterial({
        color: new THREE.Color("#1D3F6B"),
        emissive: new THREE.Color("#133258"),
        emissiveIntensity: 0.62,
        metalness: 0.36,
        roughness: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
      }),
      deckReflectionPool: new THREE.MeshBasicMaterial({
        color: new THREE.Color("#38BDF8"),
        transparent: true,
        opacity: ambientMode ? 0.08 : 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      deckWarmReflection: new THREE.MeshBasicMaterial({
        color: new THREE.Color("#FFB020"),
        transparent: true,
        opacity: ambientMode ? 0.07 : 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      deckUnderGlow: new THREE.MeshBasicMaterial({
        color: new THREE.Color("#00D9FF"),
        transparent: true,
        opacity: ambientMode ? 0.08 : 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      warmInterior: createBeaconMaterial("#FFB020", 1.55),
      warmCoreGlow: new THREE.MeshBasicMaterial({
        color: new THREE.Color("#FFB020"),
        transparent: true,
        opacity: ambientMode ? 0.25 : 0.55,
        depthWrite: false,
      }),
      warmWindow: createBeaconMaterial("#FFD166", 1.25),
      mintAccent: createBeaconMaterial(THREE_PALETTE.mint, 1.35),
      cyanBeacon: createBeaconMaterial(THREE_PALETTE.neonCyan, 1.4),
      violetBeacon: createBeaconMaterial(THREE_PALETTE.violet, 1.25),
      coralBeacon: createBeaconMaterial(THREE_PALETTE.coral, 1.25),
      outerOrbit: new THREE.MeshBasicMaterial({
        color: new THREE.Color(THREE_PALETTE.neonCyan),
        transparent: true,
        opacity: ambientMode ? 0.16 : 0.42,
        side: THREE.DoubleSide,
      }),
      innerOrbit: new THREE.MeshBasicMaterial({
        color: new THREE.Color(THREE_PALETTE.violet),
        transparent: true,
        opacity: ambientMode ? 0.14 : 0.34,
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
      Object.values(geometries).forEach((g) => g.dispose());
      Object.values(materials).forEach((m) => m.dispose());
      disposeObject3D(group);
    };
  }, [geometries, materials]);

  useFrame((state, delta) => {
    if (reducedMotion) return;
    const t = state.clock.elapsedTime;
    const scrollP = scrollLinked ? scrollProgressRef.current : 0;

    if (clinicGroupRef.current) {
      const baseHover = Math.sin(t * 1.05) * 0.07;
      clinicGroupRef.current.position.y = baseHover - 0.04 - scrollP * 0.15;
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

    if (ringGroupRef.current) {
      ringGroupRef.current.rotation.y += delta * 0.32;
    }

    if (crossRef.current) {
      const pulse = 1 + Math.sin(t * 2.2) * 0.045;
      crossRef.current.scale.setScalar(pulse);
    }
  });

  const baseScale = ambientMode ? 1.12 : compact ? 0.86 : 0.98;

  return (
    <group ref={clinicGroupRef} position={[0, -0.04, 0]} scale={baseScale}>
      {/* Thin Reflective Hover Platform with Cyan/Violet Perimeter Glow */}
      <mesh position={[0, -0.66, 0]} material={materials.reflectiveDeck}>
        <cylinderGeometry args={[1.45, 1.38, 0.055, 24]} />
      </mesh>
      <mesh
        position={[0, -0.64, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        material={materials.cyanBeacon}
      >
        <torusGeometry args={[1.46, 0.011, 8, 64]} />
      </mesh>
      <mesh
        position={[0, -0.625, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        material={materials.violetBeacon}
      >
        <torusGeometry args={[1.18, 0.007, 8, 64]} />
      </mesh>
      <mesh
        position={[0, -0.63, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={materials.deckReflectionPool}
      >
        <circleGeometry args={[1.08, 36]} />
      </mesh>
      <mesh
        position={[0, -0.628, 0.32]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={materials.deckWarmReflection}
      >
        <circleGeometry args={[0.42, 24]} />
      </mesh>
      <mesh
        position={[0, -0.71, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={materials.deckUnderGlow}
      >
        <circleGeometry args={[1.6, 36]} />
      </mesh>

      {/* Soft Warm Lit Atrium Core & Interior Illumination */}
      <mesh position={[0, -0.22, 0.04]} material={materials.warmCoreGlow}>
        <cylinderGeometry args={[0.3, 0.36, 0.48, 16]} />
      </mesh>
      <pointLight
        position={[0, -0.06, 0.25]}
        intensity={ambientMode ? 1.1 : 2.3}
        distance={4.2}
        color="#FFB020"
      />

      {/* Central Chamfered Glass Clinic Pavilion + Fresnel Edge Glow */}
      <mesh
        position={[0, -0.03, 0]}
        geometry={geometries.core}
        material={materials.coreGlass}
      />
      <mesh
        position={[0, -0.03, 0]}
        scale={1.006}
        geometry={geometries.core}
        material={materials.coreFresnel}
      />
      <lineSegments
        position={[0, -0.03, 0]}
        geometry={geometries.coreEdges}
        material={materials.cyanEdges}
      />

      {/* Warm Clerestory Window Ribbons Across Upper Facade */}
      <mesh position={[0, 0.26, 0.45]} material={materials.warmWindow}>
        <boxGeometry args={[0.92, 0.055, 0.025]} />
      </mesh>
      <mesh position={[0, 0.26, -0.45]} material={materials.warmWindow}>
        <boxGeometry args={[0.92, 0.055, 0.025]} />
      </mesh>

      {/* Left & Right Chamfered Wings with Violet Edge Glow & Warm Windows */}
      {([-1, 1] as const).map((side) => (
        <group key={side} position={[side * 0.88, -0.22, 0.02]}>
          <mesh geometry={geometries.wing} material={materials.wingGlass} />
          <mesh
            scale={1.008}
            geometry={geometries.wing}
            material={materials.wingFresnel}
          />
          <lineSegments
            geometry={geometries.wingEdges}
            material={materials.violetEdges}
          />
          <mesh position={[0, 0.1, 0.345]} material={materials.warmWindow}>
            <boxGeometry args={[0.3, 0.05, 0.022]} />
          </mesh>
          <mesh position={[0, -0.08, 0.345]} material={materials.warmWindow}>
            <boxGeometry args={[0.3, 0.05, 0.022]} />
          </mesh>
          <mesh position={[side * 0.245, 0.02, 0]} material={materials.cyanBeacon}>
            <boxGeometry args={[0.02, 0.28, 0.36]} />
          </mesh>
        </group>
      ))}

      {/* Lit Entrance Portico: Mint Frame Surrounding Warm Golden Foyer */}
      <group position={[0, -0.34, 0.46]}>
        <mesh geometry={geometries.entranceFrame} material={materials.mintAccent} />
        <mesh position={[0, -0.02, 0.025]} material={materials.warmInterior}>
          <boxGeometry args={[0.28, 0.4, 0.09]} />
        </mesh>
        <mesh position={[0, -0.27, 0.1]} material={materials.mintAccent}>
          <boxGeometry args={[0.52, 0.03, 0.2]} />
        </mesh>
      </group>

      {/* Luminous Brushed Canopy Roof + Skylight Lantern (Never Black) */}
      <group position={[0, 0.5, 0]}>
        <mesh geometry={geometries.roof} material={materials.luminousRoof} />
        <lineSegments geometry={geometries.roofEdges} material={materials.cyanEdges} />
        <mesh
          position={[0, 0.09, 0]}
          geometry={geometries.skylight}
          material={materials.skylightBeacon}
        />
      </group>

      {/* Floating Mint Medical Cross Rooftop Beacon */}
      <group ref={crossRef} position={[0, 0.94, 0]}>
        <mesh geometry={geometries.crossV} material={materials.mintAccent} />
        <mesh geometry={geometries.crossH} material={materials.mintAccent} />
        <mesh position={[0, 0, 0.045]} material={materials.cyanBeacon}>
          <boxGeometry args={[0.07, 0.07, 0.04]} />
        </mesh>
        <pointLight intensity={ambientMode ? 0.9 : 1.75} distance={4.5} color="#2DD4A0" />
      </group>

      {/* Outer Orbital Telemetry Rings — Strictly Outside Clinic Envelope (r >= 1.74 > 1.46) */}
      {!compact ? (
        <group ref={ringGroupRef} position={[0, -0.04, 0]}>
          <group rotation={[0.26, 0, -0.14]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.outerOrbit}>
              <torusGeometry args={[1.86, 0.011, 10, 72]} />
            </mesh>
            <mesh position={[1.86, 0, 0]} material={materials.mintAccent}>
              <sphereGeometry args={[0.045, 12, 12]} />
            </mesh>
            <mesh position={[-1.86, 0, 0]} material={materials.coralBeacon}>
              <sphereGeometry args={[0.042, 12, 12]} />
            </mesh>
            <mesh position={[0, 0, 1.86]} material={materials.violetBeacon}>
              <sphereGeometry args={[0.042, 12, 12]} />
            </mesh>
          </group>

          <group rotation={[-0.22, 0, 0.16]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.innerOrbit}>
              <torusGeometry args={[1.74, 0.007, 8, 72]} />
            </mesh>
          </group>
        </group>
      ) : null}
    </group>
  );
}
