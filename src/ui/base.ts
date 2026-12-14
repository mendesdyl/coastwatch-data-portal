// Base class for components: holds ctx and re-renders when the state slice it reads changes.
import { LitElement, type PropertyValues } from "lit";
import type { AppState } from "../core/types";
import type { AppContext } from "./context";
import { sharedStyles } from "./styles";

export abstract class CwElement extends LitElement {
  static override properties = { ctx: { attribute: false } };
  static override styles = [sharedStyles];
  declare ctx: AppContext;
  private unsub: (() => void) | null = null;

  /** Override to limit re-renders to a slice of state. Default: any change. */
  protected watches(next: AppState, prev: AppState): boolean {
    return next !== prev;
  }

  protected get state(): AppState {
    return this.ctx.store.get();
  }

  /** Nothing renders until the app context arrives (elements can upgrade before main.ts sets it). */
  protected override shouldUpdate(changed: PropertyValues): boolean {
    return Boolean(this.ctx) && super.shouldUpdate(changed);
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (changed.has("ctx") && this.ctx && this.isConnected) this.subscribe();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.ctx) this.subscribe();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.unsub?.();
    this.unsub = null;
  }

  private subscribe(): void {
    this.unsub?.();
    this.unsub = this.ctx.store.subscribe((n, p) => {
      if (this.watches(n, p)) this.requestUpdate();
    });
  }
}
