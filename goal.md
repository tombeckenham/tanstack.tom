# Goal: make library docs 4× faster to fully rendered

You have **30 minutes**. Ship the largest real reduction in **time to a fully rendered library docs page**. Freshness is not a goal. Stale docs are acceptable. Do not spend time on webhooks, cache invalidation, “keep latest from GitHub”, or content-update pipelines.

A baseline performance report is being collected in http://localhost:3002/query/latest/docs/framework/react/overview on branch http://localhost:3002/query/latest/docs/framework/react/overview locally. Treat that report as the official before-numbers when it is available. If it is not in this worktree yet, measure a local production baseline yourself before changing anything, then beat it.

## Success metric

**Time to fully rendered** for a cold navigation to a typical library markdown docs page (not the library landing, not the example workbench).

Fully rendered means all of:

- document HTML has arrived
- the article body is painted (title + markdown, not a spinner)
- chrome that belongs to the page is painted (sidebar / layout, TOC if present)
- the page is usable — no remaining content swap that changes the article

It does **not** mean ads, analytics, feedback widgets, partner rails, search modal JS, or below-fold extras.

**Target: 300% improvement = 4× faster.**  
`after ≤ baseline / 4` on time-to-fully-rendered.

If the baseline report uses LCP, Speed Index, or “time to visually complete”, use the same clock they used. If you measure yourself, use the same URL set, same form factor, and the same definition for every before/after run.

A 4× cut is the bar. If one change cannot get there, stack the next highest-leverage change. Do not stop at a polite 10–20% if a larger architectural cut is available inside the timebox.

This must hold for **any** library docs page, not one lucky URL. Query, Router, Table, Start, Form, etc. share the same pipeline — fix the pipeline.

## What is slow today (facts, not guesses)

Library docs are **not static files**. Every request reconstructs the page from GitHub-backed content.

Critical path on a docs URL such as `/query/latest/docs/framework/react/overview`:

1. Parent route `src/routes/_library/$libraryId/$version.tsx` blocks on `docsConfigQueryOptions` → `getTanstackDocsConfig` → `fetchRepoFile(.../docs/config.json)` for the sidebar.
2. Doc route `src/routes/_library/$libraryId/$version.docs.$.tsx` (and the framework twin `$version.docs.framework.$framework.$.tsx`) calls `loadDocsRoute` in `src/utils/docs.ts`.
3. Path resolution often loads a docs path manifest (`fetchDocsPathManifest`) before the markdown file.
4. `fetchDocs` in `src/utils/docs.functions.ts` reads the `.md` from GitHub (or the GitHub content cache) at request time, extracts frontmatter, and returns **raw markdown**.
5. `Doc` (`src/components/Doc.tsx`) parses that markdown on the client with `parseSiteMarkdown` and renders `MarkdownContent`.
6. CDN / browser cache is short on purpose so latest docs stay fresh:
   - latest: `max-age=60`
   - versioned: `max-age=300`
   - `must-revalidate` on the browser `Cache-Control`
   - `fetchDocs` itself sets `max-age=60, stale-while-revalidate=60`

There is already a GitHub content cache (`src/utils/github-content-cache.server.ts`) and docs artifacts. That cache still sits **on the request path**. A cache hit is not the same as a static page.

Historical note in `docs/ssr-rsc-migration-findings.md`: docs were already measured around **~2.2s FCP / ~2.4s LCP** locally, with ~570 KB gzip HTML+JS/CSS and markdown/highlight on the client. That is the shape of the problem, not the official baseline.

## Hard permissions (use them)

Because freshness does not matter, you **may**:

- snapshot / vendor / prerender docs at build time and serve only that snapshot
- set very long `Cache-Control` / CDN TTLs on docs HTML, config, and markdown payloads
- skip GitHub, manifests, and webhook-driven invalidation on the request path
- pre-parse markdown to HTML (or a compact tree) at build / snapshot time so the request does not parse
- drop or defer anything that is not required to paint the article (partners rail, recent posts, feedback, newsletter, search hydration, ads)
- trade “docs update when the library repo updates” for “docs update when this site is deployed”

You **may not**:

- break URLs, redirects, or SEO titles/descriptions for existing docs pages
- leave docs unreadable (wrong page, empty body, missing sidebar that the page is unusable without)
- fix this for one library and leave the shared pipeline slow for the others
- spend the 40 minutes on example sandbox / CodeExplorer / StackBlitz pages unless markdown docs already hit 4×
- add a freshness system, cron sync, or “eventual consistency with GitHub” story
- rewrite the whole site, migrate frameworks, or re-open the RSC vs SSR debate
- add fallbacks, casts to `any`, or speculative helpers “for later”
- hide work behind feature flags that stay off

## Suggested attack order (40 minutes)

Do the first item that can remove the most milliseconds. Stop when the page is 4× faster or the timebox ends.

1. **Get GitHub off the request.** Snapshot config.json + markdown (and path manifests if still needed) at build time or into a local artifact the Worker reads synchronously. A request that waits on GitHub or a blob cache round-trip cannot hit 4× reliably.
2. **Make the HTML the page.** If the first response already contains the rendered article, you win LCP. Pre-render docs routes or serialize already-rendered markup. Do not ship raw markdown to the browser and parse it on first paint if that is still on the critical path.
3. **Cache like the content never changes.** Long immutable / year-long CDN cache on docs documents. Latest and versioned can share that policy for this experiment.
4. **Unblock first paint.** Sidebar config, path-manifest redirects, partner rails, and client markdown should not be in series with the article. If the parent `$version` loader is on the critical path, stop making the article wait for it.
5. **Cut scheduled JS/CSS on the docs route.** Anything the docs page does not need to paint must not download or hydrate before the article is complete.

Do not polish. One or two deep cuts beat ten tidy ones.

## Out of scope

- Keeping docs in sync with library repos
- Docs authoring UX, markdown features, feedback, search quality
- Library landing pages, blog, home, shop, notebook, builder
- Example workbench / live sandbox performance (after markdown docs hit the bar)
- Visual redesign

## How to work

- Package manager is `pnpm`. Typesafety is required; do not cast.
- Do not run the full test suite or a production build after every edit. Use `tsc` / LSP. Run `pnpm test` only if you have time at the end and you touched behavior tests would catch.
- Prefer existing code: `loadDocsRoute`, `fetchDocs`, `github-content-cache`, `getDocsCacheHeaders`, `parseSiteMarkdown`. Reuse; do not invent a second docs stack.
- Keep the change scoped to the docs request/render path.
- If you cannot verify in a browser, measure with a production-mode local server and say exactly which URLs and metric you used.

## Deliverable

Working code on this branch that makes a cold load of a typical library docs page ~4× faster to fully rendered, for every library that uses the shared docs routes. When you stop, write a short note (in the PR body or a comment, not a new doc unless asked) with:

- URLs measured
- before / after time-to-fully-rendered (and LCP if you have it)
- what you removed from the request path
- what is now allowed to be stale
