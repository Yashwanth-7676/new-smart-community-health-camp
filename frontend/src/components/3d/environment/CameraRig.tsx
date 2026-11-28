"use client";

import { useEffect, useRef } from "react";
import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";

export interface CameraPreset {
  id: string;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

interface CameraRigProps {
  preset?: CameraPreset;
  reducedMotion?: boolean;
  enableZoom?: boolean;
  minDistance?: number;
  maxDistance?: number;
  pointerParallax?: boolean;
}

const DEFAULT_TARGET: [number, number, number] = [0, 0, 0];

/**
 * Smooth camera controller supporting damped preset transitions,
 * touch-friendly OrbitControls, and gentle pointer parallax.
 */
export function CameraRig({
  preset,
  reducedMotion = false,
  enableZoom = true,
  minDistance = 2.8,
  maxDistance = 8.5,
  pointerParallax = true,
}: CameraRigProps) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const isTransitioning = useRef(false);
  const desiredPos = useRef(new THREE.Vector3(0, 0.2, 5.5));
  const desiredTarget = useRef(new THREE.Vector3(...DEFAULT_TARGET));
  const { camera } = useThree();

  useEffect(() => {
    if (!preset) return;
    desiredPos.current.set(...preset.position);
    desiredTarget.current.set(...preset.target);
    if (reducedMotion) {
      camera.position.copy(desiredPos.current);
      if (controlsRef.current) {
        controlsRef.current.target.copy(desiredTarget.current);
        controlsRef.current.update();
      }
    } else {
      isTransitioning.current = true;
    }
  }, [preset, reducedMotion, camera]);

  useFrame((state, delta) => {
    const controls = controlsRef.current;

    if (isTransitioning.current) {
      camera.position.x = THREE.MathUtils.damp(
        camera.position.x,
        desiredPos.current.x,
        5,
        delta
      );
      camera.position.y = THREE.MathUtils.damp(
        camera.position.y,
        desiredPos.current.y,
        5,
        delta
      );
      camera.position.z = THREE.MathUtils.damp(
        camera.position.z,
        desiredPos.current.z,
        5,
        delta
      );

      if (controls) {
        controls.target.lerp(desiredTarget.current, Math.min(1, delta * 5));
        controls.update();
      }

      if (camera.position.distanceTo(desiredPos.current) < 0.03) {
        isTransitioning.current = false;
      }
      return;
    }

    if (pointerParallax && !reducedMotion && controls) {
      const targetOffsetX = state.pointer.x * 0.14;
      const targetOffsetY = state.pointer.y * 0.08;
      controls.target.x = THREE.MathUtils.damp(
        controls.target.x,
        desiredTarget.current.x + targetOffsetX,
        3,
        delta
      );
      controls.target.y = THREE.MathUtils.damp(
        controls.target.y,
        desiredTarget.current.y + targetOffsetY,
        3,
        delta
      );
      controls.update();
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan={false}
      enableZoom={enableZoom}
      enableDamping={!reducedMotion}
      dampingFactor={0.07}
      rotateSpeed={0.65}
      zoomSpeed={0.7}
      minDistance={minDistance}
      maxDistance={maxDistance}
      minPolarAngle={Math.PI * 0.18}
      maxPolarAngle={Math.PI * 0.82}
      onStart={() => {
        isTransitioning.current = false;
      }}
    />
  );
}
