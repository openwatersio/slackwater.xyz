/**
 * The origin, spelled out rather than imported: `sitemap.ts` keeps its own copy
 * private and this module has to be safe to import from a route that renders in
 * the browser. Two literals, one domain that has never moved.
 */
const ORIGIN = 'https://slackwater.xyz'

/** The shape `head()` accepts under `script:ld+json`: JSON, nothing richer. */
type Json = string | number | boolean | null | Json[] | { [key: string]: Json | undefined }
export type JsonLd = { [key: string]: Json | undefined }

/**
 * The publisher every page names, the node the home page's graph declares.
 * Spelled out rather than referenced by `@id` alone: Google reads `author` and
 * `publisher` per page, and the full node only lives in the home page's graph.
 */
/** openwaters.io's own description of itself, so the two sites agree. */
export const ORGANIZATION_DESCRIPTION = 'Open source tools and data for understanding and navigating the sea.'

export const ORGANIZATION = {
  '@type': 'Organization',
  '@id': 'https://openwaters.io/#organization',
  name: 'Open Waters',
  description: ORGANIZATION_DESCRIPTION,
  url: 'https://openwaters.io/',
}

/**
 * A day as the datetime Google asks for: noon UTC, which is the same calendar
 * day from UTC-12 to UTC+11, so the date still reads as the one the page shows.
 */
const noonUtc = (day?: string) => day && `${day}T12:00:00Z`

/**
 * A page of prose: the learn pages, the comparisons and the accuracy receipt.
 *
 * `dateModified` is the date the page shows, or its sitemap `lastmod` when it
 * shows none, so a crawler reading either is told the same thing. Support and
 * privacy carry no structured data: an Article adds nothing a crawler can use,
 * and Google limits FAQ rich results to government and health sites.
 *
 * The comparisons quote other apps' App Store ratings in prose. Those must
 * never become `Review` or `AggregateRating` here: they are someone else's
 * ratings, and Google treats marking them up on this site as misleading.
 */
export function articleJsonLd(a: {
  headline: string
  description: string
  url: string
  image?: string
  datePublished?: string
  dateModified?: string
  about?: string
}): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: a.headline,
    description: a.description,
    url: a.url,
    mainEntityOfPage: a.url,
    image: a.image ?? `${ORIGIN}/og.png`,
    datePublished: noonUtc(a.datePublished),
    dateModified: noonUtc(a.dateModified),
    inLanguage: 'en',
    author: ORGANIZATION,
    publisher: ORGANIZATION,
    about: a.about ? { '@type': 'Thing', name: a.about } : undefined,
  }
}

/**
 * The OpenCPN download: the station database as a TCD file. `dateModified` is
 * the release date the page prints as "Updated". The license points at the
 * database's own section because the sources carry different licenses and
 * attribution requirements.
 */
export function datasetJsonLd(d: {
  name: string
  description: string
  url: string
  download: string
  dateModified?: string
}): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: d.name,
    description: d.description,
    url: d.url,
    dateModified: noonUtc(d.dateModified),
    license: 'https://github.com/openwatersio/slackwater-database#license',
    isAccessibleForFree: true,
    creator: ORGANIZATION,
    publisher: ORGANIZATION,
    // TCD has no registered media type, so this names the format instead.
    distribution: { '@type': 'DataDownload', encodingFormat: 'XTide TCD', contentUrl: d.download },
  }
}
