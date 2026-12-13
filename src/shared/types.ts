export type EnvironmentId = "hills" | "fireplace" | "splat";

export type MountPosition = "bottom-center" | "top-center";

/** Shared display and tracker settings. Lengths that cross the wire are centimeters. */
export interface Settings {
  environment: EnvironmentId;
  /** Physical TV diagonal. 85 matches a typical 85-inch 16:9 set. */
  tvDiagonalInches: number;
  /** 1 is physically correct off-axis parallax. 0 freezes a centered view. */
  parallax: number;
  mount: MountPosition;
  /** Extra vertical shift in centimeters, added to the mount preset. */
  cameraOffsetYcm: number;
  showFrame: boolean;
  /** One Euro minimum cutoff. Lower is smoother and laggier when still. */
  minCutoff: number;
  /** One Euro beta. Higher follows fast head motion with less lag. */
  beta: number;
  ipdMm: number;
  /** Horizontal field of view of the phone's front camera. */
  cameraFovDeg: number;
  /** When true, mouse and WASD drive the view even if a phone is connected. */
  mouseMode: boolean;
  /** Front-camera image is mirrored so screen-right stays the viewer's right. */
  mirrorX: boolean;
}

export interface PoseCm {
  x: number;
  y: number;
  z: number;
  t: number;
}

export interface SplatInfo {
  url: string;
  name: string;
}

export const DEFAULT_SETTINGS: Settings = {
  environment: "hills",
  tvDiagonalInches: 85,
  parallax: 1,
  mount: "bottom-center",
  cameraOffsetYcm: 0,
  showFrame: true,
  minCutoff: 1,
  beta: 0.45,
  ipdMm: 63,
  cameraFovDeg: 70,
  mouseMode: false,
  mirrorX: true,
};

export const ENVIRONMENT_LABELS: Record<EnvironmentId, string> = {
  hills: "Grassy Hills",
  fireplace: "Cozy Fireplace",
  splat: "Gaussian Splat",
};
