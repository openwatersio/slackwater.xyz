import { dayLabel, hhmm } from './format'
import type { BundledStation, Station } from './station'

// shortcut: Arran coverage is Beta-only; check App Store availability before removing this gate.
export const requiresBeta = (stationId: string) => stationId === 'chs-arran-rapids'

// shortcut: The JMA renames need an App Store build with November 3 data.
// Maizuru's Coast Guard gauge stays on the web while the app retires it.
export const WEB_ONLY_TIDE_SLUGS = ['miyakejima-tsubota', 'maizuru-kyoto', 'maizuru']

/**
 * Where this station's numbers come from, as a clause with no full stop.
 *
 * Reached only from a drawn curve — the two curve components' spoken
 * descriptions, and `pageDescription` on the bundled branch. That is what
 * makes the CHS clause sayable at all, and it is why this now takes a
 * `Station`: it was typed `BundledStation` while a CHS page had no curve to
 * describe.
 *
 * "Published by", not "based on". Everywhere else on a CHS page the site says
 * "based on Canadian Hydrographic Service data", because the identity panel
 * cannot name a mechanism (#44) and the app fits some gates itself and fetches official predictions for others.
 * Here the reader's browser has just fetched DFO's own published prediction
 * and it is on the screen, so the stronger, more specific claim is the true
 * one. Do NOT let this wording drift back into the panel, which describes
 * something else.
 */
export function provenance(station: Station): string {
  return station.source === 'chs'
    ? CHS_PROVENANCE
    : station.reduction
      ? "reduced from NOAA's current table"
    : station.tideReduction
      ? 'NOAA reference highs and lows, adjusted by published offsets'
    : 'computed from harmonic constituents'
}

/**
 * The provenance of a curve the reader's browser fetched from DFO — on a CHS
 * page, and on a computed page once CHS's day has arrived on top of it.
 */
export const CHS_PROVENANCE = 'published by the Canadian Hydrographic Service'

/** What the strip shows of CHS's joined day: `JoinInView` (`readings.ts`), plus what the page knows. */
export interface JoinedInView {
  /** DFO's first and last points on the strip, and whether they are its whole day; undefined when none is in view. */
  dfo?: { from: Date; to: Date; whole: boolean }
  /** The day DFO covered. */
  day: Date
  /** Whether DFO's points in view fall on the reader's own station-local day. */
  today: boolean
  /** Whether the 7-day table on screen shows rows marked CHS. */
  rows: boolean
  /** Computed turns kept inside DFO's hours that are in view, named as the table names them, in lower case. */
  kept: { time: Date; what: string }[]
  /** Which eased stretches beside DFO's day are in view. */
  eased: { before: boolean; after: boolean }
}

/**
 * The line under a computed page's strip once CHS's day is joined to it,
 * worded only from what the strip's window shows (`joinInView`): whose
 * numbers the DFO points in view are, for their date and hours, and whose
 * everything else still is.
 *
 * Both halves name a source and neither names how the app answers here (#44).
 * The second half is the same provenance the computed curve carried before
 * the layer arrived, so the page never credits CHS for a number it computed.
 * With no DFO point in view there is no CHS credit at all; an eased stretch
 * in view gets a line of its own saying so. Undefined when there is nothing
 * to say.
 */
export function refinedCredit(station: BundledStation, view: JoinedInView): string | undefined {
  const tz = station.timezone
  const date = (d: Date) => dayLabel(d, tz)
  const { before, after } = view.eased
  if (!view.dfo) {
    return before || after
      ? `Beside ${date(view.day)}, the computed curve is eased onto the Canadian Hydrographic Service's predictions for that day.`
      : undefined
  }
  const { dfo } = view
  const datum = station.kind === 'tide' ? ', on chart datum' : ''
  const hours = `from ${hhmm(dfo.from, tz)} to ${hhmm(dfo.to, tz)}`
  const curve = dfo.whole
    ? view.today ? "Today's curve" : `The curve for ${date(dfo.from)}`
    : view.today ? `Today's curve ${hours}` : `The curve ${hours} on ${date(dfo.from)}`
  const what = view.rows ? `${curve} and the rows marked CHS in the 7-day table` : curve
  const kept = view.kept.map((t) => `${t.what} at ${hhmm(t.time, tz)}`)
  const keptLine = kept.length
    ? ` The ${kept.length > 1 ? `${kept.slice(0, -1).join(', ')} and ${kept.at(-1)} are` : `${kept[0]} is`} computed.`
    : ''
  const side = before && after ? 'either side of' : before ? 'before' : after ? 'after' : undefined
  const ease = side ? ` The computed curve is eased onto CHS's for twelve hours ${side} its day.` : ''
  return (
    `${what}: predictions ${CHS_PROVENANCE}${datum}, fetched from DFO by your browser.` +
    `${keptLine}${ease} Everything else is ${provenance(station)}.`
  )
}

/**
 * The caption sentence naming the table rows that are CHS's. Rendered only
 * once those rows exist, which is only ever in the reader's browser.
 */
export function refinedRowsNote(station: BundledStation): string {
  const datum = station.kind === 'tide' ? ', with heights above chart datum' : ''
  return `Rows marked CHS are predictions ${CHS_PROVENANCE}${datum}, fetched from DFO by your browser.`
}

/** Whose live readings the strip is drawing, and for Stillwell's, the credit lines it asks to be shown with them. */
export type LiveBy =
  | { by: 'dfo' }
  | { by: 'stillwell'; attribution: string[]; /** A notice the page already prints, not to be printed twice. */ shown?: string }

/**
 * The credit for the gauge's live readings, shown only while the strip draws
 * them. The line is the strip's smoothing of unreviewed measurements, so the
 * credit says that they are smoothed, how they got here, that they may yet be
 * corrected, and whose they are. DFO's come straight from DFO to the reader's
 * browser; Stillwell's come from Open Waters' own service, which asks that
 * every line of its attribution be shown with them.
 */
export function liveCredit(live: LiveBy = { by: 'dfo' }): string {
  if (live.by === 'dfo') {
    return "Live readings are smoothed from the Canadian Hydrographic Service's gauge measurements, fetched from DFO by your browser; they are preliminary."
  }
  // Left out only where the page's own notice is that line or opens with it: a name that merely appears in the notice is still owed its credit.
  const lines = live.attribution.filter((line) => line && live.shown !== line && !live.shown?.startsWith(`${line}.`))
  const service = "Live readings are smoothed from gauge measurements served by Open Waters' water levels service; they are preliminary."
  return lines.length ? `${service} Gauge data: ${lines.join(' · ')}` : service
}

/**
 * The line under the chart: which datum these heights are quoted against, and
 * where they came from. Mirrors the app's own footer ("MLLW datum · …").
 *
 * Returns undefined when the station carries no datum, so the page goes quiet
 * rather than announcing an "undefined datum". `catalogue.test.ts` asserts no
 * tide station is in that state; this is what happens if that ever stops
 * being true.
 *
 * A CHS port names no code, and that is not vagueness. DFO publishes its tide
 * predictions on chart datum and states no code for it — Victoria's own
 * metadata puts LLWLT at -0.09 m, nine centimetres BELOW the zero those
 * heights are quoted from, so borrowing the corpus's vocabulary and printing
 * "LLWLT datum" would be a precise claim and a wrong one. "Chart datum" is
 * what DFO itself prints above the same numbers.
 */
export function datumLine(station: Station): string | undefined {
  if (station.source === 'chs') return `Chart datum · ${provenance(station)}`
  return station.chartDatum ? `${station.chartDatum} datum · ${provenance(station)}` : undefined
}

/**
 * What a datum means for someone who came here from a shared link rather than
 * from a chart table. The app keeps this behind a "Station details" disclosure;
 * this page has one reader arriving cold and nowhere to hide it.
 */
export const DATUM_NOTE =
  'Heights are measured above chart datum. A negative height means there is that much less water than the charted depth shows.'

// Match iOS: lead with seasonal water at 3×; keep comparable yearly changes beside the station facts.
const SEASONAL_LEAD_RATIO = 3

// Round away precision the harmonic fit cannot support.
function aboutTimes(ratio: number): string {
  // Round to a ten once there is a ten to round to, so the number reads as the
  // estimate "about" promises: 43.3 is "about 40 times", not "about 43 times",
  // which invites a reader to trust a figure that came out of a constituent fit.
  const rounded = ratio >= 10 ? Math.round(ratio / 10) * 10 : Math.round(ratio * 10) / 10
  return rounded.toLocaleString('en-US')
}

/** Where a seasonal note belongs on the page, and what it says. */
export interface SeasonalNote {
  /** `lead` goes under the heading, `aside` beside the datum note. */
  place: 'lead' | 'aside'
  text: string
}

export function seasonalNote(station: Station): SeasonalNote | undefined {
  if (station.source !== 'bundled' || station.seasonal === undefined) return undefined
  return station.seasonal >= SEASONAL_LEAD_RATIO
    ? {
        place: 'lead',
        text: Number.isFinite(station.seasonal)
          ? `Mostly seasonal — the yearly change in water level here is about ` +
            `${aboutTimes(station.seasonal)} times the daily tide.`
          : 'Mostly seasonal — the water level here changes through the year, and the daily tide is too small to measure.',
      }
    : {
        place: 'aside',
        text:
          'Seasonal level change here is comparable to the daily tide, so heights drift through the year.',
      }
}

/**
 * Where the station is, as the query would say it: `BC, Canada`, `United
 * States`. Abbreviated subdivision because that is what a searcher types and
 * what fits a title; the country in full because the codes are not
 * self-explaining outside their own country. Falls back to the curated water
 * context so a station with no country still has a place.
 */
function place(station: Station): string | undefined {
  const parts = [station.state, station.country].filter(Boolean)
  return parts.length ? parts.join(', ') : station.region
}

/**
 * The place as a search snippet spends it: the subdivision alone when there is
 * one, because "WA" already says United States and the 15 characters are worth
 * more to the station name. The visible heading keeps the country.
 */
function searchPlace(station: Station): string | undefined {
  return station.state ?? place(station)
}

/** The concise visible heading; search phrasing stays in `pageTitle`. */
export function stationHeading(station: Station): string {
  const where = place(station)
  return where ? `${station.name} — ${where}` : station.name
}

/** About what Google shows of a title before cutting it. */
export const TITLE_LIMIT = 60

/** About what Google shows of a description before cutting it. */
export const DESCRIPTION_LIMIT = 155

/** The first candidate that fits, or the last, which is the shortest. */
function firstFitting(limit: number, candidates: string[]): string {
  return candidates.find((c) => c.length <= limit) ?? candidates[candidates.length - 1]
}

/**
 * The search `<title>`: station, then the words the query carries, then the
 * place. "Deception Pass (Narrows) slack water & currents — WA" is what a
 * reader searching "deception pass slack water" is looking for, in the order
 * they look.
 *
 * Within 60 characters, because past that Google cuts the end and the end was
 * the keyword. A long name gives up the place first, then the second keyword,
 * then all but one word of it: names run to 54 characters ("Saint Marks River
 * at San Marcosde Apalachee State Park"), so the ladder needs every rung.
 */
export function pageTitle(station: Station): string {
  const name = station.name
  const where = searchPlace(station)
  const [full, short, word] = station.kind === 'tide'
    ? ['tide times & tide chart', 'tide times', 'tides']
    : ['slack water & currents', 'slack water', 'currents']
  return firstFitting(TITLE_LIMIT, [
    ...(where ? [`${name} ${full} — ${where}`] : []),
    `${name} ${full}`,
    `${name} ${short}`,
    `${name} ${word}`,
    name,
  ])
}

/**
 * The line under the heading: the water, then the jurisdiction. The context
 * says which water; the subdivision and country say where in the world.
 */
export function placeLine(station: Station): string | undefined {
  const parts = [station.region, [station.state, station.country].filter(Boolean).join(', ')].filter(Boolean)
  return parts.length ? parts.join(' · ') : undefined
}

/**
 * The page's meta description — a whole sentence, because the subject changes
 * and not just the trailing clause.
 *
 * A bundled page carries two days and a week of table, so it may promise
 * them. A CHS page carries identity and nothing else, so it must promise
 * identity and nothing else: substituting only the provenance clause would
 * leave it advertising results the page does not contain, in the text a
 * shared unfurl shows.
 *
 * Within 155 characters, leading with what is on the page today. It carries no
 * date, so the snippet stays true whenever it is crawled. A long name drops
 * the place, as the title does.
 */
export function pageDescription(station: Station): string {
  if (station.source === 'chs') {
    const app = requiresBeta(station.legacyId ?? station.id) ? 'Slackwater beta on TestFlight' : 'Slackwater app'
    const say = (name: string) =>
      `Station information for ${name}. Predictions based on Canadian Hydrographic Service data are in the ${app}.`
    return firstFitting(DESCRIPTION_LIMIT, [
      ...(station.region ? [say(`${station.name}, ${station.region}`)] : []),
      say(station.name),
    ])
  }
  const where = searchPlace(station)
  const say = (name: string) => station.kind === 'tide'
    ? `High and low tide times for ${name}, with a 7-day tide table and chart.`
    : `Slack water and maximum flood and ebb times for ${name}, with a 7-day current table and chart.`
  return firstFitting(DESCRIPTION_LIMIT, [
    ...(where ? [say(`${station.name}, ${where}`)] : []),
    say(station.name),
  ])
}

/**
 * `og:image:alt` for one station's card. The site default in `__root.tsx`
 * describes the app screenshot in `og.png`, which no station card shows.
 *
 * A bundled card draws the station's own 24-hour curve (`curveCard` in
 * `og-image.ts`). A CHS card has no curve at all (`identityCard`), so its
 * alt names only what the card shows: the station, not a chart.
 */
export function ogImageAlt(station: Station): string {
  if (station.source === 'chs') return `${station.name}: a Slackwater station card naming the water, with no chart.`
  return station.kind === 'tide'
    ? `A 24-hour tide chart for ${station.name}, with each high and low marked by time and height.`
    : `A 24-hour current chart for ${station.name}, with each slack marked and the peak flood and ebb speeds.`
}
