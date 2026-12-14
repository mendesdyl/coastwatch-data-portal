// Bootstrap: load config, build state, create the map, mount the shell.
import "./theme.css";
import { loadConfig } from "./core/config";
import { resolveUi, themeAttribute } from "./core/ui";
import { createStore } from "./core/store";
import { defaultState } from "./core/initialState";
import { createMap } from "./map/createMap";
import { createStatusBus } from "./services/status";
import { startUrlSync, stateFromUrl } from "./services/urlSync";
import { createSnapshotClient } from "./services/snapshots";
import "./map/sources/index";
import "./ui/cw-app";
import "./ui/panels/index";
import type { CwApp } from "./ui/cw-app";
import type { AppContext } from "./ui/context";

async function start(): Promise<void> {
  const config = await loadConfig(import.meta.env.BASE_URL);
  // Theme: "system" leaves CSS to follow prefers-color-scheme (live); dark/light force one.
  const forced = themeAttribute(resolveUi(config.app).theme);
  if (forced) document.documentElement.dataset.theme = forced;
  const store = createStore(stateFromUrl(window.location.search, defaultState(config), config));
  startUrlSync(store, config);
  const status = createStatusBus();
  const mapEl = document.getElementById("map");
  if (!mapEl) throw new Error("#map element missing");
  const snapshots = createSnapshotClient(import.meta.env.BASE_URL, config.app.snapshotsPath);
  const map = createMap(mapEl, config, store, {
    app: config.app,
    status: (m) => status.push(m),
    clearStatus: (uid) => status.clearFor(uid),
    snapshots,
  });
  const ctx: AppContext = { config, store, map, status, snapshots };
  const app = document.querySelector<CwApp>("cw-app");
  if (app) app.ctx = ctx;
  // Test and debugging hook (read-only use, see e2e/).
  (window as unknown as { __cw: AppContext }).__cw = ctx;
}

start().catch((e: unknown) => {
  console.error(e);
  document.body.insertAdjacentHTML(
    "beforeend",
    `<p role="alert" style="position:fixed;inset:40% 0 auto;text-align:center">The portal failed to start: ${String(
      (e as Error).message ?? e,
    ).replace(/</g, "&lt;")}</p>`,
  );
});
