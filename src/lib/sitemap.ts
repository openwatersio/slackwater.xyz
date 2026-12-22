import { translatedHomes } from './languages'
import { KING_TIDE_PATHS } from './king-tide-regions'
import { movedToOpenWaters } from './moved-to-openwaters'
import { EVENTS, eventPath } from './water-events'

const ORIGIN = 'https://slackwater.xyz'
export const STATIC_PATHS = ['/', ...translatedHomes.map(({ path }) => path), '/about/', '/contact/', '/pricing/', '/support/', '/privacy/', '/accuracy/', '/opencpn/', '/boating/', '/kayak/', '/tide-pools/', '/learn/tides/', '/learn/slack-water/', ...KING_TIDE_PATHS, ...EVENTS.map(eventPath)]

/** A W3C date (YYYY-MM-DD) for a site path such as `/support/`. */
export type Lastmod = (path: string) => string

const urlset = (paths: string[], lastmod: Lastmod) =>
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  paths.map((p) => `  <url><loc>${ORIGIN}${p}</loc><lastmod>${lastmod(p)}</lastmod></url>\n`).join('') +
  '</urlset>\n'

/**
 * Two files: a <sitemapindex> may only contain <sitemap><loc> entries pointing
 * at other sitemaps, so the pages need their own urlset rather than being
 * tucked into the index — a urlset there is invalid and Search Console rejects
 * the whole file. Tide, current and /stations/ pages are openwaters.io's to
 * list now, so none is listed here.
 */
export function buildSitemaps(extraStatic: string[], lastmod: Lastmod): Record<string, string> {
  const children = {
    'sitemap-static.xml': [...STATIC_PATHS, ...extraStatic].filter((path) => !movedToOpenWaters(path)),
  }
  // ISO dates compare as strings, so the newest is the lexical maximum.
  const newest = (paths: string[]) => paths.map(lastmod).reduce((a, b) => (b > a ? b : a), '')

  return {
    ...Object.fromEntries(Object.entries(children).map(([f, paths]) => [f, urlset(paths, lastmod)])),
    'sitemap.xml':
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      Object.entries(children)
        .map(([f, paths]) => `  <sitemap><loc>${ORIGIN}/${f}</loc><lastmod>${newest(paths)}</lastmod></sitemap>\n`)
        .join('') +
      '</sitemapindex>\n',
  }
}
