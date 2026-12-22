import { createFileRoute } from '@tanstack/react-router'
import { landing, landingMarkdown } from '#/lib/landing'
import { markdownResponse } from '#/lib/markdown-twins'

export const Route = createFileRoute('/lang/{$locale}.md')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const page = await landing(params.locale)
        return page ? markdownResponse(landingMarkdown(page)) : new Response('Not found', { status: 404 })
      },
    },
  },
})
