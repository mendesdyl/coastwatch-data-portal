# src/time: time engine (pure)

`buildDatedPart(template, date, time)` returns `{ path, params }`: the dated file path appended to
the source base, plus request params (aggregations use `TIME=`). It ports the original portal's
`createFilename()`, switched on `template.code` (the last character of the portal dataset id).

| Code      | Rule (tokens are replaced first-occurrence, in the original's order)                            |
| --------- | ----------------------------------------------------------------------------------------------- |
| d         | dir: YYYY, JJJ, MM, DD; file: YYYY, JJJ, MM, DD; append `1` if the file part contains D, F or A |
| t / h     | like d plus HH (and mm for t); append `1` if D or F                                             |
| p         | dir YYYY; file YYYY×2, JJJ×2; append `1` if D or F                                              |
| e         | file YYYY×2, JJJ×2, `<fbftag>` filled twice                                                     |
| b         | file YYYYMMDD, `<fbftag>` filled twice                                                          |
| c         | two-day file: YYYY MM DD for the date, yyyy mm dd for the next day                              |
| x         | 7-day file JJJ … JJJ+6; append `7`                                                              |
| w         | `sWeek`: 7-day bins starting on days 1, 8, 15, …                                                |
| m         | `sMonth`: month span plus the month length                                                      |
| o         | `ecnMonth`: YYYY + start day of the month                                                       |
| g / v / u | monthly YYYY MM DD / annual (JJJ = 001) / YYYY JJJ                                              |
| T / N / S | aggregation + `TIME=` date / 8-day bin start / the 15th, all at T12:00:00Z                      |
| f / z     | `null`: sectors come from snapshots; ArcGIS layers send `time=` ms (`millis()`)                 |

## Verified against the original and the live server

- `fixtures/portal-urls.json` records what the ORIGINAL produced for all 165 products on 16 edge
  dates (`node scripts/gen-time-fixtures.mjs`, needs `research/source/`). `engine.test.ts` requires
  exact agreement except where `knownPortalBug()` explains the difference. Every exception was
  checked against THREDDS: the original's URL returns 404 and ours loads.
- The original's bugs, all fixed here:
  1. `w` throws (`fileName` is read before it is assigned), so weekly products are broken in the live portal.
  2. `x` builds JJJ+6 by string concatenation when the day of year is < 100 (`"060"+6 → "0606"`).
  3. `m`/`o`/`S` read the UTC date in US local time, so on the 1st of a month they use the previous
     month (and `N` the previous year on Jan 1).
  4. `m`: leap-year January starts on day 000; leap February is suffixed F28 (the file says F29);
     common-year February starts on day 031 (the file says 032).
  5. `N` uses floor(doy/8), which picks the next 8-day bin on a bin's last day.
- `node scripts/check-time-live.mjs` walks back from today per code until a file loads, compares
  with the original, and writes `reports/time-live.md`. Re-run it after changing the engine.
- All maths is UTC calendar arithmetic; never use local-time `Date` getters here.

## Sub-daily products (inventory, checked live 2026-12-14; `pnpm check:subdaily-live` → `reports/subdaily-live.md`)

Sub-daily time is a core feature. `src/map/sources/subDaily.test.ts` fails if this list and config drift apart.
Lag = observed age of the newest slot (config `time.lagMinutes` is a safe default that is at least that).

| Layer id (type)                           | Code | Step  | lagMinutes | URL pattern (dated part / tile)                                                | Renders today                                         |
| ----------------------------------------- | ---- | ----- | ---------- | ------------------------------------------------------------------------------ | ----------------------------------------------------- |
| `acspon20-viirsl3-u` (thredds-wms)        | t    | PT10M | 90         | `YYYY/JJJ/YYYYMMDDHHmm00-STAR-L3U_…VIIRS_N20…nc` (10-min granules)             | yes, newest slot ~60 min old                          |
| `acspomb/mc-avhrrl3-u` (thredds-wms)      | t    | PT10M | 660        | `YYYY/JJJ/YYYYMMDDHHmm00-STAR-L3U_…AVHRRF_MB/MC…nc`                            | yes, but slots arrive in batches (~10 h old)          |
| `acsponppviirsl3-u` (thredds-wms)         | t    | PT10M | 90         | same, `VIIRS_NPP`                                                              | files stop 2026-11-02 (42 days idle; still in config) |
| `acspomaavhrrl3-u` (thredds-wms)          | t    | PT10M | 660        | same, `AVHRRF_MA`                                                              | no: product ended (empty catalog)                     |
| `acspoh09-ahil3-c`, `acspog18/19-abil3-c` | h    | PT1H  | 180        | `YYYY/JJJ/YYYYMMDDHH0000-…L3C_…AHI_H09/ABI_G18/G19…nc` (minutes are always 00) | yes, newest slot ~170 min old                         |
| `acspoh08-ahil3-c`, `acspog17-abil3-c`    | h    | PT1H  | 180        | same                                                                           | no: products ended (empty catalogs)                   |
| `tc-goes18`, `tc-goes19` (xyz-time)       | t    | PT10M | 60         | `…/GOES1x_TRUECOLOR/{YYYY}{DOY}{HH}{mm}/{z}/{x}/{-y}.png`                      | yes, newest slot 25 to 50 min old                     |

Findings and fixes from the audit (2026-12-14):

- AHI/ABI hourly files do exist and the template builds them (`h`: `YYYYMMDDHH` + `0000-…`, verified by listing and GetMap).
  The "no file" results came from asking for slots newer than the ~3 h publication lag, and from the products that ended
  (H08, G17). The date bar now defaults to now minus `lagMinutes`, never to a time with no file.
- The 14 `acspo{nrt,ran}-*l3-s` LEO composites carry code `t` but are one file per day at a fixed 12:00
  (`fileBase` `<fbftag>120000-…`, file format `YYYYMMDD`). They were offered a 10-minute control that changed nothing and a bogus
  `latestTime` of 23:50. `gen-config.mjs` `stepFor()` now makes a `t`/`h` product daily when its file format has no `HH`.
- The engine matches the original for `t` and `h` (differential test, 18:30 on 16 dates). The original sends the raw minute;
  the app snaps the time to each product's slots (`snapToStep`) before calling the engine, so 12:07 asks for 12:00.
- Time rules in the app: all UTC; a time is never later than now; the date bar steps at the finest step of the active layers
  (`finestStep`), snapped to that grid; `d=YYYY-MM-DDTHH:mmZ` in the URL; a fresh load starts at the first layer's `latestTime`
  from `latest.json` (snapshot: THREDDS listings, GOES slot listings, GetCapabilities) or now minus `lagMinutes`.
