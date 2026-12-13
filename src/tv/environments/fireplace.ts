import * as THREE from "three";
import { barkTexture, brickTexture, pictureTexture, plasterTexture, rugTexture, standardMaterial, woodTexture } from "../textures";
import type { Environment } from "./types";

const FRAG_TAIL = `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;

export function createFireplace(): Environment {
  const group = new THREE.Group();
  group.name = "fireplace";

  const ambient = new THREE.AmbientLight(0xffe2c4, 0.18);
  const hemi = new THREE.HemisphereLight(0xffd7b0, 0x2a1a14, 0.28);
  const fireLight = new THREE.PointLight(0xff7324, 46, 7.5, 2);
  fireLight.position.set(0, -0.02, -1.55);
  const fill = new THREE.PointLight(0xffc89a, 6, 6, 2);
  fill.position.set(0.2, 0.4, -0.7);
  group.add(ambient, hemi, fireLight, fill);

  const plaster = standardMaterial(plasterTexture(), { roughness: 0.94, repeat: [2, 2] });
  const floorWood = standardMaterial(woodTexture(0x5c3a22), { roughness: 0.62, repeat: [3, 2] });
  const brick = standardMaterial(brickTexture(0x7c4030), { roughness: 0.88, repeat: [1.4, 1.6] });
  const soot = standardMaterial(brickTexture(0x4a3028), { color: 0x6a5148, roughness: 0.95, repeat: [1, 1] });
  const mantelWood = standardMaterial(woodTexture(0x6a4226), { roughness: 0.58 });
  const bark = standardMaterial(barkTexture(), { roughness: 0.9 });
  const rug = standardMaterial(rugTexture(), { roughness: 0.95 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x2c2c30, metalness: 0.82, roughness: 0.38 });
  const coal = new THREE.MeshStandardMaterial({ color: 0x1a120e, roughness: 0.7, emissive: 0x6a2208, emissiveIntensity: 0.35 });

  const floor = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.08, 3.4), floorWood);
  floor.position.set(0, -0.6, -1.55);
  group.add(floor);

  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.08, 3.4), plaster);
  ceiling.position.set(0, 1.22, -1.55);
  group.add(ceiling);

  const back = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.9, 0.08), plaster);
  back.position.set(0, 0.28, -2.72);
  group.add(back);

  const left = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.9, 3.2), plaster);
  left.position.set(-2.05, 0.28, -1.4);
  group.add(left);
  const right = left.clone();
  right.position.x = 2.05;
  group.add(right);

  const surround = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.22, 0.42), brick);
  surround.position.set(0, -0.02, -2.28);
  group.add(surround);

  const opening = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.62, 0.28), soot);
  opening.position.set(0, -0.02, -2.18);
  group.add(opening);

  const innerBack = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.54, 0.04), soot);
  innerBack.position.set(0, 0.0, -2.32);
  group.add(innerBack);

  const hearth = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.1, 0.95), brick);
  hearth.position.set(0, -0.5, -1.72);
  group.add(hearth);

  const mantel = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.08, 0.48), mantelWood);
  mantel.position.set(0, 0.62, -2.12);
  group.add(mantel);

  const breast = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.5, 0.36), brick);
  breast.position.set(0, 0.92, -2.3);
  group.add(breast);

  const rugMesh = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.015, 1.05), rug);
  rugMesh.position.set(0, -0.54, -1.05);
  group.add(rugMesh);

  const logs = createLogs(bark, coal);
  logs.position.set(0, -0.22, -2.12);
  group.add(logs);

  addAndiron(group, metal, -0.28);
  addAndiron(group, metal, 0.28);

  const flames = createFlames();
  flames.group.position.set(0, 0.02, -2.05);
  group.add(flames.group);

  const embers = createEmbers();
  embers.points.position.set(0, -0.05, -2.05);
  group.add(embers.points);

  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.46, 0.04), mantelWood);
  frame.position.set(0, 0.86, -2.64);
  group.add(frame);
  const painting = new THREE.Mesh(
    new THREE.PlaneGeometry(0.5, 0.34),
    new THREE.MeshBasicMaterial({ map: pictureTexture() }),
  );
  painting.position.set(0, 0.86, -2.61);
  group.add(painting);

  addShelf(group, mantelWood, -1.55);
  addShelf(group, mantelWood, 1.55);

  return {
    group,
    update(time) {
      const t = time / 1000;
      const flicker =
        0.84 +
        Math.sin(t * 11.0) * 0.08 +
        Math.sin(t * 23.0) * 0.05 +
        Math.sin(t * 37.0) * 0.04;
      fireLight.intensity = 52 * flicker;
      fill.intensity = 5.5 * (0.9 + Math.sin(t * 7.0) * 0.08);
      for (const flame of flames.materials) flame.uniforms.uTime.value = t;
      const positions = embers.points.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < positions.count; i += 1) {
        let y = positions.getY(i) + (embers.speeds[i] ?? 0.2) * 0.016;
        let x = positions.getX(i) + Math.sin(t * 2 + i) * 0.0015;
        if (y > 0.85) {
          y = 0;
          x = (Math.sin(i * 3.1 + t) * 0.5) * 0.28;
        }
        positions.setXYZ(i, x, y, positions.getZ(i));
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

function createLogs(bark: THREE.Material, coal: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  const geo = new THREE.CylinderGeometry(0.075, 0.085, 0.62, 10);
  const specs = [
    { x: 0, y: 0.02, z: 0.02, rot: 0.15 },
    { x: 0.02, y: 0.12, z: -0.02, rot: -0.4 },
    { x: -0.01, y: 0.08, z: 0.05, rot: 0.7 },
  ];
  for (const spec of specs) {
    const log = new THREE.Mesh(geo, bark);
    log.rotation.z = Math.PI / 2 + spec.rot;
    log.position.set(spec.x, spec.y, spec.z);
    group.add(log);
  }
  const bed = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.22), coal);
  bed.position.set(0, -0.04, 0.02);
  group.add(bed);
  return group;
}

function addAndiron(group: THREE.Group, metal: THREE.Material, x: number): void {
  const stand = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.28), metal);
  stand.position.set(x, -0.32, -2.05);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), metal);
  knob.position.set(x, -0.22, -1.9);
  group.add(stand, knob);
}

function createFlames(): { group: THREE.Group; materials: THREE.ShaderMaterial[] } {
  const group = new THREE.Group();
  const materials: THREE.ShaderMaterial[] = [];
  const layers = [
    { w: 0.42, h: 0.62, z: 0.08, speed: 1.0 },
    { w: 0.3, h: 0.7, z: 0.02, speed: 1.35 },
    { w: 0.22, h: 0.78, z: -0.02, speed: 1.7 },
    { w: 0.16, h: 0.55, z: 0.12, speed: 0.8 },
    { w: 0.36, h: 0.48, z: -0.06, speed: 1.15 },
  ];
  for (const layer of layers) {
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uSpeed: { value: layer.speed } },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uTime;
        uniform float uSpeed;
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
        void main() {
          float y = vUv.y;
          float wobble = sin(uTime * 6.0 * uSpeed + y * 14.0) * 0.08 * y;
          wobble += (noise(vec2(vUv.x * 4.0, y * 6.0 - uTime * 1.8 * uSpeed)) - 0.5) * 0.18 * y;
          float x = vUv.x - 0.5 - wobble;
          float width = mix(0.28, 0.02, pow(y, 0.85));
          float body = smoothstep(width, width * 0.15, abs(x));
          float tip = smoothstep(1.0, 0.45, y);
          float base = smoothstep(0.0, 0.08, y);
          float flame = body * tip * base;
          flame *= 0.82 + 0.18 * sin(uTime * 18.0 * uSpeed + y * 10.0);
          vec3 col = mix(vec3(0.85, 0.12, 0.02), vec3(1.0, 0.48, 0.05), smoothstep(0.0, 0.55, y));
          col = mix(col, vec3(1.0, 0.92, 0.62), smoothstep(0.35, 0.95, flame) * smoothstep(0.2, 0.7, y));
          gl_FragColor = vec4(col, flame);
          ${FRAG_TAIL}
        }
      `,
    });
    materials.push(material);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(layer.w, layer.h), material);
    mesh.position.set((layer.z - 0.04) * 0.4, layer.h / 2 - 0.18, layer.z);
    group.add(mesh);
  }
  return { group, materials };
}

function createEmbers(): { points: THREE.Points; speeds: number[] } {
  const count = 160;
  const positions = new Float32Array(count * 3);
  const speeds: number[] = [];
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.sin(i * 2.3) * 0.5) * 0.32;
    positions[i * 3 + 1] = (i % 40) / 40;
    positions[i * 3 + 2] = (Math.cos(i * 1.7) * 0.5) * 0.12;
    speeds.push(0.18 + (i % 7) * 0.05);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xffb15a,
    size: 0.018,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.9,
    sizeAttenuation: true,
  });
  return { points: new THREE.Points(geometry, material), speeds };
}

function addShelf(group: THREE.Group, wood: THREE.Material, x: number): void {
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.22), wood);
  shelf.position.set(x, 0.15, -2.55);
  group.add(shelf);
  const colors = [0x8d3a32, 0x2f4a62, 0xc2a15a, 0x314233];
  for (let i = 0; i < 4; i += 1) {
    const book = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.22, 0.16),
      new THREE.MeshStandardMaterial({ color: colors[i], roughness: 0.7 }),
    );
    book.position.set(x - 0.14 + i * 0.09, 0.28, -2.55);
    group.add(book);
  }
}
