import { estimateEyesInCamera, type ImagePoint } from "../math/eyePose";
import { cameraEyeToTv } from "../math/eyePose";
import { OneEuroFilter3 } from "../math/oneEuro";
import { mountOffsetCm, screenFromDiagonal } from "../math/tvGeometry";
import {
  filterParamsFromSmoothness,
  fovForRotatedFrame,
  mapRoiPointToFrame,
  nextAutoZoom,
  roiFromZoom,
  rotatedImageSize,
  snapQuarterTurn,
  zoomedHorizontalFov,
  type QuarterTurn,
} from "../math/tracking";
import { publicUrl } from "../shared/publicUrl";
import type { CameraRotation, PoseCm, Settings } from "../shared/types";

const RIGHT_IRIS = [468, 469, 470, 471, 472];
const LEFT_IRIS = [473, 474, 475, 476, 477];
const RIGHT_EYE = [33, 133];
const LEFT_EYE = [263, 362];
const LOST_FRAMES = 4;

export interface TrackerStats {
  fps: number;
  tracking: boolean;
  pose: PoseCm | null;
  message: string;
  zoom: number;
  distanceCm: number | null;
}

type Landmark = { x: number; y: number; z?: number };
type DetectInput = HTMLVideoElement | HTMLCanvasElement;

export class EyeTracker {
  private settings: Settings;
  private readonly filter = new OneEuroFilter3();
  private bias = { x: 0, y: 0 };
  private lastRaw: { x: number; y: number; z: number } | null = null;
  private running = false;
  private landmarker: {
    detectForVideo: (image: DetectInput, timestamp: number) => { faceLandmarks?: Landmark[][] };
    close?: () => void;
  } | null = null;
  private stream: MediaStream | null = null;
  private lastTimestamp = 0;
  private frames: number[] = [];
  private readonly fullFrame = document.createElement("canvas");
  private readonly roiFrame = document.createElement("canvas");
  private faceCenter = { x: 0.5, y: 0.5 };
  private autoZoom = 1;
  private misses = 0;
  private hardwareZoom = 1;
  private hardwareRequest = 0;

  onPose: (pose: PoseCm) => void = () => {};
  onStats: (stats: TrackerStats) => void = () => {};

  constructor(settings: Settings) {
    this.settings = settings;
    this.syncFilter();
  }

  setSettings(settings: Settings): void {
    const zoomChanged = settings.zoom !== this.settings.zoom || settings.smoothness !== this.settings.smoothness;
    this.settings = settings;
    this.syncFilter();
    if (zoomChanged) void this.syncHardwareZoom(this.requestedZoom());
  }

  recenter(): void {
    if (!this.lastRaw) return;
    this.bias = { x: this.lastRaw.x, y: this.lastRaw.y };
    this.filter.reset();
  }

  async start(video: HTMLVideoElement): Promise<void> {
    this.stream = await openFrontCamera();
    video.srcObject = this.stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();
    this.landmarker = await this.createLandmarker();
    this.running = true;
    void this.syncHardwareZoom(this.requestedZoom());
    this.onStats(this.stats(0, false, null, "Looking for your eyes"));
    requestAnimationFrame((time) => this.loop(video, time));
  }

  stop(): void {
    this.running = false;
    this.landmarker?.close?.();
    this.landmarker = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }

  private syncFilter(): void {
    const silky = filterParamsFromSmoothness(this.settings.smoothness ?? 0.9);
    const lateralCutoff = Number.isFinite(this.settings.minCutoff) ? this.settings.minCutoff : silky.minCutoff;
    const lateralBeta = Number.isFinite(this.settings.beta) ? this.settings.beta : silky.beta;
    this.filter.setParams(
      { minCutoff: lateralCutoff, beta: lateralBeta, dCutoff: 1 },
      {
        minCutoff: Math.min(lateralCutoff * 0.45, silky.depthMinCutoff),
        beta: Math.min(lateralBeta * 0.4, silky.depthBeta),
        dCutoff: 1,
      },
    );
  }

  private async createLandmarker(): Promise<NonNullable<EyeTracker["landmarker"]>> {
    const vision = await import("@mediapipe/tasks-vision");
    const fileset = await vision.FilesetResolver.forVisionTasks(publicUrl("mediapipe/wasm"));
    const options = {
      baseOptions: { modelAssetPath: publicUrl("models/face_landmarker.task") },
      runningMode: "VIDEO" as const,
      numFaces: 1,
      minFaceDetectionConfidence: 0.25,
      minFacePresenceConfidence: 0.25,
      minTrackingConfidence: 0.25,
    };
    try {
      return await vision.FaceLandmarker.createFromOptions(fileset, {
        ...options,
        baseOptions: { ...options.baseOptions, delegate: "GPU" },
      });
    } catch {
      return vision.FaceLandmarker.createFromOptions(fileset, {
        ...options,
        baseOptions: { ...options.baseOptions, delegate: "CPU" },
      });
    }
  }

  private loop(video: HTMLVideoElement, time: number): void {
    if (!this.running) return;
    if (this.landmarker && video.videoWidth > 2 && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      const timestamp = Math.max(this.lastTimestamp + 1, time);
      this.lastTimestamp = timestamp;
      let tracking = false;
      let pose: PoseCm | null = null;
      try {
        const sample = this.detect(video, timestamp);
        if (sample) {
          tracking = true;
          pose = sample.pose;
          this.misses = 0;
          this.faceCenter = sample.center;
          if (this.settings.zoom === "auto") this.autoZoom = nextAutoZoom(this.autoZoom, sample.interEyePixels);
          this.onPose(pose);
        } else {
          this.misses += 1;
          if (this.misses >= LOST_FRAMES) {
            this.autoZoom = 1;
            this.faceCenter = { x: 0.5, y: 0.5 };
          }
        }
        void this.syncHardwareZoom(this.requestedZoom());
      } catch {
        this.onStats(this.stats(this.fps(time), false, null, "Tracker stalled — still searching"));
      }
      this.frames.push(time);
      this.onStats(
        this.stats(
          this.fps(time),
          tracking,
          pose,
          tracking ? "Eyes locked" : "Looking for your eyes",
        ),
      );
    }
    requestAnimationFrame((next) => this.loop(video, next));
  }

  private detect(
    video: HTMLVideoElement,
    timestamp: number,
  ): { pose: PoseCm; center: { x: number; y: number }; interEyePixels: number } | null {
    const degrees = rotationDegrees(this.settings.cameraRotation);
    const zoom = this.misses >= LOST_FRAMES ? 1 : this.requestedZoom() / Math.max(1, this.hardwareZoom);
    const roi = roiFromZoom(zoom, this.faceCenter.x, this.faceCenter.y);
    drawDetectionFrame(video, this.fullFrame, this.roiFrame, degrees, roi);
    const result = this.landmarker?.detectForVideo(this.roiFrame, timestamp);
    const landmarks = result?.faceLandmarks?.[0];
    if (!landmarks) return null;
    const leftRoi = average(landmarks, landmarks.length > 477 ? LEFT_IRIS : LEFT_EYE);
    const rightRoi = average(landmarks, landmarks.length > 477 ? RIGHT_IRIS : RIGHT_EYE);
    if (!leftRoi || !rightRoi) return null;
    const interEyePixels = Math.hypot(
      (rightRoi.x - leftRoi.x) * this.roiFrame.width,
      (rightRoi.y - leftRoi.y) * this.roiFrame.height,
    );
    const left = mapRoiPointToFrame(leftRoi, roi);
    const right = mapRoiPointToFrame(rightRoi, roi);
    const rotatedFov = fovForRotatedFrame(
      this.settings.cameraFovDeg,
      video.videoWidth,
      video.videoHeight,
      degrees,
    );
    const pose = this.estimate(left, right, this.fullFrame.width, this.fullFrame.height, timestamp / 1000, zoomedHorizontalFov(rotatedFov, this.hardwareZoom));
    if (!pose) return null;
    return {
      pose,
      center: { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 },
      interEyePixels,
    };
  }

  private estimate(
    left: ImagePoint,
    right: ImagePoint,
    width: number,
    height: number,
    timestampSec: number,
    horizontalFovDeg: number,
  ): PoseCm | null {
    const cameraEye = estimateEyesInCamera({
      leftIris: left,
      rightIris: right,
      imageWidth: width || 640,
      imageHeight: height || 480,
      horizontalFovDeg,
      ipdMeters: this.settings.ipdMm / 1000,
    });
    if (!cameraEye) return null;
    const screen = screenFromDiagonal(this.settings.tvDiagonalInches);
    const mount = mountOffsetCm(this.settings.mount, screen.heightCm, this.settings.cameraOffsetYcm);
    const tv = cameraEyeToTv(cameraEye, { x: mount.x / 100, y: mount.y / 100, z: mount.z / 100 });
    this.lastRaw = tv;
    const centered = { x: tv.x - this.bias.x, y: tv.y - this.bias.y, z: tv.z };
    if (this.settings.mirrorX === false) centered.x = -centered.x;
    const filtered = this.filter.filter(centered, timestampSec);
    return {
      x: roundCm(filtered.x * 100),
      y: roundCm(filtered.y * 100),
      z: roundCm(filtered.z * 100),
      t: timestampSec * 1000,
    };
  }

  private requestedZoom(): number {
    if (this.settings.zoom === "auto") return this.autoZoom;
    return this.settings.zoom;
  }

  private async syncHardwareZoom(requested: number): Promise<void> {
    if (Math.abs(requested - this.hardwareRequest) < 0.05) return;
    this.hardwareRequest = requested;
    const track = this.stream?.getVideoTracks()[0];
    const caps = track?.getCapabilities?.() as { zoom?: { min: number; max: number } } | undefined;
    if (!track || !caps?.zoom) {
      this.hardwareZoom = 1;
      return;
    }
    const zoom = Math.min(caps.zoom.max, Math.max(caps.zoom.min, requested));
    try {
      await track.applyConstraints({ advanced: [{ zoom }] } as unknown as MediaTrackConstraints);
      const applied = track.getSettings?.() as { zoom?: number } | undefined;
      this.hardwareZoom = applied?.zoom && applied.zoom > 0 ? applied.zoom : zoom;
    } catch {
      this.hardwareZoom = 1;
    }
  }

  private stats(fps: number, tracking: boolean, pose: PoseCm | null, message: string): TrackerStats {
    const zoom = this.misses >= LOST_FRAMES ? 1 : this.requestedZoom();
    return { fps, tracking, pose, message, zoom, distanceCm: pose ? pose.z : this.lastRaw ? roundCm(this.lastRaw.z * 100) : null };
  }

  private fps(now: number): number {
    this.frames = this.frames.filter((frame) => now - frame < 1000);
    return this.frames.length;
  }
}

async function openFrontCamera(): Promise<MediaStream> {
  const attempts: MediaTrackConstraints[] = [
    { facingMode: "user", width: { ideal: 1920, min: 1280 }, height: { ideal: 1080, min: 720 }, frameRate: { ideal: 30 } },
    { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
    { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
  ];
  let lastError: unknown;
  for (const video of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: false, video });
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("The camera did not start.");
}

function rotationDegrees(rotation: CameraRotation): QuarterTurn {
  if (rotation === "auto") return snapQuarterTurn(window.screen?.orientation?.angle ?? 0);
  return rotation;
}

function drawDetectionFrame(
  video: HTMLVideoElement,
  full: HTMLCanvasElement,
  roiCanvas: HTMLCanvasElement,
  degrees: QuarterTurn,
  roi: { x: number; y: number; width: number; height: number },
): void {
  const srcW = video.videoWidth;
  const srcH = video.videoHeight;
  const rotated = rotatedImageSize(srcW, srcH, degrees);
  if (full.width !== rotated.width || full.height !== rotated.height) {
    full.width = Math.max(2, rotated.width);
    full.height = Math.max(2, rotated.height);
  }
  const context = full.getContext("2d");
  if (!context) return;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, full.width, full.height);
  context.save();
  context.translate(full.width / 2, full.height / 2);
  context.rotate((degrees * Math.PI) / 180);
  context.drawImage(video, -srcW / 2, -srcH / 2);
  context.restore();

  const sx = roi.x * full.width;
  const sy = roi.y * full.height;
  const sw = Math.max(2, roi.width * full.width);
  const sh = Math.max(2, roi.height * full.height);
  const dw = Math.max(2, Math.round(sw));
  const dh = Math.max(2, Math.round(sh));
  if (roiCanvas.width !== dw || roiCanvas.height !== dh) {
    roiCanvas.width = dw;
    roiCanvas.height = dh;
  }
  roiCanvas.getContext("2d")?.drawImage(full, sx, sy, sw, sh, 0, 0, dw, dh);
}

function average(landmarks: Landmark[], indices: number[]): ImagePoint | null {
  let x = 0;
  let y = 0;
  let count = 0;
  for (const index of indices) {
    const point = landmarks[index];
    if (!point) continue;
    x += point.x;
    y += point.y;
    count += 1;
  }
  if (!count) return null;
  return { x: x / count, y: y / count };
}

function roundCm(value: number): number {
  return Math.round(value * 10) / 10;
}
