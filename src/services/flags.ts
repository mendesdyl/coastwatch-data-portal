// Small "seen / dismissed" flags kept in localStorage (never in the URL). Every function takes the
// storage so it can be tested in Node, and tolerates a missing or blocked one.

export type FlagStorage = Pick<Storage, "getItem" | "setItem">;

/** window.localStorage, or null when the browser blocks it. */
export function browserStorage(): FlagStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readIds(storage: FlagStorage | null, key: string): Set<string> {
  try {
    const v: unknown = JSON.parse(storage?.getItem(key) ?? "[]");
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

export function addId(storage: FlagStorage | null, key: string, id: string): Set<string> {
  const ids = readIds(storage, key);
  ids.add(id);
  try {
    storage?.setItem(key, JSON.stringify([...ids]));
  } catch {
    /* full or blocked: the flag lasts until reload */
  }
  return ids;
}

export function hasFlag(storage: FlagStorage | null, key: string): boolean {
  try {
    return storage?.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function setFlag(storage: FlagStorage | null, key: string): void {
  try {
    storage?.setItem(key, "1");
  } catch {
    /* ignore */
  }
}

const PREFER_KEY = "cw.prefer.v1";

/** The remembered "fastest source first" choice; used only when the URL names no state. */
export function readPrefer(storage: FlagStorage | null): "fastest" | null {
  try {
    return storage?.getItem(PREFER_KEY) === "fastest" ? "fastest" : null;
  } catch {
    return null;
  }
}

export function savePrefer(storage: FlagStorage | null, prefer: "fastest" | null): void {
  try {
    storage?.setItem(PREFER_KEY, prefer ?? "");
  } catch {
    /* full or blocked: the choice lasts until reload */
  }
}
