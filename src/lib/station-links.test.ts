import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

/*
 * Station pages are published on openwaters.io. The pages that stay here link
 * to them there directly, so a reader or an agent takes no redirect hop. The
 * station routes still build until they are trimmed, so their directories are
 * skipped: they are not pages that stay.
 */

const ROOT = '.output/public'
const MOVED = new Set(['tides', 'currents', 'stations', 'og'])
const MOVED_FILES = new Set(['stations.md', 'stations.json'])

/** Every page, Markdown twin and text file the site keeps, as paths under the build output. */
function kept(dir = ''): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return MOVED.has(path) || path === 'assets' || path === 'shots' ? [] : kept(path)
    if (MOVED_FILES.has(path)) return []
    return /\.(html|md|txt)$/.test(entry.name) ? [path] : []
  })
}

// A root-relative or slackwater.xyz address under /tides, /currents or /stations,
// in an href, a Markdown link or a bare URL.
const STATION_LINK = /(?:href="|\]\(|\s|<)(?:https:\/\/slackwater\.xyz)?\/(?:tides|currents|stations)(?:[/.?#"> )]|$)/g

it('links no tide, current or station address on this site from a page that stays', () => {
  expect(existsSync(ROOT), 'run npm run build first').toBe(true)
  const files = kept()
  expect(files).toContain('index.html')
  expect(files).toContain('llms.txt')
  expect(files.some((f) => f.startsWith('king-tides/'))).toBe(true)
  expect(files.some((f) => f.startsWith('water-events/'))).toBe(true)
  expect(files.some((f) => f.startsWith('compare/'))).toBe(true)

  const found: string[] = []
  for (const file of files) {
    const text = readFileSync(join(ROOT, file), 'utf8')
    for (const m of text.matchAll(STATION_LINK)) found.push(`${file}: ${m[0].trim()}`)
  }
  expect(found).toEqual([])
})

it('points the stations link at the openwaters.io directory', () => {
  const home = readFileSync(join(ROOT, 'index.html'), 'utf8')
  expect(home).toContain('href="https://openwaters.io/tides/en/"')
  expect(readFileSync(join(ROOT, 'llms.txt'), 'utf8')).toContain('https://openwaters.io/tides/_app/stations.json')
})
