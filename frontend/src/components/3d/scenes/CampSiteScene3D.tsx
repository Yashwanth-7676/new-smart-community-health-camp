"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import type { CampZoneId, CommandTone } from "@/components/command-center/types";
import {
  THREE_PALETTE,
  createBeaconMaterial,
  createHologramShellMaterial,
  createMetallicFrameMaterial,
  createWireframeOverlayMaterial,
  disposeObject3D,
} from "@/lib/three/materials";

export interface CampSiteZoneStatusMap {
  overview?: CommandTone;
  registration?: CommandTone;
  consultation?: CommandTone;
  waiting?: CommandTone;
  pharmacy?: CommandTone;
}

interface CampSiteScene3DProps {
  activeZone?: CampZoneId;
  onSelectZone?: (zone: CampZoneId) => void;
  zoneTones?: CampSiteZoneStatusMap;
  reducedMotion?: boolean;
  compact?: boolean;
}

const ZONE_COORDS: Record<CampZoneId, [number, number, number]> = {
  overview: [0, 0.02, 0],
  registration: [-1.45, 0.02, 1.28],
  waiting: [1.45, 0.02, 1.25],
  consultation: [-1.45, 0.02, -1.22],
  pharmacy: [1.45, 0.02, -1.22],
};

function toneHex(tone?: CommandTone): string {
  switch (tone) {
    case "amber":
      return "#F59E0B";
    case "crimson":
      return "#EF4444";
    case "emerald":
      return THREE_PALETTE.emerald;
    case "blue":
      return THREE_PALETTE.electricBlue;
    case "cyan":
    default:
      return THREE_PALETTE.neonCyan;
  }
}

/**
 * Procedural low-poly isometric Health Camp site rendered inside Scene3DShell.
 * Features clickable zones (Command Pavilion, Registration Gate, Waiting Bay,
 * Consultation Cabins, Pharmacy Tent) synchronized with ZoneRail & DetailPanelCard.
 */
export function CampSiteScene3D({
  activeZone = "overview",
  onSelectZone,
  zoneTones,
  reducedMotion = false,
  compact = false,
}: CampSiteScene3DProps) {
  const rootRef = useRef<THREE.Group>(null);
  const beaconRef = useRef<THREE.Group>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const selectRingRef = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState<CampZoneId | null>(null);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.style.cursor = hovered ? "pointer" : "auto";
    return () => {
      document.body.style.cursor = "auto";
    };
  }, [hovered]);

  const materials = useMemo(() => {
    return {
      deckBase: createMetallicFrameMaterial(THREE_PALETTE.obsidian),
      padSlate: createMetallicFrameMaterial(THREE_PALETTE.surface),
      padElevated: createMetallicFrameMaterial(THREE_PALETTE.elevated),
      wireCyan: createWireframeOverlayMaterial(THREE_PALETTE.neonCyan, 0.22),
      pavilionGlass: createHologramShellMaterial(THREE_PALETTE.neonCyan, 0.28),
      clinicGlass: createHologramShellMaterial("#38BDF8", 0.24),
      tentGlass: createHologramShellMaterial(THREE_PALETTE.electricBlue, 0.24),
      pharmacyGlass: createHologramShellMaterial(THREE_PALETTE.emerald, 0.22),
      conduit: new THREE.MeshStandardMaterial({
        color: new THREE.Color(THREE_PALETTE.neonCyan),
        emissive: new THREE.Color(THREE_PALETTE.neonCyan),
        emissiveIntensity: 0.65,
        roughness: 0.3,
      }),
      halo: new THREE.MeshBasicMaterial({
        color: new THREE.Color(THREE_PALETTE.neonCyan),
        transparent: true,
        opacity: 0.36,
        side: THREE.DoubleSide,
      }),
      selectRing: new THREE.MeshBasicMaterial({
        color: new THREE.Color(THREE_PALETTE.neonCyan),
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      }),
      overviewBeacon: createBeaconMaterial(toneHex(zoneTones?.overview), 1.4),
      registrationBeacon: createBeaconMaterial(toneHex(zoneTones?.registration), 1.2),
      consultationBeacon: createBeaconMaterial(toneHex(zoneTones?.consultation), 1.2),
      waitingBeacon: createBeaconMaterial(toneHex(zoneTones?.waiting ?? "cyan"), 1.25),
      pharmacyBeacon: createBeaconMaterial(
        toneHex(zoneTones?.pharmacy ?? "emerald"),
        1.2
      ),
    };
  }, [zoneTones]);

  useEffect(() => {
    const grp = rootRef.current;
    return () => {
      Object.values(materials).forEach((m) => m.dispose());
      disposeObject3D(grp);
    };
  }, [materials]);

  useFrame((state, delta) => {
    if (reducedMotion) return;
    const t = state.clock.elapsedTime;

    if (beaconRef.current) {
      beaconRef.current.rotation.y += delta * 0.55;
      beaconRef.current.position.y = 0.88 + Math.sin(t * 2.1) * 0.035;
    }
    if (haloRef.current) {
      haloRef.current.rotation.z -= delta * 0.22;
    }
    if (selectRingRef.current) {
      const pulse = 1 + Math.sin(t * 3.1) * 0.06;
      selectRingRef.current.scale.set(pulse, pulse, 1);
    }
  });

  const handleZoneClick = (zone: CampZoneId) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelectZone?.(zone);
  };

  const handlePointerOver = (zone: CampZoneId) => (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setHovered(zone);
  };

  const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setHovered(null);
  };

  const activeCoord = ZONE_COORDS[activeZone];
  const zoneLift = (zone: CampZoneId) =>
    activeZone === zone ? 0.07 : hovered === zone ? 0.04 : 0;

  return (
    <group ref={rootRef} position={[0, -0.35, 0]} scale={compact ? 0.86 : 1}>
      {/* Main Isometric Compound Ground Slab */}
      <mesh position={[0, -0.14, 0]} receiveShadow material={materials.deckBase}>
        <boxGeometry args={[5.2, 0.16, 4.7]} />
      </mesh>
      <mesh position={[0, -0.04, 0]} receiveShadow material={materials.padSlate}>
        <boxGeometry args={[4.85, 0.06, 4.35]} />
      </mesh>
      <mesh position={[0, -0.04, 0]} material={materials.wireCyan}>
        <boxGeometry args={[4.87, 0.065, 4.37]} />
      </mesh>

      {/* Glowing Pathway Conduits Linking Camp Zones */}
      <mesh
        position={[-0.72, 0.005, 0.64]}
        rotation={[0, Math.PI / 4.2, 0]}
        material={materials.conduit}
      >
        <boxGeometry args={[1.65, 0.02, 0.06]} />
      </mesh>
      <mesh
        position={[0.72, 0.005, 0.62]}
        rotation={[0, -Math.PI / 4.2, 0]}
        material={materials.conduit}
      >
        <boxGeometry args={[1.65, 0.02, 0.06]} />
      </mesh>
      <mesh
        position={[-0.72, 0.005, -0.61]}
        rotation={[0, -Math.PI / 4.2, 0]}
        material={materials.conduit}
      >
        <boxGeometry args={[1.65, 0.02, 0.06]} />
      </mesh>
      <mesh
        position={[0.72, 0.005, -0.61]}
        rotation={[0, Math.PI / 4.2, 0]}
        material={materials.conduit}
      >
        <boxGeometry args={[1.65, 0.02, 0.06]} />
      </mesh>

      {/* Active Zone Pulsing Floor Selection Ring */}
      <mesh
        ref={selectRingRef}
        position={[activeCoord[0], 0.015, activeCoord[2]]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={materials.selectRing}
      >
        <ringGeometry args={[0.74, 0.84, 32]} />
      </mesh>

      {/* 1. OVERVIEW — Central Command Pavilion */}
      <group
        position={[
          ZONE_COORDS.overview[0],
          zoneLift("overview"),
          ZONE_COORDS.overview[2],
        ]}
        onClick={handleZoneClick("overview")}
        onPointerOver={handlePointerOver("overview")}
        onPointerOut={handlePointerOut}
      >
        <mesh position={[0, 0.06, 0]} material={materials.padElevated}>
          <cylinderGeometry args={[0.78, 0.85, 0.12, 6]} />
        </mesh>
        <mesh position={[0, 0.4, 0]} castShadow material={materials.pavilionGlass}>
          <cylinderGeometry args={[0.56, 0.62, 0.56, 6]} />
        </mesh>
        <mesh position={[0, 0.4, 0]} material={materials.wireCyan}>
          <cylinderGeometry args={[0.57, 0.63, 0.57, 6]} />
        </mesh>
        <mesh position={[0, 0.72, 0]} material={materials.padElevated}>
          <cylinderGeometry args={[0.42, 0.64, 0.12, 6]} />
        </mesh>
        <mesh
          ref={haloRef}
          position={[0, 0.04, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          material={materials.halo}
        >
          <torusGeometry args={[0.92, 0.015, 8, 40]} />
        </mesh>
        {/* Floating Medical Cross Beacon */}
        <group ref={beaconRef} position={[0, 0.88, 0]}>
          <mesh material={materials.overviewBeacon}>
            <boxGeometry args={[0.26, 0.08, 0.08]} />
          </mesh>
          <mesh material={materials.overviewBeacon}>
            <boxGeometry args={[0.08, 0.26, 0.08]} />
          </mesh>
        </group>
      </group>

      {/* 2. REGISTRATION DESK — QR Entry Gate & Canopy */}
      <group
        position={[
          ZONE_COORDS.registration[0],
          zoneLift("registration"),
          ZONE_COORDS.registration[2],
        ]}
        onClick={handleZoneClick("registration")}
        onPointerOver={handlePointerOver("registration")}
        onPointerOut={handlePointerOut}
      >
        <mesh position={[0, 0.04, 0]} material={materials.padElevated}>
          <boxGeometry args={[1.18, 0.08, 1.05]} />
        </mesh>
        {/* Canopy Roof */}
        <mesh position={[0, 0.58, 0]} castShadow material={materials.tentGlass}>
          <coneGeometry args={[0.72, 0.28, 4]} />
        </mesh>
        <mesh position={[0, 0.58, 0]} material={materials.wireCyan}>
          <coneGeometry args={[0.73, 0.29, 4]} />
        </mesh>
        {/* QR Gate Pillars */}
        <mesh position={[-0.36, 0.28, 0.28]} material={materials.padSlate}>
          <boxGeometry args={[0.1, 0.42, 0.1]} />
        </mesh>
        <mesh position={[0.36, 0.28, 0.28]} material={materials.padSlate}>
          <boxGeometry args={[0.1, 0.42, 0.1]} />
        </mesh>
        {/* Check-in Counter & Status Strip */}
        <mesh position={[0, 0.19, -0.15]} material={materials.padSlate}>
          <boxGeometry args={[0.74, 0.22, 0.28]} />
        </mesh>
        <mesh position={[0, 0.49, 0.28]} material={materials.registrationBeacon}>
          <boxGeometry args={[0.72, 0.06, 0.08]} />
        </mesh>
      </group>

      {/* 3. CONSULTATION ROOMS — Twin Physician Cabins */}
      <group
        position={[
          ZONE_COORDS.consultation[0],
          zoneLift("consultation"),
          ZONE_COORDS.consultation[2],
        ]}
        onClick={handleZoneClick("consultation")}
        onPointerOver={handlePointerOver("consultation")}
        onPointerOut={handlePointerOut}
      >
        <mesh position={[0, 0.04, 0]} material={materials.padElevated}>
          <boxGeometry args={[1.34, 0.08, 1.1]} />
        </mesh>
        {/* Cabin A */}
        <mesh position={[-0.32, 0.32, 0]} castShadow material={materials.clinicGlass}>
          <boxGeometry args={[0.5, 0.48, 0.72]} />
        </mesh>
        <mesh position={[-0.32, 0.32, 0]} material={materials.wireCyan}>
          <boxGeometry args={[0.51, 0.49, 0.73]} />
        </mesh>
        {/* Cabin B */}
        <mesh position={[0.32, 0.32, 0]} castShadow material={materials.clinicGlass}>
          <boxGeometry args={[0.5, 0.48, 0.72]} />
        </mesh>
        <mesh position={[0.32, 0.32, 0]} material={materials.wireCyan}>
          <boxGeometry args={[0.51, 0.49, 0.73]} />
        </mesh>
        {/* Shared Roof Beacon */}
        <mesh position={[0, 0.61, 0]} material={materials.consultationBeacon}>
          <boxGeometry args={[0.92, 0.06, 0.12]} />
        </mesh>
      </group>

      {/* 4. WAITING & TRIAGE AREA — Covered Queue Bay */}
      <group
        position={[ZONE_COORDS.waiting[0], zoneLift("waiting"), ZONE_COORDS.waiting[2]]}
        onClick={handleZoneClick("waiting")}
        onPointerOver={handlePointerOver("waiting")}
        onPointerOut={handlePointerOut}
      >
        <mesh position={[0, 0.04, 0]} material={materials.padElevated}>
          <boxGeometry args={[1.24, 0.08, 1.05]} />
        </mesh>
        {/* Benches */}
        <mesh position={[0, 0.16, -0.22]} material={materials.padSlate}>
          <boxGeometry args={[0.84, 0.1, 0.18]} />
        </mesh>
        <mesh position={[0, 0.16, 0.18]} material={materials.padSlate}>
          <boxGeometry args={[0.84, 0.1, 0.18]} />
        </mesh>
        {/* Overhead Pergola Canopy */}
        <mesh position={[0, 0.52, 0]} castShadow material={materials.pavilionGlass}>
          <boxGeometry args={[1.05, 0.07, 0.85]} />
        </mesh>
        <mesh position={[0, 0.59, 0]} material={materials.waitingBeacon}>
          <cylinderGeometry args={[0.1, 0.1, 0.08, 16]} />
        </mesh>
      </group>

      {/* 5. PHARMACY & SUPPLY TENT — Dispensary & Ops Readiness */}
      <group
        position={[
          ZONE_COORDS.pharmacy[0],
          zoneLift("pharmacy"),
          ZONE_COORDS.pharmacy[2],
        ]}
        onClick={handleZoneClick("pharmacy")}
        onPointerOver={handlePointerOver("pharmacy")}
        onPointerOut={handlePointerOut}
      >
        <mesh position={[0, 0.04, 0]} material={materials.padElevated}>
          <boxGeometry args={[1.24, 0.08, 1.08]} />
        </mesh>
        {/* Main Dispensary Structure */}
        <mesh position={[0, 0.3, 0]} castShadow material={materials.pharmacyGlass}>
          <boxGeometry args={[0.92, 0.44, 0.68]} />
        </mesh>
        <mesh position={[0, 0.3, 0]} material={materials.wireCyan}>
          <boxGeometry args={[0.93, 0.45, 0.69]} />
        </mesh>
        {/* Supply Crate Modules */}
        <mesh position={[-0.22, 0.18, 0.42]} material={materials.padSlate}>
          <boxGeometry args={[0.2, 0.18, 0.18]} />
        </mesh>
        <mesh position={[0.04, 0.18, 0.42]} material={materials.padSlate}>
          <boxGeometry args={[0.2, 0.18, 0.18]} />
        </mesh>
        <mesh position={[0, 0.57, 0]} material={materials.pharmacyBeacon}>
          <cylinderGeometry args={[0.12, 0.12, 0.08, 6]} />
        </mesh>
      </group>
    </group>
  );
}
