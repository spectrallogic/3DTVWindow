import { cpSync, createWriteStream, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";

const root = process.cwd();
const wasmSrc = path.join(root, "node_modules/@mediapipe/tasks-vision/wasm");
const wasmDest = path.join(root, "public/mediapipe/wasm");
const modelDest = path.join(root, "public/models/face_landmarker.task");
const modelUrl =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

if (!existsSync(wasmSrc)) {
  console.warn("MediaPipe wasm was not found. Run npm install before starting the phone tracker.");
} else {
  mkdirSync(wasmDest, { recursive: true });
  cpSync(wasmSrc, wasmDest, { recursive: true });
}

if (!existsSync(modelDest)) {
  mkdirSync(path.dirname(modelDest), { recursive: true });
  try {
    const response = await fetch(modelUrl);
    if (!response.ok || !response.body) {
      throw new Error(`Model download failed (${response.status})`);
    }
    await pipeline(response.body, createWriteStream(modelDest));
    console.log("Saved MediaPipe face landmarker model.");
  } catch (error) {
    console.warn(
      `Could not download the face landmarker model. The phone page will explain how to retry. ${error instanceof Error ? error.message : ""}`,
    );
  }
}
