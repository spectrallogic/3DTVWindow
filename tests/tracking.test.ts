import { describe, expect, it } from "vitest";
import {
  damp,
  dampEye,
  filterParamsFromSmoothness,
  fovForRotatedFrame,
  mapRoiPointToFrame,
  nextAutoZoom,
  roiFromZoom,
  rotateNormalizedPoint,
  rotatedImageSize,
  zoomedHorizontalFov,
} from "../src/math/tracking";

describe("camera rotation mapping", () => {
  it("turns a portrait point into landscape screen space", () => {
    expect(rotateNormalizedPoint({ x: 0, y: 0 }, 90)).toEqual({ x: 1, y: 0 });
    expect(rotateNormalizedPoint({ x: 1, y: 0 }, 90)).toEqual({ x: 1, y: 1 });
    expect(rotateNormalizedPoint({ x: 0.25, y: 0.5 }, 180)).toEqual({ x: 0.75, y: 0.5 });
    expect(rotateNormalizedPoint({ x: 0.2, y: 0.8 }, 0)).toEqual({ x: 0.2, y: 0.8 });
  });

  it("swaps the frame size and the horizontal field of view at 90 degrees", () => {
    expect(rotatedImageSize(1920, 1080, 90)).toEqual({ width: 1080, height: 1920 });
    expect(rotatedImageSize(1920, 1080, 180)).toEqual({ width: 1920, height: 1080 });
    const turned = fovForRotatedFrame(70, 1920, 1080, 90);
    expect(turned).toBeLessThan(70);
    expect(turned).toBeGreaterThan(30);
    expect(fovForRotatedFrame(70, 1920, 1080, 0)).toBe(70);
  });

  it("narrows field of view when the lens zooms", () => {
    expect(zoomedHorizontalFov(70, 2)).toBeLessThan(40);
    expect(zoomedHorizontalFov(70, 1)).toBeCloseTo(70, 5);
  });
});

describe("far-distance ROI mapping", () => {
  it("maps a cropped landmark back to the full frame", () => {
    const roi = roiFromZoom(2, 0.5, 0.5);
    expect(roi.width).toBeCloseTo(0.5, 5);
    expect(roi.x).toBeCloseTo(0.25, 5);
    const full = mapRoiPointToFrame({ x: 0.5, y: 0.5 }, roi);
    expect(full.x).toBeCloseTo(0.5, 5);
    expect(full.y).toBeCloseTo(0.5, 5);
    const corner = mapRoiPointToFrame({ x: 0, y: 1 }, roi);
    expect(corner.x).toBeCloseTo(roi.x, 5);
    expect(corner.y).toBeCloseTo(roi.y + roi.height, 5);
  });

  it("keeps a face-centered crop inside the frame", () => {
    const roi = roiFromZoom(3, 0.05, 0.95);
    expect(roi.x).toBeGreaterThanOrEqual(0);
    expect(roi.y).toBeGreaterThanOrEqual(0);
    expect(roi.x + roi.width).toBeLessThanOrEqual(1);
    expect(roi.y + roi.height).toBeLessThanOrEqual(1);
  });

  it("zooms in when the eyes are small and back out when they fill the crop", () => {
    expect(nextAutoZoom(1, 40)).toBe(1.5);
    expect(nextAutoZoom(1.5, 30)).toBe(2);
    expect(nextAutoZoom(3, 180)).toBe(2);
    expect(nextAutoZoom(2, 90)).toBe(2);
  });
});

describe("render-loop glide", () => {
  it("moves toward the target without arriving in one frame", () => {
    const next = damp(0, 1, 1 / 60, 4);
    expect(next).toBeGreaterThan(0);
    expect(next).toBeLessThan(0.2);
  });

  it("reaches the target after a series of display frames", () => {
    let value = 0;
    for (let i = 0; i < 90; i += 1) value = damp(value, 1, 1 / 60, 6);
    expect(value).toBeGreaterThan(0.99);
  });

  it("glides depth more slowly than lateral motion", () => {
    const next = dampEye({ x: 0, y: 0, z: 1 }, { x: 1, y: 0, z: 2 }, 1 / 60, 8, 2);
    expect(next.x).toBeGreaterThan(next.z - 1);
  });

  it("uses a silkier filter at the default smoothness", () => {
    const silky = filterParamsFromSmoothness(0.9);
    const quick = filterParamsFromSmoothness(0);
    expect(silky.minCutoff).toBeGreaterThan(0.4);
    expect(silky.minCutoff).toBeLessThan(0.6);
    expect(silky.beta).toBeGreaterThan(0.015);
    expect(silky.beta).toBeLessThan(0.04);
    expect(silky.depthMinCutoff).toBeLessThan(silky.minCutoff);
    expect(silky.beta).toBeLessThan(quick.beta);
  });
});
