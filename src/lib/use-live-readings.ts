/**
 * A station's live gauge readings, fetched by the reader's own browser while
 * the page is open and visible.
 *
 * CLIENT CODE. `live-plan.ts` decides what to ask for and a `LiveFetcher`
 * (`live-source.ts`) knows how to ask; this carries the plan out, one request
 * at a time. Nothing here is prerendered, proxied or stored by us, and a
 * failed or empty answer is silent: the strip stays on its predictions.
 */
import { useEffect, useRef, useState } from 'react'
import { mergeLive } from './iwls'
import type { LiveFetcher } from './live-source'
import { LIVE_MAX_HOURS, LIVE_REFRESH_MS, LIVE_RETRIES, LIVE_RETRY_MS, nextLiveAsk, type LiveHave } from './live-plan'
import type { Sample } from './predict'

/** The pause between one answer and the next request, as the strip's own background requests keep. */
const SPACING_MS = 2100
/** The pause before the first request, which follows the page's prediction requests: IWLS allows three a second. */
const FIRST_MS = 500
/** How long a request may take. One that never answers would otherwise hold every later DFO request on the page. */
const TIMEOUT_MS = 20_000

interface Options {
  /** Where to ask, once the page knows; undefined while it doesn't, or when the station has no source. */
  source?: LiveFetcher
  /** The span the strip has predictions for; readings are asked for inside it only. */
  covered?: { from: Date; to: Date }
  /** False until the page may ask, and false for good once the reader has cancelled a request. */
  enabled: boolean
}

/** The readings so far, oldest first, or undefined while there are none. */
export function useLiveReadings({ source, covered, enabled }: Options): Sample[] | undefined {
  const [readings, setReadings] = useState<Sample[]>()
  const span = useRef(covered)
  span.current = covered
  const wake = useRef(() => {})
  const on = enabled && Boolean(source)
  const key = source?.key
  const asking = useRef(source)
  asking.current = source

  useEffect(() => {
    const from = asking.current
    if (!on || !from) return setReadings(undefined)
    // Readings held for another station or source are not this one's.
    setReadings(undefined)
    let ended = false
    const overlap = from.overlap
    const stop = new AbortController()
    let busy = false
    // Counted for each kind of request, so one that keeps failing isn't given fresh quick retries by the other's success.
    const failures = { FIVE_MINUTES: 0, FIFTEEN_MINUTES: 0 }
    let have: LiveHave | undefined
    let all: Sample[] = []
    let timer: ReturnType<typeof setTimeout> | undefined
    // A hidden page asks nothing; showing it again wakes this through `visibilitychange`.
    const idle = () => ended || stop.signal.aborted || document.visibilityState !== 'visible'
    const check = (ms: number) => {
      clearTimeout(timer)
      timer = setTimeout(tick, ms)
    }
    // The earliest the next request may go. A wake-up from the page, shown again or given more predictions, waits for it too.
    let notBefore = 0
    const pause = (ms: number) => {
      notBefore = Date.now() + ms
      check(ms)
    }

    /** One request, given up after `TIMEOUT_MS`. `null` when the page stopped or hid while it waited its turn. */
    const inTurn = from.queue ?? (<T,>(run: () => Promise<T>) => run())
    const request = (ask: NonNullable<ReturnType<typeof nextLiveAsk>>) =>
      inTurn(async () => {
        // Judged again as the request is sent, not only when it was queued behind others.
        if (idle()) return null
        const limit = new AbortController()
        const give = setTimeout(() => limit.abort(), TIMEOUT_MS)
        const abort = () => limit.abort()
        stop.signal.addEventListener('abort', abort, { once: true })
        try {
          return await from.ask(ask, limit.signal).catch(() => 'failed' as const)
        } finally {
          clearTimeout(give)
          stop.signal.removeEventListener('abort', abort)
        }
      })

    async function tick() {
      clearTimeout(timer)
      if (busy || idle() || !span.current) return
      const wait = notBefore - Date.now()
      if (wait > 0) return check(wait)
      const now = new Date()
      const ask = nextLiveAsk(now, span.current, have, overlap)
      if (!ask) {
        // Nothing to ask until the next refresh falls due; one already overdue has nothing to ask about.
        const due = have ? have.fetchedAt.getTime() + LIVE_REFRESH_MS - now.getTime() : 0
        if (have) check(due > 0 ? Math.max(due, SPACING_MS) : LIVE_REFRESH_MS)
        return
      }
      busy = true
      const got = await request(ask)
      busy = false
      if (stop.signal.aborted || got === null) return
      if (got === 'none') {
        // No gauge here, or not any more: nothing more to ask this visit, and nothing of it left to show.
        ended = true
        all = []
        setReadings(undefined)
        return
      }
      if (got === 'failed') {
        // Unanswered hours stay unanswered, so the same ask goes out again.
        const failed = ++failures[ask.resolution]
        return pause(failed <= LIVE_RETRIES ? LIVE_RETRY_MS : LIVE_REFRESH_MS)
      }
      // Readings older than the page ever asks for are let go, whatever the answer.
      const oldest = new Date(now.getTime() - LIVE_MAX_HOURS * 3_600_000)
      if (!Array.isArray(got)) {
        // A source that is behind adds what it has, under the readings held where both have one. Its hours
        // are not answered, so the same ask goes out again, at the pace of a refresh.
        all = mergeLive(got.behind, all).filter((p) => p.time >= oldest)
        setReadings(all.length ? all : undefined)
        return pause(LIVE_REFRESH_MS)
      }
      failures[ask.resolution] = 0
      // An ask that ends at now is the newest water; any other fills in behind what is held.
      const newest = ask.to.getTime() === now.getTime()
      have = {
        from: have && have.from < ask.from ? have.from : ask.from,
        to: newest || !have ? ask.to : have.to,
        fetchedAt: newest || !have ? now : have.fetchedAt,
      }
      // The answer stands for its whole span, so a reading DFO no longer returns there is let go.
      const outside = all.filter((p) => p.time >= oldest && (p.time < ask.from || p.time > ask.to))
      all = mergeLive(outside, got)
      setReadings(all.length ? all : undefined)
      pause(SPACING_MS)
    }

    wake.current = () => void tick()
    document.addEventListener('visibilitychange', wake.current)
    pause(FIRST_MS)
    return () => {
      stop.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', wake.current)
      wake.current = () => {}
    }
    // The key stands for the source: a new object naming the same station is not a reason to start over.
  }, [on, key])

  // More predictions on the strip may leave room for older readings.
  const from = covered?.from.getTime()
  const to = covered?.to.getTime()
  useEffect(() => wake.current(), [from, to])

  return on ? readings : undefined
}
