import { describe, expect, it } from "vitest";
import { OneEuroFilter, OneEuroFilter3 } from "../src/math/oneEuro";

function deterministicNoise(index: number): number {
  const value = Math.sin(index * 12.9898) * 43758.5453;
  return value - Math.floor(value) - 0.5;
}

describe("One Euro filter", () => {
  it("passes a constant signal through unchanged", () => {
    const filter = new OneEuroFilter({ minCutoff: 1, beta: 0.5, dCutoff: 1 });
    for (let i = 0; i < 30; i += 1) {
      expect(filter.filter(0.25, i / 60)).toBeCloseTo(0.25, 6);
    }
  });

  it("does not jump the whole way on a single step", () => {
    const filter = new OneEuroFilter({ minCutoff: 1, beta: 0, dCutoff: 1 });
    filter.filter(0, 0);
    const next = filter.filter(1, 1 / 60);
    expect(next).toBeGreaterThan(0);
    expect(next).toBeLessThan(0.5);
  });

  it("follows a fast step more closely when beta is higher", () => {
    const settle = (filter: OneEuroFilter) => {
      for (let i = 0; i < 60; i += 1) filter.filter(0, i / 60);
    };
    const slow = new OneEuroFilter({ minCutoff: 1, beta: 0, dCutoff: 1 });
    const fast = new OneEuroFilter({ minCutoff: 1, beta: 6, dCutoff: 1 });
    settle(slow);
    settle(fast);
    let slowValue = 0;
    let fastValue = 0;
    for (let i = 0; i < 6; i += 1) {
      const t = 1 + i / 60;
      slowValue = slow.filter(1, t);
      fastValue = fast.filter(1, t);
    }
    expect(fastValue).toBeGreaterThan(slowValue);
    expect(fastValue).toBeLessThanOrEqual(1);
  });

  it("reduces high-frequency noise around a slow motion", () => {
    const filter = new OneEuroFilter({ minCutoff: 0.6, beta: 0.02, dCutoff: 1 });
    let rawEnergy = 0;
    let filteredEnergy = 0;
    for (let i = 0; i < 240; i += 1) {
      const t = i / 60;
      const clean = Math.sin(t * 0.7) * 0.2;
      const noisy = clean + deterministicNoise(i) * 0.15;
      const smoothed = filter.filter(noisy, t);
      rawEnergy += (noisy - clean) ** 2;
      filteredEnergy += (smoothed - clean) ** 2;
    }
    expect(filteredEnergy).toBeLessThan(rawEnergy * 0.55);
  });

  it("filters each axis of a 3D sample", () => {
    const filter = new OneEuroFilter3({ minCutoff: 1, beta: 0, dCutoff: 1 });
    const first = filter.filter({ x: 1, y: 2, z: 3 }, 0);
    expect(first).toEqual({ x: 1, y: 2, z: 3 });
    const second = filter.filter({ x: 1, y: 4, z: 3 }, 1 / 60);
    expect(second.x).toBeCloseTo(1, 5);
    expect(second.z).toBeCloseTo(3, 5);
    expect(second.y).toBeGreaterThan(2);
    expect(second.y).toBeLessThan(4);
  });
});
