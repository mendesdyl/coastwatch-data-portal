import { describe, expect, it, vi } from "vitest";
import { relayBase, relayFetch, relayUrl } from "./relay";

const none = { relay: { url: null } };
const on = { relay: { url: "https://relay.example.workers.dev/" } };

describe("relay", () => {
  it("is off when relay.url is null or blank", () => {
    expect(relayBase(none)).toBeNull();
    expect(relayBase({ relay: { url: "  " } })).toBeNull();
    expect(relayUrl(none, "https://coastwatch.noaa.gov/x")).toBeNull();
  });

  it("passes the target as an encoded url parameter", () => {
    expect(relayUrl(on, "https://coastwatch.noaa.gov/a?b=1&c=2")).toBe(
      "https://relay.example.workers.dev/?url=https%3A%2F%2Fcoastwatch.noaa.gov%2Fa%3Fb%3D1%26c%3D2",
    );
    expect(relayUrl({ relay: { url: "https://r.test/p?k=1" } }, "https://x.test/")).toBe(
      "https://r.test/p?k=1&url=https%3A%2F%2Fx.test%2F",
    );
  });

  it("does not fetch without a relay", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    expect(await relayFetch(none, "https://coastwatch.noaa.gov/x")).toBeNull();
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
