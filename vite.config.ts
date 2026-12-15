import { defineConfig } from "vitest/config";

// BASE_PATH is set by the GitHub Pages workflow to "/<repo>/"; local dev serves from "/".
export default defineConfig({
  base: process.env.BASE_PATH ?? "/",
  build: { target: "es2022", sourcemap: true, chunkSizeWarningLimit: 900 },
  test: {
    include: ["src/**/*.test.ts", "scripts/**/*.test.mjs", "relay/**/*.test.ts"],
    environment: "node",
  },
});
