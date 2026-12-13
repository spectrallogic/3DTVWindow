import * as THREE from "three";
import { standardMaterial, woodTexture } from "./textures";

export function createWindowFrame(width: number, height: number): THREE.Group {
  const group = new THREE.Group();
  group.name = "window-frame";
  const bar = 0.075;
  const depth = 0.18;
  const wood = standardMaterial(woodTexture(0x5a341c), { roughness: 0.72 });
  const sillMat = standardMaterial(woodTexture(0x6d4324), { roughness: 0.64 });

  const add = (w: number, h: number, d: number, x: number, y: number, z: number, material = wood) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    group.add(mesh);
  };

  const halfW = width / 2;
  const halfH = height / 2;
  const z = 0.015;

  add(width + bar, bar, depth, 0, halfH - bar / 2, z);
  add(width + bar, bar, depth, 0, -halfH + bar / 2, z);
  add(bar, height - bar, depth, -halfW + bar / 2, 0, z);
  add(bar, height - bar, depth, halfW - bar / 2, 0, z);

  const sillDepth = 0.34;
  const sill = new THREE.Mesh(new THREE.BoxGeometry(width + bar * 1.4, 0.045, sillDepth), sillMat);
  sill.position.set(0, -halfH + 0.01, 0.06);
  group.add(sill);

  const apron = new THREE.Mesh(new THREE.BoxGeometry(width * 0.72, 0.025, 0.08), sillMat);
  apron.position.set(0, -halfH - 0.02, 0.16);
  group.add(apron);

  return group;
}

export function disposeObject(object: THREE.Object3D): void {
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach(disposeMaterial);
    else if (material) disposeMaterial(material);
  });
}

function disposeMaterial(material: THREE.Material): void {
  const textured = material as THREE.MeshStandardMaterial;
  textured.map?.dispose();
  textured.normalMap?.dispose();
  textured.alphaMap?.dispose();
  material.dispose();
}
