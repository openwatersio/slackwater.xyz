import { describe, expect, it } from 'vitest'
import { enqueueDfo } from './dfo-queue'

describe('enqueueDfo', () => {
  it('runs one request at a time, in the order they were queued', async () => {
    let inFlight = 0
    let most = 0
    const order: number[] = []
    const request = (n: number, ms: number) => async () => {
      most = Math.max(most, ++inFlight)
      await new Promise((done) => setTimeout(done, ms))
      order.push(n)
      inFlight--
      return n
    }
    const results = await Promise.all([enqueueDfo(request(1, 30)), enqueueDfo(request(2, 5)), enqueueDfo(request(3, 1))])
    expect(results).toEqual([1, 2, 3])
    expect(order).toEqual([1, 2, 3])
    expect(most).toBe(1)
  })

  it('carries on after a request fails, and hands the failure to its own caller only', async () => {
    const failed = enqueueDfo(async () => {
      throw new Error('refused')
    })
    const next = enqueueDfo(async () => 'answered')
    await expect(failed).rejects.toThrow('refused')
    await expect(next).resolves.toBe('answered')
  })
})
