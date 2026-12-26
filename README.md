# slackwater.xyz

The landing page for **Slackwater** — offline tide and current predictions. Tides worldwide,
currents across the US and Canada.

**Live at <https://slackwater.xyz>**

## What this is

The marketing site. It explains the app and points people at the App Store, with guides, king
tide pages and the app's support and privacy pages beside it.

The tide and current station pages live on openwaters.io, at `/tides/en/` and `/currents/en/`.
Every station, place and `/stations/` address this site published redirects there permanently in
one hop, and the app's flat share links (`slackwater.xyz/tides/<slug>/`) redirect there
temporarily, while still opening the app for anyone who has it.
[CONTRIBUTING.md](CONTRIBUTING.md#station-pages-live-on-openwatersio) has the rules.

The landing page is the app's own screenshots around one call to action — real output from
`slackwater-ios`'s screenshot walk, not mockups.

## The two surfaces

Slackwater is two separate things, and confusing them is the easiest mistake to make here.

| | Where | What it is |
|---|---|---|
| **This site** | `slackwater.xyz` — this repo | Explains the app and drives installs. |
| **iOS app** | [`openwatersio/slackwater-ios`](https://github.com/openwatersio/slackwater-ios) | The product. The only surface that can be paid. |

## How it's built

**TanStack Start** (React + Vite, nitro), prerendered and deployed as a **Cloudflare Worker**
on the apex as a Worker custom domain. A Worker rather than a static host, because the page is
not the only thing this origin serves.

TanStack rather than Astro is deliberate: `openwaters.io` is Astro, but the direction of travel
is TanStack, and `sailingnaturali/web` already runs this stack.

Visits are counted with Plausible, proxied through the Worker so the script and its event
endpoint are same-origin. Plausible uses no cookies or persistent identifiers. The [privacy policy](https://slackwater.xyz/privacy/) explains what the site collects and how the browser remembers your language choice.

## Design rules

Every page **matches the app in look and data, not in depth** — the landing page shows the app
itself, but no page is the app.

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

slackwater.xyz is © Open Water Software, LLC. The code is [MIT](LICENSE). The site's written content is [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Tide and current data keeps each station's license from [the tide database](https://github.com/openwatersio/slackwater-database). Neither license covers the Slackwater and Open Waters names, logos, app icons, or the [Google Play badge](https://play.google.com/intl/en_us/badges/static/images/badges/en_badge_web_generic.png).
