import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { applyOffAxisProjection, computeOffAxisFrustum } from "../src/math/offAxis";

const TV85 = { width: 1.8816, height: 1.0584 };

describe("off-axis frustum", () => {
  it("is symmetric when the eye is centered", () => {
    const frustum = computeOffAxisFrustum({ x: 0, y: 0, z: 1.5 }, TV85, { near: 0.1 });
    expect(frustum.left).toBeCloseTo(-frustum.right, 8);
    expect(frustum.bottom).toBeCloseTo(-frustum.top, 8);
    expect(frustum.right).toBeGreaterThan(0);
    expect(frustum.top).toBeGreaterThan(0);
  });

  it("opens the left plane when the viewer steps right", () => {
    const centered = computeOffAxisFrustum({ x: 0, y: 0, z: 1.2 }, TV85);
    const right = computeOffAxisFrustum({ x: 0.3, y: 0, z: 1.2 }, TV85);
    expect(right.left).toBeLessThan(centered.left);
    expect(right.right).toBeLessThan(centered.right);
  });

  it("scales only the lateral offset with parallax strength", () => {
    const full = computeOffAxisFrustum({ x: 0.4, y: -0.2, z: 1.4 }, TV85, { parallax: 1 });
    const half = computeOffAxisFrustum({ x: 0.4, y: -0.2, z: 1.4 }, TV85, { parallax: 0.5 });
    const off = computeOffAxisFrustum({ x: 0.4, y: -0.2, z: 1.4 }, TV85, { parallax: 0 });
    const centered = computeOffAxisFrustum({ x: 0, y: 0, z: 1.4 }, TV85);
    expect(half.left).toBeGreaterThan(full.left);
    expect(half.left).toBeLessThan(centered.left);
    expect(off.left).toBeCloseTo(centered.left, 6);
    expect(off.top).toBeCloseTo(centered.top, 6);
  });

  it("keeps a usable frustum when the eye is against the glass", () => {
    const frustum = computeOffAxisFrustum({ x: 0, y: 0, z: 0.01 }, TV85, { minDistance: 0.35 });
    expect(frustum.right).toBeLessThan(2);
    expect(Number.isFinite(frustum.left)).toBe(true);
  });

  it("maps the physical window corners to NDC corners for an off-center eye", () => {
    const camera = new PerspectiveCamera();
    const eye = { x: 0.28, y: -0.12, z: 1.35 };
    applyOffAxisProjection(camera, eye, TV85);
    camera.position.set(eye.x, eye.y, eye.z);
    camera.rotation.set(0, 0, 0);
    camera.updateMatrixWorld(true);

    const halfW = TV85.width / 2;
    const halfH = TV85.height / 2;
    const corners = [
      [-halfW, -halfH, 0, -1, -1],
      [halfW, -halfH, 0, 1, -1],
      [halfW, halfH, 0, 1, 1],
      [-halfW, halfH, 0, -1, 1],
    ];
    for (const [x, y, z, ndcX, ndcY] of corners) {
      const projected = new Vector3(x, y, z).project(camera);
      expect(projected.x).toBeCloseTo(ndcX, 3);
      expect(projected.y).toBeCloseTo(ndcY, 3);
    }
  });

  it("slides the world with the head and the near sill against it", () => {
    const project = (eyeX: number, point: [number, number, number]) => {
      const camera = new PerspectiveCamera();
      const eye = { x: eyeX, y: 0, z: 1.4 };
      applyOffAxisProjection(camera, eye, TV85);
      camera.position.set(eye.x, eye.y, eye.z);
      camera.updateMatrixWorld(true);
      return new Vector3(...point).project(camera).x;
    };
    // A point beyond the glass moves with the viewer, which reveals the far side.
    expect(project(0.35, [0.2, 0, -2])).toBeGreaterThan(project(0, [0.2, 0, -2]));
    expect(project(-0.35, [0.2, 0, -2])).toBeLessThan(project(0, [0.2, 0, -2]));
    // A sill proud of the glass moves the other way, so the frame pops immediately.
    expect(project(0.35, [0, 0, 0.12])).toBeLessThan(project(0, [0, 0, 0.12]));
    expect(project(-0.35, [0, 0, 0.12])).toBeGreaterThan(project(0, [0, 0, 0.12]));
  });
});
