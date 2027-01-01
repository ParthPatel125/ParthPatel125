import { chromium } from 'playwright-core'
const [, , out, t = 2, w = 1200, extra = ''] = process.argv
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] })
const p = await b.newPage({ viewport: { width: +w, height: Math.round(w * .44) }, deviceScaleFactor: 2 })
p.on('console', m => m.type() === 'error' && console.log(m.text().slice(0, 1200))); p.on('pageerror', e => { console.log('PAGEERROR', e.message); process.exit(1) })
await p.goto(`http://localhost:5199/?w=${w}&t=${t}&today=2026-12-31${extra}`); await p.waitForFunction(() => document.title === 'READY', null, { timeout: 15000 }); await p.screenshot({ path: out }); await b.close()
