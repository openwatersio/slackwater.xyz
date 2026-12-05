/**
 * Live gauge readings from Stillwell, Open Waters' own store of water levels.
 *
 * CLIENT CODE. The reader's browser asks `api.openwaters.io`, which serves the
 * readings with their source's credit; nothing is prerendered or stored by the
 * site. A station's page asks only when `stillwellGauge` names a gauge for it.
 */
import type { Sample } from './predict'
import type { Station } from './station'

export const STILLWELL = 'https://api.openwaters.io/water-levels'

/**
 * How long past its newest reading a gauge from Stillwell speaks for. Longer
 * than the strip's own reach, because a reading has passed through its source,
 * Stillwell's poller and the API's cache before it gets here, and is often
 * older than that reach already. Until it runs out, the level at now is the
 * prediction plus the newest gap measured.
 */
export const STILLWELL_REACH_MS = 45 * 60_000

/**
 * The gauge Stillwell holds for a station, or undefined when the page should
 * not ask.
 *
 * A NOAA tide station that predicts from its own constituents is its own
 * gauge, under NOAA's station number. A subordinate station's heights are
 * offsets from another station's, so it has no gauge of its own; a merged
 * Canadian port asks DFO; and a station that names no chart datum has nothing
 * to check Stillwell's answer against.
 */
export function stillwellGauge(station: Station): string | undefined {
  if (station.source !== 'bundled' || station.kind !== 'tide') return undefined
  if (station.tideReduction || station.chs || !station.chartDatum) return undefined
  const number = /^noaa\/(\w+)$/.exec(station.id)?.[1]
  return number && `coops/${number}`
}

export interface StillwellLevels {
  /** Feet above the station's chart datum, oldest first. */
  readings: Sample[]
  /** The credit lines Stillwell asks to be shown with the readings. */
  attribution: string[]
}

/** The flags of readings worth drawing; Stillwell's others are ones it doubts or filled in. */
const KEPT = new Set(['good', 'preliminary'])

/**
 * A gauge's readings between two moments, in feet. Never throws.
 *
 * `none` when Stillwell does not know the gauge, `failed` for any other
 * request that did not answer, and `mismatch` when the answer is not on
 * `chartDatum` from the gauge's own frame: Stillwell's API notes say a
 * `source` frame can sit a few centimetres off the database's datum and an
 * unknown one can't be compared with predictions, and either would draw as a
 * constant gap that is not in the water.
 */
export async function fetchStillwellLevels(
  gauge: string,
  chartDatum: string,
  from: Date,
  to: Date,
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<StillwellLevels | 'none' | 'failed' | 'mismatch'> {
  try {
    const res = await fetcher(
      `${STILLWELL}/stations/${gauge}/levels?start=${from.toISOString()}&end=${to.toISOString()}&units=feet`,
      { signal },
    )
    if (res.status === 404) return 'none'
    if (!res.ok) return 'failed'
    const body: unknown = await res.json()
    if (!body || typeof body !== 'object') return 'failed'
    const { datum, frame, levels, attribution } = body as Record<string, unknown>
    if (!Array.isArray(levels)) return 'failed'
    if (datum !== chartDatum || frame !== 'gauge') return 'mismatch'
    const readings: Sample[] = []
    for (const row of levels as ({ time?: unknown; level?: unknown; flag?: unknown } | null)[]) {
      if (!row || typeof row.time !== 'string' || typeof row.level !== 'number' || !KEPT.has(String(row.flag))) continue
      const time = new Date(row.time)
      if (!Number.isFinite(time.getTime()) || !Number.isFinite(row.level) || time < from || time > to) continue
      readings.push({ time, level: row.level })
    }
    return {
      readings: readings.sort((a, b) => a.time.getTime() - b.time.getTime()),
      attribution: Array.isArray(attribution) ? attribution.filter((line): line is string => typeof line === 'string') : [],
    }
  } catch {
    return 'failed'
  }
}
