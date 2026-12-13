import * as THREE from "three";
import { softCircleTexture } from "../textures";
import type { Environment } from "./types";

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function groundHeight(x: number, z: number): number {
  const dist = Math.max(0, -z - 0.2);
  const fade = Math.min(1, dist / 1.4);
  const roll =
    Math.sin(x * 0.23 + 0.4) * 1.25 +
    Math.cos(z * 0.18 + 0.8) * 0.95 +
    Math.sin(x * 0.55 + z * 0.31) * 0.38;
  return -0.62 + roll * fade * Math.min(1, 0.2 + dist * 0.11);
}

export function createHills(): Environment {
  const group = new THREE.Group();
  group.name = "hills";
  const rng = mulberry32(85);

  const sunDir = new THREE.Vector3(0.42, 0.78, 0.38).normalize();
  const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x6f8f48, 0.72);
  const sun = new THREE.DirectionalLight(0xfff0cf, 3.1);
  sun.position.copy(sunDir).multiplyScalar(30);
  const fill = new THREE.DirectionalLight(0x8eb7dd, 0.45);
  fill.position.set(-12, 6, 8);
  group.add(hemi, sun, fill);

  group.add(createSky(sunDir));
  group.add(createHillsMesh());
  group.add(createRidge(-18, 1.15, 0.42));
  group.add(createRidge(-26, 0.72, 0.58));
  group.add(createTrees(rng));
  const grass = createGrass(rng);
  group.add(grass.mesh);
  const flowers = createFlowers(rng);
  group.add(flowers);
  const motes = createMotes(rng);
  group.add(motes.points);

  const sunMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.7, 28, 20),
    new THREE.MeshBasicMaterial({ color: 0xfff6dd }),
  );
  sunMesh.position.copy(sunDir).multiplyScalar(48);
  group.add(sunMesh);

  return {
    group,
    update(time) {
      const t = time / 1000;
      const shader = grass.material.userData.shader as { uniforms: { uTime: { value: number } } } | undefined;
      if (shader) shader.uniforms.uTime.value = t;
      const positions = motes.points.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < positions.count; i += 1) {
        const speed = motes.speeds[i] ?? 0.05;
        let y = positions.getY(i) + speed * 0.016;
        let x = positions.getX(i) + Math.sin(t * 0.4 + i) * 0.002;
        if (y > 2.4) y = -0.4;
        if (x > 6) x = -6;
        positions.setY(i, y);
        positions.setX(i, x);
      }
      positions.needsUpdate = true;
    },
    dispose() {
      group.traverse((child) => {
        const mesh = child as THREE.Mesh;
        mesh.geometry?.dispose();
        const material = mesh.material;
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else material?.dispose();
      });
    },
  };
}

function createSky(sunDir: THREE.Vector3): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    uniforms: { uSunDir: { value: sunDir }, uTime: { value: 0 } },
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      varying vec3 vWorld;
      uniform vec3 uSunDir;
      uniform float uTime;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 5; i++) {
          v += a * noise(p);
          p *= 2.03;
          a *= 0.5;
        }
        return v;
      }
      void main() {
        vec3 dir = normalize(vWorld - cameraPosition);
        float h = dir.y;
        vec3 zenith = vec3(0.07, 0.24, 0.62);
        vec3 mid = vec3(0.30, 0.52, 0.78);
        vec3 horizon = vec3(0.78, 0.52, 0.32);
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.22, h));
        col = mix(col, zenith, smoothstep(0.12, 0.72, h));
        float sun = pow(max(dot(dir, normalize(uSunDir)), 0.0), 700.0);
        float glow = pow(max(dot(dir, normalize(uSunDir)), 0.0), 6.0);
        col += vec3(0.85, 0.55, 0.22) * glow * 0.28;
        col += vec3(1.0, 0.92, 0.7) * sun;
        vec2 cloudUv = dir.xz / max(0.22, dir.y + 0.28) * 1.7;
        cloudUv.x += uTime * 0.015;
        float n = fbm(cloudUv);
        float cloud = smoothstep(0.55, 0.75, n);
        cloud *= smoothstep(0.58, 0.12, h) * smoothstep(0.0, 0.18, h);
        col = mix(col, vec3(0.9, 0.93, 0.97), cloud * 0.85);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(70, 48, 32), material);
  sky.frustumCulled = false;
  sky.onBeforeRender = () => {
    material.uniforms.uTime.value = performance.now() / 1000;
  };
  return sky;
}

function createHillsMesh(): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(26, 16, 160, 110);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, -8.2);
  const position = geometry.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(position.count * 3);
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const y = groundHeight(x, z);
    position.setY(i, y);
    const slope = y + 0.62;
    color.setRGB(0.07 + Math.max(0, slope) * 0.06, 0.24 + Math.max(0, 0.8 - slope) * 0.16, 0.06);
    if (slope > 0.7) color.lerp(new THREE.Color(0.42, 0.48, 0.32), 0.4);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

function createRidge(z: number, height: number, tint: number): THREE.Mesh {
  const segments = 100;
  const positions: number[] = [];
  const colors: number[] = [];
  const base = -0.4;
  for (let i = 0; i < segments; i += 1) {
    const x0 = -30 + (60 * i) / segments;
    const x1 = -30 + (60 * (i + 1)) / segments;
    const peak = (x: number) =>
      base +
      height *
        (Math.abs(Math.sin(x * 0.16 + z)) * 2.4 +
          Math.abs(Math.sin(x * 0.41 + 1.7)) * 1.15 +
          Math.sin(x * 0.93) * 0.28);
    const y0 = peak(x0);
    const y1 = peak(x1);
    positions.push(x0, base, z, x1, base, z, x1, y1, z, x0, base, z, x1, y1, z, x0, y0, z);
    for (let k = 0; k < 6; k += 1) {
      const top = k === 2 || k === 4 || k === 5;
      const shade = top ? tint + 0.08 : tint - 0.08;
      colors.push(shade * 0.75, shade * 0.84, shade);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }),
  );
}

function createTrees(rng: () => number): THREE.Group {
  const group = new THREE.Group();
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0x1d6a34, roughness: 0.9 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x14532c, roughness: 0.92 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3424, roughness: 0.86 });
  const foliage = new THREE.ConeGeometry(0.55, 1.5, 7);
  const trunk = new THREE.CylinderGeometry(0.08, 0.1, 0.45, 6);
  for (let i = 0; i < 11; i += 1) {
    const x = (rng() - 0.5) * 14;
    const z = -6 - rng() * 8;
    const y = groundHeight(x, z);
    const scale = 0.45 + rng() * 0.7;
    const tree = new THREE.Group();
    const stem = new THREE.Mesh(trunk, trunkMat);
    stem.position.y = 0.2 * scale;
    stem.scale.setScalar(scale);
    const crown = new THREE.Mesh(foliage, i % 3 === 0 ? darkMat : foliageMat);
    crown.position.y = 1.05 * scale;
    crown.scale.setScalar(scale);
    tree.add(stem, crown);
    tree.position.set(x, y, z);
    group.add(tree);
  }
  return group;
}

function createGrass(rng: () => number): { mesh: THREE.InstancedMesh; material: THREE.MeshStandardMaterial } {
  const count = 7000;
  const geometry = new THREE.PlaneGeometry(0.028, 1, 1, 4);
  geometry.translate(0, 0.5, 0);
  const phases = new Float32Array(count);
  for (let i = 0; i < count; i += 1) phases[i] = rng() * Math.PI * 2;
  geometry.setAttribute("aPhase", new THREE.InstancedBufferAttribute(phases, 1));

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  material.customProgramCacheKey = () => "grass-wind-v1";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    material.userData.shader = shader;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
         attribute float aPhase;
         uniform float uTime;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         float wind = sin(uTime * 1.7 + aPhase + transformed.x * 3.0) * 0.12;
         transformed.x += wind * transformed.y * transformed.y;
         transformed.z += cos(uTime * 1.25 + aPhase) * 0.08 * transformed.y;`,
      );
  };

  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let written = 0;
  while (written < count) {
    const x = (rng() - 0.5) * 14;
    const z = -0.55 - rng() * 11;
    const y = groundHeight(x, z);
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rng() * Math.PI, 0);
    const height = 0.1 + rng() * 0.18;
    dummy.scale.set(0.7 + rng() * 0.8, height, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(written, dummy.matrix);
    color.setHSL(0.26 + rng() * 0.08, 0.45 + rng() * 0.35, 0.22 + rng() * 0.2);
    mesh.setColorAt(written, color);
    written += 1;
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return { mesh, material };
}

function createFlowers(rng: () => number): THREE.InstancedMesh {
  const count = 70;
  const geometry = new THREE.SphereGeometry(0.045, 6, 5);
  const material = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0 });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const palette = [0xf4e27a, 0xf2f6ef, 0xe7a0b4, 0xf0d48a];
  for (let i = 0; i < count; i += 1) {
    const x = (rng() - 0.5) * 8;
    const z = -3.5 - rng() * 6;
    dummy.position.set(x, groundHeight(x, z) + 0.06, z);
    dummy.scale.setScalar(0.25 + rng() * 0.35);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    color.set(palette[i % palette.length] ?? 0xf4e27a);
    mesh.setColorAt(i, color);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

function createMotes(rng: () => number): { points: THREE.Points; speeds: number[] } {
  const count = 140;
  const positions = new Float32Array(count * 3);
  const speeds: number[] = [];
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (rng() - 0.5) * 6;
    positions[i * 3 + 1] = -0.2 + rng() * 0.9;
    positions[i * 3 + 2] = -0.6 - rng() * 6;
    speeds.push(0.04 + rng() * 0.16);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    map: softCircleTexture(),
    color: 0xf0d48a,
    size: 0.028,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
    opacity: 0.85,
  });
  return { points: new THREE.Points(geometry, material), speeds };
}
