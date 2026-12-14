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
