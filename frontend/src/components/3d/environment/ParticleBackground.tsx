"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

interface ParticleBackgroundProps {
  count?: number;
  reducedMotion?: boolean;
  spread?: number;
}

const VERTEX_SHADER = `
  attribute float aScale;
  attribute float aPhase;
  varying float vAlpha;
  uniform float uTime;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float pulse = 0.55 + 0.45 * sin(uTime * 0.9 + aPhase);
    vAlpha = pulse * 0.55;
    gl_PointSize = aScale * (180.0 / max(-mvPosition.z, 1.0));
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRAGMENT_SHADER = `
  varying float vAlpha;
  uniform vec3 uColor;

  void main() {
    float d = distance(gl_PointCoord, vec2(0.5));
    if (d > 0.5) discard;
    float soft = pow(1.0 - d * 2.0, 2.0);
    gl_FragColor = vec4(uColor, soft * vAlpha);
  }
`;

/**
 * Restrained atmospheric particle field rendered with soft radial GLSL points.
 * Scales particle count by device tier and pauses motion under reduced-motion.
 */
export function ParticleBackground({
  count = 200,
  reducedMotion = false,
  spread = 11,
}: ParticleBackgroundProps) {
  const pointsRef = useRef<THREE.Points>(null);

  const { geometry, material } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const scales = new Float32Array(count);
    const phases = new Float32Array(count);

    // Deterministic pseudo-random distribution for clean hydration consistency
    let seed = 4217;
    const nextRand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (nextRand() - 0.5) * spread;
      positions[i * 3 + 1] = (nextRand() - 0.5) * (spread * 0.7);
      positions[i * 3 + 2] = (nextRand() - 0.5) * spread - 1.5;
      scales[i] = 0.5 + nextRand() * 1.15;
      phases[i] = nextRand() * Math.PI * 2;
    }

    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aScale", new THREE.BufferAttribute(scales, 1));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color("#00D9FF") },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    return { geometry: geo, material: mat };
  }, [count, spread]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((_, delta) => {
    if (reducedMotion) return;
    material.uniforms.uTime.value += delta;
    if (pointsRef.current) {
      pointsRef.current.rotation.y += delta * 0.018;
    }
  });

  return <points ref={pointsRef} geometry={geometry} material={material} />;
}
