import homeLanguage from '#/lib/home-language.js?raw'
import { HeadContent, Scripts, createRootRoute, useLocation } from '@tanstack/react-router'
import { APP_STORE_ID } from '#/lib/links'
import { STATION_DIRECTORY } from '#/lib/moved-to-openwaters'
import { SiteFooter } from '#/components/SiteFooter'
import { translatedHomes } from '#/lib/languages'
import appCss from '../styles.css?url'

// Brand first: other iOS tide apps share the name, and the bare query must
// land here rather than on /support/.
export const SITE_TITLE = 'Slackwater — Free Offline Tide & Current App for iPhone'

/** Shared by the meta description, og:description and the JSON-LD. */
export const SITE_DESCRIPTION =
  'Free, open-source iPhone app for tides worldwide and currents in the US and Canada. Bundled stations work offline; Canadian stations need setup first.'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: SITE_TITLE },
      { name: 'theme-color', content: '#00121f' },
      { name: 'description', content: SITE_DESCRIPTION },
      // Safari on iOS shows the App Store banner, or Open when the app is installed.
      { name: 'apple-itunes-app', content: `app-id=${APP_STORE_ID}` },

      // Unfurl card. Child routes override og:title/og:description by
      // property; every route sets its own og:url next to its canonical.
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: 'Slackwater' },
      { property: 'og:title', content: SITE_TITLE },
      { property: 'og:description', content: SITE_DESCRIPTION },
      { property: 'og:image', content: 'https://slackwater.xyz/og.png' },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      {
        property: 'og:image:alt',
        content: 'Slackwater showing Friday Harbor at low tide under a full moon, with the tide curve below.',
      },
      // Twitter falls back to the og: tags for everything but the card type.
      { name: 'twitter:card', content: 'summary_large_image' },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'describedby', href: '/llms.txt' },
      // Cut from the app's icon-1024.png (slackwater-ios AppIcon.appiconset) with
      // sips. Regenerate from that file if the app icon ever changes.
      { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32.png' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
    ],
  }),
  shellComponent: function Document({ children }) {
    const path = useLocation({ select: (location) => location.pathname })
    const home = translatedHomes.find((item) => item.path === path || item.path === path + '/')
    return (
      <RootDocument home={path === '/'} locale={home?.locale}>
        {children}
      </RootDocument>
    )
  },
  // Give an unpublished station link a way onward through the directory.
  notFoundComponent: NotFound,
})

function NotFound() {
  return (
    <main className="mx-auto max-w-3xl px-5 pb-24 pt-10 sm:px-6 sm:pt-20">
      <h1 className="text-4xl font-semibold tracking-tight text-sw-paper sm:text-5xl">Not published</h1>
      <p className="mt-4 max-w-xl text-lg leading-snug text-sw-foam">
        There is no page here. If you followed a link to a station, that station isn't published. Browse the
        station directory on openwaters.io to find the ones that are.
      </p>
      <p className="mt-6">
        <a className="text-sw-leaf underline underline-offset-4" href="/">
          Slackwater — tides and currents
        </a>
      </p>
      <p className="mt-6 flex flex-wrap gap-4 text-sw-leaf underline underline-offset-4">
        <a href={STATION_DIRECTORY}>Station directory</a>
        <a href="/sitemap.xml">Sitemap</a>
        <a href="/llms.txt">Agent guidance</a>
        <a href="/support/">Support</a>
      </p>
    </main>
  )
}

export function RootDocument({
  children,
  home = false,
  locale = 'en',
}: {
  home?: boolean
  children: React.ReactNode
  locale?: string
}) {
  return (
    <html lang={locale}>
      <head>
        <HeadContent />
        {home ? (
          <script
            data-homes={JSON.stringify({
              en: '/',
              ...Object.fromEntries(translatedHomes.map(({ locale, path }) => [locale, path])),
            })}
            dangerouslySetInnerHTML={{ __html: homeLanguage }}
          />
        ) : (
          <script src="/js/script.js" defer data-domain="slackwater.xyz" data-api="/api/event" />
        )}
      </head>
      <body className="bg-sw-page text-sw-foam font-sans antialiased">
        {children}
        {locale === 'en' && <SiteFooter />}
        <Scripts />
      </body>
    </html>
  )
}
