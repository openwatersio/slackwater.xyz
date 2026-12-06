import gaugeList from '#/data/stillwell-gauges.json' with { type: 'json' }
import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { loadStations } from '@slackwater/database'
import { dependencies } from '../../package.json'
import { gaugeFor, loadCatalogue, loadMoved, loadWithheld, predictionOptions, seasonalRatio } from './catalogue'
import { FEET_PER_METRE } from './format'
import { predictSeries, tideExtremes } from './predict'
import { nearby } from './nearby'
import type { BundledStation } from './station'

const db = await loadStations()

/** The ten provinces and three territories, as ISO 3166-2 spells their codes. */
const CANADA = new Set(['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'])

describe('loadCatalogue', () => {
  const all = loadCatalogue()

  it('yields every predictable station the database routes and the quality pass accepts, plus the CHS gates and ports', () => {
    expect(all.length).toBe(9510)
    expect(all.filter((s) => s.kind === 'tide').length).toBe(6930)
    expect(all.filter((s) => s.kind === 'current').length).toBe(2580)
  })


  it('carries the seasonal ratio for the stations the database labels, and nothing else', () => {
    // The verdict is the database's (`quality.seasonal_dominant`) and the number
    // is the site's, used to decide how prominently a page describes the seasonal swing.
    const seasonal = all.filter((s) => s.source === 'bundled' && s.seasonal !== undefined)
    expect(seasonal).toHaveLength(389)
    expect(seasonal.every((s) => s.kind === 'tide')).toBe(true)
    expect(seasonal.every((s) => s.source === 'bundled' && s.seasonal! > 1)).toBe(true)

    // Lafitte on the Barataria Waterway has a small real tide and sits just
    // under the line where a page leads with the seasons.
    const lafitte = all.find((s) => s.id === 'noaa/8761899')
    expect(lafitte?.source === 'bundled' && lafitte.seasonal).toBeCloseTo(2.94, 2)

    // Seattle has a real tide and no label.
    const seattle = all.find((s) => s.id === 'noaa/9447130')
    expect(seattle?.source === 'bundled' && seattle.seasonal).toBeUndefined()
  })

  it('resolves a subordinate current against the exact reference bin', () => {
    const eastport = all.find((s) => s.id === 'noaa/ACT0091')
    expect(eastport?.source).toBe('bundled')
    if (eastport?.source !== 'bundled') return
    expect(eastport.constituents).toEqual([])
    expect(eastport.reduction?.referenceId).toBe('noaa/EPT0003@11')
    expect(eastport.reduction?.referenceConstituents.length).toBeGreaterThan(20)
    expect(eastport.reduction?.floodSpeedRatio).toBeCloseTo(1.2)
  })

  it('reduces a subordinate tide from its reference rather than predicting the reference', () => {
    // The database hands a subordinate its reference's constituents when they
    // are read, so Yokeko Point arrives carrying Seattle's tide byte for byte.
    // The published correction is in `offsets`, and only that is Yokeko's own.
    const yokeko = all.find((s) => s.id === 'noaa/9448601')
    expect(yokeko?.source).toBe('bundled')
    if (yokeko?.source !== 'bundled') return
    expect(yokeko.constituents).toEqual([])
    const r = yokeko.tideReduction
    expect(r?.referenceId).toBe('noaa/9447130')
    expect(r?.referenceConstituents.length).toBeGreaterThan(20)
    expect(r?.highTimeOffset).toBe(26 * 60)
    expect(r?.lowTimeOffset).toBe(38 * 60)
    // Metres in the database, feet on the page — and rounded as the app rounds,
    // so float32 noise does not reach a printed height.
    expect(r?.height).toEqual({ type: 'fixed', high: -0.3 * 3.28084, low: -0.06 * 3.28084 })

    const start = new Date('2026-10-15T07:00:00Z')
    const seattle = all.find((s) => s.id === 'noaa/9447130')
    if (seattle?.source !== 'bundled') throw new Error('no Seattle')
    const own = tideExtremes(yokeko, start, 24).map((e) => +e.time)
    expect(own).not.toEqual(tideExtremes(seattle, start, 24).map((e) => +e.time))
  })

  it('reads a ratio subordinate tide as a ratio', () => {
    const waimea = all.find((s) => s.id === 'noaa/1611401')
    if (waimea?.source !== 'bundled') throw new Error('no Waimea Bay')
    expect(waimea.tideReduction?.height).toEqual({ type: 'ratio', high: 0.86, low: 0.91 })
  })

  it.each([
    ['tideReduction', 'noaa/8666749', 'noaa/8667909'],
    ['reduction', 'noaa/ACT5176', 'noaa/ACT5171'],
  ] as const)('shares %s model inputs across subordinates of one reference', (key, firstId, secondId) => {
    const reduction = (id: string) => {
      const station = all.find((s) => s.id === id)
      return station?.source === 'bundled' ? station[key] : undefined
    }
    const first = reduction(firstId)
    const second = reduction(secondId)
    if (!first || !second) throw new Error('missing subordinate pair')
    expect(first.referenceId).toBe(second.referenceId)
    expect(first.referenceConstituents).toBe(second.referenceConstituents)
    expect(first.referencePredictionOptions).toBe(second.referencePredictionOptions)
  })

  it('decodes constituent definitions only when a model is used or serialized', () => {
    const definitions = db.byId('noaa/9447130')!.constituent_definitions
    let reads = 0
    const options = predictionOptions({
      node_corrections: 'foreman',
      node_corrections_latitude: 47.6,
      get constituent_definitions() {
        reads++
        return definitions
      },
    })
    expect(reads).toBe(0)
    expect(JSON.parse(JSON.stringify(options))).toEqual({ nodeCorrections: 'foreman', latitude: 47.6, definitions })
    expect(reads).toBe(1)
  })

  it('loads the prediction metadata for harmonic stations and reduction references', () => {
    const settings = (id: string) => {
      const record = db.byId(id)
      if (!record) throw new Error(`missing database metadata for ${id}`)
      return {
        nodeCorrections: record.node_corrections,
        latitude: record.node_corrections_latitude,
        definitions: record.constituent_definitions,
      }
    }
    for (const id of ['noaa/9447130', 'kartverket/AES']) {
      const station = all.find((s) => s.id === id)
      if (station?.source !== 'bundled') throw new Error(`missing ${id}`)
      expect(station.predictionOptions).toEqual(settings(id))
    }
    const tide = all.find((s) => s.id === 'noaa/9448601')
    const current = all.find((s) => s.id === 'noaa/ACT0091')
    if (tide?.source !== 'bundled' || !tide.tideReduction || current?.source !== 'bundled' || !current.reduction)
      throw new Error('missing subordinate tide or current')
    expect(tide.tideReduction.referencePredictionOptions).toEqual(settings(tide.tideReduction.referenceId))
    expect(current.reduction.referencePredictionOptions).toEqual(settings(current.reduction.referenceId))
  })

  it('matches Kartverket’s published Foreman tide for Ålesund', () => {
    const station = all.find((s) => s.id === 'kartverket/AES')
    if (station?.source !== 'bundled') throw new Error('missing Ålesund')
    // Kartverket's hourly prediction for 2030-01-01 UTC, in cm above MSL.
    // https://github.com/openwatersio/slackwater-database/blob/c2f4862e3afa6ba064171e8f318fd3d9fff3bea8/sources/kartverket/fixtures/validation/stations/AES-2030-01-01-pre.xml
    const cm = [
      -44.1, -52.6, -47.1, -27.6, 2.1, 33.5, 57.4, 68.9, 66.9, 51.6, 24.9, -6.2,
      -32.7, -48.5, -50.7, -38.1, -12.3, 20.9, 51.5, 70.9, 75.6, 65.2, 41.5, 9.2,
    ]
    const meanError = (predictionOptions: BundledStation['predictionOptions']) => {
      const series = predictSeries({ ...station, offset: 0, predictionOptions }, new Date('2030-01-01T00:00:00Z'), 23, 3600)
      expect(series).toHaveLength(cm.length)
      return series.reduce((sum, sample, i) => sum + Math.abs(sample.level / FEET_PER_METRE * 100 - cm[i]), 0) / cm.length
    }
    const definitions = station.predictionOptions?.definitions
    expect(station.predictionOptions?.nodeCorrections).toBe('foreman')
    expect(meanError(station.predictionOptions)).toBeLessThan(0.5)
    expect(meanError({ definitions, nodeCorrections: 'iho' })).toBeGreaterThan(0.5)
  })

  it('keeps a current with its own constituents harmonic', () => {
    const waldron = all.find((s) => s.id === 'noaa/PUG1716')
    expect(waldron?.source === 'bundled' && waldron.constituents.length).toBeGreaterThan(20)
    expect(waldron?.source === 'bundled' && waldron.reduction).toBeUndefined()
  })

  it('publishes nothing a provider forbids commercial use of', () => {
    // Some routed tide stations are TICON-4 rows whose GESLA provider restricts
    // commercial use. Slackwater has a paid tier and this site promotes the
    // app, so one of those on a page is a licence breach rather than a
    // rendering bug — and the filter reads `commercial_use` as truthiness, so
    // a release that drops the field fails this rather than publishing them.
    for (const s of all.filter((x) => x.source === 'bundled')) {
      expect(db.byId(s.id)?.license?.commercial_use, s.id).toBe(true)
    }
  })

  it('credits every tide page to its publisher, with the notice its licence asks for', () => {
    const tides = all.filter((s) => s.source === 'bundled' && s.kind === 'tide')
    for (const s of tides) {
      if (s.source !== 'bundled') continue
      expect(s.publisher, s.id).toBe(db.byId(s.id)?.source?.name)
      expect(s.attribution, s.id).toBe(db.byId(s.id)?.attribution)
    }
    const andenes = tides.find((s) => s.id === 'kartverket/ANX')
    expect(andenes?.source === 'bundled' && andenes.attribution).toContain('Kartverket')
    const jma = tides.filter((s) => s.id.startsWith('jma/'))
    expect(jma.length).toBe(db.accepted.filter((s) => s.kind === 'tide' && s.id.startsWith('jma/')).length)
    expect(jma.length).toBeGreaterThan(0)
    for (const station of jma) {
      if (station.source !== 'bundled') continue
      expect(station.attribution, station.id).toContain('Japan Meteorological Agency')
      expect(station.attribution, station.id).toContain('Edited by Open Waters')
      expect(station.attribution, station.id).toContain('public_data_license_v1.0')
    }
  })

  it('withholds every route the quality pass rejects, and keeps its address answerable', () => {
    // `resolvePath` redirects both the canonical path and the flat share path
    // for a commercially licensed route rejected by `qualityFilter`.
    const withheld = loadWithheld()
    expect(withheld.size).toBe(848 * 2)
    const published = new Set(all.map((s) => s.path))
    for (const [address, canonical] of withheld) {
      expect(published.has(address), address).toBe(false)
      expect(canonical.endsWith('/'), canonical).toBe(true)
    }
  })

  it('publishes a CHS port on its provider twin\'s computed page wherever the database merges them', () => {
    // A merged pair is a curated CHS record and a provider row with harmonic
    // constituents on one route (slackwater-database#294). A computed curve is
    // better than no curve, so the page is the provider's, and CHS's own
    // prediction is the refined layer the reader's browser fetches on top.
    const ports = all.filter((s) => s.kind === 'tide' && s.source === 'bundled' && s.chs)
    expect(ports).toHaveLength(199)
    const slugs = new Set(ports.map((s) => s.slug))
    for (const slug of [
      'campbell-river', 'fulford-harbour', 'owen-bay', 'point-atkinson', 'port-alberni',
      'port-renfrew', 'sooke', 'tofino', 'vancouver', 'victoria', 'comox', 'nanaimo-harbour',
    ]) expect(slugs.has(slug), slug).toBe(true)
    for (const s of ports) {
      if (s.source !== 'bundled') continue
      expect(s.chs?.id, s.slug).toMatch(/^chs[-\/]/)
      // Kumeon Bay's twin is a NOAA subordinate, predicted through its reference.
      expect(s.constituents.length || s.tideReduction?.referenceConstituents.length, s.slug).toBeGreaterThan(0)
    }
  })

  it('files CHS stations under the continent the database gives Canada', () => {
    // The registry hand-builds CHS identities, so its continent must follow the
    // database's names or the browse index grows a second heading for Canada.
    const canada = new Set(all.filter((s) => s.country === 'Canada' && s.source === 'bundled').map((s) => s.continent))
    expect(canada.size).toBe(1)
    const [continent] = canada
    expect(all.filter((s) => s.source === 'chs' && s.continent !== continent)).toEqual([])
  })

  it('publishes every other CHS tide port the database routes, identity only', () => {
    // Every live Canadian tide station is a curated record with a route
    // (slackwater-database#210), and the site publishes each one. A port with
    // no publishable provider row on its route gets a page that names it and
    // fetches CHS's day in the reader's browser.
    const ports = all.filter((s) => s.kind === 'tide' && s.source === 'chs')
    expect(ports).toHaveLength(858)
    expect(ports.some((s) => s.slug === 'prince-rupert-grain')).toBe(true)
    // The bare registry record carries identity for the NOAA row on its route.
    expect(all.some((s) => s.id === 'noaa-boundary-pass')).toBe(false)
    expect(ports.every((s) => db.byId(s.id)?.source.name === 'Canadian Hydrographic Service')).toBe(true)
  })

  it('publishes no CHS port apart from a predictable provider row on its route', () => {
    // An identity-only port whose route also carries a publishable provider
    // row would be a second page for one gauge, or a lost computed curve.
    const computed = new Set(all.filter((s) => s.source === 'bundled').map((s) => `${s.kind}/${s.slug}`))
    expect(all.filter((s) => s.source === 'chs' && computed.has(`${s.kind}/${s.slug}`))).toEqual([])
  })

  it('names, places and positions a merged port by its curated record', () => {
    // The provider row calls the water whatever its provider does and sits a
    // few hundred metres off; the curated record is what the app shows and the
    // position the browser resolves the CHS station from.
    const victoria = all.find((s) => s.kind === 'tide' && s.slug === 'victoria')
    expect(victoria?.source).toBe('bundled')
    expect(victoria?.id).toBe('ticon/victoria_bc-543a-can-uhslc_rq')
    expect(victoria?.name).toBe('Victoria')
    const curated = db.byId('chs-victoria')!
    expect(victoria?.latitude).toBe(curated.latitude)
    expect(victoria?.longitude).toBe(curated.longitude)
  })

  it('gives a CHS-only station no constituents to be predicted from', () => {
    // The licensing rule as a property of the catalogue, not of a component:
    // if one of these ever arrived with constituents, every guard downstream
    // would let it through and the site would prerender a CHS curve.
    for (const s of all.filter((x) => x.source === 'chs')) {
      expect(s, s.id).not.toHaveProperty('constituents')
    }
  })

  it('publishes Arran Rapids once as a CHS identity (slackwater-ios#752)', () => {
    expect(all.filter((s) => s.id === db.byId('chs-arran-rapids')?.id).map((s) => s.source)).toEqual(['chs'])
    expect(all.some((s) => s.source === 'bundled' && s.chs?.id === db.byId('chs-arran-rapids')?.id)).toBe(false)
  })

  it.each([
    ['dk/gedser', 'ticon/gedser-837a-dnk-uhslc_rq', 'dk/gedser-dmi-31616'],
    ['dk/hornbaek', 'ticon/hornbaek-838a-dnk-uhslc_rq', 'dk/hornbaek-dmi-30017'],
    ['dk/esbjerg', 'ticon/esbjerg-esb-dnk-dmi', 'dk/esbjerg-havn'],
    ['gl/ittoqqortoormiit', 'ticon/ittoqqortoormiit-809-dnk-uhslc_fd', 'dk/ittoqqortoormiit'],
    ['gl/maniitsoq', 'ticon/maniitsoq-man-grl-gloss', 'gl/maniitsoq-dmi-2991380'],
    ['gl/qaqortoq', 'ticon/qaqortoq-299-dnk-uhslc_fd', 'gl/qaqortoq-julianehabsfjord'],
  ])('publishes %s once with its preferred record and redirects its absorbed path', (route, id, former) => {
    const path = `/tides/${route}/`
    expect(all.filter((s) => s.path === path).map((s) => s.id)).toEqual([id])
    expect(loadMoved().get(`/tides/${former}/`)).toBe(path)
    expect(all.some((s) => s.path === `/tides/${former}/`)).toBe(false)
  })

  it('never carries a CHS prediction on a merged page, only the identity to fetch one', () => {
    for (const s of all) {
      if (s.source !== 'bundled' || !s.chs) continue
      const chs = db.byId(s.chs.id) as { chs_station_code?: string; chs_live?: unknown } | undefined
      expect(s.chs, s.id).toEqual({
        id: s.chs.id,
        ...(chs?.chs_station_code ? { chsCode: chs.chs_station_code } : {}),
        ...(chs?.chs_live ? { chsLive: chs.chs_live } : {}),
      })
    }
  })

  it('builds the flagship gate', () => {
    expect(all.some((s) => s.slug === 'dodd-narrows' && s.kind === 'current')).toBe(true)
  })

  it('gives every station what it needs to be predicted and addressed', () => {
    for (const s of all) {
      expect(s.slug, s.id).toMatch(/^[a-z0-9-]+$/)
      expect(Number.isFinite(s.latitude), s.id).toBe(true)
      expect(s.name.trim(), s.id).not.toBe('')
    }
    for (const s of all.filter((s) => s.source === 'bundled')) {
      expect(
        s.constituents.length
          || s.reduction?.referenceConstituents.length
          || s.tideReduction?.referenceConstituents.length,
        s.id,
      ).toBeGreaterThan(0)
    }
  })

  it('keeps slugs unique within a kind and allows reuse across kinds', () => {
    for (const kind of ['tide', 'current'] as const) {
      const slugs = all.filter((s) => s.kind === kind).map((s) => s.slug)
      expect(new Set(slugs).size, kind).toBe(slugs.length)
    }
  })

  it('is deterministic', () => {
    expect(loadCatalogue().map((s) => s.id)).toEqual(all.map((s) => s.id))
  })

  it('resolves the hero station, which the homepage also renders', () => {
    const d = all.find((s) => s.id === 'noaa/PUG1701')
    expect(d?.name).toBe('Deception Pass (Narrows)')
    expect(d?.kind).toBe('current')
  })

  it('gives Deception Pass its real local zone, not UTC', () => {
    // Asserting the zone itself, not merely that one is present, is the
    // point: a "has a timezone" check passes on 'UTC'.
    const d = all.find((s) => s.id === 'noaa/PUG1701')
    expect(d?.timezone).toBe('America/Los_Angeles')
  })

  it('takes a current station\'s zone from the database, not from its coordinates', () => {
    // The database publishes the zone NOAA files each station under. A
    // coordinate lookup disagrees on 27 of them, and is wrong where it does:
    // it puts Wrangell Narrows, Alaska, in Vancouver's zone and Discovery
    // Island, a US station off Victoria, in Canada's.
    const byId = new Map(all.map((s) => [s.id, s]))
    expect(byId.get('noaa/SEA0103')?.timezone).toBe('America/Sitka')
    expect(byId.get('noaa/PUG1636')?.timezone).toBe('America/Los_Angeles')
    for (const s of all.filter((s) => s.kind === 'current' && s.source === 'bundled')) {
      expect(s.timezone, s.id).not.toBe('UTC')
    }
  })
  it('takes the database\'s cased name, not the provider\'s shouted one', () => {
    // NOAA publishes 86 of its tide stations all-caps ("ALBANY"); issue #31.
    // The database cases them, and spells out NOAA's abbreviations, so the
    // site applies no rule of its own — one that did title-cased "GPS Buoy"
    // to "Gps Buoy" on 70 pages.
    const albany = all.find((s) => s.id === 'noaa/8518995')
    expect(albany?.name).toBe('Albany')
    // The database splits a provider's comma-joined name into the place and
    // the water it is in, so the qualifier is on the region rather than lost.
    const turkey = all.find((s) => s.id === 'noaa/8518962')
    expect(turkey?.name).toBe('Turkey Point')
    expect(turkey?.region).toBe('Hudson River')
  })

  it("answers a station's former addresses with its page now", () => {
    // A corrected subdivision and a relay folded into its gauge's page both
    // move a published page; the database records the old address so it does
    // not 404.
    const moved = loadMoved()
    expect(moved.get('/tides/us/sc/abercorn-creek-at-mouth-near-savannah-ga/'))
      .toBe('/tides/us/ga/abercorn-creek-at-mouth-near-savannah-ga/')
    expect(moved.get('/tides/us/nc/duck-pier-ticon-duck-pier-nc-260-usa-uhslc-fd/')).toBe('/tides/us/nc/duck/')
    expect(moved.get('/tides/duck-pier-ticon-duck-pier-nc-260-usa-uhslc-fd/')).toBe('/tides/us/nc/duck/')
    expect(moved.get('/tides/us/nc/duck-pier/')).toBe('/tides/us/nc/duck/')
    // Two Taiwan gauges published under China as well as Taiwan; the database merged each pair.
    expect(moved.get('/tides/cn/kaohsiung-takao/')).toBe('/tides/tw/kaohsiung/')
    expect(moved.get('/tides/cn/keelung-taiwan/')).toBe('/tides/tw/keelung/')
    const published = new Set(all.map((s) => s.path))
    expect([...moved.keys()].filter((address) => published.has(address))).toEqual([])
  })

  it('names the water a river station is measured along', () => {
    // NOAA names these by distance up a river; the database keeps the river on
    // the name, because a distance with no water under it says nothing. The
    // distance itself stays in NOAA's own lowercase casing, a qualifier
    // convention this site does not correct.
    const madHorseCreek = all.find((s) => s.id === 'noaa/8537535')
    expect(madHorseCreek?.name).toBe('Mad Horse Creek, 1 nm above entrance')
  })

  it('gives a registry station its curated name, not the provider row name', () => {
    const bp = all.find((s) => s.kind === 'current' && s.slug === 'boundary-pass')
    expect(bp?.name).toBe('Boundary Pass')
    expect(bp?.region).toBe('Saturna & Patos Islands')
  })

  it('places a station in a country, and in its subdivision', () => {
    // `state` is an ISO 3166-2 subdivision the database vouched for, which it
    // publishes for the United States and Canada and nowhere else.
    const seattle = all.find((s) => s.kind === 'tide' && s.slug === 'seattle')
    expect(seattle?.country).toBe('United States')
    expect(seattle?.state).toBe('WA')

    // Collingwood sits well inland on Georgian Bay, far from the US border.
    const canadian = all.find((s) => s.kind === 'tide' && s.id === 'ticon/collingwood_ontario-11500-can-meds')
    expect(canadian?.country).toBe('Canada')
    expect(canadian?.state).toBe('ON')

    // A few Canadian rows carry a stray US code ("MI" on the Ontario side of
    // the Detroit River). The code has to agree with the row's own country, so
    // a contradicting one is no state — and the USPS fallback that fills in
    // where the gazetteer stayed silent never applies outside the US.
    const strays = all.filter(
      (s) => s.country === 'Canada' && s.state !== undefined && !CANADA.has(s.state),
    )
    expect(strays.map((s) => `${s.id}:${s.state}`)).toEqual([])

    // A current row is placed the same way a tide row is.
    const pass = all.find((s) => s.kind === 'current' && s.id === 'noaa/PUG1701')
    expect(pass?.country).toBe('United States')

    // A curated CHS record is in the database too, so its province is read
    // rather than inferred from which side of the Rockies it falls on — which
    // is how the one in Nova Scotia used to get no province at all.
    const victoria = all.find((s) => s.kind === 'tide' && s.slug === 'victoria')
    expect(victoria?.state).toBe('BC')
    const brasdor = all.find((s) => s.id === db.byId('chs-great-bras-dor')?.id)
    expect(brasdor?.state).toBe('NS')

    // CHS identity comes from the registry, which publishes no country field.
    const chs = all.find((s) => s.source === 'chs')
    expect(chs?.country).toBe('Canada')
  })

  it('collapses a merged pair to one row', () => {
    // The database puts both ids of a merged pair on one route. Only
    // one half is buildable today, so this passes before the dedupe exists - it
    // is here as the tripwire for the CHS gates, where both halves build.
    const rows = all.filter((s) => s.kind === 'current' && s.slug === 'boundary-pass')
    expect(rows.length).toBe(1)
  })

  it('collapses a merged CHS port to its computed row', () => {
    // Both halves build here: the curated record through `chsStations` and the
    // provider row through the route index. The computed one wins, carrying
    // the curated identity, because a curve beats no curve.
    const rows = all.filter((s) => s.kind === 'tide' && s.slug === 'vancouver')
    expect(rows.map((s) => s.source)).toEqual(['bundled'])
  })

  it('gives a CHS gate neighbours to link to', () => {
    const dodd = all.find((s) => s.slug === 'dodd-narrows' && s.kind === 'current')!
    const near = nearby(dodd, all, 6)
    expect(near.length).toBe(6)
    expect(near.every((s) => s.kind === 'current')).toBe(true)
    expect(near.some((s) => /^chs[-\/]/.test(s.id))).toBe(true)
  })
})

/**
 * Heights are quoted against a datum or they are not heights. The constituent
 * sum comes out relative to MSL; the app shifts each station onto the datum its
 * own charts are drawn to, and the site has to say the same numbers.
 *
 * The offsets here are the app's own, read from `Slackwater/Resources/stations.json`
 * (generated by `tools/gen-tides.mjs`: `datums.MSL - datums[chart_datum]`). Pinning
 * its numbers rather than recomputing them is the point — an independent
 * implementation is the only thing that catches a rule that is wrong in the
 * same way in both places.
 */
describe('chart datum', () => {
  const all = loadCatalogue()
  const bundled = (id: string) => {
    const s = all.find((x) => x.id === id)
    if (!s || s.source !== 'bundled') throw new Error(`no bundled station ${id}`)
    return s
  }
  const FEET_PER_METRE = 3.28084

  it('shifts a station onto its own chart datum, in feet not metres', () => {
    // The app ships Seattle at datumOffset 2.024 m. The site speaks feet from the
    // catalogue boundary on, so the same shift has to arrive here as 6.64 ft — a
    // metre-shaped offset would lift the curve 3.28x too little and look plausible.
    const seattle = bundled('noaa/9447130')
    expect(seattle.chartDatum).toBe('MLLW')
    expect(seattle.offset).toBeCloseTo(2.024 * FEET_PER_METRE, 2)
  })

  it('uses each station its own datum, not MLLW everywhere', () => {
    // The corpus spans 9 chart datums and MLLW covers 4,337 of 6,102 bundled tide
    // stations. Shifting a Greenland or Canadian station by an MLLW offset —
    // or labelling it MLLW — is wrong for more than half the world.
    const aasiaat = bundled('ticon/aasiaat-aas-grl-gloss')
    expect(aasiaat.chartDatum).toBe('LAT')
    expect(aasiaat.offset).toBeCloseTo(1.587 * FEET_PER_METRE, 2)

    const albert = bundled('ticon/albert_harbour-5803-can-meds')
    expect(albert.chartDatum).toBe('LLWLT')
    expect(albert.offset).toBeCloseTo(1.067 * FEET_PER_METRE, 2)
  })

  it('leaves a station already quoted on MSL exactly where it was', () => {
    // 194 published stations chart to MSL, so MSL - MSL = 0 and the curve must
    // not move.
    const arko = bundled('ticon/arko-2545-swe-smhi')
    expect(arko.chartDatum).toBe('MSL')
    expect(arko.offset).toBe(0)
  })

  it('shifts nothing when the provider ships no datums', () => {
    // Fort Wadsworth and Eugene Island ship `datums: {}`. The app labels both
    // STND and shifts neither; inventing an offset for them would be a guess
    // rendered to one decimal place and indistinguishable from a measurement.
    const fw = bundled('noaa/8519024')
    expect(fw.chartDatum).toBe('STND')
    expect(fw.offset).toBe(0)
  })

  it('names a datum for every tide station, so no page can label heights "undefined"', () => {
    for (const s of all) {
      if (s.kind !== 'tide' || s.source !== 'bundled') continue
      expect(typeof s.chartDatum === 'string' && s.chartDatum.length > 0, s.id).toBe(true)
    }
  })

  it('shifts every merged Canadian tide port onto a chart datum, as DFO quotes its heights', () => {
    // The browser splices DFO's chart-datum day into these ports' computed
    // curves (`seamFor` in `readings.ts`). A provider row left about mean sea
    // level would step by the port's whole MSL height at the seam, which the
    // strip then draws rather than eases (`SEAM_STEP_LIMIT_FT`). Fail here
    // first, if the database ever ships one.
    const merged = all.filter((s): s is BundledStation => s.kind === 'tide' && s.source === 'bundled' && !!s.chs)
    expect(merged.length).toBeGreaterThan(0)
    for (const s of merged) {
      const shift = s.tideReduction ? s.tideReduction.referenceOffset : s.offset
      expect(s.chartDatum, s.id).toBeTruthy()
      expect(s.chartDatum, s.id).not.toBe('MSL')
      expect(shift ?? 0, s.id).not.toBe(0)
    }
  })

  it('merges no current station with a CHS gate, whose seam rule is unmeasured', () => {
    // `seamFor` matches a computed slack to DFO's within `SEAM_TWIN_MS`, a window
    // measured on tide ports only. A weak reversal can put two real slacks
    // closer than that, so a merged gate needs its own measurement first.
    const merged = all.filter((s) => s.kind === 'current' && s.source === 'bundled' && s.chs)
    expect(merged.map((s) => s.id)).toEqual([])
  })

  it('merges the same Canadian tide ports the seam bounds were measured on', () => {
    // `SEAM_TWIN_MS`, `SEAM_RAMP_MS` and `SEAM_STEP_LIMIT_FT` in `readings.ts`
    // were measured on exactly these ports, with exactly these predictions.
    // Include the engine, each port's model inputs and the reference inputs
    // for subordinates so an engine or station-data update prompts a replay.
    const fields = all
      .filter((s): s is BundledStation => s.kind === 'tide' && s.source === 'bundled' && !!s.chs)
      .map((s) => JSON.stringify([s.id, s.offset ?? 0, s.constituents, s.predictionOptions ?? null, s.tideReduction ?? null]))
      .sort()
    expect(
      createHash('sha256').update([dependencies['@slackwater/engine'], ...fields].join('\n')).digest('hex').slice(0, 16),
      'The merged Canadian tide ports changed: re-run `node tools/measure-chs-seam.mjs`. If the numbers moved, ' +
        'update the SEAM_* constants and their comments in src/lib/readings.ts, the ease wording in ' +
        "src/lib/copy.ts's refinedCredit, the seam sentence in src/content/privacy.md, and the Station strips " +
        'section of CONTRIBUTING.md. Then update this fingerprint.',
    ).toBe('aabfc9dcf8c57156')
  })

  it('puts Seattle low water above the datum a chart would quote', () => {
    // The number a reader takes to the water, not a shape. Over this window the
    // MSL-relative curve runs -5.85 to 4.84 ft — a low almost six feet "below"
    // the water, which is true of mean sea level and false of any chart. On
    // MLLW the same water reads 0.80 to 11.47, where NOAA's own predictions read
    // 0.786 to 11.476 (react-source.test.ts links them).
    //
    // A missing offset, a doubled one, or a sign flip all survive every
    // structural assertion in this file. None of them survive this one.
    const levels = predictSeries(bundled('noaa/9447130'), new Date('2026-09-01T00:00:00Z'), 24)
      .map((p) => p.level)
    expect(Math.abs(Math.min(...levels) - 0.786)).toBeLessThan(0.02)
    expect(Math.abs(Math.max(...levels) - 11.476)).toBeLessThan(0.02)
  })

  it('leaves currents alone, whose offset is mean flow and not a datum', () => {
    // Both fields are called `offset` and mean entirely different things. A
    // current shifted by a tide datum would read as a permanent one-way flow.
    const deception = bundled('noaa/PUG1701')
    expect(deception.chartDatum).toBeUndefined()
  })
})

describe('seasonalRatio', () => {
  const labelled = (constituents: { name: string; amplitude: number; phase: number }[]) => ({
    id: 'x', quality: { seasonal_dominant: true }, harmonic_constituents: constituents,
  })
  const term = (name: string, amplitude: number, phase = 0) => ({ name, amplitude, phase })

  it('is undefined where the database did not label the station', () => {
    expect(seasonalRatio({ id: 'x', harmonic_constituents: [term('SA', 1), term('M2', 0.1)] })).toBeUndefined()
  })

  it('divides by the principal tide, M2+S2+K1+O1, and ignores the smaller constituents', () => {
    const ratio = seasonalRatio(labelled([
      term('SA', 1), term('M2', 0.1), term('S2', 0.05), term('K1', 0.03), term('O1', 0.02), term('N2', 0.5),
    ]))
    expect(ratio).toBeCloseTo(5, 6)
  })

  it('takes the peak of the seasonal curve, phases included', () => {
    // In phase the two terms add; a quarter-cycle apart the curve peaks lower
    // than their sum and higher than the larger term alone.
    const peak = (ssaPhase: number) => seasonalRatio(labelled([term('SA', 1), term('SSA', 0.5, ssaPhase), term('M2', 1)]))
    expect(peak(0)).toBeCloseTo(1.5, 6)
    expect(peak(90)).toBeCloseTo(1.299, 3)
  })

  it('reads the seasonal terms under every name the sources use', () => {
    const named = (sa: string, ssa: string) =>
      seasonalRatio(labelled([term(sa, 1, 40), term(ssa, 0.5, 80), term('M2', 1)]))
    expect(named('SA', 'SSA')).toBeCloseTo(1.5, 6)
    expect(named('Sa', 'Ssa')).toBeCloseTo(1.5, 6)
  })

  it("moves Kartverket's SA_KV by the longitude of perihelion to read on SA's clock", () => {
    // After the perihelion shift, both terms crest at 23.4 degrees.
    const kv = seasonalRatio(labelled([term('SA_KV', 1, 100), term('Ssa', 0.5, 46.8), term('M2', 1)]))
    expect(kv).toBeCloseTo(1.5, 4)
  })

  it('is infinite where the principal tide is zero', () => {
    expect(seasonalRatio(labelled([term('SA', 0.2), term('N2', 0.001)]))).toBe(Infinity)
  })

  it('refuses a label with no seasonal term, which is a broken release', () => {
    expect(() => seasonalRatio(labelled([term('M2', 1)]))).toThrow(/no seasonal term/)
  })
})

describe('the gauges tide stations ask for live readings', () => {
  // Nothing here names a station or a source: the list is Stillwell's, refreshed by pull request, and a gauge
  // or a source Stillwell retires or adds must not fail one.
  const stations = loadCatalogue().filter((s): s is BundledStation => s.source === 'bundled' && s.kind === 'tide')
  const withGauge = stations.filter((s) => s.gauge)
  const bundled = gaugeList.gauges as Record<string, { gauge: string; datum: string }>
  const dbGauges = Object.fromEntries(db.all.flatMap((record) => {
    const { id, chart_datum: datum, stillwell_gauge: gauge } = record as typeof record & { stillwell_gauge?: string }
    return gauge && datum ? [[id, { gauge, datum }] as const] : []
  }))
  const listed = Object.keys(dbGauges).length ? dbGauges : bundled

  it('names one only from the list, on the station\'s own chart datum', () => {
    // The page asks nothing without one, so a catalogue that stopped naming them would pass every other check.
    // Nearly every station the list could serve is named one; the few that aren't lack the datum's offset.
    const could = stations.filter((s) => listed[s.id]?.datum === s.chartDatum && !s.tideReduction && !s.chs)
    expect(could.length).toBeGreaterThan(0)
    expect(withGauge.length / could.length).toBeGreaterThan(0.9)
    for (const s of withGauge) {
      expect(listed[s.id], s.id).toBeDefined()
      expect(listed[s.id].gauge, s.id).toBe(s.gauge)
      expect(listed[s.id].datum, s.id).toBe(s.chartDatum)
    }
  })

  it('names none for a subordinate station or a merged Canadian port', () => {
    expect(withGauge.filter((s) => s.tideReduction || s.chs).map((s) => s.id)).toEqual([])
  })

  it('names none where the heights are not really above the chart datum they name', () => {
    // A record without the offset is drawn about mean sea level, so a gauge's levels beside it would sit a
    // constant distance off.
    const [id, { gauge, datum }] = Object.entries(listed).find(([, g]) => g.datum !== 'MSL')!
    const record = (datums: Record<string, number>) => ({ chart_datum: datum, datums, stillwell_gauge: gauge })
    expect(gaugeFor(id, record({ MSL: 2, [datum]: 0 }), false)).toEqual({ gauge })
    expect(gaugeFor(id, record({ MSL: 2 }), false)).toEqual({})
    expect(gaugeFor(id, record({ [datum]: 0 }), false)).toEqual({})
    expect(gaugeFor(id, { chart_datum: 'ELSEWHERE', datums: { MSL: 2, ELSEWHERE: 0 } }, false)).toEqual({})
    expect(gaugeFor(id, record({ MSL: 2, [datum]: 0 }), true)).toEqual({})
    expect(gaugeFor('nobody/knows', { chart_datum: datum, datums: { MSL: 2, [datum]: 0 } }, false)).toEqual({})
  })
})
