import * as THREE from "three";
import { applyOffAxisProjection, type Vec3 } from "../math/offAxis";
import { dampEye, glideResponse } from "../math/tracking";
import { screenFromDiagonal } from "../math/tvGeometry";
import { ENVIRONMENT_LABELS, type EnvironmentId, type PoseCm, type Settings } from "../shared/types";
import { createFireplace } from "./environments/fireplace";
import { createHills } from "./environments/hills";
import { createSplatGarden, type SplatEnvironment } from "./environments/splatGarden";
import type { Environment } from "./environments/types";
import { createWindowFrame, disposeObject } from "./windowFrame";

export interface FrameInfo {
  eye: Vec3;
  source: "phone" | "mouse" | "preview";
  environment: EnvironmentId;
  label: string;
}

export class VirtualWindow {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera();
  private settings: Settings;
  private environment: Environment | null = null;
  private environmentId: EnvironmentId | null = null;
  private frame: THREE.Group | null = null;
  private splatPromise: Promise<SplatEnvironment> | null = null;
  private phoneEye: Vec3 | null = null;
  private phoneAt = 0;
  private phoneConnected = false;
  private lockedEye: Vec3 | null = null;
  private readonly mouseEye: Vec3 = { x: 0, y: -0.08, z: 1.55 };
  private displayEye: Vec3 = { x: 0, y: -0.08, z: 1.55 };
  private readonly mouseTarget: Vec3 = { x: 0, y: -0.08, z: 1.55 };
  private readonly keys = new Set<string>();
  private lastTime = 0;
  private running = true;
  private switching = false;

  onLocalSettings: (partial: Partial<Settings>) => void = () => {};
  onSplatFile: (file: File) => void = () => {};
  onFrame: (info: FrameInfo) => void = () => {};
  onToggleOverlay: () => void = () => {};

  constructor(
    private readonly host: HTMLElement,
    settings: Settings,
  ) {
    this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    // Phone GPUs mirroring to a 4K TV stay smoother when the buffer is not full device pixels.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setClearColor(0x071018, 1);
    this.host.appendChild(this.renderer.domElement);
    this.camera.position.set(0, 0, 1.55);
    this.camera.up.set(0, 1, 0);
    this.scene.add(this.camera);
    this.bindInput();
    this.resize();
    window.addEventListener("resize", this.resize);
    window.addEventListener("orientationchange", this.resize);
    window.visualViewport?.addEventListener("resize", this.resize);
    void this.useEnvironment(settings.environment);
    this.renderer.setAnimationLoop(this.tick);
  }

  setSettings(settings: Settings): void {
    const environmentChanged = settings.environment !== this.settings.environment;
    const frameChanged =
      settings.tvDiagonalInches !== this.settings.tvDiagonalInches || settings.showFrame !== this.settings.showFrame;
    this.settings = settings;
    if (frameChanged) this.rebuildFrame();
    if (environmentChanged) void this.useEnvironment(settings.environment);
  }

  setPhoneConnected(connected: boolean): void {
    this.phoneConnected = connected;
    if (!connected) this.phoneEye = null;
  }

  setPhonePose(pose: PoseCm): void {
    this.phoneEye = {
      x: pose.x / 100,
      y: pose.y / 100,
      z: pose.z / 100,
    };
    this.phoneAt = performance.now();
  }

  setLockedEye(eye: Vec3 | null): void {
    this.lockedEye = eye ? { ...eye } : null;
  }

  recenterPreview(): void {
    this.mouseTarget.x = 0;
    this.mouseTarget.y = -0.08;
    this.mouseTarget.z = 1.55;
  }

  async showDemoGarden(): Promise<void> {
    const splat = await this.ensureSplat();
    await splat.showDemo();
  }

  async loadSplatBytes(bytes: Uint8Array, name: string): Promise<void> {
    if (this.environmentId !== "splat") {
      this.onLocalSettings({ environment: "splat" });
      await this.useEnvironment("splat");
    }
    const splat = await this.ensureSplat();
    await splat.loadBytes(bytes, name);
  }

  async loadSplatUrl(url: string, name: string): Promise<void> {
    if (this.environmentId !== "splat") await this.useEnvironment("splat");
    const splat = await this.ensureSplat();
    await splat.loadUrl(url, name);
  }

  rotateSplat(): void {
    if (this.environment && "rotateUpright" in this.environment) {
      (this.environment as SplatEnvironment).rotateUpright();
    }
  }

  currentEye(): Vec3 {
    return { ...this.activeEye().eye };
  }

  samplePixels(): Array<{ u: number; v: number; rgba: number[] }> {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;
    const pixel = new Uint8Array(4);
    const coords = [
      [0.5, 0.62],
      [0.3, 0.48],
      [0.7, 0.48],
      [0.5, 0.3],
      [0.18, 0.72],
      [0.82, 0.72],
    ];
    return coords.map(([u, v]) => {
      const x = Math.min(width - 1, Math.max(0, Math.floor((u ?? 0) * width)));
      const y = Math.min(height - 1, Math.max(0, Math.floor((v ?? 0) * height)));
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return { u: u ?? 0, v: v ?? 0, rgba: [pixel[0] ?? 0, pixel[1] ?? 0, pixel[2] ?? 0, pixel[3] ?? 0] };
    });
  }

  destroy(): void {
    this.running = false;
    this.renderer.setAnimationLoop(null);
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("orientationchange", this.resize);
    window.visualViewport?.removeEventListener("resize", this.resize);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    this.environment?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  resizeNow(): void {
    this.resize();
  }

  private readonly resize = (): void => {
    const hostW = this.host.clientWidth || window.innerWidth;
    const hostH = this.host.clientHeight || window.innerHeight;
    const aspect = 16 / 9;
    let cssW = hostW;
    let cssH = hostW / aspect;
    if (cssH > hostH) {
      cssH = hostH;
      cssW = hostH * aspect;
    }
    this.renderer.setSize(Math.max(2, Math.round(cssW)), Math.max(2, Math.round(cssH)), true);
  };

  private bindInput(): void {
    const canvas = this.renderer.domElement;
    canvas.addEventListener("pointerdown", (event) => {
      if (!this.mouseDriving() || event.pointerType !== "touch") return;
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener("pointermove", (event) => {
      if (!this.mouseDriving()) return;
      const rect = canvas.getBoundingClientRect();
      const nx = (event.clientX - rect.left) / Math.max(1, rect.width);
      const ny = (event.clientY - rect.top) / Math.max(1, rect.height);
      this.mouseTarget.x = (nx - 0.5) * 0.85;
      this.mouseTarget.y = (0.5 - ny) * 0.62;
    });
    canvas.addEventListener(
      "wheel",
      (event) => {
        if (!this.mouseDriving()) return;
        event.preventDefault();
        this.mouseTarget.z = clamp(this.mouseTarget.z + Math.sign(event.deltaY) * 0.07, 0.4, 3.4);
      },
      { passive: false },
    );
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("dragover", (event) => event.preventDefault());
    window.addEventListener("drop", (event) => {
      event.preventDefault();
      const file = event.dataTransfer?.files?.[0];
      if (file) this.onSplatFile(file);
    });
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    this.keys.add(event.key.toLowerCase());
    if (event.key === "1") this.onLocalSettings({ environment: "hills" });
    if (event.key === "2") this.onLocalSettings({ environment: "fireplace" });
    if (event.key === "3") this.onLocalSettings({ environment: "splat" });
    if (event.key === "o" || event.key === "Escape") this.onToggleOverlay();
    if (event.key === "f") this.onLocalSettings({ showFrame: !this.settings.showFrame });
    if (event.key === "m") this.onLocalSettings({ mouseMode: !this.settings.mouseMode });
    if (event.key === "[") this.onLocalSettings({ parallax: clamp(this.settings.parallax - 0.1, 0, 2.5) });
    if (event.key === "]") this.onLocalSettings({ parallax: clamp(this.settings.parallax + 0.1, 0, 2.5) });
    if (event.key.toLowerCase() === "g") this.rotateSplat();
    if (event.key.toLowerCase() === "r" && this.mouseDriving()) {
      this.mouseTarget.x = 0;
      this.mouseTarget.y = -0.08;
      this.mouseTarget.z = 1.55;
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.key.toLowerCase());
  };

  private mouseDriving(): boolean {
    if (this.lockedEye) return false;
    if (this.settings.mouseMode) return true;
    return !(this.phoneConnected && this.phoneEye && performance.now() - this.phoneAt < 800);
  }

  private activeEye(): { eye: Vec3; source: FrameInfo["source"] } {
    if (this.lockedEye) return { eye: this.lockedEye, source: "preview" };
    if (!this.mouseDriving() && this.phoneEye) return { eye: this.phoneEye, source: "phone" };
    return { eye: this.mouseEye, source: "mouse" };
  }

  private readonly tick = (time: number): void => {
    if (!this.running) return;
    const dt = Math.min(0.05, this.lastTime ? (time - this.lastTime) / 1000 : 0.016);
    this.lastTime = time;
    this.stepMouse(dt);
    const { eye, source } = this.activeEye();
    const response = source === "phone" ? glideResponse(this.settings.smoothness ?? 0.9) : { lateral: 22, depth: 22 };
    this.displayEye = dampEye(this.displayEye, eye, dt, response.lateral, response.depth);
    const viewEye = this.displayEye;
    const screen = screenFromDiagonal(this.settings.tvDiagonalInches);
    this.camera.position.set(viewEye.x, viewEye.y, Math.max(viewEye.z, 0.35));
    this.camera.quaternion.identity();
    this.camera.up.set(0, 1, 0);
    this.camera.updateMatrixWorld(true);
    applyOffAxisProjection(this.camera, viewEye, screen, {
      parallax: this.settings.parallax,
      near: 0.05,
      far: 80,
      minDistance: 0.35,
    });
    this.environment?.update(time);
    this.renderer.render(this.scene, this.camera);
    const splat = this.environment as Partial<SplatEnvironment> | null;
    this.onFrame({
      eye: viewEye,
      source,
      environment: this.settings.environment,
      label: splat?.label ?? ENVIRONMENT_LABELS[this.settings.environment],
    });
  };

  private stepMouse(dt: number): void {
    if (!this.mouseDriving()) return;
    const speed = (this.keys.has("shift") ? 1.25 : 0.62) * dt;
    if (this.keys.has("a")) this.mouseTarget.x -= speed;
    if (this.keys.has("d")) this.mouseTarget.x += speed;
    if (this.keys.has("w")) this.mouseTarget.z = Math.max(0.4, this.mouseTarget.z - speed);
    if (this.keys.has("s")) this.mouseTarget.z = Math.min(3.4, this.mouseTarget.z + speed);
    if (this.keys.has("q")) this.mouseTarget.y -= speed;
    if (this.keys.has("e")) this.mouseTarget.y += speed;
    this.mouseTarget.x = clamp(this.mouseTarget.x, -1.2, 1.2);
    this.mouseTarget.y = clamp(this.mouseTarget.y, -0.8, 0.8);
    const blend = 1 - Math.exp(-9 * dt);
    this.mouseEye.x += (this.mouseTarget.x - this.mouseEye.x) * blend;
    this.mouseEye.y += (this.mouseTarget.y - this.mouseEye.y) * blend;
    this.mouseEye.z += (this.mouseTarget.z - this.mouseEye.z) * blend;
  }

  private async useEnvironment(id: EnvironmentId): Promise<void> {
    if (this.environmentId === id || this.switching) {
      if (this.environmentId === id) return;
    }
    this.switching = true;
    try {
      if (this.environment) {
        this.scene.remove(this.environment.group);
        this.environment.dispose();
        this.environment = null;
        this.splatPromise = null;
      }
      const next = id === "fireplace" ? createFireplace() : id === "splat" ? await this.ensureSplat() : createHills();
      this.environment = next;
      this.environmentId = id;
      this.scene.add(next.group);
      this.rebuildFrame();
    } finally {
      this.switching = false;
    }
  }

  private async ensureSplat(): Promise<SplatEnvironment> {
    if (this.environmentId === "splat" && this.environment && "loadBytes" in this.environment) {
      return this.environment as SplatEnvironment;
    }
    if (!this.splatPromise) this.splatPromise = createSplatGarden(this.renderer);
    return this.splatPromise;
  }

  private rebuildFrame(): void {
    if (this.frame) {
      this.scene.remove(this.frame);
      disposeObject(this.frame);
      this.frame = null;
    }
    if (!this.settings.showFrame) return;
    const screen = screenFromDiagonal(this.settings.tvDiagonalInches);
    this.frame = createWindowFrame(screen.width, screen.height);
    this.scene.add(this.frame);
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
