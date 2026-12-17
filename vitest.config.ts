import { defineConfig } from "vitest/config";

// Tests run without vite.config.ts on purpose: its plugins start the local relay
// (timers, speech engines, task dispatch), which unit tests must never do.
export default defineConfig({
  test: {
    environment: "node",
    include: ["relay/**/*.test.*", "src/**/*.test.*", "scripts/**/*.test.*"],
  },
});
