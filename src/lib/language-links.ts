import { ORIGIN } from './links'
import { LANGUAGES, homePath } from './languages'

export const languageLinks = [
  ...LANGUAGES.map(([hrefLang]) => ({ rel: 'alternate', hrefLang, href: ORIGIN + homePath(hrefLang) })),
  { rel: 'alternate', hrefLang: 'x-default', href: ORIGIN + '/' },
]
