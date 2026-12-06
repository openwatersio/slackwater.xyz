/**
 * Where a station's live readings come from. `use-live-readings.ts` decides
 * when to ask and what to do with an answer; a source only knows how to ask.
 *
 * CLIENT CODE: every source here is a plain browser request, made by the
 * reader's own browser and never prerendered, proxied or stored by us.
 */
import { enqueueDfo } from './dfo-queue'
import { fetchPortLive, type IwlsPort } from './iwls'
import type { LiveAsk } from './live-plan'
import type { Sample } from './predict'
import { fetchStillwellLevels, STILLWELL_LATE_MS, type StillwellGauge } from './stillwell'

/**
 * What a source said: readings, possibly none, that stand for the whole span
 * asked; readings from a source that is `behind`, which add to what is held,
 * replace nothing and leave the span to be asked again; `failed`, worth asking again; or `none`, that it has no
 * gauge for this station and never will this visit.
 */
export type LiveAnswer = Sample[] | { behind: Sample[] } | 'failed' | 'none'

export interface LiveFetcher {
  /** Names the station and the source. A different key means different water, and the readings held are let go. */
  key: string
  ask(ask: LiveAsk, signal: AbortSignal): Promise<LiveAnswer>
  /** How far a refresh looks back over hours already asked for, where readings reach the source late. */
  overlap?: number
  /** Runs a request in turn with the page's other requests to the same service, where that service limits them. */
  queue?: <T>(request: () => Promise<T>) => Promise<T>
}

/** DFO's gauge for a port, one request at a time with the page's other requests to DFO. */
export function dfoLive(port: IwlsPort, fetcher: typeof fetch = fetch): LiveFetcher {
  return {
    key: `dfo:${port.id}`,
    queue: enqueueDfo,
    ask: async (ask, signal) => {
      if (!port.live) return 'none'
      return (await fetchPortLive(port, ask.from, ask.to, ask.resolution, fetcher, signal)) ?? 'failed'
    },
  }
}

/**
 * A gauge in Stillwell, Open Waters' own water levels service. No queue: it is
 * our service and the hook already asks one request at a time. An answer on
 * the wrong datum is treated as no gauge, since asking again would not change
 * it. `onAttribution` hears the credit lines of each answer that is used.
 */
export function stillwellLive(
  gauge: StillwellGauge,
  onAttribution: (lines: string[]) => void,
  fetcher: typeof fetch = fetch,
): LiveFetcher {
  return {
    key: `stillwell:${gauge.gauge}`,
    overlap: STILLWELL_LATE_MS,
    ask: async (ask, signal) => {
      const got = await fetchStillwellLevels(gauge, ask.from, ask.to, fetcher, signal)
      if (got === 'failed') return 'failed'
      if (got === 'none' || got === 'mismatch') return 'none'
      onAttribution(got.attribution)
      return got.behind ? { behind: got.readings } : got.readings
    },
  }
}
