import { defineConfig } from "vitest/config";

// FLAG POP dev server.
export default defineConfig({
  base: "./",
  server: { host: true, port: 3000 },
  preview: { host: true, port: 3000 },
  test: {
    // Full-match sims take a few seconds locally and can exceed Vitest's 5s default on a busy Actions runner.
    testTimeout: 30_000,
    // Lets the event loop turn between tests (see the file).
    setupFiles: ["src/test-setup.ts"],
  },
});
