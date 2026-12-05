import { LIVE_FRESH_MS } from '@slackwater/react'
import { describe, expect, it } from 'vitest'
import { LIVE_FIRST_HOURS, LIVE_MAX_HOURS, LIVE_REFRESH_MS, nextLiveAsk } from './live-plan'

const H = 3_600_000
const M = 60_000
const NOW = new Date('2026-12-01T06:00:00Z')
const ago = (ms: number) => new Date(NOW.getTime() - ms)
/** A merged port's strip: predictions four days back and a week ahead. */
const WIDE = { from: ago(96 * H), to: new Date(NOW.getTime() + 180 * H) }

describe('nextLiveAsk', () => {
  it('first asks for the hours behind now that fill the opening view, at five minutes', () => {
    expect(nextLiveAsk(NOW, WIDE)).toEqual({ from: ago(LIVE_FIRST_HOURS * H), to: NOW, resolution: 'FIVE_MINUTES' })
    expect(LIVE_FIRST_HOURS).toBe(12)
  })

  it('asks first only for hours the strip has predictions for', () => {
    const covered = { from: ago(6 * H), to: new Date(NOW.getTime() + 18 * H) }
    expect(nextLiveAsk(NOW, covered)).toEqual({ from: ago(6 * H), to: NOW, resolution: 'FIVE_MINUTES' })
  })

  it('then fills back to two days at fifteen minutes', () => {
    const have = { from: ago(12 * H), to: NOW, fetchedAt: NOW }
    expect(nextLiveAsk(NOW, WIDE, have)).toEqual({ from: ago(LIVE_MAX_HOURS * H), to: ago(12 * H), resolution: 'FIFTEEN_MINUTES' })
    expect(LIVE_MAX_HOURS).toBe(48)
  })

  it('fills back only as far as the predictions reach, and again when they reach further', () => {
    const have = { from: ago(6 * H), to: NOW, fetchedAt: NOW }
    const short = { from: ago(6 * H), to: WIDE.to }
    expect(nextLiveAsk(NOW, short, have)).toBeUndefined()
    const longer = { from: ago(30 * H), to: WIDE.to }
    expect(nextLiveAsk(NOW, longer, have)).toEqual({ from: ago(30 * H), to: ago(6 * H), resolution: 'FIFTEEN_MINUTES' })
  })

  it('never asks further back than two days, however far the strip reaches', () => {
    const have = { from: ago(48 * H), to: NOW, fetchedAt: NOW }
    expect(nextLiveAsk(NOW, WIDE, have)).toBeUndefined()
  })

  it('asks for the newest hour again once the last answer is ten minutes old', () => {
    const have = (age: number) => ({ from: ago(48 * H + age), to: ago(age), fetchedAt: ago(age) })
    expect(nextLiveAsk(NOW, WIDE, have(LIVE_REFRESH_MS - M))).toBeUndefined()
    expect(nextLiveAsk(NOW, WIDE, have(LIVE_REFRESH_MS))).toEqual({ from: ago(H), to: NOW, resolution: 'FIVE_MINUTES' })
    expect(LIVE_REFRESH_MS).toBe(10 * M)
  })

  it('refreshes before it fills back, so the newest water comes first', () => {
    const have = { from: ago(12 * H + 11 * M), to: ago(11 * M), fetchedAt: ago(11 * M) }
    expect(nextLiveAsk(NOW, WIDE, have)?.to).toEqual(NOW)
  })

  it('reaches back to its last answer after a long absence, so no hole is left behind', () => {
    const have = { from: ago(40 * H), to: ago(5 * H), fetchedAt: ago(5 * H) }
    expect(nextLiveAsk(NOW, WIDE, have)).toEqual({ from: ago(5 * H), to: NOW, resolution: 'FIVE_MINUTES' })
  })

  it('never reaches back past two days, even after an absence longer than that', () => {
    const have = { from: ago(100 * H), to: ago(62 * H), fetchedAt: ago(62 * H) }
    expect(nextLiveAsk(NOW, WIDE, have)).toEqual({ from: ago(LIVE_MAX_HOURS * H), to: NOW, resolution: 'FIVE_MINUTES' })
  })

  it('looks back over what it asked before, for a source whose readings arrive late', () => {
    const overlap = H
    // An ordinary refresh already reaches an hour back; with an hour's overlap it reaches back past its last answer.
    const fresh = { from: ago(48 * H), to: ago(10 * M), fetchedAt: ago(10 * M) }
    expect(nextLiveAsk(NOW, WIDE, fresh, overlap)!.from).toEqual(ago(H + 10 * M))
    // After three hours away it asks from an hour before its last answer, not from the answer itself.
    const away = { from: ago(40 * H), to: ago(3 * H), fetchedAt: ago(3 * H) }
    expect(nextLiveAsk(NOW, WIDE, away, overlap)!.from).toEqual(ago(4 * H))
    expect(nextLiveAsk(NOW, WIDE, away)!.from).toEqual(ago(3 * H))
  })

  it('asks nothing when the strip does not hold now', () => {
    expect(nextLiveAsk(NOW, { from: ago(96 * H), to: ago(24 * H) })).toBeUndefined()
    expect(nextLiveAsk(NOW, { from: new Date(NOW.getTime() + H), to: new Date(NOW.getTime() + 24 * H) })).toBeUndefined()
  })

  it('asks only at resolutions the strip joins into one line', () => {
    // The strip breaks its live line at any hole longer than this, so a coarser ask would draw as dots of nothing.
    const minutes = { FIVE_MINUTES: 5, FIFTEEN_MINUTES: 15 }
    const have = { from: new Date(NOW.getTime() - 12 * H), to: NOW, fetchedAt: NOW }
    for (const ask of [nextLiveAsk(NOW, WIDE)!, nextLiveAsk(NOW, WIDE, have)!]) {
      expect(minutes[ask.resolution] * M).toBeLessThan(LIVE_FRESH_MS)
    }
  })
})
