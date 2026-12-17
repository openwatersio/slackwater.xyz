import { describe, expect, it, vi } from 'vitest'

// A server function needs a Start server context to run. These tests are about
// what the handlers cost, not the RPC around them, so each one runs as a plain
// call. A plain export from `catalogue-server.ts` for a test to reach instead
// would pull the whole catalogue into the client bundle.
vi.mock('@tanstack/react-start', () => {
  const builder = {
    validator: () => builder,
    handler: (fn: (ctx: { data: unknown }) => unknown) => (ctx: { data: unknown }) => fn(ctx),
  }
  return { createServerFn: () => builder }
})

const { resolvePath } = await import('./catalogue-server')
const { loadCatalogue } = await import('./catalogue')
const { stillwellGauge } = await import('./stillwell')

describe('resolvePath', () => {
  it('lists Canada and Saint Pierre and Miquelon as separate places', async () => {
    const directory = await resolvePath({ data: { kind: 'tide', path: '/tides/' } })
    if (directory?.page !== 'place') throw new Error('expected the tide directory')
    const canada = directory.index.places.filter((place) => place.name === 'Canada')
    expect(canada.map((place) => place.href)).toEqual(['/tides/ca/'])
    expect(directory.index.places.find((place) => place.href === '/tides/pm/')?.name).toBe('Saint Pierre and Miquelon')

    const territory = await resolvePath({ data: { kind: 'tide', path: '/tides/pm/' } })
    if (territory?.page !== 'place') throw new Error('expected the Saint Pierre and Miquelon directory')
    expect(territory.index.title).toBe('Saint Pierre and Miquelon')

    const station = await resolvePath({ data: { kind: 'tide', path: '/tides/pm/saint-pierre-et-miquelon/' } })
    if (station?.page !== 'station') throw new Error('expected the Saint Pierre and Miquelon station')
    expect(station.station.country).toBe('Saint Pierre and Miquelon')
  })

  it('marks exactly the listed stations whose pages ask Stillwell for live readings', async () => {
    const catalogue = loadCatalogue()
    const byPath = new Map(catalogue.map((s) => [s.path, s]))
    const gauged = catalogue.filter((s) => stillwellGauge(s))
    const paths = new Set(gauged.map((s) => s.path))
    // Every page that lists a tide station, so a mark on a page with no gauge is caught too.
    const parents = new Set(catalogue.filter((s) => s.kind === 'tide').map((s) => s.path.replace(/[^/]+\/$/, '')))
    const seen = new Set<string>()
    for (const path of parents) {
      const hit = await resolvePath({ data: { kind: 'tide', path } })
      if (hit?.page !== 'place') throw new Error(`expected a place page at ${path}, got ${hit?.page}`)
      for (const r of hit.index.rows) {
        const station = byPath.get(r.path)
        // A row with a CHS layer can be marked by DFO's check instead.
        if (!station || station.source !== 'bundled' || station.chs) continue
        expect(r.live === true, r.path).toBe(paths.has(r.path))
        if (r.live) seen.add(r.path)
      }
    }
    expect(seen.size).toBe(paths.size)
    expect(seen.size).toBeGreaterThan(0)
  })

  it('marks CHS-only and merged tide listings when the published gauge check found readings', async () => {
    const path = '/tides/ca/bc/'
    const hit = await resolvePath({ data: { kind: 'tide', path } })
    if (hit?.page !== 'place') throw new Error(`expected a place page at ${path}`)
    const rows = new Map(hit.index.rows.map((row) => [row.slug, row]))

    expect(rows.get('bamberton')).toMatchObject({ live: true })
    expect(rows.get('victoria')).toMatchObject({ live: true })
    for (const slug of ['indian-arm-head', 'fulford-harbour']) {
      expect(rows.get(slug)).toBeDefined()
      expect(rows.get(slug)).not.toHaveProperty('live')
    }

    const currents = await resolvePath({ data: { kind: 'current', path: '/currents/ca/bc/' } })
    if (currents?.page !== 'place') throw new Error('expected the British Columbia current listing')
    expect(currents.index.rows.find((row) => row.slug === 'malibu-rapids')).toBeDefined()
    expect(currents.index.rows.some((row) => row.live)).toBe(false)
  })

  it('leaves the mark off the nearby rows of a station page, which never show it', async () => {
    const gauged = loadCatalogue().find((s) => stillwellGauge(s))!
    const hit = await resolvePath({ data: { kind: 'tide', path: gauged.path } })
    if (hit?.page !== 'station') throw new Error(`expected a station page, got ${hit?.page}`)
    expect(JSON.stringify(hit.nearby)).not.toContain('"live"')
  })

  it('answers the first station page of a cold isolate without ranking every station against every other', async () => {
    // The first station page a Worker isolate serves pays for everything the
    // catalogue builds lazily, all inside that one request. An all-pairs
    // neighbour map over the whole corpus cost about five seconds of CPU on a
    // laptop, several times that on a Worker, and cold isolates on
    // slackwater.xyz died with Cloudflare's 1102. One station's neighbours need
    // one scan of its own kind, and the whole cold request, catalogue load
    // included, takes a few hundred milliseconds. The budget leaves a slow CI
    // runner room while staying far below the all-pairs cost.
    const start = performance.now()
    const hit = await resolvePath({ data: { kind: 'current', path: '/currents/ca/bc/tillicum-bridge/' } })
    expect(performance.now() - start).toBeLessThan(2000)
    if (hit?.page !== 'station') throw new Error(`expected a station page, got ${hit?.page}`)
    expect(hit.nearby).toHaveLength(6)
    const nm = hit.nearby.map((r) => r.nm)
    expect(nm).toEqual([...nm].sort((a, b) => a - b))
  })
})
