import { createCurrentPredictor, createSubordinateCurrentPredictor, createTidePredictor } from '@slackwater/engine'
import { describe, expect, it, vi } from 'vitest'
import { predictSeries, findEvents, findLulls, reduceCurrentEvents, slackWindows, tideExtremes, SLACK_KNOTS } from './predict'
import type { BundledStation, TideReduction } from './station'
import { loadCatalogue } from './catalogue'
import { dayStart } from './format'

vi.mock('@slackwater/engine', { spy: true })

const CURRENT: BundledStation = {
  id: 'noaa/PUG1701', kind: 'current', slug: 'deception-pass', name: 'Deception Pass (Narrows)',
  path: '/currents/us/wa/deception-pass/',
  latitude: 48.4, longitude: -122.64, timezone: 'America/Los_Angeles',
  source: 'bundled',
  offset: 0, floodDirection: 101.5, ebbDirection: 281.5,
  constituents: [{ name: 'M2', amplitude: 3.2, phase: 100 }, { name: 'K1', amplitude: 1.1, phase: 250 }],
}
const TIDE: BundledStation = {
  id: 'noaa/9447130', kind: 'tide', slug: 'seattle', name: 'SEATTLE (Madison St.), Elliott Bay',
  path: '/tides/us/wa/seattle/',
  latitude: 47.6, longitude: -122.34, timezone: 'America/Los_Angeles',
  source: 'bundled',
  // Feet: the catalogue converts the database's metres once, at the boundary.
  constituents: [{ name: 'M2', amplitude: 3.487, phase: 10.8 }, { name: 'K1', amplitude: 2.625, phase: 300 }],
}

describe('predictSeries', () => {
  it('predicts from the station it is given, not a module-level one', () => {
    const start = new Date('2026-09-01T00:00:00Z')
    const a = predictSeries(CURRENT, start, 12)
    const b = predictSeries(TIDE, start, 12)
    expect(a.length).toBeGreaterThan(0)
    expect(b.length).toBe(a.length)
    // Two different stations must not produce an identical curve. This is the
    // regression guard for the module-level predictor this replaces.
    expect(a.map((s) => s.level)).not.toEqual(b.map((s) => s.level))
  })

  it('is deterministic for one station', () => {
    const start = new Date('2026-09-01T00:00:00Z')
    expect(predictSeries(TIDE, start, 6)).toEqual(predictSeries(TIDE, start, 6))
  })

  it('reuses predictors and evicts the least recently used one after 32 entries', () => {
    const builds = vi.mocked(createTidePredictor).mockClear()
    const start = new Date('2026-09-01T00:00:00Z')
    const stations = Array.from({ length: 33 }, () => ({ ...TIDE, constituents: [...TIDE.constituents] }))
    const predict = (station: BundledStation) => predictSeries(station, start, 1)

    predict(stations[0])
    predict(stations[0])
    expect(builds).toHaveBeenCalledTimes(1)

    stations.slice(1, 32).forEach(predict)
    predict(stations[0])
    expect(builds).toHaveBeenCalledTimes(32)

    predict(stations[32])
    predict(stations[0])
    expect(builds).toHaveBeenCalledTimes(33)
    predict(stations[1])
    expect(builds).toHaveBeenCalledTimes(34)
  })

  it('honours a station offset', () => {
    const start = new Date('2026-09-01T00:00:00Z')
    const shifted = { ...CURRENT, offset: 1.5 }
    const base = predictSeries(CURRENT, start, 3)[0].level
    expect(predictSeries(shifted, start, 3)[0].level).toBeCloseTo(base + 1.5, 6)
  })

  it('passes the constituent definitions and Foreman latitude to the engine', () => {
    const start = new Date('2026-09-01T00:00:00Z')
    const end = new Date(+start + 6 * 3600_000)
    const station: BundledStation = {
      ...TIDE,
      constituents: [...TIDE.constituents, { name: 'M2_TEST', amplitude: 1, phase: 0 }],
      predictionOptions: {
        nodeCorrections: 'foreman', latitude: 59.9,
        definitions: [{ name: 'M2_TEST', speed: 28.9841042, coefficients: [2, 0, 0, 0, 0, 0, 0], members: [['M2', 1]] }],
      },
    }
    for (const latitude of [59.9, 10]) {
      const predictionOptions = { ...station.predictionOptions, latitude }
      const expected = createTidePredictor(station.constituents, predictionOptions)
        .getTimelinePrediction({ start, end, timeFidelity: 600 })
      expect(predictSeries({ ...station, predictionOptions }, start, 6).map((s) => s.level))
        .toEqual(expected.map((s) => s.level))
    }
  })

  it('draws a subordinate current through its reduced NOAA maxima', () => {
    const station = loadCatalogue().find((candidate) => candidate.id === 'noaa/ACT0091')
    if (station?.source !== 'bundled') throw new Error('missing ACT0091')
    const levels = predictSeries(station, new Date('2026-06-01T00:00:00Z'), 24, 60)
      .map((sample) => sample.level)
    expect(levels.length).toBeGreaterThan(100)
    expect(Math.max(...levels)).toBeCloseTo(2.55, 0)
    expect(Math.min(...levels)).toBeCloseTo(-2.97, 0)
  })
})

describe('findEvents', () => {
  const events = findEvents(CURRENT, new Date('2026-09-01T00:00:00Z'), 24)

  it('finds slack, which getExtremesPrediction does not supply', () => {
    // Slack is interpolated from sign changes between timeline samples. A
    // version built on extremes alone returns none — this is the assertion
    // that catches that rewrite.
    expect(events.filter((e) => e.kind === 'slack').length).toBeGreaterThan(0)
    expect(events.filter((e) => e.kind === 'slack').every((e) => e.level === 0)).toBe(true)
  })

  it('drops wrong-sign extremes rather than mislabelling them', () => {
    // A "high" that never reaches positive velocity is a weakest-ebb wiggle
    // mid-phase, not a flood. This filter is what keeps the site agreeing
    // with slackwater-web's noaaCurrentState.
    expect(events.filter((e) => e.kind === 'flood').every((e) => e.level > 0)).toBe(true)
    expect(events.filter((e) => e.kind === 'ebb').every((e) => e.level < 0)).toBe(true)
  })

  it('returns events in time order', () => {
    const times = events.map((e) => e.time.getTime())
    expect(times).toEqual([...times].sort((a, b) => a - b))
  })

  it('matches NOAA maxima for a subordinate current', () => {
    const station = loadCatalogue().find((candidate) => candidate.id === 'noaa/ACT0091')
    if (station?.source !== 'bundled') throw new Error('missing ACT0091')
    const predicted = findEvents(station, new Date('2026-06-01T00:00:00Z'), 24)
    for (const official of [
      { kind: 'flood' as const, time: new Date('2026-06-01T02:16:00Z'), level: 2.55 },
      { kind: 'ebb' as const, time: new Date('2026-06-01T08:21:00Z'), level: -2.97 },
    ]) {
      const nearest = predicted.filter((event) => event.kind === official.kind)
        .sort((a, b) => Math.abs(a.time.getTime() - official.time.getTime()) - Math.abs(b.time.getTime() - official.time.getTime()))[0]
      expect(Math.abs(nearest.time.getTime() - official.time.getTime()) / 60_000).toBeLessThan(30)
      expect(Math.abs(nearest.level - official.level)).toBeLessThan(0.4)
    }
  })

  it('stays within NOAA tolerances across the validated subordinate batch', () => {
    const catalogue = new Map(loadCatalogue().map((station) => [station.id, station]))
    const batch = [
      ['PCT0236', ['2026-06-01T04:42:00Z', 0.51], ['2026-06-01T10:24:00Z', -1.78]],
      ['ACT0101', ['2026-06-01T02:27:00Z', 2.97], ['2026-06-01T09:01:00Z', -3.22]],
      ['ACT0221', ['2026-06-01T01:47:00Z', 0.36], ['2026-06-01T08:01:00Z', -0.33]],
      ['ACT0116', ['2026-06-01T04:41:00Z', -0.98], ['2026-06-01T11:04:00Z', 0.88]],
      ['ACT0121', ['2026-06-01T06:36:00Z', -1.19], ['2026-06-01T12:29:00Z', 0.88]],
      ['ACT0091', ['2026-06-01T02:16:00Z', 2.55], ['2026-06-01T08:21:00Z', -2.97]],
      ['COI0211', ['2026-06-01T00:23:00Z', 0.98], ['2026-06-01T07:05:00Z', -1.42]],
      ['COR0301', ['2026-06-01T03:44:00Z', -1.86], ['2026-06-01T11:08:00Z', 1.35]],
    ] as const
    for (const [id, ...official] of batch) {
      const station = catalogue.get(`noaa/${id}`)
      if (station?.source !== 'bundled') throw new Error(`missing ${id}`)
      const predicted = findEvents(station, new Date('2026-05-31T23:00:00Z'), 25)
      for (const [iso, level] of official) {
        const kind = level > 0 ? 'flood' : 'ebb'
        const time = new Date(iso)
        const nearest = predicted.filter((event) => event.kind === kind)
          .sort((a, b) => Math.abs(a.time.getTime() - time.getTime()) - Math.abs(b.time.getTime() - time.getTime()))[0]
        expect(Math.abs(nearest.time.getTime() - time.getTime()) / 60_000, id).toBeLessThan(30)
        expect(Math.abs(nearest.level - level), id).toBeLessThan(0.4)
      }
    }
  })
})

describe('the last slack of a subordinate current', () => {
  // NOAA moves a slack by one offset before flood and another before ebb, so
  // its time depends on a maximum that can fall well after the week shown.
  const week = 7 * 24
  it.each([
    ['noaa/PCT4416', '2026-12-31'],
    ['noaa/ACT8811', '2026-12-28'],
    ['noaa/PCT0261', '2026-12-31'],
    ['noaa/PCT2006', '2026-12-25'],
    ['noaa/ACT0101', '2026-12-30'],
  ])('at %s is the engine’s own, however long the window', (id, day) => {
    const station = loadCatalogue().find((candidate) => candidate.id === id)
    if (station?.source !== 'bundled') throw new Error(`missing ${id}`)
    const start = dayStart(new Date(`${day}T20:00:00Z`), station.timezone)
    const end = +start + week * 3600_000
    const longer = findEvents(station, start, week + 72).filter((e) => +e.time <= end)
    const shown = findEvents(station, start, week)
    expect(shown.map((e) => e.kind)).toEqual(longer.map((e) => e.kind))
    // The search window moves a turn by a fraction of a second.
    shown.forEach((e, i) => expect(Math.abs(+e.time - +longer[i].time)).toBeLessThan(1000))

    // The engine reduces the same reference with code of its own.
    const reduction = station.reduction!
    const axis = { floodDirection: 0, ebbDirection: 180 }
    const reference = createCurrentPredictor(reduction.referenceConstituents, {
      ...reduction.referencePredictionOptions, ...axis, meanFlow: reduction.referenceOffset,
    })
    const slacks = createSubordinateCurrentPredictor(reference, { ...reduction, ...axis })
      .getEventsPrediction({ start, end: new Date(end) })
      .filter((e) => e.kind === 'slack')
    const own = shown.filter((e) => e.kind === 'slack')
    expect(own.length).toBe(slacks.length)
    own.forEach((e, i) => expect(Math.abs(+e.time - +slacks[i].time)).toBeLessThan(60_000))
  })
})

describe('findLulls', () => {
  const start = new Date('2026-09-01T00:00:00Z')
  const bundled = (id: string) => {
    const station = loadCatalogue().find((candidate) => candidate.id === id)
    if (station?.source !== 'bundled') throw new Error(`missing ${id}`)
    return station
  }

  it('finds where the ebb weakens without reversing, which findEvents leaves out', () => {
    const station = bundled('noaa/PUG1502')
    const lulls = findLulls(station, start, 72)
    expect(lulls.length).toBeGreaterThan(0)
    const events = findEvents(station, start, 72)
    const curve = predictSeries(station, start, 72)
    for (const lull of lulls) {
      expect(lull.kind === 'minEbb').toBe(lull.level < 0)
      expect(events.some((e) => +e.time === +lull.time)).toBe(false)
      // No slack within an hour: the water keeps running the same way.
      const near = curve.filter((p) => Math.abs(+p.time - +lull.time) <= 3600_000)
      expect(near.every((p) => Math.sign(p.level) === Math.sign(lull.level))).toBe(true)
    }
  })

  it('moves and scales a subordinate current’s lulls with its flood or ebb offset and ratio', () => {
    const station = bundled('noaa/ACT7291')
    const reduction = station.reduction!
    const own = findLulls(station, start, 72)
    expect(own.length).toBeGreaterThan(0)
    const reference = findLulls({ ...station, id: reduction.referenceId, constituents: reduction.referenceConstituents,
      offset: reduction.referenceOffset, predictionOptions: reduction.referencePredictionOptions,
      reduction: undefined }, new Date(+start - 86_400_000), 120)
    for (const lull of own) {
      const flood = lull.kind === 'minFlood'
      const offset = (flood ? reduction.floodTimeOffset : reduction.ebbTimeOffset) * 1000
      const source = reference.find((r) => r.kind === lull.kind && +r.time + offset === +lull.time)
      expect(source).toBeDefined()
      expect(lull.level).toBeCloseTo(source!.level * (flood ? reduction.floodSpeedRatio : reduction.ebbSpeedRatio), 10)
    }
  })

  it('keeps every lull between knots running the same way, at every bundled current', () => {
    // A subordinate's lulls move by its flood or ebb offset and its slacks by
    // its own, so a lull could in principle cross a slack and draw a false
    // reversal. This checks a month of the whole catalogue for one.
    const out: string[] = []
    for (const station of loadCatalogue()) {
      if (station.kind !== 'current' || station.source !== 'bundled') continue
      const lulls = findLulls(station, start, 30 * 24)
      if (!lulls.length) continue
      const knots: { time: Date; level: number; kind: string }[] = [...findEvents(station, start, 30 * 24), ...lulls]
        .sort((a, b) => +a.time - +b.time)
      knots.forEach((knot, i) => {
        if (knot.kind !== 'minFlood' && knot.kind !== 'minEbb') return
        const sign = knot.kind === 'minFlood' ? 1 : -1
        for (const near of [knots[i - 1], knots[i + 1]]) {
          if (near && (Math.sign(near.level) === -sign || +near.time === +knot.time)) {
            out.push(`${station.id} ${knot.time.toISOString()} ${knot.kind} beside ${near.kind}`)
          }
        }
      })
    }
    expect(out).toEqual([])
  }, 120_000)

  it('draws a subordinate current down to each lull when asked to, and leaves the station pages’ curve alone', () => {
    const station = bundled('noaa/ACT7291')
    const lulls = findLulls(station, start, 72)
    const curve = predictSeries(station, start, 72, 60, { lulls: true })
    const plain = predictSeries(station, start, 72, 60)
    const at = (series: typeof curve, time: number) =>
      series.reduce((a, b) => (Math.abs(+b.time - time) < Math.abs(+a.time - time) ? b : a)).level
    for (const lull of lulls) {
      const t = +lull.time
      expect(at(curve, t)).toBeCloseTo(lull.level, 2)
      // Weaker at the lull than half an hour either side, still the same way.
      for (const side of [t - 1800_000, t + 1800_000]) {
        expect(Math.abs(at(curve, side))).toBeGreaterThan(Math.abs(lull.level))
        expect(Math.sign(at(curve, side))).toBe(Math.sign(lull.level))
      }
      expect(Math.abs(at(plain, t) - lull.level)).toBeGreaterThan(0.01)
    }
  })
})

describe('reduceCurrentEvents', () => {
  it('uses the offset and ratio for each event and the phase after each slack', () => {
    const at = (hour: number) => new Date(`2026-06-01T${String(hour).padStart(2, '0')}:00:00Z`)
    const events = [
      { kind: 'slack' as const, time: at(1), level: 0 },
      { kind: 'flood' as const, time: at(2), level: 2 },
      { kind: 'slack' as const, time: at(3), level: 0 },
      { kind: 'ebb' as const, time: at(4), level: -3 },
    ]

    const reduced = reduceCurrentEvents(events, {
      referenceId: 'noaa/REF@11', referenceConstituents: [], referenceOffset: 0,
      slackBeforeFloodOffset: 600, slackBeforeEbbOffset: -900,
      floodTimeOffset: -1800, ebbTimeOffset: 1200,
      floodSpeedRatio: 1.5, ebbSpeedRatio: 0.8,
    })
    expect(reduced).toMatchObject([
      { kind: 'slack', time: new Date('2026-06-01T01:10:00Z'), level: 0 },
      { kind: 'flood', time: new Date('2026-06-01T01:30:00Z'), level: 3 },
      { kind: 'slack', time: new Date('2026-06-01T02:45:00Z'), level: 0 },
      { kind: 'ebb', time: new Date('2026-06-01T04:20:00Z') },
    ])
    expect(reduced[3].level).toBeCloseTo(-2.4)
  })
})

describe('slackWindows', () => {
  const start = new Date('2026-09-01T00:00:00Z')
  const windows = slackWindows(predictSeries(CURRENT, start, 24))

  it('opens and closes exactly where the curve meets the threshold', () => {
    expect(windows.length).toBeGreaterThan(0)
    const end = new Date(start.getTime() + 24 * 3600_000)
    // The endpoints are interpolated crossings, not the nearest 10-minute
    // sample: at a fast gate a sample lands a long way from the edge. The one
    // exception is a window still open when the frame runs out — that end is
    // the frame, and the water there is inside the band, not on its edge.
    for (const w of windows) {
      for (const edge of [w.start, w.end]) {
        const clamped = edge <= start || edge >= new Date(end.getTime() - 600_000)
        // Fidelity 1, not the default: the timeline snaps to a 10-minute grid,
        // which is the very error the interpolation exists to remove.
        const at = Math.abs(predictSeries(CURRENT, edge, 1 / 3600, 1)[0].level)
        if (clamped) expect(at).toBeLessThanOrEqual(SLACK_KNOTS)
        else expect(at).toBeCloseTo(SLACK_KNOTS, 2)
      }
    }
  })

  it('clamps a window still open at the frame edge rather than dropping it', () => {
    // Start the frame inside a window: the water is already slack at t=0, so
    // there is no opening crossing to find. Half a window is still water you
    // can transit, and the chart draws to the frame either way.
    const w = windows[0]
    const mid = new Date((w.start.getTime() + w.end.getTime()) / 2)
    const clipped = slackWindows(predictSeries(CURRENT, mid, 24))
    // The frame's first sample, not `mid` exactly — the predictor's timeline
    // snaps to its own 10-minute grid, so the frame edge is within one sample.
    expect(Math.abs(clipped[0].start.getTime() - mid.getTime())).toBeLessThanOrEqual(600_000)
    // And it is a clamp, not a crossing: the water there is inside the band.
    const at = Math.abs(predictSeries(CURRENT, clipped[0].start, 1 / 3600, 1)[0].level)
    expect(at).toBeLessThan(SLACK_KNOTS)
  })

  it('wraps each slack, one window per reversal', () => {
    const slacks = findEvents(CURRENT, start, 24)
      .filter((e) => e.kind === 'slack')
      .map((e) => e.time.getTime())
    expect(windows.length).toBe(slacks.length)
    for (const w of windows) {
      const inside = slacks.filter((t) => t >= w.start.getTime() && t <= w.end.getTime())
      expect(inside.length).toBe(1)
    }
  })

  it('is not fooled by a lull that never reverses', () => {
    // Bias the whole day just above zero, so the curve dips well inside the
    // threshold and builds back the way it came. That is weak water, not
    // slack — drawing it green promises a transit that never opens.
    const levels = predictSeries(CURRENT, start, 24).map((s) => s.level)
    const lull = { ...CURRENT, offset: -Math.min(...levels) + 0.2 }
    expect(Math.min(...predictSeries(lull, start, 24).map((s) => s.level))).toBeCloseTo(0.2, 6)
    expect(slackWindows(predictSeries(lull, start, 24))).toEqual([])
  })
})

describe('tideExtremes', () => {
  // Two days, so the alternation has to survive more than one tidal cycle.
  const extremes = tideExtremes(TIDE, new Date('2026-09-01T00:00:00Z'), 48)

  it('alternates high and low', () => {
    // A run of two highs would mean a plateau was read as a turn, which is the
    // failure `findEvents`' sign filter causes when it is pointed at a tide.
    expect(extremes.length).toBeGreaterThan(3)
    for (let i = 1; i < extremes.length; i++) {
      expect(extremes[i].high, `${i}`).toBe(!extremes[i - 1].high)
    }
  })

  it('returns them in time order', () => {
    const times = extremes.map((e) => e.time.getTime())
    expect(times).toEqual([...times].sort((a, b) => a - b))
  })

  it('keeps the extremes the current-only sign filter would drop', () => {
    // `findEvents` filters `high ? level > 0 : level < 0`, which is right for a
    // signed velocity and wrong for a height above datum. Lift the whole curve
    // clear of datum — what a real station's `datumShift` does — and every low
    // is positive, so that filter would leave nothing but highs.
    const above = { ...TIDE, offset: 9 }
    const lifted = tideExtremes(above, new Date('2026-09-01T00:00:00Z'), 48)
    expect(lifted.every((e) => e.level > 0)).toBe(true)
    expect(lifted.some((e) => !e.high)).toBe(true)
    expect(findEvents(above, new Date('2026-09-01T00:00:00Z'), 48).some((e) => e.kind === 'ebb')).toBe(false)
  })
})

describe('subordinate tides', () => {
  const start = new Date('2026-09-01T00:00:00Z')
  const reference = { ...TIDE, offset: 6.64 }
  // A subordinate carries no constituents of its own: the reference's sit in
  // the reduction, so summing `constituents` cannot quietly predict Seattle.
  const subordinate = (height: TideReduction['height']): BundledStation => ({
    ...TIDE, id: 'noaa/9448601', slug: 'yokeko-point', name: 'Yokeko Point',
    constituents: [],
    tideReduction: {
      referenceId: reference.id,
      referenceConstituents: reference.constituents,
      referenceOffset: reference.offset,
      highTimeOffset: 26 * 60,
      lowTimeOffset: 38 * 60,
      height,
    },
  })
  // Padded so every reference extreme that lands inside the window once
  // shifted is in the list to compare against.
  const ref = tideExtremes(reference, new Date(+start - 3 * 3600_000), 54)
  const shifted = (e: { time: Date; high: boolean }) =>
    new Date(+e.time + (e.high ? 26 : 38) * 60_000)
  const inWindow = ref.filter((e) => shifted(e) >= start && +shifted(e) <= +start + 48 * 3600_000)

  it('shifts the reference highs and lows by their own time offsets and adds a fixed height', () => {
    const extremes = tideExtremes(subordinate({ type: 'fixed', high: -0.98, low: -0.2 }), start, 48)
    expect(extremes.length).toBe(inWindow.length)
    extremes.forEach((e, i) => {
      expect(e.high).toBe(inWindow[i].high)
      // The predictor's extreme search moves by milliseconds with its window.
      expect(Math.abs(+e.time - +shifted(inWindow[i]))).toBeLessThan(1000)
      expect(e.level).toBeCloseTo(inWindow[i].level + (e.high ? -0.98 : -0.2), 3)
    })
  })

  it('multiplies the height above chart datum by a ratio', () => {
    const extremes = tideExtremes(subordinate({ type: 'ratio', high: 0.86, low: 0.91 }), start, 48)
    expect(extremes.length).toBe(inWindow.length)
    extremes.forEach((e, i) => {
      expect(e.level).toBeCloseTo(inWindow[i].level * (e.high ? 0.86 : 0.91), 3)
    })
  })

  it('draws a curve through the corrected extremes and nowhere past them', () => {
    const station = subordinate({ type: 'fixed', high: -0.98, low: -0.2 })
    const extremes = tideExtremes(station, start, 48)
    for (const e of extremes) {
      expect(predictSeries(station, e.time, 1 / 3600, 1)[0].level).toBeCloseTo(e.level, 3)
    }
    const levels = predictSeries(station, start, 48).map((s) => s.level)
    expect(Math.max(...levels)).toBeLessThanOrEqual(Math.max(...extremes.map((e) => e.level)) + 1e-3)
    expect(Math.min(...levels)).toBeGreaterThanOrEqual(Math.min(...extremes.map((e) => e.level)) - 1e-3)
  })

  it('uses the reference’s nodal options before applying the published reduction', () => {
    const predictionOptions = { nodeCorrections: 'foreman' as const, latitude: 59.9 }
    const station = subordinate({ type: 'ratio', high: 1, low: 1 })
    station.predictionOptions = { nodeCorrections: 'schureman' }
    station.tideReduction = {
      ...station.tideReduction!,
      referencePredictionOptions: predictionOptions,
      highTimeOffset: 0,
      lowTimeOffset: 0,
    }
    const expected = createTidePredictor(reference.constituents, { ...predictionOptions, offset: reference.offset })
      .getExtremesPrediction({ start, end: new Date(+start + 48 * 3600_000) })
    const actual = tideExtremes(station, start, 48)
    expect(actual.length).toBe(expected.length)
    actual.forEach((event, index) => {
      expect(event.level).toBeCloseTo(expected[index].level, 6)
      expect(Math.abs(+event.time - +expected[index].time)).toBeLessThan(1000)
    })
  })

  it('does not predict the reference water under the subordinate name', () => {
    const own = predictSeries(subordinate({ type: 'fixed', high: -0.98, low: -0.2 }), start, 24)
    expect(own.map((s) => s.level)).not.toEqual(predictSeries(reference, start, 24).map((s) => s.level))
  })
})
