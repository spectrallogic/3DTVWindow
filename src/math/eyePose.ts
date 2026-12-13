export interface ImagePoint {
  x: number;
  y: number;
}

export interface EyeEstimateInput {
  leftIris: ImagePoint;
  rightIris: ImagePoint;
  imageWidth: number;
  imageHeight: number;
  horizontalFovDeg: number;
  /** Real inter-pupillary distance in meters. Adults average about 0.063. */
  ipdMeters: number;
}

export interface MetricEye {
  x: number;
  y: number;
  z: number;
}

export interface MountOffset {
  x: number;
  y: number;
  z: number;
}

/**
 * Metric eye position in the phone camera frame.
 *
 * X is the viewer's right, Y is up, Z is the distance from the camera to the
 * eyes. Image X grows to the right of the raw (unmirrored) front-camera frame,
 * which is the viewer's left, so lateral position is flipped. Depth comes from
 * the apparent iris separation and a known IPD.
 */
export function estimateEyesInCamera(input: EyeEstimateInput): MetricEye | null {
  const { leftIris, rightIris, imageWidth, imageHeight } = input;
  if (imageWidth < 2 || imageHeight < 2) return null;
  if (!isUnitInterval(leftIris) || !isUnitInterval(rightIris)) return null;

  const fov = (input.horizontalFovDeg * Math.PI) / 180;
  if (!(fov > 0.05 && fov < Math.PI - 0.05)) return null;
  const ipd = input.ipdMeters;
  if (!(ipd > 0.03 && ipd < 0.09)) return null;

  const tanHalf = Math.tan(fov / 2);
  const nx = rightIris.x - leftIris.x;
  const ny = (rightIris.y - leftIris.y) * (imageHeight / imageWidth);
  const separation = Math.hypot(nx, ny);
  if (separation < 0.0035 || separation > 0.5) return null;

  const z = ipd / (separation * 2 * tanHalf);
  if (z < 0.15 || z > 6) return null;

  const midX = (leftIris.x + rightIris.x) / 2;
  const midY = (leftIris.y + rightIris.y) / 2;
  const halfW = z * tanHalf;
  const vfov = 2 * Math.atan(tanHalf * (imageHeight / imageWidth));
  const halfH = z * Math.tan(vfov / 2);

  return {
    x: (0.5 - midX) * 2 * halfW,
    y: (0.5 - midY) * 2 * halfH,
    z,
  };
}

/** Move a camera-frame eye into TV-center coordinates. Offsets are meters. */
export function cameraEyeToTv(eye: MetricEye, mount: MountOffset): MetricEye {
  return {
    x: eye.x + mount.x,
    y: eye.y + mount.y,
    z: eye.z + mount.z,
  };
}

function isUnitInterval(point: ImagePoint): boolean {
  return (
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    point.x >= -0.05 &&
    point.x <= 1.05 &&
    point.y >= -0.05 &&
    point.y <= 1.05
  );
}
