import { loadCatalogue, loadMoved, loadWithheld } from './catalogue'
import { kindRoot, nearestPlace, placeTree } from './places'
import type { Kind, Station } from './station'

/*
 * The catalogue lookups that need no Start context. `catalogue-server.ts` wraps
 * them in server functions for the routes; the Worker's redirect to openwaters.io
 * calls them directly, before Start has set up a request, where a server function
 * throws. Nothing here may import `createServerFn`.
 */

export const index = (() => {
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
export const moved = (() => {
  let cache: Map<string, string> | undefined
  return () => (cache ??= loadMoved())
})()

/** The addresses of the routes the quality pass rejects, built once — see `loadWithheld`. */
const withheld = (() => {
  let cache: Map<string, string> | undefined
  return () => (cache ??= loadWithheld())
})()

/**
 * One kind's stations, and the place tree over them, built once each.
 *
 * Both are the same for every place page the prerender asks for, and
 * rebuilding the tree per page walked the whole catalogue once a page, which
 * put the first prerender past three seconds a page.
 */
export const memoByKind = <T,>(build: (kind: Kind) => T) => {
  const cache = new Map<Kind, T>()
  return (kind: Kind): T => {
    let held = cache.get(kind)
    if (!held) cache.set(kind, (held = build(kind)))
    return held
  }
}
export const stationsOfKind = memoByKind((kind) => [...index().bySlug.values()].filter((s) => s.kind === kind))
export const trees = memoByKind((kind) => placeTree(stationsOfKind(kind)))

/** What a path under a kind's index is, before any page is built from it. */
export type Located = { page: 'station'; station: Station } | { page: 'place' } | { page: 'redirect'; path: string }

/**
 * A place and a station can share a path's shape — `/tides/us/pa/` is a
 * subdivision, `/tides/jp/kushiro/` a station in a country the database gives
 * no subdivisions — so only the catalogue can say which a path is.
 *
 * A bare `/tides/<slug>/` is the address Slackwater's share sheet mints; it
 * answers with the station's path. A slug is never two letters, so it cannot
 * be read as a country.
 */
export function locate(kind: Kind, path: string): Located | undefined {
  const station = index().byPath.get(path)
  if (station?.kind === kind) return { page: 'station', station }
  if (path === kindRoot(kind) || trees(kind).has(path)) return { page: 'place' }
  const slug = path.slice(kindRoot(kind).length, -1)
  const flat = !slug.includes('/') && index().bySlug.get(`${kind}/${slug}`)
  if (flat) return { page: 'redirect', path: flat.path }
  const now = moved().get(path)
  if (now) {
    // A route can move and later be withheld, or move to a route this site
    // doesn't publish; send the reader to the nearest live page in one hop.
    const live = index().byPath.get(now)?.kind === kind || trees(kind).has(now)
    return { page: 'redirect', path: live ? now : nearestPlace(trees(kind), kind, withheld().get(now) ?? now) }
  }
  // Previously published routes can fail quality checks in a later release.
  // Keep their addresses answerable through the nearest place page.
  const gone = withheld().get(path)
  return gone ? { page: 'redirect', path: nearestPlace(trees(kind), kind, gone) } : undefined
}
