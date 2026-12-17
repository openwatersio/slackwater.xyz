import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { loadCatalogue } from './catalogue'

const ASSETS = '.output/public/assets'

describe('client bundle', () => {
  const js = () => readdirSync(ASSETS).filter((f) => f.endsWith('.js'))

  it('ships no station catalogue', () => {
    if (!existsSync(ASSETS)) return expect.fail('run `npm run build` first')
    for (const f of js()) {
      const src = readFileSync(`${ASSETS}/${f}`, 'utf8')
      // Two stations that must never both appear in one client chunk: their
      // presence together means the catalogue was bundled rather than the one
      // station a page needs.
      const both = src.includes('Deception Pass (Narrows)') && src.includes('SEATTLE (Madison St.)')
      expect(both, `${f} contains more than one station`).toBe(false)
    }
  })

  it('ships no catalogue of gauges', () => {
    if (!existsSync(ASSETS)) return expect.fail('run `npm run build` first')
    // The catalogue names each station's gauge on the server, and a page is handed its own. Two of its
    // gauges in one client chunk means the catalogue's gauges followed it there.
    const ids = [...new Set(loadCatalogue().flatMap((s) => (s.source === 'bundled' && s.gauge ? [s.gauge] : [])))]
    expect(ids.length).toBeGreaterThan(1)
    for (const f of js()) {
      const src = readFileSync(`${ASSETS}/${f}`, 'utf8')
      expect(ids.filter((id) => src.includes(id)).length, `${f} contains a catalogue of gauges`).toBeLessThan(2)
    }
  })

  it('keeps any single chunk under a megabyte', () => {
    for (const f of js()) {
      expect(statSync(`${ASSETS}/${f}`).size, f).toBeLessThan(1_000_000)
    }
  })

  it('keeps the whole client payload small enough that a leak cannot hide', () => {
    // A two-name check misses leakage that was split across chunks or
    // transformed. Total size is the blunt instrument that does not.
    const total = js().reduce((n, f) => n + statSync(`${ASSETS}/${f}`).size, 0)
    expect(total).toBeLessThan(1_500_000)
  })

  it('has no client chunk reaching the catalogue module', () => {
    // The import graph, not the rendered strings: this catches a leak whose
    // station names were minified, split or otherwise made unsearchable.
    for (const f of js()) {
      const src = readFileSync(`${ASSETS}/${f}`, 'utf8')
      expect(src.includes('@slackwater/database'), f).toBe(false)
    }
  })
})

describe('Worker startup', () => {
  const SERVER = '.output/server'

  /** Every module the Worker evaluates before its first request: the static import graph from its entry. */
  const startupGraph = () => {
    const seen = new Set([resolve(SERVER, 'index.mjs')])
    for (const file of seen) {
      for (const [, spec] of readFileSync(file, 'utf8').matchAll(/(?:^|[;}\s])(?:import|export)\s*(?:[\w$*{}\s,]+from\s*)?["']([^"']+)["']/g)) {
        if (spec.startsWith('.')) seen.add(resolve(dirname(file), spec))
      }
    }
    return [...seen].map((f) => relative(SERVER, f))
  }

  it('decodes no station database at module load', () => {
    // The database decodes every station when its module is evaluated, and
    // Cloudflare rejects an upload whose startup passes its CPU limit (#242).
    // Only a dynamic import (a server function's handler) may reach it. A
    // static one did through `links.ts`, which wanted only the version string
    // and got the whole decoder, because the bundler ships the package's
    // package.json in the same chunk.
    const graph = startupGraph()
    expect(graph.length, 'the entry imports nothing').toBeGreaterThan(1)
    expect(graph.filter((f) => f.includes('@slackwater/database') || f.includes('catalogue'))).toEqual([])
  })
})
