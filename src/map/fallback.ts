// When to move a layer on to its next service (pure: no OpenLayers, no DOM). layerSync draws what a
// ChainRun asks for and feeds it what the current handle reports. See "Fallback services" in CLAUDE.md.
import { chainLength, covers, nextIndex, primaryIndex } from "../core/sourceChain";
import type { FallbackPolicy, IsoDate, LayerConfig } from "../core/types";
import type { SourceStatus } from "../services/activeSources";
import type { StatusMessage, TileHealth } from "./registry";

export const DEFAULT_FAILURES = 3;
export const DEFAULT_TIMEOUT_MS = 15_000;
/** How long a layer keeps skipping its own source before asking it again. */
export const PRIMARY_RETRY_MS = 5 * 60_000;

/** How a layer's own source gave up: it answered that it has nothing, or it did not answer in time. */
export type Failure = "refused" | "silent";

interface LayerMemory {
  /** Dates on which the first-asked service gave up, with no success since. */
  failed: Map<IsoDate, Failure>;
  failedAt: number;
  lastWorked: number | null;
  /** Chain positions the user has already been told about. */
  told: Set<number>;
}

/**
 * What this session has learnt about each layer's services. `primary` is the chain position asked first
 * (0, the layer's own source, unless the user chose another order): each has its own memory, so that one
 * service's failures say nothing about another's.
 */
export interface FallbackMemory {
  /** Where to start for a date; a newly added layer always asks its first service. */
  startIndex(cfg: LayerConfig, date: IsoDate, added: boolean, primary?: number): number;
  primaryFailed(id: string, date: IsoDate, how: Failure, primary?: number): void;
  worked(id: string, index: number, primary?: number): void;
  /** True the first time only: a switch is announced once, not for every date. */
  announce(id: string, index: number, primary?: number): boolean;
  /** The user chose this service on purpose: ask it, whatever happened before. */
  forget(id: string, primary: number): void;
}

/**
 * Whether asking the first service for `date` would be wasted. It comes first, so only when it already
 * gave up on this date, when it left two dates unanswered (it is down), or when it refused two earlier
 * dates: files appear in date order, so a later one is missing too, but an older one may well exist.
 */
function skipPrimary(failed: ReadonlyMap<IsoDate, Failure>, date: IsoDate): boolean {
  if (failed.has(date)) return true;
  const dates = [...failed];
  return (
    dates.filter(([, how]) => how === "silent").length >= 2 || dates.filter(([d]) => d < date).length >= 2
  );
}

export function createFallbackMemory(now: () => number = () => Date.now()): FallbackMemory {
  const layers = new Map<string, LayerMemory>();
  const key = (id: string, primary: number) => `${id} ${primary}`;
  const of = (id: string, primary: number): LayerMemory => {
    let m = layers.get(key(id, primary));
    if (!m)
      layers.set(
        key(id, primary),
        (m = { failed: new Map(), failedAt: 0, lastWorked: null, told: new Set() }),
      );
    return m;
  };
  return {
    startIndex(cfg, date, added, primary = 0) {
      const m = of(cfg.id, primary);
      if (added || m.lastWorked === null || !skipPrimary(m.failed, date)) return primary;
      if (now() - m.failedAt >= PRIMARY_RETRY_MS) return primary;
      return covers(cfg, m.lastWorked, date) ? m.lastWorked : primary;
    },
    primaryFailed(id, date, how, primary = 0) {
      const m = of(id, primary);
      m.failed.set(date, how);
      m.failedAt = now();
    },
    worked(id, index, primary = 0) {
      const m = of(id, primary);
      if (index === primary) {
        m.failed.clear();
        m.lastWorked = null;
      } else m.lastWorked = index;
    },
    announce(id, index, primary = 0) {
      const m = of(id, primary);
      if (m.told.has(index)) return false;
      m.told.add(index);
      return true;
    },
    forget(id, primary) {
      layers.delete(key(id, primary));
    },
  };
}

/** What one handle reports. Once the run has moved past that handle, its reports are ignored. */
export interface Report {
  alive(): boolean;
  /** True while every service has failed: the handle's messages and clears are withheld. */
  muted(): boolean;
  health(result: TileHealth): void;
  /** Returns true when the message should reach the status bar. */
  status(msg: StatusMessage): boolean;
  /** The handle has nothing pending (it cleared its status). */
  idle(): void;
}

export interface ChainHooks {
  /** Replace what is drawn with the service at `index`. Throws when it can't be built. */
  draw(index: number, report: Report): void;
  state(index: number, status: SourceStatus): void;
  /** A service other than the first asked (`run.primary`) answered for the first time for this layer. */
  switched(index: number): void;
  /** Nothing has data. `noData` is the last such message a service sent, if any. */
  exhausted(noData: StatusMessage | null, error: Error | null): void;
  /** Remove the "no data" notice: the date changed, or the first service answered after all. */
  cleared(): void;
}

export interface ChainOptions {
  cfg: LayerConfig;
  memory: FallbackMemory;
  policy?: FallbackPolicy | undefined;
  date: IsoDate;
  visible: boolean;
  /** The service at `index` is known to miss this day (it may answer with another one). */
  lacks?: ((cfg: LayerConfig, index: number, date: IsoDate) => boolean) | undefined;
  /** Chain positions in the order to try them (core chainOrder); config order when absent. */
  order?: readonly number[] | undefined;
  hooks: ChainHooks;
}

export class ChainRun {
  index = 0;
  status: SourceStatus = "trying";
  /** The position asked first for the current date and order. */
  primary = 0;
  private order: readonly number[];
  private date: IsoDate;
  private visible: boolean;
  /** Tiles answered and refused since the last date, style or source change. */
  private ok = 0;
  private fail = 0;
  /** True while tiles are being waited for. */
  private pending = false;
  private tried = new Set<number>();
  private noData: StatusMessage | null = null;
  private error: Error | null = null;
  private generation = 0;
  private building = false;
  private giveUp = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly o: ChainOptions) {
    this.date = o.date;
    this.visible = o.visible;
    this.order = o.order ?? Array.from({ length: chainLength(o.cfg) }, (_, i) => i);
  }

  /** Draw for the first time. */
  start(): void {
    this.go(this.startIndex(true));
  }

  /**
   * The date or time changed: begin the chain again. True when that replaced the handle; false when
   * the caller should update the current one.
   */
  changeDate(date: IsoDate): boolean {
    if (this.status === "failed") this.o.hooks.cleared();
    this.date = date;
    this.tried.clear();
    this.noData = this.error = null;
    const next = this.startIndex(false);
    if (next !== this.index) {
      this.go(next);
      return true;
    }
    this.resetCounts();
    this.setStatus("trying");
    return false;
  }

  /**
   * The user chose another order (a provider, or fastest first): ask the new first service again, even
   * if it failed a moment ago. `force`: a provider was picked on purpose, so ask it even when that leaves
   * the order as it was (NOAA chosen while a stand-in draws for it). True when that replaced the handle; false when what is drawn already is
   * that service (or the order is unchanged) and the caller should update it.
   */
  reorder(order: readonly number[], date: IsoDate = this.date, force = false): boolean {
    if (!force && order.join() === this.order.join())
      return date === this.date ? false : this.changeDate(date);
    this.order = order;
    const sameDay = date === this.date;
    const failed = this.status === "failed";
    if (failed) this.o.hooks.cleared();
    this.date = date;
    this.tried.clear();
    this.noData = this.error = null;
    this.primary = this.firstChoice();
    this.o.memory.forget(this.o.cfg.id, this.primary);
    if (failed || this.index !== this.primary) {
      this.go(this.primary);
      return true;
    }
    if (!sameDay) {
      this.resetCounts();
      this.setStatus("trying");
    }
    return false;
  }

  /** Palette, range, scale or crop changed: the chain position stays, the counting starts again. */
  restyle(): void {
    if (this.status !== "failed") this.resetCounts();
  }

  setVisible(visible: boolean): void {
    if (visible === this.visible) return;
    this.visible = visible;
    if (visible) this.arm();
    else this.disarm();
  }

  dispose(): void {
    this.generation++;
    this.disarm();
  }

  private firstChoice(): number {
    return primaryIndex(this.o.cfg, this.order, this.date, (i) => this.lacks(i));
  }

  private startIndex(added: boolean): number {
    this.primary = this.firstChoice();
    const i = this.o.memory.startIndex(this.o.cfg, this.date, added, this.primary);
    return i !== this.primary && this.lacks(i) ? this.primary : i;
  }

  private lacks(index: number): boolean {
    return this.o.lacks?.(this.o.cfg, index, this.date) ?? false;
  }

  private resetCounts(): void {
    this.ok = this.fail = 0;
    this.pending = false;
    this.disarm();
  }

  private setStatus(status: SourceStatus): void {
    this.status = status;
    this.o.hooks.state(this.index, status);
  }

  private arm(): void {
    if (this.timer !== null || !this.visible || !this.pending || this.ok > 0 || this.status === "failed")
      return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.moveOn("silent");
    }, this.o.policy?.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  }

  private disarm(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private report(): Report {
    const generation = this.generation;
    const alive = () => generation === this.generation;
    return {
      alive,
      muted: () => this.status === "failed",
      health: (result) => {
        if (alive()) this.onHealth(result);
      },
      status: (msg) => alive() && this.onStatus(msg),
      idle: () => {
        if (alive()) this.onIdle();
      },
    };
  }

  private onHealth(result: TileHealth): void {
    if (result === "request") {
      // A new tile: give the service the full time again.
      this.pending = true;
      this.disarm();
      this.arm();
      return;
    }
    if (result === "ok") {
      this.ok++;
      this.disarm();
      if (this.status === "ok") return;
      const recovered = this.status === "failed";
      this.o.memory.worked(this.o.cfg.id, this.index, this.primary);
      this.setStatus("ok");
      if (recovered) this.o.hooks.cleared();
      if (this.index !== this.primary && this.o.memory.announce(this.o.cfg.id, this.index, this.primary))
        this.o.hooks.switched(this.index);
      return;
    }
    if (this.status === "failed") return;
    this.fail++;
    if (this.ok === 0 && this.fail >= (this.o.policy?.failures ?? DEFAULT_FAILURES)) this.moveOn();
    else {
      // An answer is progress: the silence is counted from here.
      this.disarm();
      this.arm();
    }
  }

  private onIdle(): void {
    this.pending = false;
    this.disarm();
    // Everything asked for has been refused (cancelled tiles are not counted as refusals).
    if (this.status !== "failed" && this.ok === 0 && this.fail > 0) this.moveOn();
  }

  private onStatus(msg: StatusMessage): boolean {
    if (this.status === "failed") return false;
    if (msg.level === "busy") {
      this.pending = true;
      this.arm();
      return true;
    }
    if ((msg.noData || msg.level === "error") && this.ok === 0) {
      if (msg.noData) this.noData = msg;
      this.moveOn();
      // A message that offers an action (such as entering a key) must still reach the user.
      return Boolean(msg.action);
    }
    return true;
  }

  private pick(): number | null {
    const { cfg } = this.o;
    for (const from of [this.index, this.primary]) {
      let i = nextIndex(cfg, from, this.date, this.order);
      while (i !== null && (this.tried.has(i) || this.lacks(i))) i = nextIndex(cfg, i, this.date, this.order);
      if (i !== null) return i;
    }
    // Started further down the chain (memory): the first service has not been asked yet.
    return this.tried.has(this.primary) ? null : this.primary;
  }

  private moveOn(how: Failure = "refused"): void {
    if (this.building) {
      this.giveUp = true;
      return;
    }
    this.disarm();
    if (this.index === this.primary) this.o.memory.primaryFailed(this.o.cfg.id, this.date, how, this.primary);
    this.tried.add(this.index);
    const next = this.pick();
    if (next === null) this.exhaust();
    else this.go(next);
  }

  private go(index: number): void {
    this.generation++;
    this.index = index;
    this.resetCounts();
    this.giveUp = false;
    this.setStatus("trying");
    this.building = true;
    try {
      this.o.hooks.draw(index, this.report());
    } catch (e) {
      this.error = e as Error;
      this.giveUp = true;
    }
    this.building = false;
    if (this.giveUp) {
      this.giveUp = false;
      this.moveOn();
    }
  }

  /** Back to the first service, so it can recover, and say there is no data. */
  private exhaust(): void {
    const redraw = this.index !== this.primary;
    if (redraw) this.generation++;
    this.index = this.primary;
    this.resetCounts();
    this.setStatus("failed");
    if (redraw) {
      try {
        this.o.hooks.draw(this.primary, this.report());
      } catch (e) {
        this.error = e as Error;
      }
    }
    this.o.hooks.exhausted(this.noData, this.error);
  }
}
