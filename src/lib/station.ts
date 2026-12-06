import type { TidePredictionOptions } from '@slackwater/engine'

export type PredictionOptions = Readonly<Pick<TidePredictionOptions, 'nodeCorrections' | 'latitude' | 'definitions'>>

/** One station's identity, and — for a bundled station — everything needed to predict it. */
export type Kind = 'tide' | 'current'

export interface Constituent {
  name: string
  amplitude: number
  phase: number
}

/** NOAA's published reduction from one harmonic current station. Offsets are seconds. */
export interface CurrentReduction {
  referenceId: string
  referenceConstituents: Constituent[]
  referenceOffset: number
  referencePredictionOptions?: PredictionOptions
  slackBeforeFloodOffset: number
  slackBeforeEbbOffset: number
  floodTimeOffset: number
  ebbTimeOffset: number
  floodSpeedRatio: number
  ebbSpeedRatio: number
}

/**
 * NOAA's published correction from one harmonic tide station's highs and lows.
 * Offsets are seconds; `fixed` heights are feet added, `ratio` heights multiply
 * the reference height above chart datum. `referenceOffset` is the reference's
 * own datum shift, so its extremes come out on chart datum before correction.
 */
export interface TideReduction {
  referenceId: string
  referenceConstituents: Constituent[]
  referenceOffset: number
  referencePredictionOptions?: PredictionOptions
  highTimeOffset: number
  lowTimeOffset: number
  height: { type: 'fixed' | 'ratio'; high: number; low: number }
}

interface StationIdentity {
  id: string
  legacyId?: string
  kind: Kind
  slug: string
  /**
   * The station's URL, as the tide database publishes it for the route:
   * `/tides/us/pa/bridesburg/`, or `/tides/jp/kushiro/` where the database
   * vouches for no subdivision. Every link to a station is this string; the
   * site never builds one.
   */
  path: string
  name: string
  latitude: number
  longitude: number
  timezone: string
  /** The water this station sits in — "Hudson River", "Boundary Pass". */
  region?: string
  /**
   * The jurisdiction it sits in, spelled out: "Hokkaido", "British Columbia",
   * "ME". Read only to head a group on a browse page whose own title does not
   * already name it; `region` is what a station page says.
   */
  area?: string
  /** The country the station sits in, as its provider names it. */
  country?: string
  /**
   * The continent that country sits on, as the tide database names it, such
   * as "North America" or "Oceania". Carried only to group the country list on the
   * browse index; nothing about a station reads it.
   */
  continent?: string
  /**
   * The first-level subdivision code as `@slackwater/database` publishes it —
   * `WA`, `BC`. Only set where the provider publishes a code a reader can
   * place: Canadian rows carry GeoNames numerics ("02") and get none.
   * `region` stays the curated water-body context, which is a different thing.
   */
  state?: string
}

interface ChsMetadata {
  chsCode?: string
  chsLive?: { available: boolean; checked_at: string }
}

/** Constituents ship with the page; the curve is synthesised at build time. */
export interface BundledStation extends StationIdentity {
  source: 'bundled'
  constituents: Constituent[]
  predictionOptions?: PredictionOptions
  /** Datum or mean-flow offset applied to every prediction. */
  offset?: number
  /**
   * Tides only: the datum those heights are quoted against — "MLLW", "LAT",
   * "LLWLT" and five others across the corpus. Carried so the page can name it:
   * a height with no datum on it is a number, not a depth.
   */
  chartDatum?: string
  /**
   * Tides only: who published the constants, and the notice their licence asks
   * a page to show, both verbatim from the database. CC BY sources such as
   * TICON-4 and Kartverket are owed the notice on every page that uses them.
   */
  publisher?: string
  attribution?: string
  /** Currents only: the axis the signed velocity is measured along. */
  floodDirection?: number
  ebbDirection?: number
  /** Currents only: absent for stations with their own harmonic constituents. */
  reduction?: CurrentReduction
  /**
   * Tides only: the gauge in Stillwell whose live readings the page asks for,
   * such as `coops/9447130`, from the record's `stillwell_gauge`. Present only
   * where the page can draw it on this station's own chart datum (`gaugeFor` in
   * `catalogue.ts`).
   */
  gauge?: string
  /** Tides only: present for a NOAA subordinate, whose `constituents` are then empty. */
  tideReduction?: TideReduction
  /** Database-labelled tides: seasonal peak / (M2+S2+K1+O1), or Infinity for a zero principal tide. */
  seasonal?: number
  /**
   * The curated CHS record this station's route also carries, where the
   * database merged one with this provider row.
   *
   * The page ships the computed curve, and the reader's browser then asks DFO
   * for CHS's own published day and draws it on top as the refined data — see
   * `refine.ts`. The browser resolves the IWLS station from its public code.
   */
  chs?: ChsMetadata & { id: string }
}

/**
 * Identity only. CHS publishes no constituents we may re-serve, so this
 * station has no curve until a visitor asks DFO for one themselves.
 */
export interface ChsStation extends StationIdentity, ChsMetadata {
  source: 'chs'
  /**
   * True where the station has no provider station of its own and its water is
   * derived from a reference port plus a fixed lag. There is nothing to fetch
   * for one of these, so its page offers no curve — see `ChsGate`.
   */
  derived?: true
}

/**
 * A union rather than a type with optional constituents, deliberately.
 * `predictorFor` reads `station.constituents` unguarded, so an optional field
 * would type-check and then throw during prerender across every CHS page.
 * Prediction narrows to `BundledStation`; a stub cannot be passed to it.
 */
export type Station = BundledStation | ChsStation

/**
 * Whether Slackwater can predict the station: a bundled station carries its constants in the
 * Slackwater database, which this site predicts from and the Open Waters tides API serves. A CHS
 * station, derived gates included, is identity only.
 */
export const hasPredictions = (station: Station): station is BundledStation => station.source === 'bundled'
