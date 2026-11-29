import * as THREE from "three";

/**
 * Shared palette constants aligned with Step 03 design tokens.
 */
export const THREE_PALETTE = {
  midnight: "#080D18",
  obsidian: "#0D1626",
  surface: "#111E30",
  elevated: "#17283C",
  electricBlue: "#2563EB",
  neonCyan: "#00D9FF",
  emerald: "#10B981",
  mint: "#2DD4A0",
  amber: "#FFB020",
  coral: "#FF6B5B",
  violet: "#8B5CF6",
  magenta: "#E879F9",
  iceWhite: "#E0F2FE",
} as const;

export function createFresnelGlassMaterial(
  primaryRim: string = THREE_PALETTE.neonCyan,
  secondaryRim: string = THREE_PALETTE.violet,
  opacity = 0.72
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uPrimaryRim: { value: new THREE.Color(primaryRim) },
      uSecondaryRim: { value: new THREE.Color(secondaryRim) },
      uOpacity: { value: opacity },
    },
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying float vMix;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        vMix = clamp(position.y * 0.65 + 0.5, 0.0, 1.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uPrimaryRim;
      uniform vec3 uSecondaryRim;
      uniform float uOpacity;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying float vMix;
      void main() {
        vec3 viewDir = normalize(vViewPos);
        float ndotv = abs(dot(normalize(vNormalView), viewDir));
        float fresnel = pow(1.0 - clamp(ndotv, 0.0, 1.0), 2.15);
        vec3 rim = mix(uSecondaryRim, uPrimaryRim, vMix);
        float alpha = clamp((0.08 + fresnel * 0.88) * uOpacity, 0.0, 0.92);
        gl_FragColor = vec4(rim * (0.45 + fresnel * 1.15), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

export function createEdgeLineMaterial(
  color: string = THREE_PALETTE.neonCyan,
  opacity = 0.52
): THREE.LineBasicMaterial {
  return new THREE.LineBasicMaterial({
    color: new THREE.Color(color),
    transparent: true,
    opacity,
  });
}

export function createHologramShellMaterial(
  color: string = THREE_PALETTE.neonCyan,
  opacity = 0.22
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color),
    emissive: new THREE.Color(THREE_PALETTE.electricBlue),
    emissiveIntensity: 0.35,
    roughness: 0.22,
    metalness: 0.15,
    transmission: 0.45,
    thickness: 0.4,
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

export function createWireframeOverlayMaterial(
  color: string = THREE_PALETTE.neonCyan,
  opacity = 0.26
): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: new THREE.Color(color),
    wireframe: true,
    transparent: true,
    opacity,
    depthWrite: false,
  });
}

export function createMetallicFrameMaterial(
  color: string = THREE_PALETTE.elevated
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    metalness: 0.82,
    roughness: 0.28,
    emissive: new THREE.Color(THREE_PALETTE.obsidian),
    emissiveIntensity: 0.2,
  });
}

export function createBeaconMaterial(
  color: string = THREE_PALETTE.neonCyan,
  emissiveIntensity = 1.25
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    emissive: new THREE.Color(color),
    emissiveIntensity,
    roughness: 0.2,
    metalness: 0.1,
  });
}

/**
 * Recursively dispose geometries and materials inside a Three.js Object3D
 * to prevent GPU memory leaks on route transitions.
 */
export function disposeObject3D(root: THREE.Object3D | null): void {
  if (!root) return;
  root.traverse((child) => {
    if (
      child instanceof THREE.Mesh ||
      child instanceof THREE.Line ||
      child instanceof THREE.Points
    ) {
      child.geometry?.dispose();
      const mat = child.material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => m.dispose());
      } else if (mat) {
        mat.dispose();
      }
    }
  });
}
