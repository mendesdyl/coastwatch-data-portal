// Shared state and helpers for the data-access UI (ERDDAP link, download menu, cart, extent setting):
// the cart (sessionStorage), the download-extent setting, and the glue to the map. One instance
// per page, like the original's globals.
import type { Extent4326, IsoDate, LayerConfig, LayerInstance } from "../../core/types";
import { CART_KEY, createCart, type CartItem, type CartStorage } from "../../services/cart";
import {
  defaultLink,
  downloadLinks,
  type DataLink,
  type DataMethod,
  type DataRequest,
} from "../../services/dataAccess";
import { createDownloadSettings, resolveExtent } from "../../services/downloadSettings";
import { extentTools } from "../../map/extentTools";
import type { AppContext } from "../context";

function sessionStore(): CartStorage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null; // blocked (private mode, sandboxed frame): the cart lives in memory
  }
}

export const cart = createCart(sessionStore(), CART_KEY);
export const downloadSettings = createDownloadSettings();

const bound = new WeakSet<object>();
/** Draw the rectangle on the map while one is set. Safe to call from every component that needs it. */
export function bindExtentOverlay(ctx: AppContext): void {
  if (bound.has(ctx.map)) return;
  bound.add(ctx.map);
  const tools = extentTools(ctx.map);
  const sync = () => tools.show(downloadSettings.get().box);
  downloadSettings.subscribe(sync);
  sync();
}

/** What the date bar selects for this layer instance (a study layer pinned to a date is one date). */
export function requestFor(
  ctx: AppContext,
  inst: LayerInstance,
  dateEnd: IsoDate | null = null,
): DataRequest {
  const s = ctx.store.get();
  return {
    date: inst.date ?? s.date,
    time: s.time,
    dateEnd: inst.date ? null : dateEnd,
  };
}

/** The extent the current setting selects (global, the visible map area, or the drawn box). */
export function currentExtent(ctx: AppContext): Extent4326 {
  return resolveExtent(downloadSettings.get(), extentTools(ctx.map).viewExtent());
}

const SHORT: Record<DataMethod, string> = {
  fileserver: "full file",
  ncss: "NCSS subset",
  erddap: "ERDDAP subset",
};

export function itemFor(cfg: LayerConfig, req: DataRequest, link: DataLink): CartItem {
  const when = req.dateEnd && link.method === "erddap" ? `${req.date} to ${req.dateEnd}` : req.date;
  return {
    url: link.url,
    filename: link.filename,
    label: `${cfg.title}, ${when}, ${SHORT[link.method]}`,
    title: cfg.title,
    detail: `${when}, ${SHORT[link.method]}`,
    method: link.method,
  };
}

/** Add the link the original would (whole file for global, NCSS for view/box). Returns a message. */
export function addDefaultToCart(ctx: AppContext, inst: LayerInstance, cfg: LayerConfig): string {
  const req = requestFor(ctx, inst);
  const link = defaultLink(cfg, req, downloadSettings.get().mode, currentExtent(ctx));
  if (!link) return `No download is available for ${cfg.title} on ${req.date}.`;
  return addToCart(cfg, req, link);
}

export function addToCart(cfg: LayerConfig, req: DataRequest, link: DataLink): string {
  const added = cart.add(itemFor(cfg, req, link));
  const n = cart.list().length;
  const what = `${cfg.title}, ${req.date}`;
  return added ? `Added to cart: ${what} (${n} item${n === 1 ? "" : "s"})` : `Already in the cart: ${what}`;
}

/**
 * Start a download the way the original does: a hidden anchor with `download` and a new tab. The
 * hosts aren't CORS-enabled, so there is no fetch; the browser navigates and the server's
 * Content-Disposition does the rest.
 */
export function triggerDownload(url: string, filename: string): void {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.target = "_blank";
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Links offered for a layer instance right now (for the menu). */
export function linksFor(
  ctx: AppContext,
  inst: LayerInstance,
  cfg: LayerConfig,
  dateEnd: IsoDate | null = null,
): DataLink[] {
  return downloadLinks(cfg, requestFor(ctx, inst, dateEnd), currentExtent(ctx));
}

/**
 * On phones the drawer covers the whole map, so drawing needs it closed. Returns a function that
 * reopens whichever panel was open. A no-op on larger screens.
 */
export function hideDrawerForDrawing(): () => void {
  if (!window.matchMedia?.("(max-width: 640px)").matches) return () => {};
  const app = document.querySelector("cw-app");
  const id = app?.shadowRoot?.querySelector<HTMLElement>('[data-panel][aria-expanded="true"]')?.dataset[
    "panel"
  ];
  if (!id) return () => {};
  const send = (panel: string | null) =>
    app?.dispatchEvent(new CustomEvent("cw-open-panel", { detail: { id: panel } }));
  send(null);
  return () => send(id);
}
