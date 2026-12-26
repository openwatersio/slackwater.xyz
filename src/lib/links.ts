export const APP_STORE_ID = '6813654837'

/** The site's own origin, for a link that has to stand on its own, like a printed page's. */
export const ORIGIN = 'https://slackwater.xyz'

/** The listing's minimum OS for iPhone and iPad, which install buttons state. */
export const MINIMUM_IOS = '26'
export const REQUIREMENT = `Requires iOS ${MINIMUM_IOS} or later.`

/** The listing's own address, for structured data. A link a reader follows uses `appStoreLink`. */
export const APP_STORE = `https://apps.apple.com/app/slackwater-tides-currents/id${APP_STORE_ID}`
// The comparison and homepage Markdown repeat the Google Play URL.
export const GOOGLE_PLAY = 'https://play.google.com/store/apps/details?id=io.openwaters.slackwater.android'
/** Android minSdk 26 in slackwater-android/app/build.gradle.kts. */
export const MINIMUM_ANDROID = '8.0'
export const ANDROID_SOURCE = 'https://github.com/openwatersio/slackwater-android'

export const APP_STORE_PLACEMENTS = ['home', 'guides', 'compare', 'support', 'agents'] as const
export type AppStorePlacement = (typeof APP_STORE_PLACEMENTS)[number]
/** Apple's provider token for Open Waters, so App Store Connect reports a campaign's downloads. */
export const APP_STORE_PROVIDER_TOKEN = '128699520'

/**
 * The listing with the provider token and a campaign token naming the spot on this site, so
 * App Store Connect reports the downloads that start here. Both are fixed text, the same for
 * every visitor. Keep `ct` within 30 characters, the length App Store Connect documents for a
 * campaign name. The Markdown pages in `src/content` repeat these URLs with their placement
 * (`home`, `guides`, `compare`, `support`); `app-store-links.test.ts` keeps them aligned.
 */
export function appStoreLink(placement: AppStorePlacement): string {
  return `${APP_STORE}?pt=${APP_STORE_PROVIDER_TOKEN}&ct=slackwater-xyz-${placement}`
}

/** Opens the App Store's rating and review sheet; pricing, support and about repeat it in Markdown. */
export const APP_STORE_REVIEW = `https://apps.apple.com/app/id${APP_STORE_ID}?action=write-review`

/**
 * The XTide/OpenCPN harmonics file from the database release this site is
 * built against. 1.0 betas are GitHub prereleases, so `releases/latest`
 * resolves to the older 0.x line; the pinned version names the right one.
 * A beta's asset is named for the date that ends its version. A version
 * without that date links to the release list instead of guessing an asset
 * name, because this module loads on every page and must not throw.
 * The list, not `releases/latest`, so a prerelease such as an rc isn't sent
 * to the 0.x line.
 */
export function tcdLink(version: string): { url: string; date?: string } {
  const date = version.match(/(\d{8})$/)?.[1]
  return date
    ? { url: `https://github.com/openwatersio/slackwater-database/releases/download/v${version}/slackwater-${date}.tcd`, date }
    : { url: 'https://github.com/openwatersio/slackwater-database/releases' }
}

export const TCD = tcdLink(__DATABASE_VERSION__)
