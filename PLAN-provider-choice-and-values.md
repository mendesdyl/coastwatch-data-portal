# Provider choice, point values and temperature units

Asked for on 2026-12-28: pick the data provider of a layer (NASA GIBS draws faster than NOAA), tables in the
layer description that hug their content and match the theme, a readable comparison of sources in the point
popup, temperatures in K, °C or °F (popup and palette), points that go away with their layer, and a clearer
divide between layers in the popup.

## What was measured (2026-12-28, 12 tiles at zoom 3, 6 at a time, SST)

| Provider     | First tile   | Whole view   |
| ------------ | ------------ | ------------ |
| NOAA THREDDS | 0.6 to 4.4 s | 2.1 to 9.4 s |
| Copernicus   | 0.6 to 0.8 s | about 1.9 s  |
| NASA GIBS    | 0.2 to 0.4 s | about 0.6 s  |

ERDDAP answers `.json?…&.jsonp=name` (its documented way to share data across sites) on coastwatch.noaa.gov,
coastwatch.pfeg.noaa.gov, polarwatch.noaa.gov and cwcgom.aoml.noaa.gov.

## Decisions

1. **A provider is a preference, not a lock.** `inst.provider` is a service id. The chain is tried with that
   service's entries first, then the rest in config order, so a date the provider lacks still draws. Absent =
   automatic. URL: `l=<id>:v=<service id>`.
2. **"Fastest first" for everything** is `state.prefer: "fastest"` (URL `pf=fast`), which orders each automatic
   layer's chain by `services.json` `speed` (1 = fastest, absent = unranked, after the ranked ones, config order
   kept). Default stays the original product: the fast ones are other products (GIBS MUR is not Geo-Polar Blended).
   The last choice is remembered in localStorage and used only when the URL names no state.
3. **Where:** a compact "Source" select on each active layer (tree row and "On the map" card) that has more than
   one service, in place of the "via …" badge; the global switch at the top of the Layers panel; a "Use" button
   per service in the description's "Services and dates", where the differences are explained.
4. **Native tables instead of frames.** ERDDAP is read by JSONP inside a throwaway `sandbox="allow-scripts"`
   `srcdoc` iframe (opaque origin: the script can't touch the app) with its own CSP, and the answer comes back by
   `postMessage`. A frame's inside can't be styled from here, a table of ours can. `cw-erddap-frame` goes away.
5. **Point popup:** one block per layer, with a 3px divider and a heading band; inside it a table with one row per
   service that covers the date: Source (name, product below it) and Value, the one on the map marked. Removing or
   hiding a layer drops its block, its feature pages and, with nothing left, the popup and its marker.
6. **Temperature unit** is one display preference (`ctx.temps`, localStorage, never the URL). State, URL and
   requests stay in the layer's own units; only what is shown and typed is converted. Not set = the layer's own.
   `style.temperature`: `"difference"` (anomaly, hotspot: scale only, no offset) or `"none"` (degree heating
   weeks). A THREDDS legend image has its unit baked in, so our own scale replaces it when the unit differs.
