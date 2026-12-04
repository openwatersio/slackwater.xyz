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
import { LIVE_REFRESH_MS, nextLiveAsk, type LiveHave } from './live-plan'
import type { Sample } from './predict'

/** The pause between one answer and the next request, as the strip's own background requests keep. */
const SPACING_MS = 2100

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
    let stopped = false
    let busy = false
    let have: LiveHave | undefined
    let all: Sample[] = []
    let timer: ReturnType<typeof setTimeout> | undefined

    const tick = async () => {
      clearTimeout(timer)
      // A hidden page asks nothing; showing it again wakes this through `visibilitychange`.
      if (stopped || busy || document.visibilityState !== 'visible' || !span.current) return
      const now = new Date()
      const ask = nextLiveAsk(now, span.current, have)
      if (!ask) {
        if (have) timer = setTimeout(tick, Math.max(have.fetchedAt.getTime() + LIVE_REFRESH_MS - now.getTime(), SPACING_MS))
        return
      }
      busy = true
      const got = await enqueueDfo(() => fetchPortLive(port, ask.from, ask.to, ask.resolution, fetcher))
      busy = false
      if (stopped) return
      // An ask that ends at now is the newest water; any other fills in behind what is held.
      const newest = ask.to.getTime() === now.getTime()
      have = {
        from: have && have.from < ask.from ? have.from : ask.from,
        to: newest || !have ? ask.to : have.to,
        fetchedAt: newest || !have ? now : have.fetchedAt,
      }
      if (got.length) {
        all = mergeLive(all, got)
        setReadings(all)
      }
      timer = setTimeout(tick, SPACING_MS)
    }

    wake.current = () => void tick()
    document.addEventListener('visibilitychange', wake.current)
    void tick()
    return () => {
      stopped = true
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
