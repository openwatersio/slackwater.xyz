import { runInNewContext } from 'node:vm'
import { languageChoice } from '../components/LanguageMenu'
import homeLanguage from './home-language.js?raw'
import { readFileSync, statSync } from 'node:fs'
import { expect, it } from 'vitest'
import { homePath, LANGUAGES } from './languages'
import { MARKDOWN_TWINS } from './agent-mode'
import { landing, landingMarkdown } from './landing'

function choose(languages: string[], saved?: string, suffix = '') {
  const paths = Object.fromEntries(LANGUAGES.map(([code]) => [code, homePath(code)]))
  let destination = new URL('https://slackwater.xyz/' + suffix)
  let analytics = false
  runInNewContext(homeLanguage, {
    URL,
    document: {
      currentScript: { dataset: { homes: JSON.stringify(paths) } },
      addEventListener: (event: string, callback: () => void) => {
        expect(event).toBe('DOMContentLoaded')
        callback()
      },
      createElement: (tag: string) => {
        expect(tag).toBe('script')
        return { dataset: {} }
      },
      head: {
        append: (script: unknown) => {
          expect(script).toEqual({ src: '/js/script.js', dataset: { domain: 'slackwater.xyz', api: '/api/event' } })
          analytics = true
        },
      },
    },
    location: {
      href: destination.href,
      replace: (url: URL) => {
        destination = url
      },
    },
    localStorage: { getItem: () => saved },
    navigator: { languages, language: languages[0] },
  })
  return { destination, analytics }
}

function preferredLocale(languages: string[]) {
  return LANGUAGES.find(([code]) => homePath(code) === choose(languages).destination.pathname)?.[0]
}

it('only counts the destination and preserves query and fragment', () => {
  const visit = choose(['de'], 'fr-CA', '?ref=station#app-facts')
  expect(visit.destination.href).toBe('https://slackwater.xyz/lang/fr-CA/?ref=station#app-facts')
  expect(visit.analytics).toBe(false)
  expect(choose(['de'], 'en').analytics).toBe(true)
  expect(choose(['de'], 'fr-CA', languageChoice('en').href.slice(1)).analytics).toBe(true)
  expect(choose(['de'], 'invalid').destination.pathname).toBe('/lang/de/')
  expect(output('/index.html')).toContain(homeLanguage.trim())
  expect(output('/privacy.md')).toContain('slackwater.language')
})

it('follows browser preference order, including regions and explicit scripts', () => {
  for (const [locale] of LANGUAGES) expect(preferredLocale([locale])).toBe(locale)
  expect(preferredLocale(['bad_tag', 'pl', 'fr-FR', 'en'])).toBe('fr-CA')
  expect(preferredLocale(['en-GB', 'de'])).toBe('en')
  expect(preferredLocale(['es-MX'])).toBe('es-ES')
  expect(preferredLocale(['no-NO'])).toBe('nb')
  expect(preferredLocale(['pt'])).toBe('pt-BR')
  expect(preferredLocale(['pt-AO'])).toBe('pt-PT')
  expect(preferredLocale(['zh-TW'])).toBe('zh-Hant')
  expect(preferredLocale(['zh-HK'])).toBe('zh-Hant')
  expect(preferredLocale(['zh-Hans-HK'])).toBe('zh-Hans')
  expect(preferredLocale(['zh-CN'])).toBe('zh-Hans')
  expect(preferredLocale(['pl'])).toBe('en')
  expect(preferredLocale([])).toBe('en')
})

const output = (path: string) => readFileSync('.output/public' + path, 'utf8')

for (const [locale] of LANGUAGES) {
  it(`publishes discoverable HTML and Markdown for ${locale}`, async () => {
    const path = homePath(locale)
    const html = output(path + 'index.html')
    expect(html).toContain(`<html lang="${locale}">`)
    expect(html).toContain(`rel="canonical" href="https://slackwater.xyz${path}"`)
    expect(output('/sitemap-static.xml')).toContain(`<loc>https://slackwater.xyz${path}</loc>`)
    for (const [code] of LANGUAGES) {
      expect(html).toContain(
        `rel="alternate" hrefLang="${code}" href="https://slackwater.xyz${homePath(code)}"`,
      )
    }
    expect(html).toContain('hrefLang="x-default"')
    if (locale === 'en') return
    const page = (await landing(locale))!
    expect(MARKDOWN_TWINS).toContainEqual([path, page.markdown])
    expect(html).toContain(`type="text/markdown" href="${page.markdown}"`)
    expect(output(page.markdown)).toBe(landingMarkdown(page))
    expect(html).toContain(page.t.title)
    expect(html).toContain(`<strong>${page.t.warning}</strong>`)
    expect(html).toContain('src="/js/script.js" defer="" data-domain="slackwater.xyz" data-api="/api/event"')
    expect(html.split('id="app-facts"')[1]).toContain(page.t.offline)
    expect(page.t.accuracy).not.toContain('2026')
    expect(output('/accuracy.md')).toContain('June 1–3, 2026')
    expect(output('/accuracy.md')).toContain('July 15–17, 2026')
    expect(html).toContain('2026-06-01 – 2026-06-03')
    expect(html).toContain('2026-07-15 – 2026-07-17')
    expect(Object.keys(page.t).sort()).toEqual(Object.keys((await landing('fr-CA'))!.t).sort())
    for (const [, , url] of page.reviews) expect(output('/index.html')).toContain(url)
    for (const n of [7.9, 3.5, 9.7, 0.055]) {
      expect(output('/accuracy.md')).toContain(String(n))
      expect(output(page.markdown)).toContain(new Intl.NumberFormat(locale).format(n))
    }
    for (const section of page.sections) {
      expect(statSync('.output/public/shots/' + section.shot + '.webp').size).toBeGreaterThan(0)
      expect(html).toContain(section.title)
    }
  })
}
