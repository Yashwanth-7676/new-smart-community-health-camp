"use client";

import { Environment, Lightformer } from "@react-three/drei";

interface CinematicLightingProps {
  enableShadows?: boolean;
}

/**
 * Controlled midnight healthcare lighting rig:
 * - Soft deep-blue ambient illumination
 * - Directional clinical key light with restrained shadows
 * - Neon cyan back-rim accent
 * - Procedural Lightformer environment (zero external HDR CDN dependencies)
 */
export function CinematicLighting({ enableShadows = true }: CinematicLightingProps) {
  return (
    <>
      <fog attach="fog" args={["#080D18", 8, 22]} />

      <ambientLight intensity={0.35} color="#1E3A8A" />
      <hemisphereLight args={["#38BDF8", "#080D18", 0.4]} />

      {/* Electric Blue Key Light */}
      <directionalLight
        position={[4, 5, 4]}
        intensity={1.35}
        color="#DBEAFE"
        castShadow={enableShadows}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-bias={-0.0005}
      />

      {/* Neon Cyan Rim Light */}
      <spotLight
        position={[-4.5, 3, -3.5]}
        angle={0.55}
        penumbra={0.8}
        intensity={2.4}
        color="#00D9FF"
      />

      {/* Subtle Lower Fill */}
      <pointLight position={[0, -3.5, 2.5]} intensity={0.6} color="#2563EB" />

      {/* Procedural Studio Reflections */}
      <Environment resolution={128} frames={1}>
        <Lightformer
          form="rect"
          intensity={1.6}
          color="#00D9FF"
          position={[-4, 2, -3]}
          scale={[6, 2, 1]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.2}
          color="#2563EB"
          position={[4, 3, 2]}
          scale={[5, 3, 1]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="ring"
          intensity={0.9}
          color="#E0F2FE"
          position={[0, 5, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={5}
        />
      </Environment>
    </>
  );
}
