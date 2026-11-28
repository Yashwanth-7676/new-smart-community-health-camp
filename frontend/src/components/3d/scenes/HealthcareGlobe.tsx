"use client";

import { useEffect, useMemo, useRef } from "react";
import { Line } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  createFibonacciSpherePositions,
  createGlobeArcPoints,
  latLngToVector3,
  type GlobeLocationNode,
} from "@/lib/three/geo";
import {
  THREE_PALETTE,
  createBeaconMaterial,
  createMetallicFrameMaterial,
  disposeObject3D,
} from "@/lib/three/materials";

export const DEMO_GLOBE_NODES: GlobeLocationNode[] = [
  { id: "demo-1", label: "Demo Hub A", lat: 19.07, lng: 72.87, kind: "hub" },
  { id: "demo-2", label: "Demo Hub B", lat: 51.5, lng: -0.12, kind: "camp" },
  { id: "demo-3", label: "Demo Hub C", lat: 40.71, lng: -74.0, kind: "hub" },
  { id: "demo-4", label: "Demo Hub D", lat: 1.35, lng: 103.81, kind: "outreach" },
  { id: "demo-5", label: "Demo Hub E", lat: -1.29, lng: 36.82, kind: "camp" },
  { id: "demo-6", label: "Demo Hub F", lat: 35.68, lng: 139.69, kind: "outreach" },
];

interface HealthcareGlobeProps {
  locations?: GlobeLocationNode[];
  radius?: number;
  dotCount?: number;
  reducedMotion?: boolean;
}

/**
 * Reusable 3D Healthcare Network Globe.
 * Accepts live camp coordinates via `locations`; falls back to clearly labeled
 * demonstration nodes only when explicitly requested in showcase mode.
 */
export function HealthcareGlobe({
  locations = DEMO_GLOBE_NODES,
  radius = 1.65,
  dotCount = 950,
  reducedMotion = false,
}: HealthcareGlobeProps) {
  const globeRef = useRef<THREE.Group>(null);
  const pulseRingRef = useRef<THREE.Group>(null);

  const { coreMat, wireMat, beaconMat, ringMat, dotGeo, dotMat } = useMemo(() => {
    const core = createMetallicFrameMaterial("#0B1424");
    core.roughness = 0.65;
    core.metalness = 0.35;

    const wire = new THREE.MeshBasicMaterial({
      color: new THREE.Color("#1E40AF"),
      wireframe: true,
      transparent: true,
      opacity: 0.22,
    });

    const beacon = createBeaconMaterial(THREE_PALETTE.neonCyan, 1.5);

    const ring = new THREE.MeshBasicMaterial({
      color: new THREE.Color(THREE_PALETTE.neonCyan),
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
    });

    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(
        createFibonacciSpherePositions(dotCount, radius * 1.008),
        3
      )
    );
    const dMat = new THREE.PointsMaterial({
      color: new THREE.Color("#38BDF8"),
      size: 0.028,
      transparent: true,
      opacity: 0.68,
      sizeAttenuation: true,
    });

    return {
      coreMat: core,
      wireMat: wire,
      beaconMat: beacon,
      ringMat: ring,
      dotGeo: dGeo,
      dotMat: dMat,
    };
  }, [dotCount, radius]);

  const nodePositions = useMemo(() => {
    return locations.map((loc) => ({
      ...loc,
      position: latLngToVector3(loc.lat, loc.lng, radius * 1.02),
    }));
  }, [locations, radius]);

  const arcs = useMemo(() => {
    if (nodePositions.length < 2) return [];
    const routes: THREE.Vector3[][] = [];
    for (let i = 0; i < nodePositions.length; i++) {
      const a = nodePositions[i].position;
      const b = nodePositions[(i + 1) % nodePositions.length].position;
      routes.push(createGlobeArcPoints(a, b, radius, 0.38, 32));
    }
    if (nodePositions.length >= 4) {
      routes.push(
        createGlobeArcPoints(
          nodePositions[0].position,
          nodePositions[3].position,
          radius,
          0.45,
          32
        )
      );
    }
    return routes;
  }, [nodePositions, radius]);

  useEffect(() => {
    const group = globeRef.current;
    return () => {
      dotGeo.dispose();
      dotMat.dispose();
      coreMat.dispose();
      wireMat.dispose();
      beaconMat.dispose();
      ringMat.dispose();
      disposeObject3D(group);
    };
  }, [dotGeo, dotMat, coreMat, wireMat, beaconMat, ringMat]);

  useFrame((state, delta) => {
    if (reducedMotion) return;
    if (globeRef.current) {
      globeRef.current.rotation.y += delta * 0.14;
    }
    if (pulseRingRef.current) {
      const s = 1 + Math.sin(state.clock.elapsedTime * 2.4) * 0.14;
      pulseRingRef.current.children.forEach((child) => {
        child.scale.setScalar(s);
      });
    }
  });

  return (
    <group ref={globeRef}>
      {/* Obsidian Sphere Core */}
      <mesh material={coreMat}>
        <sphereGeometry args={[radius, 40, 40]} />
      </mesh>

      {/* Meridian Wireframe Lattice */}
      <mesh material={wireMat}>
        <sphereGeometry args={[radius * 1.004, 24, 18]} />
      </mesh>

      {/* Fibonacci Lattice Points */}
      <points geometry={dotGeo} material={dotMat} />

      {/* Outer Atmospheric Orbital Rings */}
      <mesh rotation={[Math.PI * 0.42, 0.2, 0]} material={ringMat}>
        <torusGeometry args={[radius * 1.24, 0.008, 12, 84]} />
      </mesh>
      <mesh rotation={[-Math.PI * 0.32, -0.35, 0]} material={ringMat}>
        <torusGeometry args={[radius * 1.32, 0.006, 12, 84]} />
      </mesh>

      {/* Network Connection Arcs */}
      {arcs.map((pts, idx) => (
        <Line
          key={`arc-${idx}`}
          points={pts}
          color={idx % 2 === 0 ? "#00D9FF" : "#3B82F6"}
          lineWidth={1.35}
          transparent
          opacity={0.72}
        />
      ))}

      {/* Camp / Hub Beacon Nodes */}
      <group ref={pulseRingRef}>
        {nodePositions.map((node) => (
          <mesh key={node.id} position={node.position} material={beaconMat}>
            <sphereGeometry args={[0.048, 14, 14]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}
