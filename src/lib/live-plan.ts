/**
 * What to ask DFO's gauge for next, and when. Pure, so the rule can be read
 * and tested without a browser; `use-live-readings.ts` carries it out.
 *
 * The web shows two days of live readings at most, and only over hours the
 * strip already has predictions for: a reading is drawn against a prediction,
 * and no prediction is fetched to make room for one.
 */
import type { LiveResolution } from './iwls'

/** The first request's reach behind now: enough to fill the strip's opening view. */
export const LIVE_FIRST_HOURS = 12
/** The furthest behind now the page ever asks for. */
export const LIVE_MAX_HOURS = 48
/** How old the last answer may get, on a visible page, before the newest water is asked for again. */
export const LIVE_REFRESH_MS = 10 * 60_000

/** A refresh's own reach; a longer absence reaches back to the last answer instead. */
export const LIVE_REFRESH_HOURS = 1
/** The pause before a failed request is asked again, and how many times in a row at that pace before waiting a full refresh. */
export const LIVE_RETRY_MS = 60_000
export const LIVE_RETRIES = 3

const HOUR = 3_600_000

export interface LiveAsk {
  from: Date
  to: Date
  resolution: LiveResolution
}

/** The hours already asked for, and when the newest of them was. */
export interface LiveHave {
  from: Date
  to: Date
  fetchedAt: Date
}

/**
 * The next request, or undefined when there is nothing to ask. `covered` is
 * the span the strip has predictions for. `overlap` is how far a refresh looks
 * back over hours already asked for, for a source whose readings reach it late:
 * without it, readings that arrived after the last answer would never be asked for.
 */
export function nextLiveAsk(now: Date, covered: { from: Date; to: Date }, have?: LiveHave, overlap = 0): LiveAsk | undefined {
  const at = now.getTime()
  if (covered.from.getTime() > at || covered.to.getTime() < at) return undefined
  const back = (hours: number) => new Date(Math.max(at - hours * HOUR, covered.from.getTime()))
  if (!have) return { from: back(LIVE_FIRST_HOURS), to: now, resolution: 'FIVE_MINUTES' }
  if (at - have.fetchedAt.getTime() >= LIVE_REFRESH_MS) {
    // From the last answer when that is further back than a refresh reaches, so a long absence leaves no hole.
    const from = new Date(Math.max(Math.min(at - LIVE_REFRESH_HOURS * HOUR, have.to.getTime() - overlap), back(LIVE_MAX_HOURS).getTime()))
    return { from, to: now, resolution: 'FIVE_MINUTES' }
  }
  const floor = back(LIVE_MAX_HOURS)
  // Fifteen minutes is fine enough behind the opening view, and inside the strip's reach across a hole.
  if (have.from.getTime() - floor.getTime() >= 60_000) return { from: floor, to: have.from, resolution: 'FIFTEEN_MINUTES' }
  return undefined
}
