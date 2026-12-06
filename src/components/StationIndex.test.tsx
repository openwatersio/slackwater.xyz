import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { StationIndex } from './StationIndex'
import { loadCatalogue } from '#/lib/catalogue'
import type { StationRow } from '#/lib/catalogue-server'
import type { Kind } from '#/lib/station'

vi.mock('./UpcomingEvents', () => ({ UpcomingEvents: () => <section>Upcoming Events marker</section> }))

// A country page heads its rows by water where the provider named one and by
// jurisdiction otherwise, which is what `toAreaRow` builds in `catalogue-server`.
// Feeding the component `region` alone would test a row shape no page produces.
const toRow = (s: { slug: string; name: string; path: string; region?: string; area?: string }): StationRow => {
  const region = s.region ?? s.area
  return { slug: s.slug, name: s.name, path: s.path, ...(region ? { region } : {}) }
}

const rowsFor = (kind: Kind) => loadCatalogue().filter((s) => s.kind === kind).map(toRow)

describe('StationIndex', () => {
  it('marks the stations that draw live readings, and says once what the mark means', () => {
    const rows: StationRow[] = [
      { slug: 'oslo', name: 'Oslo', path: '/tides/no/oslo/', live: true },
      { slug: 'moss', name: 'Moss', path: '/tides/no/moss/' },
    ]
    const html = renderToStaticMarkup(<StationIndex kind="tide" rows={rows} />)
    expect(html.match(/data-live(?!-)/g)).toHaveLength(1)
    // The mark is inside Oslo's link, named for a reader who can't see it.
    const oslo = /<a href="\/tides\/no\/oslo\/"[^>]*>(.*?)<\/a>/.exec(html)![1]
    expect(oslo).toContain('data-live')
    expect(oslo).toContain('live readings')
    expect(/<a href="\/tides\/no\/moss\/"[^>]*>(.*?)<\/a>/.exec(html)![1]).toBe('Moss')
    expect(html.match(/data-live-key/g)).toHaveLength(1)
  })

  it('says nothing about live readings on a page with none', () => {
    const html = renderToStaticMarkup(<StationIndex kind="current" rows={[{ slug: 'x', name: 'X', path: '/currents/x/' }]} />)
    expect(html).not.toContain('data-live')
    expect(html).not.toMatch(/live readings/i)
  })

  it('leads both station indexes with upcoming events before the directory', () => {
    for (const kind of ['tide', 'current'] as const) {
      const html = renderToStaticMarkup(<StationIndex kind={kind} rows={[{ slug: 'test', name: 'Test station', path: '/test/' }]} />)
      expect(html).toContain('Upcoming Events marker')
      expect(html.indexOf('Upcoming Events marker')).toBeLessThan(html.indexOf('Test station'))
    }
  })

  it('never buries more than half of one kind under a single Elsewhere-shaped heading', () => {
    // The regression this guards: 25 curated Canadian rows (24 CHS gates plus
    // `boundary-pass`) each carrying a region used to be enough to flip the
    // whole current index into "grouped", which sorted 24 one-station
    // headings ahead of an `Elsewhere` bucket holding the other 841 US
    // stations - the bulk of the corpus, buried under a heading that isn't a
    // place. Nothing asserted the index's shape, so it shipped silently.
    for (const kind of ['tide', 'current'] as const) {
      const html = renderToStaticMarkup(<StationIndex kind={kind} rows={rowsFor(kind)} />)
      const totalLinks = (html.match(/<a href="\/(tides|currents)\//g) ?? []).length
      // `Elsewhere` sorts last, so every station link after its label is in it.
      const elsewhere = html.split('>Elsewhere</p>')[1]
      const elsewhereLinks = elsewhere ? (elsewhere.match(/<a href="\/(tides|currents)\//g) ?? []).length : 0
      expect(elsewhereLinks, kind).toBeLessThanOrEqual(totalLinks / 2)
    }
  })

  it('heads the current index by jurisdiction, as the tide index is', () => {
    // A current row is placed the same way a tide row is, so the worldwide
    // list reads as states and provinces rather than 2,557 names in one column.
    const html = renderToStaticMarkup(<StationIndex kind="current" rows={rowsFor('current')} />)
    expect(html).toContain('>Washington<')
    expect(html).toContain('>Maine<')
  })

  it('groups a page the water names, and leaves one it does not flat', () => {
    // Two real pages rather than the whole corpus, because the threshold is
    // per page now. Japan's rows are 99% placed and read as prefectures;
    // Alaska's are 49%, and grouping those would put more stations under
    // `Elsewhere` than under every real heading combined.
    const inCountry = (country: string) =>
      loadCatalogue().filter((s) => s.kind === 'tide' && s.country === country)
    // Both are place pages, which always carry the crumb up — and that is
    // what keeps the tides explainer, with its own heading, off them.
    const up = { href: '/tides/', label: 'Tide stations' }
    const japan = renderToStaticMarkup(<StationIndex kind="tide" up={up} rows={inCountry('Japan').map(toRow)} />)
    expect(japan).toContain('>Hokkaido</p>')

    // A subdivision page heads by water alone — the jurisdiction is its title.
    const alaska = inCountry('United States')
      .filter((s) => s.state === 'AK')
      .map((s) => ({ slug: s.slug, name: s.name, path: s.path, ...(s.region ? { region: s.region } : {}) }))
    expect(alaska.length).toBeGreaterThan(100)
    expect(renderToStaticMarkup(<StationIndex kind="tide" up={up} rows={alaska} />)).not.toContain('</p><ul')
  })

  it('labels the water without making it a heading', () => {
    // A heading per water put 93 H2s on Washington's page. Search engines read
    // headings as the page's outline, and 93 of them is no outline at all.
    const up = { href: '/tides/us/', label: 'United States' }
    const washington = loadCatalogue()
      .filter((s) => s.kind === 'tide' && s.path.startsWith('/tides/us/wa/'))
      .map((s) => ({ slug: s.slug, name: s.name, path: s.path, ...(s.region ? { region: s.region } : {}) }))
    const html = renderToStaticMarkup(<StationIndex kind="tide" up={up} title="Washington, United States" rows={washington} />)
    expect(html).toContain('</p><ul')
    expect((html.match(/<h1/g) ?? []).length).toBe(1)
    expect(html).not.toContain('<h2')
  })

  it('promotes the tides guide on the tide index only', () => {
    const tides = renderToStaticMarkup(<StationIndex kind="tide" rows={[]} />)
    const currents = renderToStaticMarkup(<StationIndex kind="current" rows={[]} />)

    expect(tides).toContain('Why does the Moon make two high tides?')
    expect(currents).not.toContain('Why does the Moon make two high tides?')
  })
})
