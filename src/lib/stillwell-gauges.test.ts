import { describe, expect, it } from 'vitest'
import { GAUGE_MAX_INTERVAL_S, pickGauges, type GaugeRow } from './stillwell-gauges'
import { LIVE_FRESH_MS } from '@slackwater/react'

const row = (id: string, over: Partial<GaugeRow> = {}): GaugeRow => ({
  id, tide_station: 'noaa/9447130', live: true, commercial_use: true, status: 'active',
  first: '1899-01-01T08:00:00Z', interval_s: 360, frame: 'gauge', chart_datum: 'MLLW', preferred: id, ...over,
})

describe('pickGauges', () => {
  it('lists the gauge to ask for a tide station, with the datum its levels come on', () => {
    expect(pickGauges([row('coops/9447130')])).toEqual({ 'noaa/9447130': { gauge: 'coops/9447130', datum: 'MLLW' } })
  })

  it('lists no gauge the page could not draw from', () => {
    const not: Partial<GaugeRow>[] = [
      { live: false }, { commercial_use: false }, { status: 'inactive' }, { first: null },
      { tide_station: null }, { chart_datum: null }, { interval_s: null },
      // Levels the page can't set beside a prediction without a constant error.
      { frame: 'source' }, { frame: 'unknown' }, { frame: null },
      // Too slow for the strip, which breaks its line at any hole longer than a gauge stays fresh.
      { interval_s: 3600 }, { interval_s: GAUGE_MAX_INTERVAL_S + 1 },
    ]
    for (const over of not) expect(pickGauges([row('coops/9447130', over)]), JSON.stringify(over)).toEqual({})
    expect(GAUGE_MAX_INTERVAL_S * 1000).toBeLessThan(LIVE_FRESH_MS)
  })

  it("picks the series its gauge prefers, then the one that reports most often, then by name", () => {
    const copy = row('gesla/seattle', { preferred: 'coops/9447130', interval_s: 60 })
    expect(pickGauges([copy, row('coops/9447130')])['noaa/9447130'].gauge).toBe('coops/9447130')
    const slow = row('a/slow', { preferred: 'x/elsewhere', interval_s: 900 })
    const fast = row('b/fast', { preferred: 'x/elsewhere', interval_s: 300 })
    expect(pickGauges([slow, fast])['noaa/9447130'].gauge).toBe('b/fast')
    const one = row('b/one', { preferred: 'x/elsewhere' })
    const two = row('a/two', { preferred: 'x/elsewhere' })
    expect(pickGauges([one, two])['noaa/9447130'].gauge).toBe('a/two')
  })

  it('lists tide stations in one order whatever order the rows came in, so a refresh that changes nothing changes no file', () => {
    const rows = [row('coops/2', { tide_station: 'noaa/2' }), row('kartverket/OSL', { tide_station: 'kartverket/OSL', chart_datum: 'CD' }), row('coops/1', { tide_station: 'noaa/1' })]
    expect(Object.keys(pickGauges(rows))).toEqual(['kartverket/OSL', 'noaa/1', 'noaa/2'])
    expect(JSON.stringify(pickGauges([...rows].reverse()))).toBe(JSON.stringify(pickGauges(rows)))
  })
})
