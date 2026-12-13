import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildRedirects } from './redirects'

describe('static page redirects', () => {
  it('redirects exact pages permanently without a catch-all', () => {
    const rules = buildRedirects(['/', '/support/', '/king-tides/washington/'])
    expect(rules).toContain('/support /support/ 308')
    expect(rules).toContain('/king-tides/washington /king-tides/washington/ 308')
    expect(rules).not.toContain('/*')
    expect(rules).not.toContain('/ / 308')
  })

  it("stays within Cloudflare's static rule limit", () => {
    expect(() => buildRedirects(Array.from({ length: 2001 }, (_, i) => `/p${i}/`))).toThrow('2,000')
  })

  it('leaves tide, current and /stations/ addresses to the Worker', () => {
    const rules = buildRedirects(['/support/', '/stations/', '/tides/', '/tides/us/wa/', '/currents/ca/'])
    expect(rules).toBe('/support /support/ 308\n')
  })

  it('ships no rule for a tide, current or /stations/ address', () => {
    // These addresses are the Worker's alone: a rule here could only add a hop
    // before the openwaters.io redirect, or a different answer from it.
    const built = readFileSync(new URL('../../public/_redirects', import.meta.url), 'utf8').split('\n')
    expect(built.filter((line) => /^\/(?:tides|currents|stations)(?:[/ ]|$)/.test(line))).toEqual([])
  })
})
