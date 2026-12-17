import { hasPredictions, type Kind, type Station } from './station'

const ORIGIN = 'https://slackwater.xyz'
// The database's own section, as the OpenCPN dataset cites it: the sources carry different
// licences and attribution requirements, and that section names them.
const LICENSE = 'https://github.com/openwatersio/slackwater-database#license'

/** One station page, as `/stations.json` lists it. */
export interface IndexedStation {
  /**
   * The station's ID in the Slackwater database: `noaa/9447130`, `chs-dodd-narrows`. The Open
   * Waters tides API and `@slackwater/react` take it with the endpoint or component for its
   * `kind`, tide or current. Unique only together with `kind`.
   */
  id: string
  kind: Kind
  /**
   * Whether Slackwater predicts it (`hasPredictions`). False for a CHS station, whose constants
   * the database may not re-serve, and for a derived gate, which has no station of its own, so a
   * widget given its ID shows only why it has no curve.
   */
  predictions: boolean
  /** The station page's path on slackwater.xyz, which redirects to its page on openwaters.io. */
  path: string
  name: string
  latitude: number
  longitude: number
  /** Its notice's position in `attributions`. */
  attribution: number
}

/** The document at `/stations.json`. */
export interface StationIndex {
  origin: string
  license: string
  /**
   * The notices the stations' licences ask anyone redistributing them to display, each once.
   * A handful of strings serve every station, so listing them per station would multiply the file.
   */
  attributions: string[]
  stations: IndexedStation[]
}

// Four decimal places is about 10 m, closer than any station needs to be placed.
const round = (degrees: number) => Math.round(degrees * 1e4) / 1e4

/**
 * Every station page with its position and attribution, so another site can link a place to
 * the station pages near it. Built from the catalogue the redirect reads, so it lists
 * the pages the redirect answers for. The database's rule for redistributing a station is to display its
 * attribution, so a station without one fails the build rather than publish without it.
 */
export function buildStationIndex(stations: Station[], attributionOf: (id: string) => string): string {
  // A consumer keys a station on its kind and ID, so one on two routes would lose one of them.
  const seen = new Set<string>()
  for (const s of stations) {
    const key = `${s.kind}:${s.id}`
    if (seen.has(key)) throw new Error(`station-index: ${key} is on more than one route`)
    seen.add(key)
  }
  const attributions: string[] = []
  const position = new Map<string, number>()
  const noticeOf = (s: Station) => {
    const notice = attributionOf(s.id)
    if (!notice.trim()) throw new Error(`station-index: no attribution for ${s.id}`)
    let at = position.get(notice)
    if (at === undefined) {
      at = attributions.push(notice) - 1
      position.set(notice, at)
    }
    return at
  }
  const listed = stations.map((s) => ({
    id: s.id,
    kind: s.kind,
    predictions: hasPredictions(s),
    path: s.path,
    name: s.name,
    latitude: round(s.latitude),
    longitude: round(s.longitude),
    attribution: noticeOf(s),
  }))
  const index: StationIndex = { origin: ORIGIN, license: LICENSE, attributions, stations: listed }
  return `${JSON.stringify(index)}\n`
}
