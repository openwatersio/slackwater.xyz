import { describe, expect, it } from 'vitest'
import { loadMoved } from './catalogue'
import { locate } from './resolve'

describe('locate', () => {
  it('sends every former address to a live station or place in one hop', () => {
    const broken: string[] = []
    for (const [from] of loadMoved()) {
      const kind = from.startsWith('/tides/') ? 'tide' : 'current'
      const hit = locate(kind, from)
      if (hit?.page === 'station' || hit?.page === 'place') continue
      const target = hit?.page === 'redirect' ? locate(kind, hit.path)?.page : undefined
      if (target !== 'station' && target !== 'place') broken.push(`${from} -> ${hit?.page === 'redirect' ? hit.path : 'nothing'}`)
    }
    expect(broken).toEqual([])
  })
})
