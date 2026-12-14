// Shell defaults from app.json `ui`, with fallbacks for configs that omit it. No DOM here.
import type { AppConfig, ThemeMode } from "./types";

export interface UiSettings {
  /** Drawer panel id open on load, or null for none. */
  defaultPanel: string | null;
  theme: ThemeMode;
}

export function resolveUi(app: Pick<AppConfig, "ui">): UiSettings {
  const ui = app.ui ?? {};
  const theme = ui.theme === "dark" || ui.theme === "light" ? ui.theme : "system";
  return { defaultPanel: ui.defaultPanel ?? null, theme };
}

/** Value for <html data-theme>: a forced theme, or null so CSS follows prefers-color-scheme. */
export function themeAttribute(theme: ThemeMode): "dark" | "light" | null {
  return theme === "system" ? null : theme;
}
