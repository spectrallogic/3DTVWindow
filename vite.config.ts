import type { Server as HttpsServer } from "node:https";
import { defineConfig, type Plugin } from "vite";
import { printBanner } from "./server/banner";
import { getOrCreateCert } from "./server/cert";
import { attachWindowServer } from "./server/relay";

const tls = getOrCreateCert();

function windowServer(): Plugin {
  return {
    name: "3dtvwindow-server",
    configureServer(server) {
      if (!server.httpServer) return;
      const handle = attachWindowServer({ httpServer: server.httpServer as HttpsServer });
      server.middlewares.use((req, res, next) => {
        if (handle(req, res)) return;
        next();
      });
      server.httpServer.once("listening", () => {
        const address = server.httpServer?.address();
        const port = typeof address === "object" && address ? address.port : 8443;
        printBanner(port);
      });
    },
    configurePreviewServer(server) {
      if (!server.httpServer) return;
      const handle = attachWindowServer({ httpServer: server.httpServer as HttpsServer });
      server.middlewares.use((req, res, next) => {
        if (handle(req, res)) return;
        next();
      });
      server.httpServer.once("listening", () => {
        const address = server.httpServer?.address();
        const port = typeof address === "object" && address ? address.port : 8443;
        printBanner(port);
      });
    },
  };
}

export default defineConfig(({ command }) => ({
  base: process.env.VITE_BASE_PATH || (command === "build" ? "./" : "/"),
  plugins: [windowServer()],
  server: {
    host: "0.0.0.0",
    port: 8443,
    strictPort: false,
    allowedHosts: true,
    https: { key: tls.key, cert: tls.cert },
  },
  preview: {
    host: "0.0.0.0",
    port: 8443,
    strictPort: false,
    allowedHosts: true,
    https: { key: tls.key, cert: tls.cert },
  },
  build: {
    target: "es2022",
    sourcemap: false,
  },
}));
