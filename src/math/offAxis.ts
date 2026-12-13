import { Matrix4, PerspectiveCamera, WebGLCoordinateSystem } from "three";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ScreenSize {
  width: number;
  height: number;
}

export interface FrustumPlanes {
  left: number;
  right: number;
  top: number;
  bottom: number;
  near: number;
  far: number;
}

export interface OffAxisOptions {
  near?: number;
  far?: number;
  /** Scales lateral eye offset. 1 matches the physical window. */
  parallax?: number;
  minDistance?: number;
}

/**
 * Asymmetric frustum for a virtual window (Kooima / Johnny Chung Lee).
 *
 * The screen lies on z = 0, centered on the origin. +X is right, +Y is up,
 * and +Z points out of the screen toward the viewer. The eye is in front of
 * the glass (z > 0). The camera itself stays perpendicular to the glass;
 * head motion only shears the frustum so the screen corners stay glued to
 * the viewport corners.
 */
export function computeOffAxisFrustum(
  eye: Vec3,
  screen: ScreenSize,
  options: OffAxisOptions = {},
): FrustumPlanes {
  const near = options.near ?? 0.05;
  const far = options.far ?? 80;
  const parallax = options.parallax ?? 1;
  const minDistance = options.minDistance ?? 0.35;
  const ex = eye.x * parallax;
  const ey = eye.y * parallax;
  const ez = Math.max(eye.z, minDistance);
  const halfW = screen.width / 2;
  const halfH = screen.height / 2;
  return {
    left: (near * (-halfW - ex)) / ez,
    right: (near * (halfW - ex)) / ez,
    top: (near * (halfH - ey)) / ez,
    bottom: (near * (-halfH - ey)) / ez,
    near,
    far,
  };
}

const projection = new Matrix4();

export function applyOffAxisProjection(
  camera: PerspectiveCamera,
  eye: Vec3,
  screen: ScreenSize,
  options: OffAxisOptions = {},
): FrustumPlanes {
  const frustum = computeOffAxisFrustum(eye, screen, options);
  projection.makePerspective(
    frustum.left,
    frustum.right,
    frustum.top,
    frustum.bottom,
    frustum.near,
    frustum.far,
    WebGLCoordinateSystem,
    false,
  );
  camera.near = frustum.near;
  camera.far = frustum.far;
  camera.projectionMatrix.copy(projection);
  camera.projectionMatrixInverse.copy(projection).invert();
  return frustum;
}
