import { STILLWELL_LATE_MS } from './stillwell'
import { LIVE_FIRST_HOURS, LIVE_MAX_HOURS, LIVE_REFRESH_HOURS, LIVE_REFRESH_MS, LIVE_RETRIES, LIVE_RETRY_MS } from './live-plan'
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { loadCatalogue } from './catalogue'
import { SEAM_RAMP_MS, SEAM_STEP_LIMIT_FT, SEAM_TWIN_MS } from './readings'
import {
  DESCRIPTION_LIMIT, TITLE_LIMIT, datumLine, ogImageAlt, pageDescription, pageTitle, placeLine, provenance, liveCredit, refinedCredit,
  seasonalNote,
} from './copy'
import { PASS_GUIDES } from './passes'
import type { BundledStation, ChsStation } from './station'

const bundled = {
  id: 'noaa/x', kind: 'current', slug: 'x', name: 'Deception Pass', path: '/currents/us/wa/x/', source: 'bundled',
  latitude: 0, longitude: 0, timezone: 'UTC', constituents: [],
} satisfies BundledStation

const chs = {
  id: 'chs-dodd-narrows', kind: 'current', slug: 'dodd-narrows', name: 'Dodd Narrows',
  path: '/currents/ca/bc/dodd-narrows/',
  source: 'chs', region: 'Nanaimo',
  latitude: 49.1, longitude: -123.8, timezone: 'America/Vancouver',
} satisfies ChsStation

describe('provenance', () => {
  it('names harmonic constituents for a bundled station', () => {
    expect(provenance(bundled)).toBe('computed from harmonic constituents')
  })

  it('names the table reduction for a subordinate station', () => {
    expect(provenance({
      ...bundled,
      reduction: {
        referenceId: 'noaa/ref', referenceConstituents: [], referenceOffset: 0,
        slackBeforeFloodOffset: 0, slackBeforeEbbOffset: 0,
        floodTimeOffset: 0, ebbTimeOffset: 0,
        floodSpeedRatio: 1, ebbSpeedRatio: 1,
      },
    })).toBe("reduced from NOAA's current table")
  })

  it('names CHS as the publisher, which is only true once the curve is drawn', () => {
    // The shared identity panel cannot promise an on-device fit for online gates (#44).
    expect(provenance(chs)).toBe('published by the Canadian Hydrographic Service')
  })

  it('claims nothing about the app, on either branch', () => {
    // "Slackwater's on-device model" is app copy and false on a page showing
    // DFO's own numbers; "offline" is false for the online gates.
    for (const s of [bundled, chs]) {
      expect(provenance(s)).not.toMatch(/slackwater|offline|on-device|app/i)
    }
  })
})

describe('refinedCredit', () => {
  // `bundled` keeps UTC, so the clock times read as written.
  const port = { ...bundled, kind: 'tide' as const, chs: { id: 'chs-victoria' } }
  const both = { before: true, after: true }
  const neither = { before: false, after: false }
  const wholeDay = { from: new Date('2026-09-01T00:00:00Z'), to: new Date('2026-09-01T23:45:00Z'), whole: true }
  const day = { dfo: wholeDay, day: wholeDay.from, today: true, rows: true, kept: [], eased: both }

  it('credits CHS for the curve on screen and the computed source for the rest', () => {
    expect(refinedCredit(port, day)).toBe(
      "Today's curve and the rows marked CHS in the 7-day table: predictions published by the Canadian Hydrographic " +
        "Service, on chart datum, fetched from DFO by your browser. The computed curve is eased onto CHS's for twelve hours " +
        'either side of its day. Everything else is computed from harmonic constituents.',
    )
  })

  it('names the day DFO covered, not today, once the reader’s day has moved on', () => {
    // A page left open past midnight: the table follows the reader onto the
    // new day and shows no CHS rows, so the credit claims none either.
    const credit = refinedCredit(port, { ...day, today: false, rows: false })
    expect(credit).toMatch(/^The curve for Tue 1 Sep 2026: predictions published by the Canadian Hydrographic Service/)
    expect(credit).not.toMatch(/Today|rows marked CHS/)
  })

  it('names the hours when DFO sent only part of the day', () => {
    const part = { from: wholeDay.from, to: new Date('2026-09-01T12:00:00Z'), whole: false }
    expect(refinedCredit(port, { ...day, dfo: part })).toMatch(/^Today's curve from 00:00 to 12:00 and the rows marked CHS/)
    expect(refinedCredit(port, { ...day, dfo: part, today: false })).toMatch(/^The curve from 00:00 to 12:00 on Tue 1 Sep 2026 and/)
  })

  it('gives no CHS credit with no DFO point in view, and a line of its own to an eased stretch that is', () => {
    expect(refinedCredit(port, { ...day, dfo: undefined, eased: { before: false, after: true } })).toBe(
      "Beside Tue 1 Sep 2026, the computed curve is eased onto the Canadian Hydrographic Service's predictions for that day.",
    )
    expect(refinedCredit(port, { ...day, dfo: undefined, eased: neither })).toBeUndefined()
  })

  it('names a computed turn kept beside midnight as computed', () => {
    const kept = [{ time: new Date('2026-09-01T00:03:00Z'), what: 'high' }]
    expect(refinedCredit(port, { ...day, kept })).toContain('fetched from DFO by your browser. The high at 00:03 is computed.')
    const two = [...kept, { time: new Date('2026-09-01T23:20:00Z'), what: 'low' }]
    expect(refinedCredit(port, { ...day, kept: two })).toContain('The high at 00:03 and low at 23:20 are computed.')
  })

  it('names the one side eased when only one was', () => {
    expect(refinedCredit(port, { ...day, eased: { before: true, after: false } })).toContain("eased onto CHS's for twelve hours before its day.")
    expect(refinedCredit(port, { ...day, eased: { before: false, after: true } })).toContain("eased onto CHS's for twelve hours after its day.")
    expect(refinedCredit(port, { ...day, eased: { before: true, after: false } })).not.toContain('either side')
  })

  it('claims no ease where none was applied', () => {
    expect(refinedCredit(port, { ...day, eased: neither })).toBe(
      "Today's curve and the rows marked CHS in the 7-day table: predictions published by the Canadian Hydrographic " +
        'Service, on chart datum, fetched from DFO by your browser. Everything else is computed from harmonic constituents.',
    )
  })

  it('names no datum for a current, which has none', () => {
    expect(refinedCredit({ ...bundled, chs: { id: 'chs-dodd-narrows' } }, { ...day, eased: neither })).not.toMatch(/datum/)
  })

  it('names the seam numbers readings.ts sets, in the credit and in the privacy policy', () => {
    // The words are written out, so this is what keeps them true: change a
    // constant and this fails until the copy says the new number.
    const words: Record<number, string> = { 3: 'three', 3.5: 'three and a half', 4: 'four', 6: 'six', 9: 'nine', 12: 'twelve' }
    const hours = words[SEAM_RAMP_MS / 3600_000]
    const feet = words[SEAM_STEP_LIMIT_FT]
    expect(hours, 'name SEAM_RAMP_MS in words here and in the copy').toBeDefined()
    expect(feet, 'name SEAM_STEP_LIMIT_FT in words here and in the copy').toBeDefined()
    expect(refinedCredit(port, day)).toContain(`eased onto CHS's for ${hours} hours either side of its day.`)
    const privacy = readFileSync('src/content/privacy.md', 'utf8')
    expect(privacy).toContain(`eased onto them over ${hours} hours`)
    expect(privacy).toContain(`within ${SEAM_TWIN_MS / 60_000} minutes of either end`)
    expect(privacy).toContain(`more than ${feet} feet`)
  })

  it('credits live readings to the Canadian Hydrographic Service, fetched by the browser, and calls them preliminary', () => {
    expect(liveCredit()).toContain("smoothed from the Canadian Hydrographic Service's gauge")
    expect(liveCredit()).toContain('fetched from DFO by your browser')
    expect(liveCredit()).toContain('preliminary')
    expect(liveCredit()).not.toMatch(/observ|measured level/i)
  })

  it("credits Stillwell's readings to the service and to every source it names, once each", () => {
    const lines = [
      'NOAA National Ocean Service, CO-OPS',
      'Slackwater database (https://github.com/openwatersio/slackwater-database)',
    ]
    const credit = liveCredit({ by: 'stillwell', attribution: lines })
    expect(credit).toContain("smoothed from gauge measurements served by Open Waters' water levels service")
    expect(credit).toContain('preliminary')
    expect(credit).toContain(lines[0])
    expect(credit).toContain(lines[1])
    expect(credit).not.toMatch(/DFO|Canadian/)
    // Only a line the page already prints whole: a name that merely appears in it is still owed its credit.
    expect(liveCredit({ by: 'stillwell', attribution: ['NOAA'], shown: 'Constants from NOAA CO-OPS.' })).toContain('Gauge data: NOAA')
    // A line the page already prints as the station's own notice is not printed twice.
    const shown = `${lines[1]}. Source: somebody. Licensed CC BY 4.0.`
    expect(liveCredit({ by: 'stillwell', attribution: lines, shown })).not.toContain('Slackwater database')
    expect(liveCredit({ by: 'stillwell', attribution: lines, shown })).toContain(lines[0])
    // With no lines there is still the service to name.
    expect(liveCredit({ by: 'stillwell', attribution: [] })).toMatch(/preliminary\.$/)
    expect(liveCredit({ by: 'dfo' })).toBe(liveCredit())
  })

  it('describes the water levels requests to our own service in the privacy policy', () => {
    const privacy = readFileSync('src/content/privacy.md', 'utf8')
    expect(privacy).toContain('api.openwaters.io')
    expect(privacy).toContain('https://openwaters.io/privacy')
    const section = privacy.slice(privacy.indexOf('### Water levels on station pages with a gauge'))
    expect(section.length, 'the policy has the section').toBeLessThan(privacy.length)
    // Up to the policy's next section.
    const text = section.slice(0, section.indexOf('\n## '))
    expect(text).toContain('the last twelve hours, then back to two days')
    expect(text).toContain('about every ten minutes while the page stays open and visible')
    expect(STILLWELL_LATE_MS, 'the policy says "the hour before the last one"').toBe(3_600_000)
    expect(text).toContain('also covers the hour before the last one')
    // What that service keeps and counts is its own policy's to say.
    expect(text).not.toMatch(/\b\d+ days\b|seven days|rate limit/)
    // The rule is a station with a gauge the service carries, wherever it is.
    expect(text).not.toMatch(/United States tide station that has/)
    expect(privacy).not.toContain('Opening a United States tide station page that has a gauge')
  })

  it('names the live-reading numbers live-plan.ts sets, in the privacy policy', () => {
    const words: Record<number, string> = { 5: 'five', 10: 'ten', 12: 'twelve', 15: 'fifteen', 24: 'twenty-four' }
    const days: Record<number, string> = { 24: 'a day', 48: 'two days', 72: 'three days' }
    const first = words[LIVE_FIRST_HOURS]
    const most = days[LIVE_MAX_HOURS]
    const refresh = words[LIVE_REFRESH_MS / 60_000]
    expect(first, 'name LIVE_FIRST_HOURS in words here and in the policy').toBeDefined()
    expect(most, 'name LIVE_MAX_HOURS in words here and in the policy').toBeDefined()
    expect(refresh, 'name LIVE_REFRESH_MS in words here and in the policy').toBeDefined()
    const privacy = readFileSync('src/content/privacy.md', 'utf8')
    expect(privacy).toContain(`the last ${first} hours, then back to ${most}`)
    expect(privacy).toContain(`about every ${refresh} minutes while the page stays open and visible`)
    expect(privacy).toContain('water levels included')
    const count: Record<number, string> = { 1: 'once', 2: 'twice', 3: 'three times' }
    expect(LIVE_REFRESH_HOURS, 'the policy says "the newest hour"').toBe(1)
    expect(LIVE_RETRY_MS, 'the policy says "a minute later"').toBe(60_000)
    expect(count[LIVE_RETRIES], 'name LIVE_RETRIES in words here and in the policy').toBeDefined()
    expect(privacy).toContain(`asked again a minute later, up to ${count[LIVE_RETRIES]}, and after that only at the ${refresh}-minute pace`)
    expect(privacy).toContain('the newest hour again')
  })

  it('claims nothing about how the app predicts this water (#44)', () => {
    for (const kind of ['tide', 'current'] as const) {
      for (const eased of [both, neither]) {
        expect(refinedCredit({ ...bundled, kind, chs: { id: 'chs-x' } }, { ...day, eased })).not.toMatch(/slackwater|offline|on-device|\bapp\b/i)
      }
    }
  })
})

describe('pageTitle', () => {
  it('leads with the station and the query words, then the subdivision', () => {
    const victoria = { ...bundled, kind: 'tide', name: 'Victoria', state: 'BC', country: 'Canada' } as const
    expect(pageTitle(victoria)).toBe('Victoria tide times & tide chart — BC')
    expect(pageTitle({ ...bundled, name: 'Deception Pass (Narrows)', state: 'WA', country: 'United States' })).toBe(
      'Deception Pass (Narrows) slack water & currents — WA',
    )
  })

  it('names the country where there is no subdivision', () => {
    expect(pageTitle({ ...bundled, country: 'Japan' })).toBe('Deception Pass slack water & currents — Japan')
  })

  it('falls back to the water context when there is no country', () => {
    expect(pageTitle({ ...bundled, region: 'Puget Sound' })).toBe(
      'Deception Pass slack water & currents — Puget Sound',
    )
    expect(pageTitle(bundled)).toBe('Deception Pass slack water & currents')
  })

  it('gives up the place, then the keyword, before the name', () => {
    const named = (name: string) => pageTitle({ ...bundled, name, state: 'MA', country: 'United States' })
    expect(named('Hell Gate, East River, off Mill Rock')).toBe('Hell Gate, East River, off Mill Rock slack water & currents')
    expect(named('Stellwagen Bank, 17 nm ESE of Eastern Point')).toBe(
      'Stellwagen Bank, 17 nm ESE of Eastern Point slack water',
    )
    expect(named('Stellwagen Basin, 13.8 nm SE of Eastern Point Light')).toBe(
      'Stellwagen Basin, 13.8 nm SE of Eastern Point Light currents',
    )
  })
})

describe('placeLine', () => {
  it('reads context, then subdivision and country', () => {
    expect(placeLine({ ...bundled, region: 'Inner Harbour', state: 'BC', country: 'Canada' })).toBe(
      'Inner Harbour · BC, Canada',
    )
    expect(placeLine({ ...chs, country: 'Canada' })).toBe('Nanaimo · Canada')
    expect(placeLine(bundled)).toBeUndefined()
  })
})

describe('pageDescription', () => {
  it('promises predictions only where the page has them', () => {
    expect(pageDescription(bundled)).toMatch(/slack water and maximum flood and ebb/i)
    expect(pageDescription(bundled)).toMatch(/7-day/)
  })

  it('leads with what is on the page and names the place', () => {
    expect(pageDescription({ ...bundled, kind: 'tide', name: 'Friday Harbor', state: 'WA', country: 'United States' })).toBe(
      'High and low tide times for Friday Harbor, WA, with a 7-day tide table and chart.',
    )
  })

  it('promises no predictions on an identity-only page', () => {
    // Exact, not a denylist: the previous version listed four retired phrases,
    // which let a new false claim through in different words.
    expect(pageDescription(chs)).toBe(
      'Station information for Dodd Narrows, Nanaimo. Predictions based on ' +
        'Canadian Hydrographic Service data are in the Slackwater app.',
    )
  })

  it('names Beta availability in Arran search and link descriptions', () => {
    const arran = loadCatalogue().find((station) => station.path === '/currents/ca/bc/arran-rapids/')!
    expect(arran).toBeDefined()
    const description = pageDescription(arran)
    expect(description).toContain('Slackwater beta on TestFlight')
    expect(description.length).toBeLessThanOrEqual(DESCRIPTION_LIMIT)
  })
})

describe('ogImageAlt', () => {
  // The site default describes the Friday Harbor app screenshot, so a station
  // card that fell back to it would describe another place.
  it('describes the station’s own curve on a bundled card', () => {
    expect(ogImageAlt({ ...bundled, kind: 'tide', name: 'Trenton' })).toBe(
      'A 24-hour tide chart for Trenton, with each high and low marked by time and height.',
    )
    expect(ogImageAlt(bundled)).toBe(
      'A 24-hour current chart for Deception Pass, with each slack marked and the peak flood and ebb speeds.',
    )
  })

  it('promises no chart on a CHS card', () => {
    expect(ogImageAlt(chs)).toBe('Dodd Narrows: a Slackwater station card naming the water, with no chart.')
  })
})

describe('search snippets', () => {
  // The name is the only thing that varies, so the whole corpus is the worst
  // case. A database bump that brings a longer name fails here.
  const all = loadCatalogue()

  it('keeps every title whole in a search result', () => {
    const over = all.map(pageTitle).filter((t) => t.length > TITLE_LIMIT)
    expect(over).toEqual([])
  })

  it('keeps every description whole in a search result', () => {
    const over = all
      .map((s) => PASS_GUIDES.get(s.legacyId ?? s.id)?.description ?? pageDescription(s))
      .filter((d) => d.length > DESCRIPTION_LIMIT)
    expect(over).toEqual([])
  })

  it('keeps a keyword in every bundled title', () => {
    const bare = all.filter((s) => pageTitle(s) === s.name).map((s) => s.name)
    expect(bare).toEqual([])
  })
})

describe('datumLine', () => {
  it('names a bundled station\'s own datum code', () => {
    expect(datumLine({ ...bundled, kind: 'tide', chartDatum: 'MLLW' })).toBe(
      'MLLW datum · computed from harmonic constituents',
    )
  })

  it('names chart datum for a CHS port, and no code', () => {
    // DFO publishes on chart datum and states no code for it. Victoria's own
    // metadata puts LLWLT at -0.09 m — nine centimetres BELOW the zero those
    // heights are quoted from — so borrowing the corpus's vocabulary here
    // would be a precise claim and a wrong one.
    expect(datumLine({ ...chs, kind: 'tide' })).toBe(
      'Chart datum · published by the Canadian Hydrographic Service',
    )
  })
})

describe('seasonalNote', () => {
  const tide = (seasonal?: number): BundledStation => ({
    id: 'noaa/x', kind: 'tide', slug: 'x', path: '/tides/x/', name: 'X',
    latitude: 0, longitude: 1, timezone: 'UTC', source: 'bundled',
    constituents: [{ name: 'M2', amplitude: 1, phase: 0 }],
    ...(seasonal !== undefined ? { seasonal } : {}),
  })

  it('says nothing where the database did not label the station', () => {
    // Most tide pages. Absence is the database's verdict, and the site never
    // decides it — that is why the field is optional rather than 0.
    expect(seasonalNote(tide())).toBeUndefined()
  })

  it('leads the page where the annual cycle is the signal', () => {
    // Cobourg on Lake Ontario: a reader planning from the high and the low has
    // to know before reading them, so it goes above the curve.
    const note = seasonalNote(tide(89.17))
    expect(note?.place).toBe('lead')
    expect(note?.text).toBe(
      'Mostly seasonal — the yearly change in water level here is about 90 times the daily tide.',
    )
  })

  it('says the tide is too small to measure where the ratio is infinite', () => {
    // A principal tide below detection. "About ∞ times" is not a sentence.
    const note = seasonalNote(tide(Infinity))
    expect(note?.place).toBe('lead')
    expect(note?.text).toBe(
      'Mostly seasonal — the water level here changes through the year, and the daily tide is too small to measure.',
    )
  })

  it('stays quiet where the tide is real and the annual cycle merely comparable', () => {
    // Lafitte on the Barataria Waterway carries the label at 2.9, and Tsuruga
    // at 1.05. Calling those "mostly seasonal" would be false in effect while
    // true in arithmetic, so the note moves to the station facts and drops the
    // ratio.
    for (const ratio of [1.05, 2.94]) {
      const note = seasonalNote(tide(ratio))
      expect(note?.place).toBe('aside')
      expect(note?.text).toBe(
        'Seasonal level change here is comparable to the daily tide, so heights drift through the year.',
      )
    }
  })

  it('leads from exactly the threshold', () => {
    expect(seasonalNote(tide(3))?.place).toBe('lead')
    expect(seasonalNote(tide(2.99))?.place).toBe('aside')
  })

  it('rounds the ratio to a figure a reader can carry', () => {
    // None of the precision is meaningful, and two decimals of a constituent
    // ratio claims an accuracy the sentence does not have.
    const times = (r: number) => seasonalNote(tide(r))!.text.match(/about ([\d,.]+) times/)![1]
    expect(times(3.74)).toBe('3.7')
    expect(times(43.3)).toBe('40')
    expect(times(161.6)).toBe('160')
    // The floor of the loud band, where a decimal still carries information.
    expect(times(3)).toBe('3')
  })

  it('says nothing about a CHS station, which has no constituents to measure', () => {
    expect(
      seasonalNote({
        id: 'chs-victoria', kind: 'tide', slug: 'victoria', path: '/tides/ca/bc/victoria/',
        name: 'Victoria', latitude: 48, longitude: -123, timezone: 'America/Vancouver', source: 'chs',
      }),
    ).toBeUndefined()
  })
})
