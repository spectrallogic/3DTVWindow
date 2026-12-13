import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import path from "node:path";
import selfsigned from "selfsigned";

export interface LocalCert {
  key: string;
  cert: string;
  ips: string[];
}

const certDir = path.join(process.cwd(), "certs");

export function lanIPv4(): string[] {
  const ips: string[] = [];
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.internal) continue;
      const family = entry.family as string | number;
      if (family === "IPv4" || family === 4) ips.push(entry.address);
    }
  }
  return ips;
}

/** Self-signed cert covering localhost and the current LAN addresses. */
export function getOrCreateCert(): LocalCert {
  const ips = lanIPv4();
  mkdirSync(certDir, { recursive: true });
  const keyPath = path.join(certDir, "dev-key.pem");
  const certPath = path.join(certDir, "dev-cert.pem");
  const metaPath = path.join(certDir, "meta.json");
  const signature = JSON.stringify(ips);

  if (existsSync(keyPath) && existsSync(certPath) && existsSync(metaPath)) {
    try {
      const meta = JSON.parse(readFileSync(metaPath, "utf8")) as { ips?: string };
      if (meta.ips === signature) {
        return {
          key: readFileSync(keyPath, "utf8"),
          cert: readFileSync(certPath, "utf8"),
          ips,
        };
      }
    } catch {
      // Regenerate if the cache is unreadable.
    }
  }

  const altNames: Array<{ type: number; value?: string; ip?: string }> = [
    { type: 2, value: "localhost" },
    { type: 7, ip: "127.0.0.1" },
  ];
  for (const ip of ips) altNames.push({ type: 7, ip });

  const generated = selfsigned.generate([{ name: "commonName", value: "3DTVWindow" }], {
    days: 825,
    keySize: 2048,
    algorithm: "sha256",
    extensions: [
      { name: "basicConstraints", cA: false },
      { name: "keyUsage", digitalSignature: true, keyEncipherment: true },
      { name: "extKeyUsage", serverAuth: true },
      { name: "subjectAltName", altNames },
    ],
  });

  writeFileSync(keyPath, generated.private);
  writeFileSync(certPath, generated.cert);
  writeFileSync(metaPath, JSON.stringify({ ips: signature }));
  return { key: generated.private, cert: generated.cert, ips };
}
