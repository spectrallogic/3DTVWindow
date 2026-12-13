import { describe, expect, it } from "vitest";
import { cameraEyeToTv, estimateEyesInCamera } from "../src/math/eyePose";
import { mountOffsetCm, screenFromDiagonal } from "../src/math/tvGeometry";

describe("eye position from iris separation", () => {
  const base = {
    imageWidth: 1280,
    imageHeight: 720,
    horizontalFovDeg: 60,
    ipdMeters: 0.063,
  };

  it("places a centered face on the camera axis at the IPD depth", () => {
    const eye = estimateEyesInCamera({
      ...base,
      leftIris: { x: 0.48, y: 0.5 },
      rightIris: { x: 0.52, y: 0.5 },
    });
    const tanHalf = Math.tan((60 * Math.PI) / 180 / 2);
    const expectedZ = 0.063 / (0.04 * 2 * tanHalf);
    expect(eye).not.toBeNull();
    expect(eye!.z).toBeCloseTo(expectedZ, 5);
    expect(eye!.x).toBeCloseTo(0, 5);
    expect(eye!.y).toBeCloseTo(0, 5);
  });

  it("maps a shift toward image-right to the viewer's left", () => {
    const eye = estimateEyesInCamera({
      ...base,
      leftIris: { x: 0.53, y: 0.5 },
      rightIris: { x: 0.57, y: 0.5 },
    });
    expect(eye!.x).toBeLessThan(0);
    expect(eye!.z).toBeCloseTo(
      estimateEyesInCamera({
        ...base,
        leftIris: { x: 0.48, y: 0.5 },
        rightIris: { x: 0.52, y: 0.5 },
      })!.z,
      5,
    );
  });

  it("maps a face above the image center to a positive Y", () => {
    const eye = estimateEyesInCamera({
      ...base,
      leftIris: { x: 0.48, y: 0.42 },
      rightIris: { x: 0.52, y: 0.42 },
    });
    expect(eye!.y).toBeGreaterThan(0);
  });

  it("rejects a separation that cannot be a face", () => {
    expect(
      estimateEyesInCamera({
        ...base,
        leftIris: { x: 0.5, y: 0.5 },
        rightIris: { x: 0.501, y: 0.5 },
      }),
    ).toBeNull();
  });

  it("adds the bottom-center phone mount, about -55 cm on an 85-inch TV", () => {
    const screen = screenFromDiagonal(85);
    expect(screen.widthCm).toBeGreaterThan(187);
    expect(screen.widthCm).toBeLessThan(190);
    expect(screen.heightCm).toBeGreaterThan(105);
    expect(screen.heightCm).toBeLessThan(107);

    const mount = mountOffsetCm("bottom-center", screen.heightCm);
    expect(mount.y).toBeLessThan(-54);
    expect(mount.y).toBeGreaterThan(-56);
    expect(mount.x).toBe(0);

    const eye = cameraEyeToTv({ x: 0.02, y: 0.4, z: 1.5 }, {
      x: mount.x / 100,
      y: mount.y / 100,
      z: mount.z / 100,
    });
    expect(eye.y).toBeCloseTo(0.4 + mount.y / 100, 5);
    expect(eye.z).toBeCloseTo(1.5, 5);
    expect(mountOffsetCm("top-center", screen.heightCm).y).toBeCloseTo(-mount.y, 5);
  });
});
