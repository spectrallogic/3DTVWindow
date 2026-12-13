import type { ImagePoint } from "./eyePose";

export type QuarterTurn = 0 | 90 | 180 | 270;
export type ZoomSetting = "auto" | 1 | 1.5 | 2 | 3;

export interface NormRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GlideResponse {
  lateral: number;
  depth: number;
}

const AUTO_ZOOMS = [1, 1.5, 2, 3] as const;

/** Clockwise quarter-turn of a normalized image point (origin top-left, y down). */
export function rotateNormalizedPoint(point: ImagePoint, degrees: QuarterTurn): ImagePoint {
  const { x, y } = point;
  switch (degrees) {
    case 90:
      return { x: 1 - y, y: x };
    case 180:
      return { x: 1 - x, y: 1 - y };
    case 270:
      return { x: y, y: 1 - x };
    default:
      return { x, y };
  }
}

export function rotatedImageSize(
  width: number,
  height: number,
  degrees: QuarterTurn,
): { width: number; height: number } {
  if (degrees === 90 || degrees === 270) return { width: height, height: width };
  return { width, height };
}

/** Horizontal field of view of the frame after it has been rotated for the screen. */
export function fovForRotatedFrame(
  horizontalFovDeg: number,
  sensorWidth: number,
  sensorHeight: number,
  degrees: QuarterTurn,
): number {
  if (degrees !== 90 && degrees !== 270) return horizontalFovDeg;
  if (sensorWidth < 2 || sensorHeight < 2) return horizontalFovDeg;
  const half = (horizontalFovDeg * Math.PI) / 180 / 2;
  const vertical = 2 * Math.atan(Math.tan(half) * (sensorHeight / sensorWidth));
  return (vertical * 180) / Math.PI;
}

/** Narrow the field of view when the camera hardware zooms in. */
export function zoomedHorizontalFov(horizontalFovDeg: number, zoom: number): number {
  const safe = Math.max(1, zoom);
  const half = Math.atan(Math.tan((horizontalFovDeg * Math.PI) / 180 / 2) / safe);
  return (half * 2 * 180) / Math.PI;
}

export function snapQuarterTurn(angle: number): QuarterTurn {
  const quarter = ((Math.round(angle / 90) * 90) % 360 + 360) % 360;
  if (quarter === 90 || quarter === 180 || quarter === 270) return quarter;
  return 0;
}

/** Crop rectangle, in full-frame normalized coordinates, for a digital zoom. */
export function roiFromZoom(zoom: number, centerX = 0.5, centerY = 0.5): NormRect {
  const safe = Math.max(1, zoom);
  const width = 1 / safe;
  const height = 1 / safe;
  return {
    x: clamp(centerX - width / 2, 0, 1 - width),
    y: clamp(centerY - height / 2, 0, 1 - height),
    width,
    height,
  };
}

/** Map a landmark from the cropped detection image back into the full frame. */
export function mapRoiPointToFrame(point: ImagePoint, roi: NormRect): ImagePoint {
  return {
    x: roi.x + point.x * roi.width,
    y: roi.y + point.y * roi.height,
  };
}

export function nextAutoZoom(current: number, interEyePixels: number): number {
  const index = nearestZoomIndex(current);
  if (interEyePixels < 60 && index < AUTO_ZOOMS.length - 1) return AUTO_ZOOMS[index + 1] ?? 3;
  if (interEyePixels > 140 && index > 0) return AUTO_ZOOMS[index - 1] ?? 1;
  return AUTO_ZOOMS[index] ?? 1;
}

/** Exponential glide used by the display loop between tracker updates. */
export function damp(current: number, target: number, dt: number, response: number): number {
  if (!Number.isFinite(target)) return current;
  const alpha = 1 - Math.exp(-Math.max(0, response) * Math.max(0, dt));
  return current + (target - current) * alpha;
}

export function dampEye(
  current: { x: number; y: number; z: number },
  target: { x: number; y: number; z: number },
  dt: number,
  lateralResponse: number,
  depthResponse: number,
): { x: number; y: number; z: number } {
  return {
    x: damp(current.x, target.x, dt, lateralResponse),
    y: damp(current.y, target.y, dt, lateralResponse),
    z: damp(current.z, target.z, dt, depthResponse),
  };
}

/** Silky at 1, quick at 0. Depth is always smoother than lateral motion. */
export function filterParamsFromSmoothness(smoothness: number): {
  minCutoff: number;
  beta: number;
  depthMinCutoff: number;
  depthBeta: number;
} {
  const t = clamp(smoothness, 0, 1);
  return {
    minCutoff: lerp(1.15, 0.45, t),
    beta: lerp(0.12, 0.02, t),
    depthMinCutoff: lerp(0.55, 0.2, t),
    depthBeta: lerp(0.04, 0.008, t),
  };
}

export function glideResponse(smoothness: number): GlideResponse {
  const t = clamp(smoothness, 0, 1);
  return {
    lateral: lerp(16, 3.5, t),
    depth: lerp(9, 1.8, t),
  };
}

function nearestZoomIndex(zoom: number): number {
  let best = 0;
  let bestDistance = Infinity;
  AUTO_ZOOMS.forEach((value, index) => {
    const distance = Math.abs(value - zoom);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
