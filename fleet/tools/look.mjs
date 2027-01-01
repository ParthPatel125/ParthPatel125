// quick look: node tools/look.mjs <url query> <out.png> [w] [h] [t]
import { chromium } from 'playwright-core'
const [, , query, out, w = 1600, h = 760, t = 2] = process.argv
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] })
const p = await b.newPage({ viewport: { width: +w, height: +h } })
p.on('console', m => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 900))); p.on('pageerror', e => { console.log('PAGEERROR', e.message); process.exit(1) })
await p.goto(`http://localhost:5199/?${query}`); await p.waitForFunction(() => document.title === 'READY', null, { timeout: 12000 }).catch(() => console.log('not ready'))
await p.evaluate((t) => window.fleet?.frame(t, 1), +t); await p.screenshot({ path: out }); await b.close()
