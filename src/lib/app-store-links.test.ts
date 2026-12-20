import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { AGENT_VIEW } from './agent-mode'
import { APP_STORE, APP_STORE_PLACEMENTS, APP_STORE_PROVIDER_TOKEN, appStoreLink, type AppStorePlacement } from './links'

const SRC = join(__dirname, '..')
const CONTENT = join(SRC, 'content')

function files(dir: string, pattern: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return files(path, pattern)
    return pattern.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : []
  })
}

const rel = (file: string, base: string) => relative(base, file).split(sep).join('/')

// The placement each Markdown page's download links must carry; `null` means no link to Slackwater's listing.
function placementFor(name: string): AppStorePlacement | null {
  if (name.startsWith('compare/')) return 'compare'
  if (name === 'home.md') return 'home'
  if (['tide-pools.md', 'kayak.md', 'boating.md'].includes(name)) return 'guides'
  if (['support.md', 'pricing.md', 'about.md'].includes(name)) return 'support'
  return null
}

// Any storefront's listing for the app, whatever its slug, with its query. `&amp;` is decoded before parsing.
const LISTING = /https:\/\/apps\.apple\.com\/(?:[a-z]{2}\/)?app\/(?:[^/\s"'`)<]+\/)?id6813654837\/?(?:\?[^\s"'`)<]*)?/g
const listings = (text: string) => [...text.matchAll(LISTING)].map((m) => m[0].replace(/&amp;/g, '&'))
const isReviewLink = (url: URL) => url.searchParams.get('action') === 'write-review' || url.searchParams.get('see-all') === 'reviews'

describe('App Store links', () => {
  it("names a campaign for each placement within App Store Connect's 30 characters", () => {
    for (const placement of APP_STORE_PLACEMENTS) {
      const url = new URL(appStoreLink(placement))
      expect(`${url.origin}${url.pathname}`).toBe(APP_STORE)
      expect(url.searchParams.getAll('pt')).toEqual([APP_STORE_PROVIDER_TOKEN])
      expect(url.searchParams.getAll('ct')).toEqual([`slackwater-xyz-${placement}`])
      expect(url.searchParams.get('ct')).toMatch(/^[a-z0-9-]{1,30}$/)
    }
  })

  it('gives each Markdown page the download link of its own placement, and no other', () => {
    for (const file of files(CONTENT, /\.md$/)) {
      const name = rel(file, CONTENT)
      const placement = placementFor(name)
      const links = listings(readFileSync(file, 'utf8')).filter((l) => !isReviewLink(new URL(l)))
      if (!placement) {
        expect(links, `${name} has an unexpected App Store link; give it a placement in placementFor`).toEqual([])
        continue
      }
      // A storefront citation may follow, but each page needs the call to action itself.
      expect(links, `${name} lacks its App Store link`).toContain(appStoreLink(placement))
      for (const link of links) {
        const url = new URL(link)
        expect(link, name).toBe(`${url.origin}${url.pathname}?pt=${APP_STORE_PROVIDER_TOKEN}&ct=slackwater-xyz-${placement}`)
      }
    }
  })

  it('leaves the review sheet and the reviews list untagged', () => {
    for (const file of files(SRC, /\.(md|tsx?)$/)) {
      for (const link of listings(readFileSync(file, 'utf8'))) {
        const url = new URL(link)
        if (isReviewLink(url)) expect(url.searchParams.has('ct') || url.searchParams.has('pt'), `${rel(file, SRC)}: ${link}`).toBe(false)
      }
    }
  })

  it('writes no listing address into a component or module outside links.ts', () => {
    for (const file of files(SRC, /\.tsx?$/)) {
      const name = rel(file, SRC)
      if (name === 'lib/links.ts') continue
      const source = readFileSync(file, 'utf8')
      // A reader follows `appStoreLink`; the bare listing is for structured data only, in the home page's JSON-LD.
      expect(listings(source).filter((l) => !isReviewLink(new URL(l))), name).toEqual([])
      if (name !== 'routes/index.tsx') expect(source, name).not.toMatch(/href=\{APP_STORE\}/)
    }
    expect(readFileSync(join(SRC, 'routes/index.tsx'), 'utf8')).not.toMatch(/href=\{APP_STORE\}/)
  })

  it("tags the agent view's install link", () => {
    expect(AGENT_VIEW.app.install).toBe(appStoreLink('agents'))
  })
})
