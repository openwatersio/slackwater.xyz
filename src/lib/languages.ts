export const LANGUAGES = [
  ['en', '🇺🇸🇬🇧', 'English'],
  ['fr-CA', '🇫🇷🇨🇦', 'Français'],
  ['es-ES', '🇪🇸', 'Español'],
  ['ja', '🇯🇵', '日本語'],
  ['de', '🇩🇪', 'Deutsch'],
  ['pt-BR', '🇧🇷', 'Português (Brasil)'],
  ['nl', '🇳🇱', 'Nederlands'],
  ['nb', '🇳🇴', 'Norsk bokmål'],
  ['sv', '🇸🇪', 'Svenska'],
  ['it', '🇮🇹', 'Italiano'],
  ['ko', '🇰🇷', '한국어'],
  ['da', '🇩🇰', 'Dansk'],
  ['pt-PT', '🇵🇹', 'Português (Portugal)'],
  ['fi', '🇫🇮', 'Suomi'],
  ['ga', '🇮🇪', 'Gaeilge'],
  ['gd', '🏴󠁧󠁢󠁳󠁣󠁴󠁿', 'Gàidhlig'],
  ['zh-Hans', '🇨🇳', '简体中文'],
  ['zh-Hant', '🇹🇼', '繁體中文'],
  ['id', '🇮🇩', 'Bahasa Indonesia'],
] as const

export type Locale = (typeof LANGUAGES)[number][0]
export const homePath = (locale: Locale) => (locale === 'en' ? '/' : `/lang/${locale}/`)
export const translatedHomes = LANGUAGES.filter(([locale]) => locale !== 'en').map(([locale]) => ({
  locale,
  path: homePath(locale),
  markdown: `/lang/${locale}.md`,
}))
