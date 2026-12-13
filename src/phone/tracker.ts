import { OneEuroFilter3 } from "../math/oneEuro";
import { cameraEyeToTv, estimateEyesInCamera, type ImagePoint } from "../math/eyePose";
import { mountOffsetCm, screenFromDiagonal } from "../math/tvGeometry";
import { publicUrl } from "../shared/publicUrl";
import type { PoseCm, Settings } from "../shared/types";

const RIGHT_IRIS = [468, 469, 470, 471, 472];
const LEFT_IRIS = [473, 474, 475, 476, 477];
const RIGHT_EYE = [33, 133];
const LEFT_EYE = [263, 362];

export interface TrackerStats {
  fps: number;
  tracking: boolean;
  pose: PoseCm | null;
  message: string;
}

type Landmark = { x: number; y: number; z?: number };

export class EyeTracker {
  private settings: Settings;
  private readonly filter = new OneEuroFilter3();
  private bias = { x: 0, y: 0 };
  private lastRaw: { x: number; y: number; z: number } | null = null;
  private running = false;
  private landmarker: {
    detectForVideo: (video: HTMLVideoElement, timestamp: number) => { faceLandmarks?: Landmark[][] };
    close?: () => void;
  } | null = null;
  private stream: MediaStream | null = null;
  private lastTimestamp = 0;
  private frames: number[] = [];

  onPose: (pose: PoseCm) => void = () => {};
  onStats: (stats: TrackerStats) => void = () => {};

  constructor(settings: Settings) {
    this.settings = settings;
    this.filter.setParams({ minCutoff: settings.minCutoff, beta: settings.beta, dCutoff: 1 });
  }

  setSettings(settings: Settings): void {
    this.settings = settings;
    this.filter.setParams({ minCutoff: settings.minCutoff, beta: settings.beta, dCutoff: 1 });
  }

  recenter(): void {
    if (!this.lastRaw) return;
    this.bias = { x: this.lastRaw.x, y: this.lastRaw.y };
    this.filter.reset();
  }

  async start(video: HTMLVideoElement): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: "user",
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30 },
      },
    });
    video.srcObject = this.stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();
    this.landmarker = await this.createLandmarker();
    this.running = true;
    this.onStats({ fps: 0, tracking: false, pose: null, message: "Looking for your eyes" });
    requestAnimationFrame((time) => this.loop(video, time));
  }

  stop(): void {
    this.running = false;
    this.landmarker?.close?.();
    this.landmarker = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }

  private async createLandmarker(): Promise<NonNullable<EyeTracker["landmarker"]>> {
    const vision = await import("@mediapipe/tasks-vision");
    const fileset = await vision.FilesetResolver.forVisionTasks(publicUrl("mediapipe/wasm"));
    const options = {
      baseOptions: { modelAssetPath: publicUrl("models/face_landmarker.task") },
      runningMode: "VIDEO" as const,
      numFaces: 1,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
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
    if (this.landmarker && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      const timestamp = Math.max(this.lastTimestamp + 1, time);
      this.lastTimestamp = timestamp;
      let tracking = false;
      let pose: PoseCm | null = null;
      try {
        const result = this.landmarker.detectForVideo(video, timestamp);
        const landmarks = result.faceLandmarks?.[0];
        const estimate = landmarks ? this.estimate(landmarks, video.videoWidth, video.videoHeight, time / 1000) : null;
        if (estimate) {
          tracking = true;
          pose = estimate;
          this.onPose(pose);
        }
      } catch {
        this.onStats({ fps: this.fps(time), tracking: false, pose: null, message: "Tracker stalled — still searching" });
      }
      this.frames.push(time);
      this.onStats({
        fps: this.fps(time),
        tracking,
        pose,
        message: tracking ? "Eyes locked" : "Looking for your eyes",
      });
    }
    requestAnimationFrame((next) => this.loop(video, next));
  }

  private estimate(landmarks: Landmark[], width: number, height: number, timestampSec: number): PoseCm | null {
    const left = average(landmarks, landmarks.length > 477 ? LEFT_IRIS : LEFT_EYE);
    const right = average(landmarks, landmarks.length > 477 ? RIGHT_IRIS : RIGHT_EYE);
    if (!left || !right) return null;
    const cameraEye = estimateEyesInCamera({
      leftIris: left,
      rightIris: right,
      imageWidth: width || 640,
      imageHeight: height || 480,
      horizontalFovDeg: this.settings.cameraFovDeg,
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

  private fps(now: number): number {
    this.frames = this.frames.filter((frame) => now - frame < 1000);
    return this.frames.length;
  }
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
