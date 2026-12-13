import { movedToOpenWaters } from './moved-to-openwaters'

/**
 * A 308 from each page's unslashed spelling to its canonical one, for every
 * page but the home page. Tide, current and /stations/ addresses get no rule:
 * the Worker sends them to openwaters.io (`moved-to-openwaters.ts`), in one hop.
 *
 * Cloudflare allows 2,000 static rules in `_redirects`.
 */
export function buildRedirects(pages: string[]): string {
  const exact = [...new Set(pages.filter((path) => path !== '/' && !movedToOpenWaters(path)))].sort()
  if (exact.length > 2000) throw new Error('Canonical redirects exceed Cloudflare\'s 2,000 static rule limit')
  return exact.map((path) => `${path.slice(0, -1)} ${path} 308`).join('\n') + '\n'
}
