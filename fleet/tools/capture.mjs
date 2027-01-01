// Draws the README picture: node tools/capture.mjs <out dir> [url] [--soft]
// fleet.webp is an 8 second loop, fleet-still.webp is one sharp frame (shown to people who turn motion off).
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { mkdirSync } from 'node:fs'
const soft = process.argv.includes('--soft'), [out, url = 'http://localhost:5199/'] = process.argv.slice(2).filter(a => !a.startsWith('--'))
const FPS = 8, LOOP = 8, W = 1200, H = Math.round(W * .38)
mkdirSync(out, { recursive: true })
const b = await chromium.launch({ channel: process.env.CI ? undefined : 'chrome', args: soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--use-angle=metal', '--enable-gpu'] })
const open = async (ss, scale) => {
  const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: scale }); p.on('pageerror', e => { console.error(e.message); process.exit(1) })
  await p.goto(`${url}?w=${W}&ss=${ss}`); await p.waitForFunction(() => document.title === 'READY', null, { timeout: 180000 }); return p
}
const shot = async (p) => p.screenshot({ type: 'png', timeout: 180000 })
const s = await open(4, 2); await sharp(await shot(s)).greyscale().webp({ quality: 90 }).toFile(`${out}/fleet-still.webp`); await s.close()
const p = await open(3, 1), frames = [], t0 = Date.now()
for (let i = 0; i < FPS * LOOP; i++) { await p.evaluate(t => window.fleet.frame(t), 2 + i / FPS); frames.push(await sharp(await shot(p)).greyscale().toColourspace('srgb').png().toBuffer()) }
console.log('ms per frame', Math.round((Date.now() - t0) / frames.length)); await b.close()
const i = await sharp(frames, { join: { animated: true } }).webp({ quality: 36, effort: 5, loop: 0, delay: 1000 / FPS }).toFile(`${out}/fleet.webp`)
console.log('loop MB', (i.size / 1e6).toFixed(2))
