import { APP_STORE_REVIEW } from '../lib/links'

const SOURCE = 'https://github.com/openwatersio/slackwater-ios'
const COMPARE_ALL = '/compare/best-tide-and-current-apps-iphone/'

export function SiteFooter() {
  return (
    <footer className="mx-auto max-w-5xl px-5 pb-12 text-sm text-sw-steel sm:px-6 print:hidden">
      <div className="border-t border-white/10 pt-6">
        <p className="leading-relaxed">
          Predictions are not observations — conditions vary with weather and river flow.{' '}
          <strong className="font-semibold text-sw-foam">Not for navigation.</strong>
        </p>
        <nav aria-label="Footer" className="mt-8 grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3 sm:gap-x-8 lg:grid-cols-5 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:py-2 [&_a]:text-sw-foam [&_a]:underline [&_a]:decoration-sw-steel/50 [&_a]:underline-offset-4 [&_a:hover]:text-sw-paper [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-4 [&_a:focus-visible]:outline-sw-leaf">
          {[
            {
              title: 'Explore',
              links: [
                ['Stations', '/stations/'],
                ['King tide dates', '/king-tides/'],
                ['How tides work', '/learn/tides/'],
                ['What is slack water?', '/learn/slack-water/'],
              ],
            },
            {
              title: 'The app',
              links: [
                ['Pricing', '/pricing/'],
                ['For boaters', '/boating/'],
                ['For tide pools', '/tide-pools/'],
                ['For sea kayakers', '/kayak/'],
                ['About Slackwater', '/about/'],
              ],
            },
            {
              // The apps people search for by name; the roundup links every comparison.
              title: 'Compare',
              links: [
                ['vs Tide Alert (NOAA)', '/compare/slackwater-vs-tide-alert/'],
                ['vs AyeTides', '/compare/slackwater-vs-ayetides/'],
                ['vs Tides Near Me', '/alternatives/tides-near-me/'],
                ['vs Tide Guide', '/alternatives/tide-guide/'],
                ['vs Actual Currents', '/compare/slackwater-vs-actual-currents/'],
                ['View all comparisons →', COMPARE_ALL],
              ],
            },
            {
              title: 'Help',
              links: [
                ['Support', '/support/'],
                ['Contact', '/contact/'],
                ['Privacy policy', '/privacy/'],
              ],
            },
            {
              title: 'Tools & code',
              links: [
                ['OpenCPN database', '/opencpn/'],
                ['Source code', SOURCE],
                ['Developer docs', 'https://openwaters.io/tides/slackwater/'],
              ],
            },
          ].map(({ title, links }) => (
            <section key={title}>
              <h2 className="mb-2 text-base font-semibold text-sw-paper">{title}</h2>
              <ul>
                {links.map(([label, href]) => (
                  <li key={href}>
                    <a href={href}>
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </nav>
        <p className="mt-8 border-t border-white/10 pt-6">
          Has Slackwater helped you?{' '}
          <a href={APP_STORE_REVIEW} className="underline underline-offset-4 hover:text-sw-foam">
            Rate it on the App Store
          </a>{' '}
          or see{' '}
          <a href="/support/#help" className="underline underline-offset-4 hover:text-sw-foam">
            other ways to help
          </a>
          .
        </p>
        <p className="mt-4">
          Built by{' '}
          <a href="https://openwaters.io" className="underline underline-offset-4 hover:text-sw-foam">
            Open Waters
          </a>
          .
        </p>
        <a
          href="https://programmerneeds.com/tools/slackwater?utm_source=maker-site&utm_medium=badge&utm_campaign=slackwater"
          target="_blank"
          rel="nofollow noopener"
          className="mt-6 inline-block"
        >
          <img
            src="https://programmerneeds.com/api/badge/slackwater?v=10"
            alt="Find Slackwater on ProgrammerNeeds"
            width="220"
            height="54"
            loading="lazy"
          />
        </a>
      </div>
    </footer>
  )
}
