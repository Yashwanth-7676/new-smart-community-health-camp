"use client";

import { Environment, Lightformer } from "@react-three/drei";

interface CinematicLightingProps {
  enableShadows?: boolean;
}

/**
 * Rich multi-accent midnight studio lighting rig:
 * - Soft deep-navy ambient base with electric-blue key light
 * - Warm amber/coral rim spotlight for metallic/glass separation
 * - Cool neon-cyan & violet counter-rims + procedural Lightformer reflections
 */
export function CinematicLighting({ enableShadows = true }: CinematicLightingProps) {
  return (
    <>
      <fog attach="fog" args={["#080D18", 8, 22]} />

      <ambientLight intensity={0.34} color="#1E293B" />
      <hemisphereLight args={["#38BDF8", "#1E1B4B", 0.45]} />

      {/* Crisp Key Light */}
      <directionalLight
        position={[4, 5, 4]}
        intensity={1.3}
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
        intensity={2.2}
        color="#00D9FF"
      />

      {/* Warm Amber-Gold Opposing Rim Light */}
      <spotLight
        position={[4.6, 2.4, -3.8]}
        angle={0.55}
        penumbra={0.85}
        intensity={2.1}
        color="#FFB020"
      />

      {/* Subtle Violet Lower Fill + Mint Side Accent */}
      <pointLight position={[-3.2, -2.8, 2.6]} intensity={0.75} color="#8B5CF6" />
      <pointLight position={[3.0, -2.2, 2.2]} intensity={0.55} color="#2DD4A0" />

      {/* Procedural Studio Reflections */}
      <Environment resolution={128} frames={1}>
        <Lightformer
          form="rect"
          intensity={1.55}
          color="#00D9FF"
          position={[-4, 2, -3]}
          scale={[6, 2, 1]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.35}
          color="#FFB020"
          position={[4.2, 1.8, -2.5]}
          scale={[4.5, 2, 1]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.15}
          color="#8B5CF6"
          position={[3.5, 3.2, 2.5]}
          scale={[5, 3, 1]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="ring"
          intensity={0.95}
          color="#2DD4A0"
          position={[0, 5, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={5}
        />
      </Environment>
    </>
  );
}
