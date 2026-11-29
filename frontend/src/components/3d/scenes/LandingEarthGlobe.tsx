"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Line } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { latLngToVector3, createGlobeArcPoints } from "@/lib/three/geo";
import type { CameraPreset } from "@/components/3d/environment/CameraRig";
import type { EarthCamp } from "@/components/landing/earthCampData";

const EARTH_RADIUS = 1.6;
const EARTH_ROTATION = -2.93;
const TEXTURE_ROOT = "/textures/earth";

interface EarthTextures {
  day: THREE.Texture | null;
  night: THREE.Texture | null;
  bump: THREE.Texture | null;
  specular: THREE.Texture | null;
  proceduralFallback: boolean;
}

interface LandingEarthGlobeProps {
  camps: EarthCamp[];
  selectedCampId?: string | null;
  onSelectCamp: (campId: string) => void;
  onCameraPreset: (preset: CameraPreset | undefined) => void;
  reducedMotion: boolean;
}

function configureTexture(texture: THREE.Texture, color: boolean, maxAnisotropy: number) {
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = Math.min(maxAnisotropy, 8);
  texture.needsUpdate = true;
}

function useEarthTextures() {
  const [textures, setTextures] = useState<EarthTextures | null>(null);
  const { gl } = useThree();

  useEffect(() => {
    let active = true;
    let requiredTextureFailed = false;
    const loaded: THREE.Texture[] = [];
    const loader = new THREE.TextureLoader();
    const maxAnisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    const loadTexture = (url: string, color: boolean, optional = false) =>
      new Promise<THREE.Texture | null>((resolve, reject) => {
        loader.load(
          url,
          (texture) => {
            if (!active || requiredTextureFailed) {
              texture.dispose();
              resolve(null);
              return;
            }
            configureTexture(texture, color, maxAnisotropy);
            loaded.push(texture);
            resolve(texture);
          },
          undefined,
          (loadError) => {
            if (optional) {
              resolve(null);
              return;
            }
            reject(loadError);
          }
        );
      });

    Promise.all([
      loadTexture(`${TEXTURE_ROOT}/day.webp`, true),
      loadTexture(`${TEXTURE_ROOT}/bump.webp`, false),
      loadTexture(`${TEXTURE_ROOT}/specular.webp`, false),
      loadTexture(`${TEXTURE_ROOT}/night.webp`, true, true),
    ])
      .then(([day, bump, specular, night]) => {
        if (!active) {
          loaded.forEach((texture) => texture.dispose());
          return;
        }
        if (!day || !bump || !specular) {
          throw new Error("One or more required Earth surface textures are missing.");
        }
        setTextures({
          day,
          bump,
          specular,
          night,
          proceduralFallback: false,
        });
      })
      .catch((loadError: unknown) => {
        requiredTextureFailed = true;
        loaded.forEach((texture) => texture.dispose());
        loaded.length = 0;
        if (!active) return;

        console.warn(
          "Landing Earth textures failed to load; using the procedural error fallback.",
          loadError
        );
        loader.load(
          "/images/globe/earth-day.webp",
          (texture) => {
            if (!active) {
              texture.dispose();
              return;
            }
            configureTexture(texture, true, maxAnisotropy);
            loaded.push(texture);
            setTextures({
              day: texture,
              night: null,
              bump: null,
              specular: null,
              proceduralFallback: true,
            });
          },
          undefined,
          (fallbackError) => {
            if (active) {
              console.warn(
                "The procedural Earth error fallback could not be loaded.",
                fallbackError
              );
              setTextures({
                day: null,
                night: null,
                bump: null,
                specular: null,
                proceduralFallback: true,
              });
            }
          }
        );
      });

    return () => {
      active = false;
      loaded.forEach((texture) => texture.dispose());
    };
  }, [gl]);

  return textures;
}

function makeCampPreset(
  camp: EarthCamp,
  earthRotation: number
): CameraPreset | undefined {
  if (!camp.coordinates) return undefined;
  const target = latLngToVector3(
    camp.coordinates.latitude,
    camp.coordinates.longitude,
    EARTH_RADIUS * 1.03
  ).applyAxisAngle(new THREE.Vector3(0, 1, 0), earthRotation);
  const cameraPosition = target
    .clone()
    .add(target.clone().normalize().multiplyScalar(3.5));

  return {
    id: camp.id,
    label: camp.name,
    position: [cameraPosition.x, cameraPosition.y, cameraPosition.z],
    target: [target.x, target.y, target.z],
  };
}

function makeNightShader(material: THREE.MeshPhongMaterial, nightMap: THREE.Texture) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uEarthNightMap = { value: nightMap };
    shader.uniforms.uEarthSunDirection = {
      value: new THREE.Vector3(5, 2.5, 4).normalize(),
    };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vEarthWorldNormal;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvEarthWorldNormal = normalize(mat3(modelMatrix) * objectNormal);"
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform sampler2D uEarthNightMap;\nuniform vec3 uEarthSunDirection;\nvarying vec3 vEarthWorldNormal;"
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float earthSolarAngle = dot(normalize(vEarthWorldNormal), normalize(uEarthSunDirection));
        float earthDaylight = smoothstep(-0.12, 0.16, earthSolarAngle);
        vec3 earthCityLights = texture2D(uEarthNightMap, vMapUv).rgb;
        totalEmissiveRadiance += earthCityLights * (1.0 - earthDaylight) * 1.8;`
      );
  };
  material.customProgramCacheKey = () => "landing-earth-night-terminator-v1";
}

function EarthAtmosphere() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: `
          varying vec3 vNormal;
          varying vec3 vViewPosition;
          void main() {
            vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
            vNormal = normalize(normalMatrix * normal);
            vViewPosition = -viewPosition.xyz;
            gl_Position = projectionMatrix * viewPosition;
          }
        `,
        fragmentShader: `
          varying vec3 vNormal;
          varying vec3 vViewPosition;
          void main() {
            float rim = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0), 3.2);
            vec3 cyan = vec3(0.10, 0.76, 1.0);
            vec3 violet = vec3(0.28, 0.24, 0.78);
            vec3 color = mix(cyan, violet, smoothstep(0.2, 0.95, rim));
            gl_FragColor = vec4(color, rim * 0.68);
          }
        `,
        side: THREE.BackSide,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    []
  );
  useEffect(
    () => () => {
      material.dispose();
    },
    [material]
  );

  return (
    <>
      <mesh>
        <sphereGeometry args={[EARTH_RADIUS * 1.075, 48, 36]} />
        <primitive object={material} attach="material" />
      </mesh>
      <mesh>
        <sphereGeometry args={[EARTH_RADIUS * 1.035, 48, 36]} />
        <meshBasicMaterial
          color="#739eff"
          side={THREE.BackSide}
          transparent
          opacity={0.075}
          depthWrite={false}
        />
      </mesh>
    </>
  );
}

function EarthStars() {
  const positions = useMemo(() => {
    const values = new Float32Array(420 * 3);
    for (let index = 0; index < 420; index += 1) {
      const y = 1 - (index / 419) * 2;
      const radius = Math.sqrt(1 - y * y);
      const angle = index * Math.PI * (3 - Math.sqrt(5));
      const distance = 13 + (index % 7) * 1.7;
      values[index * 3] = Math.cos(angle) * radius * distance;
      values[index * 3 + 1] = y * distance;
      values[index * 3 + 2] = Math.sin(angle) * radius * distance;
    }
    return values;
  }, []);

  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        color="#b9ddff"
        size={0.035}
        transparent
        opacity={0.76}
        sizeAttenuation
        depthWrite={false}
      />
    </points>
  );
}

function EarthCampMarkers({
  camps,
  onSelectCamp,
  reducedMotion,
}: {
  camps: EarthCamp[];
  onSelectCamp: (campId: string) => void;
  reducedMotion: boolean;
}) {
  const rings = useRef<Array<THREE.Mesh | null>>([]);
  const markers = useMemo(
    () =>
      camps.flatMap((camp) => {
        if (!camp.coordinates) return [];
        return [
          {
            camp,
            position: latLngToVector3(
              camp.coordinates.latitude,
              camp.coordinates.longitude,
              EARTH_RADIUS * 1.012
            ),
          },
        ];
      }),
    [camps]
  );
  const arcs = useMemo(
    () =>
      markers.slice(0, -1).flatMap((marker, index) => {
        const next = markers[index + 1];
        if (marker.position.angleTo(next.position) > 0.35) return [];
        return [
          {
            id: `${marker.camp.id}-${next.camp.id}`,
            points: createGlobeArcPoints(
              marker.position,
              next.position,
              EARTH_RADIUS * 1.012,
              0.18,
              24
            ),
          },
        ];
      }),
    [markers]
  );

  useFrame(({ clock }) => {
    if (reducedMotion) return;
    const pulse = 1 + Math.sin(clock.elapsedTime * 2.6) * 0.18;
    rings.current.forEach((ring) => ring?.scale.setScalar(pulse));
  });

  return (
    <>
      {arcs.map(({ id, points }, index) => (
        <Line
          key={id}
          points={points}
          color={index === 0 ? "#52dfff" : "#7c83ff"}
          lineWidth={1}
          transparent
          opacity={0.62}
        />
      ))}
      {markers.map(({ camp, position }, index) => (
        <group
          key={camp.id}
          position={position}
          quaternion={new THREE.Quaternion().setFromUnitVectors(
            new THREE.Vector3(0, 0, 1),
            position.clone().normalize()
          )}
          onClick={(event) => {
            event.stopPropagation();
            onSelectCamp(camp.id);
          }}
        >
          <mesh position={[0, 0, 0.025]} renderOrder={3}>
            <sphereGeometry args={[0.032, 16, 16]} />
            <meshBasicMaterial color="#b8f5ff" toneMapped={false} />
          </mesh>
          <mesh ref={(mesh) => (rings.current[index] = mesh)} position={[0, 0, 0.015]}>
            <ringGeometry args={[0.042, 0.05, 32]} />
            <meshBasicMaterial
              color="#37dfff"
              transparent
              opacity={0.84}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
          <mesh position={[0, 0, 0.012]}>
            <ringGeometry args={[0.063, 0.068, 32]} />
            <meshBasicMaterial
              color="#60a5fa"
              transparent
              opacity={0.38}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}
    </>
  );
}

export function LandingEarthGlobe({
  camps,
  selectedCampId,
  onSelectCamp,
  onCameraPreset,
  reducedMotion,
}: LandingEarthGlobeProps) {
  const earthRootRef = useRef<THREE.Group>(null);
  const textures = useEarthTextures();
  const selectedCamp = camps.find(
    (camp) => camp.id === selectedCampId && camp.coordinates !== null
  );

  useEffect(() => {
    onCameraPreset(
      selectedCamp
        ? makeCampPreset(selectedCamp, earthRootRef.current?.rotation.y ?? EARTH_ROTATION)
        : undefined
    );
  }, [onCameraPreset, selectedCamp]);

  const earthMaterial = useMemo(() => {
    if (!textures) return null;
    const material = new THREE.MeshPhongMaterial({
      map: textures.day ?? undefined,
      bumpMap: textures.bump ?? undefined,
      bumpScale: textures.bump ? 0.025 : 0,
      specularMap: textures.specular ?? undefined,
      specular: new THREE.Color("#9dcfe4"),
      shininess: textures.proceduralFallback ? 8 : 24,
    });
    if (textures.night) makeNightShader(material, textures.night);
    return material;
  }, [textures]);

  useEffect(
    () => () => {
      earthMaterial?.dispose();
    },
    [earthMaterial]
  );

  useFrame((_, delta) => {
    if (!reducedMotion && earthRootRef.current) {
      earthRootRef.current.rotation.y += delta * 0.006;
    }
  });

  return (
    <>
      <color attach="background" args={["#050914"]} />
      <ambientLight intensity={0.5} color="#a8c9ff" />
      <directionalLight position={[5, 2.5, 4]} intensity={2.0} color="#fff4dd" />
      <EarthStars />
      <group ref={earthRootRef} rotation={[0, EARTH_ROTATION, 0]}>
        <mesh>
          <sphereGeometry args={[EARTH_RADIUS, 64, 64]} />
          {earthMaterial ? (
            <primitive object={earthMaterial} attach="material" />
          ) : (
            <meshPhongMaterial color="#14517a" />
          )}
        </mesh>
        <EarthCampMarkers
          camps={camps}
          onSelectCamp={onSelectCamp}
          reducedMotion={reducedMotion}
        />
        <EarthAtmosphere />
      </group>
    </>
  );
}
