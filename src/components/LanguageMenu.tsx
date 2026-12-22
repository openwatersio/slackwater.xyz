import { homePath, LANGUAGES, type Locale } from '#/lib/languages'

const key = 'slackwater.language'

function remember(locale: Locale) {
  try {
    localStorage.setItem(key, locale)
  } catch {
    // Explicit URLs still work when storage is disabled.
  }
}

export function languageChoice(code: Locale) {
  return {
    href: code === 'en' ? '/?lang=en' : homePath(code),
    onClick: () => remember(code),
  }
}

export function LanguageMenu({ locale, label }: { locale: Locale; label: string }) {
  return (
    <nav className="flex flex-wrap items-center justify-between gap-2 text-sw-paper">
      <a href={homePath(locale)} className="whitespace-nowrap text-lg font-semibold tracking-tight">
        Slackwater
      </a>
      <details className="group relative ml-auto">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full border border-white/20 px-3 text-sm hover:border-sw-leaf focus-visible:outline-sw-leaf [&::-webkit-details-marker]:hidden">
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            className="size-4 text-sw-leaf"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          >
            <circle cx="12" cy="12" r="10" />
            <ellipse cx="12" cy="12" rx="4" ry="10" />
            <path d="M2 12h20" />
          </svg>
          <span className="sr-only">{label} </span>
          {LANGUAGES.find(([code]) => code === locale)?.[2]}
          <span aria-hidden className="group-open:rotate-180">
            ⌄
          </span>
        </summary>
        <div className="absolute right-0 z-10 mt-2 grid max-h-[70vh] w-56 overflow-auto rounded-2xl bg-sw-canvas p-2 shadow-xl ring-1 ring-white/20">
          {LANGUAGES.map(([code, , name]) => (
            <a
              key={code}
              lang={code}
              hrefLang={code}
              {...languageChoice(code)}
              aria-current={code === locale ? 'page' : undefined}
              className="rounded-lg px-3 py-2.5 hover:bg-white/10 focus-visible:outline-sw-leaf aria-[current=page]:text-sw-leaf"
            >
              {name}
            </a>
          ))}
        </div>
      </details>
    </nav>
  )
}
