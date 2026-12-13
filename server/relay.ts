import { randomUUID } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, writeFileSync } from "node:fs";
import type { IncomingMessage, Server as HttpServer, ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import path from "node:path";
import { WebSocketServer, type WebSocket } from "ws";
import { DEFAULT_SETTINGS, type Settings } from "../src/shared/types";
import type { ClientToServer, ServerToClient, SharedState } from "../src/shared/protocol";
import { lanIPv4 } from "./cert";

interface SocketClient {
  ws: WebSocket;
  role: "tv" | "phone" | null;
}

export interface AttachOptions {
  httpServer: HttpServer;
  portHint?: number;
}

const splatDir = path.join(process.cwd(), "data", "splats");
const MAX_SPLAT_BYTES = 250 * 1024 * 1024;

export function attachWindowServer({ httpServer }: AttachOptions): (req: IncomingMessage, res: ServerResponse) => boolean {
  mkdirSync(splatDir, { recursive: true });

  const clients = new Set<SocketClient>();
  const state: SharedState = {
    settings: { ...DEFAULT_SETTINGS },
    pose: null,
    presence: { tv: 0, phone: 0 },
    splat: null,
  };

  const wss = new WebSocketServer({ noServer: true });
  httpServer.on("upgrade", (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const pathname = (request.url ?? "/").split("?")[0];
    if (pathname !== "/ws") return;
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit("connection", ws, request);
    });
  });

  const send = (ws: WebSocket, message: ServerToClient) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
  };

  const broadcast = (message: ServerToClient, role?: "tv" | "phone") => {
    const payload = JSON.stringify(message);
    for (const client of clients) {
      if (role && client.role !== role) continue;
      if (client.ws.readyState === client.ws.OPEN) client.ws.send(payload);
    }
  };

  const recount = () => {
    let tv = 0;
    let phone = 0;
    for (const client of clients) {
      if (client.role === "tv") tv += 1;
      if (client.role === "phone") phone += 1;
    }
    state.presence = { tv, phone };
    broadcast({ type: "presence", presence: state.presence });
  };

  wss.on("connection", (ws) => {
    const client: SocketClient = { ws, role: null };
    clients.add(client);

    ws.on("message", (data) => {
      let message: ClientToServer;
      try {
        message = JSON.parse(data.toString()) as ClientToServer;
      } catch {
        return;
      }
      if (!message || typeof message !== "object" || !("type" in message)) return;

      if (message.type === "hello") {
        client.role = message.role === "phone" ? "phone" : "tv";
        send(ws, { type: "welcome", role: client.role, state });
        recount();
        return;
      }
      if (!client.role) return;

      if (message.type === "pose" && client.role === "phone") {
        const pose = message.pose;
        if (!pose || !Number.isFinite(pose.x) || !Number.isFinite(pose.y) || !Number.isFinite(pose.z)) return;
        state.pose = pose;
        broadcast({ type: "pose", pose }, "tv");
        return;
      }

      if (message.type === "settings") {
        state.settings = sanitizeSettings({ ...state.settings, ...message.settings });
        broadcast({ type: "settings", settings: state.settings });
        return;
      }

      if (message.type === "splat") {
        state.splat = message.splat;
        broadcast({ type: "splat", splat: state.splat });
        return;
      }

      if (message.type === "command") {
        if (message.action === "resetSplat") state.splat = null;
        broadcast({ type: "command", action: message.action });
        if (message.action === "resetSplat") broadcast({ type: "splat", splat: null });
      }
    });

    ws.on("close", () => {
      clients.delete(client);
      recount();
    });
    ws.on("error", () => {
      clients.delete(client);
    });
  });

  return (req, res) => {
    const host = req.headers.host ?? "localhost";
    let url: URL;
    try {
      url = new URL(req.url ?? "/", `https://${host}`);
    } catch {
      return false;
    }

    if (req.method === "GET" && url.pathname === "/api/health") {
      json(res, 200, { ok: true });
      return true;
    }

    if (req.method === "GET" && url.pathname === "/api/info") {
      const port = Number(host.split(":").pop()) || 8443;
      const ips = lanIPv4();
      const phoneUrls = (ips.length > 0 ? ips : ["localhost"]).map((ip) => `https://${ip}:${port}/phone`);
      const tvUrls = (ips.length > 0 ? ips : ["localhost"]).map((ip) => `https://${ip}:${port}/tv`);
      json(res, 200, { port, https: true, ips, phoneUrls, tvUrls });
      return true;
    }

    if (req.method === "POST" && url.pathname === "/api/splats") {
      void readBody(req)
        .then((body) => {
          const original = safeName(headerName(req.headers["x-filename"]));
          const stored = `${Date.now()}-${randomUUID().slice(0, 8)}-${original}`;
          const filePath = path.join(splatDir, stored);
          writeFileSync(filePath, body);
          const info = { url: `/splats/${stored}`, name: original };
          state.splat = info;
          broadcast({ type: "splat", splat: info });
          json(res, 200, info);
        })
        .catch((error: Error) => {
          json(res, 400, { error: error.message || "Upload failed" });
        });
      return true;
    }

    if (req.method === "GET" && url.pathname.startsWith("/splats/")) {
      const name = safeName(url.pathname.slice("/splats/".length));
      const filePath = path.join(splatDir, name);
      if (!filePath.startsWith(splatDir) || !existsSync(filePath)) {
        res.statusCode = 404;
        res.end("Not found");
        return true;
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader("Cache-Control", "no-store");
      createReadStream(filePath).pipe(res);
      return true;
    }

    return false;
  };
}

function sanitizeSettings(settings: Settings): Settings {
  return {
    ...settings,
    tvDiagonalInches: clamp(settings.tvDiagonalInches, 32, 150),
    parallax: clamp(settings.parallax, 0, 2.5),
    cameraOffsetYcm: clamp(settings.cameraOffsetYcm, -80, 80),
    minCutoff: clamp(settings.minCutoff, 0.05, 8),
    beta: clamp(settings.beta, 0, 8),
    ipdMm: clamp(settings.ipdMm, 50, 75),
    cameraFovDeg: clamp(settings.cameraFovDeg, 40, 110),
    environment: settings.environment === "fireplace" || settings.environment === "splat" ? settings.environment : "hills",
    mount: settings.mount === "top-center" ? "top-center" : "bottom-center",
    showFrame: Boolean(settings.showFrame),
    mouseMode: Boolean(settings.mouseMode),
    mirrorX: settings.mirrorX !== false,
    smoothness: clamp(settings.smoothness ?? 0.9, 0, 1),
    cameraRotation: sanitizeRotation(settings.cameraRotation),
    zoom: sanitizeZoom(settings.zoom),
  };
}

function sanitizeRotation(value: Settings["cameraRotation"]): Settings["cameraRotation"] {
  if (value === 0 || value === 90 || value === 180 || value === 270 || value === "auto") return value;
  return "auto";
}

function sanitizeZoom(value: Settings["zoom"]): Settings["zoom"] {
  if (value === 1 || value === 1.5 || value === 2 || value === 3 || value === "auto") return value;
  return "auto";
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function headerName(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "scan.ply";
  return value || "scan.ply";
}

export function safeName(name: string): string {
  const base = name.split(/[/\\]/).pop() || "scan.ply";
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "");
  return (cleaned || "scan.ply").slice(0, 96);
}

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_SPLAT_BYTES) {
        reject(new Error("Splat file is larger than 250 MB"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}
