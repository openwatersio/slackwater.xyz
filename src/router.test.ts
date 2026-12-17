import { describe, expect, it } from 'vitest'
import { createMemoryHistory } from '@tanstack/react-router'

const { getRouter } = await import('./router')

/** What the Start handler reads to choose between a redirect and a status. */
async function serve(url: string) {
  const router = getRouter()
  router.update({ ...router.options, history: createMemoryHistory({ initialEntries: [url] }), isServer: true })
  await router.load()
  const result = router._serverResult!
  return result.type === 'redirect'
    ? { status: result.redirect.status, location: result.redirect.headers.get('Location') }
    : { status: result.status }
}

/**
 * `public/_redirects` sends `/tides/us/pa/x` to `/tides/us/pa/x/` with a 308
 * before the Worker sees it. Prerendered pages answer the slashed URL as a
 * static asset, so only paths without one reach the router. If the router
 * then canonicalises the slash away, it 307s back to `/x` and the two loop.
 */
describe('slashed paths the Worker answers', () => {
  it.each(['/tides/us/pa/nonexistent/', '/currents/zz/', '/nonexistent/'])('%s is a 404', async (url) => {
    expect(await serve(url)).toEqual({ status: 404 })
  })
})
