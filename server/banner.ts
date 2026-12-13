import { lanIPv4 } from "./cert";

export function printBanner(port: number): void {
  const ips = lanIPv4();
  const hosts = ips.length > 0 ? ips : ["localhost"];
  const lines = [
    "",
    "  3DTVWindow",
    "  Local HTTPS is on so a phone can use its camera.",
    "",
  ];
  for (const host of hosts) {
    lines.push(`  TV     https://${host}:${port}/tv`);
    lines.push(`  Phone  https://${host}:${port}/phone`);
    lines.push("");
  }
  lines.push("  First visit uses a self-signed certificate.");
  lines.push("  Chrome / Edge: Advanced → Proceed to the site (unsafe).");
  lines.push("  Safari: Show Details → visit this website → Visit.");
  lines.push("  Android Chrome: Advanced → Proceed anyway.");
  lines.push("");
  console.log(lines.join("\n"));
}
