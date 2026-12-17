import { describe, expect, it, vi } from 'vitest'
import { curveCard, identityCard, renderCard, renderChartArtwork, serveStationCard } from './og-image'
import type { BundledStation, ChsStation } from './station'

const S: BundledStation = {
  id: 'noaa/PUG1701', kind: 'current', slug: 'deception-pass', name: 'Deception Pass (Narrows)',
  path: '/currents/us/wa/deception-pass/',
  latitude: 48.4, longitude: -122.64, timezone: 'America/Los_Angeles',
  source: 'bundled',
  offset: 0, floodDirection: 101.5, ebbDirection: 281.5,
  constituents: [{ name: 'M2', amplitude: 3.2, phase: 100 }],
}

const DODD: ChsStation = {
  id: 'chs-dodd-narrows', kind: 'current', slug: 'dodd-narrows', name: 'Dodd Narrows',
  path: '/currents/ca/bc/dodd-narrows/',
  latitude: 49.13546639419797, longitude: -123.81735084108287, timezone: 'America/Vancouver',
  source: 'chs', region: 'Nanaimo',
}

describe('serveStationCard', () => {
  const now = new Date('2026-08-30T21:30:00Z')
  const requestWithOg = (fetch: (url: string, init: RequestInit) => Promise<Response>) =>
    Object.assign(new Request('https://slackwater.xyz'), { runtime: { cloudflare: { env: { OG: { fetch } } } } })

  it.each(['tide', 'current'] as const)('sends the React %s chart and local time to the OG service', async (kind) => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) =>
      new Response('shared image', { headers: { 'content-type': 'image/png' } }))
    const response = await serveStationCard(requestWithOg(fetch), { ...S, kind, chartDatum: 'MLLW' }, now)
    const [url, options] = fetch.mock.calls[0]
    expect(url).toBe('https://og.internal/render')
    expect(options.method).toBe('POST')
    expect(JSON.parse(String(options.body))).toMatchObject({
      site: 'slackwater',
      title: S.name,
      description: expect.stringContaining('Sun 30 Aug 14:30'),
      artwork: expect.stringMatching(/^data:image\/png;base64,/),
    })
    expect(response.headers.get('cache-control')).toBe('public, max-age=3600')
    expect(await response.text()).toBe('shared image')
  })

  it('serves a local tide chart if the shared renderer is unavailable', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 503 }))
    const tide = { ...S, kind: 'tide' as const, chartDatum: 'MLLW' }
    const response = await serveStationCard(requestWithOg(fetch), tide, now)
    expect(fetch).toHaveBeenCalledOnce()
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(await renderCard(tide, now))
  })

  it('keeps the CHS identity card local', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 503 }))
    const response = await serveStationCard(requestWithOg(fetch), DODD, now)
    expect(fetch).not.toHaveBeenCalled()
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(await renderCard(DODD, now))
  })
})

describe('renderCard', () => {
  it.each(['tide', 'current'] as const)('uses the React %s strip artwork with resolved colours', (kind) => {
    const station = { ...S, kind, chartDatum: 'MLLW' }
    const svg = curveCard(station, new Date('2026-08-30T21:30:00Z'), false)
    expect(svg).toContain('shadeFade')
    const masks = svg.match(/<mask\b[^>]*maskUnits="userSpaceOnUse"[^>]*>/g) ?? []
    expect(masks.length).toBeGreaterThan(0)
    for (const mask of masks) {
      expect(mask).toMatch(/x="0" y="0" width="[\d.]+" height="\d+"/)
    }
    expect(svg).not.toMatch(/>(Today|Yesterday|Tomorrow)</)
    expect(svg).toContain('Deception Pass (Narrows)')
    expect(svg).toContain('Sun 30 Aug 14:30')
    expect(svg).not.toContain('var(--sw-')
  })

  it('produces chart-only PNG artwork for the shared Worker', async () => {
    const artwork = await renderChartArtwork(S, new Date('2026-08-30T21:30:00Z'))
    const prefix = 'data:image/png;base64,'
    expect(artwork.startsWith(prefix)).toBe(true)
    const png = Buffer.from(artwork.slice(prefix.length), 'base64')
    expect(png.toString('ascii', 1, 4)).toBe('PNG')
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1072, 500])
  })

  it('produces a real PNG of the right size', async () => {
    const png = await renderCard(S, new Date('2026-08-30T21:30:00Z'))
    expect(png.slice(0, 8)).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    // IHDR width and height, big-endian at bytes 16..24
    const view = new DataView(png.buffer, png.byteOffset)
    expect(view.getUint32(16)).toBe(1200)
    expect(view.getUint32(20)).toBe(630)
  })

  it('renders a different image for a different moment', async () => {
    const a = await renderCard(S, new Date('2026-08-30T00:00:00Z'))
    const b = await renderCard(S, new Date('2026-08-30T06:00:00Z'))
    expect(Buffer.compare(Buffer.from(a), Buffer.from(b))).not.toBe(0)
  })

  it('is deterministic for one moment', async () => {
    const a = await renderCard(S, new Date('2026-08-30T00:00:00Z'))
    const b = await renderCard(S, new Date('2026-08-30T00:00:00Z'))
    expect(Buffer.compare(Buffer.from(a), Buffer.from(b))).toBe(0)
  })

  it('produces a real PNG for a station with no curve', async () => {
    const png = await renderCard(DODD, new Date('2026-09-01T12:00:00Z'))
    expect(png.slice(0, 8)).toEqual(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    const view = new DataView(png.buffer, png.byteOffset)
    expect(view.getUint32(16)).toBe(1200)
    expect(view.getUint32(20)).toBe(630)
  })

  it('does not vary with the moment, having no curve to move', async () => {
    const a = await renderCard(DODD, new Date('2026-09-01T00:00:00Z'))
    const b = await renderCard(DODD, new Date('2026-09-01T06:00:00Z'))
    expect(Buffer.compare(Buffer.from(a), Buffer.from(b))).toBe(0)
  })

  it('attributes CHS as a data source, not as the predictions themselves', () => {
    const svg = identityCard(DODD)
    expect(svg).toContain('Predictions based on Canadian Hydrographic Service data')
  })
})
