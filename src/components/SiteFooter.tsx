import type LandingCopy from '../content/landing/fr-CA.json'
import { APP_STORE_REVIEW } from '../lib/links'
import { STATION_DIRECTORY } from '../lib/moved-to-openwaters'

const SOURCE = 'https://github.com/openwatersio/slackwater-ios'
const COMPARE_ALL = '/compare/best-tide-and-current-apps-iphone/'

export function SiteFooter({ t }: { t?: typeof LandingCopy }) {
  return (
    <footer className="mx-auto max-w-5xl px-5 pb-12 text-sm text-sw-steel sm:px-6 print:hidden">
      <div className="border-t border-white/10 pt-6">
        <p className="leading-relaxed">
          {t ? (
            <strong>{t.warning}</strong>
          ) : (
            <>
              Predictions are not observations — conditions vary with weather and river flow.{' '}
              <strong className="font-semibold text-sw-foam">Not for navigation.</strong>
            </>
          )}
        </p>
        <nav
          aria-label={t?.footerLabel ?? 'Footer'}
          className="mt-8 grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 sm:gap-x-8 lg:grid-cols-5 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:py-2 [&_a]:text-sw-foam [&_a]:underline [&_a]:decoration-sw-steel/50 [&_a]:underline-offset-4 [&_a:hover]:text-sw-paper [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-4 [&_a:focus-visible]:outline-sw-leaf"
        >
          {[
            {
              title: t?.explore ?? 'Explore',
              links: [
                [t?.station ?? 'Stations', STATION_DIRECTORY],
                [t?.king ?? 'King tide dates', '/king-tides/'],
                [t?.tides ?? 'How tides work', '/learn/tides/'],
                [t?.slack ?? 'What is slack water?', '/learn/slack-water/'],
              ],
            },
            {
              title: t?.app ?? 'The app',
              links: [
                [t?.pricing ?? 'Pricing', '/pricing/'],
                [t?.boating ?? 'For boaters', '/boating/'],
                [t?.pools ?? 'For tide pools', '/tide-pools/'],
                [t?.paddling ?? 'For sea kayakers', '/kayak/'],
                [t?.about ?? 'About Slackwater', '/about/'],
              ],
            },
            {
              // The apps people search for by name; the roundup links every comparison.
              title: t?.compare ?? 'Compare',
              links: [
                [t ? 'Tide Alert (NOAA)' : 'vs Tide Alert (NOAA)', '/compare/slackwater-vs-tide-alert/'],
                [t ? 'AyeTides' : 'vs AyeTides', '/compare/slackwater-vs-ayetides/'],
                [t ? 'Tides Near Me' : 'vs Tides Near Me', '/alternatives/tides-near-me/'],
                [t ? 'Tide Guide' : 'vs Tide Guide', '/alternatives/tide-guide/'],
                [t ? 'Actual Currents' : 'vs Actual Currents', '/compare/slackwater-vs-actual-currents/'],
                [t?.comparisons ?? 'View all comparisons →', COMPARE_ALL],
              ],
            },
            {
              title: t?.help ?? 'Help',
              links: [
                [t?.help ?? 'Support', '/support/'],
                [t?.contact ?? 'Contact', '/contact/'],
                [t?.privacy ?? 'Privacy policy', '/privacy/'],
              ],
            },
            {
              title: t?.tools ?? 'Tools & code',
              links: [
                [t ? 'OpenCPN' : 'OpenCPN database', '/opencpn/'],
                [t?.source ?? 'Source code', SOURCE],
                [t?.docs ?? 'Developer docs', 'https://openwaters.io/tides/slackwater/'],
              ],
            },
          ].map(({ title, links }) => (
            <section key={title}>
              <h2 className="mb-2 text-base font-semibold text-sw-paper">{title}</h2>
              <ul>
                {links.map(([label, href]) => (
                  <li key={href}>
                    <a href={href}>{label}</a>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </nav>
        <p className="mt-8 border-t border-white/10 pt-6">
          {!t && 'Has Slackwater helped you? '}
          <a href={APP_STORE_REVIEW} className="underline underline-offset-4 hover:text-sw-foam">
            {t?.rate ?? 'Rate it on the App Store'}
          </a>{' '}
          {t ? '· ' : 'or see '}
          <a href="/support/#help" className="underline underline-offset-4 hover:text-sw-foam">
            {t?.contribute ?? 'other ways to help'}
          </a>
          .
        </p>
        <p className="mt-4">
          {!t && 'Built by '}
          <a href="https://openwaters.io" className="underline underline-offset-4 hover:text-sw-foam">
            Open Waters
          </a>
          .
        </p>
      </div>
    </footer>
  )
}
