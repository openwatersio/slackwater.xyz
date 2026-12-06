import { describe, expect, it } from 'vitest'
import fixture from './__fixtures__/stillwell-levels.json' with { type: 'json' }
import type { LiveAsk } from './live-plan'
import { stillwellLive } from './live-source'
import type { BundledStation, Station } from './station'
import { LIVE_FRESH_MS } from '@slackwater/react'
import { fetchStillwellLevels, STILLWELL, STILLWELL_REACH_MS, stillwellGauge } from './stillwell'

const seattle: BundledStation = {
  id: 'noaa/9447130', kind: 'tide', slug: 'seattle', name: 'Seattle',
  path: '/tides/us/wa/seattle/',
  latitude: 47.6, longitude: -122.34, timezone: 'America/Los_Angeles',
  source: 'bundled', chartDatum: 'MLLW', gauge: 'coops/9447130',
  constituents: [{ name: 'M2', amplitude: 3.487, phase: 10.8 }],
}
const SEATTLE = { gauge: 'coops/9447130', tideStation: 'noaa/9447130', chartDatum: 'MLLW' }
const FROM = new Date(fixture.asked.start)
const TO = new Date(fixture.asked.end)

function replay(body: unknown = fixture, status = 200) {
  const urls: string[] = []
  const fetcher: typeof fetch = async (input) => {
    urls.push(String(input))
    return { ok: status >= 200 && status < 300, status, json: async () => body } as Response
  }
  return { urls, fetcher }
}

describe('stillwellGauge', () => {
  it('is the gauge the catalogue named for the station', () => {
    expect(stillwellGauge(seattle)).toBe('coops/9447130')
    expect(stillwellGauge({ ...seattle, id: 'kartverket/OSL', chartDatum: 'CD', gauge: 'kartverket/OSL' })).toBe('kartverket/OSL')
  })

  it('names none for a station the catalogue named none for, or that could not check an answer', () => {
    const not: Station[] = [
      { ...seattle, gauge: undefined },
      { ...seattle, kind: 'current' },
      // With no chart datum named, there is nothing to check Stillwell's answer against.
      { ...seattle, chartDatum: undefined },
    ]
    for (const station of not) expect(stillwellGauge(station), station.id).toBeUndefined()
  })
})

describe('STILLWELL_REACH_MS', () => {
  it('reaches further than the strip does unasked, for readings that arrive late', () => {
    expect(STILLWELL_REACH_MS).toBe(45 * 60_000)
    expect(STILLWELL_REACH_MS).toBeGreaterThan(LIVE_FRESH_MS)
  })
})

describe('fetchStillwellLevels', () => {
  const ask = (fetcher: typeof fetch, signal?: AbortSignal) =>
    fetchStillwellLevels({ gauge: 'coops/9447130', tideStation: 'noaa/9447130', chartDatum: 'MLLW' }, FROM, TO, fetcher, signal)

  it('asks once, for the gauge over the hours given, in feet', async () => {
    const { urls, fetcher } = replay()
    await ask(fetcher)
    expect(urls).toEqual([
      `${STILLWELL}/stations/coops/9447130/levels?start=${FROM.toISOString()}&end=${TO.toISOString()}&units=feet&step=raw`,
    ])
    expect(STILLWELL).toBe('https://api.openwaters.io/water-levels')
  })

  it('asks in whole minutes, and with no end for a span that runs to now, so readers share the API\'s cached answers', async () => {
    const now = Date.now()
    const { urls, fetcher } = replay()
    await fetchStillwellLevels(SEATTLE, new Date(now - 3_600_000 + 12_345), new Date(now - 500), fetcher)
    const asked = new URL(urls[0])
    expect(asked.searchParams.has('end')).toBe(false)
    expect(new Date(asked.searchParams.get('start')!).getTime() % 60_000).toBe(0)
    expect(new Date(asked.searchParams.get('start')!).getTime()).toBeLessThanOrEqual(now - 3_600_000 + 12_345)
  })

  it('rounds an older span outward to whole minutes, and still keeps only what was asked for', async () => {
    const from = new Date(FROM.getTime() + 17_482)
    const to = new Date(FROM.getTime() + 30 * 60_000 + 17_482)
    const { urls, fetcher } = replay()
    const got = await fetchStillwellLevels(SEATTLE, from, to, fetcher)
    const asked = new URL(urls[0])
    expect(asked.searchParams.get('start')).toBe(FROM.toISOString())
    expect(asked.searchParams.get('end')).toBe(new Date(FROM.getTime() + 31 * 60_000).toISOString())
    if (typeof got === 'string') throw new Error(got)
    const minute = (t: number, up: boolean) => (up ? Math.ceil : Math.floor)(t / 60_000) * 60_000
    expect(got.readings.every((p) => p.time.getTime() >= minute(from.getTime(), false) && p.time.getTime() <= minute(to.getTime(), true))).toBe(true)
    expect(got.readings.length).toBeGreaterThan(0)
  })

  it("matches NOAA's own figures for the same gauge and times", () => {
    // Checked against api.tidesandcurrents.noaa.gov (water_level, MLLW, feet) on 2026-12-05: all 29 rows agree
    // within 0.002 ft, the rounding between metres and feet. The first and last of NOAA's own values:
    expect(Math.abs(fixture.levels[0].level - 10.071)).toBeLessThan(0.005)
    expect(Math.abs(fixture.levels[fixture.levels.length - 1].level - 8.128)).toBeLessThan(0.005)
    expect(fixture.datum).toBe('MLLW')
  })

  it("hands back Stillwell's readings as they came, oldest first, with whose they are", async () => {
    const reversed = { ...fixture, levels: [...fixture.levels].reverse() }
    const got = await ask(replay(reversed).fetcher)
    if (typeof got === 'string') throw new Error(got)
    expect(got.readings).toHaveLength(fixture.levels.length)
    expect(got.readings[0]).toEqual({ time: new Date(fixture.levels[0].time), level: fixture.levels[0].level })
    expect(got.readings.every((p, i) => i === 0 || p.time > got.readings[i - 1].time)).toBe(true)
    expect(got.attribution).toEqual(fixture.attribution)
    expect(got.attribution[0]).toContain('NOAA')
  })

  it('keeps only readings Stillwell calls good or preliminary, with a readable time and height, inside the hours asked', async () => {
    const at = (minute: number, flag: string, level: unknown = 9) => ({
      time: new Date(FROM.getTime() + minute * 60_000).toISOString(), level, flag,
    })
    const levels = [
      at(0, 'good'), at(6, 'preliminary'), at(12, 'suspect'), at(18, 'interpolated'), at(24, 'bad'),
      at(30, 'good', null), at(36, 'good', 'high'), { time: 'when', level: 9, flag: 'good' }, null,
      at(-6, 'good'), at(60 * 24, 'good'),
      // A flag that isn't a word, and a day that doesn't exist, which a lenient parse rolls into March.
      { ...at(42, 'good'), flag: ['good'] }, { time: '2026-02-31T12:00:00Z', level: 9, flag: 'good' },
    ]
    const got = await ask(replay({ ...fixture, levels }).fetcher)
    if (typeof got === 'string') throw new Error(got)
    expect(got.readings.map((p) => (p.time.getTime() - FROM.getTime()) / 60_000)).toEqual([0, 6])
  })

  it('says there is no gauge when Stillwell does not know the station, or may not serve it', async () => {
    expect(await ask(replay({ message: 'Unknown station coops/9447130' }, 404).fetcher)).toBe('none')
    expect(await ask(replay({ message: 'terms bar commercial use' }, 451).fetcher)).toBe('none')
  })

  it('says there is no gauge when Stillwell reports the station offline, so the page stops asking', async () => {
    // A gauge removed years ago is still a station Stillwell knows: it answers, with nothing and a status.
    expect(await ask(replay({ ...fixture, status: 'offline', levels: [] }).fetcher)).toBe('none')
  })

  it('marks a stale answer as behind: a gauge running late, or an old copy served during an outage', async () => {
    // Stillwell uses one status for both, and the copy can be from before readings the page holds.
    const got = await ask(replay({ ...fixture, status: 'stale' }).fetcher)
    expect(got).toMatchObject({ behind: true })
    expect(typeof got === 'object' && got.readings.length).toBe(fixture.levels.length)
    expect(await ask(replay().fetcher)).not.toHaveProperty('behind')
  })

  it('asks again, and does not give up on the gauge, when an old copy names another tide station or datum', async () => {
    // The copy can be from before the gauge was linked as the list has it; the fresh answer may well match.
    const moved = { ...fixture, status: 'stale', station: { ...fixture.station, tide_station: 'noaa/9444090' } }
    expect(await ask(replay(moved).fetcher)).toBe('failed')
    expect(await ask(replay({ ...fixture, status: 'stale', datum: 'STND' }).fetcher)).toBe('failed')
  })

  it('keeps a reading on the minute the span was rounded out to', async () => {
    const from = new Date(FROM.getTime() + 20_000)
    const got = await fetchStillwellLevels(SEATTLE, from, TO, replay().fetcher)
    if (typeof got === 'string') throw new Error(got)
    // The fixture's first reading is on the whole minute the request was rounded down to.
    expect(got.readings[0].time.getTime()).toBe(FROM.getTime())
  })

  it('refuses readings that come with no credit, which may not be shown without one', async () => {
    expect(await ask(replay({ ...fixture, attribution: [] }).fetcher)).toBe('failed')
    expect(await ask(replay({ ...fixture, attribution: undefined }).fetcher)).toBe('failed')
    // An answer with no readings in it owes no credit.
    const empty = await ask(replay({ ...fixture, levels: [], attribution: [] }).fetcher)
    expect(empty).toEqual({ readings: [], attribution: [] })
  })

  it('says the request failed for anything else that is not an answer', async () => {
    expect(await ask(replay({ message: 'loading' }, 503).fetcher)).toBe('failed')
    expect(await ask(replay('not json at all').fetcher)).toBe('failed')
    expect(await ask(replay({ ...fixture, levels: 'none' }).fetcher)).toBe('failed')
    const broken: typeof fetch = async () => {
      throw new TypeError('Failed to fetch')
    }
    expect(await ask(broken)).toBe('failed')
  })

  it("refuses an answer for a gauge Stillwell now links to another tide station, whose prediction this isn't", async () => {
    const moved = { ...fixture, station: { ...fixture.station, tide_station: 'noaa/9444090' } }
    expect(await ask(replay(moved).fetcher)).toBe('mismatch')
    expect(await ask(replay({ ...fixture, station: undefined }).fetcher)).toBe('mismatch')
  })

  it('refuses an answer on another datum or frame, which would draw as a constant false gap', async () => {
    expect(await ask(replay({ ...fixture, datum: 'MSL' }).fetcher)).toBe('mismatch')
    expect(await ask(replay({ ...fixture, frame: 'source' }).fetcher)).toBe('mismatch')
    expect(await ask(replay({ ...fixture, frame: undefined }).fetcher)).toBe('mismatch')
  })

  it('passes its signal to the request', async () => {
    const stop = new AbortController()
    let seen: AbortSignal | undefined
    const fetcher: typeof fetch = async (_input, init) => {
      seen = init?.signal ?? undefined
      return { ok: true, status: 200, json: async () => fixture } as Response
    }
    await ask(fetcher, stop.signal)
    expect(seen).toBe(stop.signal)
  })
})

describe('stillwellLive', () => {
  const span: LiveAsk = { from: FROM, to: TO, resolution: 'FIVE_MINUTES' }
  const signal = new AbortController().signal

  it('answers with the readings and reports whose they are', async () => {
    let lines: string[] | undefined
    const source = stillwellLive(SEATTLE, (l) => { lines = l }, replay().fetcher)
    const got = await source.ask(span, signal)
    expect(Array.isArray(got) && got.length).toBe(fixture.levels.length)
    expect(lines).toEqual(fixture.attribution)
    expect(source.key).toBe('stillwell:coops/9447130')
    expect(source.queue).toBeUndefined()
    // Readings reach Stillwell late, so a later ask looks back over what it asked before.
    expect(source.overlap).toBeGreaterThanOrEqual(3_600_000)
  })

  it('treats a missing gauge and a mismatched answer alike: nothing to show, nothing more to ask', async () => {
    const lines: string[][] = []
    const none = stillwellLive(SEATTLE, (l) => lines.push(l), replay({}, 404).fetcher)
    const off = stillwellLive(SEATTLE, (l) => lines.push(l), replay({ ...fixture, datum: 'STND' }).fetcher)
    expect(await none.ask(span, signal)).toBe('none')
    expect(await off.ask(span, signal)).toBe('none')
    expect(lines).toEqual([])
  })

  it('passes on that an answer is behind, so the readings held are not let go for it', async () => {
    const source = stillwellLive(SEATTLE, () => {}, replay({ ...fixture, status: 'stale' }).fetcher)
    const got = await source.ask(span, signal)
    expect(got).toHaveProperty('behind')
    expect(typeof got === 'object' && 'behind' in got && got.behind.length).toBe(fixture.levels.length)
  })

  it('passes a failure on, to be asked again', async () => {
    const source = stillwellLive(SEATTLE, () => {}, replay({}, 500).fetcher)
    expect(await source.ask(span, signal)).toBe('failed')
  })
})
