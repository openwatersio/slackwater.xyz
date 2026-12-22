import { SiteFooter } from '#/components/SiteFooter'
import { languageLinks } from '#/lib/language-links'
import { createFileRoute, notFound } from '@tanstack/react-router'
import { LanguageMenu } from '#/components/LanguageMenu'
import { landing } from '#/lib/landing'
import { ANDROID_TESTERS, APP_STORE, appStoreLink, ORIGIN } from '#/lib/links'

export const Route = createFileRoute('/lang/$locale')({
  loader: async ({ params }) => {
    const page = await landing(params.locale)
    if (!page) throw notFound()
    return page
  },
  head: ({ loaderData }) => {
    if (!loaderData) return {}
    const { t, locale, path, markdown } = loaderData
    const title = 'Slackwater — ' + t.title
    const url = ORIGIN + path
    return {
      links: [
        ...languageLinks,
        { rel: 'canonical', href: url },
        { rel: 'alternate', type: 'text/markdown', href: markdown },
      ],
      meta: [
        { title },
        { name: 'description', content: t.description },
        { property: 'og:title', content: title },
        { property: 'og:description', content: t.description },
        { property: 'og:url', content: url },
        { property: 'og:image:alt', content: `Friday Harbor · ${t.curve}` },
        {
          'script:ld+json': {
            '@context': 'https://schema.org',
            '@type': 'MobileApplication',
            name: 'Slackwater',
            url,
            inLanguage: locale,
            description: t.description,
            installUrl: APP_STORE,
            applicationCategory: 'UtilitiesApplication',
            operatingSystem: 'iOS, iPadOS, watchOS',
            offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          },
        },
      ],
    }
  },
  component: LocalHome,
})

function Links({ items }: { items: string[][] }) {
  return (
    <div className="mt-5 flex flex-wrap gap-x-5 gap-y-3">
      {items.map(([label, href]) => (
        <a key={href} href={href} className="underline underline-offset-4 hover:text-sw-leaf">
          {label}
        </a>
      ))}
    </div>
  )
}

function LocalHome() {
  const { t, locale, requirements, reviews, activities, sections, questions, markdown } =
    Route.useLoaderData()
  const download = (
    <a
      href={appStoreLink('home')}
      className="mt-8 inline-block rounded-full bg-sw-leaf px-6 py-3 font-medium text-sw-navy-deep hover:bg-sw-leaf/90"
    >
      {t.download}
    </a>
  )
  return (
    <div className="mx-auto max-w-5xl px-5 py-8 [overflow-wrap:anywhere] sm:px-6 sm:py-10">
      <LanguageMenu locale={locale} label={t.language} />
      <main>
        <header className="mt-12 grid gap-12 sm:mt-16 lg:grid-cols-[1fr_360px] lg:items-center lg:gap-20">
          <div>
            <h1 className="max-w-2xl text-4xl font-semibold leading-[1.12] tracking-tight text-sw-paper sm:text-6xl">
              {t.title}
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-snug sm:text-xl">{t.description}</p>
            {download}
            <p className="mt-4 text-sm text-sw-steel">{t.free}</p>
            <p className="mt-2 text-sm text-sw-steel">{requirements}</p>
          </div>
          <div className="mx-auto h-[540px] w-full max-w-[360px] overflow-hidden [mask-image:linear-gradient(to_bottom,black_65%,transparent)] sm:h-[640px]">
            <video
              autoPlay
              muted
              playsInline
              preload="metadata"
              poster="/shots/tides-day.webp"
              width={780}
              height={1694}
              aria-label={t.curve}
              className="w-full rounded-[3rem]"
            >
              <source
                src="/shots/tides-day-to-night.mp4"
                type="video/mp4"
                media="(prefers-reduced-motion: no-preference)"
              />
            </video>
          </div>
        </header>
        <section className="mt-16 border-t border-white/10 pt-8">
          <h2 className="text-3xl font-semibold tracking-tight text-sw-paper">{t.reviews}</h2>
          <div className="mt-6 grid gap-8 md:grid-cols-3">
            {reviews.map(([quote, source, href]) => (
              <figure key={href}>
                <blockquote className="text-lg leading-relaxed text-sw-paper">“{quote}”</blockquote>
                <figcaption className="mt-3 text-sm text-sw-steel">
                  <a className="underline underline-offset-4 hover:text-sw-paper" href={href}>
                    {source}
                  </a>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
        <section className="mt-20">
          <h2 className="text-3xl font-semibold tracking-tight text-sw-paper">{t.where}</h2>
          <div className="mt-6 grid gap-6 md:grid-cols-3">
            {activities.map(([label, href, art]) => (
              <a
                key={href}
                href={href}
                className="overflow-hidden rounded-3xl bg-sw-canvas ring-1 ring-white/10 hover:ring-white/30"
              >
                <img src={`/shots/situations/${art}.webp`} alt="" loading="lazy" width={960} height={720} />
                <h3 className="p-5 text-lg font-semibold text-sw-paper">
                  {label} <span aria-hidden>→</span>
                </h3>
              </a>
            ))}
          </div>
        </section>
        {sections.map(({ title, shot, text, alt, links }, index) => (
          <section key={shot} className="mt-20 grid items-center gap-10 md:grid-cols-2">
            <div>
              <h2 className="text-3xl font-semibold tracking-tight text-sw-paper">{title}</h2>
              {text.map((line) => (
                <p key={line} className="mt-4 text-lg leading-relaxed">
                  {line}
                </p>
              ))}
              {links && <Links items={links} />}
            </div>
            <div
              className={`mx-auto max-h-[480px] max-w-[320px] overflow-hidden rounded-[2rem] ${index % 2 ? 'md:order-first' : ''}`}
            >
              <img src={`/shots/${shot}.webp`} loading="lazy" alt={alt} className="w-full" />
            </div>
          </section>
        ))}
        <section id="app-facts" className="mt-20 border-t border-white/10 pt-8">
          <h2 className="text-3xl font-semibold tracking-tight text-sw-paper">{t.faq}</h2>
          {questions.map(([question, answer]) => (
            <div key={question} className="mt-6 max-w-2xl">
              <h3 className="font-semibold text-sw-paper">{question}</h3>
              <p className="mt-2 leading-relaxed">{answer}</p>
            </div>
          ))}
        </section>
        <Links
          items={[
            [t.help, '/support/'],
            ['Android · Google Play β', ANDROID_TESTERS],
          ]}
        />
        {download}
      </main>
      <div className="mt-8 mb-12 text-sm">
        <Links items={[['Markdown', markdown]]} />
      </div>
      <SiteFooter t={t} />
    </div>
  )
}
