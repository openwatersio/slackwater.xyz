/**
 * A port's live gauge readings, fetched from DFO by the reader's own browser
 * while the page is open and visible.
 *
 * CLIENT CODE, like `iwls.ts`, which does the fetching. `live-plan.ts` decides
 * what to ask for; this carries it out one request at a time through the
 * page's DFO queue. Nothing here is prerendered, proxied or stored by us, and
 * a failed or empty answer is silent: the strip stays on its predictions.
 */
import { useEffect, useRef, useState } from 'react'
import { enqueueDfo } from './dfo-queue'
import { fetchPortLive, mergeLive, type IwlsPort } from './iwls'
import { LIVE_MAX_HOURS, LIVE_REFRESH_MS, LIVE_RETRIES, LIVE_RETRY_MS, nextLiveAsk, type LiveHave } from './live-plan'
import type { Sample } from './predict'

/** The pause between one answer and the next request, as the strip's own background requests keep. */
const SPACING_MS = 2100
/** The pause before the first request, which follows the page's prediction requests: IWLS allows three a second. */
const FIRST_MS = 500
/** How long a request may take. One that never answers would otherwise hold every later DFO request on the page. */
const TIMEOUT_MS = 20_000

interface Options {
  /** DFO's station for the port, once the page's predictions have resolved it. */
  port?: IwlsPort
  /** The span the strip has predictions for; readings are asked for inside it only. */
  covered?: { from: Date; to: Date }
  /** False until the page may ask, and false for good once the reader has cancelled a DFO request. */
  enabled: boolean
  fetcher?: typeof fetch
}

/** The readings so far, oldest first, or undefined while there are none. */
export function useLiveReadings({ port, covered, enabled, fetcher = fetch }: Options): Sample[] | undefined {
  const [readings, setReadings] = useState<Sample[]>()
  const span = useRef(covered)
  span.current = covered
  const wake = useRef(() => {})
  const on = enabled && Boolean(port?.live)
  const id = port?.id

  useEffect(() => {
    if (!on || !port) return setReadings(undefined)
    const stop = new AbortController()
    let busy = false
    // Counted for each kind of request, so one that keeps failing isn't given fresh quick retries by the other's success.
    const failures = { FIVE_MINUTES: 0, FIFTEEN_MINUTES: 0 }
    let have: LiveHave | undefined
    let all: Sample[] = []
    let timer: ReturnType<typeof setTimeout> | undefined
    // A hidden page asks nothing; showing it again wakes this through `visibilitychange`.
    const idle = () => stop.signal.aborted || document.visibilityState !== 'visible'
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
    const request = (ask: NonNullable<ReturnType<typeof nextLiveAsk>>) =>
      enqueueDfo(async () => {
        // Judged again as the request is sent, not only when it was queued behind others.
        if (idle()) return null
        const limit = new AbortController()
        const give = setTimeout(() => limit.abort(), TIMEOUT_MS)
        const abort = () => limit.abort()
        stop.signal.addEventListener('abort', abort, { once: true })
        try {
          return await fetchPortLive(port, ask.from, ask.to, ask.resolution, fetcher, limit.signal)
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
      const ask = nextLiveAsk(now, span.current, have)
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
      if (!got) {
        // Unanswered hours stay unanswered, so the same ask goes out again.
        const failed = ++failures[ask.resolution]
        return pause(failed <= LIVE_RETRIES ? LIVE_RETRY_MS : LIVE_REFRESH_MS)
      }
      failures[ask.resolution] = 0
      // An ask that ends at now is the newest water; any other fills in behind what is held.
      const newest = ask.to.getTime() === now.getTime()
      have = {
        from: have && have.from < ask.from ? have.from : ask.from,
        to: newest || !have ? ask.to : have.to,
        fetchedAt: newest || !have ? now : have.fetchedAt,
      }
      // The answer stands for its whole span, so a reading DFO no longer returns there is let go,
      // and nothing older than the page ever asks for is kept.
      const oldest = now.getTime() - LIVE_MAX_HOURS * 3_600_000
      const outside = all.filter((p) => p.time >= new Date(oldest) && (p.time < ask.from || p.time > ask.to))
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
    // The port's id stands for the port: a new object naming the same station is not a reason to start over.
  }, [on, id, fetcher])

  // More predictions on the strip may leave room for older readings.
  const from = covered?.from.getTime()
  const to = covered?.to.getTime()
  useEffect(() => wake.current(), [from, to])

  return on ? readings : undefined
}
