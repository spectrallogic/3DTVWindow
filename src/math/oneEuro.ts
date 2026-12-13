export interface OneEuroParams {
  /** Hz cutoff when motion is slow. Lower removes more jitter. */
  minCutoff: number;
  /** How quickly cutoff rises with speed. Higher reduces lag. */
  beta: number;
  /** Cutoff for the derivative estimate. */
  dCutoff: number;
}

export const DEFAULT_ONE_EURO: OneEuroParams = {
  minCutoff: 1,
  beta: 0.45,
  dCutoff: 1,
};

function smoothingAlpha(cutoff: number, dt: number): number {
  const safeCutoff = Math.max(1e-4, cutoff);
  const tau = 1 / (2 * Math.PI * safeCutoff);
  return 1 / (1 + tau / Math.max(1e-4, dt));
}

/**
 * Casiez, Roussel, Vogel — "1€ Filter: A Simple Speed-based Low-pass Filter
 * for Noisy Input in Interactive Systems".
 */
export class OneEuroFilter {
  private params: OneEuroParams;
  private has: boolean;
  private xHat: number;
  private dxHat: number;
  private lastTime: number;

  constructor(params: Partial<OneEuroParams> = {}) {
    this.params = { ...DEFAULT_ONE_EURO, ...params };
    this.has = false;
    this.xHat = 0;
    this.dxHat = 0;
    this.lastTime = 0;
  }

  setParams(params: Partial<OneEuroParams>): void {
    this.params = { ...this.params, ...params };
  }

  reset(): void {
    this.has = false;
    this.dxHat = 0;
  }

  last(): number {
    return this.xHat;
  }

  filter(value: number, timestampSec: number): number {
    if (!Number.isFinite(value)) return this.has ? this.xHat : 0;
    if (!this.has) {
      this.has = true;
      this.xHat = value;
      this.dxHat = 0;
      this.lastTime = timestampSec;
      return value;
    }
    const dt = Math.max(1e-4, timestampSec - this.lastTime);
    this.lastTime = timestampSec;
    const dx = (value - this.xHat) / dt;
    const alphaD = smoothingAlpha(this.params.dCutoff, dt);
    this.dxHat = alphaD * dx + (1 - alphaD) * this.dxHat;
    const cutoff = this.params.minCutoff + this.params.beta * Math.abs(this.dxHat);
    const alpha = smoothingAlpha(cutoff, dt);
    this.xHat = alpha * value + (1 - alpha) * this.xHat;
    return this.xHat;
  }
}

export class OneEuroFilter3 {
  private readonly x: OneEuroFilter;
  private readonly y: OneEuroFilter;
  private readonly z: OneEuroFilter;

  constructor(params: Partial<OneEuroParams> = {}, depth: Partial<OneEuroParams> = params) {
    this.x = new OneEuroFilter(params);
    this.y = new OneEuroFilter(params);
    this.z = new OneEuroFilter(depth);
  }

  setParams(params: Partial<OneEuroParams>, depth: Partial<OneEuroParams> = params): void {
    this.x.setParams(params);
    this.y.setParams(params);
    this.z.setParams(depth);
  }

  reset(): void {
    this.x.reset();
    this.y.reset();
    this.z.reset();
  }

  filter(
    value: { x: number; y: number; z: number },
    timestampSec: number,
  ): { x: number; y: number; z: number } {
    return {
      x: this.x.filter(value.x, timestampSec),
      y: this.y.filter(value.y, timestampSec),
      z: this.z.filter(value.z, timestampSec),
    };
  }
}
