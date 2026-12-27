import { createTidePredictor } from '@slackwater/engine'
import type { BundledStation, CurrentReduction } from './station'

export interface Sample {
  time: Date
  /** Signed knots for a current, height for a tide. */
  level: number
  /** Published current speed and Set, when supplied by CHS. */
  magnitude?: number
  direction?: number
}

export type EventKind = 'slack' | 'flood' | 'ebb'

export interface StationEvent {
  kind: EventKind
  time: Date
  /** Signed for flood/ebb, exactly 0 for slack. */
  level: number
}

export function reduceCurrentEvents(events: StationEvent[], reduction: CurrentReduction): StationEvent[] {
  return events.map((event, index) => {
    if (event.kind === 'flood') return {
      ...event,
      time: new Date(event.time.getTime() + reduction.floodTimeOffset * 1000),
      level: event.level * reduction.floodSpeedRatio,
    }
    if (event.kind === 'ebb') return {
      ...event,
      time: new Date(event.time.getTime() + reduction.ebbTimeOffset * 1000),
      level: event.level * reduction.ebbSpeedRatio,
    }
    const next = events.slice(index + 1).find((candidate) => candidate.kind !== 'slack')
    const offset = next?.kind === 'ebb'
      ? reduction.slackBeforeEbbOffset
      : reduction.slackBeforeFloodOffset
    return { ...event, time: new Date(event.time.getTime() + offset * 1000) }
  }).sort((a, b) => a.time.getTime() - b.time.getTime())
}

// Each predictor retains a model registry. Keep a small cache even when the
// Worker holds the entire catalogue and visits many different stations.
const PREDICTOR_CACHE_SIZE = 32
const predictors = new Map<BundledStation['constituents'], {
  offset: number
  options: BundledStation['predictionOptions']
  predictor: ReturnType<typeof createTidePredictor>
}>()

function predictorFor(station: BundledStation) {
  const { constituents, predictionOptions: options } = station
  const offset = station.offset ?? 0
  const cached = predictors.get(constituents)
  if (cached && cached.offset === offset && cached.options === options) {
    predictors.delete(constituents)
    predictors.set(constituents, cached)
    return cached.predictor
  }
  const predictor = createTidePredictor(constituents, { ...options, offset })
  predictors.delete(constituents)
  if (predictors.size === PREDICTOR_CACHE_SIZE) predictors.delete(predictors.keys().next().value!)
  predictors.set(constituents, { offset, options, predictor })
  return predictor
}

/**
 * The curve, for drawing.
 *
 * Use the library's own timeline rather than calling `getWaterLevelAtTime` per
 * sample: the timeline is computed in one pass and aligned to clock boundaries,
 * which the frame-edge logic below relies on.
 */
export function predictSeries(
  station: BundledStation,
  start: Date,
  hours: number,
  fidelitySeconds = 600,
  /** Draw a subordinate current through its lulls too, for views that list them. */
  { lulls = false }: { lulls?: boolean } = {},
): Sample[] {
  const end = new Date(start.getTime() + hours * 3600_000)
  if (station.tideReduction) {
    // Half-cosine between corrected extremes, as the app and NOAA draw a
    // subordinate. The pad is longer than any gap between neighbouring extremes.
    const pad = 15 * 3600_000
    const knots = tideExtremes(station, new Date(start.getTime() - pad), hours + 2 * pad / 3600_000)
    const samples: Sample[] = []
    let knot = 0
    for (let time = start.getTime(); time <= end.getTime(); time += fidelitySeconds * 1000) {
      while (knot + 2 < knots.length && knots[knot + 1].time.getTime() <= time) knot++
      const a = knots[knot]
      const b = knots[knot + 1]
      if (!a || !b) {
        samples.push({ time: new Date(time), level: a?.level ?? 0 })
        continue
      }
      const fraction = Math.min(1, Math.max(0, (time - a.time.getTime()) / (b.time.getTime() - a.time.getTime())))
      const eased = (1 - Math.cos(Math.PI * fraction)) / 2
      samples.push({ time: new Date(time), level: a.level + (b.level - a.level) * eased })
    }
    return samples
  }
  if (station.reduction) {
    const pad = 8 * 3600_000
    const from = new Date(start.getTime() - pad)
    const span = hours + 2 * pad / 3600_000
    const events: { time: Date; level: number }[] = findEvents(station, from, span)
    if (lulls) {
      events.push(...findLulls(station, from, span))
      events.sort((x, y) => x.time.getTime() - y.time.getTime())
    }
    const samples: Sample[] = []
    let event = 0
    for (let time = start.getTime(); time <= end.getTime(); time += fidelitySeconds * 1000) {
      while (event + 1 < events.length && events[event + 1].time.getTime() < time) event++
      const a = events[event]
      const b = events[event + 1]
      if (!a || !b) {
        samples.push({ time: new Date(time), level: 0 })
        continue
      }
      // Two knots shifted onto one instant would divide by zero.
      const gap = b.time.getTime() - a.time.getTime()
      const fraction = gap > 0 ? (time - a.time.getTime()) / gap : 1
      const eased = (1 - Math.cos(Math.PI * fraction)) / 2
      samples.push({ time: new Date(time), level: a.level + (b.level - a.level) * eased })
    }
    return samples
  }
  return predictorFor(station)
    .getTimelinePrediction({ start, end, timeFidelity: fidelitySeconds })
    .map((p) => ({ time: new Date(p.time), level: p.level }))
}

/** How far past the window to look for a slack's next maximum: a year, the slowest cycle (SA) in the catalogue. */
const MAX_PHASE_SEARCH_DAYS = 366

/**
 * Slack, max flood and max ebb, in time order.
 *
 * This is `currents.ts`'s existing algorithm with the station passed in. Do NOT
 * simplify it to `getExtremesPrediction` alone — two behaviours here are load
 * bearing and neither is visible in the predictor's API:
 *
 * 1. `getExtremesPrediction` returns NO slack events. Slack is interpolated
 *    below from the sign change between timeline samples.
 * 2. A "high" that never reaches positive velocity (or a "low" that never goes
 *    negative) is a weakest-ebb/flood wiggle mid-phase, not a turn. Labelling it
 *    a max would misdescribe the day, and this filter is what keeps the site
 *    agreeing with slackwater-web's noaaCurrentState.
 */
export function findEvents(station: BundledStation, start: Date, hours: number): StationEvent[] {
  if (station.reduction) {
    const reduction = station.reduction
    const pad = Math.max(
      Math.abs(reduction.slackBeforeFloodOffset), Math.abs(reduction.slackBeforeEbbOffset),
      Math.abs(reduction.floodTimeOffset), Math.abs(reduction.ebbTimeOffset),
    ) + 3600
    const from = new Date(start.getTime() - pad * 1000)
    const end = new Date(start.getTime() + hours * 3600_000)
    const reference = referenceOf(station, reduction)
    const slackOffsets = [reduction.slackBeforeFloodOffset, reduction.slackBeforeEbbOffset]
    const canLand = (slack: StationEvent) => slackOffsets.some((seconds) => {
      const shifted = slack.time.getTime() + seconds * 1000
      return shifted >= start.getTime() && shifted <= end.getTime()
    })
    // A slack's offset depends on the maximum after it, so look further ahead
    // until every slack that could land in the window has one, as
    // `@slackwater/engine` does.
    for (let days = 0; ; days = Math.min(days * 2 || 1, MAX_PHASE_SEARCH_DAYS)) {
      const events = findEvents(reference, from, hours + 2 * pad / 3600 + days * 24)
      const lastMax = events.map((event) => event.kind !== 'slack').lastIndexOf(true)
      const unsettled = slackOffsets[0] !== slackOffsets[1] && events.slice(lastMax + 1).some(canLand)
      if (unsettled && days < MAX_PHASE_SEARCH_DAYS) continue
      return reduceCurrentEvents(events, reduction)
        .filter((event) => event.time >= start && event.time <= end)
    }
  }
  const end = new Date(start.getTime() + hours * 3600_000)

  const extremes: StationEvent[] = predictorFor(station)
    .getExtremesPrediction({ start, end })
    .filter((e: { high: boolean; level: number }) => (e.high ? e.level > 0 : e.level < 0))
    .map((e: { high: boolean; level: number; time: number | Date }) => ({
      kind: (e.high ? 'flood' : 'ebb') as EventKind,
      time: new Date(e.time),
      level: e.level,
    }))

  // Slack: interpolate the sign change between timeline samples. At 600s
  // sampling that lands the crossing within seconds for a real station.
  const timeline = predictSeries(station, start, hours)
  const slacks: StationEvent[] = []
  for (let i = 1; i < timeline.length; i++) {
    const a = timeline[i - 1]
    const b = timeline[i]
    if (a.level === 0 || a.level > 0 === b.level > 0) continue
    const frac = a.level / (a.level - b.level)
    slacks.push({
      kind: 'slack',
      time: new Date(a.time.getTime() + frac * (b.time.getTime() - a.time.getTime())),
      level: 0,
    })
  }

  return [...extremes, ...slacks].sort((x, y) => x.time.getTime() - y.time.getTime())
}

/** A subordinate current's reference station, predicted on its own constituents. */
function referenceOf(station: BundledStation, reduction: CurrentReduction): BundledStation {
  return {
    ...station,
    id: reduction.referenceId,
    constituents: reduction.referenceConstituents,
    offset: reduction.referenceOffset,
    predictionOptions: reduction.referencePredictionOptions,
    reduction: undefined,
  }
}

export interface Lull {
  kind: 'minFlood' | 'minEbb'
  time: Date
  /** Signed knots: positive while still flooding, negative while still ebbing. */
  level: number
}

/**
 * Where the current weakens and builds again without reversing.
 *
 * These are the extremes on the wrong side of zero, which `findEvents` drops.
 * A low at exactly zero counts as a flood lull, as `@slackwater/engine`
 * counts it. A subordinate station moves and scales them with its flood or ebb offset and ratio, as the
 * engine does, and its curve must pass through them: see `predictSeries`.
 */
export function findLulls(station: BundledStation, start: Date, hours: number): Lull[] {
  const end = new Date(start.getTime() + hours * 3600_000)
  if (station.reduction) {
    const reduction = station.reduction
    const pad = Math.max(Math.abs(reduction.floodTimeOffset), Math.abs(reduction.ebbTimeOffset)) + 3600
    const from = new Date(start.getTime() - pad * 1000)
    return findLulls(referenceOf(station, reduction), from, hours + 2 * pad / 3600)
      .map((lull) => {
        const flood = lull.kind === 'minFlood'
        const offset = flood ? reduction.floodTimeOffset : reduction.ebbTimeOffset
        return {
          ...lull,
          time: new Date(lull.time.getTime() + offset * 1000),
          level: lull.level * (flood ? reduction.floodSpeedRatio : reduction.ebbSpeedRatio),
        }
      })
      .filter((lull) => lull.time >= start && lull.time <= end)
      .sort((x, y) => x.time.getTime() - y.time.getTime())
  }
  return predictorFor(station)
    .getExtremesPrediction({ start, end })
    .filter((e: { high: boolean; level: number }) => (e.high ? e.level < 0 : e.level >= 0))
    .map((e: { high: boolean; level: number; time: number | Date }) => ({
      kind: e.high ? ('minEbb' as const) : ('minFlood' as const),
      time: new Date(e.time),
      level: e.level,
    }))
}

export interface SlackWindow {
  start: Date
  end: Date
}

/**
 * The speed below which the water counts as slack, in knots.
 *
 * The app makes this a per-boat setting (`slackThresholdKn`, range 0.1…10);
 * the web has no settings, so it ships one value for everyone. The length of
 * the inked run derives from it: this is the number that says what the chart
 * considers workable water.
 *
 * NOTE: the app's own default is still `defaultSlackThresholdKn = 0.5`
 * (slackwater-ios, SlackWindow.swift). Until that moves, a reader comparing
 * the two sees different windows for the same station.
 */
export const SLACK_KNOTS = 1.5

/**
 * The runs of time the water is transitable, as opposed to the instant it
 * reverses.
 *
 * Endpoints are the interpolated `±threshold` crossings, not the nearest
 * sample: at a fast gate a 10-minute sample lands a long way from the edge.
 *
 * A run only counts if the velocity changes sign inside it. A lull that dips
 * under the threshold and then builds back the way it came is weak water, not
 * slack, and drawing it green would promise a transit that never opens. This
 * is what keeps two windows separated by a sub-threshold blip as one run.
 *
 * Takes the timeline rather than a station: this is pure over a curve, and
 * only ever took a station in order to re-derive one.
 */
export function slackWindows(timeline: Sample[], threshold = SLACK_KNOTS): SlackWindow[] {
  // Signed distance out of the band — negative inside, zero at the edge. The
  // crossing is interpolated on it the same way findEvents interpolates slack.
  const out = (s: Sample) => Math.abs(s.level) - threshold
  const cross = (a: Sample, b: Sample) =>
    new Date(a.time.getTime() + (out(a) / (out(a) - out(b))) * (b.time.getTime() - a.time.getTime()))

  const windows: SlackWindow[] = []
  let from: Date | undefined = out(timeline[0]) <= 0 ? timeline[0].time : undefined
  let turned = false
  for (let i = 1; i < timeline.length; i++) {
    const a = timeline[i - 1]
    const b = timeline[i]
    const inA = out(a) <= 0
    const inB = out(b) <= 0
    if (!inA && inB) {
      from = cross(a, b)
      turned = false
    }
    // Checked on the entry and exit steps too, not just the ones wholly inside:
    // at a violent gate the reversal and the band edge land in one sample.
    if ((inA || inB) && a.level > 0 !== b.level > 0) turned = true
    if (inA && !inB) {
      if (from && turned) windows.push({ start: from, end: cross(a, b) })
      from = undefined
      turned = false
    }
  }
  // A window open at the frame edge is real water; it just has no visible end.
  if (from && turned) windows.push({ start: from, end: timeline[timeline.length - 1].time })
  return windows
}

export interface TideExtreme {
  time: Date
  /** Feet above the station's chart datum — the predictor's `offset` already carries `datumShift`. */
  level: number
  high: boolean
}

/**
 * The day's highs and lows, in time order.
 *
 * Deliberately NOT `findEvents`: that one filters `high ? level > 0 : level < 0`,
 * which is correct for a signed velocity and wrong for a height. A tide station
 * whose curve never crosses datum would lose every low, and one below datum
 * would lose every high — so the two cannot share an implementation.
 */
export function tideExtremes(station: BundledStation, start: Date, hours: number): TideExtreme[] {
  const end = new Date(start.getTime() + hours * 3600_000)
  if (station.tideReduction) {
    // A subordinate is its reference's highs and lows, each moved by its own
    // time offset and corrected in height. Mirrors the app's
    // `SubordinateTideStation`, so both print the same numbers. Sorted, because
    // unequal high and low offsets can reorder neighbours.
    const r = station.tideReduction
    const pad = Math.max(Math.abs(r.highTimeOffset), Math.abs(r.lowTimeOffset)) + 3600
    const reference = {
      ...station,
      id: r.referenceId,
      constituents: r.referenceConstituents,
      offset: r.referenceOffset,
      predictionOptions: r.referencePredictionOptions,
      tideReduction: undefined,
    }
    return tideExtremes(reference, new Date(start.getTime() - pad * 1000), hours + 2 * pad / 3600)
      .map((e) => ({
        high: e.high,
        time: new Date(e.time.getTime() + (e.high ? r.highTimeOffset : r.lowTimeOffset) * 1000),
        level: r.height.type === 'ratio'
          ? e.level * (e.high ? r.height.high : r.height.low)
          : e.level + (e.high ? r.height.high : r.height.low),
      }))
      .filter((e) => e.time >= start && e.time <= end)
      .sort((a, b) => a.time.getTime() - b.time.getTime())
  }
  return predictorFor(station)
    .getExtremesPrediction({ start, end })
    .map((e: { high: boolean; level: number; time: number | Date }) => ({
      time: new Date(e.time),
      level: e.level,
      high: e.high,
    }))
    .sort((a: TideExtreme, b: TideExtreme) => a.time.getTime() - b.time.getTime())
}
