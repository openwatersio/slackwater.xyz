/**
 * One request to DFO at a time, for the whole page.
 *
 * IWLS documents caps of 3 requests a second and 30 a minute, and the page has
 * more than one reason to ask: the opening predictions, the windows a CHS-only
 * strip loads beside them, and the gauge's live readings. Each sends its
 * requests through here, so no two are ever in flight together whichever
 * started first. A wait a caller wants before its request belongs outside the
 * queue, where it holds nobody else up.
 */
let last: Promise<unknown> = Promise.resolve()

/** Run `request` once every request queued before it has settled, whatever their outcome. */
export function enqueueDfo<T>(request: () => Promise<T>): Promise<T> {
  const next = last.then(request, request)
  last = next.catch(() => undefined)
  return next
}
