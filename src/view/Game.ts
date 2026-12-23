import { Group, LoadingManager, Mesh, Vector3 } from 'three'
import { Haptics } from '../Haptics.ts'
import { Input } from '../Input.ts'
import { Sound } from '../Sound.ts'
import { readMuted, readQuilt, saveMuted, saveQuilt } from '../Storage.ts'
import { LEVELS } from '../levels.ts'
import type { Sheet } from '../levels.ts'
import { BEAT, Level, beat } from '../sim/Level.ts'
import { clamp, lerp, smooth } from '../sim/Noise.ts'
import { PUP, RULES, Run, STEP } from '../sim/Run.ts'
import type { Event } from '../sim/Run.ts'
import { Doll } from './Doll.ts'
import { Effects } from './Effects.ts'
import { loadFabrics } from './Fabric.ts'
import { Land } from './Land.ts'
import { LOOKS } from './Look.ts'
import { cloth, cord } from './Props.ts'
import { Puppy } from './Puppy.ts'
import type { Mood } from './Puppy.ts'
import { Stage } from './Stage.ts'
import { BUTTONS, RED, Runaway, Things, goal, kennel } from './Things.ts'

type State = 'title' | 'playing' | 'ended' | 'results' | 'paused'
/** Vibration: milliseconds on, off, on… */
const FEEL = { dash: [70, 40, 110], knock: [140, 50, 90], fall: [60, 60, 60], button: [45], spring: [35], stomp: [25], bash: [50], peg: [30], end: [60, 60, 60, 60, 160] }
/** Seconds for the view to ease out after the title, and for a cloth to cover the picture. */
const RISE = 1.1, WIPE = 0.42
/** Half the angle that the shorter side of the screen takes up, and how far the camera looks down. */
const HALF = 13 * Math.PI / 180, DOWN = 0.13
/** Metres across the picture, held upright and on its side. */
const ACROSS = { up: 14, wide: 26, low: 11.5 }

export class Game {
  static async create(app: HTMLElement, progress: (part: number) => void, ready: () => void) {
    const manager = new LoadingManager()
    const loaded = new Promise<void>((done, fail) => {
      manager.onProgress = (_, now, all) => progress(now / all * 0.9)
      manager.onLoad = done; manager.onError = url => fail(new Error(`Couldn't load ${url}`))
    })
    loadFabrics(manager)
    await loaded
    await document.fonts.load('700 54px "Grandstander Variable"') // for the numbers on the rulers
    const game = new Game(app)
    await game.stage.renderer.compileAsync(game.stage.scene, game.stage.camera)
    progress(1)
    game.start(ready)
    return game
  }

  readonly stage: Stage
  readonly input: Input
  run!: Run
  sheet!: Sheet
  private app: HTMLElement
  private land?: Land
  private things!: Things
  private pup = new Puppy()
  private doll = new Doll()
  private runaway = new Runaway()
  private effects = new Effects()
  private goal = goal()
  private kennel = kennel()
  private lead = new Group()
  private fray = new Group()
  private sound?: Sound
  private haptics = new Haptics(document.getElementById('thumbs')!)
  private state: State = 'title'
  private quilt = readQuilt()
  private squares: HTMLButtonElement[] = []
  private muted = readMuted()
  private calm = matchMedia('(prefers-reduced-motion: reduce)')
  private options = new URLSearchParams(location.search)

  private was = { x: 0, y: 0 }
  /** Where the camera is looking, how far ahead of him, the ground it's following, and how much of the picture it shows. */
  private eye = { x: 0, y: 0, ahead: 0, zoom: 1 }
  /** Time that hasn't been stepped yet, time since play began, and all the time there has been. */
  private owed = 0
  private played = 0
  private time = 0
  private since = 0
  private last = 0
  private jolt = 0
  private stride = 0
  private face: { mood: Mood; until: number } = { mood: 'open', until: 0 }
  /** The places that the runaway stops at, which one it's at, and how far it is towards the next. */
  private spots: { x: number; y: number }[] = []
  private at = 0
  private hop = 0
  private told = false
  private leaving?: { at: number; then: () => void }
  private toastEnds = 0
  private controller = new AbortController()
  private watch: ResizeObserver
  private frame = 0
  private stats?: HTMLElement
  private pace = { time: 0, frames: 0 }
  private ui: Record<(typeof IDS)[number], HTMLElement>

  private constructor(app: HTMLElement) {
    this.app = app
    this.ui = Object.fromEntries(IDS.map(id => [id, document.getElementById(id)!])) as typeof this.ui
    const canvas = app.querySelector('canvas')!
    this.stage = new Stage(canvas); this.stage.sky.up = 1
    this.stage.scene.add(this.pup.root, this.doll.root, this.runaway.root, this.effects.root, this.goal, this.kennel, this.lead, this.fray)
    // He looks a little bigger than the rules think he is, so near misses are misses.
    this.pup.root.scale.setScalar(1.2); this.doll.root.scale.setScalar(0.72); this.runaway.root.scale.setScalar(0.95)

    this.input = new Input(document.getElementById('thumbs')!, {
      pause: () => (this.state === 'paused' ? this.resume() : this.pause()),
      mute: () => this.mute(),
      touched: () => app.classList.add('touch'),
      playing: () => this.state === 'playing' || this.state === 'ended',
    })
    if (matchMedia('(pointer: coarse)').matches || this.options.has('touch')) app.classList.add('touch')

    const { signal } = this.controller, on = (id: string, act: () => void) => document.getElementById(id)!.addEventListener('click', act, { signal })
    on('go', () => this.go(this.next())); on('again', () => this.go(this.sheet)); on('restart', () => this.go(this.sheet)); on('onward', () => this.go(this.after())); on('resume', () => this.resume()); on('pause', () => this.pause()); on('mute', () => this.mute())
    on('home', () => this.home()); on('leave', () => this.home())
    on('back', () => { this.run.retreat(); this.resume() })
    this.sew()
    addEventListener('keydown', e => this.steer(e), { signal })
    for (const type of ['keydown', 'click', 'pointerup'] as const) addEventListener(type, () => this.wake(), { signal })
    addEventListener('blur', () => this.pause(), { signal })
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause(); else this.sound?.setActive(this.state !== 'paused') }, { signal })

    this.watch = new ResizeObserver(() => this.fit()); this.watch.observe(canvas)
    if (this.options.has('stats')) { this.stats = document.createElement('div'); this.stats.className = 'stats'; app.append(this.stats) }
    this.showMute(); for (const b of [this.ui.go, this.ui.onward, this.ui.again]) this.haptics.button(b)
    this.fit()
    const asked = LEVELS.find(l => l.id === this.options.get('level'))
    this.lay(asked ?? this.next())
    if (asked) this.launch(asked)
    else this.focus()
  }
  private start(ready: () => void) {
    this.last = performance.now()
    let first = true
    const loop = (now: number) => {
      this.frame = requestAnimationFrame(loop)
      const ms = now - this.last; this.last = now
      this.tick(Math.min(0.1, Math.max(0, ms / 1000)))
      if (first) { first = false; ready() } else this.stage.pace(ms)
      if (this.stats) this.count(ms)
    }
    this.frame = requestAnimationFrame(loop)
  }
  private count(ms: number) {
    const p = this.pace, { info } = this.stage.renderer
    p.time += ms; p.frames++
    if (p.time > 500) { this.stats!.textContent = `${Math.round(p.frames / p.time * 1000)} fps  ${info.render.calls} calls  ${Math.round(info.render.triangles / 1000)}k triangles  ${this.run.pup.x.toFixed(0)} m`; p.time = p.frames = 0 }
  }
  private fit() {
    const { clientWidth: w, clientHeight: h } = this.stage.renderer.domElement
    if (!w || !h) return
    this.stage.resize(w, h); this.input.clear()
  }

  // The quilt

  /** Whether a level can be played: it has been, or it's the next one. */
  private open(i: number) { return i === 0 || this.options.has('unlock') || !!this.quilt[LEVELS[i]!.id] || !!this.quilt[LEVELS[i - 1]!.id] }
  /** The first square that hasn't been sewn. Once they all have, it's the first again. */
  private next() { return LEVELS.find((l, i) => !this.quilt[l.id] && this.open(i)) ?? LEVELS[0]! }
  private after() { return LEVELS[LEVELS.indexOf(this.sheet) + 1] ?? LEVELS[0]! }
  /** Lays out the twelve squares. */
  private sew() {
    const next = this.next()
    this.squares = LEVELS.map((l, i) => {
      const b = document.createElement('button'), best = this.quilt[l.id], state = best ? 'sewn' : this.open(i) ? 'tacked' : 'paper'
      b.type = 'button'; b.className = 'square'; b.dataset.world = String(l.world + 1); b.dataset.square = state; b.disabled = state === 'paper'
      b.innerHTML = `<b>${l.id}</b><span aria-hidden="true">${(best?.buttons ?? []).map((got, n) => `<i style="--c:${BUTTONS[n]}"${got ? ' data-got' : ''}></i>`).join('')}</span>`
      b.setAttribute('aria-label', `${l.id} ${l.name}${best ? `, finished in ${clock(best.time)} with ${best.buttons.filter(Boolean).length} of 3 big buttons` : state === 'tacked' ? '' : ', not open yet'}`)
      b.addEventListener('click', () => this.go(l), { signal: this.controller.signal })
      return b
    })
    this.ui.quilt.replaceChildren(...this.squares)
    const all = LEVELS.every(l => this.quilt[l.id])
    this.ui.which.textContent = all ? 'Every square is sewn!' : `${next.id} ${next.name}`
    this.ui.go.firstElementChild!.textContent = Object.keys(this.quilt).length ? 'Carry on' : 'Go, Patch!'
  }
  private focus() { if (!this.app.classList.contains('touch')) this.squares[LEVELS.indexOf(this.next())]?.focus({ preventScroll: true }) }
  /** Arrow keys move between squares. */
  private steer(e: KeyboardEvent) {
    if (this.state !== 'title' || !e.code.startsWith('Arrow')) return
    const tall = matchMedia('(max-aspect-ratio: 1)').matches, along = e.code === 'ArrowRight' ? 1 : e.code === 'ArrowLeft' ? -1 : 0, down = e.code === 'ArrowDown' ? 1 : e.code === 'ArrowUp' ? -1 : 0
    const now = Math.max(0, this.squares.indexOf(document.activeElement as HTMLButtonElement)), to = this.squares[now + (tall ? along + down * 3 : along * 3 + down)]
    e.preventDefault(); if (to && !to.disabled) to.focus({ preventScroll: true })
  }

  // Screens

  private set(state: State) { this.state = state; this.since = 0; this.app.dataset.state = state }
  /** Sound can only start inside a press. */
  private wake() {
    try { this.sound ??= new Sound(this.muted) } catch { return }
    if (this.state !== 'paused') this.sound.setActive(true)
  }
  private mute() { this.muted = !this.muted; saveMuted(this.muted); this.wake(); this.sound?.setMuted(this.muted); this.showMute() }
  private showMute() { this.ui.mute.setAttribute('aria-pressed', String(this.muted)) }

  /** Builds a level, ready to play. */
  private lay(sheet: Sheet) {
    const level = new Level(sheet.drawing), look = LOOKS[sheet.world]!, { scene, key, fill, sky } = this.stage
    this.land?.dispose(); if (this.land) { scene.remove(this.land.root, this.things.root); this.things.dispose() }
    this.sheet = sheet; this.run = new Run(level, { chase: sheet.chase, tell: e => this.hear(e) })
    this.land = new Land(level, look, sheet.chase); this.things = new Things(this.run, look); scene.add(this.land.root, this.things.root)
    sky.low.set(look.sky.low); sky.high.set(look.sky.high); key.color.set(look.light.key); key.intensity = look.light.power; fill.color.set(look.light.above); fill.groundColor.set(look.light.below); fill.intensity = look.light.fill
    this.goal.position.set(level.finish.x + 0.4, level.finish.y, 0)
    const { x, y } = level.start
    this.kennel.position.set(x - 1.95, y, -0.5); this.kennel.rotation.y = 0.3
    this.was = { x, y }; this.eye = { x, y, ahead: 0, zoom: 1 }; this.owed = this.played = this.jolt = 0; this.face = { mood: 'open', until: 0 }; this.told = false
    this.pup.face(1); this.effects.clear(); this.doll.feel('open')

    // Where the runaway will stop: along the ground, and never in a gap.
    const ground = (x: number) => { let h = 0; while (level.land(x, h)) h++; return h }
    this.spots = []
    for (let x = Math.floor(level.start.x) + 3; x < level.wide; x += 3) { while (x < level.wide && !ground(x)) x++; if (x < level.wide) this.spots.push({ x: x + 0.5, y: ground(x) }) }
    this.spots.push({ x: level.wide + 6, y: this.spots.at(-1)!.y }, { x: level.wide + 30, y: this.spots.at(-1)!.y })
    this.at = 0; this.hop = 0

    // The ends that come loose in a chase.
    this.fray.clear(); this.fray.visible = sheet.chase
    if (sheet.chase) for (let i = 0; i < 18; i++) {
      const thread = new Mesh(cord([[0.3, 0, 0], [-0.4, 0.12, 0], [-0.8, -0.16, 0.1], [-1.3, 0.2, 0], [-1.7, -0.05, 0.05], [-2.1, 0.25, 0]], 0.06), cloth('cord', i % 3 ? look.land.color : look.land.top, 2))
      thread.position.set(0, i * 0.62 - 1.8, 1.1 - (i % 4) * 0.7); thread.frustumCulled = false; thread.castShadow = true; this.fray.add(thread)
    }
    this.lead.clear()
  }
  /** From the title it simply starts, if that level is the one in the picture. Any other time, a cloth covers the change. */
  private go(sheet: Sheet) {
    if (this.leaving || (this.state === 'results' && this.since < 0.4)) return
    this.wake()
    if (this.state === 'title' && sheet === this.sheet) { this.launch(sheet); return }
    this.cover(() => { this.lay(sheet); this.launch(sheet); this.played = RISE })
  }
  private home() { this.cover(() => { this.haptics.stop(); this.sew(); this.lay(this.next()); this.set('title'); this.focus() }) }
  private cover(then: () => void) { if (this.leaving) return; this.leaving = { at: this.time + WIPE, then }; this.ui.wipe.dataset.on = 'in' }
  private launch(sheet: Sheet) {
    const { options, run } = this, x = Number(options.get('x'))
    if (x > 0 && options.get('level') === sheet.id) {
      let col = Math.floor(clamp(x, 1, run.level.wide - 12)), y = 0
      while (!run.level.land(col, 0)) col++
      while (run.level.land(col, y)) y++
      Object.assign(run.pup, { x: col + 0.5, y }); this.was = { x: col + 0.5, y }; this.eye.x = col; this.eye.y = y; this.played = RISE; if (sheet.chase) run.undone = col - RULES.behind
      while (this.at < this.spots.length - 2 && this.spots[this.at]!.x < col + 5) this.at++
    }
    this.toast(''); this.set('playing'); this.input.clear(); this.sound?.setActive(true)
    ;(document.activeElement as HTMLElement | null)?.blur()
    this.seams()
  }
  private pause() {
    this.input.clear()
    if (this.state !== 'playing' || this.leaving) return
    this.set('paused'); this.haptics.stop(); this.sound?.rumble(0); this.sound?.setActive(false)
    this.ui.resume.focus({ preventScroll: true })
  }
  private resume() { if (this.state !== 'paused' || this.leaving) return; this.set('playing'); this.input.clear(); this.sound?.setActive(true); (document.activeElement as HTMLElement | null)?.blur() }

  private results() {
    const { ui, run, sheet } = this, { level, tally } = run, before = this.quilt[sheet.id], last = sheet === LEVELS.at(-1), test = this.options.has('x')
    const got = [0, 1, 2].map(i => run.buttons.has(i)), best = { time: Math.min(run.seconds, before?.time ?? Infinity), stitches: Math.max(run.got.size, before?.stitches ?? 0), buttons: got.map((g, i) => g || !!before?.buttons[i]) }
    // A run that started part of the way along doesn't count.
    if (!test) { this.quilt[sheet.id] = best; saveQuilt(this.quilt) }
    ui.end.textContent = last ? 'Caught it!' : 'Sewn on!'; ui.name.textContent = last ? 'Patch has his stitch back.' : `${sheet.id} ${sheet.name}`
    ui.clock.textContent = clock(run.seconds); ui.best.textContent = clock(best.time); ui.medal.hidden = !before || run.seconds >= before.time
    ui.sewn.textContent = `${run.got.size} of ${level.stitches.length}`; ui.dashes.textContent = String(tally.dashes)
    ui.found.innerHTML = got.map((g, i) => `<i style="--c:${BUTTONS[i]}"${g ? ' data-got' : ''}></i>`).join(''); ui.found.setAttribute('aria-label', `${got.filter(Boolean).length} of 3 big buttons`)
    ui.onward.firstElementChild!.textContent = last ? 'Back to the start' : 'Next'
    this.set('results')
    if (!this.app.classList.contains('touch')) ui.onward.focus({ preventScroll: true })
  }
  private toast(text: string, length = 1.3, small = false) { const { toast } = this.ui; toast.textContent = text; toast.classList.toggle('small', small); toast.toggleAttribute('data-show', !!text); this.toastEnds = this.time + length }

  // Playing

  private hear(event: Event) {
    const { effects, sound, haptics, run, things } = this, { pup, level } = run, look = LOOKS[this.sheet.world]!, feel = (mood: Mood, length: number) => { this.face = { mood, until: this.time + length } }
    switch (event.type) {
      case 'jump': sound?.jump(); effects.dust(pup.x, pup.y, look.land.top, 4, pup.face); break
      case 'land':
        if (event.on === 'spring') { sound?.boing(); haptics.play(FEEL.spring); things.sprung([Math.floor(pup.x), Math.floor(pup.x - PUP.half), Math.floor(pup.x + PUP.half)].find(x => level.cell(x, Math.round(pup.y) - 1) === 'S') ?? 0); feel('happy', 0.7); break }
        sound?.land(...look.paws); this.pup.land(0.9); effects.dust(pup.x, pup.y, look.land.top, 5); break
      case 'stitch': { const s = level.stitches[event.at]!; things.collect(event.at, this.time); sound?.stitch(event.nth, event.of); effects.sparkle(s.x, s.y + 0.5, event.nth === event.of ? '#ffc531' : RED, event.nth === event.of ? 14 : 6); this.seams(level.stitches[event.at]!.seam); break }
      case 'dash': sound?.dash(); haptics.play(FEEL.dash); this.toast('Patch dash!', 1); feel('happy', PUP.long); effects.dust(pup.x, pup.y, '#fff6e4', 14, pup.face); if (!this.calm.matches) this.jolt = 0.35; break
      case 'lost': sound?.lost(); this.seams(); if (!this.told) { this.told = true; this.toast('Don\'t lose the thread!', 1.4, true) } break
      case 'button': { const b = level.buttons[event.at]!; sound?.button(); haptics.play(FEEL.button); effects.burst(b.x, b.y + 0.6, [BUTTONS[event.at]!, '#fff3dc'], 0.7); feel('happy', 1); this.showButtons(); break }
      case 'patch': sound?.mend(); haptics.play(FEEL.button); effects.sparkle(pup.x, pup.y + 1, '#ff5a3c', 12); feel('happy', 0.9); this.toast('Good as new!', 1.1, true); break
      case 'peg': { const p = level.pegs[event.at]!; sound?.peg(); haptics.play(FEEL.peg); effects.sparkle(p.x + 0.5, p.y + 1.5, '#35a89c', 9); break }
      case 'stomp': sound?.squash(); haptics.play(FEEL.stomp); things.shoo(event.creature, -pup.face, true); effects.dust(pup.x, pup.y, '#c9b196', 9); feel('happy', 0.5); this.pup.land(0.8); break
      case 'bash': sound?.bash(); haptics.play(FEEL.bash); things.shoo(event.creature, pup.face, false); effects.burst(event.creature.x, event.creature.y + 0.4, event.creature.kind === 'moth' ? ['#c9b196', '#9a8270'] : ['#d8303f', '#4f9a3f']); if (!this.calm.matches) this.jolt = 0.5; break
      case 'burst': sound?.bash(); effects.burst(event.x, event.y, ['#e7b25c', '#fff3dc', '#c98a4b'], 0.9); if (!this.calm.matches) this.jolt = 0.5; break
      case 'drop': sound?.give(); break
      case 'knock': sound?.rip(); haptics.play(FEEL.knock); effects.burst(pup.x + pup.face * 0.4, pup.y + 1, ['#ff5a3c', '#fff3dc', '#e9d9b6']); feel('dizzy', 0.9); if (!this.calm.matches) this.jolt = 1; if (run.away > 0) this.toast('Back to the peg', 1, true); break
      case 'fall': sound?.fall(); haptics.play(FEEL.fall); feel('wide', 0.7); break
      case 'back': sound?.back(); this.was = { x: pup.x, y: pup.y }; this.face = { mood: 'open', until: 0 }; this.pup.face(1); effects.dust(pup.x, pup.y, '#fff6e4', 12); this.seams(); this.at = Math.max(0, this.spots.findIndex(s => s.x > pup.x + 5)); this.hop = 0; break
      case 'end': sound?.end(); haptics.play(FEEL.end); effects.burst(level.finish.x, level.finish.y + 2.4, ['#e8563f', '#ffc531', '#35a89c', '#fff3dc'], 2.4); this.doll.feel('happy'); this.set('ended'); break
    }
  }
  /** The row of stitches at the top: how much of this seam there is so far. */
  private seams(seam?: number) {
    const { run, ui } = this, all = seam === undefined ? [] : run.level.seams[seam]!, got = all.filter(i => run.got.has(i)).length
    if (ui.seam.childElementCount !== all.length && all.length) ui.seam.replaceChildren(...all.map(() => document.createElement('i')))
    ;[...ui.seam.children].forEach((c, i) => c.toggleAttribute('data-got', i < got))
    ui.seam.toggleAttribute('data-show', got > 0); this.showButtons()
  }
  private showButtons() { this.write('stitches', String(this.run.got.size)); [...this.ui.big.children].forEach((c, i) => c.toggleAttribute('data-got', this.run.buttons.has(i))) }

  private play(dt: number) {
    const { run } = this; this.played += dt; this.owed += dt
    while (this.owed >= STEP && !run.ended) { this.owed -= STEP; this.was = { x: run.pup.x, y: run.pup.y }; run.step(this.input.read()); if (this.options.has('dash')) run.pup.dash = 1 }
  }

  private tick(dt: number) {
    const calm = this.calm.matches
    if (this.leaving && this.time >= this.leaving.at) { const { then } = this.leaving; this.leaving = undefined; then(); this.ui.wipe.dataset.on = 'out' }
    if (this.state !== 'paused' || this.leaving) { this.time += dt; this.since += dt }
    if (this.toastEnds && this.time > this.toastEnds) { this.toastEnds = 0; this.ui.toast.removeAttribute('data-show') }
    if (this.state === 'playing') this.play(dt)
    else if (this.state === 'ended' && this.since > 1.5) this.results()
    this.draw(this.state === 'paused' ? 0 : dt, calm)
    this.stage.render(calm ? 0.8 : 1)
  }

  private draw(dt: number, calm: boolean) {
    const { run, stage, effects, time, eye } = this, { camera, width, height } = stage, { pup, level } = run, title = this.state === 'title', over = this.state === 'ended' || this.state === 'results', k = (rate: number) => 1 - Math.exp(-dt * rate)
    // Drawn just behind the rules, so that everything moves smoothly.
    const t = run.ended ? 1 : clamp(this.owed / STEP, 0, 1), far = Math.abs(pup.x - this.was.x) > 2, x = far ? pup.x : lerp(this.was.x, pup.x, t), y = far ? pup.y : lerp(this.was.y, pup.y, t)
    const upright = height > width, ratio = width / height, dash = run.dashing, look = LOOKS[this.sheet.world]!

    // The picture. The title is close in on Patch and his kennel, with room for the quilt beside them or above.
    const out = title ? 0 : calm ? 1 : smooth(0, RISE, this.played), wide = upright ? ACROSS.up : Math.max(ACROSS.wide, ACROSS.low * ratio), near = upright ? Math.max(7.2, 13.6 * ratio) : (height < 500 ? 8.8 : 8.1) * ratio
    eye.ahead += ((over ? (upright ? 0.9 : wide * 0.26) : pup.face * wide * (dash ? 0.2 : 1 / 6)) - eye.ahead) * k(over ? 3 : 2.6)
    const floor = pup.grounded ? pup.y : pup.y < eye.y - 0.5 ? pup.y + 0.5 : pup.y > eye.y + 4.4 ? pup.y - 4.4 : eye.y
    // At the end they move over, to make room for the results.
    eye.y += (Math.max(floor, 1.5) + (over && upright ? wide / ratio * 0.2 : 0) - eye.y) * k(pup.y < eye.y ? 7 : 4.5); eye.zoom += ((dash ? 1.16 : over ? 0.8 : 1) - eye.zoom) * k(dash ? 3 : 1.8)
    const across = lerp(near, wide * eye.zoom, out), tall = across / ratio, short = Math.min(across, tall)
    const start = level.start.x - 0.75, titleX = upright ? start - 0.45 : start + across * 0.25, titleY = level.start.y + tall * (upright ? 0.478 : 0.31)
    const playX = clamp(x + eye.ahead, across * 0.36, over ? Infinity : level.wide - across * 0.22), playY = eye.y + 2.2 + (upright ? tall * 0.035 : 0)
    const jolt = this.jolt * this.jolt, shake = (n: number) => jolt * 0.35 * Math.sin(time * n), cx = lerp(titleX, playX, out) + shake(61), cy = lerp(titleY, playY, out) + shake(73), away = short / 2 / Math.tan(HALF)
    this.jolt = Math.max(0, this.jolt - dt * 2.6)
    camera.fov = 2 * Math.atan(tall / 2 / away) * 180 / Math.PI; camera.far = away + 190; camera.updateProjectionMatrix()
    camera.position.set(cx, cy + Math.sin(DOWN) * away, Math.cos(DOWN) * away); camera.lookAt(cx, cy, 0)
    stage.shine(cx, cy, Math.max(across, tall) * 1.15)
    const spread = across / 2 / away

    this.land!.update(cx, away, spread, run.undone, time, calm)
    this.things.update({ time: run.time + (run.ended ? 0 : this.owed - STEP), clock: time, dt, from: cx - across * 0.62, to: cx + across * 0.62, calm })

    // Patch.
    const mood: Mood = time < this.face.until ? this.face.mood : over ? 'happy' : run.sheer ? 'wide' : 'open', waiting = !run.seconds || title
    this.pup.root.visible = run.away <= 0 && (calm || !run.safe || run.patched || run.safe * 8 % 1 < 0.72)
    this.pup.update({ x, y, vx: over ? 0 : pup.vx, vy: pup.vy, face: pup.face, grounded: pup.grounded, dashing: dash, patched: run.patched, sit: waiting && run.peg < 0, glad: over && this.since < 1.4 && this.state === 'ended', mood, dt, time, calm })
    if (dash && dt && !calm) effects.stream(x, y, pup.face, dt)
    if (pup.grounded && !over && this.state === 'playing') { this.stride += Math.abs(pup.vx) * dt; if (this.stride > 1.25) { this.stride = 0; this.sound?.paw(...look.paws); if (Math.abs(pup.vx) > 5) effects.dust(x - pup.face * 0.4, y, look.land.top, 1, pup.face) } }

    // His kennel at one end, and Denim waiting at the other. In a chase, the ground goes from under the kennel.
    const gone = Math.max(0, run.undone - level.start.x + 1.4)
    this.kennel.visible = Math.abs(level.start.x - cx) < across && gone < 6
    this.kennel.position.y = level.start.y - gone * gone * 0.5; this.kennel.rotation.z = gone * 0.16
    this.goal.visible = this.doll.root.visible = Math.abs(level.finish.x - cx) < across
    this.doll.root.position.set(level.finish.x + 1.5, level.finish.y, -0.25); this.doll.update(time, dt, over ? 1 : 0, -0.5, calm)
    this.leash(waiting && x < level.start.x + 0.5)

    this.flee(dt, x, across, pup.vx, over)
    if (this.sheet.chase) {
      const edge = run.undone, close = clamp(1 - (x - edge) / 15, 0, 1), going = this.state === 'playing' && run.seconds > 0 && edge < level.finish.x - 12
      this.fray.position.x = edge; this.fray.visible = edge > cx - across
      let h = 0; const col = Math.floor(edge) + 1; while (level.land(col, h)) h++
      this.fray.children.forEach((c, i) => { c.visible = c.position.y < h - 0.2; c.rotation.set(0, 0, 0.35 * Math.sin(time * 9 + i * 1.7) - 0.25); c.scale.x = 0.8 + 0.35 * Math.sin(time * 7 + i * 2.3) })
      if (going && dt && h) effects.unravel(edge, 0, h, [look.land.color, look.land.top], dt)
      this.sound?.rumble(going ? close : 0)
    }
    effects.update(dt)
    this.snips(cx, across)
    this.hint(run)
  }
  /** The runaway hops on as he gets near, and waits when he doesn't. */
  private flee(dt: number, x: number, across: number, vx: number, over: boolean) {
    const { spots, runaway, time } = this, last = this.sheet === LEVELS.at(-1), end = last ? spots.findIndex(s => s.x > this.run.level.finish.x - 1.5) : spots.length - 1, lead = across * 0.44
    this.at = Math.min(this.at, end)
    const a = spots[this.at]!, b = spots[Math.min(this.at + 1, end)]!
    if (this.hop > 0 || (a !== b && a.x < x + lead * (over ? 3 : 1))) { this.hop += dt * Math.max(9.5, Math.abs(vx) * 1.35) / Math.max(2, b.x - a.x); if (this.hop >= 1) { this.at++; this.hop = 0 } }
    const t = clamp(this.hop, 0, 1), caught = last && over
    runaway.root.visible = this.state !== 'title' || this.sheet.id === '1-1'
    if (caught) runaway.update(x + 0.75, this.run.pup.y + 0.35, 0.5 + 0.2 * Math.sin(time * 8), true, time)
    else runaway.update(lerp(a.x, b.x, t), lerp(a.y, b.y, t), t, false, time)
  }
  /** The lead, from the ring on his kennel to his collar. */
  private leash(on: boolean) {
    this.lead.visible = on
    if (!on || this.lead.children.length || !this.time) return
    const a = this.kennel.localToWorld(new Vector3(0.72, 0.22, 0.86)), b = this.pup.collar.getWorldPosition(new Vector3()), sag = Math.max(this.run.level.start.y + 0.16, Math.min(a.y, b.y) - 0.5)
    const mesh = new Mesh(cord([[a.x, a.y, a.z + 0.1], [lerp(a.x, b.x, 0.4), sag, 0.3], [lerp(a.x, b.x, 0.75), sag + 0.05, 0.2], [b.x, b.y, b.z]], 0.03, false, 30), cloth('cord', '#2f8fb0', 2))
    mesh.castShadow = true; mesh.frustumCulled = false; this.lead.add(mesh)
  }
  /** Scissors can be heard before they're seen. */
  private snips(cx: number, across: number) {
    if (this.state !== 'playing') return
    for (const c of this.run.level.creatures) if (c.kind === 'scissors' && Math.abs(c.x - cx) < across) { const now = beat(c, this.run.time), was = beat(c, this.run.time - STEP * 2); if (now < was && this.snipped !== c.x + Math.floor(this.run.time / BEAT)) { this.snipped = c.x + Math.floor(this.run.time / BEAT); this.sound?.snip(clamp(1.1 - Math.abs(c.x - this.run.pup.x) / across, 0.1, 1)) } }
  }
  private snipped = 0
  private hint(run: Run) {
    const touch = this.app.classList.contains('touch'), learn = this.state === 'playing' && this.sheet.id === '1-1' && !this.quilt['1-1'] && this.played > 0.5, { x } = run.pup
    const text = !learn ? '' : x < 7 ? (touch ? 'Hold › to run' : 'Hold → to run') : x < 21 ? (touch ? 'Hold the right side to jump. Longer is higher.' : 'Hold Space to jump. Longer is higher.') : x < 34 && !run.tally.dashes ? 'Get every stitch in a row for a Patch dash' : ''
    this.write('hint', text); this.ui.hint.toggleAttribute('data-show', !!text)
  }
  private write(id: 'stitches' | 'hint', text: string) { const e = this.ui[id]; if (e.textContent !== text) e.textContent = text }

  dispose() {
    cancelAnimationFrame(this.frame); this.controller.abort(); this.input.dispose(); this.watch.disconnect(); this.stats?.remove()
    this.stage.dispose(); this.haptics.stop(); this.sound?.setActive(false)
  }
}
const IDS = ['quilt', 'go', 'which', 'stitches', 'big', 'seam', 'toast', 'hint', 'end', 'name', 'clock', 'best', 'medal', 'sewn', 'dashes', 'found', 'onward', 'again', 'mute', 'resume', 'wipe'] as const
/** Minutes, seconds and tenths. */
const clock = (s: number) => `${Math.floor(s / 60)}:${(Math.floor(s * 10) / 10 % 60).toFixed(1).padStart(4, '0')}`
