import { describe, expect, it } from 'vitest'
import { chsStations, curatedBySlug } from './registry'
import { nearestStation } from './iwls'
import fixture from './__fixtures__/iwls.json' with { type: 'json' }

describe('curatedBySlug', () => {
  it('carries the curated name and region for a registry station', () => {
    const entry = curatedBySlug('current').get('boundary-pass')
    expect(entry?.name).toBe('Boundary Pass')
    expect(entry?.region).toBe('Saturna & Patos Islands')
  })

  it('keys by slug, so a provider row and its registry twin agree', () => {
    // noaa-boundary-pass (curated) and noaa/PUG1717 (provider) are one
    // station 1.5 m apart, merged onto one route in the database.
    expect(curatedBySlug('current').has('boundary-pass')).toBe(true)
  })
})

describe('chsStations for the current gates', () => {
  it('yields every CHS current gate the database publishes', () => {
    const gates = chsStations('current')
    expect(gates.length).toBe(24)
    expect(gates.every((g) => g.source === 'chs')).toBe(true)
  })

  it('publishes Arran Rapids as a fetchable CHS identity', () => {
    const arran = chsStations('current').find((g) => g.slug === 'arran-rapids')
    expect(arran?.name).toBe('Arran Rapids')
    expect(arran?.path).toBe('/currents/ca/bc/arran-rapids/')
    expect(arran?.derived).toBeUndefined()
    if (arran?.legacyId) expect(arran).toMatchObject({ id: 'chs/08064', chsCode: '08064' })
  })

  it('resolves Arran to its own CHS station and refuses neighbouring water if it disappears', () => {
    const arran = chsStations('current').find((g) => g.slug === 'arran-rapids')!
    const own = fixture.stations.find((s) => s.officialName === 'Arran Rapids')!
    expect(own).toBeDefined()
    expect(nearestStation(fixture.stations, arran.latitude, arran.longitude)?.id).toBe(own.id)
    expect(nearestStation(fixture.stations.filter((s) => s.id !== own.id), arran.latitude, arran.longitude)).toBeUndefined()
  })

  it('names Dodd Narrows, the flagship gate', () => {
    const dodd = chsStations('current').find((g) => g.slug === 'dodd-narrows')
    expect(dodd?.name).toBe('Dodd Narrows')
    expect(dodd?.slug).toBe('dodd-narrows')
    expect(dodd?.region).toBe('Northumberland Channel')
    expect(dodd?.timezone).toBe('America/Vancouver')
  })

  it('takes a gate\'s zone from the database, which places the offshore ones', () => {
    // Juan de Fuca East and Port Renfrew sit far enough off the coastline
    // that a coordinate lookup files them under an ocean zone. The database
    // says Vancouver, which is what a mariner there keeps their watch in.
    const gates = chsStations('current')
    expect(gates.find((g) => g.slug === 'juan-de-fuca-east')?.timezone).toBe('America/Vancouver')
    expect(chsStations('tide').find((g) => g.slug === 'port-renfrew')?.timezone).toBe('America/Vancouver')
  })
})

describe('chsStations and the derived gate', () => {
  const gates = chsStations('current')

  it('marks the one gate with no CHS current station of its own', () => {
    // Malibu Rapids is derived: slack is Point Atkinson's high and low water
    // plus a fixed lag. Its position resolves to Sechelt Rapids 47 km away
    // down another inlet, so without this flag its page would either offer a
    // button that fails or, far worse, draw a real curve for the wrong water.
    const derived = gates.filter((g) => g.derived).map((g) => g.legacyId ?? g.id)
    expect(derived).toEqual(['chs-malibu-rapids'])
  })

  it('leaves every fetchable gate unflagged', () => {
    // The other 23 all serve wcsp1 at their own published position, worst
    // match 0.17 km. A flag creeping onto one of them silently removes its
    // curve, and the page would still render and still look finished.
    expect(gates.find((g) => g.slug === 'dodd-narrows')?.derived).toBeUndefined()
    expect(gates.filter((g) => !g.derived)).toHaveLength(23)
  })
})
