// Shell defaults from app.json `ui`, with fallbacks for configs that omit it. No DOM here.
import type { AppConfig, ThemeMode } from "./types";

export interface UiSettings {
  /** Drawer panel id open on load, or null for none. */
  defaultPanel: string | null;
  theme: ThemeMode;
  /** Number of day buttons in the date bar's rolling strip: odd, 3 to 15. */
  dateStripDays: number;
}

export const DEFAULT_STRIP_DAYS = 5;
export const MIN_STRIP_DAYS = 3;
export const MAX_STRIP_DAYS = 15;

/** An odd integer in [3, 15]; absent or non-numeric gives 5, an even number drops to the odd one below. */
export function normaliseStripDays(n: unknown): number {
  if (typeof n !== "number" || !Number.isFinite(n)) return DEFAULT_STRIP_DAYS;
  let d = Math.floor(n);
  if (d % 2 === 0) d -= 1;
  return Math.min(MAX_STRIP_DAYS, Math.max(MIN_STRIP_DAYS, d));
}

export function resolveUi(app: Pick<AppConfig, "ui">): UiSettings {
  const ui = app.ui ?? {};
  const theme = ui.theme === "dark" || ui.theme === "light" ? ui.theme : "system";
  return {
    defaultPanel: ui.defaultPanel ?? null,
    theme,
    dateStripDays: normaliseStripDays(ui.dateStrip?.days),
  };
}

/** Value for <html data-theme>: a forced theme, or null so CSS follows prefers-color-scheme. */
export function themeAttribute(theme: ThemeMode): "dark" | "light" | null {
  return theme === "system" ? null : theme;
}
