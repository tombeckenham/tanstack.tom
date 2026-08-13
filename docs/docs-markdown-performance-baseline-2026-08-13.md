# Docs markdown performance baseline

Date: 2026-08-13
Branch: `perf/docs-markdown-rendering` (local only; not required to read this)
Measured by: Sydney → Cloudflare (`cf-ray` colo `SYD`), plus local Vite on `localhost:3002`

Use this as the shared baseline before changing how docs are fetched, cached, or rendered. Do not treat Vite-dev browser traces as production numbers.

## Current conclusion

Docs pages have two stacked problems. Fixing only one will not move real-user LCP enough.

1. **Origin HTML is slow on a Cloudflare miss.** Latest docs HTML is only good at the edge for ~60–120s. The next request SSRs on the worker, which fetches GitHub (or the 5-minute content cache) and renders the page. Cold origin TTFB is **1.2–2.1s**. Warm edge TTFB is **50–110ms**.
2. **After HTML arrives, the client still waits to paint.** HTML already contains the rendered markdown. The client then downloads a large JS graph, hydrates, and **parses the markdown again** (`parseSiteMarkdown` + `renderCodeFence`). On a warm edge HIT this is the remaining LCP: **~186ms** desktop, **~1.0s** on Fast 3G + 4× CPU mobile.

Field CrUX p75 on Query Overview is **2.3s LCP desktop / 3.0s LCP mobile**. That matches “often an origin miss + render delay,” not “HTML never arrives.”

A cron / prebuild / longer HTML cache is the right attack on (1). It does not solve (2).

## What already exists — do not rebuild this

| Layer                                                  | What it does                                                                                                                                    | Stale window                    | Code                                                                         |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------- |
| GitHub text/dir cache                                  | Blob + memory cache in front of `raw.githubusercontent.com` / GitHub API                                                                        | 5 min positive, 15 min negative | `src/utils/github-content-cache.server.ts` (`POSITIVE_STALE_MS`)             |
| Docs artifacts                                         | Cached path manifest + full redirect manifest                                                                                                   | same 5 min window               | `getCachedDocsArtifact` in the same file                                     |
| GitHub push webhook                                    | Marks content + artifacts stale, purges CF tags                                                                                                 | immediate invalidate            | `src/routes/api/github/webhook.ts`                                           |
| Scheduled cron                                         | **Prunes** stale cache rows daily at 09:00 UTC. Does **not** rebuild HTML                                                                       | `0 9 * * *`                     | `src/server/scheduled.server.ts`                                             |
| Route CDN headers (intended)                           | Latest 3600s + 86400s SWR; versioned 300s + 300s SWR                                                                                            | see below                       | `src/utils/docs-cache-headers.ts`                                            |
| Observed HTML headers (2026-08-13, before this change) | Browser `Cache-Control: public, max-age=0, must-revalidate`. Edge `Cloudflare-CDN-Cache-Control: public, max-age=60, stale-while-revalidate=60` | ~60–120s at edge                | root `DOCUMENT_CACHE_HEADERS` in `src/routes/__root.tsx` vs docs `headers()` |

Root sets `Cloudflare-CDN-Cache-Control: no-store` on every document. Docs routes now set 3600s + 86400s SWR on latest (was 60s/60s). Production still serves the old 60s TTL until this branch deploys. Treat **deployed** headers as source of truth.

Live updates are already wired: push → stale cache + CF tag purge. The gap is that the **first request after expiry still SSRs from origin**.

## Request path (every docs page)

```
browser
  → route loader (`$version.docs.framework.$framework.$.tsx` or `$version.docs.$.tsx`)
    → resolveDocsRoutePath → fetchDocsPathManifest  (GitHub tree / cached artifact)
    → loadDocs → fetchDocs                          (raw .md / cached file)
  → SSR HTML (markdown already in the document)
  → client hydrates Doc
    → parseSiteMarkdown(content)                    (client, again)
    → CodeBlock → renderCodeFence                   (client highlight)
```

SPA click does **not** reuse the HTML. It calls the same two server functions:

- `fetchDocsPathManifest` (`src/utils/docs.functions.ts`)
- `fetchDocs` (same file)

`Doc` always parses on the client:

```ts
// src/components/Doc.tsx
const markdown = React.useMemo(() => parseSiteMarkdown(content), [content])
```

Local files (dev, no `TANSTACK_DOCS_USE_REMOTE`) skip GitHub via `TANSTACK_LOCAL_REPOS_DIR/<repo>` where `repo` is `tanstack/query`, not `TanStack/query`. See `src/utils/documents.server.ts` (`getLocalRepoBaseDirs`).

## Production numbers (2026-08-13)

All curl from Sydney. Times are TTFB unless noted.

### Cold origin (first request to that URL)

| URL                                                            |       TTFB |   Size |
| -------------------------------------------------------------- | ---------: | -----: |
| `/query/latest/docs/framework/react/reference/useQuery`        |      1.59s | 311 KB |
| `/query/latest/docs/framework/react/guides/queries`            |      1.51s | 314 KB |
| `/query/latest/docs/framework/react/guides/important-defaults` |      1.54s | 302 KB |
| `/form/latest/docs/overview`                                   |      2.00s | 255 KB |
| `/router/latest/docs/overview`                                 |      2.06s | 241 KB |
| `/virtual/latest/docs/introduction`                            |      1.19s | 207 KB |
| `/start/latest/docs/framework/react/overview`                  |      1.18s | 218 KB |
| `/` (homepage; every request)                                  | 1.95–1.98s | 249 KB |

Second hit on the same URL: **52–110ms**.

Warm Query Overview `server-timing`: `cfEdge;dur=4, cfOrigin;dur=0, cfWorker;dur=23`. Origin did not run.

### Chrome lab (production, warm edge)

| Condition                                  |    LCP | TTFB | Render delay |  CLS |
| ------------------------------------------ | -----: | ---: | -----------: | ---: |
| Desktop, no throttle, Query Overview       |  245ms | 59ms |        186ms | 0.00 |
| Fast 3G + 4× CPU + 390×844, Query Overview | 1049ms | 40ms |       1008ms | 0.00 |
| Fast 4G + 1× CPU, Query Functions          |  481ms | 66ms |        415ms | 0.00 |

LCP element is a text `<p>` (or a `pre.th-code` on `useQuery`). There is no LCP image to compress.

Throttled production critical path after HTML: `index-*.js` → `tanstack-query-*.js` → `MarkdownContent-*.js` / `Markdown-*.js` / `CodeBlock-*.js` plus many Phosphor icon chunks, then `/_serverFn/*` (`fetchDocs`, cart, auth, feedback). Scarf + Sentry are noise.

### Field (CrUX p75, same session)

| Page            | Scope                |    LCP |   INP |  CLS |
| --------------- | -------------------- | -----: | ----: | ---: |
| Query Overview  | URL, desktop session | 2338ms | 149ms | 0.04 |
| Query Overview  | URL, mobile session  | 3009ms | 360ms | 0.00 |
| Query Functions | URL                  | 2154ms | 145ms | 0.01 |

## Local numbers (Vite `localhost:3002`, local repos)

Server-only curl, after first compile. This is the “no GitHub” ceiling for origin work.

| Page                        |        1st TTFB |                               Warm TTFB |
| --------------------------- | --------------: | --------------------------------------: |
| Homepage                    |            57ms |                                 27–31ms |
| Query Overview              | 936ms (compile) |                                    37ms |
| Query `useQuery`            |            37ms |                                 31–35ms |
| Query Functions             |            28ms |                                 31–33ms |
| Router Overview             |            37ms |                                    24ms |
| Start Overview              |            20ms |                                    19ms |
| Table intro / Form overview |             404 | repos not in `TANSTACK_LOCAL_REPOS_DIR` |

SPA Overview → `useQuery`: INP **91ms**. Still issued `fetchDocs` + `fetchDocsPathManifest`.

### Vite-dev browser traces — do not use as a ship bar

Unbundled module graph + uncompressed HTML (~277–333 KB, no gzip/zstd):

| Condition                            |                             LCP | Why it is misleading                                          |
| ------------------------------------ | ------------------------------: | ------------------------------------------------------------- |
| Desktop, no throttle, Query Overview | 1163ms (TTFB 155 + render 1009) | Vite serves many modules                                      |
| Fast 3G + 4× CPU, `useQuery`         |                          9979ms | 3.1s to download uncompressed HTML, then the module waterfall |

Compare against a **production** `pnpm build && pnpm preview` (or deployed preview) if a change is about client JS or paint.

## How to re-measure

Need a sibling layout of `tanstack/<repo>` (lowercase). Port 3000 is often taken.

```sh
PORT=3002 TANSTACK_LOCAL_REPOS_DIR=/path/to/parent pnpm dev
```

```sh
# origin TTFB (follow redirects; print cache + server-timing)
curl -sS -D - -o /dev/null -w 'ttfb=%{time_starttransfer} total=%{time_total} size=%{size_download}\n' \
  https://tanstack.com/query/latest/docs/framework/react/overview \
  | grep -iE '^(HTTP/|cache-control|cloudflare-cdn|server-timing|cf-ray|age):|ttfb='

# local (use localhost, not 127.0.0.1 — Vite binds [::1])
curl -sS -o /dev/null -w 'ttfb=%{time_starttransfer}\n' \
  http://localhost:3002/query/latest/docs/framework/react/overview
```

Chrome: navigate first, then `performance_start_trace` with `reload: true`. For remote-user lab: Fast 3G, `cpuThrottlingRate: 4`, viewport `390x844x3,mobile,touch`.

Pick a **URL you have not requested in the last two minutes** if you want an origin miss. Warm hits hide problem (1).

## Workstreams other branches can take

Independent. Do not couple them.

### A — Origin / HTML cache (biggest field-LCP lever)

Goal: cold TTFB ≈ local 20–40ms, or skip origin (edge HIT) for hours, not 60s.

Candidates:

- Pre-render latest docs HTML on a cron (extend `src/server/scheduled.server.ts`; prune already runs at `0 9 * * *`).
- Or cache the SSR HTML payload the first time and serve it until webhook purge.
- Lengthen `Cloudflare-CDN-Cache-Control` on latest and rely on the existing webhook + `Cache-Tag` (`docs:all`, `docs:<id>`, `docs:<id>:branch:<branch>`).
- Resolve the root vs docs header merge so browser/CDN TTL is intentional.

Success: cold curl TTFB on a never-requested latest docs URL drops from ~1.5s toward <200ms. CrUX LCP on Query Overview should move if this is the miss tax.

Do **not** drop the webhook. Live GitHub updates must still purge.

### B — Stop double-parsing markdown

Goal: client does not `parseSiteMarkdown` on a page whose HTML already has the prose.

`Doc` / `Markdown` parse on every render. SSR already produced the nodes. Either hydrate the existing DOM, or pass a prebuilt AST from the loader and skip the client parse. Highlight is the expensive sibling (`CodeBlock` → `renderCodeFence`).

Success: warm-edge lab render delay on Query Overview / `useQuery` drops (desktop 186ms → well under 100ms; throttled mobile 1008ms → much less). SPA INP on docs clicks stays <200ms on 4× CPU.

### C — Docs JS graph

Goal: first paint is not blocked by feedback, copy-page, icons, charts embeds.

Throttled production loaded `MarkdownContent`, `CodeBlock`, `CopyPageDropdown`, `docFeedback`, many `*.es-*.js` Phosphor chunks, then server functions for cart/auth/feedback. Defer anything below-fold. See also `docs/ssr-rsc-migration-findings.md` (June 2026) — markdown/highlight were already shrunk to replace Shiki; this is leftover app chrome, not Shiki.

Success: fewer modulepreload / request chains before LCP on a production build. Measure with `pnpm preview` or a deploy, not `vite dev`.

### D — Homepage (related, not docs)

Homepage TTFB is ~2s on every request (`Cloudflare-CDN-Cache-Control` is `no-store` from root). Separate from docs. Same “cache the HTML” idea, different tags.

## Out of scope / known traps

- **Do not** optimize the 10s Vite-dev LCP. It is uncompressed HTML + the unbundled graph.
- **Do not** add a second GitHub cache. One already exists. The miss is SSR + short HTML TTL, not “we never cache markdown.”
- Local 404s on table/form only mean those clones are missing from `TANSTACK_LOCAL_REPOS_DIR`.
- `127.0.0.1` will not hit Vite; it listens on `[::1]`. Use `localhost`.
- Content-negotiation: `Accept: text/markdown` rewrites docs URLs in `src/server.ts`. Browser navigations are HTML.

## Suggested first PR

Workstream A only: cache or prebuild **HTML** for latest docs, keep webhook purge, add one cron or first-request fill. Re-measure with a never-requested URL + the Query Overview CrUX URL. Leave client parse and the JS graph for follow-up branches.
