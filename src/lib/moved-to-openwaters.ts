import FORMER_BROWSE_PATHS from './former-browse-paths.json' with { type: 'json' }
import type { Kind } from './station'

/*
 * The tide and current pages live on openwaters.io, one language segment
 * deeper: `/tides/ca/bc/victoria/` here is `/tides/en/ca/bc/victoria/` there.
 * Every address this site answered for them goes there in one hop, including
 * the ones that used to redirect here first, so no old link takes two.
 */

export const OPEN_WATERS = 'https://openwaters.io'
/** The station directory, where every link to "the stations" lands. */
export const STATION_DIRECTORY = `${OPEN_WATERS}/tides/en/`
/** The JSON index of every station page, for agents that find a station by position. */
export const STATION_INDEX = `${OPEN_WATERS}/tides/_app/stations.json`
/** The only language openwaters.io publishes station pages in so far. */
const LANG = 'en'

const KIND_PATH = /^\/(tides|currents)(\/.*)?$/
const STATIONS_PATH = /^\/stations(?:\/.*)?$/
const MOMENT = /^(.*\/)(\d{4}-\d\d-\d\dT[^/]*)$/

/** Whether openwaters.io now answers `path`: anything under `/tides/`, `/currents/` or `/stations/`. */
export const movedToOpenWaters = (path: string) => KIND_PATH.test(path) || STATIONS_PATH.test(path)

/** The openwaters.io page for a slackwater.xyz station path, which starts /tides/ or /currents/. */
export function openWatersPath(path: string): string {
  const m = KIND_PATH.exec(path)
  if (!m) throw new Error(`Not a tide or current path: ${path}`)
  return `${OPEN_WATERS}/${m[1]}/${LANG}${m[2] ?? '/'}`
}

// The browse pages the site published under /stations/ before they moved to
// /tides/ and /currents/, each against its replacement. Search engines indexed
// them, so they keep answering. The table is frozen because the old addresses
// are a fixed set, keyed by country names no URL uses any more.
const FORMER_BROWSE: Record<string, string> = { '/stations/': '/tides/', ...FORMER_BROWSE_PATHS }

const redirect = (status: 301 | 302, location: string) =>
  new Response(null, {
    status,
    headers: {
      location,
      // A share link names no language, so its answer may one day depend on the reader's.
      'cache-control': status === 301 ? 'public, max-age=3600' : 'private, no-store',
    },
  })

/**
 * A redirect for a tide, current or /stations/ address, or undefined for every other path.
 *
 * A station, place, former or withheld address is a 301. The app's flat share
 * link (`/tides/<slug>/`, with or without a moment) names no language, so it
 * is a 302. A moment and the query string stay on the end when the target is
 * a station. Undefined when the catalogue has nothing there, so the site
 * answers its own 404.
 */
export async function openWatersRedirect(request: Request): Promise<Response | undefined> {
  const { pathname, search } = new URL(request.url)
  const slashed = pathname.endsWith('/') ? pathname : `${pathname}/`
  // The Markdown list of station places, which this site served beside /stations/.
  if (pathname === '/stations.md') return redirect(301, STATION_DIRECTORY + search)
  if (STATIONS_PATH.test(pathname)) {
    const target = FORMER_BROWSE[slashed]
    if (!target) return undefined
    // Loaded here, not at the top: the catalogue is megabytes the Worker must not decode at startup.
    const { locate } = await import('./resolve')
    // A former browse page whose replacement is no longer published 404s rather than sending a reader to another.
    if (locate(target.startsWith('/tides/') ? 'tide' : 'current', target)?.page !== 'place') return undefined
    return redirect(301, openWatersPath(target) + search)
  }

  const kindMatch = KIND_PATH.exec(pathname)
  if (!kindMatch) return undefined
  const kind: Kind = kindMatch[1] === 'tides' ? 'tide' : 'current'
  let path = slashed
  let moment = ''
  const m = MOMENT.exec(pathname.replace(/\/$/, ''))
  if (m) {
    path = m[1]
    moment = m[2]
  }
  const { index, locate } = await import('./resolve')
  const hit = locate(kind, path)
  if (!hit) return undefined
  if (hit.page === 'station') return redirect(301, openWatersPath(path) + moment + search)
  if (hit.page === 'place') return redirect(301, openWatersPath(path) + search)
  const flat = !path.slice(`/${kindMatch[1]}/`.length, -1).includes('/')
  const tail = index().byPath.has(hit.path) ? moment : ''
  return redirect(flat ? 302 : 301, openWatersPath(hit.path) + tail + search)
}
