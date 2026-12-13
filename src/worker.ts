import cloudflare from '#cloudflare-handler'
import { agentResponse } from './lib/agent-response'
import { openWatersRedirect } from './lib/moved-to-openwaters'

interface Env {
  ASSETS?: { fetch: (request: Request) => Promise<Response> }
  /** Set only on the build's prerender server, which still renders the station pages (vite.config.ts). */
  PRERENDERING?: string
}

export default {
  ...cloudflare,
  async fetch(request: Request, env: Env, context: unknown) {
    // Before negotiation and before the prerendered station pages, which ship until their routes are trimmed.
    const moved = env.PRERENDERING ? undefined : await openWatersRedirect(request)
    if (moved) return moved
    return agentResponse(
      request,
      (retry = request) => cloudflare.fetch(retry, env, context),
      env.ASSETS && ((file = request) => env.ASSETS!.fetch(file)),
    )
  },
}
