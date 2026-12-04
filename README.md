# slackwater.xyz

The landing page for **Slackwater** — offline tide and current predictions. Tides worldwide,
currents across the US and Canada.

**Live at <https://slackwater.xyz>**

## What this is

The marketing site — and, now, a page per station. It explains the app, points people at the
App Store, and prerenders a page under its country and subdivision (`/tides/us/pa/bridesburg/`, `/currents/ca/bc/dodd-narrows/`) for 9,536 stations — a
real computed curve for 8,653 of them, and identity only for 883 Canadian ones: the
share-landing surface for anyone sent a link, and indexable content the site previously had
none of.

The landing page is the app's own screenshots around one call to action — real output from
`slackwater-ios`'s screenshot walk, not mockups. Every station page computes a real prediction
in your browser from bundled harmonic constituents or NOAA's subordinate current tables, the same way the app does. A site whose
argument is "correct, and it works with no signal" demonstrates that on every station rather than
asserting it.

The corpus is every station the station database routes, less two groups it withholds: 674
rows whose GESLA provider forbids commercial use and the 822 the database's own quality pass
rejects. A rejected station's address still answers — a 301 to the nearest place page above it,
because some of them were pages here before the site read the whole corpus.

9,536 pages: 8,653 get a computed curve, and 883 Canadian (CHS) stations get identity
only: the 24 current gates and the 859 tide ports with no predictable provider row. DFO's
terms don't allow re-serving predictions, so no CHS prediction is prerendered anywhere; the
reader's own browser fetches DFO's published numbers and draws them. Where the database
merges a CHS record with a provider row that has harmonic constituents, as it does for 198
of the 1,057 Canadian tide ports (Victoria, Vancouver, Comox and Nanaimo among them), the
page ships that row's computed curve under the CHS record's name and position, and the
browser then puts CHS's published day in place of the computed chart and table rows for
the hours DFO sent, joined to the computed days either side, as the refined data. Every Canadian tide port the database routes gets a page. Arran Rapids is published as a CHS identity, with official predictions fetched in the reader’s browser.

## The two surfaces

Slackwater is two separate things, and confusing them is the easiest mistake to make here.

| | Where | What it is |
|---|---|---|
| **This site** | `slackwater.xyz` — this repo | Explains the app, drives installs, and serves a real prediction for every station it has data for. |
| **iOS app** | [`openwatersio/slackwater-ios`](https://github.com/openwatersio/slackwater-ios) | The product. The only surface that can be paid. |

## How it's built

**TanStack Start** (React + Vite, nitro), prerendered and deployed as a **Cloudflare Worker**
on the apex as a Worker custom domain. A Worker rather than a static host, because the page is
not the only thing this origin serves.

TanStack rather than Astro is deliberate: `openwaters.io` is Astro, but the direction of travel
is TanStack, and `sailingnaturali/web` already runs this stack.

Visits are counted with Plausible, proxied through the Worker so the script and its event
endpoint are same-origin. No cookies, no persistent identifier, nothing stored on your device
— the [privacy policy](https://slackwater.xyz/privacy) says exactly what is collected.

## Design rules

Every page **matches the app in look and data, not in depth** — the station pages render the
same computed curve the app does, and the landing page shows the app itself, but none of them
are the app.

- **Dark only**, because the app is. A light theme is wanted eventually, so colour goes through
  the tokens in `src/styles.css` and never a literal hex in a component.
- **System font.** A page selling "no spinner, nothing to load" should not block on a webfont.
- **Colour is state, form is kind.** Green is slack and only slack; direction is a single
  signed blue/amber axis; steel means unknown. Nothing is ever coloured by what it *is*.
- **The speed ramp is anchored to capability, not quantiles** — 0.5 kn slack, 3 kn a paddler
  can't make way against, 6 kn a small displacement craft can't stem, 16 kn Sechelt Rapids.
  That the colour says something specific about whether you can go is the whole point of it.
- **The wordmark never breaks.** One word, capital S, lowercase w, `whitespace-nowrap`.

## Development

```bash
npm install
npm run dev    # http://localhost:5174
```

Layout, testing, deploys, and the handful of gotchas that will otherwise cost you an hour are
in [CONTRIBUTING.md](CONTRIBUTING.md). If you are an AI agent working in this repo, read
[AGENTS.md](AGENTS.md) first.

Every merge to `main` runs the checks and deploys the site. The same workflow rebuilds nightly so dates in prerendered pages stay current.

This repo is public because a marketing site has nothing to hide, not because it is looking for
contributors.

## License

slackwater.xyz is © Open Water Software, LLC. The code is [MIT](LICENSE). The site's written content is [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Tide and current data on the station pages keeps each station's license from [the tide database](https://github.com/openwatersio/slackwater-database). Neither license covers the Slackwater and Open Waters names, logos, app icons, or the [Google Play badge](https://play.google.com/intl/en_us/badges/static/images/badges/en_badge_web_generic.png).
