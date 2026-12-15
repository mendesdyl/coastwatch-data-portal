import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";
import {
  analyticsEnabled,
  gtmPlugin,
  noindexPlugin,
  readVersion,
  resolveChannel,
  resolveCommit,
} from "./build/gtm.ts";

// BASE_PATH is set by the GitHub Pages workflow ("/<repo>/" for the release, "/<repo>/next/" for the preview);
// local dev serves from "/". APP_CHANNEL is "release" | "next" (set by the workflow); anything else is "dev".
const channel = resolveChannel(process.env.APP_CHANNEL);
const app = JSON.parse(readFileSync("public/config/app.json", "utf8")) as {
  analytics?: { gtmId: string | null };
};

export default defineConfig({
  base: process.env.BASE_PATH ?? "/",
  define: {
    __APP_VERSION__: JSON.stringify(readVersion()),
    __APP_COMMIT__: JSON.stringify(resolveCommit(process.env)),
    __APP_CHANNEL__: JSON.stringify(channel),
  },
  plugins: [
    gtmPlugin({ gtmId: app.analytics?.gtmId ?? null, enabled: analyticsEnabled(channel, process.env) }),
    noindexPlugin(channel === "next"),
  ],
  build: { target: "es2022", sourcemap: true, chunkSizeWarningLimit: 900 },
  test: {
    include: ["src/**/*.test.ts", "scripts/**/*.test.mjs", "relay/**/*.test.ts", "build/**/*.test.ts"],
    environment: "node",
  },
});
