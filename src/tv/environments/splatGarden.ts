import { SplatFileType, SplatMesh, SparkRenderer } from "@sparkjsdev/spark";
import * as THREE from "three";
import type { Environment } from "./types";

const quat = new THREE.Quaternion();
const center = new THREE.Vector3();
const scales = new THREE.Vector3();
const color = new THREE.Color();

export interface SplatEnvironment extends Environment {
  loadBytes(bytes: Uint8Array, name: string): Promise<void>;
  loadUrl(url: string, name: string): Promise<void>;
  showDemo(): Promise<void>;
  rotateUpright(): void;
  label: string;
}

export async function createSplatGarden(renderer: THREE.WebGLRenderer): Promise<SplatEnvironment> {
  const group = new THREE.Group();
  group.name = "splat-garden";
  const spark = new SparkRenderer({ renderer });
  group.add(spark);

  const content = new THREE.Group();
  group.add(content);

  const hemi = new THREE.HemisphereLight(0x9bb7ff, 0x1c2438, 0.35);
  group.add(hemi);
  group.add(createTwilightSky());

  let userMesh: SplatMesh | null = null;
  let demo: THREE.Group | null = null;
  let uprightTurns = 0;
  let label = "Twilight lantern garden";

  const env: SplatEnvironment = {
    group,
    label,
    async showDemo() {
      clearUser();
      if (!demo) {
        demo = await buildDemo();
        content.add(demo);
      }
      demo.visible = true;
      label = "Twilight lantern garden";
      env.label = label;
    },
    async loadBytes(bytes, name) {
      await mountMesh(
        new SplatMesh({
          fileBytes: bytes,
          fileName: name,
          fileType: fileTypeFromName(name),
        }),
        name,
      );
    },
    async loadUrl(url, name) {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Could not load ${name}`);
      const bytes = new Uint8Array(await response.arrayBuffer());
      await env.loadBytes(bytes, name);
    },
    rotateUpright() {
      uprightTurns = (uprightTurns + 1) % 4;
      if (userMesh) applyUpright(userMesh, uprightTurns);
    },
    update(time) {
      const t = time / 1000;
      demo?.children.forEach((child, index) => {
        if (child.userData.bob) {
          const base = child.userData.baseY as number;
          child.position.y = base + Math.sin(t * 1.3 + index) * 0.035;
        }
      });
    },
    dispose() {
      userMesh?.dispose();
      spark.dispose();
      group.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const material = mesh.material;
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else if (material && "dispose" in material) material.dispose();
      });
    },
  };

  await env.showDemo();
  return env;

  function clearUser(): void {
    if (!userMesh) return;
    content.remove(userMesh);
    userMesh.dispose();
    userMesh = null;
  }

  async function mountMesh(mesh: SplatMesh, name: string): Promise<void> {
    if (demo) demo.visible = false;
    clearUser();
    uprightTurns = 2;
    content.add(mesh);
    await mesh.initialized;
    applyUpright(mesh, uprightTurns);
    fitToWindow(mesh);
    userMesh = mesh;
    label = name;
    env.label = label;
  }
}

async function buildDemo(): Promise<THREE.Group> {
  const group = new THREE.Group();
  const garden = new SplatMesh({
    maxSplats: 4000,
    constructSplats(packed) {
      scatterGround(packed);
      scatterPath(packed);
      scatterHedge(packed, -1.5);
      scatterHedge(packed, 1.5);
      scatterBush(packed, -1.15, -1.3);
      scatterBush(packed, 1.15, -1.35);
      scatterBush(packed, -0.95, -3.1);
      scatterBush(packed, 0.95, -3.2);
      scatterPost(packed, -0.72, -1.15);
      scatterPost(packed, 0.72, -1.15);
      scatterPost(packed, -0.62, -2.7);
      scatterPost(packed, 0.62, -2.7);
    },
  });
  await garden.initialized;
  group.add(garden);

  const lanternSpots = [
    [-0.72, -1.15],
    [0.72, -1.15],
    [-0.62, -2.7],
    [0.62, -2.7],
  ];
  for (const [x, z] of lanternSpots) {
    const lantern = new SplatMesh({
      maxSplats: 80,
      constructSplats(packed) {
        scatterLantern(packed);
      },
    });
    await lantern.initialized;
    lantern.position.set(x ?? 0, -0.02, z ?? -2);
    lantern.userData.bob = true;
    lantern.userData.baseY = lantern.position.y;
    group.add(lantern);
  }

  const fireflies = new SplatMesh({
    maxSplats: 16,
    constructSplats(packed) {
      for (let i = 0; i < 16; i += 1) {
        packed.pushSplat(center.set(0, 0, -2), scales.set(0.018, 0.018, 0.018), quat.identity(), 0.9, color.set("#ffe7a8"));
      }
    },
    onFrame({ mesh, time }) {
      const t = time / 1000;
      const packed = mesh.packedSplats;
      if (!packed) return;
      for (let i = 0; i < 16; i += 1) {
        const a = (i / 16) * Math.PI * 2;
        center.set(
          Math.sin(a * 1.4 + t * 0.35) * (0.7 + (i % 3) * 0.25),
          -0.05 + Math.sin(t * 0.9 + a) * 0.28,
          -1.2 - (i % 5) * 0.42,
        );
        const glow = 0.55 + 0.4 * (0.5 + 0.5 * Math.sin(t * 4 + a));
        packed.setSplat(i, center, scales.set(0.02, 0.02, 0.02), quat.identity(), glow, color.set("#fff1c2"));
      }
      packed.needsUpdate = true;
    },
  });
  await fireflies.initialized;
  group.add(fireflies);
  return group;
}

function scatterGround(packed: { pushSplat: SplatMesh["pushSplat"] }): void {
  for (let x = -8; x <= 8; x += 1) {
    for (let z = 2; z <= 22; z += 1) {
      const px = x * 0.22 + Math.sin(z * 0.7) * 0.03;
      const pz = -0.55 - z * 0.2;
      const py = -0.58 + Math.sin(x * 0.6 + z) * 0.02;
      const moss = (x + z) % 4 === 0;
      color.set(moss ? "#7ea85a" : "#1d4a34");
      const s = 0.11 + ((x * 3 + z) % 5) * 0.012;
      packed.pushSplat(center.set(px, py, pz), scales.set(s, 0.045, s), quat.identity(), 0.92, color);
    }
  }
}

function scatterPath(packed: { pushSplat: SplatMesh["pushSplat"] }): void {
  for (let i = 0; i < 28; i += 1) {
    const z = -0.7 - i * 0.16;
    for (const side of [-0.12, 0.12]) {
      color.set(i % 2 === 0 ? "#b7a18a" : "#8c7864");
      packed.pushSplat(
        center.set(side + Math.sin(i) * 0.02, -0.55, z),
        scales.set(0.09, 0.03, 0.07),
        quat.identity(),
        0.95,
        color,
      );
    }
  }
}

function scatterHedge(packed: { pushSplat: SplatMesh["pushSplat"] }, x: number): void {
  for (let i = 0; i < 18; i += 1) {
    const z = -0.8 - i * 0.22;
    for (let k = 0; k < 3; k += 1) {
      color.set(k === 2 ? "#3e8f55" : "#143c2b");
      packed.pushSplat(
        center.set(x + Math.sin(i + k) * 0.05, -0.35 + k * 0.16, z),
        scales.set(0.16, 0.14, 0.16),
        quat.identity(),
        0.9,
        color,
      );
    }
  }
}

function scatterBush(packed: { pushSplat: SplatMesh["pushSplat"] }, x: number, z: number): void {
  for (let i = 0; i < 10; i += 1) {
    const a = i * 0.9;
    color.set(i % 2 ? "#2f7a45" : "#163828");
    packed.pushSplat(
      center.set(x + Math.cos(a) * 0.18, -0.38 + (i % 3) * 0.1, z + Math.sin(a) * 0.16),
      scales.set(0.14, 0.12, 0.14),
      quat.identity(),
      0.88,
      color,
    );
  }
}

function scatterPost(packed: { pushSplat: SplatMesh["pushSplat"] }, x: number, z: number): void {
  for (let i = 0; i < 6; i += 1) {
    color.set("#3a2a22");
    packed.pushSplat(
      center.set(x, -0.5 + i * 0.08, z),
      scales.set(0.035, 0.05, 0.035),
      quat.identity(),
      0.95,
      color,
    );
  }
}

function scatterLantern(packed: { pushSplat: SplatMesh["pushSplat"] }): void {
  color.set("#ffb15e");
  packed.pushSplat(center.set(0, 0, 0), scales.set(0.055, 0.07, 0.055), quat.identity(), 1, color);
  color.set("#fff1c9");
  packed.pushSplat(center.set(0, 0.01, 0), scales.set(0.03, 0.04, 0.03), quat.identity(), 1, color);
  color.set("#ff7a2a");
  packed.pushSplat(center.set(0, 0, 0), scales.set(0.16, 0.16, 0.16), quat.identity(), 0.28, color);
  color.set("#2a211c");
  packed.pushSplat(center.set(0, 0.08, 0), scales.set(0.05, 0.02, 0.05), quat.identity(), 0.9, color);
}

function createTwilightSky(): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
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
      void main() {
        vec3 dir = normalize(vWorld - cameraPosition);
        float h = clamp(dir.y, -0.2, 1.0);
        vec3 horizon = vec3(0.45, 0.28, 0.48);
        vec3 zenith = vec3(0.08, 0.1, 0.22);
        vec3 col = mix(horizon, zenith, smoothstep(0.0, 0.7, h));
        float moon = pow(max(dot(dir, normalize(vec3(-0.4, 0.55, -0.6))), 0.0), 800.0);
        col += vec3(0.85, 0.9, 1.0) * moon * 2.0;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 20), material);
  sky.frustumCulled = false;
  return sky;
}

function fileTypeFromName(name: string): SplatFileType {
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "spz") return SplatFileType.SPZ;
  if (ext === "splat") return SplatFileType.SPLAT;
  if (ext === "ksplat") return SplatFileType.KSPLAT;
  if (ext === "rad") return SplatFileType.RAD;
  return SplatFileType.PLY;
}

function applyUpright(mesh: SplatMesh, turns: number): void {
  mesh.quaternion.identity();
  mesh.rotateX((turns * Math.PI) / 2);
}

function fitToWindow(mesh: SplatMesh): void {
  const box = mesh.getBoundingBox(true);
  const size = box.getSize(new THREE.Vector3());
  const mid = box.getCenter(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
  const scale = 2.2 / maxDim;
  mesh.scale.setScalar(scale);
  const scaled = mid.multiplyScalar(scale).applyQuaternion(mesh.quaternion);
  mesh.position.set(-scaled.x, -scaled.y - 0.1, -scaled.z - 2.1);
}
