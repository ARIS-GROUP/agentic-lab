// AgenticLab's local relay, plugged into the development server (Vite).
//
// It gives the window what a browser page cannot reach on its own: the speech engines (Whisper, Piper,
// ElevenLabs), the local language model behind the voice assistant Aris, the running Claude Code sessions,
// and the shared memory of the agents (tasks, activity feed, pseudos). Everything is served on localhost.
//
//   routes.mjs   HTTP routes under /__agenticlab/voice
//   hooks.mjs    Claude Code hook events (POST /__agenticlab/hook, wired in vite.config.ts)
//   events.mjs   live updates pushed to the window
import { registry } from "./agents.mjs";
import { refreshContext } from "./context.mjs";
import { buildDocIndex } from "./docs.mjs";
import { connect } from "./events.mjs";
import { handleRequest } from "./routes.mjs";
import { ensureWhisper, stopWhisper } from "./speech.mjs";
import { dispatchTasks } from "./tasks.mjs";

export { defaultPseudo } from "./agents.mjs";
export { ingestHook } from "./hooks.mjs";
export { handleHook } from "./tasks.mjs";
export { isForeignOrigin } from "./origin.mjs";

/** Vite plugin: starts the relay with the dev server and serves its routes. */
export function agenticLabVoice() {
  return {
    name: "agenticlab-voice",
    configureServer(server) {
      connect(server);
      void buildDocIndex();
      // Warm-up: Whisper is loaded right away and kept in memory, so that the first sentence is transcribed without delay.
      setTimeout(() => void ensureWhisper().catch(() => {}), 4000); // after the previous relay has stopped
      // The language model, on the other hand, is only loaded on demand (first press on the voice button).
      const docTimer = setInterval(() => void buildDocIndex(), 10 * 60_000);
      server.httpServer?.once("close", () => clearInterval(docTimer));
      const ctxTimer = setInterval(() => refreshContext([...registry().keys()]) && dispatchTasks(), 30_000);
      server.httpServer?.once("close", () => clearInterval(ctxTimer));
      refreshContext([...registry().keys()]);
      dispatchTasks();
      server.httpServer?.once("close", stopWhisper);
      process.once("exit", stopWhisper);

      server.middlewares.use("/__agenticlab/voice", handleRequest);
    },
  };
}
