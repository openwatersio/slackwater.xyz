import { describe, expect, it } from 'vitest'
import { loadMoved, loadWithheld } from './catalogue'
import { openWatersPath, openWatersRedirect } from './moved-to-openwaters'
import { index, trees } from './resolve'

const answer = (path: string) => openWatersRedirect(new Request(`https://slackwater.xyz${path}`))

async function expectRedirect(path: string, status: 301 | 302, location: string) {
  const response = await answer(path)
  expect(response?.status, path).toBe(status)
  expect(response?.headers.get('location'), path).toBe(`https://openwaters.io${location}`)
  expect(response?.headers.get('cache-control'), path).toBe(status === 301 ? 'public, max-age=3600' : 'private, no-store')
}

describe('openWatersPath', () => {
  it('inserts the language after the kind', () => {
    expect(openWatersPath('/tides/ca/bc/victoria/')).toBe('https://openwaters.io/tides/en/ca/bc/victoria/')
    expect(openWatersPath('/currents/')).toBe('https://openwaters.io/currents/en/')
  })
})

describe('openWatersRedirect', () => {
  it.each([
    ['/tides/fr/monaco-fontvieille/', '/tides/en/mc/monaco-fontvieille/'],
    ['/tides/fr/monaco/', '/tides/en/mc/'],
    ['/tides/fr/tubuai-ticon-tubuai-456-fra-uhslc-fd/', '/tides/en/fr/tubuai/'],
    ['/tides/ca/bc/victoria/', '/tides/en/ca/bc/victoria/'],
    ['/tides/ca/bc/victoria', '/tides/en/ca/bc/victoria/'],
    ['/tides/ca/bc/victoria/?utm_source=x', '/tides/en/ca/bc/victoria/?utm_source=x'],
    ['/tides/ca/bc/victoria/2026-09-27T10:00-04:00', '/tides/en/ca/bc/victoria/2026-09-27T10:00-04:00'],
    ['/tides/', '/tides/en/'],
    ['/tides', '/tides/en/'],
    ['/tides/ca/bc/', '/tides/en/ca/bc/'],
    ['/currents/us/wa/deception-pass-narrows/', '/currents/en/us/wa/deception-pass-narrows/'],
    ['/currents/', '/currents/en/'],
    ['/currents', '/currents/en/'],
    ['/stations/', '/tides/en/'],
    ['/stations', '/tides/en/'],
    ['/stations/tides/american-samoa/', '/tides/en/as/'],
    ['/stations/tides/american-samoa', '/tides/en/as/'],
    ['/stations/currents/', '/currents/en/'],
  ])('sends %s permanently to %s', (path, location) => expectRedirect(path, 301, location))

  it.each([
    ['/tides/victoria/', '/tides/en/ca/bc/victoria/'],
    ['/tides/victoria', '/tides/en/ca/bc/victoria/'],
    ['/tides/victoria/2026-09-27T10:00-04:00/', '/tides/en/ca/bc/victoria/2026-09-27T10:00-04:00'],
    ['/tides/victoria/?ref=share', '/tides/en/ca/bc/victoria/?ref=share'],
    ['/currents/deception-pass-narrows/', '/currents/en/us/wa/deception-pass-narrows/'],
    ['/currents/deception-pass-narrows/2026-09-27T10:00-07:00', '/currents/en/us/wa/deception-pass-narrows/2026-09-27T10:00-07:00'],
  ])('sends the share link %s temporarily to %s', (path, location) => expectRedirect(path, 302, location))

  it("sends a station's former address straight to its page now", async () => {
    // A nested former path, not the flat former slug `loadMoved` also lists.
    const [from, to] = [...loadMoved()].find(([from]) => from.split('/').length > 4)!
    expect(index().byPath.has(to)).toBe(true)
    await expectRedirect(from, 301, openWatersPath(to).slice('https://openwaters.io'.length))
    await expectRedirect(`${from}2026-09-27T10:00-04:00`, 301, `${openWatersPath(to).slice('https://openwaters.io'.length)}2026-09-27T10:00-04:00`)
  })

  it('sends a former or withheld share link temporarily, like any share link', async () => {
    const [flatMoved, movedTo] = [...loadMoved()].find(([from]) => from.split('/').length === 4 && !index().bySlug.has(`${from.startsWith('/tides/') ? 'tide' : 'current'}/${from.split('/')[2]}`))!
    await expectRedirect(flatMoved, 302, openWatersPath(movedTo).slice('https://openwaters.io'.length))
    const [flatWithheld, station] = [...loadWithheld()].find(([from, to]) => from !== to)!
    const response = await answer(flatWithheld)
    expect(response?.status).toBe(302)
    const location = new URL(response!.headers.get('location')!)
    expect(location.origin).toBe('https://openwaters.io')
    const [, root, lang, ...rest] = location.pathname.split('/')
    expect(lang).toBe('en')
    const place = `/${[root, ...rest].join('/')}`
    const kind = root === 'tides' ? 'tide' : 'current'
    expect(place === `/${root}/` || trees(kind).has(place), place).toBe(true)
    expect(station.startsWith(place) && station !== place, `${station} under ${place}`).toBe(true)
  })

  it("sends a withheld station's address to the nearest place page, without the moment", async () => {
    // The canonical path, not the flat slug `loadWithheld` also lists.
    const [from] = [...loadWithheld()].find(([from, to]) => from === to)!
    const kind = from.startsWith('/tides/') ? 'tide' : 'current'
    const response = await answer(`${from}2026-09-27T10:00-04:00`)
    expect(response?.status).toBe(301)
    const location = new URL(response!.headers.get('location')!)
    expect(location.origin).toBe('https://openwaters.io')
    const [, root, lang, ...rest] = location.pathname.split('/')
    expect(lang).toBe('en')
    const place = `/${[root, ...rest].join('/')}`
    expect(place === `/${root}/` || trees(kind).has(place), place).toBe(true)
    expect(from.startsWith(place)).toBe(true)
  })

  it('leaves an address the catalogue has nothing at to the site', async () => {
    expect(await answer('/tides/zz/nowhere/')).toBeUndefined()
    expect(await answer('/stations/tides/no-such-country/')).toBeUndefined()
  })

  it('sends the Markdown station list to the directory', async () => {
    await expectRedirect('/stations.md', 301, '/tides/en/')
  })

  it.each([
    '/.well-known/apple-app-site-association',
    '/.well-known/assetlinks.json',
    '/learn/tides/',
    '/king-tides/',
    '/stations.json',
    '/og/tides/victoria.png',
    '/tidesx/',
  ])('leaves %s alone', async (path) => {
    expect(await answer(path)).toBeUndefined()
  })
})
