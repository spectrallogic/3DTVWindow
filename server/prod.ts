import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:https";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { printBanner } from "./banner";
import { getOrCreateCert } from "./cert";
import { attachWindowServer } from "./relay";

const dist = path.resolve(process.cwd(), "dist");
const tls = getOrCreateCert();

if (!existsSync(path.join(dist, "index.html"))) {
  console.error("No production build found. Run `npm run build` first, or `npm run dev` for the live server.");
  process.exit(1);
}

const server = createServer({ key: tls.key, cert: tls.cert });
const handle = attachWindowServer({ httpServer: server });

server.on("request", (req, res) => {
  if (handle(req, res)) return;
  serveStatic(req, res);
});

const port = Number(process.env.PORT) || 8443;
server.listen(port, "0.0.0.0", () => printBanner(port));

function serveStatic(req: IncomingMessage, res: ServerResponse): void {
  const url = new URL(req.url ?? "/", "https://localhost");
  let pathname = decodeURIComponent(url.pathname);
  const bare = pathname.replace(/\/+$/, "") || "/";
  if (bare === "/tv" || bare === "/phone") {
    res.statusCode = 302;
    res.setHeader("Location", `/?mode=${bare.slice(1)}`);
    res.end();
    return;
  }
  if (pathname.endsWith("/")) pathname = pathname.slice(0, -1);
  if (pathname === "") pathname = "/index.html";

  const filePath = path.normalize(path.join(dist, pathname));
  if (!filePath.startsWith(dist)) {
    res.statusCode = 403;
    res.end("Forbidden");
    return;
  }

  const target = existsSync(filePath) && statSync(filePath).isFile() ? filePath : path.join(dist, "index.html");
  res.statusCode = 200;
  res.setHeader("Content-Type", mime(target));
  res.setHeader("Cache-Control", target.endsWith("index.html") ? "no-store" : "public, max-age=3600");
  createReadStream(target).pipe(res);
}

function mime(file: string): string {
  const ext = path.extname(file).toLowerCase();
  const types: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".wasm": "application/wasm",
    ".task": "application/octet-stream",
    ".woff2": "font/woff2",
  };
  return types[ext] ?? "application/octet-stream";
}
