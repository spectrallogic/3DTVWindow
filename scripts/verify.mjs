import fs from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";

const base = process.env.TV_URL ?? "https://127.0.0.1:8443";
const outDir = process.env.SHOT_DIR ?? "/opt/cursor/artifacts";
fs.mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
  headless: true,
  acceptInsecureCerts: true,
  args: [
    "--ignore-certificate-errors",
    "--allow-insecure-localhost",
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
  const tv = await browser.newPage();
  const tvErrors = [];
  tv.on("pageerror", (error) => tvErrors.push(String(error)));
  tv.on("console", (message) => {
    if (message.type() === "error") tvErrors.push(message.text());
  });
  await tv.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1 });
  await tv.goto(`${base}/tv`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await tv.waitForFunction(() => window.__3dtv && window.__3dtv.ready, { timeout: 30000 });
  await tv.evaluate(() => window.__3dtv.setOverlay(false));
  await settle(tv);

  const hillsLeft = await shoot(tv, "hills", { x: -0.34, y: 0.08, z: 1.35 }, "hills-eye-left.png");
  const hillsRight = await shoot(tv, "hills", { x: 0.38, y: -0.16, z: 1.15 }, "hills-eye-right.png");
  assertDifferent("hills", hillsLeft, hillsRight);

  const fireLeft = await shoot(tv, "fireplace", { x: -0.32, y: 0.1, z: 1.4 }, "fireplace-eye-left.png");
  const fireRight = await shoot(tv, "fireplace", { x: 0.36, y: -0.18, z: 1.1 }, "fireplace-eye-right.png");
  assertDifferent("fireplace", fireLeft, fireRight);

  await tv.evaluate(() => window.__3dtv.setEnvironment("splat"));
  await settle(tv, 1500);
  await tv.screenshot({ path: path.join(outDir, "splat-garden.png") });

  if (tvErrors.length) failures.push(`TV console errors:\n${tvErrors.join("\n")}`);

  const phone = await browser.newPage();
  const phoneErrors = [];
  phone.on("pageerror", (error) => phoneErrors.push(String(error)));
  phone.on("console", (message) => {
    const text = message.text();
    if (message.type() !== "error") return;
    if (text.startsWith("INFO:") || text.includes("XNNPACK")) return;
    phoneErrors.push(text);
  });
  await phone.setViewport({ width: 420, height: 900, deviceScaleFactor: 1 });
  await phone.goto(`${base}/phone`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await phone.waitForSelector("h1", { timeout: 15000 });
  const heading = await phone.$eval("h1", (node) => node.textContent);
  if (!heading?.includes("Phone")) failures.push(`Unexpected phone heading: ${heading}`);
  await phone.screenshot({ path: path.join(outDir, "phone.png") });
  await new Promise((resolve) => setTimeout(resolve, 1500));
  if (phoneErrors.length) failures.push(`Phone console errors:\n${phoneErrors.join("\n")}`);

  const home = await browser.newPage();
  await home.goto(`${base}/`, { waitUntil: "domcontentloaded", timeout: 30000 });
  const homeText = await home.$eval("h1", (node) => node.textContent);
  if (!homeText?.includes("3DTVWindow")) failures.push("Home page did not render.");
} finally {
  await browser.close();
}

if (failures.length) {
  console.error(failures.join("\n\n"));
  process.exit(1);
}
console.log("Verified /tv, /phone, and parallax screenshots.");

async function shoot(page, environment, eye, filename) {
  await page.evaluate(
    (id, position) => {
      window.__3dtv.setEnvironment(id);
      window.__3dtv.setEye(position.x, position.y, position.z);
      window.__3dtv.setOverlay(false);
      window.__3dtv.setFrame(true);
    },
    environment,
    eye,
  );
  await settle(page, environment === "hills" ? 700 : 500);
  const file = path.join(outDir, filename);
  await page.screenshot({ path: file });
  const samples = await page.evaluate(() => window.__3dtv.samplePixels());
  return samples;
}

async function settle(page, ms = 400) {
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

function assertDifferent(name, left, right) {
  let delta = 0;
  for (let i = 0; i < left.length; i += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      delta += Math.abs((left[i]?.rgba[channel] ?? 0) - (right[i]?.rgba[channel] ?? 0));
    }
  }
  console.log(`${name} pixel delta ${delta}`);
  if (delta < 30) failures.push(`${name} eye positions look the same (delta ${delta}).`);
}
