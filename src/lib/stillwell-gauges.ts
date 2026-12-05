/**
 * Which gauge in Stillwell a tide station's page asks for live readings.
 *
 * `tools/fetch-stillwell-gauges.mjs` reads Stillwell's published station list
 * and writes the answer to `src/data/stillwell-gauges.json`, which the
 * catalogue reads as it builds each station. The page then asks only for
 * stations that have a gauge it can draw from, and every other page asks
 * nothing.
 */

/** The columns of Stillwell's `stations.parquet` the list is picked from. */
export interface GaugeRow {
  id: string
  tide_station: string | null
  live: boolean | null
  commercial_use: boolean | null
  status: string | null
  /** When the series' first value is, or null while it holds none. */
  first: string | null
  interval_s: number | null
  frame: string | null
  chart_datum: string | null
  preferred: string | null
}

export interface Gauge {
  /** The gauge's id in Stillwell, such as `coops/9447130`. */
  gauge: string
  /** The chart datum its levels come on; the page asks only when this is the station's own. */
  datum: string
}

/**
 * The slowest a gauge may report and still be listed. The strip breaks its
 * live line at any hole longer than its `LIVE_FRESH_MS`, so a slower gauge
 * would draw nothing.
 */
export const GAUGE_MAX_INTERVAL_S = 15 * 60

/**
 * One gauge for each tide station that has one the page can draw from: live,
 * active, holding values, free to use commercially, fast enough, and with
 * levels in the gauge's own frame. Stillwell's API notes say a `source` frame
 * can sit a few centimetres off the database's datum and an unknown one can't
 * be compared with predictions, and either would draw as a constant gap that
 * is not in the water.
 */
export function pickGauges(rows: GaugeRow[]): Record<string, Gauge> {
  const usable = rows.filter(
    (r) =>
      r.live === true && r.commercial_use === true && r.status === 'active' && r.first !== null &&
      r.tide_station && r.chart_datum && r.frame === 'gauge' &&
      r.interval_s !== null && r.interval_s <= GAUGE_MAX_INTERVAL_S,
  )
  // The series its gauge prefers, then the one that reports most often, then by id.
  usable.sort(
    (a, b) =>
      Number(b.preferred === b.id) - Number(a.preferred === a.id) ||
      a.interval_s! - b.interval_s! ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )
  const picked = new Map<string, Gauge>()
  for (const r of usable) if (!picked.has(r.tide_station!)) picked.set(r.tide_station!, { gauge: r.id, datum: r.chart_datum! })
  return Object.fromEntries([...picked].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
}
