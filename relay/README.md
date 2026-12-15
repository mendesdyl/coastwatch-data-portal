# CORS relay (optional)

`coastwatch.noaa.gov` (THREDDS, ERDDAP and the CGIs) sends no CORS headers, so a page on another origin
cannot read their responses. This Cloudflare Worker fetches them server-side and adds the headers. The
portal works without it: with `relay.url` set to `null` it falls back to links and ERDDAP PNG graphs. With
it, you get point values on click (WMS GetFeatureInfo) and interactive time-series charts.

It is **not** an open proxy:

- `GET` and `HEAD` only (and `OPTIONS` for CORS preflight).
- `https:` targets only, no credentials or custom ports, no IP addresses.
- Exact host match against an allow-list: `coastwatch.noaa.gov`, `www.star.nesdis.noaa.gov`,
  `star.nesdis.noaa.gov`, `oceanwatch.aoml.noaa.gov`. Redirects are followed at most 3 times and each hop is re-checked.
- Responses over 8 MB are refused (by `Content-Length`) or cut off, and upstream calls time out after 20 s.
- Status and `Content-Type` are passed through. `Access-Control-Allow-Origin` is `*`, or the request's origin
  when it is in `ALLOWED_ORIGINS`.

## Deploy

Needs a free Cloudflare account and Node.

```sh
cd relay
npx wrangler login
npx wrangler deploy
```

Wrangler prints the Worker URL (`https://coastwatch-portal-relay.<account>.workers.dev`). Try it:

```sh
curl 'https://coastwatch-portal-relay.<account>.workers.dev/?url=https%3A%2F%2Fcoastwatch.noaa.gov%2Ferddap%2Findex.json'
```

Then set it in `public/config/app.json`:

```json
"relay": { "url": "https://coastwatch-portal-relay.<account>.workers.dev/" }
```

### Settings (optional, in `wrangler.toml` `[vars]` or the dashboard)

| Variable          | Meaning                                                                                       |
| ----------------- | --------------------------------------------------------------------------------------------- |
| `ALLOWED_ORIGINS` | Comma list of page origins that may use the relay, e.g. `https://you.github.io`. Default `*`. |
| `ALLOWED_HOSTS`   | Comma list of extra target hosts, added to the built-in allow-list.                           |

Limits (`MAX_BYTES`, `TIMEOUT_MS`) are constants in `validate.js`. Set `ALLOWED_ORIGINS` for a public
deployment so only your site can spend your Worker quota.

## Tests

`validate.js` holds the request checks and has no Workers APIs; `relay/validate.test.ts` runs in Vitest
(`pnpm test`). `worker.js` itself (fetching, streaming, redirects) is not unit-tested: check it with the `curl` above.
