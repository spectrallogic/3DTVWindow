import { filterParamsFromSmoothness } from "../math/tracking";
import { EyeTracker } from "../phone/tracker";
import { modeUrl } from "../shared/routes";
import { DEFAULT_SETTINGS, type CameraRotation, type EnvironmentId, type Settings, type ZoomSetting } from "../shared/types";
import { VirtualWindow } from "../tv/virtualWindow";

const HIDE_MS = 3000;

export function startMirror(root: HTMLElement): void {
  document.body.dataset.view = "mirror";
  root.innerHTML = `
    <div class="stage"></div>
    <video class="mirror-camera" id="mirror-camera" autoplay muted playsinline></video>
    <div class="start-layer" id="start-layer">
      <div class="start-card">
        <p class="eyebrow">3DTVWindow</p>
        <h1>Look through the TV.</h1>
        <p>Prop this phone landscape at the bottom-center of the 85-inch screen, mirror it, then start. The camera stays on so the window can follow your eyes.</p>
        <button type="button" class="primary-start" id="start-window">Start Virtual Window</button>
      </div>
    </div>
    <div class="mirror-bar is-hidden" id="mirror-bar">
      <div class="env-grid">
        <button type="button" data-env="hills">Grassy Hills</button>
        <button type="button" data-env="fireplace">Cozy Fireplace</button>
        <button type="button" data-env="splat">Spark Splat Garden</button>
      </div>
      <div class="mirror-row">
        <label class="file">Splat file
          <input id="splat-file" type="file" accept=".ply,.spz,.splat,.ksplat" hidden />
        </label>
        <button type="button" id="mirror-x" aria-pressed="true">Mirror X</button>
        <button type="button" id="recenter">Recenter</button>
      </div>
      <div class="mirror-row">
        <label>Camera rotate
          <select id="camera-rotation">
            <option value="auto">Auto</option>
            <option value="0">0°</option>
            <option value="90">90°</option>
            <option value="180">180°</option>
            <option value="270">270°</option>
          </select>
        </label>
        <label>Range
          <select id="zoom">
            <option value="auto">Auto</option>
            <option value="1">1×</option>
            <option value="1.5">1.5×</option>
            <option value="2">2×</option>
            <option value="3">3×</option>
          </select>
        </label>
      </div>
      <label>Smoothness <output id="smooth-out">90%</output>
        <input id="smoothness" type="range" min="0" max="1" step="0.01" value="0.9" />
      </label>
      <label>Parallax <output id="parallax-out">100%</output>
        <input id="parallax" type="range" min="0" max="2" step="0.05" value="1" />
      </label>
      <label>TV diagonal <output id="size-out">85"</output>
        <input id="size" type="range" min="32" max="120" step="1" value="85" />
      </label>
      <label>Camera mount
        <select id="mount">
          <option value="bottom-center">Bottom center</option>
          <option value="top-center">Top center</option>
        </select>
      </label>
      <p class="mirror-links">
        <a id="link-tv" href="?mode=tv">Two-device TV</a>
        <a id="link-phone" href="?mode=phone">Phone remote</a>
      </p>
      <p class="note" id="mirror-status">Touch and drag to preview. WASD works on a keyboard.</p>
    </div>
    <p class="mirror-toast is-hidden" id="mirror-toast"></p>
  `;

  const stage = root.querySelector<HTMLElement>(".stage");
  const startLayer = root.querySelector<HTMLElement>("#start-layer");
  const bar = root.querySelector<HTMLElement>("#mirror-bar");
  const video = root.querySelector<HTMLVideoElement>("#mirror-camera");
  const status = root.querySelector<HTMLElement>("#mirror-status");
  const toast = root.querySelector<HTMLElement>("#mirror-toast");
  if (!stage || !startLayer || !bar || !video || !status || !toast) return;

  let settings: Settings = { ...DEFAULT_SETTINGS, mirrorX: true };
  let view: VirtualWindow;
  try {
    view = new VirtualWindow(stage, settings);
  } catch (err) {
    toast.hidden = false;
    toast.classList.remove("is-hidden");
    toast.textContent = err instanceof Error ? err.message : "This phone could not start WebGL.";
    return;
  }

  const tracker = new EyeTracker(settings);
  let started = false;
  let tracking = false;
  let hideTimer = 0;
  let pointerDown: { x: number; y: number } | null = null;

  const publish = (partial: Partial<Settings>) => {
    settings = { ...settings, ...partial };
    tracker.setSettings(settings);
    view.setSettings(settings);
    paint();
  };

  view.onLocalSettings = publish;
  view.onSplatFile = (file) => {
    void file.arrayBuffer().then((buffer) => view.loadSplatBytes(new Uint8Array(buffer), file.name));
  };
  tracker.onPose = (pose) => {
    if (!tracking) return;
    view.setPhonePose(pose);
    view.setPhoneConnected(true);
  };
  tracker.onStats = (stats) => {
    const distance = stats.distanceCm == null ? "— cm" : `${Math.round(stats.distanceCm)} cm`;
    const zoomLabel = stats.zoom === 1 ? "1×" : `${stats.zoom}×`;
    status.textContent = stats.tracking
      ? `Locked · ${distance} · ${zoomLabel} · ${stats.fps} fps`
      : `${stats.message} · ${distance} · ${zoomLabel}`;
  };

  const api = {
    ready: true,
    mode: "mirror" as const,
    setEye(x: number, y: number, z: number) {
      view.setLockedEye({ x, y, z });
    },
    setEnvironment(id: EnvironmentId) {
      publish({ environment: id });
    },
    setOverlay(show: boolean) {
      startLayer.classList.toggle("is-hidden", !show);
      if (!show) bar.classList.add("is-hidden");
    },
    setFrame(show: boolean) {
      publish({ showFrame: show });
    },
    getEye() {
      return view.currentEye();
    },
    samplePixels() {
      return view.samplePixels();
    },
    settings() {
      return settings;
    },
  };
  window.__3dtv = api;
  requestAnimationFrame(() => view.resizeNow());

  root.querySelector("#start-window")?.addEventListener("click", () => {
    void begin();
  });
  root.querySelectorAll<HTMLButtonElement>("[data-env]").forEach((button) => {
    button.addEventListener("click", () => {
      publish({ environment: button.dataset.env as EnvironmentId });
      showChrome();
    });
  });
  root.querySelector("#mirror-x")?.addEventListener("click", () => {
    publish({ mirrorX: settings.mirrorX === false });
    showChrome();
  });
  root.querySelector<HTMLSelectElement>("#camera-rotation")?.addEventListener("change", (event) => {
    publish({ cameraRotation: parseRotation((event.target as HTMLSelectElement).value) });
    showChrome();
  });
  root.querySelector<HTMLSelectElement>("#zoom")?.addEventListener("change", (event) => {
    publish({ zoom: parseZoom((event.target as HTMLSelectElement).value) });
    showChrome();
  });
  bindRange("#smoothness", (value) => {
    const tuned = filterParamsFromSmoothness(value);
    publish({ smoothness: value, minCutoff: tuned.minCutoff, beta: tuned.beta });
  });
  root.querySelector("#recenter")?.addEventListener("click", () => {
    tracker.recenter();
    view.recenterPreview();
    showChrome();
  });
  root.querySelector<HTMLInputElement>("#splat-file")?.addEventListener("change", (event) => {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    void file.arrayBuffer().then((buffer) => view.loadSplatBytes(new Uint8Array(buffer), file.name));
    showChrome();
  });
  bindRange("#parallax", (value) => publish({ parallax: value }));
  bindRange("#size", (value) => publish({ tvDiagonalInches: value }));
  root.querySelector<HTMLSelectElement>("#mount")?.addEventListener("change", (event) => {
    const value = (event.target as HTMLSelectElement).value;
    publish({ mount: value === "top-center" ? "top-center" : "bottom-center" });
  });
  bar.addEventListener("pointerdown", () => window.clearTimeout(hideTimer));
  bar.addEventListener("pointerup", () => {
    if (started) showChrome();
  });

  window.addEventListener("pointerdown", (event) => {
    pointerDown = { x: event.clientX, y: event.clientY };
  });
  window.addEventListener("pointerup", (event) => {
    if (!started || !pointerDown) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("#mirror-bar, #start-layer, a, button, input, select, label")) return;
    const moved = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
    pointerDown = null;
    if (moved > 14) return;
    if (bar.classList.contains("is-hidden")) showChrome();
    else hideChrome();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && started) void requestWakeLock();
  });

  const tvLink = root.querySelector<HTMLAnchorElement>("#link-tv");
  const phoneLink = root.querySelector<HTMLAnchorElement>("#link-phone");
  if (tvLink) tvLink.href = modeUrl("tv");
  if (phoneLink) phoneLink.href = modeUrl("phone");
  paint();

  function showChrome(): void {
    bar!.classList.remove("is-hidden");
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(hideChrome, HIDE_MS);
  }

  function hideChrome(): void {
    bar!.classList.add("is-hidden");
  }

  async function begin(): Promise<void> {
    started = true;
    startLayer!.classList.add("is-hidden");
    showChrome();
    await requestFullscreen();
    try {
      const orientation = screen.orientation as ScreenOrientation & { lock?: (mode: string) => Promise<void> };
      await orientation?.lock?.("landscape");
    } catch {
      // iOS and some Android browsers only allow this from a fullscreen page, or not at all.
    }
    window.setTimeout(() => view.resizeNow(), 250);
    await requestWakeLock();
    try {
      await tracker.start(video!);
      tracking = true;
      view.setPhoneConnected(true);
      status!.textContent = "Looking for your eyes";
    } catch (err) {
      tracking = false;
      view.setPhoneConnected(false);
      const message = err instanceof Error ? cameraMessage(err) : "Camera did not start. Drag on the picture to preview.";
      toast!.textContent = message;
      toast!.classList.remove("is-hidden");
      window.setTimeout(() => toast!.classList.add("is-hidden"), 4200);
      status!.textContent = "Camera off. Drag, or use WASD, to preview the parallax.";
    }
  }

  function paint(): void {
    const parallaxOut = root.querySelector("#parallax-out");
    const sizeOut = root.querySelector("#size-out");
    if (parallaxOut) parallaxOut.textContent = `${Math.round(settings.parallax * 100)}%`;
    if (sizeOut) sizeOut.textContent = `${Math.round(settings.tvDiagonalInches)}"`;
    const smoothOut = root.querySelector("#smooth-out");
    if (smoothOut) smoothOut.textContent = `${Math.round((settings.smoothness ?? 0.9) * 100)}%`;
    const parallax = root.querySelector<HTMLInputElement>("#parallax");
    const size = root.querySelector<HTMLInputElement>("#size");
    const mount = root.querySelector<HTMLSelectElement>("#mount");
    const mirror = root.querySelector<HTMLButtonElement>("#mirror-x");
    const rotation = root.querySelector<HTMLSelectElement>("#camera-rotation");
    const zoom = root.querySelector<HTMLSelectElement>("#zoom");
    const smoothness = root.querySelector<HTMLInputElement>("#smoothness");
    if (parallax && document.activeElement !== parallax) parallax.value = String(settings.parallax);
    if (size && document.activeElement !== size) size.value = String(settings.tvDiagonalInches);
    if (mount) mount.value = settings.mount;
    if (rotation && document.activeElement !== rotation) rotation.value = String(settings.cameraRotation);
    if (zoom && document.activeElement !== zoom) zoom.value = String(settings.zoom);
    if (smoothness && document.activeElement !== smoothness) smoothness.value = String(settings.smoothness ?? 0.9);
    if (mirror) {
      const on = settings.mirrorX !== false;
      mirror.setAttribute("aria-pressed", on ? "true" : "false");
      mirror.classList.toggle("selected", on);
    }
    root.querySelectorAll<HTMLButtonElement>("[data-env]").forEach((button) => {
      const id = button.dataset.env as EnvironmentId;
      button.classList.toggle("selected", id === settings.environment);
    });
  }

  function bindRange(selector: string, apply: (value: number) => void): void {
    root.querySelector<HTMLInputElement>(selector)?.addEventListener("input", (event) => {
      apply(Number((event.target as HTMLInputElement).value));
      showChrome();
    });
  }
}

async function requestFullscreen(): Promise<void> {
  const element = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
  try {
    if (document.fullscreenElement) return;
    if (element.requestFullscreen) await element.requestFullscreen();
    else element.webkitRequestFullscreen?.();
  } catch {
    // Some in-app browsers and headless sessions refuse fullscreen. The window still runs.
  }
}

async function requestWakeLock(): Promise<void> {
  try {
    const sentinel = await navigator.wakeLock?.request("screen");
    if (sentinel) {
      sentinel.addEventListener("release", () => undefined);
    }
  } catch {
    // Wake Lock is optional. Mirroring still works if the phone stays awake on its own.
  }
}

function parseRotation(value: string): CameraRotation {
  if (value === "0" || value === "90" || value === "180" || value === "270") return Number(value) as CameraRotation;
  return "auto";
}

function parseZoom(value: string): ZoomSetting {
  if (value === "1" || value === "1.5" || value === "2" || value === "3") return Number(value) as ZoomSetting;
  return "auto";
}

function cameraMessage(error: Error): string {
  if (!window.isSecureContext) return "The camera needs HTTPS. GitHub Pages provides that; a plain http:// address does not.";
  if (error.name === "NotAllowedError") return "Camera permission was denied. Drag on the picture to preview the parallax.";
  return "The camera did not start. Drag on the picture to preview the parallax.";
}

declare global {
  interface Window {
    __3dtv?: {
      ready: boolean;
      mode?: "mirror" | "tv" | "phone";
      setEye: (x: number, y: number, z: number) => void;
      setEnvironment: (id: Settings["environment"]) => void;
      setOverlay: (show: boolean) => void;
      setFrame: (show: boolean) => void;
      getEye: () => { x: number; y: number; z: number };
      samplePixels: () => Array<{ u: number; v: number; rgba: number[] }>;
      settings: () => Settings;
    };
  }
}
