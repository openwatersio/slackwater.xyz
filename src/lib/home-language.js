// Inlined in the English home page head. Decide before rendering or counting a pageview.
;(() => {
  const paths = JSON.parse(document.currentScript.dataset.homes)
  function preferredLocale(languages) {
    for (const tag of languages) {
      let locale
      try {
        locale = new Intl.Locale(tag)
      } catch {
        continue
      }
      const { language, region } = locale
      if (language === 'zh') return locale.maximize().script === 'Hant' ? 'zh-Hant' : 'zh-Hans'
      if (language === 'pt') return region && region !== 'BR' ? 'pt-PT' : 'pt-BR'
      if (language === 'no') return 'nb'
      const match = Object.keys(paths).find((code) => code.split('-')[0] === language)
      if (match) return match
    }
    return 'en'
  }

  const url = new URL(location.href)
  let saved
  try {
    saved = localStorage.getItem('slackwater.language')
  } catch {
    // The explicit language links work without storage.
  }
  const locale = Object.prototype.hasOwnProperty.call(paths, saved)
    ? saved
    : preferredLocale(navigator.languages.length ? navigator.languages : [navigator.language])
  if (url.searchParams.get('lang') !== 'en' && locale !== 'en' && paths[locale]) {
    url.pathname = paths[locale]
    location.replace(url)
    return
  }
  document.addEventListener(
    'DOMContentLoaded',
    () => {
      const script = document.createElement('script')
      script.src = '/js/script.js'
      script.dataset.domain = 'slackwater.xyz'
      script.dataset.api = '/api/event'
      document.head.append(script)
    },
    { once: true },
  )
})()
