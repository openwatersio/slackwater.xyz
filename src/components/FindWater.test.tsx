import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { FindWater } from './FindWater'

it('links to the tide and current directories on openwaters.io', () => {
  const html = renderToStaticMarkup(<FindWater />)
  expect(html).toContain('href="https://openwaters.io/tides/en/">Browse tide stations</a>')
  expect(html).toContain('href="https://openwaters.io/currents/en/">Browse current stations</a>')
})
