// A count badge on a drawer rail button. The shell (cw-app) renders the rail and has no badge
// slot, so this decorates the button from outside and re-applies itself when the shell re-renders.
// Idempotent, so the observer it installs never loops.

export function watchRailBadge(
  panelId: string,
  label: string,
  count: () => number,
  subscribe: (fn: () => void) => () => void,
): void {
  let root: ShadowRoot | null = null;
  const apply = () => {
    const btn = root?.querySelector<HTMLElement>(`[data-panel="${panelId}"]`);
    if (!btn) return;
    const n = count();
    let badge = btn.querySelector<HTMLElement>(".cw-rail-badge");
    if (n === 0) {
      badge?.remove();
    } else {
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "cw-rail-badge";
        badge.setAttribute("aria-hidden", "true");
        badge.style.cssText =
          "position:absolute;inset-block-start:2px;inset-inline-end:2px;min-inline-size:16px;block-size:16px;" +
          "padding:0 4px;box-sizing:border-box;border-radius:8px;display:grid;place-items:center;" +
          "font:700 10px/16px system-ui,sans-serif;background:var(--cw-accent);color:var(--cw-on-accent);" +
          "pointer-events:none";
        btn.append(badge);
      }
      if (badge.textContent !== String(n)) badge.textContent = String(n);
    }
    if (btn.style.position !== "relative") btn.style.position = "relative";
    const name = n ? `${label}, ${n} item${n === 1 ? "" : "s"}` : label;
    if (btn.getAttribute("aria-label") !== name) btn.setAttribute("aria-label", name);
  };
  subscribe(apply);
  // The shell's shadow root exists once <cw-app> has connected; wait for it, then watch it.
  let tries = 0;
  const find = () => {
    root = document.querySelector("cw-app")?.shadowRoot ?? null;
    if (!root) {
      if (tries++ < 200) requestAnimationFrame(find);
      return;
    }
    new MutationObserver(apply).observe(root, { childList: true, subtree: true });
    apply();
  };
  find();
}
