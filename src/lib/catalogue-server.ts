import { createServerFn } from '@tanstack/react-start'
import { loadCatalogue, loadMoved, loadWithheld } from './catalogue'
import { KING_TIDE_REGIONS, kingTidePath } from './king-tide-regions'
import { kingTideHub, kingTideRegionPage, type KingTidePage } from './king-tides'
import { bearing, distanceNm, nearby } from './nearby'
import { PASS_GUIDES, type PassGuide } from './passes'
import { kindRoot, nearestPlace, parentPath, placeTree, type Place } from './places'
import type { Kind, Station } from './station'
import { slackGuide, type SlackGuide } from './slack-guide'
import { SERVER_NOW } from './use-live-now'
import type { StationsSearchParams } from '@slackwater/react'
import { stillwellGauge } from './stillwell'

/**
 * The only way a route may reach the catalogue.
 *
 * Route loaders are isomorphic — they also run on the client during
 * client-side navigation — so a plain function wrapping `loadCatalogue()`
 * still ends up imported into the client bundle even behind
 * `createServerOnlyFn`, which only guards the call at runtime, not the import
 * at build time. `createServerFn` is the boundary that actually code-splits:
 * the client gets an RPC stub, and this handler — with the whole tide
 * database behind it — never ships. Routes call this; nothing else imports
 * `catalogue.ts` directly except this file and the build-time sitemap and
 * prerender-list generators.
 */
const index = (() => {
  let cache: { bySlug: Map<string, Station>; byPath: Map<string, Station> } | undefined
  return () => {
    if (!cache) {
      cache = { bySlug: new Map(), byPath: new Map() }
      for (const s of loadCatalogue()) {
        cache.bySlug.set(`${s.kind}/${s.slug}`, s)
        cache.byPath.set(s.path, s)
      }
    }
    return cache
  }
})()

/** Where a route's former addresses point now, built once — see `loadMoved`. */
const moved = (() => {
  let cache: Map<string, string> | undefined
  return () => (cache ??= loadMoved())
})()

/** The addresses of the routes the quality pass rejects, built once — see `loadWithheld`. */
const withheld = (() => {
  let cache: Map<string, string> | undefined
  return () => (cache ??= loadWithheld())
})()

/** One row of the browse index: enough to render a link, and nothing else. */
export interface StationRow {
  slug: string
  path: string
  name: string
  region?: string
  /** Live gauge expected when reporting. Only included on a browse row when true. */
  live?: true
}

const toRow = (s: Pick<Station, 'slug' | 'path' | 'name' | 'region'>): StationRow => ({
  slug: s.slug,
  path: s.path,
  name: s.name,
  ...(s.region ? { region: s.region } : {}),
})

/** A tide listing can use the catalogue's gauge metadata before the browser asks the provider. */
function marked(row: StationRow, station: Station): StationRow {
  if (station.kind !== 'tide' || (station.source === 'chs' && station.derived)) return row
  const chs = station.source === 'chs' ? station : station.chs
  const chsAvailable = chs?.chsCode && chs.chsLive?.available === true
  return stillwellGauge(station) || chsAvailable ? { ...row, live: true } : row
}

/**
 * The same row, headed by jurisdiction where the water does not name itself.
 *
 * A page that spans jurisdictions wants them as headings: Japan's stations
 * have no other structure, and a US state code still tells a reader something
 * on a country page. A page already titled for one jurisdiction does not —
 * see the subdivision branch below.
 */
const toAreaRow = (s: Pick<Station, 'slug' | 'path' | 'name' | 'region' | 'area'>): StationRow =>
  toRow({ ...s, region: s.region ?? s.area })

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)

/** One child page of a browse index: a country, or a subdivision of one. */
export interface PlaceLink {
  href: string
  name: string
  count: number
  /** Only countries carry one; subdivisions are already under their country. */
  continent?: string
}

/** A link one level up, or one step of a breadcrumb. */
export interface Crumb {
  href: string
  label: string
}

/** What one page of the browse hierarchy renders. */
export interface PlaceIndex {
  /** The place this page is of, short — "Washington". Absent on the worldwide index, which is of no place. */
  name?: string
  /** The same place with its country, for the heading — "Washington, United States". */
  title?: string
  /** The page one level up, resolved here because only this side knows the names. */
  up?: Crumb
  /** Every page above this one, from the kind's index down. Empty on the index itself. */
  crumbs: Crumb[]
  /** Who published the predictions under this page, most stations first. */
  sources: string[]
  /** The same place's page for the other kind, where it has one. */
  other?: { href: string; count: number }
  /** The place's king tide page, where it has one. */
  kingTides?: string
  /** Pages below this one. Empty on a page that holds stations and nothing else. */
  places: PlaceLink[]
  /** The stations that live on this page rather than on a child of it. */
  rows: StationRow[]
  /** Every station under this page, child pages included. */
  count: number
}

/**
 * One kind's stations, and the place tree over them, built once each.
 *
 * Both are the same for every place page the prerender asks for, and
 * rebuilding the tree per page walked the whole catalogue once a page, which
 * put the first prerender past three seconds a page.
 */
const memoByKind = <T,>(build: (kind: Kind) => T) => {
  const cache = new Map<Kind, T>()
  return (kind: Kind): T => {
    let held = cache.get(kind)
    if (!held) cache.set(kind, (held = build(kind)))
    return held
  }
}
const stationsOfKind = memoByKind((kind) => [...index().bySlug.values()].filter((s) => s.kind === kind))
const trees = memoByKind((kind) => placeTree(stationsOfKind(kind)))
/** Each place page's stations and child places, grouped once rather than filtered per page. */
const children = memoByKind((kind) => {
  const out = new Map<string, { places: Place[]; stations: Station[] }>()
  const at = (path: string) => {
    let held = out.get(path)
    if (!held) out.set(path, (held = { places: [], stations: [] }))
    return held
  }
  for (const p of trees(kind).values()) at(p.up).places.push(p)
  for (const s of stationsOfKind(kind)) at(parentPath(s.path)).stations.push(s)
  return out
})

/**
 * Who a station's predictions come from, in the words a place page uses.
 *
 * A tide row names its publisher. A NOAA current row does not, because the
 * NOAA bundle is the only place bundled currents come from — the same reason
 * the station page says "NOAA harmonic constituents" without reading a field.
 */
const NOAA = 'US National Oceanic and Atmospheric Administration'
const sourceOf = (s: Station) =>
  s.source === 'chs' ? 'Canadian Hydrographic Service' : s.kind === 'tide' ? s.publisher || undefined : NOAA

/** Each place page's publishers by station count, the kind's index included, tallied once. */
const sources = memoByKind((kind) => {
  const out = new Map<string, Map<string, number>>()
  for (const s of stationsOfKind(kind)) {
    const source = sourceOf(s)
    if (!source) continue
    for (let p = parentPath(s.path); p.length >= kindRoot(kind).length; p = parentPath(p)) {
      let tally = out.get(p)
      if (!tally) out.set(p, (tally = new Map()))
      tally.set(source, (tally.get(source) ?? 0) + 1)
    }
  }
  return out
})

const otherKind = (kind: Kind): Kind => (kind === 'tide' ? 'current' : 'tide')

const rootLabel = (kind: Kind) => (kind === 'tide' ? 'Tide stations' : 'Current stations')

/** The pages above `path`, from the kind's index down to its parent. */
function crumbs(kind: Kind, path: string): Crumb[] {
  const tree = trees(kind)
  const out: Crumb[] = []
  for (let p = parentPath(path); tree.has(p); p = parentPath(p)) out.unshift({ href: p, label: tree.get(p)!.name })
  return [{ href: kindRoot(kind), label: rootLabel(kind) }, ...out]
}

/**
 * One page of the geographic browse hierarchy: `/tides/`, a country under it,
 * or a subdivision under that.
 *
 * The whole point of this function is what it does NOT return. A flat index
 * of every station serialised 4,792 rows into one page's loader data — 322 KB
 * of a 922 KB page, for a list nothing on the client ever reads back. Asking
 * for one place at a time keeps both the rendered list and that payload
 * proportional to the place, so neither grows when the corpus does. See #33.
 *
 * `undefined` for a path that is no place, so the route can 404 rather than
 * render an empty page for any URL that parses.
 */
function placeIndex(kind: Kind, path: string): PlaceIndex | undefined {
  const root = path === kindRoot(kind)
  const place = trees(kind).get(path)
  if (!root && !place) return undefined
  const below = children(kind).get(path) ?? { places: [], stations: [] }
  const subdivision = place && place.up !== kindRoot(kind)
  const trail = place ? crumbs(kind, path) : []
  const tally = sources(kind).get(path) ?? new Map<string, number>()
  const there = kindRoot(otherKind(kind)) + path.slice(kindRoot(kind).length)
  const other = root ? undefined : trees(otherKind(kind)).get(there)
  const king = KING_TIDE_REGIONS.find((r) => r.directory === path)
  return {
    ...(place ? { name: place.name, title: place.title, up: trail.at(-1) } : {}),
    crumbs: trail,
    sources: [...tally].sort(([, a], [, b]) => b - a).map(([name]) => name),
    ...(other ? { other: { href: other.path, count: other.count } } : {}),
    ...(king ? { kingTides: kingTidePath(king) } : {}),
    places: below.places
      .map((p) => ({ href: p.path, name: p.name, count: p.count, ...(p.continent ? { continent: p.continent } : {}) }))
      .sort(byName),
    // Water headings only on a subdivision. The jurisdiction is the page's own
    // title, so repeating it says nothing — and the provider rows near a border
    // carry the neighbouring one, which on a page titled "BC, Canada" reads as a
    // contradiction rather than a heading. `area` is dropped there for that
    // reason; `region` is the water and stays.
    rows: below.stations.map((s) => marked((subdivision ? toRow : toAreaRow)(s), s)).sort(byName),
    count: root ? stationsOfKind(kind).length : place!.count,
  }
}

/**
 * The nearest stations of the same kind, for the "Nearby" list on a station page.
 *
 * Server-side for the same reason as everything else here: answering it needs
 * the whole catalogue in memory, and the page needs only six names.
 *
 * One scan of the station's own kind per request, against the memoised
 * `stationsOfKind` list, NOT an all-pairs map built on first use. The map put
 * the whole cost on the first station page each Worker isolate served, and
 * when the corpus grew that request ran out of CPU and Cloudflare answered
 * it with error 1102. Nor a per-request copy of the catalogue: spreading it
 * into a fresh array and ranking it for every page is what once broke the
 * prerender.
 */
const neighbours = (station: Station) => nearby(station, stationsOfKind(station.kind))

/**
 * A neighbour carries its position and its leg from the page's station.
 *
 * Only the nearby list is widened, NOT `StationRow`: a browse page serialises
 * every row it lists into its loader data, and four more numbers each is the
 * payload growing by more than half for fields that page never renders.
 */
export interface NearbyRow extends StationRow {
  latitude: number
  longitude: number
  /** Great-circle distance from the page's station, nautical miles. */
  nm: number
  /** Initial course FROM the page's station TO this one, degrees true. */
  bearing: number
}

function nearbyRows(station: Station): NearbyRow[] {
  return neighbours(station).map((s) => ({
    ...toRow(s),
    latitude: s.latitude,
    longitude: s.longitude,
    nm: distanceNm(station, s),
    bearing: bearing(station, s),
  }))
}

/** What a path under `/tides/` or `/currents/` is. */
export type Resolved =
  | { page: 'station'; station: Station; nearby: NearbyRow[]; crumbs: Crumb[]; guide?: PassGuide }
  | { page: 'place'; path: string; index: PlaceIndex }
  | { page: 'redirect'; path: string }

/**
 * One lookup for every page under a kind's index.
 *
 * A place and a station can share a path's shape — `/tides/us/pa/` is a
 * subdivision, `/tides/jp/kushiro/` a station in a country the database gives
 * no subdivisions — so only the catalogue can say which a path is.
 *
 * A bare `/tides/<slug>/` is the address Slackwater's share sheet mints, and it
 * answers with the station's path so the route can send the reader there. A
 * slug is never two letters, so it cannot be read as a country.
 */
export const resolvePath = createServerFn({ method: 'GET' })
  .validator((data: { kind: Kind; path: string }) => data)
  .handler(({ data: { kind, path } }): Resolved | undefined => {
    const station = index().byPath.get(path)
    if (station?.kind === kind) {
      const guide = PASS_GUIDES.get(station.legacyId ?? station.id)
      return { page: 'station', station, nearby: nearbyRows(station), crumbs: crumbs(kind, path), ...(guide ? { guide } : {}) }
    }
    const place = placeIndex(kind, path)
    if (place) return { page: 'place', path, index: place }
    const slug = path.slice(kindRoot(kind).length, -1)
    const flat = !slug.includes('/') && index().bySlug.get(`${kind}/${slug}`)
    if (flat) return { page: 'redirect', path: flat.path }
    const now = moved().get(path)
    if (now) return { page: 'redirect', path: now }
    // Previously published routes can fail quality checks in a later release.
    // Keep their addresses answerable through the nearest place page.
    const gone = withheld().get(path)
    return gone ? { page: 'redirect', path: nearestPlace(trees(kind), kind, gone) } : undefined
  })

/** One kind's share of the `/stations/` hub: its total and its biggest places. */
export interface HubKind {
  href: string
  count: number
  top: PlaceLink[]
}

/**
 * The `/stations/` hub: each kind's count and the countries with the most
 * stations, so the page links somewhere a searcher wants to go rather than
 * only to the two indexes. Counts come from the catalogue so they never go
 * stale against it.
 */
export const stationsHub = createServerFn({ method: 'GET' }).handler(() => {
  const hub = (kind: Kind): HubKind => ({
    href: kindRoot(kind),
    count: stationsOfKind(kind).length,
    top: [...(children(kind).get(kindRoot(kind))?.places ?? [])]
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 12)
      .map((p) => ({ href: p.path, name: p.name, count: p.count })),
  })
  return { tide: hub('tide'), current: hub('current') }
})

export const stationBySlug = createServerFn({ method: 'GET' })
  .validator((data: { kind: Kind; slug: string }) => data)
  .handler(({ data }) => {
    const station = index().bySlug.get(`${data.kind}/${data.slug}`)
    if (station) return station
    const destination = moved().get(`${kindRoot(data.kind)}${data.slug}/`)
    return destination ? index().byPath.get(destination) : undefined
  })

export const reactStation = createServerFn({ method: 'GET' })
  .validator((data: { kind: Kind; id: string }) => data)
  .handler(async ({ data }) => {
    if (!import.meta.env.DEV) throw new Error('Station preview is only available in development.')
    return (await import('./react-catalogue')).getReactStation(data)
  })

export const reactStations = createServerFn({ method: 'GET' })
  .validator((data: { kind: Kind; params: StationsSearchParams; predictionsOnly?: boolean }) => data)
  .handler(async ({ data }) => {
    if (!import.meta.env.DEV) throw new Error('Station preview is only available in development.')
    return (await import('./react-catalogue')).listReactStations(data)
  })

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
