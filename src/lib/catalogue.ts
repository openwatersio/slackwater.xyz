//
// BUILD-TIME ONLY. Never import this from a route module: it pulls the whole
// station database, and TanStack loaders are isomorphic, so one careless import
// ships megabytes to every visitor. Task 4 asserts that.
import { loadStations, type Station as DatabaseStation } from '@slackwater/database'
import { FEET_PER_METRE } from './format'
import { kindRoot } from './places'
import { chsStations, chsTwins, curatedBySlug } from './registry'
import type { BundledStation, Constituent, CurrentReduction, Kind, PredictionOptions, Station, TideReduction } from './station'
import gaugeList from '#/data/stillwell-gauges.json' with { type: 'json' }

const db = await loadStations()

/**
 * A station is buildable when a provider row ships its constituents, which the
 * id shape tells us: `noaa/…` and `ticon/…` are provider rows, while a bare
 * key (`chs-victoria`, `noaa-boundary-pass`) is identity the database curates
 * and carries no constituents for.
 *
 * Filtering on the id shape rather than a `chs-` prefix is what makes this one
 * rule instead of a rule plus an exception: `noaa-boundary-pass` is curated
 * despite its name, and a prefix test silently lets it through to a throw.
 * Curated Canadian stations reach the corpus through `chsStations` instead.
 */
export function isBuildable(id: string): boolean {
  return id.includes('/')
}

/**
 * Every station id the database's quality pass accepts.
 *
 * `db.accepted` is the database's own accepted list — `db.all.filter(qualityFilter)` —
 * so the rule this site publishes by is the database's rule rather than a copy
 * of it that drifts. A station carrying no verdict counts as accepted, which is
 * what the database itself does.
 *
 * The rule excludes weaker provider records for gauges the site already
 * publishes, so adopting the corpus does not double its station pages.
 */
const ACCEPTED = new Set(db.accepted.map((s) => s.id))

// A release that shipped no verdicts at all would withhold every station and
// build a site of place pages with nothing on them — a corpus-wide failure that
// renders and deploys. Fail the build instead.
if (!ACCEPTED.size) throw new Error('catalogue: the station database ships no quality verdicts')

/**
 * A provider row this site can publish.
 *
 * Commercially licensed, because Slackwater has a paid tier and the site
 * promotes the app: TICON-4 rows whose GESLA provider forbids
 * commercial use would be a licence breach on a page, not a rendering bug.
 * Read as truthiness rather than `!== false`, so a release that drops the field
 * withholds the corpus instead of quietly publishing them.
 *
 * Harmonic constituents or, for a NOAA current, a published reduction against
 * an exact reference row. A NOAA tide subordinate passes on constituents
 * because the database lends it its reference's; `tideReduction` is what keeps
 * it from being predicted as the reference. Four NOAA tide reference rows ship
 * no constituents and no reduction, so they have nothing to predict from.
 */
function publishable(r: Record<string, unknown>): boolean {
  const license = r.license as { commercial_use?: boolean } | undefined
  if (!license) throw new Error(`catalogue: no licence on ${String(r.id)}`)
  const harmonic = ((r.harmonic_constituents ?? []) as unknown[]).length > 0
  const subordinate = r.kind === 'current' && Boolean((r.current as { offsets?: unknown } | undefined)?.offsets)
  return Boolean(license.commercial_use) && (harmonic || subordinate)
}

/** A subdivision code the provider published rather than the gazetteer. */
const USPS = /^[A-Z]{2}$/

// Match the database's seasonal label: https://github.com/openwatersio/slackwater-database/blob/main/packages/stations/filtering.ts
const PRINCIPAL = ['M2', 'S2', 'K1', 'O1']

// Kartverket's SA_KV uses h − p′, so shift its phase onto SA's clock.
const PERIHELION_LONGITUDE = 283.4

// Sample the annual + semiannual curve every half degree, including both crests and troughs.
function seasonalPeak(constituents: Constituent[]): number {
  const find = (...names: string[]) => constituents.find((c) => names.includes(c.name))
  const kv = find('SA_KV')
  const annual = find('SA', 'Sa') ?? (kv && { ...kv, phase: (kv.phase + PERIHELION_LONGITUDE) % 360 })
  const semiannual = find('SSA', 'Ssa')
  const rad = Math.PI / 180
  let peak = 0
  for (let step = 0; step < 720; step++) {
    const theta = step / 2
    const level =
      (annual ? annual.amplitude * Math.cos((theta - annual.phase) * rad) : 0) +
      (semiannual ? semiannual.amplitude * Math.cos((2 * theta - semiannual.phase) * rad) : 0)
    peak = Math.max(peak, Math.abs(level))
  }
  return peak
}

// Measure before converting tide amplitudes to feet; only the database decides which stations are seasonal.
export function seasonalRatio(r: Record<string, unknown>): number | undefined {
  if (!(r.quality as { seasonal_dominant?: boolean } | undefined)?.seasonal_dominant) return undefined
  const constituents = (r.harmonic_constituents ?? []) as Constituent[]
  const principal = PRINCIPAL.reduce(
    (sum, name) => sum + Math.abs(constituents.find((c) => c.name === name)?.amplitude ?? 0),
    0,
  )
  const peak = seasonalPeak(constituents)
  // A labelled station without a seasonal curve is a broken database release.
  if (!peak) throw new Error(`catalogue: ${String(r.id)} is labelled seasonal with no seasonal term`)
  return peak / principal
}

/**
 * The water a station sits in, for the heading above it and the line under its
 * name.
 *
 * `context` is the half the database separates out of a provider's
 * comma-joined name — "Turkey Point, Hudson River" becomes the point and the
 * river — and that half is exactly what this wants. But the same field is also
 * filled from a gazetteer when the provider published no qualifier, and a
 * derived one names the nearest settlement: 2,736 of them read "Downtown, HI"
 * or "Waialua, HI". A neighbourhood is not the water, and as a heading it
 * groups stations by nothing. `context_derived` is the database's own flag for
 * which is which, so only the provider's own half is taken.
 */
function waterContext(r: Record<string, unknown>): string | undefined {
  const own = r.context_derived ? undefined : r.context
  return own ? String(own) : undefined
}

/**
 * The jurisdiction a station sits in, spelled out — "Hokkaido", "British
 * Columbia", "ME".
 *
 * Kept apart from the water because the two make good headings on different
 * pages. Grouping Japan's stations by prefecture is the only structure
 * that page has; grouping British Columbia's by "British Columbia" says
 * nothing, and the provider rows near the border say "Alaska" on stations the
 * gazetteer places in BC — a heading that reads as a contradiction on a page
 * titled for the province. `placeIndex` picks which one a page uses.
 */
function adminArea(r: Record<string, unknown>): string | undefined {
  return r.region ? String(r.region) : undefined
}

/**
 * The subdivision a station sits in, where the database vouches for one.
 *
 * `region_code` is ISO 3166-2 — `US-WA`, `CA-BC` — and the database emits it
 * only where a gazetteer confirmed it, which is the United States and Canada
 * and nowhere else. `region` beside it is a display name and is not safe to
 * route on: US rows carry whatever NOAA published, so the same state appears
 * as both "WA" and "Washington". The code is the identity; the name is not.
 *
 * The country prefix is checked rather than assumed, because a code that does
 * not agree with its own country would put a station under another country's
 * subdivision.
 *
 * Where the gazetteer could not confirm a code, a US row falls back to the
 * USPS code NOAA itself published — 159 stations, most of them Alaskan, that
 * would otherwise sit on the country page rather than in the state they are
 * plainly in. The fallback stays US-only: a Canadian row carrying a stray US
 * code (Amherstburg, Ontario is "MI") is the reason it was never wider.
 */
function subdivision(r: Record<string, unknown>): string | undefined {
  const code = String(r.region_code ?? '')
  const country = String(r.country_code ?? '')
  if (country && code.startsWith(`${country}-`)) return code.slice(country.length + 1)
  const region = String(r.region ?? '')
  return country === 'US' && USPS.test(region) ? region : undefined
}

/**
 * `@slackwater/database` ships tide amplitudes in METRES (Boston M2 = 1.371,
 * a 9.5 ft range once summed) and current amplitudes in knots. The
 * site speaks feet, so the conversion happens once, here, at the boundary
 * where provider data enters: from this point on a tide `Station` is in feet
 * and no renderer has to know what a provider chose. Labelling a metre "ft"
 * at the far end is wrong by 3.28x and looks entirely plausible.
 *
 * A constituent sum has no datum in it: it comes out relative to MSL, which is
 * why every low used to read negative. `datumShift` below moves each station
 * onto the datum its own charts are drawn to, at this same boundary and in the
 * same unit, so no renderer has to know either.
 */
// The constant itself lives in `format.ts`: `iwls.ts` needs it too and may
// not import this module.

/**
 * Metres from MSL down to this station's chart datum, in feet.
 *
 * Mirrors the app exactly (`tools/gen-tides.mjs`: `datums.MSL - datums[chart_datum]`),
 * because the site and the app have to say the same number about the same water.
 * `chart_datum` is per station and is not always MLLW — the corpus spans eight
 * datums, and MLLW covers barely half of it.
 *
 * No datums shipped means no shift. Two stations are in that state and the app
 * labels both STND: an invented offset would render to one decimal place and be
 * indistinguishable on the page from a measured one.
 */
function datumShift(r: Record<string, unknown>): number {
  const datums = r.datums as Record<string, number> | undefined
  const chartDatum = String(r.chart_datum ?? '')
  if (datums?.MSL == null || datums[chartDatum] == null) return 0
  return (datums.MSL - datums[chartDatum]) * FEET_PER_METRE
}

function record(id: string): Record<string, unknown> | undefined {
  return db.byId(id) as Record<string, unknown> | undefined
}

export function predictionOptions(r: DatabaseStation | Record<string, unknown>): PredictionOptions {
  const nodeCorrections = r.node_corrections as PredictionOptions['nodeCorrections']
  const latitude = 'node_corrections_latitude' in r ? r.node_corrections_latitude as PredictionOptions['latitude'] : undefined
  return {
    ...(nodeCorrections !== undefined ? { nodeCorrections } : {}),
    ...(latitude !== undefined ? { latitude } : {}),
    // Decoding every station's definitions would retain them for the whole catalogue.
    get definitions() {
      const definitions = r.constituent_definitions as PredictionOptions['definitions']
      return definitions?.length ? definitions : undefined
    },
  }
}

/**
 * The notice a station's licence asks anyone redistributing it to display,
 * verbatim from the database, for any station kind. `Station.attribution`
 * carries it for tides only, because only a tide page prints it.
 */
export function stationAttribution(id: string): string {
  return String(record(id)?.attribution ?? '')
}

type ReferencePrediction = Pick<
  CurrentReduction, 'referenceId' | 'referenceConstituents' | 'referenceOffset' | 'referencePredictionOptions'
>

function referencePrediction(
  references: Map<string, ReferencePrediction>,
  kind: Kind,
  referenceId: string,
  stationId: unknown,
): ReferencePrediction {
  const cached = references.get(referenceId)
  if (cached) return cached
  const reference = record(referenceId)
  const constituents = (reference?.harmonic_constituents ?? []) as Constituent[]
  if (!reference || !constituents.length)
    throw new Error(`catalogue: invalid ${kind} reference ${referenceId} on ${String(stationId)}`)
  const current = reference.current as { mean_flow?: number } | undefined
  const prediction = {
    referenceId,
    referenceConstituents: kind === 'tide'
      ? constituents.map((c) => ({ ...c, amplitude: c.amplitude * FEET_PER_METRE }))
      : constituents,
    referenceOffset: kind === 'tide' ? datumShift(reference) : current?.mean_flow ?? 0,
    referencePredictionOptions: predictionOptions(reference),
  }
  references.set(referenceId, prediction)
  return prediction
}

function currentReduction(
  r: Record<string, unknown>, references: Map<string, ReferencePrediction>,
): CurrentReduction | undefined {
  if (((r.harmonic_constituents ?? []) as unknown[]).length) return undefined
  const offsets = (r.current as { offsets?: Record<string, unknown> } | undefined)?.offsets
  if (!offsets) return undefined
  const referenceId = String(offsets.reference ?? '')
  const reduction = {
    ...referencePrediction(references, 'current', referenceId, r.id),
    slackBeforeFloodOffset: Number(offsets.slack_before_flood) * 60,
    slackBeforeEbbOffset: Number(offsets.slack_before_ebb) * 60,
    floodTimeOffset: Number(offsets.flood_time) * 60,
    ebbTimeOffset: Number(offsets.ebb_time) * 60,
    floodSpeedRatio: Number(offsets.flood_speed_ratio),
    ebbSpeedRatio: Number(offsets.ebb_speed_ratio),
  }
  if (Object.values(reduction).some((value) => typeof value === 'number' && !Number.isFinite(value)))
    throw new Error(`catalogue: invalid current offsets on ${String(r.id)}`)
  return reduction
}

const GAUGES: Record<string, { gauge: string; datum: string }> = gaugeList.gauges

/**
 * The gauge Stillwell has for a tide station, where the page can ask it.
 *
 * Only on the station's own chart datum, and only where the record gives the
 * offset that puts its heights on that datum: without it `datumShift` is 0 and
 * the page draws about mean sea level, so levels on chart datum beside it
 * would sit a constant distance off, as levels on another datum would. Not for
 * a subordinate station, whose heights are another station's with offsets,
 * nor for a merged Canadian port, which asks DFO.
 */
export function gaugeFor(id: string, r: Record<string, unknown>, elsewhere: boolean): { gauge?: string } {
  const listed = GAUGES[id]
  const chartDatum = String(r.chart_datum ?? '')
  const datums = r.datums as Record<string, number> | undefined
  const onDatum = Boolean(chartDatum) && datums?.MSL != null && datums[chartDatum] != null
  return !elsewhere && listed && onDatum && listed.datum === chartDatum ? { gauge: listed.gauge } : {}
}

/**
 * A NOAA tide subordinate's correction against its reference.
 *
 * The database answers a subordinate's `harmonic_constituents` and `datums`
 * with its reference's, byte for byte, and documents that the consumer applies
 * `offsets` on top. Summing those constituents alone prints the reference's
 * water under the subordinate's name, so the page carries none of its own and
 * predicts through this instead.
 *
 * Heights are rounded to the millimetre before converting, as the app's
 * `gen-tides.mjs` rounds them, so float32 noise in the database never reaches a
 * printed height and the two agree.
 */
function tideReduction(
  r: Record<string, unknown>, references: Map<string, ReferencePrediction>,
): TideReduction | undefined {
  if (r.type !== 'subordinate') return undefined
  const offsets = r.offsets as {
    reference?: string
    time?: { high?: number; low?: number }
    height?: { type?: string; high?: number; low?: number }
  } | undefined
  const referenceId = String(offsets?.reference ?? '')
  const prediction = referencePrediction(references, 'tide', referenceId, r.id)
  const type = offsets?.height?.type
  if (type !== 'fixed' && type !== 'ratio')
    throw new Error(`catalogue: unknown tide height offset ${String(type)} on ${String(r.id)}`)
  const millimetres = (value: unknown) => Math.round(Number(value) * 1000) / 1000
  const height: TideReduction['height'] = type === 'ratio'
    ? { type, high: millimetres(offsets?.height?.high), low: millimetres(offsets?.height?.low) }
    : {
        type,
        high: millimetres(offsets?.height?.high) * FEET_PER_METRE,
        low: millimetres(offsets?.height?.low) * FEET_PER_METRE,
      }
  const reduction = {
    ...prediction,
    highTimeOffset: Number(offsets?.time?.high) * 60,
    lowTimeOffset: Number(offsets?.time?.low) * 60,
    height,
  }
  if ([reduction.highTimeOffset, reduction.lowTimeOffset, height.high, height.low].some((v) => !Number.isFinite(v)))
    throw new Error(`catalogue: invalid tide offsets on ${String(r.id)}`)
  return reduction
}

export function loadCatalogue(): Station[] {
  const out: Station[] = []

  for (const kind of ['tide', 'current'] as Kind[]) {
    const curated = curatedBySlug(kind)
    const twins = chsTwins(kind)
    const references = new Map<string, ReferencePrediction>()
    // The database's route index IS the corpus: every station it gives an
    // address to, minus the ones this site may not or cannot publish. Reading
    // the addresses from the same place the pages link to them from is what
    // makes a published slug and a published page the same set by construction
    // rather than by agreement between two tables.
    for (const { slug, path, stationIds } of db.stationRoutes(kind)) {
      for (const id of stationIds) {
        if (!isBuildable(id)) continue
        const r = record(id)
        // A routed id with no record is a broken database, not a station to
        // skip: the route index and the records disagree about what exists.
        if (!r) throw new Error(`catalogue: no ${kind} data for ${id}`)
        if (!publishable(r) || !ACCEPTED.has(id)) continue
        const constituents = (r.harmonic_constituents ?? []) as BundledStation['constituents']
        const seasonal = kind === 'tide' ? seasonalRatio(r) : undefined
        const state = subdivision(r)
        const area = adminArea(r)
        const current = (r.current ?? {}) as Record<string, number | undefined>
        const reduction = kind === 'current' ? currentReduction(r, references) : undefined
        const subordinate = kind === 'tide' ? tideReduction(r, references) : undefined
        // The CHS half of a merged pair. Its position is the curated one: the
        // place the app shows, and the one the reader's browser resolves DFO's
        // station from. The provider row sits up to half a nautical mile off.
        const twin = twins.get(slug)
        out.push({
          id, kind, slug, path,
          source: 'bundled',
          ...(!reduction && !subordinate ? { predictionOptions: predictionOptions(r) } : {}),
          // Curated identity wins. The provider row names the water whatever the
          // provider calls it; the curated record names it what a mariner calls it.
          name: curated.get(slug)?.name ?? String(r.name),
          latitude: twin?.latitude ?? Number(r.latitude),
          longitude: twin?.longitude ?? Number(r.longitude),
          timezone: twin?.timezone ?? String(r.timezone),
          // A NOAA current's own qualifier is a bearing off the named place —
          // "0.4 nm SE of" — and heading a page by it says nothing, so a
          // current's water comes from curated identity alone.
          region: curated.get(slug)?.region ?? (kind === 'tide' ? waterContext(r) : undefined),
          ...(area ? { area } : {}),
          ...(r.country ? { country: String(r.country) } : {}),
          ...(r.continent ? { continent: String(r.continent) } : {}),
          ...(twin?.state ?? state ? { state: twin?.state ?? state } : {}),
          // A derived gate has no CHS station to ask, so it carries no layer.
          ...(twin && !twin.derived ? { chs: { id: twin.id } } : {}),
          ...(kind === 'tide'
            ? {
                constituents: subordinate ? [] : constituents.map((c) => ({ ...c, amplitude: c.amplitude * FEET_PER_METRE })),
                chartDatum: String(r.chart_datum ?? ''),
                ...gaugeFor(id, r, Boolean(subordinate || twin)),
                publisher: String((r.source as { name?: string } | undefined)?.name ?? ''),
                attribution: String(r.attribution ?? ''),
                offset: datumShift(r),
                ...(seasonal !== undefined ? { seasonal } : {}),
                ...(subordinate ? { tideReduction: subordinate } : {}),
              }
            : {
                constituents,
                // Mean flow: the constant term under the harmonic sum, in knots.
                offset: current.mean_flow ?? 0,
                floodDirection: current.flood_direction,
                ebbDirection: current.ebb_direction,
                ...(reduction ? { reduction } : {}),
              }),
        })
      }
    }
  }

  // The Canadian gates and tide ports whose identity the database curates.
  // Both carry no prediction: DFO's terms do not allow re-serving one, so the
  // reader's own browser fetches it. A station whose route also carries a
  // provider row is replaced by that row below.
  out.push(...chsStations('current'), ...chsStations('tide'))

  // One row per slug. The database merges duplicate identities by putting
  // both ids on one route, so a slug can arrive twice. Prefer the computed
  // row: it already carries the curated half's name, position and CHS id, and
  // a computed curve on arrival is better than none, with CHS's own day
  // fetched on top. Otherwise first-seen, so this is total rather than
  // conditional.
  const bySlug = new Map<string, Station>()
  for (const s of out) {
    const key = `${s.kind}/${s.slug}`
    const held = bySlug.get(key)
    if (!held || (held.source === 'chs' && s.source === 'bundled')) bySlug.set(key, s)
  }
  return [...bySlug.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/**
 * Every address a route the quality pass rejects can be asked for, mapped to
 * that route's canonical path.
 *
 * A later quality verdict can reject a previously published station. Derive
 * its addresses from the database so existing links keep answering.
 *
 * Both addresses a reader can arrive on are keys: the canonical path under its
 * country and subdivision, and the flat `/tides/<slug>/` the app's share sheet
 * mints. The destination is deliberately NOT resolved here — the nearest page
 * above a station is whichever place page exists, and only
 * `catalogue-server.ts` holds the place tree that says which do.
 */
export function loadWithheld(): Map<string, string> {
  const out = new Map<string, string>()
  for (const kind of ['tide', 'current'] as Kind[]) {
    const chs = chsTwins(kind)
    for (const { slug, path, stationIds } of db.stationRoutes(kind)) {
      // A route carrying a CHS record is a page whatever its provider row's
      // verdict: the CHS identity publishes on its own when the row is rejected.
      if (chs.has(slug)) continue
      const rows = stationIds.filter((id) => {
        const r = isBuildable(id) ? record(id) : undefined
        return r && publishable(r)
      })
      // A route with nothing publishable on it never had a page to withhold —
      // a non-commercial row or an unimplemented tide subordinate is out on its own terms, and the
      // curated CHS records have no provider row at all. A route with one
      // accepted row has a page, whatever else sits beside it.
      if (!rows.length || rows.some((id) => ACCEPTED.has(id))) continue
      out.set(path, path)
      out.set(`${kindRoot(kind)}${slug}/`, path)
    }
  }
  return out
}

/**
 * Every address a route answered to before the database moved it — a
 * corrected subdivision, or a relay folded into its gauge's page — mapped to
 * the route's path now. The database records them as `formerPaths`, and the
 * flat `/tides/<slug>/` the share sheet minted moves with each one.
 */
export function loadMoved(): Map<string, string> {
  const out = new Map<string, string>()
  for (const kind of ['tide', 'current'] as Kind[])
    for (const { path, formerPaths } of db.stationRoutes(kind))
      for (const former of formerPaths) {
        out.set(former, path)
        out.set(`${kindRoot(kind)}${former.split('/').at(-2)}/`, path)
      }
  return out
}
