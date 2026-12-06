// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { enqueueDfo } from './dfo-queue'
import { LIVE_REFRESH_MS, LIVE_RETRIES, LIVE_RETRY_MS, type LiveAsk } from './live-plan'
import type { Sample } from './predict'
import { dfoLive, type LiveFetcher } from './live-source'
import { useLiveReadings } from './use-live-readings'

const H = 3_600_000
const M = 60_000
const NOW = Date.parse('2026-12-01T06:00:00Z')
const PORT = { id: 'victoria', live: true }
const WIDE = { from: new Date(NOW - 96 * H), to: new Date(NOW + 180 * H) }

/** DFO, answering each request with a reading every fifteen minutes across the span asked for. */
function dfo() {
  const urls: string[] = []
  let inFlight = 0
  let most = 0
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input))
    urls.push(url.search)
    most = Math.max(most, ++inFlight)
    await new Promise((done) => setTimeout(done, 200))
    inFlight--
    const from = Date.parse(url.searchParams.get('from')!)
    const to = Date.parse(url.searchParams.get('to')!)
    const rows: { eventDate: string; qcFlagCode: string; value: number }[] = []
    for (let t = from; t <= to; t += 15 * M) rows.push({ eventDate: new Date(t).toISOString(), qcFlagCode: '1', value: 2 })
    return { ok: true, json: async () => rows } as Response
  }
  return { urls, fetcher, most: () => most }
}

let root: Root
let seen: Sample[] | undefined
function Probe(props: Parameters<typeof useLiveReadings>[0]) {
  seen = useLiveReadings(props)
  return null
}
const show = (props: Parameters<typeof useLiveReadings>[0]) => act(async () => root.render(<Probe {...props} />))
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const visible = (state: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})
beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  visible('visible')
  seen = undefined
  root = createRoot(document.body.appendChild(document.createElement('div')))
})
afterEach(async () => {
  await act(async () => root.unmount())
  // Let an answer still on its way arrive, so it doesn't hold the page's queue into the next test.
  await pass(1_000)
  vi.useRealTimers()
})

describe('useLiveReadings', () => {
  it('asks nothing while it is not enabled, and nothing of a port with no gauge', async () => {
    const { urls, fetcher } = dfo()
    await show({ source: dfoLive(PORT, fetcher), covered: WIDE, enabled: false })
    await pass(30 * M)
    await show({ source: dfoLive({ id: 'x', live: false }, fetcher), covered: WIDE, enabled: true })
    await pass(30 * M)
    await show({ source: undefined, covered: WIDE, enabled: true })
    await pass(30 * M)
    expect(urls).toEqual([])
    expect(seen).toBeUndefined()
  })

  it('hands back the newest hours before it asks for the older ones', async () => {
    const { urls, fetcher } = dfo()
    await show({ source: dfoLive(PORT, fetcher), covered: WIDE, enabled: true })
    await pass(800)
    expect(urls).toHaveLength(1)
    expect(urls[0]).toContain('resolution=FIVE_MINUTES')
    // Twelve hours behind the moment it asked, half a second after the page opened.
    expect(Math.abs(seen![0].time.getTime() - (NOW - 12 * H))).toBeLessThan(2_000)
    await pass(5_000)
    expect(urls).toHaveLength(2)
    expect(urls[1]).toContain('resolution=FIFTEEN_MINUTES')
    // Two days behind the moment it asked, a couple of seconds after the first answer.
    expect(Math.abs(seen![0].time.getTime() - (NOW - 48 * H))).toBeLessThan(5_000)
    // One reading for the instant the two answers share.
    expect(new Set(seen!.map((p) => p.time.getTime())).size).toBe(seen!.length)
  })

  it('never has two requests in flight', async () => {
    const { fetcher, most } = dfo()
    await show({ source: dfoLive(PORT, fetcher), covered: WIDE, enabled: true })
    await pass(25 * M)
    expect(most()).toBe(1)
  })

  it('asks for the newest hour again every ten minutes on a visible page', async () => {
    const { urls, fetcher } = dfo()
    await show({ source: dfoLive(PORT, fetcher), covered: WIDE, enabled: true })
    await pass(9 * M)
    expect(urls).toHaveLength(2)
    await pass(2 * M)
    expect(urls).toHaveLength(3)
    expect(urls[2]).toContain('resolution=FIVE_MINUTES')
    await pass(10 * M)
    expect(urls).toHaveLength(4)
  })

  it('asks nothing of a hidden page, and once when it is shown again', async () => {
    const { urls, fetcher } = dfo()
    await show({ source: dfoLive(PORT, fetcher), covered: WIDE, enabled: true })
    await pass(M)
    visible('hidden')
    await pass(3 * H)
    expect(urls).toHaveLength(2)
    await act(async () => visible('visible'))
    await pass(M)
    expect(urls).toHaveLength(3)
    // From the last answer, three hours back, so the absence leaves no hole.
    expect(new URLSearchParams(urls[2]).get('from')).toBe(new URLSearchParams(urls[0]).get('to'))
  })

  it('follows the predictions further back when more of them load', async () => {
    const { urls, fetcher } = dfo()
    const short = { from: new Date(NOW - 6 * H), to: WIDE.to }
    await show({ source: dfoLive(PORT, fetcher), covered: short, enabled: true })
    await pass(M)
    expect(urls).toHaveLength(1)
    await show({ source: dfoLive(PORT, fetcher), covered: { from: new Date(NOW - 30 * H), to: WIDE.to }, enabled: true })
    await pass(M)
    expect(urls).toHaveLength(2)
    expect(seen![0].time.getTime()).toBe(NOW - 30 * H)
  })

  it('stops for good once it is disabled: no timer fires and readings in flight are dropped', async () => {
    const { urls, fetcher } = dfo()
    await show({ source: dfoLive(PORT, fetcher), covered: WIDE, enabled: true })
    await pass(600)
    await show({ source: dfoLive(PORT, fetcher), covered: WIDE, enabled: false })
    await pass(3 * H)
    expect(urls).toHaveLength(1)
    expect(seen).toBeUndefined()
  })

  it('keeps asking on schedule when the gauge has nothing to say', async () => {
    const urls: string[] = []
    const silent: typeof fetch = async (input) => {
      urls.push(String(input))
      return { ok: true, json: async () => [] } as Response
    }
    await show({ source: dfoLive(PORT, silent), covered: WIDE, enabled: true })
    await pass(9 * M)
    expect(urls).toHaveLength(2)
    expect(seen).toBeUndefined()
  })

  it('sends nothing once it is disabled, even a request already waiting its turn', async () => {
    const { urls, fetcher } = dfo()
    // Another request on the page holds DFO's queue while the live one waits behind it.
    let release = () => {}
    void enqueueDfo(() => new Promise<void>((done) => { release = done }))
    await show({ source: dfoLive(PORT, fetcher), covered: WIDE, enabled: true })
    await pass(M)
    expect(urls).toEqual([])
    await show({ source: dfoLive(PORT, fetcher), covered: WIDE, enabled: false })
    release()
    await pass(M)
    expect(urls).toEqual([])
  })

  it('aborts a request in flight when it is disabled', async () => {
    let signal: AbortSignal | undefined
    const hanging: typeof fetch = (_input, init) => {
      signal = init?.signal ?? undefined
      return new Promise((_resolve, reject) => signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))))
    }
    await show({ source: dfoLive(PORT, hanging), covered: WIDE, enabled: true })
    await pass(M / 4)
    expect(signal!.aborted).toBe(false)
    await show({ source: dfoLive(PORT, hanging), covered: WIDE, enabled: false })
    expect(signal!.aborted).toBe(true)
  })

  it('gives up on a request that never answers, so the queue moves on', async () => {
    const hanging: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))))
    await show({ source: dfoLive(PORT, hanging), covered: WIDE, enabled: true })
    await pass(M)
    let answered = false
    void enqueueDfo(async () => { answered = true })
    await pass(M)
    expect(answered).toBe(true)
  })

  it('asks again for hours a failed request left unanswered', async () => {
    const urls: string[] = []
    let fail = true
    const flaky: typeof fetch = async (input) => {
      urls.push(new URL(String(input)).search)
      if (fail) return { ok: false, status: 429, json: async () => ({}) } as Response
      return { ok: true, json: async () => [{ eventDate: new Date(Date.now() - M).toISOString(), qcFlagCode: '1', value: 2 }] } as Response
    }
    await show({ source: dfoLive(PORT, flaky), covered: WIDE, enabled: true })
    await pass(30_000)
    expect(urls).toHaveLength(1)
    expect(seen).toBeUndefined()
    fail = false
    await pass(2 * M)
    // The same twelve hours again, not the older ones behind them.
    expect(urls[1]).toContain('resolution=FIVE_MINUTES')
    expect(new URLSearchParams(urls[1]).get('from')).toBe(new Date(Date.parse(new URLSearchParams(urls[1]).get('to')!) - 12 * H).toISOString())
    expect(seen).toHaveLength(1)
  })

  it('drops a reading DFO no longer returns for hours it has asked about again', async () => {
    let questioned = false
    const revising: typeof fetch = async (input) => {
      const url = new URL(String(input))
      const from = Date.parse(url.searchParams.get('from')!)
      const to = Date.parse(url.searchParams.get('to')!)
      const rows: { eventDate: string; qcFlagCode: string; value: number }[] = []
      for (let t = Math.ceil(from / (15 * M)) * 15 * M; t <= to; t += 15 * M) {
        if (questioned && t === NOW) continue
        rows.push({ eventDate: new Date(t).toISOString(), qcFlagCode: '1', value: 2 })
      }
      return { ok: true, json: async () => rows } as Response
    }
    await show({ source: dfoLive(PORT, revising), covered: WIDE, enabled: true })
    await pass(M)
    expect(seen!.some((p) => p.time.getTime() === NOW)).toBe(true)
    questioned = true
    await pass(11 * M)
    expect(seen!.some((p) => p.time.getTime() === NOW)).toBe(false)
  })

  it('lets go of nothing over an answer its source says is behind, which may be a copy from before the readings held', async () => {
    const asked: LiveAsk[] = []
    let top = 0
    const lagging: LiveFetcher = {
      key: 'lagging',
      ask: async (ask) => {
        asked.push(ask)
        // The copy is older than what is held: it has its own reading, and an earlier value for one held.
        if (asked.length > 2) return { behind: [{ time: new Date(top - 20 * M), level: 3 }, { time: new Date(top), level: 9 }] }
        top ||= ask.to.getTime()
        return [{ time: new Date(ask.to.getTime() - 30 * M), level: 2 }, { time: ask.to, level: 2 }]
      },
    }
    await show({ source: lagging, covered: WIDE, enabled: true })
    await pass(M)
    expect(seen!.find((p) => p.time.getTime() === top)?.level).toBe(2)
    await pass(11 * M)
    expect(asked).toHaveLength(3)
    expect(seen!.find((p) => p.time.getTime() === top)?.level).toBe(2)
    expect(seen!.some((p) => p.level === 3)).toBe(true)
    // Its hours are not taken for answered: asked at the refresh pace, and still back to the last fresh
    // answer after more than the hour a refresh covers.
    await pass(6 * M)
    expect(asked).toHaveLength(3)
    await pass(5 * M)
    expect(asked).toHaveLength(4)
    await pass(70 * M)
    const last = asked[asked.length - 1]
    expect(last.to.getTime()).toBeGreaterThan(top + 80 * M)
    expect(last.from.getTime()).toBeLessThanOrEqual(top)
  })

  it('lets go of readings older than two days as the page stays open', async () => {
    const { fetcher } = dfo()
    await show({ source: dfoLive(PORT, fetcher), covered: WIDE, enabled: true })
    await pass(M)
    expect(seen![0].time.getTime()).toBeLessThan(NOW - 47 * H)
    await pass(3 * H)
    expect(seen![0].time.getTime()).toBeGreaterThanOrEqual(Date.now() - 48 * H - 15 * M)
  })

  it('pauses before its first request, behind the page\'s prediction requests', async () => {
    const { urls, fetcher } = dfo()
    await show({ source: dfoLive(PORT, fetcher), covered: WIDE, enabled: true })
    await pass(400)
    expect(urls).toEqual([])
    await pass(200)
    expect(urls).toHaveLength(1)
  })

  it('keeps its pause after a failure when the page is hidden and shown again', async () => {
    const urls: string[] = []
    const refusing: typeof fetch = async (input) => {
      urls.push(String(input))
      return { ok: false, status: 429, json: async () => ({}) } as Response
    }
    await show({ source: dfoLive(PORT, refusing), covered: WIDE, enabled: true })
    await pass(1_000)
    expect(urls).toHaveLength(1)
    visible('hidden')
    await act(async () => visible('visible'))
    await pass(10_000)
    expect(urls).toHaveLength(1)
    await pass(LIVE_RETRY_MS)
    expect(urls).toHaveLength(2)
  })

  it('tries a failed request three more times a minute apart, then only at the refresh pace', async () => {
    const urls: string[] = []
    const refusing: typeof fetch = async (input) => {
      urls.push(String(input))
      return { ok: false, status: 500, json: async () => ({}) } as Response
    }
    await show({ source: dfoLive(PORT, refusing), covered: WIDE, enabled: true })
    await pass(LIVE_RETRIES * LIVE_RETRY_MS + 5_000)
    expect(urls).toHaveLength(1 + LIVE_RETRIES)
    await pass(LIVE_REFRESH_MS - 10_000)
    expect(urls).toHaveLength(1 + LIVE_RETRIES)
    await pass(20_000)
    expect(urls).toHaveLength(2 + LIVE_RETRIES)
  })

  it('gives a request that keeps failing no fresh quick retries when the other kind succeeds', async () => {
    const urls: string[] = []
    const half: typeof fetch = async (input) => {
      const url = String(input)
      urls.push(url)
      // The newest water answers; the older hours behind it never do.
      return { ok: url.includes('FIVE_MINUTES'), status: 500, json: async () => [] } as Response
    }
    await show({ source: dfoLive(PORT, half), covered: WIDE, enabled: true })
    const older = () => urls.filter((u) => u.includes('FIFTEEN_MINUTES')).length
    await pass(9 * M)
    expect(older()).toBe(1 + LIVE_RETRIES)
    // A refresh succeeds in here; the older hours get one more try at the refresh pace, not four.
    await pass(15 * M)
    expect(older()).toBeLessThanOrEqual(3 + LIVE_RETRIES)
  })

  it('never asks again a source that says it has no gauge for the station', async () => {
    let asked = 0
    const none: LiveFetcher = { key: 'none', ask: async () => { asked++; return 'none' } }
    await show({ source: none, covered: WIDE, enabled: true })
    await pass(3 * H)
    visible('hidden')
    await act(async () => visible('visible'))
    await pass(H)
    expect(asked).toBe(1)
    expect(seen).toBeUndefined()
  })

  it('starts over for a different source, and not for the same one named again', async () => {
    const { urls, fetcher } = dfo()
    await show({ source: dfoLive(PORT, fetcher), covered: WIDE, enabled: true })
    await pass(M)
    expect(urls).toHaveLength(2)
    await show({ source: dfoLive({ ...PORT }, fetcher), covered: WIDE, enabled: true })
    await pass(M)
    expect(urls).toHaveLength(2)
    await show({ source: dfoLive({ id: 'elsewhere', live: true }, fetcher), covered: WIDE, enabled: true })
    await pass(M)
    expect(urls).toHaveLength(4)
    expect(urls[2]).toContain('FIVE_MINUTES')
  })

  it('lets go of the readings it holds when its source later says it has no gauge', async () => {
    let answers = 0
    const withdrawn: LiveFetcher = {
      key: 'withdrawn',
      ask: async (ask) => (answers++ < 2 ? [{ time: new Date(ask.to.getTime() - M), level: 2 }, { time: ask.to, level: 2 }] : 'none'),
    }
    await show({ source: withdrawn, covered: WIDE, enabled: true })
    await pass(M)
    expect(seen).toBeDefined()
    await pass(11 * M)
    expect(seen).toBeUndefined()
    const asked = answers
    await pass(H)
    expect(answers).toBe(asked)
  })

  it('looks back over what it asked before, by as much as its source says readings arrive late', async () => {
    const asks: { from: number; to: number }[] = []
    const late: LiveFetcher = {
      key: 'late',
      overlap: H,
      ask: async (ask) => {
        asks.push({ from: ask.from.getTime(), to: ask.to.getTime() })
        return [{ time: new Date(ask.to.getTime() - M), level: 2 }, { time: ask.to, level: 2 }]
      },
    }
    await show({ source: late, covered: WIDE, enabled: true })
    await pass(11 * M)
    // The first ask, the fill behind it, then a refresh: an hour back, and an hour more before its last answer.
    expect(asks).toHaveLength(3)
    expect(asks[2].to - asks[2].from).toBeGreaterThan(H + 9 * M)
    expect(asks[2].from).toBeLessThanOrEqual(asks[0].to - H)
  })
})
