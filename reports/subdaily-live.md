# Sub-daily products: live check

Run 2026-12-14T23:48:07.480Z by `node scripts/check-subdaily-live.mjs` (`pnpm check:subdaily-live`). For each layer with a step finer than a day: find its newest slot (THREDDS catalog listing, or the imagery directory listing), request that slot with OUR time engine (a 256x256 world GetMap, or one tile), and note how many minutes old that slot is ("lag") and whether the next slot already loads.

Layers: 26. ok: 16. ended: 3. no file: 10. other problems: 0.

| Layer | Code | Step | Status | Result | Newest slot (UTC) | Lag (min) | Next slot loads | Note |
|---|---|---|---|---|---|---|---|---|
| acsponrt-dyl3-s | t | PT10M | active | ok | 2026-12-13 23:50 | 1438 | false |  |
| acsponrt-dyl3-sfr | t | PT10M | active | ok | 2026-12-13 23:50 | 1438 | false |  |
| acsponrt-anl3-s | t | PT10M | active | ok | 2026-12-13 23:50 | 1438 | false |  |
| acsponrt-anl3-sfr | t | PT10M | active | ok | 2026-12-13 23:50 | 1438 | false |  |
| acsponrt-pnl3-s | t | PT10M | active | ok | 2026-12-13 23:50 | 1438 | false |  |
| acsponrt-pnl3-sfr | t | PT10M | active | ok | 2026-12-13 23:50 | 1438 | false |  |
| acsponrt-adl3-s | t | PT10M | active | ok | 2026-12-13 23:50 | 1438 | false |  |
| acsponrt-pdl3-s | t | PT10M | active | ok | 2026-12-13 23:50 | 1438 | false |  |
| acsporan-dyl3-s | t | PT10M | active | no file | - | - | - | nothing in the catalog window |
| acsporan-dyl3-sfr | t | PT10M | active | no file | - | - | - | nothing in the catalog window |
| acsporan-anl3-s | t | PT10M | active | no file | - | - | - | nothing in the catalog window |
| acsporan-pnl3-s | t | PT10M | active | no file | - | - | - | nothing in the catalog window |
| acsporan-adl3-s | t | PT10M | active | no file | - | - | - | nothing in the catalog window |
| acsporan-pdl3-s | t | PT10M | active | no file | - | - | - | nothing in the catalog window |
| acsponppviirsl3-u | t | PT10M | active | no file | - | - | - | nothing in the catalog window |
| acspon20-viirsl3-u | t | PT10M | active | ok | 2026-12-14 22:50 | 58 | false |  |
| acspomaavhrrl3-u | t | PT10M | ended | no file | - | - | - | nothing in the catalog window |
| acspombavhrrl3-u | t | PT10M | active | ok | 2026-12-14 14:10 | 578 | false |  |
| acspomcavhrrl3-u | t | PT10M | active | ok | 2026-12-14 13:40 | 608 | false |  |
| acspoh08-ahil3-c | h | PT1H | ended | no file | - | - | - | nothing in the catalog window |
| acspoh09-ahil3-c | h | PT1H | active | ok | 2026-12-14 21:00 | 168 | false |  |
| acspog19-abil3-c | h | PT1H | active | ok | 2026-12-14 21:00 | 168 | false |  |
| acspog17-abil3-c | h | PT1H | ended | no file | - | - | - | nothing in the catalog window |
| acspog18-abil3-c | h | PT1H | active | ok | 2026-12-14 21:00 | 168 | false |  |
| tc-goes19 | t | PT10M | active | ok | 2026-12-14 23:00 | 48 | - |  |
| tc-goes18 | t | PT10M | active | ok | 2026-12-14 23:20 | 28 | - |  |
