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
  iceWhite: "#E0F2FE",
} as const;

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
