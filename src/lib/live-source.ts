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

/**
 * What a source said: readings, possibly none; `failed`, worth asking again;
 * or `none`, that it has no gauge for this station and never will this visit.
 */
export type LiveAnswer = Sample[] | 'failed' | 'none'

export interface LiveFetcher {
  /** Names the station and the source. A different key means different water, and the readings held are let go. */
  key: string
  ask(ask: LiveAsk, signal: AbortSignal): Promise<LiveAnswer>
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
