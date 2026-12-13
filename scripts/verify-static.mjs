import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import puppeteer from "puppeteer-core";

const dist = path.resolve(process.cwd(), "dist");
const prefix = "/3DTVWindow";
const outDir = process.env.SHOT_DIR ?? "/opt/cursor/artifacts";
fs.mkdirSync(outDir, { recursive: true });

if (!fs.existsSync(path.join(dist, "index.html"))) {
  console.error("Build dist/ first with npm run build.");
  process.exit(1);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  let pathname = decodeURIComponent(url.pathname);
  if (!pathname.startsWith(prefix)) {
    res.statusCode = 404;
    res.end("not found");
    return;
  }
  let rel = pathname.slice(prefix.length) || "/";
  if (rel === "/" || rel === "") rel = "/index.html";
  const filePath = path.normalize(path.join(dist, rel));
  if (!filePath.startsWith(dist) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.statusCode = 404;
    res.end("not found");
    return;
  }
  res.statusCode = 200;
  res.setHeader("Content-Type", mime(filePath));
  fs.createReadStream(filePath).pipe(res);
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
const port = typeof address === "object" && address ? address.port : 0;
const pageUrl = `http://127.0.0.1:${port}${prefix}/`;

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
  headless: true,
  args: [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--enable-unsafe-swiftshader",
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    "--no-sandbox",
    "--disable-dev-shm-usage",
  ],
});

const failures = [];
try {
  const page = await browser.newPage();
  const errors = [];
  const missing = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    const text = message.text();
    if (message.type() !== "error") return;
    if (text.startsWith("INFO:") || text.includes("XNNPACK")) return;
    errors.push(text);
  });
  page.on("response", (response) => {
    if (response.status() >= 400) missing.push(`${response.status()} ${response.url()}`);
  });
  page.on("requestfailed", (request) => missing.push(`failed ${request.url()}`));

  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  await page.goto(pageUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForFunction(() => window.__3dtv && window.__3dtv.ready && window.__3dtv.mode === "mirror", {
    timeout: 30000,
  });
  const label = await page.$eval("#start-window", (node) => node.textContent?.trim());
  if (label !== "Start Virtual Window") failures.push(`Unexpected start button: ${label}`);

  await page.evaluate(() => window.__3dtv.setEye(-0.32, 0.08, 1.35));
  await settle(page, 500);
  const left = await page.evaluate(() => window.__3dtv.samplePixels());
  await page.evaluate(() => window.__3dtv.setEye(0.36, -0.14, 1.15));
  await settle(page, 500);
  const right = await page.evaluate(() => window.__3dtv.samplePixels());
  const delta = pixelDelta(left, right);
  console.log(`mirror pixel delta ${delta}`);
  if (delta < 30) failures.push(`Mirror parallax did not change the picture (delta ${delta}).`);

  await page.click("#start-window");
  await settle(page, 2500);
  await page.evaluate(() => window.__3dtv.setOverlay(false));
  await page.screenshot({ path: path.join(outDir, "mirror-hills.png") });
  const wasm = await page.evaluate(async (base) => {
    const wasmUrl = new URL("mediapipe/wasm/vision_wasm_internal.wasm", base).href;
    const modelUrl = new URL("models/face_landmarker.task", base).href;
    const [wasmResponse, modelResponse] = await Promise.all([fetch(wasmUrl), fetch(modelUrl)]);
    return { wasm: wasmResponse.status, model: modelResponse.status, wasmUrl, modelUrl };
  }, pageUrl);
  if (wasm.wasm !== 200) failures.push(`WASM ${wasm.wasm} ${wasm.wasmUrl}`);
  if (wasm.model !== 200) failures.push(`Model ${wasm.model} ${wasm.modelUrl}`);

  if (missing.length) failures.push(`Missing files:\n${missing.join("\n")}`);
  if (errors.length) failures.push(`Console errors:\n${errors.join("\n")}`);
} finally {
  await browser.close();
  server.close();
}

if (failures.length) {
  console.error(failures.join("\n\n"));
  process.exit(1);
}
console.log(`Mirror Mode loaded at ${pageUrl} with no console errors and no 404s.`);

function pixelDelta(left, right) {
  let delta = 0;
  for (let i = 0; i < left.length; i += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      delta += Math.abs((left[i]?.rgba[channel] ?? 0) - (right[i]?.rgba[channel] ?? 0));
    }
  }
  return delta;
}

async function settle(page, ms) {
  await page.evaluate(
    (duration) =>
      new Promise((resolve) => {
        const start = performance.now();
        const step = (now) => {
          if (now - start > duration) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    ms,
  );
}

function mime(file) {
  const ext = path.extname(file).toLowerCase();
  const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".wasm": "application/wasm",
    ".task": "application/octet-stream",
  };
  return types[ext] ?? "application/octet-stream";
}
