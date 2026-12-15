// Loads and indexes the JSON config under public/config. Structural validation happens at build
// time (scripts/validate-config.mjs); here we only check what the code relies on at runtime.
import type {
  AppConfig,
  Config,
  L2SearchConfig,
  ToolkitConfig,
  LayerConfig,
  UserDataConfig,
  LayerTreeNode,
  PaletteConfig,
} from "./types";
import type { TourConfig } from "./tour";
import type { NoticesConfig } from "./notices";

export type Fetcher = (url: string) => Promise<unknown>;

export const fetchJson: Fetcher = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url}: HTTP ${res.status}`);
  return res.json();
};

interface LayerFile {
  layers: LayerConfig[];
}

/** baseUrl is where config/ lives, e.g. import.meta.env.BASE_URL. */
export async function loadConfig(baseUrl: string, get: Fetcher = fetchJson): Promise<Config> {
  const root = `${baseUrl.replace(/\/?$/, "/")}config/`;
  const [app, tree, palettes] = (await Promise.all([
    get(`${root}app.json`),
    get(`${root}layertree.json`),
    get(`${root}palettes.json`),
  ])) as [AppConfig, { groups: LayerTreeNode[] }, { palettes: PaletteConfig[] }];
  const files = (await Promise.all(app.layerFiles.map((f) => get(root + f)))) as LayerFile[];
  const l2search = app.l2searchFile ? ((await get(root + app.l2searchFile)) as L2SearchConfig) : undefined;
  const toolkit = app.toolkitFile ? ((await get(root + app.toolkitFile)) as ToolkitConfig) : undefined;
  const userData = app.userDataFile ? ((await get(root + app.userDataFile)) as UserDataConfig) : undefined;
  const tour = app.tourFile ? ((await get(root + app.tourFile)) as TourConfig) : undefined;
  const notices = app.noticesFile ? ((await get(root + app.noticesFile)) as NoticesConfig) : undefined;
  const config = buildConfig(
    app,
    files.flatMap((f) => f.layers),
    tree.groups,
    palettes.palettes,
  );
  return {
    ...config,
    ...(l2search ? { l2search } : {}),
    ...(toolkit ? { toolkit } : {}),
    ...(userData ? { userData } : {}),
    ...(tour ? { tour } : {}),
    ...(notices ? { notices } : {}),
  };
}

export function buildConfig(
  app: AppConfig,
  layerList: LayerConfig[],
  tree: LayerTreeNode[],
  palettes: PaletteConfig[],
): Config {
  const layers = new Map<string, LayerConfig>();
  for (const l of layerList) {
    if (layers.has(l.id)) throw new Error(`Duplicate layer id in config: ${l.id}`);
    layers.set(l.id, l);
  }
  return { app, layers, tree: resolveTree(tree, layerList), palettes };
}

/**
 * Expand each node's `include` into `layers` (explicit ids first, then matches in config order)
 * and drop groups left with no layers, so an empty family doesn't show an empty heading.
 */
export function resolveTree(nodes: LayerTreeNode[], layerList: LayerConfig[]): LayerTreeNode[] {
  const out: LayerTreeNode[] = [];
  for (const n of nodes) {
    const ids = [...(n.layers ?? [])];
    if (n.include) {
      const { group, kind } = n.include;
      for (const l of layerList) {
        if (
          (group === undefined || l.group === group) &&
          (kind === undefined || l.kind === kind) &&
          !ids.includes(l.id)
        ) {
          ids.push(l.id);
        }
      }
    }
    const children = resolveTree(n.children ?? [], layerList);
    if (!ids.length && !children.length) continue;
    const { include: _include, ...rest } = n;
    out.push({ ...rest, layers: ids, children });
  }
  return out;
}

/** Index from legacy portal ids (dataset / radio ids) to layer ids, for old permalinks. */
export function legacyIndex(config: Config): Map<string, string> {
  const m = new Map<string, string>();
  for (const l of config.layers.values()) if (l.legacyId) m.set(l.legacyId, l.id);
  return m;
}

/** True when images from this URL's host may be requested with crossOrigin="anonymous". */
export function isCorsHost(app: AppConfig, url: string): boolean {
  try {
    return app.hosts[new URL(url).host]?.cors === true;
  } catch {
    return false;
  }
}

/** Every layer id referenced by the tree, depth-first, in display order. */
export function treeLayerIds(nodes: LayerTreeNode[]): string[] {
  return nodes.flatMap((n) => [...(n.layers ?? []), ...treeLayerIds(n.children ?? [])]);
}
