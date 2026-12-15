# Sub-daily products: live check

Run 2026-12-14T23:59:54.774Z by `node scripts/check-subdaily-live.mjs` (`pnpm check:subdaily-live`). For each layer with a step finer than a day: find its newest slot (THREDDS catalog listing, or the imagery directory listing), request that slot with OUR time engine (a 256x256 world GetMap, or one tile), and note how many minutes old that slot is ("lag") and whether the next slot already loads.

Layers: 12. ok: 9. ended: 3. no file: 3. other problems: 0.

| Layer | Code | Step | Status | Result | Newest slot (UTC) | Lag (min) | Next slot loads | Note |
|---|---|---|---|---|---|---|---|---|
| acsponppviirsl3-u | t | PT10M | active | ok | 2026-11-02 15:20 | 61000 | false |  |
| acspon20-viirsl3-u | t | PT10M | active | ok | 2026-12-14 22:50 | 70 | false |  |
| acspomaavhrrl3-u | t | PT10M | ended | no file | - | - | - | nothing in the catalog window |
| acspombavhrrl3-u | t | PT10M | active | ok | 2026-12-14 14:10 | 590 | false |  |
| acspomcavhrrl3-u | t | PT10M | active | ok | 2026-12-14 13:40 | 620 | false |  |
| acspoh08-ahil3-c | h | PT1H | ended | no file | - | - | - | nothing in the catalog window |
| acspoh09-ahil3-c | h | PT1H | active | ok | 2026-12-14 21:00 | 180 | false |  |
| acspog19-abil3-c | h | PT1H | active | ok | 2026-12-14 22:00 | 120 | false |  |
| acspog17-abil3-c | h | PT1H | ended | no file | - | - | - | nothing in the catalog window |
| acspog18-abil3-c | h | PT1H | active | ok | 2026-12-14 21:00 | 180 | false |  |
| tc-goes19 | t | PT10M | active | ok | 2026-12-14 23:40 | 20 | - |  |
| tc-goes18 | t | PT10M | active | ok | 2026-12-14 23:40 | 20 | - |  |
