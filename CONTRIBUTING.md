# Working on slackwater.xyz

How this site gets built and shipped. It is the source of truth for people and coding agents working in this repository. The repo is public because a marketing site has nothing to hide, but outside contributions are not being sought. Bug reports about the live site are welcome.

Every change follows the org-wide [rigor rules](https://github.com/openwatersio/.github/blob/main/docs/agents/rigor.md). The first of them: when something fails or looks wrong, find the cause and fix it there instead of working around it.

Everything written here, including code, comments, documentation, commits, and pull requests, is public. Keep roadmaps, unpublished pricing, unreleased plans, and paths into private repositories out of it.

Short, because it is meant to be followed rather than consulted. What the site is and why it
looks the way it does is in [README.md](README.md).

## Getting started

The tested toolchain is Node 24 and its bundled npm 11. `mise install` reads those versions from `mise.toml`.

```bash
npm install
npm run dev     # http://localhost:5174
npm test        # vitest, the prediction maths
npm run build   # prerender + Worker bundle in .output/
npm run deploy  # build, then wrangler deploy with nitro's generated config
```

## Layout

| Path | What lives there |
|---|---|
| `src/routes/` | File-based routes. `__root.tsx` is the document shell and `<head>`. |
| `src/lib/` | Prediction maths (`predict.ts`, tested), the station catalogue, and the redirect to openwaters.io. |
| `src/components/` | Presentational React. No data fetching. |
| `src/content/` | Markdown rendered as pages: support, privacy, accuracy, the comparisons and OpenCPN. |
| `src/styles.css` | Colour tokens. Components reference these, never a literal hex. |
| `src/data/` | Bundled harmonic constituents for Deception Pass, the fixture `currents.test.ts` checks `predict.ts` against, and NOAA's saved high-tide predictions for the king tide pages. |
| `wrangler.jsonc` | Worker *source* config. Not the deployable one — see the gotchas. |

## Station pages live on openwaters.io

The tide and current pages are published on openwaters.io, one language segment deeper: `/tides/ca/bc/victoria/` here is `https://openwaters.io/tides/en/ca/bc/victoria/` there. `openWatersRedirect` in `src/lib/moved-to-openwaters.ts` answers every `/tides`, `/currents` and `/stations` address in `src/worker.ts`, before negotiation, in one hop:

- A station or place page is a 301 to its page there; a missing trailing slash and a query string make no extra hop.
- A former address (the database's `formerPaths`), a withheld station's address and a former `/stations/` browse page (`src/lib/former-browse-paths.json`) are a 301 straight to the page they lead to now, never through a second redirect. `/stations/` itself goes to `/tides/en/`, and so does `/stations.md`, the Markdown list this site served beside it.
- The app's flat share link, `/tides/<slug>/` or `/currents/<slug>/` with or without a moment, names no language, so it is a 302 to the station's nested page under `/en/`. A moment (`/tides/victoria/2026-09-27T10:00-04:00`) stays on the end whenever the target is a station.
- An address the catalogue has nothing at falls through to the site's own 404.
- 301s are cached publicly for an hour; 302s are `private, no-store`.

Share links must keep opening the app, so `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json` stay here, unchanged, and are never redirected; the app claims the paths before a browser ever asks the Worker. `public/_redirects` carries no tide, current or `/stations/` rule, and the sitemap lists only the pages that stay. The redirect reads the catalogue through `src/lib/resolve.ts`, which imports no server function: it runs before Start has set up a request, where a server function throws. Check a change to it in a real Worker (`npm run test:agents`, or `npx wrangler dev -c .output/server/wrangler.json --no-live-reload`, which hangs on macOS without that flag), not only in vitest.

This site builds no station or place page and no station preview image. `/og/` addresses answer 404. `stations.json` still builds and ships until its readers are confirmed gone (#332).

## Water events

`src/lib/water-events.ts` lists curated events. Adding an entry publishes it. Verify the source, station, value, direction, local time, attribution and share page before committing it; set `verified` and `expires` for each entry. Set expiry no later than the predicted peak; the homepage stops listing an event at its peak. Expired entries remain accessible as historical share links but leave the homepage. When a king-tide season is retired, retain its event pages; the source-data test checks historical events only while their season is still bundled. Refresh the list as new events are verified.

## King tide pages

`/king-tides/` and a page per state are built from the stations and seasons in `src/lib/king-tide-regions.ts`. No dates are typed by hand. A page lists each of its state's `seasons` by date and reads no clock: no "next", "now" or "passed", which a prerendered page can't keep true.

- The heights and times are NOAA's predictions, saved in `src/data/noaa-king-tides.json`, not this site's. It is the one place the site prints another publisher's predictions. Slackwater's engine disagrees with NOAA by up to 0.4 ft on some West Coast highs ([slackwater-database#428](https://github.com/openwatersio/slackwater-database/issues/428)), which is enough to rank the wrong spring tide highest, and these pages are read against NOAA's. Switch them to `predict.ts` once the engine agrees. NOAA's predictions are public domain; the pages credit NOAA and say the dates are Slackwater's choice, since NOAA's terms forbid presenting modified data as official.
- A king tide is ranked on high-water level. Range and lunar phase both pick the wrong dates on some coasts (South Florida's highest water is in fall, its widest range in winter), so use neither.
- Windows count tidal days. Civil days lose a night high as it crosses midnight, which Key West's do.
- Seasons don't roll over by themselves. Each year, before a state's season, add its starting year to `seasons`, and drop any that is over and no longer wanted, keeping at least one. Then run `node tools/fetch-noaa-king-tides.mjs` and `npm test`. The tool refuses unreadable answers, answers that stop short of the season, and answers where two highs or two lows run together. It cannot see a high and the low beside it both missing. The test checks that each season came from the station its page links to.
- A new state adds an entry to `KING_TIDE_REGIONS`. Its route, twin, sitemap entry and directory link follow from that. Run the fetch tool, add the state's name to `llms.txt` and the agent view, which the test checks, and commit the rebuilt `public/_redirects`.
- A `@slackwater/database` bump can move a listed station's path or NOAA row. The test and the build both fail when it does; re-run the fetch tool and fix the paths in `king-tide-regions.ts`.

## Landing page languages

The supported locales in the Slackwater iOS Xcode project determine the list in `src/lib/languages.ts`. English lives at `/`. Each other locale has a file under `src/content/landing/`. The HTML at `/lang/{locale}/` and Markdown at `/lang/{locale}.md` share the copy in `src/lib/landing.ts`. Keep both in sync with the English home page and check the browser language, manual selection and a direct link in a different language.

## Testing

CI runs these commands in order:

```bash
npm ci
npm run build
npm run typecheck
npm test
npm run test:agents
```

The build comes before typechecking and tests because it generates `src/routeTree.gen.ts` and the prerendered artifacts that five integration suites inspect. Prediction changes arrive with a focused test; errors there can look plausible and matter on the water.

Tests run in Node.

Presentation is checked by looking at it. There is no snapshot suite.

Anything touching a Worker route, including the analytics proxy, `/privacy.md`, or `/support.md`, must be checked against a real Worker because those routes do not resolve under `npm run dev`:

```bash
npm run build && npm run preview
```

Every page has a Markdown twin at its path plus `.md` (`/learn/tides/` is `/learn/tides.md`), and answers `Accept: text/markdown` at its own URL. `MARKDOWN_TWINS` in `src/lib/agent-mode.ts` lists them, and `/?mode=agent` serves the same list as JSON with the site's endpoints and limits. A page written in JSX repeats its prose in its twin (`src/lib/markdown-twins.ts`, `src/content/learn-tides.md`); `markdown-twins.test.ts` fails when their sections drift apart. A new page with a twin also needs its path in `run_worker_first` in `wrangler.jsonc` and in the prerendered `pages` in `vite.config.ts`.

`npm run test:agents` starts the built Worker with file watching disabled, checks document negotiation, Markdown alternates, missing-page recovery, discovery files and links, then stops it. Pass a base URL to check a running preview: `npm run test:agents -- https://preview.example.com`.

Look at any visible change before reporting it complete.

## Project rules

- Keep dependencies, abstractions, and build steps to the minimum.
- Every rendered curve comes from `src/lib/predict.ts` and bundled constituents. The landing page only shows the app's screenshots. Changes to `predict.ts` require a test.
- NOAA subordinate current stations reduce an exact reference station and bin through their published time offsets and speed ratios. A row with its own constituents remains harmonic regardless of NOAA's type label.
- Never claim a feature the app does not ship. The app's App Store URL lives in `src/lib/links.ts`. A link a reader follows goes through `appStoreLink(placement)` (Apple's provider token and a `slackwater-xyz-<placement>` campaign token); the Markdown pages under `src/content` repeat those URLs by hand, and `src/lib/app-store-links.test.ts` fails when one has the wrong placement or none. Review-sheet links carry no tokens.
- `src/content/privacy.md` names what the site collects. Any analytics, embed, font CDN, or third-party script updates that policy in the same commit.
- Components use colour tokens from `src/styles.css`. Green means slack, and colour expresses state rather than kind. Keep the Slackwater wordmark on one line with `whitespace-nowrap`.
- The Worker custom domain owns apex and `www` DNS. Do not add those records by hand.
- Do not add `devtools()` from `@tanstack/devtools-vite`; it breaks `vite dev` with an unavailable SSR environment and a transport timeout.
- `slackwater-ios` is the source of truth for ported visuals. Match the Swift palette, geometry, and crop after reading the complete draw function and its `Theme.swift` constants. Resolve genuine inconsistencies in the app first.
- `@slackwater/database` moves with slackwater-ios: bump both to the same release in the same pass, so the site and the app name, place, and credit every station alike. slackwater-database's [CONTRIBUTING](https://github.com/openwatersio/slackwater-database/blob/main/CONTRIBUTING.md#releases) owns the rule. After a bump, `node tools/count-opencpn.mjs` recounts the figures `/opencpn/` quotes into `src/content/opencpn-counts.json`; update `src/content/opencpn.md` to match, which `content-routes.test.ts` checks.
- When station paths change, deploy the matching openwaters.io catalogue first. Before merging, request each new station and place destination on openwaters.io, verify every former path redirects there, and check the station ID and coordinates in `/tides/_app/stations.json`. For rollback, restore slackwater.xyz first and retain the new destinations on openwaters.io for at least the hour that redirects can stay cached.
- `@slackwater/engine` is pinned exactly and moves with `@slackwater/database`: take the engine release the database's release notes name. A database built for another engine predicts some constituents at the wrong phase; engine 1.0.0-beta.12 turned M3, S3, and M7 by 180°, which only a database built for it matches.
- `.npmrc` sets `min-release-age=1`, so npm won't resolve a release less than a day old. To take a fresh `@openwaters/*` or `@slackwater/*` release the day it ships, pass `--min-release-age=0` to that one `npm install`; the lockfile keeps the version afterwards. Dependabot uses a three-day cooldown for the same reason.
- Install scripts run only for packages listed in `allowScripts` in `package.json`, and `strict-allow-scripts` in `.npmrc` fails the install on any other package that has one. Read what a new script does before approving it with `npm approve-scripts --no-allow-scripts-pin <pkg>`, or skip it with `npm deny-scripts <pkg>`.

## Branch and PR

**No direct pushes to `main`.** Work on a branch, land through a pull request.

```sh
git switch -c <area>/<short-description>
git push -u origin HEAD
gh pr create --fill
```

A repository ruleset on `main` enforces this: direct pushes are rejected, and so are
force-pushes and branch deletion. No approval is required, so you can merge your own PR —
the rule is that the change travels through one, not that someone else signs it off.
Unresolved review comments block the merge.

**Every PR gets a preview.** `.github/workflows/preview.yml` builds the branch and uploads it
as a Worker *version* — no production traffic is routed to it — then comments the URL on the
PR. The alias is `pr-<number>`, so the link is stable across force-pushes and stays correct
as the branch moves. Reviewing on a phone is the point.

Preview traffic is reported to Plausible as `slackwater.xyz`, because `data-domain` is a
constant. A handful of your own pageviews per PR; if that ever matters, derive the domain
from the request host in `__root.tsx`.

A PR that changes anything visible should show it — a screenshot, or before and after side by
side:

```md
| Before | After |
|---|---|
| ![Before](uploaded-image-url) | ![After](uploaded-image-url) |
```

## Deploying

**Merging to `main` publishes the site.** `.github/workflows/deploy.yml` runs the tests, builds,
and publishes with the `CLOUDFLARE_API_TOKEN` repo secret. It is the whole release process —
no version number and no changelog: every merge deploys immediately, so the git log already is
the changelog, and a separate one would just repeat it a commit behind. The only other
environment is the per-PR preview above, which never serves the apex.

The token never shares a runner with the site's dependencies or anything they write. Deploy and Preview each build and test in a job with no secret, which hands `.output/` on as a one-day artifact. The job holding the token then:

- checks out only reviewed files from the same commit: `tools/deploy`, `src/lib/deploy-config.ts`, `wrangler.jsonc` and `mise.toml`;
- installs wrangler from `tools/deploy`'s own lockfile, under the same `.npmrc` age floor and script allowlist as the site, before the token is on the runner;
- refuses a built `.output/server/wrangler.json` that isn't `wrangler.jsonc` plus exactly what Nitro adds (`tools/deploy/check-config.mjs`). A `build` command there would run beside the token, and another name, route or binding would point the token at another Worker, hostname or store.

A Nitro upgrade that changes the generated config fails `deploy-config.test.ts` after a build, and the deploy refuses it too, until `NITRO_ADDS` in `src/lib/deploy-config.ts` is updated in review. Wrangler appears twice: `package.json` for local previews and the agent checks, `tools/deploy` for publishing; Dependabot bumps both, and `lockfile.yml` checks both lockfiles. Preview's test job installs the publishing wrangler too and dry-runs a deploy of the build with it, with no token, so a bump of it is exercised on its own PR, which skips the upload. The publish jobs use no npm cache, since the build job could write one. The artifact includes hidden files, so none the site needs is dropped; only the prerender server's `.output/server/.wrangler` stays behind. The split keeps the token from being read or aimed elsewhere; a compromised build can still change the site it publishes. Re-running only the publish job after the artifact expires fails: re-run the whole workflow.

That workflow exists because the manual step got skipped. `/privacy` and the Plausible script
were both merged and neither reached the apex, which went on serving an older build; nothing
failed and nothing said so.

The workflow also reports changed URLs to [IndexNow](https://www.indexnow.org/documentation), which shares them with Bing and the other participating engines. Before `wrangler deploy`, `node tools/indexnow.mjs plan` compares the live sitemaps with the build's. It lists URLs that were added or removed, and pages outside the station sitemaps whose `<lastmod>` changed. After the deploy, `submit` sends that list. The sitemap lists only the pages that stay here, so the first deploy of the redirect to openwaters.io submits every station page it drops, and engines re-fetch them and find the 301. A nightly rebuild normally submits nothing. Neither step can fail the deploy, so a failed submission shows only in the job log. The key in `src/lib/indexnow.ts` is public by design: engines verify it by fetching `public/<key>.txt`, and `npm run test:agents` checks that the file is served. Bing Webmaster Tools' IndexNow report shows what was received. `npm run deploy` does not submit.

The build also writes `public/stations.json`, gitignored like the sitemaps. It lists the station pages with their database ID, kind, name and position (rounded to four decimal places), and `predictions`, false for a station Slackwater can't predict, and links the database's licence section, as the OpenCPN dataset does. Each station also points into a deduplicated `attributions` list. The database's rule for redistributing a station is to display its attribution, so a consumer that shows a station's name shows its notice too, and a station without one fails the build. Another site can use it to link a place to the stations near it. Open Waters AIS's Worker read it for its vessel pages and now reads openwaters.io's index (openwatersio/aiscast#441). An ID goes with the Open Waters tides API endpoint for its station's kind. Cloudflare serves it as a plain asset with no CORS headers. CHS-only stations are listed like any other, with `predictions: false`: they have no constants Slackwater computes from. Because the file is gitignored, a laptop `npm run deploy` from a commit before it would ship whatever copy a newer build left in `public/`; delete `public/stations.json` before deploying an older commit. A consumer should treat a missing or malformed index as no stations, and a station without an `id` as one it can link but not draw. `buildStationIndex` in `src/lib/station-index.ts` builds it from the catalogue the redirect reads, `station-index.test.ts` checks that it lists every station page once, and `npm run test:agents` checks that the served file gives each station its notice, ID and `predictions` flag.

Because the deploy only sends changes, a page that was already live when IndexNow was wired up is never sent. To send every page once, run `node tools/indexnow.mjs all urls.txt`, then `node tools/indexnow.mjs submit urls.txt`. Do this once, for example after a new engine joins IndexNow or after a move to new URLs, not on a schedule: about 9,500 URLs a day is what IndexNow answers with a 429.

`npm run deploy` still publishes from a laptop, for a rollback or when the token is being
rotated. `workflow_dispatch` on the Deploy workflow does the same thing from Actions.

Publishing needs a Cloudflare API token with **Workers Scripts → Edit** and **Workers KV →
Edit**, or `wrangler login`.

Do **not** hand-add the apex or `www` DNS records. A Worker custom domain declared in
`wrangler.jsonc` creates and manages them itself, as proxied `AAAA -> 100::`.

Before merging a release:

- Review specs and plans touched by the release, including unfinished work carried from earlier releases.
- Preserve lasting guidance here and delete completed implementation specs and plans. Keep unfinished plans and link remaining work to issues.
- Have a human review documentation updates and deletions in the pull request.

After a deploy, check <https://slackwater.xyz>, `/support`, `/support.md`, `/privacy`, and `/privacy.md`.

## Analytics

On `/`, the inline script in `src/lib/home-language.js` chooses a language before loading Plausible. Only the destination loads analytics. Keep the proxy paths and domain in sync with the script tag in `src/routes/__root.tsx`.

Plausible, served first-party. Two nitro route rules in `vite.config.ts` proxy
`/js/script.js` → `plausible.io/js/script.outbound-links.js` and `/api/event` →
`plausible.io/api/event`; the snippet in `src/routes/__root.tsx` points at those paths with
`data-api`. Blockers list `plausible.io` by domain, so a third-party snippet quietly loses a
share of visitors and a same-origin one does not.

Cookies are stripped on the way out. Everything else passes through, including the
`X-Forwarded-For` that Cloudflare sets — Plausible derives its daily visitor hash from that
header, so do not filter it.

The `outbound-links` script variant records clicks on links leaving the site as an
`Outbound Link: Click` goal, with no extra code.

**`src/content/privacy.md` names the provider and lists exactly what is collected.** Anything
that changes what the site measures changes that file in the same commit.

## Things that will otherwise cost you an hour

- **Don't add `devtools()` from `@tanstack/devtools-vite` to `vite.config.ts`.** It breaks
  `vite dev` with `Vite environment "ssr" is unavailable` and a 60s `getBuiltins` transport
  timeout — every request 500s, while `npm run build` stays perfectly green, because the plugin
  only runs in dev. It is not the nitro beta, the Vite version, or the presence of wrangler;
  all three were ruled out one at a time. The site isn't too simple to want router devtools
  anymore — there are parameterised routes and a server boundary now — the plugin is just
  broken until the timeout above is fixed.

- **`ERROR [nitro] Preview server exited with code 143` at the end of a build is normal.**
  Nitro spins up a preview server to prerender against and SIGTERMs it when done. The build
  exits 0 — check that, not the log.

- **`/js/script.js` 404s under `npm run dev`.** Vite's dev middleware claims `.js` URLs before
  nitro's route rules see them, so the analytics proxy only resolves in a real Worker:
  `npm run build && npx wrangler dev -c .output/server/wrangler.json`. Nothing is lost in dev —
  the Plausible script ignores localhost regardless.

- **`npx vite preview` serves pages with no CSS or JS.** `vite.config.ts` overrides nitro's
  preview command to mount an empty assets directory: the prerender crawl runs against that
  same server, and `wrangler dev` restarts on every write into the directory it serves assets
  from — which is the directory the crawl is filling. That cost one deploy and one PR run
  (issue #48). Use `npm run preview`, which runs `wrangler dev` against the generated config and
  serves the real assets.

- **`wrangler.jsonc` at the root is the *source*, not the deployable config.** Nitro reads it
  and emits `.output/server/wrangler.json` with `main` and `assets` rewritten to the right
  relative paths. Deploy with that one; `npm run deploy` already does.

- **A fresh custom domain can look dead from your machine while being perfectly live.** A
  resolver that cached the NXDOMAIN from before the record published will keep serving it —
  on a Tailscale tailnet, MagicDNS at `100.100.100.100` does exactly this, so `curl` reports
  "Could not resolve host" long after the site is up. Check with `dig @1.1.1.1` or
  `curl --resolve slackwater.xyz:443:<edge-ip>` before believing a deploy failed. On macOS,
  `sudo dscacheutil -flushcache && sudo killall -HUP mDNSResponder`.

- **`unstorage@2` alpha (via nitro) imports `destr` without declaring it**, so the vite config
  fails to load wherever `destr` isn't hoisted. `destr` is a direct dependency so the import
  resolves however npm lays out `node_modules`.

## Agent-readable pages

The homepage, About, Contact, Pricing, Support, Privacy and Accuracy support `Accept: text/markdown`, advertise their `.md` alternate, and vary both representations on `Accept`. Other pages retain HTML. `src/content/pricing.md` cites the US App Store listing and its verification date; check that live listing when changing prices. `src/content/home.md` describes the same product as the homepage; update both when features, compatibility or offline limits change. `/llms.txt` provides use cases and points to the relevant product and policy pages.

`src/worker.ts` wraps Nitro's Cloudflare preset before its asset shortcut. The negotiated document paths in `wrangler.jsonc` must run the Worker first; otherwise Cloudflare serves HTML assets without negotiation. Keep the preset alias in `vite.config.ts` compatible when upgrading Nitro. Missing HTML pages retain their 404 status and offer recovery links; clients requesting Markdown receive the recovery text as Markdown.

## Agents

`AGENTS.md` and `CLAUDE.md` point here so every harness follows the same instructions. An agent may open a pull request, push to its branch, and respond to review, but it never merges its own pull request.
