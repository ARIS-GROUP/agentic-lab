import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// @ts-expect-error plain JavaScript module, no type declarations
import { agenticLabVoice, ingestHook, isForeignOrigin } from "./relay/index.mjs";
// @ts-expect-error type error without @types/node package
import process from "node:process";
const host = process.env.TAURI_DEV_HOST;
// The dev server port; the Tauri window (devUrl) and the Claude Code hooks expect the default.
const port = Number(process.env.AGENTICLAB_PORT) || 1440;

/**
 * Receives Claude Code hook events (POST /__agenticlab/hook), hands them to the local relay
 * (activity feed, tasks, pseudos) and forwards the messages to the window. Local only.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function agenticLabHooks(): any {
  return {
    name: "agenticlab-hooks",
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    configureServer(server: any) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      server.middlewares.use("/__agenticlab/hook", (req: any, res: any) => {
        res.setHeader("Content-Type", "application/json");
        if (isForeignOrigin(req.headers, port)) return ((res.statusCode = 403), res.end("{}"));
        if (req.method !== "POST") return res.end("{}");
        let body = "";
        req.on("data", (c: unknown) => {
          body += c;
          if (body.length > 512_000) req.destroy();
        });
        req.on("end", () => {
          let out = {};
          try {
            const { msg, response } = ingestHook(JSON.parse(body));
            out = response ?? {};
            if (msg) server.ws.send({ type: "custom", event: "agenticlab:hook", data: msg });
          } catch {
            /* unreadable body: ignored */
          }
          res.end(JSON.stringify(out)); // empty = the hook changes nothing; when a session starts: its context
        });
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig(() => ({
  plugins: [react(), agenticLabHooks(), agenticLabVoice()],

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
