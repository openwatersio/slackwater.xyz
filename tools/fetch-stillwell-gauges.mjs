// node tools/fetch-stillwell-gauges.mjs [--keep]: which gauge in Stillwell each tide station's page asks for
// live readings, written to src/data/stillwell-gauges.json. The nightly build runs it with --keep, which leaves
// the committed list in place when Stillwell can't be read, so a build never fails or loses its list over it.
import { writeFileSync } from 'node:fs'
import { decompress } from 'fzstd'
import { parquetReadObjects } from 'hyparquet'
import { pickGauges } from '../src/lib/stillwell-gauges.ts'

const SOURCE = 'https://stillwell.openwaters.io/stations.parquet'
const OUT = new URL('../src/data/stillwell-gauges.json', import.meta.url)
const COLUMNS = ['id', 'tide_station', 'live', 'commercial_use', 'status', 'first', 'interval_s', 'frame', 'chart_datum', 'preferred']
// Fewer than this and the file was not Stillwell's whole list, whatever it parsed as.
const FEWEST = 100
const keep = process.argv.includes('--keep')

try {
  // Stillwell's store asks every client to say who it is.
  const res = await fetch(SOURCE, { headers: { 'User-Agent': 'slackwater.xyz-build/1.0 (+https://slackwater.xyz)' }, signal: AbortSignal.timeout(60_000) })
  if (!res.ok) throw new Error(`Stillwell returned ${res.status} for its station list`)
  const file = await res.arrayBuffer()
  // The store writes zstd, which hyparquet reads through a decompressor it is given.
  const rows = await parquetReadObjects({ file, columns: COLUMNS, compressors: { ZSTD: (input) => decompress(input) } })
  const gauges = pickGauges(rows.map((r) => ({ ...r, first: r.first == null ? null : String(r.first), interval_s: r.interval_s == null ? null : Number(r.interval_s) })))
  const count = Object.keys(gauges).length
  if (count < FEWEST) throw new Error(`only ${count} gauges picked from ${rows.length} stations; the list looks incomplete`)
  writeFileSync(OUT, `${JSON.stringify({ source: SOURCE, gauges }, null, 1)}\n`)
  console.log(`${count} tide stations have a gauge to ask, from ${rows.length} stations`)
} catch (error) {
  if (!keep) throw error
  console.warn(`Kept the committed list of gauges: ${error instanceof Error ? error.message : error}`)
}
