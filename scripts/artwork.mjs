// Takes the icons and the social card from the running game: npm run artwork [-- URL]. See docs/artwork.md.
// Needs `npm run dev` running (default http://localhost:5173/), Playwright's headless Chromium or Chrome, and playwright-core (npx fetches it).
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..'), URL_ = process.argv[2] ?? 'http://localhost:5173/'
const cache = join(homedir(), 'Library/Caches/ms-playwright')
const BIN = [process.env.CHROME_BIN, ...(existsSync(cache) ? readdirSync(cache).filter(d => d.startsWith('chromium_headless_shell-')).map(d => join(cache, d, 'chrome-headless-shell-mac-arm64/chrome-headless-shell')) : []), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => p && existsSync(p))
if (!BIN) throw new Error('No Chrome found: set CHROME_BIN')
const profile = mkdtempSync(join(tmpdir(), 'artwork-')), portFile = join(profile, 'DevToolsActivePort')
const chrome = spawn(BIN, ['--headless', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--mute-audio', 'about:blank'], { stdio: 'ignore' })
const sleep = ms => new Promise(r => setTimeout(r, ms))

try {
  for (let t = 0; !existsSync(portFile) || !readFileSync(portFile, 'utf8').includes('\n'); t++) { if (t > 100) throw new Error('Chrome did not start'); await sleep(100) }
  const port = readFileSync(portFile, 'utf8').split('\n')[0]
  const target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page')
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
  let id = 0
  const pending = new Map()
  ws.onmessage = ({ data }) => { const m = JSON.parse(data), call = pending.get(m.id); if (!call) return; pending.delete(m.id); m.error ? call.rej(new Error(m.error.message)) : call.res(m.result) }
  const send = (method, params = {}) => new Promise((res, rej) => { const n = ++id; pending.set(n, { res, rej }); ws.send(JSON.stringify({ id: n, method, params })) })
  const run = async expression => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  const open = async (query, width, height, scale) => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false })
    await send('Page.navigate', { url: URL_ + query })
    await sleep(500)
    for (let t = 0; !(await run(`!!window.game && !!document.querySelector('#splash.done')`)); t++) { if (t > 200) throw new Error(`The game did not load from ${URL_} (it must be the dev server)`); await sleep(100) }
    await sleep(600)
  }
  const shot = async (file, clip, options = {}) => { writeFileSync(join(ROOT, file), Buffer.from((await send('Page.captureScreenshot', { format: 'png', clip, ...options })).data, 'base64')); console.log(file) }
  await send('Page.enable')

  // The icon: just his face. iOS and Android cut their own corners.
  await open('?level=1-1', 512, 512, 2)
  await run(`(() => {
    game.tick = () => {}
    document.querySelectorAll('#hud, .top').forEach(e => e.style.display = 'none')
    const { stage, pup } = game, { camera } = stage
    for (const c of stage.scene.children) if (!c.isLight && c !== pup.root && !c.isCamera && c.type !== 'Object3D') c.visible = false
    stage.sky.low.set('#35a89c'); stage.sky.high.set('#1c6f6c')
    for (let i = 0; i < 60; i++) pup.update({ x: 0, y: 0, vx: 0, vy: 0, face: 1, grounded: true, dashing: false, patched: true, sit: true, glad: false, mood: 'open', dt: 1 / 60, time: 1, calm: true })
    pup.root.scale.setScalar(1); pup.root.rotation.y = -0.95
    const at = pup.head.getWorldPosition(camera.position.clone())
    camera.fov = 14; camera.position.set(at.x + 0.02, at.y + 0.4, 5.3); camera.lookAt(at.x + 0.02, at.y + 0.07, 0); camera.updateProjectionMatrix(); stage.shine(at.x, at.y, 3); stage.render(1)
  })()`)
  await sleep(300)
  await shot('brand/icon.png', { x: 0, y: 0, width: 512, height: 512, scale: 1 })
  for (const [name, size] of [['favicon-32', 32], ['apple-touch-icon', 180], ['icon-192', 192], ['icon-512', 512]]) execFileSync('sips', ['-z', size, size, join(ROOT, 'brand/icon.png'), '--out', join(ROOT, `public/assets/ui/${name}.png`)])

  // The social card: Patch in the middle of a leap.
  await open('?level=1-1&x=57', 1200, 630, 1)
  await run(`(() => {
    game.tick = () => {}
    const { run, eye } = game, { pup } = run, at = { x: 74.1, y: 6.5 }
    document.querySelectorAll('#hud, .top').forEach(e => e.style.visibility = 'hidden')
    run.step = () => {}; run.seconds = 1; run.time = 0.4; game.played = 9; game.state = 'playing'
    Object.assign(pup, { ...at, vx: 7, vy: 3, grounded: false, face: 1 }); game.was = { ...at }
    game.face = { mood: 'happy', until: 1e9 }
    for (let i = 0; i < 40; i++) { Object.assign(eye, { x: 72, y: 4.3, ahead: -2.35, zoom: 0.54 }); game.time += 1 / 60; game.hop = 0; game.draw(1 / 60, false) }
    game.runaway.root.visible = game.things.thread.visible = false; for (const p of game.things.pegs) p.root.visible = false; game.stage.render(1)
    const logo = document.querySelector('.logo').cloneNode(); logo.className = ''
    logo.style.cssText = 'position:absolute;z-index:8;left:8px;top:16px;width:640px;height:auto;filter:drop-shadow(0 8px 14px rgb(8 32 24 / 0.5))'
    const line = document.createElement('p'); line.textContent = 'Leap seam to seam.'
    line.style.cssText = 'position:absolute;z-index:8;left:8px;top:412px;width:640px;margin:0;text-align:center;color:#fff;font-size:42px;font-weight:800;text-shadow:0 3px 0 rgb(8 32 24 / 0.8),0 0 18px rgb(8 32 24 / 0.8)'
    game.app.append(logo, line)
  })()`)
  await sleep(300)
  await shot('public/assets/img/og-image.jpg', { x: 0, y: 0, width: 1200, height: 630, scale: 1 }, { format: 'jpeg', quality: 88 })
  ws.close()
} finally {
  chrome.kill('SIGKILL')
  rmSync(profile, { recursive: true, force: true, maxRetries: 4 })
}
