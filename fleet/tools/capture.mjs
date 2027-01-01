// Films the scene for the README: a looping banner plus one still per month.
// node tools/capture.mjs <out dir> [url] [--soft] [--frames N]
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { mkdirSync } from 'node:fs'
const args = process.argv.slice(2), soft = args.includes('--soft'), fi = args.indexOf('--frames'), only = fi > -1 ? +args[fi + 1] : 0
const [out, url = 'http://localhost:5199/'] = args.filter((a, i) => !a.startsWith('--') && i !== fi + 1 || i === 0)
const W = 1200, H = 520, FPS = 12, LOOP = 8, N = only || FPS * LOOP
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ channel: process.env.CI ? undefined : 'chrome', args: soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--use-angle=metal', '--enable-gpu'] })
const open = async (shot, w, h) => {
  const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', e => { console.error(e.message); process.exit(1) })
  await p.goto(`${url}?shot=${shot}`); await p.waitForFunction(() => document.title === 'READY', null, { timeout: 120000 }); return p
}
let t0 = Date.now()
const p = await open('banner', W, H), frames = []; console.log('loaded', Date.now() - t0); t0 = Date.now()
for (let i = 0; i < N; i++) { await p.evaluate(t => window.fleet.frame(t, 1), i / FPS); frames.push(await p.screenshot({ type: 'png', timeout: 120000 })) }
console.log('ms per frame', (Date.now() - t0) / N)
if (!only) {
  const info = await sharp(frames, { join: { animated: true } }).webp({ quality: 34, effort: 4, loop: 0, delay: Math.round(1000 / FPS) }).toFile(`${out}/fleet.webp`); console.log('banner MB', (info.size / 1e6).toFixed(2))
  await sharp(frames[0]).webp({ quality: 82 }).toFile(`${out}/fleet-still.webp`)
  const months = await p.evaluate(() => window.fleet.ships.map(s => s.month)); await p.close()
  const s = await open(months[0], 640, 440)
  for (const m of months) { await s.evaluate(m => { const f = window.fleet; f.go(f.ships.find(s => s.month === m)); f.frame(2, 1e3); document.querySelector('#cap').innerHTML = `${f.hover().name} ${m.slice(0, 4)}<b>${f.hover().commits}</b>` }, m); await sharp(await s.screenshot({ type: 'png', timeout: 120000 })).webp({ quality: 82 }).toFile(`${out}/${m}.webp`) }
}
await b.close()
