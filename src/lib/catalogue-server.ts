import { createServerFn } from '@tanstack/react-start'
import { KING_TIDE_REGIONS } from './king-tide-regions'
import { kingTideHub, kingTideRegionPage, type KingTidePage } from './king-tides'
import { index } from './resolve'
import type { Kind } from './station'
import { slackGuide, type SlackGuide } from './slack-guide'
import { SERVER_NOW } from './use-live-now'

/*
 * The only way a route may reach the catalogue.
 *
 * Route loaders are isomorphic — they also run on the client during
 * client-side navigation — so a plain function wrapping `loadCatalogue()`
 * still ends up imported into the client bundle even behind
 * `createServerOnlyFn`, which only guards the call at runtime, not the import
 * at build time. `createServerFn` is the boundary that actually code-splits:
 * the client gets an RPC stub, and this handler — with the whole tide
 * database behind it — never ships. Routes call this. The catalogue itself is
 * read through `resolve.ts`, which the Worker's redirect also calls, and by the
 * build-time sitemap and prerender-list generators.
 */

/**
 * The stations `/learn/slack-water/` reads. Deception Pass is the pass the
 * guide is built around; Deception Pass State Park is the nearest tide gauge
 * with its own harmonics, so its highs and lows are its own. The duration
 * rows run from a pass that barely pauses to a broad channel that lingers.
 */
const GUIDE = {
  current: 'deception-pass-narrows',
  tide: 'deception-pass-state-park',
  durations: [
    'deception-pass-narrows',
    'cape-cod-canal-railroad-bridge-midchannel',
    'hell-gate',
    'the-race',
    'golden-gate-bridge-0-46-nm-e-of',
  ],
}

/**
 * The slack-water guide's numbers, from the build clock.
 *
 * Throws on a missing or non-harmonic station rather than rendering a guide
 * with a hole in it: a database release that drops one of these should fail
 * the build, not ship a paragraph about a station that is not there.
 */
export const slackGuideData = createServerFn({ method: 'GET' }).handler((): SlackGuide => {
  const get = (kind: Kind, slug: string) => {
    const s = index().bySlug.get(`${kind}/${slug}`)
    if (s?.source !== 'bundled') throw new Error(`slack guide: no bundled ${kind} station ${slug}`)
    return s
  }
  return slackGuide(
    { current: get('current', GUIDE.current), tide: get('tide', GUIDE.tide), durations: GUIDE.durations.map((s) => get('current', s)) },
    SERVER_NOW,
  )
})

/** The king tide hub, or one state's page by slug. Neither reads a clock. */
export const kingTidePage = createServerFn({ method: 'GET' })
  .validator((data: { slug?: string }) => data)
  .handler(({ data: { slug } }): KingTidePage | undefined => {
    const get = (path: string) => {
      const s = index().byPath.get(path)
      if (s?.source !== 'bundled') throw new Error(`king tides: no bundled station at ${path}`)
      return s
    }
    if (slug === undefined) return kingTideHub(get)
    const region = KING_TIDE_REGIONS.find((r) => r.slug === slug)
    return region && kingTideRegionPage(region, get)
  })
