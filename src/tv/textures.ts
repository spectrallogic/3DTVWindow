import * as THREE from "three";

export function canvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not create a canvas texture.");
  draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

function shade(hex: number, amount: number): string {
  const r = Math.min(255, Math.max(0, ((hex >> 16) & 255) + amount));
  const g = Math.min(255, Math.max(0, ((hex >> 8) & 255) + amount));
  const b = Math.min(255, Math.max(0, (hex & 255) + amount));
  return `rgb(${r}, ${g}, ${b})`;
}

export function brickTexture(base = 0x8a4b32): THREE.CanvasTexture {
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#c4b09a";
    ctx.fillRect(0, 0, w, h);
    const rows = 9;
    const cols = 5;
    const mortar = 8;
    const brickH = (h - mortar) / rows;
    const brickW = (w - mortar) / cols;
    for (let row = 0; row < rows; row += 1) {
      const offset = row % 2 === 0 ? 0 : brickW / 2;
      for (let col = -1; col < cols + 1; col += 1) {
        const jitter = ((row * 17 + col * 13) % 11) - 5;
        ctx.fillStyle = shade(base, jitter * 4);
        const x = mortar / 2 + col * brickW + offset;
        const y = mortar / 2 + row * brickH;
        ctx.fillRect(x, y, brickW - mortar, brickH - mortar);
        ctx.fillStyle = "rgba(0,0,0,0.08)";
        ctx.fillRect(x, y, brickW - mortar, 3);
      }
    }
  });
}

export function woodTexture(base = 0x6b4128): THREE.CanvasTexture {
  return canvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = shade(base, 0);
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 1) {
      const grain = Math.sin(y * 0.18) * 10 + Math.sin(y * 0.05) * 16;
      ctx.fillStyle = shade(base, grain);
      ctx.fillRect(0, y, w, 1);
    }
    ctx.strokeStyle = "rgba(30,16,8,0.35)";
    ctx.lineWidth = 3;
    for (let plank = 1; plank < 4; plank += 1) {
      const y = (h / 4) * plank;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(40, 22, 10, 0.28)";
    ctx.beginPath();
    ctx.ellipse(140, 90, 18, 10, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(380, 180, 14, 8, -0.2, 0, Math.PI * 2);
    ctx.fill();
  });
}

export function plasterTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#2a211c";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i += 1) {
      const x = (i * 47) % w;
      const y = (i * 91) % h;
      const v = 28 + (i % 18);
      ctx.fillStyle = `rgba(${v + 20}, ${v + 12}, ${v}, 0.35)`;
      ctx.fillRect(x, y, 2, 2);
    }
  });
}

export function barkTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#3a2618";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#1b100b";
    for (let x = 4; x < w; x += 11) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      for (let y = 0; y <= h; y += 12) {
        ctx.lineTo(x + Math.sin(y * 0.08 + x) * 3, y);
      }
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(120, 72, 40, 0.25)";
    for (let i = 0; i < 40; i += 1) {
      ctx.fillRect((i * 37) % w, (i * 61) % h, 14, 4);
    }
  });
}

export function rugTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#6e2430";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#d7a15e";
    ctx.lineWidth = 10;
    ctx.strokeRect(16, 16, w - 32, h - 32);
    ctx.strokeStyle = "#8d3140";
    ctx.lineWidth = 4;
    ctx.strokeRect(34, 34, w - 68, h - 68);
    ctx.fillStyle = "#4e1822";
    ctx.fillRect(w / 2 - 28, h / 2 - 28, 56, 56);
  });
}

export function pictureTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 192, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#f2c98a");
    sky.addColorStop(0.55, "#7eadd4");
    sky.addColorStop(1, "#2f6a3c");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#234c32";
    ctx.beginPath();
    ctx.moveTo(0, h * 0.72);
    ctx.quadraticCurveTo(w * 0.3, h * 0.5, w * 0.55, h * 0.7);
    ctx.quadraticCurveTo(w * 0.8, h * 0.86, w, h * 0.62);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.fill();
    ctx.fillStyle = "rgba(255,244,220,0.9)";
    ctx.beginPath();
    ctx.arc(w * 0.72, h * 0.28, 16, 0, Math.PI * 2);
    ctx.fill();
  });
}

export function softCircleTexture(): THREE.CanvasTexture {
  return canvasTexture(64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.4, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

export function standardMaterial(
  texture: THREE.Texture,
  options: { color?: number; roughness?: number; metalness?: number; repeat?: [number, number] } = {},
): THREE.MeshStandardMaterial {
  const map = texture.clone();
  map.needsUpdate = true;
  if (options.repeat) map.repeat.set(options.repeat[0], options.repeat[1]);
  return new THREE.MeshStandardMaterial({
    map,
    color: options.color ?? 0xffffff,
    roughness: options.roughness ?? 0.86,
    metalness: options.metalness ?? 0,
  });
}
