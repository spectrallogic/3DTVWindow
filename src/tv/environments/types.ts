import type * as THREE from "three";

export interface Environment {
  group: THREE.Group;
  update(time: number): void;
  dispose(): void;
}
