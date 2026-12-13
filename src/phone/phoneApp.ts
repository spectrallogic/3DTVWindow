import { RoomSocket } from "../net/socket";
import type { ServerToClient } from "../shared/protocol";
import { DEFAULT_SETTINGS, type EnvironmentId, type Settings } from "../shared/types";
import { EyeTracker, type TrackerStats } from "./tracker";

const SPLAT_TYPES = [".ply", ".spz", ".splat", ".ksplat"];

export function startPhone(root: HTMLElement): void {
  document.body.dataset.view = "phone";
  root.innerHTML = `
    <main class="phone">
      <header class="phone-bar">
        <div>
          <p class="eyebrow">3DTVWindow</p>
          <h1>Phone tracker</h1>
        </div>
        <span class="pill" id="link-pill">Connecting</span>
      </header>
      <section class="preview-card">
        <video id="camera" autoplay muted playsinline></video>
        <div class="preview-shade">
          <strong id="track-state">Starting camera</strong>
          <span id="fps">0 fps</span>
        </div>
      </section>
      <p class="readout" id="readout">x — · y — · z — cm</p>
      <p class="note" id="note">Allow the camera, then rest the phone at the bottom-center of the TV, facing you.</p>
      <section>
        <h2>Environment</h2>
        <div class="env-grid">
          <button type="button" data-env="hills">Grassy Hills</button>
          <button type="button" data-env="fireplace">Fireplace</button>
          <button type="button" data-env="splat">Splat window</button>
        </div>
      </section>
      <section class="controls">
        <button type="button" id="recenter">Recenter viewer</button>
        <label>TV size <output id="size-out">85"</output>
          <input id="size" type="range" min="32" max="120" step="1" value="85" />
        </label>
        <label>Parallax <output id="parallax-out">100%</output>
          <input id="parallax" type="range" min="0" max="2" step="0.05" value="1" />
        </label>
        <label>Camera mount
          <select id="mount">
            <option value="bottom-center">Bottom center</option>
            <option value="top-center">Top center</option>
          </select>
        </label>
        <label>Mount height trim <output id="trim-out">0 cm</output>
          <input id="trim" type="range" min="-40" max="40" step="1" value="0" />
        </label>
        <label>Smoothing <output id="smooth-out">1.0</output>
          <input id="smooth" type="range" min="0.2" max="4" step="0.05" value="0.52" />
        </label>
        <label>Responsiveness <output id="beta-out">0.45</output>
          <input id="beta" type="range" min="0" max="4" step="0.05" value="0.03" />
        </label>
        <label>Camera FOV <output id="fov-out">70°</output>
          <input id="fov" type="range" min="45" max="100" step="1" value="70" />
        </label>
        <label class="check"><input id="frame" type="checkbox" checked /> Window frame and sill</label>
        <label class="check"><input id="mouse" type="checkbox" /> Force mouse preview on the TV</label>
      </section>
      <section>
        <h2>Gaussian splat</h2>
        <p class="note">Drop a World Labs, Polycam, or Luma scan. The built-in twilight garden is already on the TV.</p>
        <div class="pair-actions">
          <label class="file">
            Load .ply .spz .splat
            <input id="file" type="file" accept=".ply,.spz,.splat,.ksplat" hidden />
          </label>
          <button type="button" id="demo">Show garden</button>
          <button type="button" id="rotate">Rotate upright</button>
        </div>
        <p class="note" id="upload-state"></p>
      </section>
    </main>
  `;

  let settings: Settings = { ...DEFAULT_SETTINGS };
  const tracker = new EyeTracker(settings);
  const video = root.querySelector<HTMLVideoElement>("#camera");
  const note = root.querySelector<HTMLElement>("#note");
  if (!video || !note) return;

  const socket = new RoomSocket("phone", onMessage, (connected) => {
    const pill = root.querySelector("#link-pill");
    if (pill) {
      pill.textContent = connected ? "TV link live" : "TV link down";
      pill.classList.toggle("live", connected);
    }
  });

  let applyingRemote = false;
  const publish = (partial: Partial<Settings>) => {
    settings = { ...settings, ...partial };
    tracker.setSettings(settings);
    paint(settings);
    if (!applyingRemote) socket.send({ type: "settings", settings });
  };

  root.querySelectorAll<HTMLButtonElement>("[data-env]").forEach((button) => {
    button.addEventListener("click", () => publish({ environment: button.dataset.env as EnvironmentId }));
  });
  bindRange(root, "#size", (value) => publish({ tvDiagonalInches: value }));
  bindRange(root, "#parallax", (value) => publish({ parallax: value }));
  bindRange(root, "#trim", (value) => publish({ cameraOffsetYcm: value }));
  bindRange(root, "#smooth", (value) => publish({ minCutoff: value }));
  bindRange(root, "#beta", (value) => publish({ beta: value }));
  bindRange(root, "#fov", (value) => publish({ cameraFovDeg: value }));
  root.querySelector<HTMLSelectElement>("#mount")?.addEventListener("change", (event) => {
    const value = (event.target as HTMLSelectElement).value;
    publish({ mount: value === "top-center" ? "top-center" : "bottom-center" });
  });
  root.querySelector<HTMLInputElement>("#frame")?.addEventListener("change", (event) => {
    publish({ showFrame: (event.target as HTMLInputElement).checked });
  });
  root.querySelector<HTMLInputElement>("#mouse")?.addEventListener("change", (event) => {
    publish({ mouseMode: (event.target as HTMLInputElement).checked });
  });
  root.querySelector("#recenter")?.addEventListener("click", () => tracker.recenter());
  root.querySelector("#demo")?.addEventListener("click", () => {
    publish({ environment: "splat" });
    socket.send({ type: "command", action: "resetSplat" });
  });
  root.querySelector("#rotate")?.addEventListener("click", () => {
    socket.send({ type: "command", action: "rotateSplat" });
  });
  root.querySelector<HTMLInputElement>("#file")?.addEventListener("change", (event) => {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) void uploadSplat(file, root);
  });

  tracker.onStats = (stats) => paintStats(root, stats);
  tracker.onPose = (pose) => socket.send({ type: "pose", pose });
  socket.connect();
  void tracker.start(video).catch((err: Error) => {
    note.textContent = cameraMessage(err);
  });

  function onMessage(message: ServerToClient): void {
    if (message.type === "welcome" || message.type === "settings") {
      const next = message.type === "welcome" ? message.state.settings : message.settings;
      applyingRemote = true;
      settings = { ...settings, ...next };
      tracker.setSettings(settings);
      paint(settings);
      applyingRemote = false;
    }
  }
}

function paint(settings: Settings): void {
  const set = (id: string, value: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  };
  set("size-out", `${Math.round(settings.tvDiagonalInches)}"`);
  set("parallax-out", `${Math.round(settings.parallax * 100)}%`);
  set("trim-out", `${Math.round(settings.cameraOffsetYcm)} cm`);
  set("smooth-out", settings.minCutoff.toFixed(2));
  set("beta-out", settings.beta.toFixed(2));
  set("fov-out", `${Math.round(settings.cameraFovDeg)}°`);
  const size = document.querySelector<HTMLInputElement>("#size");
  const parallax = document.querySelector<HTMLInputElement>("#parallax");
  const trim = document.querySelector<HTMLInputElement>("#trim");
  const smooth = document.querySelector<HTMLInputElement>("#smooth");
  const beta = document.querySelector<HTMLInputElement>("#beta");
  const fov = document.querySelector<HTMLInputElement>("#fov");
  const mount = document.querySelector<HTMLSelectElement>("#mount");
  const frame = document.querySelector<HTMLInputElement>("#frame");
  const mouse = document.querySelector<HTMLInputElement>("#mouse");
  if (size && document.activeElement !== size) size.value = String(settings.tvDiagonalInches);
  if (parallax && document.activeElement !== parallax) parallax.value = String(settings.parallax);
  if (trim && document.activeElement !== trim) trim.value = String(settings.cameraOffsetYcm);
  if (smooth && document.activeElement !== smooth) smooth.value = String(settings.minCutoff);
  if (beta && document.activeElement !== beta) beta.value = String(settings.beta);
  if (fov && document.activeElement !== fov) fov.value = String(settings.cameraFovDeg);
  if (mount) mount.value = settings.mount;
  if (frame) frame.checked = settings.showFrame;
  if (mouse) mouse.checked = settings.mouseMode;
  document.querySelectorAll<HTMLButtonElement>("[data-env]").forEach((button) => {
    button.classList.toggle("selected", button.dataset.env === settings.environment);
  });
}

function paintStats(root: HTMLElement, stats: TrackerStats): void {
  const state = root.querySelector("#track-state");
  const fps = root.querySelector("#fps");
  const readout = root.querySelector("#readout");
  if (state) state.textContent = stats.message;
  if (fps) fps.textContent = `${stats.fps} fps`;
  if (readout) {
    readout.textContent = stats.pose
      ? `x ${stats.pose.x.toFixed(1)} · y ${stats.pose.y.toFixed(1)} · z ${stats.pose.z.toFixed(1)} cm`
      : "x — · y — · z — cm";
  }
}

function bindRange(root: HTMLElement, selector: string, apply: (value: number) => void): void {
  root.querySelector<HTMLInputElement>(selector)?.addEventListener("input", (event) => {
    apply(Number((event.target as HTMLInputElement).value));
  });
}

async function uploadSplat(file: File, root: HTMLElement): Promise<void> {
  const status = root.querySelector("#upload-state");
  const lower = file.name.toLowerCase();
  if (!SPLAT_TYPES.some((ext) => lower.endsWith(ext))) {
    if (status) status.textContent = "Use a .ply, .spz, .splat, or .ksplat file.";
    return;
  }
  if (status) status.textContent = `Sending ${file.name}…`;
  const response = await fetch("/api/splats", {
    method: "POST",
    headers: { "x-filename": file.name, "content-type": "application/octet-stream" },
    body: await file.arrayBuffer(),
  });
  if (!response.ok) {
    if (status) status.textContent = "The TV could not take that file.";
    return;
  }
  const info = (await response.json()) as { name: string };
  if (status) status.textContent = `${info.name} is on the TV.`;
}

function cameraMessage(error: Error): string {
  if (!window.isSecureContext) {
    return "The camera needs HTTPS. Open the https:// address from the TV and tap Advanced → Proceed anyway.";
  }
  if (error.name === "NotAllowedError") return "Camera permission is blocked. Allow it in the browser site settings, then reload.";
  return "The camera did not start. Check that this phone is on the same Wi-Fi and reload.";
}
