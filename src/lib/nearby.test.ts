import { describe, expect, it } from 'vitest'
import { distanceNm } from './nearby'
import type { Station } from './station'

const at = (id: string, kind: Station['kind'], lat: number, lon: number): Station => ({
  id, kind, slug: id, name: id, path: `/${kind}s/us/${id}/`, latitude: lat, longitude: lon, timezone: 'UTC',
  source: 'bundled', constituents: [],
})

describe('distanceNm', () => {
  it('measures a known separation in nautical miles', () => {
    // One degree of latitude is 60 nautical miles by definition — if this drifts,
    // the unit label on every "Nearby" list is wrong.
    expect(distanceNm(at('a', 'tide', 0, 0), at('b', 'tide', 1, 0))).toBeCloseTo(60, 0)
  })
})
