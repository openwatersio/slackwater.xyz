// node tools/check-stillwell-gauges.mjs <file>: fails unless the file is a list of gauges and nothing else. The
// Gauges workflow runs it, importing nothing, on a list another job wrote before committing it.
import { readFileSync } from 'node:fs'

const ID = /^[a-z0-9][a-z0-9_-]*\/[A-Za-z0-9][A-Za-z0-9_.@-]*$/
const DATUM = /^[A-Za-z0-9_-]{1,24}$/
const text = readFileSync(process.argv[2], 'utf8')
const { source, credit, gauges, ...rest } = JSON.parse(text)

const wrong = []
if (Object.keys(rest).length) wrong.push(`unexpected keys ${Object.keys(rest)}`)
if (typeof source !== 'string' || !source || typeof credit !== 'string' || !credit) wrong.push('source and credit must be text')
if (!gauges || typeof gauges !== 'object' || Array.isArray(gauges) || !Object.keys(gauges).length) wrong.push('no gauges')
for (const [station, entry] of Object.entries(gauges ?? {})) {
  const keys = Object.keys(entry ?? {}).sort().join()
  const text = typeof entry?.gauge === 'string' && typeof entry?.datum === 'string'
  if (!text || !ID.test(station) || keys !== 'datum,gauge' || !ID.test(entry.gauge) || !DATUM.test(entry.datum)) wrong.push(`bad entry ${station}`)
}
// As the tool writes it, so nothing rides along in spacing or key order.
if (text !== `${JSON.stringify({ source, credit, gauges }, null, 1)}\n`) wrong.push('not as the tool writes it')

if (wrong.length) {
  console.error(wrong.slice(0, 10).join('\n'))
  process.exit(1)
}
