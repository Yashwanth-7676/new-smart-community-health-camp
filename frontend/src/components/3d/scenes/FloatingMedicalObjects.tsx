"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  THREE_PALETTE,
  createBeaconMaterial,
  createHologramShellMaterial,
  createMetallicFrameMaterial,
  disposeObject3D,
} from "@/lib/three/materials";

export type MedicalObjectKind =
  "all" | "cross" | "shield" | "heart" | "capsule" | "rings";

interface ObjectTransformProps {
  position?: [number, number, number];
  scale?: number;
  reducedMotion?: boolean;
}

export function MedicalCross3D({
  position = [0, 0, 0],
  scale = 1,
  reducedMotion = false,
}: ObjectTransformProps) {
  const ref = useRef<THREE.Group>(null);
  const frameMat = useMemo(() => createMetallicFrameMaterial("#17283C"), []);
  const coreMat = useMemo(() => createBeaconMaterial(THREE_PALETTE.neonCyan, 0.9), []);

  useEffect(() => {
    const group = ref.current;
    return () => {
      frameMat.dispose();
      coreMat.dispose();
      disposeObject3D(group);
    };
  }, [frameMat, coreMat]);

  useFrame((state, delta) => {
    if (reducedMotion || !ref.current) return;
    ref.current.rotation.y += delta * 0.45;
    ref.current.position.y = position[1] + Math.sin(state.clock.elapsedTime * 1.3) * 0.08;
  });

  return (
    <group ref={ref} position={position} scale={scale}>
      <mesh material={coreMat}>
        <boxGeometry args={[0.26, 0.84, 0.16]} />
      </mesh>
      <mesh material={coreMat}>
        <boxGeometry args={[0.84, 0.26, 0.16]} />
      </mesh>
      <mesh material={frameMat}>
        <torusGeometry args={[0.62, 0.022, 12, 48]} />
      </mesh>
    </group>
  );
}

export function HealthcareShield3D({
  position = [0, 0, 0],
  scale = 1,
  reducedMotion = false,
}: ObjectTransformProps) {
  const ref = useRef<THREE.Group>(null);

  const { shieldGeo, glassMat, trimMat } = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.56);
    shape.lineTo(0.42, 0.38);
    shape.quadraticCurveTo(0.4, -0.18, 0, -0.58);
    shape.quadraticCurveTo(-0.4, -0.18, -0.42, 0.38);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.09,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.025,
      bevelSegments: 3,
    });
    geo.center();

    return {
      shieldGeo: geo,
      glassMat: createHologramShellMaterial(THREE_PALETTE.electricBlue, 0.42),
      trimMat: createBeaconMaterial(THREE_PALETTE.neonCyan, 0.8),
    };
  }, []);

  useEffect(() => {
    const group = ref.current;
    return () => {
      shieldGeo.dispose();
      glassMat.dispose();
      trimMat.dispose();
      disposeObject3D(group);
    };
  }, [shieldGeo, glassMat, trimMat]);

  useFrame((state, delta) => {
    if (reducedMotion || !ref.current) return;
    ref.current.rotation.y += delta * 0.35;
    ref.current.position.y = position[1] + Math.cos(state.clock.elapsedTime * 1.1) * 0.08;
  });

  return (
    <group ref={ref} position={position} scale={scale}>
      <mesh geometry={shieldGeo} material={glassMat} />
      <mesh position={[0, 0.02, 0.08]} material={trimMat}>
        <torusGeometry args={[0.17, 0.018, 10, 32]} />
      </mesh>
    </group>
  );
}

export function HeartSymbol3D({
  position = [0, 0, 0],
  scale = 1,
  reducedMotion = false,
}: ObjectTransformProps) {
  const ref = useRef<THREE.Group>(null);

  const { heartGeo, heartMat } = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0.14);
    s.bezierCurveTo(0.18, 0.42, 0.56, 0.28, 0.48, -0.06);
    s.bezierCurveTo(0.4, -0.32, 0.12, -0.44, 0, -0.54);
    s.bezierCurveTo(-0.12, -0.44, -0.4, -0.32, -0.48, -0.06);
    s.bezierCurveTo(-0.56, 0.28, -0.18, 0.42, 0, 0.14);

    const geo = new THREE.ExtrudeGeometry(s, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.03,
      bevelSegments: 4,
    });
    geo.center();

    return {
      heartGeo: geo,
      heartMat: createBeaconMaterial("#38BDF8", 0.95),
    };
  }, []);

  useEffect(() => {
    const group = ref.current;
    return () => {
      heartGeo.dispose();
      heartMat.dispose();
      disposeObject3D(group);
    };
  }, [heartGeo, heartMat]);

  useFrame((state, delta) => {
    if (reducedMotion || !ref.current) return;
    const t = state.clock.elapsedTime;
    ref.current.rotation.y += delta * 0.4;
    const beat = scale * (1 + Math.sin(t * 2.8) * 0.045);
    ref.current.scale.setScalar(beat);
  });

  return (
    <group ref={ref} position={position} scale={scale}>
      <mesh geometry={heartGeo} material={heartMat} />
    </group>
  );
}

export function MedicalCapsule3D({
  position = [0, 0, 0],
  scale = 1,
  reducedMotion = false,
}: ObjectTransformProps) {
  const ref = useRef<THREE.Group>(null);
  const topMat = useMemo(
    () => createBeaconMaterial(THREE_PALETTE.electricBlue, 0.75),
    []
  );
  const bottomMat = useMemo(
    () => createHologramShellMaterial(THREE_PALETTE.neonCyan, 0.55),
    []
  );

  useEffect(() => {
    const group = ref.current;
    return () => {
      topMat.dispose();
      bottomMat.dispose();
      disposeObject3D(group);
    };
  }, [topMat, bottomMat]);

  useFrame((state, delta) => {
    if (reducedMotion || !ref.current) return;
    ref.current.rotation.x += delta * 0.3;
    ref.current.rotation.z += delta * 0.25;
    ref.current.position.y =
      position[1] + Math.sin(state.clock.elapsedTime * 1.5 + 1.2) * 0.07;
  });

  return (
    <group ref={ref} position={position} scale={scale} rotation={[0.35, 0.2, 0.55]}>
      <mesh position={[0, 0.16, 0]} material={topMat}>
        <capsuleGeometry args={[0.17, 0.24, 8, 20]} />
      </mesh>
      <mesh position={[0, -0.16, 0]} material={bottomMat}>
        <capsuleGeometry args={[0.165, 0.24, 8, 20]} />
      </mesh>
    </group>
  );
}

export function HolographicRings3D({
  position = [0, 0, 0],
  scale = 1,
  reducedMotion = false,
}: ObjectTransformProps) {
  const outerRef = useRef<THREE.Mesh>(null);
  const innerRef = useRef<THREE.Mesh>(null);
  const ringMat = useMemo(() => createBeaconMaterial(THREE_PALETTE.neonCyan, 1.0), []);
  const frameMat = useMemo(() => createMetallicFrameMaterial("#2563EB"), []);

  useEffect(() => {
    return () => {
      ringMat.dispose();
      frameMat.dispose();
    };
  }, [ringMat, frameMat]);

  useFrame((_, delta) => {
    if (reducedMotion) return;
    if (outerRef.current) {
      outerRef.current.rotation.x += delta * 0.45;
      outerRef.current.rotation.y += delta * 0.3;
    }
    if (innerRef.current) {
      innerRef.current.rotation.y -= delta * 0.55;
      innerRef.current.rotation.z += delta * 0.25;
    }
  });

  return (
    <group position={position} scale={scale}>
      <mesh ref={outerRef} material={ringMat}>
        <torusGeometry args={[0.56, 0.018, 12, 64]} />
      </mesh>
      <mesh ref={innerRef} rotation={[Math.PI / 3, 0, 0]} material={frameMat}>
        <torusGeometry args={[0.41, 0.022, 12, 56]} />
      </mesh>
    </group>
  );
}

interface FloatingMedicalObjectsProps {
  focus?: MedicalObjectKind;
  reducedMotion?: boolean;
}

/**
 * Composed showcase of reusable medical 3D objects, supporting either
 * full ensemble arrangement or focused single-object inspection.
 */
export function FloatingMedicalObjects({
  focus = "all",
  reducedMotion = false,
}: FloatingMedicalObjectsProps) {
  if (focus === "cross") {
    return <MedicalCross3D scale={1.45} reducedMotion={reducedMotion} />;
  }
  if (focus === "shield") {
    return <HealthcareShield3D scale={1.5} reducedMotion={reducedMotion} />;
  }
  if (focus === "heart") {
    return <HeartSymbol3D scale={1.55} reducedMotion={reducedMotion} />;
  }
  if (focus === "capsule") {
    return <MedicalCapsule3D scale={1.55} reducedMotion={reducedMotion} />;
  }
  if (focus === "rings") {
    return <HolographicRings3D scale={1.45} reducedMotion={reducedMotion} />;
  }

  return (
    <group>
      <MedicalCross3D
        position={[-1.9, 0.45, -0.3]}
        scale={0.9}
        reducedMotion={reducedMotion}
      />
      <HealthcareShield3D
        position={[0, 0.15, 0.25]}
        scale={1.05}
        reducedMotion={reducedMotion}
      />
      <HeartSymbol3D
        position={[1.85, 0.4, -0.25]}
        scale={0.95}
        reducedMotion={reducedMotion}
      />
      <MedicalCapsule3D
        position={[-1.1, -0.95, 0.45]}
        scale={0.85}
        reducedMotion={reducedMotion}
      />
      <HolographicRings3D
        position={[1.15, -0.9, 0.35]}
        scale={0.85}
        reducedMotion={reducedMotion}
      />
    </group>
  );
}
