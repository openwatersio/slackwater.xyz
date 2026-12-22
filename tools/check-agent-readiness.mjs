import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { INDEXNOW_KEY } from '../src/lib/indexnow.ts'

let worker
let base = process.argv[2]
if (!base) {
  const { unstable_startWorker } = await import('wrangler')
  // Watching the prerendered directories is no use to a one-shot check.
  worker = await unstable_startWorker({ config: '.output/server/wrangler.json', dev: { watch: false, server: { port: 0 }, inspector: false } })
  base = String(await worker.url)
}
try {
  const documents = ['/', '/about/', '/contact/', '/pricing/', '/support/', '/privacy/', '/accuracy/', '/opencpn/', '/king-tides/', '/king-tides/washington/', '/water-events/seattle-2026-11-27/', '/learn/tides/', '/learn/slack-water/', '/compare/best-tide-and-current-apps-iphone/', '/alternatives/tide-guide/']
  let checks = 0
  async function get(path, accept, method = 'GET') {
    // Redirects are checked as answers, never followed off this Worker.
    const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(15000), method, redirect: 'manual', headers: accept ? { Accept: accept } : {} })
    checks++
    return response
  }

  function assertFooter(html, path) {
    const footers = [...html.matchAll(/<footer[\s\S]*?<\/footer>/g)]
      .map(([markup]) => markup).filter((markup) => markup.includes('<nav aria-label="'))
    assert.equal(footers.length, 1, `${path}: one footer navigation`)
    const [footer] = footers
    if (!path.startsWith('/lang/')) assert.ok(footer.includes('aria-label="Footer"'), path)
    for (const href of ['https://openwaters.io/tides/en/', '/king-tides/', '/learn/tides/', '/learn/slack-water/', '/pricing/', '/about/', '/support/', '/contact/', '/privacy/', '/opencpn/']) {
      assert.ok(footer.includes(`href="${href}"`), `${path}: footer ${href}`)
    }
    const locale = path.match(/^\/lang\/([a-zA-Z-]+)\/$/)?.[1]
    const warning = locale
      ? JSON.parse(readFileSync(new URL(`../src/content/landing/${locale}.json`, import.meta.url), 'utf8')).warning
      : 'Not for navigation.'
    assert.ok(warning && footer.includes(warning), `${path}: safety notice`)
  }

  const directory = await (await get('/?mode=agent')).json()
  for (const { html } of directory.markdown.pages) {
    if (!html.startsWith('/lang/')) continue
    documents.push(html)
    for (const accept of ['text/html', 'text/markdown']) {
      const response = await get(html.slice(0, -1) + '?ref=test', accept)
      assert.equal(response.status, 308, html)
      assert.equal(response.headers.get('location'), new URL(html + '?ref=test', base).href)
    }
  }
  for (const path of documents) {
    for (const accept of ['text/html', 'text/markdown', 'text/markdown; charset=utf-8', 'text/html;q=0.2, text/markdown;q=0.8', 'text/markdown;q=0, */*;q=1']) {
      const response = await get(path, accept)
      assert.equal(response.status, 200, `${path}: ${accept}`)
      const markdown = accept.startsWith('text/markdown; charset=') || accept === 'text/markdown' || accept.includes('q=0.8')
      assert.ok(response.headers.get('content-type')?.includes(markdown ? 'text/markdown' : 'text/html'), `${path}: ${accept}`)
      assert.match(response.headers.get('vary') ?? '', /(?:^|,\s*)Accept(?:,|$)/i)
      assert.ok(response.headers.get('link')?.includes('/llms.txt'))
      const body = await response.text()
      assert.ok(body.length > 500, path)
      assert.match(body, markdown ? /^# / : /<h1[ >]/)
      if (!markdown) assertFooter(body, path)
    }
    const head = await get(path, 'text/markdown', 'HEAD')
    assert.equal(head.status, 200)
    assert.ok(head.headers.get('content-type')?.includes('text/markdown'))
    assert.equal(await head.text(), '')
    for (const accept of ['application/json', 'text/html;q=0, text/markdown;q=0']) {
      const rejected = await get(path, accept)
      assert.equal(rejected.status, 406)
      assert.match(rejected.headers.get('vary') ?? '', /Accept/i)
      const rejectedHead = await get(path, accept, 'HEAD')
      assert.equal(rejectedHead.status, 406)
      assert.equal(await rejectedHead.text(), '')
    }
  }

  for (const path of ['/about', '/contact', '/pricing', '/support', '/privacy', '/accuracy']) {
    for (const accept of ['text/html', 'text/markdown']) {
      const response = await get(path, accept)
      assert.equal(response.status, 200, `${path}: ${accept}`)
      assert.ok(response.headers.get('content-type')?.includes(accept))
      await response.body?.cancel()
    }
  }
  // Tide, current and /stations/ addresses answer from openwaters.io, in one hop.
  for (const [path, status, location] of [
    ['/tides/us/wa/seattle/', 301, '/tides/en/us/wa/seattle/'],
    ['/tides/ca/bc/victoria', 301, '/tides/en/ca/bc/victoria/'],
    ['/currents/ca/bc/dodd-narrows/', 301, '/currents/en/ca/bc/dodd-narrows/'],
    ['/currents/ca/bc/arran-rapids/', 301, '/currents/en/ca/bc/arran-rapids/'],
    ['/tides/', 301, '/tides/en/'],
    ['/currents', 301, '/currents/en/'],
    ['/stations/', 301, '/tides/en/'],
    ['/stations.md', 301, '/tides/en/'],
    ['/stations/tides/canada/bc/', 301, '/tides/en/ca/bc/'],
    ['/tides/victoria/2026-09-27T10:00-04:00', 302, '/tides/en/ca/bc/victoria/2026-09-27T10:00-04:00'],
    ['/currents/arran-rapids/?ref=share', 302, '/currents/en/ca/bc/arran-rapids/?ref=share'],
  ]) {
    for (const method of ['GET', 'HEAD']) {
      const response = await get(path, 'text/html', method)
      assert.equal(response.status, status, `${method} ${path}`)
      assert.equal(response.headers.get('location'), `https://openwaters.io${location}`, `${method} ${path}`)
      await response.body?.cancel()
    }
  }

  for (const path of ['/index.md', '/about.md', '/contact.md', '/pricing.md', '/support.md', '/privacy.md', '/accuracy.md', '/opencpn.md', '/learn/tides.md', '/learn/slack-water.md', '/compare/best-tide-and-current-apps-iphone.md', '/compare/slackwater-vs-ayetides.md', '/alternatives/tide-guide.md']) {
    const response = await get(path)
    assert.equal(response.status, 200, path)
    assert.ok(response.headers.get('content-type')?.includes('text/markdown'), `${path}: content type`)
    assert.match(await response.text(), /^# /)
  }

  for (const path of ['/this-page-does-not-exist-agent-check', '/tides/this-station-does-not-exist/']) {
    for (const accept of ['text/html', 'text/markdown']) {
      const response = await get(path, accept)
      assert.equal(response.status, 404, path)
      assert.ok(response.headers.get('content-type')?.includes(accept))
      const body = await response.text()
      if (accept === 'text/html') assertFooter(body, path)
      for (const link of ['https://openwaters.io/tides/en/', '/sitemap.xml', '/llms.txt', '/support/']) assert.ok(body.includes(link), `${path}: ${link}`)
      const head = await get(path, accept, 'HEAD')
      assert.equal(head.status, 404)
      assert.ok(head.headers.get('content-type')?.includes(accept))
      assert.equal(await head.text(), '')
    }
  }

  // Station preview images are no longer built.
  for (const path of ['/og/tides/seattle.png', '/og/tides/seattle/2026-11-03T09:00-08:00.png']) {
    const response = await get(path, 'image/png, */*;q=0.5')
    assert.equal(response.status, 404, path)
    await response.body?.cancel()
  }

  const homepage = await get('/', 'text/html')
  const page = await homepage.text()
  assert.match(page, /<html lang="en"/)
  assert.ok(page.includes('rel="canonical" href="https://slackwater.xyz/"'))
  assert.ok(page.includes('property="og:image"'))
  assert.ok(page.includes('property="og:type" content="website"'))
  const graph = JSON.parse(page.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph']
  assert.equal(graph.find((node) => node['@type'] === 'MobileApplication').name, 'Slackwater')
  assert.equal(graph.find((node) => node['@type'] === 'Organization').contactPoint.email, 'slackwater@openwaters.io')
  assert.equal(graph.find((node) => node['@type'] === 'Organization').address.streetAddress, '411 Walnut St #15547')
  assert.ok(graph.find((node) => node['@type'] === 'Organization').description, 'Organization description')

  for (const method of ['GET', 'HEAD']) {
    const agent = await get('/?mode=agent', undefined, method)
    assert.equal(agent.status, 200, `mode=agent ${method}`)
    assert.ok(agent.headers.get('content-type')?.includes('application/json'), `mode=agent ${method}`)
    assert.equal(agent.headers.get('x-robots-tag'), 'noindex')
    if (method === 'HEAD') {
      assert.equal(await agent.text(), '')
      continue
    }
    const view = await agent.json()
    assert.equal(view.authentication.required, false)
    for (const { html, markdown } of view.markdown.pages) {
      const twin = await get(markdown)
      assert.equal(twin.status, 200, markdown)
      assert.ok(twin.headers.get('content-type')?.includes('text/markdown'), markdown)
      const body = await twin.text()
      assert.match(body, /^# /, markdown)
      if (html.startsWith('/lang/')) {
        const negotiated = await get(html, 'text/markdown')
        assert.equal(negotiated.status, 200, html)
        assert.ok(negotiated.headers.get('content-type')?.includes('text/markdown'), html)
        assert.equal(await negotiated.text(), body, html)
      }
    }
  }

  const premium = await get('/pricing/', 'text/markdown')
  const premiumCopy = await premium.text()
  assert.ok(premiumCopy.includes('One Premium. Two ways to pay.'))
  assert.ok(premiumCopy.includes('These prices stay the same as Premium grows.'))
  const screenshots = [...premiumCopy.matchAll(/!\[[^\]]*\]\((\/shots\/premium\/[^)]+)\)/g)]
  assert.equal(screenshots.length, 3)
  for (const [, src] of screenshots) {
    const response = await get(src)
    assert.equal(response.status, 200, src)
    assert.ok(response.headers.get('content-type')?.includes('image/webp'), src)
    assert.ok((await response.arrayBuffer()).byteLength > 1000, src)
  }

  const llms = await get('/llms.txt')
  assert.equal(llms.status, 200)
  const guidance = await llms.text()
  assert.match(guidance, /^# Slackwater\n\n> /)
  for (const url of [...guidance.matchAll(/\]\((https:\/\/slackwater\.xyz[^)]+)\)/g)].map((match) => match[1])) {
    const response = await get(new URL(url).pathname)
    const moved = response.status === 301 && response.headers.get('location')?.startsWith('https://openwaters.io/')
    assert.ok(response.status === 200 || moved, url)
    await response.body?.cancel()
  }
  for (const name of ['sitemap.xml', 'sitemap-static.xml']) {
    const response = await get(`/${name}`)
    assert.equal(response.status, 200, name)
    assert.ok(response.headers.get('content-type')?.includes('xml'), name)
    const xml = await response.text()
    // openwaters.io lists the tide and current pages now.
    assert.equal([...xml.matchAll(/<loc>https:\/\/slackwater\.xyz\/(?:tides|currents|stations)\//g)].length, 0, name)
    if (name === 'sitemap.xml') assert.deepEqual([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]), ['https://slackwater.xyz/sitemap-static.xml'])
    assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>/)
    assert.ok(xml.includes('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'))
    assert.equal([...xml.matchAll(/<loc>/g)].length, [...xml.matchAll(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/g)].length)
    assert.ok(Buffer.byteLength(xml) < 50 * 1024 * 1024)
  }
  const index = await get('/stations.json')
  assert.equal(index.status, 200, 'stations.json')
  assert.ok(index.headers.get('content-type')?.includes('json'), 'stations.json')
  const { origin, license, attributions, stations } = await index.json()
  assert.equal(origin, 'https://slackwater.xyz')
  assert.ok(license, 'stations.json names its licence')
  assert.ok(stations.some((s) => s.path === '/tides/us/wa/seattle/'), 'stations.json lists the station pages')
  for (const s of stations) {
    assert.ok(attributions[s.attribution]?.trim(), `stations.json: ${s.path} carries its attribution`)
    // aiscast hands the ID to @slackwater/react, so an index served without IDs would draw nothing.
    assert.ok(typeof s.id === 'string' && s.id.trim(), `stations.json: ${s.path} carries its ID`)
    assert.equal(typeof s.predictions, 'boolean', `stations.json: ${s.path} says whether it is predicted`)
  }
  const key = await get(`/${INDEXNOW_KEY}.txt`)
  assert.equal(key.status, 200, 'IndexNow key file')
  assert.equal((await key.text()).trim(), INDEXNOW_KEY, 'IndexNow key file')
  const robots = await get('/robots.txt')
  assert.equal(robots.status, 200)
  assert.ok((await robots.text()).includes('Sitemap: https://slackwater.xyz/sitemap.xml'))

  const association = await get('/.well-known/apple-app-site-association')
  assert.equal(association.status, 200)
  assert.ok(association.headers.get('content-type')?.includes('application/json'), 'apple-app-site-association')
  const assetlinks = await get('/.well-known/assetlinks.json')
  assert.equal(assetlinks.status, 200, 'assetlinks.json')
  assert.ok(assetlinks.headers.get('content-type')?.includes('application/json'), 'assetlinks.json')
  await assetlinks.body?.cancel()
  const components = (await association.json()).applinks.details[0].components
  const currentRule = components.findIndex((rule) => rule['/'] === '/currents/*' && !rule.exclude)
  assert.ok(currentRule >= 0, 'ordinary current shares still open the app')
  for (const path of ['/currents/arran-rapids', '/currents/arran-rapids/*']) {
    const excluded = components.findIndex((rule) => rule['/'] === path && rule.exclude)
    assert.ok(excluded >= 0 && excluded < currentRule, `${path}: both app channels must land on the Beta web page`)
  }
  const tideRule = components.findIndex((rule) => rule['/'] === '/tides/*' && !rule.exclude)
  assert.ok(tideRule >= 0, 'ordinary tide shares still open the app')
  for (const slug of ['miyakejima-tsubota', 'maizuru-kyoto', 'maizuru']) {
    for (const path of [`/tides/${slug}`, `/tides/${slug}/*`]) {
      const excluded = components.findIndex((rule) => rule['/'] === path && rule.exclude)
      assert.ok(excluded >= 0 && excluded < tideRule, `${path}: unsupported app shares stay on the web`)
    }
  }
  console.log(`Passed ${checks} Worker endpoint checks at ${base}`)

} finally {
  await worker?.dispose()
}
