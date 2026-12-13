import { describe, expect, it } from 'vitest'
import { buildSitemaps, STATIC_PATHS } from './sitemap'
import { EVENTS, eventPath } from './water-events'

describe('buildSitemaps', () => {
  const maps = buildSitemaps(['/compare/slackwater-vs-ayetides/', '/tides/', '/tides/us/wa/', '/currents/ca/'], (path) => (path === '/support/' ? '2026-09-01' : '2026-10-14'))

  it('keeps the static pages in their own urlset and indexes only that', () => {
    expect(Object.keys(maps).sort()).toEqual(['sitemap-static.xml', 'sitemap.xml'])
    expect(maps['sitemap.xml'].match(/<loc>[^<]*<\/loc>/g)).toEqual(['<loc>https://slackwater.xyz/sitemap-static.xml</loc>'])
  })

  it('lists no tide, current or /stations/ page, which live on openwaters.io', () => {
    expect(STATIC_PATHS).not.toContain('/stations/')
    expect(maps['sitemap-static.xml']).toContain('<loc>https://slackwater.xyz/compare/slackwater-vs-ayetides/</loc>')
    expect(maps['sitemap-static.xml']).not.toMatch(/<loc>https:\/\/slackwater\.xyz\/(?:tides|currents|stations)\//)
  })

  it('makes the root an index, not a urlset', () => {
    // A sitemapindex may only reference other sitemaps. Page URLs in it are
    // invalid and Search Console rejects the file outright.
    expect(maps['sitemap.xml']).toContain('<sitemapindex')
    expect(maps['sitemap.xml']).not.toContain('<urlset')
    expect(maps['sitemap-static.xml']).toContain('<loc>https://slackwater.xyz/support/</loc>')
    expect(maps['sitemap-static.xml']).toContain('<loc>https://slackwater.xyz/learn/slack-water/</loc>')
  })

  it('lists each shareable event', () => {
    for (const event of EVENTS) expect(maps['sitemap-static.xml']).toContain(`https://slackwater.xyz${eventPath(event)}`)
  })

  it('dates every URL with the lastmod it is given', () => {
    for (const xml of Object.values(maps)) {
      expect((xml.match(/<lastmod>/g) ?? []).length).toBe((xml.match(/<loc>/g) ?? []).length)
    }
    expect(maps['sitemap-static.xml']).toContain(
      '<url><loc>https://slackwater.xyz/support/</loc><lastmod>2026-09-01</lastmod></url>',
    )
  })

  it('dates each child sitemap in the index by its newest URL', () => {
    expect(maps['sitemap.xml']).toContain(
      '<sitemap><loc>https://slackwater.xyz/sitemap-static.xml</loc><lastmod>2026-10-14</lastmod></sitemap>',
    )
  })
})
