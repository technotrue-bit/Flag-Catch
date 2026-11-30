import { defineConfig } from "vite";

// FLAG POP dev server.
export default defineConfig({
  base: "./",
  server: { host: true, port: 3000 },
  preview: { host: true, port: 3000 },
});
