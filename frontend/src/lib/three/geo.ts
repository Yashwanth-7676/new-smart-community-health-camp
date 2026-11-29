import * as THREE from "three";

export interface GlobeLocationNode {
  id: string;
  label: string;
  lat: number;
  lng: number;
  kind?: "hub" | "camp" | "outreach";
}

/**
 * Convert geographic latitude & longitude (degrees) into 3D Cartesian coordinates
 * on a sphere of the given radius.
 */
export function latLngToVector3(lat: number, lng: number, radius: number): THREE.Vector3 {
  const phi = (90 - lat) * (Math.PI / 180);
  const theta = (lng + 180) * (Math.PI / 180);

  const x = -(radius * Math.sin(phi) * Math.cos(theta));
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);

  return new THREE.Vector3(x, y, z);
}

/**
 * Build curved quadratic/cubic arc points over the globe surface between two nodes.
 */
export function createGlobeArcPoints(
  start: THREE.Vector3,
  end: THREE.Vector3,
  radius: number,
  arcLift = 0.28,
  segments = 36
): THREE.Vector3[] {
  const mid = start.clone().add(end).multiplyScalar(0.5);
  const chord = start.distanceTo(end);
  const elevatedRadius = radius + Math.min(arcLift, chord * 0.22);
  mid.normalize().multiplyScalar(elevatedRadius);

  const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
  return curve.getPoints(segments);
}

/**
 * Generate evenly distributed points on a sphere using a Fibonacci lattice
 * for crisp stylized continental/grid points without heavy external textures.
 */
export function createFibonacciSpherePositions(
  count: number,
  radius: number
): Float32Array {
  const positions = new Float32Array(count * 3);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const theta = goldenAngle * i;

    positions[i * 3] = Math.cos(theta) * r * radius;
    positions[i * 3 + 1] = y * radius;
    positions[i * 3 + 2] = Math.sin(theta) * r * radius;
  }

  return positions;
}

/**
 * Create a lightweight chamfered/rounded architectural prism centered at the origin
 * for smooth glass clinic pavilions without heavy external geometries or textures.
 */
export function createChamferedBoxGeometry(
  width: number,
  height: number,
  depth: number,
  radius = 0.08,
  bevel = 0.03
): THREE.ExtrudeGeometry {
  const innerW = Math.max(0.05, width - bevel * 2);
  const innerH = Math.max(0.05, height - bevel * 2);
  const innerD = Math.max(0.04, depth - bevel * 2);
  const r = Math.min(radius, innerW * 0.42, innerH * 0.42);
  const hw = innerW / 2;
  const hh = innerH / 2;

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: innerD,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 4,
  });
  geom.center();
  geom.computeVertexNormals();
  return geom;
}
