import QRCode from "qrcode";
import { RoomSocket } from "../net/socket";
import type { ServerInfo, ServerToClient } from "../shared/protocol";
import { publicUrl } from "../shared/publicUrl";
import { modeUrl } from "../shared/routes";
import { DEFAULT_SETTINGS, ENVIRONMENT_LABELS, type Settings } from "../shared/types";
import { VirtualWindow } from "./virtualWindow";

export function startTv(root: HTMLElement): void {
  document.body.dataset.view = "tv";
  root.innerHTML = `
    <div class="stage"></div>
    <div class="vignette"></div>
    <div class="hud">
      <button type="button" class="hud-pair" id="pair-toggle">Pair</button>
      <span id="hud-env">Grassy Hills</span>
      <span id="hud-mode">Mouse preview</span>
      <span id="hud-eye">x 0 · y 0 · z 0 cm</span>
    </div>
    <p class="hint">1 hills · 2 fire · 3 splat · WASD move · O pairing · F frame</p>
    <section class="overlay" id="overlay">
      <div class="pair-card">
        <img class="qr" id="qr" alt="QR code linking to the phone tracker" width="280" height="280" />
        <div class="pair-copy">
          <p class="eyebrow">3DTVWindow</p>
          <h1>Point a phone at the bottom of the TV.</h1>
          <p>Scan the code, accept the one-time certificate warning, then prop the phone at the bottom-center of the screen with the front camera facing you.</p>
          <a class="url" id="phone-url" href="/phone">https://…/phone</a>
          <ul class="steps">
            <li>Chrome or Edge: Advanced, then proceed to the site.</li>
            <li>iPhone Safari: Show Details, visit this website, then Visit.</li>
            <li>Android: Advanced, then Proceed anyway.</li>
          </ul>
          <div class="pair-actions">
            <button type="button" id="hide-overlay">Hide pairing</button>
            <button type="button" id="fullscreen">Fullscreen</button>
          </div>
        </div>
      </div>
    </section>
    <p class="stage-error" id="stage-error" hidden></p>
  `;

  const stage = root.querySelector<HTMLElement>(".stage");
  const overlay = root.querySelector<HTMLElement>("#overlay");
  const qr = root.querySelector<HTMLImageElement>("#qr");
  const phoneUrl = root.querySelector<HTMLAnchorElement>("#phone-url");
  const hudEnv = root.querySelector<HTMLElement>("#hud-env");
  const hudMode = root.querySelector<HTMLElement>("#hud-mode");
  const hudEye = root.querySelector<HTMLElement>("#hud-eye");
  const error = root.querySelector<HTMLElement>("#stage-error");
  if (!stage || !overlay || !qr || !phoneUrl || !hudEnv || !hudMode || !hudEye || !error) return;

  let settings: Settings = { ...DEFAULT_SETTINGS };
  let windowView: VirtualWindow;
  try {
    windowView = new VirtualWindow(stage, settings);
  } catch (err) {
    error.hidden = false;
    error.textContent = err instanceof Error ? err.message : "This display could not start WebGL.";
    return;
  }

  let applyingRemote = false;
  const onMessage = (message: ServerToClient): void => {
    if (message.type === "welcome") {
      applyingRemote = true;
      settings = { ...settings, ...message.state.settings };
      windowView.setSettings(settings);
      windowView.setPhoneConnected(message.state.presence.phone > 0);
      if (message.state.pose) windowView.setPhonePose(message.state.pose);
      if (message.state.splat) void windowView.loadSplatUrl(message.state.splat.url, message.state.splat.name);
      if (message.state.presence.phone > 0) overlay.classList.add("hidden");
      applyingRemote = false;
      return;
    }
    if (message.type === "presence") {
      windowView.setPhoneConnected(message.presence.phone > 0);
      if (message.presence.phone > 0) overlay.classList.add("hidden");
      return;
    }
    if (message.type === "pose") {
      windowView.setPhonePose(message.pose);
      return;
    }
    if (message.type === "settings") {
      applyingRemote = true;
      settings = message.settings;
      windowView.setSettings(settings);
      applyingRemote = false;
      return;
    }
    if (message.type === "splat") {
      if (message.splat) void windowView.loadSplatUrl(message.splat.url, message.splat.name);
      else void windowView.showDemoGarden();
      return;
    }
    if (message.type === "command" && message.action === "rotateSplat") windowView.rotateSplat();
    if (message.type === "command" && message.action === "resetSplat") void windowView.showDemoGarden();
  };
  const socket = new RoomSocket("tv", onMessage, () => {});

  const publish = (partial: Partial<Settings>) => {
    settings = { ...settings, ...partial };
    windowView.setSettings(settings);
    if (!applyingRemote) socket.send({ type: "settings", settings });
  };

  windowView.onLocalSettings = publish;
  windowView.onToggleOverlay = () => overlay.classList.toggle("hidden");
  windowView.onFrame = ({ eye, source, environment, label }) => {
    hudEnv.textContent = label || ENVIRONMENT_LABELS[environment];
    hudMode.textContent = source === "phone" ? "Phone tracking" : source === "preview" ? "Fixed preview" : "Mouse preview";
    hudEye.textContent = `x ${cm(eye.x)} · y ${cm(eye.y)} · z ${cm(eye.z)} cm`;
    window.__3dtv = api;
  };
  windowView.onSplatFile = (file) => {
    void file.arrayBuffer().then((buffer) => {
      void windowView.loadSplatBytes(new Uint8Array(buffer), file.name).then(() => {
        publish({ environment: "splat" });
      });
    });
  };

  root.querySelector("#pair-toggle")?.addEventListener("click", () => overlay.classList.toggle("hidden"));
  root.querySelector("#hide-overlay")?.addEventListener("click", () => overlay.classList.add("hidden"));
  root.querySelector("#fullscreen")?.addEventListener("click", () => {
    void document.documentElement.requestFullscreen?.();
  });

  const api = {
    get ready() {
      return true;
    },
    setEye(x: number, y: number, z: number) {
      windowView.setLockedEye({ x, y, z });
    },
    setEnvironment(id: Settings["environment"]) {
      publish({ environment: id });
    },
    setOverlay(show: boolean) {
      overlay.classList.toggle("hidden", !show);
    },
    setFrame(show: boolean) {
      publish({ showFrame: show });
    },
    getEye() {
      return windowView.currentEye();
    },
    samplePixels() {
      return windowView.samplePixels();
    },
    settings() {
      return settings;
    },
  };
  window.__3dtv = api;

  void loadPairing(qr, phoneUrl);
  socket.connect();
}

async function loadPairing(qr: HTMLImageElement, link: HTMLAnchorElement): Promise<void> {
  let target = modeUrl("phone");
  try {
    const response = await fetch(publicUrl("api/info"));
    if (response.ok) {
      const info = (await response.json()) as ServerInfo;
      const host = location.hostname;
      const onLan = host !== "localhost" && host !== "127.0.0.1";
      target = onLan ? target : (info.phoneUrls[0] ?? target);
    }
  } catch {
    // The page origin is still a valid pairing URL on this machine.
  }
  link.href = target;
  link.textContent = target.replace("https://", "");
  qr.src = await QRCode.toDataURL(target, {
    margin: 1,
    width: 560,
    color: { dark: "#1c140e", light: "#f6f0e6" },
  });
}

function cm(meters: number): string {
  return (meters * 100).toFixed(0);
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
