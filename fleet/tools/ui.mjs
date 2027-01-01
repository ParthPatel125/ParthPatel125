import { chromium } from 'playwright-core'
const [, , dir, url = 'http://localhost:5199/'] = process.argv
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] })
const run = async (name, vp, act) => {
  const c = await b.newContext(vp), p = await c.newPage(); p.on('pageerror', e => console.log(name, 'PAGEERROR', e.message)); p.on('console', m => m.type() === 'error' && console.log(name, m.text().slice(0, 300)))
  await p.goto(url); await p.waitForSelector('.ready', { timeout: 15000, state: 'attached' }); await p.waitForTimeout(1800); await act(p); await p.screenshot({ path: `${dir}/${name}.png` })
  if (name === 'u1') console.log(await p.evaluate(async () => { const f = window.fleet; f.renderer.setAnimationLoop(null); const gl = f.renderer.getContext(), px = new Uint8Array(4), T = []; for (let i = 0; i < 90; i++) { const a = performance.now(); f.frame(5 + i / 60, 1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); T.push(performance.now() - a) } T.splice(0, 15); T.sort((x, y) => x - y); return `frame ms at ${gl.drawingBufferWidth}x${gl.drawingBufferHeight}: p50 ${T[37].toFixed(1)} p95 ${T[71].toFixed(1)} calls ${f.renderer.info.render.calls} tris ${f.renderer.info.render.triangles}` }))
  await c.close()
}
await run('u1', { viewport: { width: 1440, height: 860 }, deviceScaleFactor: 2 }, async p => { await p.mouse.move(350, 520); await p.mouse.move(352, 522); await p.waitForTimeout(500) })
await run('u2', { viewport: { width: 1440, height: 860 }, deviceScaleFactor: 1 }, async p => { await p.click('#log button:nth-child(5)'); await p.waitForTimeout(2500) })
await run('u3', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, async p => { await p.tap('#log button:last-child').catch(e => console.log(e.message)); await p.waitForTimeout(2200) })
await run('u4', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, async () => {})
await b.close()
