// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Sample } from './predict'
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
  vi.useRealTimers()
})

describe('useLiveReadings', () => {
  it('asks nothing while it is not enabled, and nothing of a port with no gauge', async () => {
    const { urls, fetcher } = dfo()
    await show({ port: PORT, covered: WIDE, enabled: false, fetcher })
    await pass(30 * M)
    await show({ port: { id: 'x', live: false }, covered: WIDE, enabled: true, fetcher })
    await pass(30 * M)
    await show({ port: undefined, covered: WIDE, enabled: true, fetcher })
    await pass(30 * M)
    expect(urls).toEqual([])
    expect(seen).toBeUndefined()
  })

  it('hands back the newest hours before it asks for the older ones', async () => {
    const { urls, fetcher } = dfo()
    await show({ port: PORT, covered: WIDE, enabled: true, fetcher })
    await pass(250)
    expect(urls).toHaveLength(1)
    expect(urls[0]).toContain('resolution=FIVE_MINUTES')
    expect(seen![0].time.getTime()).toBe(NOW - 12 * H)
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
    await show({ port: PORT, covered: WIDE, enabled: true, fetcher })
    await pass(25 * M)
    expect(most()).toBe(1)
  })

  it('asks for the newest hour again every ten minutes on a visible page', async () => {
    const { urls, fetcher } = dfo()
    await show({ port: PORT, covered: WIDE, enabled: true, fetcher })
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
    await show({ port: PORT, covered: WIDE, enabled: true, fetcher })
    await pass(M)
    visible('hidden')
    await pass(3 * H)
    expect(urls).toHaveLength(2)
    await act(async () => visible('visible'))
    await pass(M)
    expect(urls).toHaveLength(3)
    // From the last answer, three hours back, so the absence leaves no hole.
    expect(new URLSearchParams(urls[2]).get('from')).toBe(new Date(NOW).toISOString())
  })

  it('follows the predictions further back when more of them load', async () => {
    const { urls, fetcher } = dfo()
    const short = { from: new Date(NOW - 6 * H), to: WIDE.to }
    await show({ port: PORT, covered: short, enabled: true, fetcher })
    await pass(M)
    expect(urls).toHaveLength(1)
    await show({ port: PORT, covered: { from: new Date(NOW - 30 * H), to: WIDE.to }, enabled: true, fetcher })
    await pass(M)
    expect(urls).toHaveLength(2)
    expect(seen![0].time.getTime()).toBe(NOW - 30 * H)
  })

  it('stops for good once it is disabled: no timer fires and readings in flight are dropped', async () => {
    const { urls, fetcher } = dfo()
    await show({ port: PORT, covered: WIDE, enabled: true, fetcher })
    await pass(100)
    await show({ port: PORT, covered: WIDE, enabled: false, fetcher })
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
    await show({ port: PORT, covered: WIDE, enabled: true, fetcher: silent })
    await pass(9 * M)
    expect(urls).toHaveLength(2)
    expect(seen).toBeUndefined()
  })
})
