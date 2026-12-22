import { ANDROID_TESTERS, appStoreLink, MINIMUM_IOS, ORIGIN } from './links'
import { translatedHomes } from './languages'
import { STATION_DIRECTORY, OPEN_WATERS } from './moved-to-openwaters'
import type copy from '../content/landing/fr-CA.json'

const translations = import.meta.glob<typeof copy>('../content/landing/*.json', { import: 'default' })

export async function landing(locale: string) {
  const home = translatedHomes.find((item) => item.locale === locale)
  if (!home) return
  const t = await translations[`../content/landing/${locale}.json`]()
  const number = new Intl.NumberFormat(locale)
  const reviews = [
    [t.race, 'Sailingluvr12 · ★★★★★', 'https://apps.apple.com/ca/app/id6813654837?see-all=reviews'],
    [
      t.kayak,
      'hititwiththerock · r/VictoriaBC',
      'https://www.reddit.com/r/VictoriaBC/comments/1x98q6r/local_developer_making_a_tide_current_app/',
    ],
    [
      t.skyReview,
      'GreenPeak · r/VancouverIsland',
      'https://www.reddit.com/r/VancouverIsland/comments/1xbtghm/local_islander_making_a_tide_current_app/',
    ],
  ]
  const activities = [
    [t.boating, ORIGIN + '/boating/', 'boat'],
    [t.pools, ORIGIN + '/tide-pools/', 'tidepools'],
    [t.paddling, ORIGIN + '/kayak/', 'kayak'],
  ]
  const questions = [
    [t.offlineQ, t.offline],
    [t.widgetQ, t.widgetA],
    [t.androidQ, t.androidA],
    [t.accountQ, t.accountA],
    [t.supportQ, t.supportA],
  ]
  const sections = [
    {
      title: t.tides,
      shot: 'tides-day',
      alt: t.curve,
      text: [t.timeline],
      links: [
        [t.station, STATION_DIRECTORY],
        [t.tides, ORIGIN + '/learn/tides/'],
      ],
    },
    {
      title: t.currents,
      shot: 'currents-day',
      alt: t.currents,
      text: [t.passages],
      links: [
        [t.currents, OPEN_WATERS + '/currents/en/'],
        [t.slack, ORIGIN + '/learn/slack-water/'],
      ],
    },
    {
      title: t.sky,
      shot: 'tides-night',
      alt: t.sky,
      text: [t.light, t.moon, [t.sun, t.sunset, t.gold, t.blue, t.spring, t.neap].join(' · ')],
    },
    {
      title: [t.widgets, t.watch, 'Siri'].join(' · '),
      shot: 'widgets/home-screen',
      alt: t.widgets,
      text: [t.devices, t.location, ...t.siri.map((phrase) => '“' + phrase + '”')],
    },
    {
      title: t.pricing,
      shot: 'sun/alert-golden-hour',
      alt: t.alerts,
      text: [t.premium, ['Premium', t.alerts, t.calendar, t.lock, t.complications].join(' · '), t.license],
      links: [
        ['Premium', ORIGIN + '/pricing/'],
        [t.source, 'https://github.com/openwatersio/slackwater-ios'],
      ],
    },
    {
      title: t.accuracy,
      shot: 'map',
      alt: t.map,
      text: [
        t.limits,
        'NOAA · Canadian Hydrographic Service · Kartverket · TICON',
        `Friday Harbor · 2026-07-15 – 2026-07-17 · ${number.format(7.9)} min · ${number.format(3.5)} cm`,
        `Bellingham Channel · 2026-06-01 – 2026-06-03 · ${number.format(9.7)} min · ${number.format(0.055)} kn`,
      ],
      links: [['NOAA · Slackwater', ORIGIN + '/accuracy/']],
    },
  ]
  const requirements = `iPhone · iPad · iOS / iPadOS ${MINIMUM_IOS}+ · Apple Watch · watchOS ${MINIMUM_IOS}+`
  const footer = [
    [t.help, ORIGIN + '/support/'],
    [t.privacy, ORIGIN + '/privacy/'],
    ['Android · Google Play β', ANDROID_TESTERS],
    ['Open Waters', OPEN_WATERS + '/'],
  ]
  return { ...home, t, requirements, reviews, activities, sections, questions, footer }
}

export function landingMarkdown(page: NonNullable<Awaited<ReturnType<typeof landing>>>) {
  const { t, requirements, reviews, activities, sections, questions, footer } = page
  const links = (items: string[][]) => items.map(([label, url]) => `[${label}](${url})`).join(' · ')
  return (
    [
      '# Slackwater — ' + t.title,
      t.description,
      links([[t.download, appStoreLink('home')]]),
      t.free,
      requirements,
      '## ' + t.reviews,
      ...reviews.map(([quote, source, href]) => `> ${quote}\n>\n> [${source}](${href})`),
      '## ' + t.where,
      links(activities),
      ...sections.flatMap(({ title, text, links: items }) => [
        '## ' + title,
        ...text,
        ...(items ? [links(items)] : []),
      ]),
      '## ' + t.faq,
      ...questions.flatMap(([q, a]) => ['### ' + q, a]),
      t.warning,
      links(footer),
    ].join('\n\n') + '\n'
  )
}
