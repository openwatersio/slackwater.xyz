// node tools/fetch-stillwell-gauges.mjs [--keep] [--accept]: which gauge in Stillwell each tide station's page asks for
// live readings, written to src/data/stillwell-gauges.json. The nightly build runs it with --keep, which leaves
// the committed list in place when a fresh one can't be had, so a build never fails or loses its list over it.
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { decompress } from 'fzstd'
import { parquetReadObjects } from 'hyparquet'
import { pickGauges, refreshed } from '../src/lib/stillwell-gauges.ts'

const SOURCE = 'https://stillwell.openwaters.io/stations.parquet'
const CREDIT = 'Stillwell, Open Waters (https://openwaters.io), CC BY 4.0'
const OUT = fileURLToPath(new URL('../src/data/stillwell-gauges.json', import.meta.url))
const COLUMNS = ['id', 'tide_station', 'live', 'commercial_use', 'status', 'first', 'last', 'interval_s', 'frame', 'chart_datum', 'preferred']
const keep = process.argv.includes('--keep')
// For a loss that is real, such as a source withdrawn, which the comparison with the committed list would refuse.
const accept = process.argv.includes('--accept')

const text = (v) => (v == null ? null : v instanceof Date ? v.toISOString() : String(v))

try {
  // Stillwell's store asks every client to say who it is.
  const res = await fetch(SOURCE, { headers: { 'User-Agent': 'slackwater.xyz-build/1.0 (+https://slackwater.xyz)' }, signal: AbortSignal.timeout(60_000) })
  if (!res.ok) throw new Error(`Stillwell returned ${res.status} for its station list`)
  const file = await res.arrayBuffer()
  // The store writes zstd, which hyparquet reads through a decompressor it is given.
  const rows = await parquetReadObjects({ file, columns: COLUMNS, compressors: { ZSTD: (input) => decompress(input) } })
  const gauges = pickGauges(
    rows.map((r) => ({ ...r, first: text(r.first), last: text(r.last), interval_s: r.interval_s == null ? null : Number(r.interval_s) })),
    Date.now(),
  )
  const count = Object.keys(gauges).length
  if (!count) throw new Error(`no gauges picked from ${rows.length} stations`)
  const verdict = accept ? 'take' : refreshed(JSON.parse(readFileSync(OUT, 'utf8')).gauges, gauges)
  if (verdict !== 'take') throw new Error(`${verdict}; run with --accept if the loss is real`)
  // Written beside the list and moved over it, so a write cut short never leaves half a list for the build.
  writeFileSync(`${OUT}.new`, `${JSON.stringify({ source: SOURCE, credit: CREDIT, gauges }, null, 1)}\n`)
  renameSync(`${OUT}.new`, OUT)
  console.log(`${count} tide stations have a gauge to ask, from ${rows.length} stations`)
} catch (error) {
  if (!keep) throw error
  // An annotation on the workflow run, so a list that has stopped refreshing is seen.
  console.warn(`::warning title=Gauge list not refreshed::Kept the committed list of gauges: ${error instanceof Error ? error.message : error}`)
}
