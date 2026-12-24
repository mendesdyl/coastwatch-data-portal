// The GetMap address the app itself would send, so a check fails exactly when the map would.
// The app's modules use extensionless imports, which Node can't resolve: a small hook adds ".ts".
import { registerHooks } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SIZE = 64;
const WORLD = "-20037508.34,-20037508.34,20037508.34,20037508.34";

export async function mapUrlBuilder(root, app) {
  registerHooks({
    resolve(specifier, context, next) {
      const bare = /^\.{1,2}\//.test(specifier) && !path.extname(specifier);
      return next(bare && context.parentURL?.includes("/src/") ? `${specifier}.ts` : specifier, context);
    },
  });
  const file = pathToFileURL(path.join(root, "src/map/sources/threddsParams.ts")).href;
  const { datedPart, getMapParams } = await import(file);
  return (layer, date, time) => {
    const dated = datedPart(layer.source, undefined, { date, time });
    if (!dated) return null;
    const inst = { uid: "check", id: layer.id, opacity: 1, visible: true };
    const query = new URLSearchParams({
      SERVICE: "WMS",
      REQUEST: "GetMap",
      ...getMapParams(layer, inst, dated, app),
      CRS: "EPSG:3857",
      BBOX: WORLD,
      WIDTH: String(SIZE),
      HEIGHT: String(SIZE),
    });
    return `${layer.source.base}${dated.path}?${query}`;
  };
}
