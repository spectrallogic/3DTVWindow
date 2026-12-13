import type { MountPosition } from "../shared/types";

export interface ScreenMeters {
  width: number;
  height: number;
  diagonal: number;
}

export interface ScreenCentimeters {
  widthCm: number;
  heightCm: number;
  diagonalCm: number;
}

/** 16:9 physical size from a diagonal measured in inches. */
export function screenFromDiagonal(
  inches: number,
  aspect = 16 / 9,
): ScreenMeters & ScreenCentimeters {
  const diagonalCm = Math.max(1, inches) * 2.54;
  const heightCm = diagonalCm / Math.hypot(aspect, 1);
  const widthCm = heightCm * aspect;
  return {
    widthCm,
    heightCm,
    diagonalCm,
    width: widthCm / 100,
    height: heightCm / 100,
    diagonal: diagonalCm / 100,
  };
}

/**
 * Phone camera position relative to the TV center, in centimeters.
 * Bottom-center of an 85-inch 16:9 set sits about 55 cm below the middle.
 * The camera is treated as lying in the screen plane (z = 0).
 */
export function mountOffsetCm(
  mount: MountPosition,
  heightCm: number,
  extraYcm = 0,
  bezelCm = 2,
): { x: number; y: number; z: number } {
  const sign = mount === "bottom-center" ? -1 : 1;
  return {
    x: 0,
    y: sign * (heightCm / 2 + bezelCm) + extraYcm,
    z: 0,
  };
}
