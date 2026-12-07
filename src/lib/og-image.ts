import { Buffer } from 'node:buffer'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Resvg } from '@cf-wasm/resvg'
import fontDataUri from './fonts/RobotoMono.ttf?inline'
import { StationStrip } from '#/components/StationStrip'
import { computedReadings } from './readings'
import type { BundledStation, ChsStation, Kind, Station } from './station'

// `@cf-wasm/resvg` wraps `@resvg/resvg-wasm` with a package.json "exports"
// condition per runtime (workerd/node/edge-light), each shipping the wasm in
// the form that runtime accepts. The Worker build resolves "workerd" (an
// already-compiled WebAssembly.Module, imported the way Wrangler's own
// upload step expects) - a plain `@resvg/resvg-wasm` import could only ever
// give raw bytes, and Cloudflare Workers refuse to compile WebAssembly from
// bytes at request time ("Wasm code generation disallowed by embedder" -
// verified against a real Worker, see task-7-report.md). Both builds
// initialise once at module load (a call `@cf-wasm/resvg` makes itself,
// synchronously, as an import side effect - satisfies "once per isolate"
// without this file managing it) and expose the identical `Resvg` API, so
// this file's logic is the same code path in both environments.

const WIDTH = 1200
const HEIGHT = 630
// Matches the family name baked into fonts/RobotoMono.ttf's own name table
// (verified with fontTools), which is how resvg's fontBuffers matching finds it.
const FONT_FAMILY = 'Roboto Mono'

function bytesFromDataUri(dataUri: string): Uint8Array {
  const binary = atob(dataUri.slice(dataUri.indexOf(',') + 1))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

const fontBytes = bytesFromDataUri(fontDataUri)

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** "Thu 30 Aug 14:30", in the station's own timezone - never the server's. */
function formatMoment(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).formatToParts(date)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('weekday')} ${get('day')} ${get('month')} ${get('hour')}:${get('minute')}`
}

function cardSvg(title: string, subtitle: string, artwork: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" font-family="${FONT_FAMILY}">
    <text x="64" y="66" fill="#fcfcfc" font-size="40" font-weight="700">${escapeXml(title)}</text>
    <text x="64" y="104" fill="#e4f0e4" fill-opacity="0.85" font-size="24">${escapeXml(subtitle)}</text>
    ${artwork}
  </svg>`
}

function chartSvg(station: BundledStation, now: Date, live: boolean): string {
  const start = new Date(now.getTime() - 12 * 3600_000)
  const markup = renderToStaticMarkup(createElement(StationStrip, {
    station, readings: computedReadings(station, start, 24), now: now.getTime(),
  }))
  const strip = markup.match(/<svg width="([\d.]+)" height="(\d+)"[^>]*>([\s\S]*?)<\/svg>/)
  if (!strip) throw new Error('station strip did not render its chart')
  const [, width, height, artwork] = strip

  // The strip reserves its first 144px for HTML controls outside the SVG.
  const top = 144
  // resvg needs concrete colours. The React strip supplies its theme defaults in each var().
  const colors = artwork.replace(/var\(--sw-[\w-]+,\s*(#[\da-f]+)\)/gi, '$1')
  // Cropping the SVG changes the default percentage mask bounds in resvg.
  const masked = colors.replace(/(<mask\b(?![^>]*\sheight=)[^>]*maskUnits="userSpaceOnUse"[^>]*)>/g,
    `$1 x="0" y="0" width="${width}" height="${height}">`)
  const dated = live ? masked : masked
    .replaceAll('>Yesterday<', '>Previous day<')
    .replaceAll('>Today<', '>Shared day<')
    .replaceAll('>Tomorrow<', '>Next day<')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1072" height="500" viewBox="0 ${top} ${width} ${Number(height) - top}" font-family="${FONT_FAMILY}">${dated}</svg>`
}

function curveDescription(station: BundledStation, now: Date, live: boolean): string {
  const moment = live ? 'Current conditions' : formatMoment(now, station.timezone)
  const units = station.kind === 'tide' ? 'Tide heights in feet' : 'Current speeds in knots'
  return `${moment} · ${units}`
}

/** Render the page's strip at the shared moment and frame its SVG for an unfurl. */
export function curveCard(station: BundledStation, now: Date, live: boolean): string {
  const chart = chartSvg(station, now, live).replace('<svg ', '<svg x="64" y="112" ')
  return cardSvg(station.name, curveDescription(station, now, live), chart)
}

/** CHS-only predictions load in the reader's browser, so their cards show station identity. */
export function identityCard(station: ChsStation): string {
  const credit = '<text x="64" y="340" fill="#e4f0e4" font-size="28">Predictions based on Canadian Hydrographic Service data</text>'
  return cardSvg(station.name, station.region ?? '', credit)
}

/**
 * Renders a station's card as a 1200x630 PNG - the image behind both the
 * canonical and instant OG card routes.
 */
export async function renderCard(station: Station, now: Date, live = false): Promise<Uint8Array<ArrayBuffer>> {
  const svg = station.source === 'chs' ? identityCard(station) : curveCard(station, now, live)
  return rasterize(svg)
}

/** PNG artwork for the OG service, with the strip's embedded font rendered locally. */
export async function renderChartArtwork(station: BundledStation, now: Date, live = false): Promise<string> {
  const png = await rasterize(chartSvg(station, now, live))
  return `data:image/png;base64,${Buffer.from(png).toString('base64')}`
}

async function rasterize(svg: string): Promise<Uint8Array<ArrayBuffer>> {
  // `Resvg.async`, not `new Resvg`: init is a fire-and-forget side effect of
  // importing the package (see the top-of-file comment), so the first
  // request in a fresh isolate can otherwise race ahead of it being ready.
  const resvg = await Resvg.async(svg, {
    font: { fontBuffers: [fontBytes], defaultFontFamily: FONT_FAMILY, monospaceFamily: FONT_FAMILY },
    background: '#05122a',
  })
  // asPng() is typed Uint8Array<ArrayBufferLike>, which no longer satisfies
  // BodyInit (SharedArrayBuffer is in the union). resvg allocates a plain
  // ArrayBuffer; narrowing here keeps the `new Response(png)` call sites clean.
  return resvg.render().asPng() as Uint8Array<ArrayBuffer>
}

type OgBinding = { fetch(url: string, init: RequestInit): Promise<Response> }
type OgRequest = Request & { runtime?: { cloudflare?: { env?: { OG?: OgBinding } } } }

export async function serveStationCard(request: OgRequest, station: Station, now: Date, live = false): Promise<Response> {
  const headers = { 'content-type': 'image/png', 'cache-control': 'public, max-age=3600' }
  const og = request.runtime?.cloudflare?.env?.OG
  if (station.source === 'bundled' && og) {
    const artwork = await renderChartArtwork(station, now, live)
    try {
      const response = await og.fetch('https://og.internal/render', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          site: 'slackwater',
          title: station.name,
          description: curveDescription(station, now, live),
          artwork,
        }),
      })
      if (response.ok && response.headers.get('content-type') === 'image/png' && response.body) {
        return new Response(response.body, { headers })
      }
      await response.body?.cancel()
      console.warn('Shared station preview unavailable', response.status)
    } catch (error) {
      console.warn('Shared station preview request failed', error)
    }
  }

  return new Response(await renderCard(station, now, live), { headers })
}

/** The URL's plural kind segment (`currents`/`tides`) to the catalogue's singular Kind. */
export function stationKindFromUrl(urlKind: string): Kind | undefined {
  if (urlKind === 'currents') return 'current'
  if (urlKind === 'tides') return 'tide'
  return undefined
}
