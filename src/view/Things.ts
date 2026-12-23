import { BoxGeometry, CanvasTexture, CapsuleGeometry, Color, CylinderGeometry, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, Path, Quaternion, SRGBColorSpace, Shape, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three'
import type { BufferGeometry, MeshStandardMaterial, Object3D } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { REEL, SNIP, BEAT, beat, flit, where } from '../sim/Level.ts'
import type { Creature, Level, Mover } from '../sim/Level.ts'
import { clamp, hash, lerp, smooth } from '../sim/Noise.ts'
import { RULES } from '../sim/Run.ts'
import type { Run } from '../sim/Run.ts'
import { plain } from './Fabric.ts'
import { BACK, FRONT } from './Land.ts'
import type { Look } from './Look.ts'
import { Maker, ball, cloth, cord, cut, drape, hard, hem, lathe, seam, stuff } from './Props.ts'

const TAU = Math.PI * 2, MIDDLE = (FRONT + BACK) / 2, DEEP = FRONT - BACK
export const BUTTONS = ['#ffc531', '#35b8ab', '#f0397a']
export const RED = '#ff2f45'

const made = new Map<string, Group>()
const once = (key: string, make: () => Group) => { if (!made.has(key)) made.set(key, make()); return made.get(key)!.clone() }

/** A mattress spring with a red cap. The coil is 1 m tall, to be scaled. */
const spring = () => once('spring', () => {
  const group = new Group()
  group.add(new Maker().add(hard('#dfe5ec', 0.3, 0.3), cord(Array.from({ length: 49 }, (_, i) => { const a = i / 12 * TAU; return [Math.cos(a) * 0.34, i / 48, Math.sin(a) * 0.34] as [number, number, number] }), 0.05, false, 160)).build(),
    new Maker().add(hard('#d8303f', 0.22), lathe([[0, -0.14], [0.48, -0.14], [0.54, -0.07], [0.5, 0], [0, 0.02]], 30)).add(cloth('felt', '#fff3dc', 2), hem(0.4, 0.015, 12, 0.13, 0.026, true)).build())
  return group
})
/** Four holes, a rim, and thread through the middle. */
export const button = (color: string) => once(`b${color}`, () => new Maker()
  .add(hard(color, 0.25), lathe([[0, -0.07], [0.52, -0.07], [0.6, 0], [0.58, 0.1], [0.48, 0.12], [0.42, 0.06], [0, 0.06]], 34).rotateX(Math.PI / 2))
  .add(hard('#3a2440', 0.8), ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, y]) => new CylinderGeometry(0.07, 0.07, 0.17, 12).rotateX(Math.PI / 2).translate(x! * 0.15, y! * 0.15, 0)))
  .add(cloth('felt', '#fff3dc', 2), ...[-1, 1].map(s => new CapsuleGeometry(0.028, 0.4, 3, 6).rotateZ(s * Math.PI / 4).translate(0, 0, 0.075))).build())
/** A felt patch to sew back on. */
const patch = () => once('patch', () => new Maker().add(cloth('felt', '#ff5a3c', 1, 0.15), cut(Array.from({ length: 28 }, (_, i) => { const a = i / 28 * TAU; return [Math.cos(a) * 0.4, Math.sin(a) * 0.4] as [number, number] }), 0.14, 0.05))
  .add(cloth('felt', '#fff3dc', 2), ...Array.from({ length: 11 }, (_, i) => new CapsuleGeometry(0.024, 0.13, 2, 5).translate(0, 0.37, 0.08).rotateZ(i / 11 * TAU))).build())
/** A wooden clothes peg as tall as he is, holding a flag. */
function peg() {
  const root = new Group(), wood = cloth('wood', '#e2b678', 1), half = (s: number) => cut([[0.02, 0], [0.2, 0.05], [0.19, 0.75], [0.12, 0.95], [0.17, 1.15], [0.12, 1.7], [0.02, 1.7]].map(([x, y]) => [x! * s, y!] as [number, number]), 0.26, 0.03)
  root.add(new Maker().add(wood, half(1), half(-1)).add(hard('#c3cad3', 0.25, 0.9), new TorusGeometry(0.11, 0.035, 8, 20).translate(0, 0.95, 0.15), cord([[-0.18, 0.72, 0.15], [0, 0.95, 0.17], [0.18, 1.2, 0.15]], 0.03)).build())
  const flag = new Group(); flag.position.set(0.08, 1.5, 0.05)
  flag.add(new Maker().add(cloth('felt', '#35a89c', 1, 0.08), cut([[0, 0.24], [0.95, 0], [0, -0.24]], 0.07, 0.02)).add(cloth('felt', '#fff3dc', 2), seam([[0.08, 0.15, 0.045], [0.7, 0, 0.045], [0.08, -0.15, 0.045]], 0.13, 0.016)).build()); root.add(flag)
  return root
}

/** One stitch of loose knitting, a metre wide. */
const loose = (color: string, n: number) => once(`l${color}${n}`, () => {
  const wool = cloth('knit', color, 1, 0.16), maker = new Maker().add(wool, drape(stuff(new RoundedBoxGeometry(1.02, 0.34, DEEP - 0.7, 3, 0.15), 0.03, 4).translate(0, -0.17, MIDDLE + 0.2), 1.5))
  for (let i = 0; i < 2; i++) { const x = -0.25 + i * 0.5, long = 0.35 + 0.5 * hash(i, n, 3), z = FRONT - 0.25; maker.add(cloth('cord', color, 1, 0.16), cord([[x, -0.2, z], [x + 0.08, -0.28 - long * 0.4, z + 0.06], [x - 0.09, -0.28 - long * 0.75, z], [x + 0.05, -0.28 - long, z + 0.04]], 0.032)) }
  return maker.build()
})
/** A square of a wall that's only tacked up. */
const tacked = () => once('tacked', () => new Maker().add(cloth('hessian', '#e7b25c', 1.4), stuff(new RoundedBoxGeometry(0.94, 0.96, DEEP - 0.9, 3, 0.09), 0.02, 3).translate(0, 0.5, MIDDLE + 0.1))
  .add(cloth('felt', '#fff3dc', 2), ...[-1, 1].map(s => new CapsuleGeometry(0.045, 0.62, 3, 6).rotateZ(s * Math.PI / 4).translate(0, 0.5, FRONT - 0.3))).build())

let marks: MeshStandardMaterial | undefined
/** A wooden ruler, threaded onto a string. */
const ruler = (half: number) => once(`r${half}`, () => {
  marks ??= plain('#fff', { map: painted(1024, 128, (c, w, h) => {
    c.fillStyle = '#eebb58'; c.fillRect(0, 0, w, h)
    for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(${i % 3 ? '120,70,20' : '255,235,170'},${0.05 + 0.06 * hash(i, 1, 5)})`; c.fillRect(0, hash(i, 2, 5) * h, w, 1 + hash(i, 3, 5) * 3) }
    c.fillStyle = '#3a2414'
    for (let i = 0; i <= 60; i++) c.fillRect(i * w / 60 - 2, 0, 4, i % 10 === 0 ? 62 : i % 5 === 0 ? 46 : 30)
    c.font = '700 54px Grandstander Variable, sans-serif'; c.textAlign = 'center'
    for (let i = 1; i < 6; i++) c.fillText(String(i), i * w / 6, 116)
  }) })
  const wood = cloth('wood', '#eebb58', 1), group = new Group(), box = new Mesh(new RoundedBoxGeometry(half * 2, 0.36, 2, 3, 0.07).translate(0, -0.18, 0), [wood, wood, wood, wood, marks, wood])
  box.castShadow = box.receiveShadow = true; box.frustumCulled = false; group.add(box)
  return group
})
/** A cotton reel, lying down so that it rolls. */
const reel = (thread: string) => once(`o${thread}`, () => new Maker()
  .add(cloth('wood', '#d9a66a', 1), ...[-1, 1].map(s => lathe([[0.16, -0.12], [REEL - 0.04, -0.12], [REEL, -0.08], [REEL, 0.08], [REEL - 0.04, 0.12], [0.16, 0.12]], 32).rotateX(Math.PI / 2).translate(0, 0, s * 0.72)))
  .add(cloth('cord', thread, 2), lathe([[0.2, -0.62], [0.6, -0.6], [0.63, -0.3], [0.61, 0], [0.64, 0.3], [0.6, 0.6], [0.2, 0.62]], 30).rotateX(Math.PI / 2)).add(hard('#4a2f1c', 0.8), new CylinderGeometry(0.17, 0.17, 1.7, 16).rotateX(Math.PI / 2))
  .add(cloth('felt', '#e8563f', 2), ...[0, 1, 2, 3].map(i => ball(0.075, 10).scale(1, 1, 0.4).translate(Math.cos(i * Math.PI / 2) * 0.46, Math.sin(i * Math.PI / 2) * 0.46, 0.85))).build())

function moth() {
  const root = new Group(), fur = cloth('felt', '#9a8270', 3)
  root.add(new Maker().add(fur, stuff(ball(0.3, 24).scale(0.85, 1.15, 0.8), 0.02, 9, 0.015)).add(cloth('felt', '#efe0c4', 2), stuff(ball(0.25, 20).scale(1.15, 0.6, 1), 0.02, 9, 0.02).translate(0, 0.15, 0.03))
    .add(hard('#ffffff', 0.3), ...[-1, 1].map(s => ball(0.12, 16).translate(s * 0.12, 0.3, 0.22))).add(hard('#1c1730', 0.2), ...[-1, 1].map(s => ball(0.055, 12).translate(s * 0.1, 0.29, 0.325)))
    .add(fur, ...[-1, 1].map(s => new BoxGeometry(0.2, 0.05, 0.06).rotateZ(s * 0.45).translate(s * 0.13, 0.43, 0.28)))
    .add(cloth('felt', '#5d4a40', 2), ...[-1, 1].map(s => cord([[s * 0.06, 0.36, 0.1], [s * 0.16, 0.54, 0.12], [s * 0.34, 0.6, 0.12]], 0.022)), ...[-1, 1].map(s => ball(0.045, 8).translate(s * 0.35, 0.6, 0.12)))
    .add(hard('#ffffff', 0.3), ...[-1, 1].map(s => cut([[-0.035, 0], [0.035, 0], [0, -0.1]], 0.03, 0.005).translate(s * 0.05, 0.18, 0.3))).build())
  for (const s of [-1, 1]) {
    const wing = new Group(), side = (points: [number, number][]) => points.map(([x, y]) => [x * s, y] as [number, number])
    wing.add(new Maker().add(cloth('felt', '#c9b196', 1), cut(side([[0, 0.1], [0.3, 0.42], [0.7, 0.52], [0.8, 0.32], [0.6, 0.02], [0, -0.02]]), 0.08, 0.03)).add(cloth('felt', '#b0937a', 1), cut(side([[0, 0.02], [0.52, -0.02], [0.56, -0.25], [0.34, -0.42], [0.1, -0.22]]), 0.08, 0.03).translate(0, 0, -0.04))
      .add(cloth('felt', '#fff3dc', 2), seam([[s * 0.12, 0.13, 0.05], [s * 0.36, 0.35, 0.05], [s * 0.68, 0.42, 0.05]], 0.13, 0.018)).add(cloth('felt', '#e8563f', 2), ball(0.09, 14).scale(1, 1, 0.35).translate(s * 0.57, 0.28, 0.04)).build())
    wing.position.set(s * 0.14, 0.02, -0.04); root.add(wing)
  }
  return root
}
/** The kind shaped like a tomato. */
const pincushion = () => once('pins', () => {
  const lobes = Array.from({ length: 8 }, (_, i) => { const a = i / 8 * TAU; return ball(0.26, 18).scale(0.92, 0.98, 0.92).translate(Math.cos(a) * 0.2, 0.25, Math.sin(a) * 0.2) }), maker = new Maker().add(cloth('felt', '#d8303f', 2), ...lobes)
    .add(cloth('felt', '#4f9a3f', 1), ...Array.from({ length: 5 }, (_, i) => ball(0.13, 12).scale(1.5, 0.25, 0.55).translate(0.15, 0.48, 0).rotateY(i / 5 * TAU)))
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, lean = i ? 0.35 + 0.45 * ((i * 7) % 5) / 5 : 0, put = (g: BufferGeometry) => g.rotateZ(-lean).rotateY(a).translate(Math.cos(a) * lean * 0.3, 0.36, -Math.sin(a) * lean * 0.3)
    maker.add(hard('#eef2f5', 0.3, 0.3), put(new CylinderGeometry(0.014, 0.014, 0.44, 6).translate(0, 0.22, 0))).add(hard(['#ffffff', '#ffc531', '#35b8ab', '#7a4fc0'][i % 4]!, 0.2), put(ball(0.062, 12).translate(0, 0.45, 0)))
  }
  return maker.build()
})
/** Hung by the handles, with the blades down. The pivot is at the origin. */
function scissors() {
  const root = new Group(), steel = hard('#e3e9ef', 0.3, 0.25)
  for (const s of [-1, 1]) {
    const blade = new Group(); blade.position.z = s * 0.05
    const ring = new TorusGeometry(0.27, 0.085, 10, 26).scale(1, 1.25, 1).translate(-s * 0.32, 0.92, 0)
    blade.add(new Maker().add(steel, cut([[s * 0.02, -2.1], [s * 0.24, -0.35], [s * 0.16, 0.3], [-s * 0.13, 0.55], [-s * 0.2, 0.4], [-s * 0.06, 0]], 0.09, 0.025)).add(hard(s > 0 ? '#ff8a2c' : '#ff7a1c', 0.3), ring).build()); root.add(blade)
  }
  root.add(new Maker().add(hard('#7d8794', 0.3, 0.8), new CylinderGeometry(0.1, 0.1, 0.26, 16).rotateX(Math.PI / 2)).build())
  return root
}

function painted(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h
  draw(canvas.getContext('2d')!, w, h)
  const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace; map.anisotropy = 8
  return map
}

/** The runaway stitch: a loop of red thread with two dots for eyes. It's never frightened, only pleased with itself. */
export class Runaway {
  readonly root = new Group()
  private loop = new Group()
  constructor() {
    const red = cloth('cord', RED, 2, 0.35)
    this.loop.add(new Maker().add(red, cord([[-0.34, 0.02, 0], [-0.12, 0.06, 0.05], [0.16, 0.3, 0.06], [0.24, 0.62, 0.02], [0, 0.82, -0.02], [-0.24, 0.62, -0.02], [-0.16, 0.3, -0.05], [0.12, 0.06, -0.05], [0.36, 0.02, 0]], 0.085, false, 80), ...[-0.35, 0.37].map(x => ball(0.085, 12).translate(x, 0.02, 0)))
      .add(hard('#ffffff', 0.3), ...[-1, 1].map(s => ball(0.095, 16).translate(s * 0.1 + 0.03, 0.72, 0.09))).add(hard('#1c1730', 0.2), ...[-1, 1].map(s => ball(0.048, 12).translate(s * 0.1 + 0.05, 0.72, 0.165)))
      .add(cloth('felt', '#8a1020', 2), cord([[-0.06, 0.57, 0.12], [0.03, 0.535, 0.13], [0.13, 0.58, 0.12]], 0.016)).build())
    this.root.add(this.loop)
  }
  /** `hop` is how far through a hop it is, from 0 to 1. */
  update(x: number, y: number, hop: number, dizzy: boolean, time: number) {
    const up = Math.sin(hop * Math.PI)
    this.root.position.set(x, y + up * 1.1, 0.1)
    this.loop.scale.set(1.15 - up * 0.2, 0.95 + up * 0.3, 1.1); this.loop.rotation.set(0, dizzy ? time * 9 : 0.25, 0.16 * Math.sin(time * 9) - up * 0.2)
  }
}

interface Stray { root: Object3D; vx: number; vy: number; fall: number; spin: number; age: number }
const m4 = new Matrix4(), q = new Quaternion(), at = new Vector3(), size = new Vector3(), Z = new Vector3(0, 0, 1), tint = new Color()

/** Everything you can touch, for one run. */
export class Things {
  readonly root = new Group()
  private run: Run
  private level: Level
  private thread: InstancedMesh
  private buttons: Group[]
  private patches: Group[]
  private pegs: { root: Group; up: number }[]
  private springs = new Map<number, { root: Group; press: number }>()
  private knitting: { root: Group; key: number; fall: number }[] = []
  private walls: { root: Group; key: number }[] = []
  private movers: { root: Group; moves: Object3D; of: Mover; dip: number }[]
  private creatures = new Map<Creature, Group>()
  private strays: Stray[] = []
  /** When each stitch was collected, for it to fly up. */
  private taken = new Map<number, number>()
  /** Lies the way the trail goes. */
  private angles: number[]

  constructor(run: Run, look: Look) {
    this.run = run; const level = this.level = run.level
    const put = <T extends Object3D>(o: T, x: number, y: number, z = 0) => { o.position.set(x, y, z); this.root.add(o); return o }
    this.angles = level.stitches.map((s, i) => { const seam = level.seams[s.seam]!, k = seam.indexOf(i), a = level.stitches[seam[Math.max(0, k - 1)]!]!, b = level.stitches[seam[Math.min(seam.length - 1, k + 1)]!]!; return Math.atan2(b.y - a.y, b.x - a.x) })
    this.thread = new InstancedMesh(new CapsuleGeometry(0.14, 0.62, 5, 12).rotateZ(Math.PI / 2), plain('#ffffff', { roughness: 0.55, emissive: new Color('#7a0012'), emissiveIntensity: 0.5 }), level.stitches.length)
    this.thread.instanceMatrix.setUsage(DynamicDrawUsage); this.thread.castShadow = true; this.thread.frustumCulled = false; this.root.add(this.thread)
    // The last one of a seam is gold: it's the one that starts the dash.
    level.stitches.forEach((s, i) => this.thread.setColorAt(i, tint.set(i === level.seams[s.seam]!.at(-1) ? '#ffc531' : RED)))
    this.buttons = level.buttons.map((b, i) => put(button(BUTTONS[i]!), b.x, b.y + 0.62, 0.1))
    this.patches = level.patches.map(b => put(patch(), b.x, b.y + 0.6, 0.1))
    this.pegs = level.pegs.map(p => ({ root: put(peg(), p.x, p.y - 0.02, -0.85), up: 0 }))
    for (let y = 0; y < level.tall; y++) for (let x = 0; x < level.wide; x++) {
      const sign = level.cell(x, y), key = run.key(x, y)
      if (sign === 'S') this.springs.set(x, { root: put(spring(), x + 0.5, y, 0), press: 0 })
      else if (sign === '~') this.knitting.push({ root: put(loose(look.land.fabric === 'wood' ? '#7fc4b8' : '#ffd0dc', x % 3), x + 0.5, y + 1), key, fall: 0 })
      else if (sign === '%') this.walls.push({ root: put(tacked(), x + 0.5, y), key })
    }
    this.movers = level.movers.map((of, i) => {
      const root = new Group(); this.root.add(root)
      if (of.kind === 'reel') { root.position.set(0, of.y + REEL, 0); const moves = reel(['#35a89c', '#7a4fc0', '#f0397a'][i % 3]!); root.add(moves); return { root, moves, of, dip: 0 } }
      const string = new Mesh(new CylinderGeometry(0.035, 0.035, 1, 6).rotateZ(Math.PI / 2), hard('#fff3dc', 0.9)), long = of.to - of.from + of.half * 2 + 0.6
      string.scale.x = long; string.position.set(of.x, -0.18, 0); string.frustumCulled = false
      const beads = [-1, 1].map(s => { const b = new Mesh(new SphereGeometry(0.2, 18, 12), hard(BUTTONS[i % 3]!, 0.3)); b.position.set(of.x + s * long / 2, -0.18, 0); b.castShadow = true; return b })
      const moves = ruler(of.half); root.add(string, ...beads, moves); root.position.y = of.top
      return { root, moves, of, dip: 0 }
    })
    for (const c of level.creatures) this.creatures.set(c, put(c.kind === 'moth' ? moth() : c.kind === 'pins' ? pincushion() : scissors(), c.x, c.y))
  }

  collect(i: number, time: number) { this.taken.set(i, time) }
  sprung(x: number) { const s = this.springs.get(x); if (s) s.press = 1 }
  /** A creature has gone: jumped on, or knocked away by a dash. */
  shoo(c: Creature, away: number, stomped: boolean) {
    const root = this.creatures.get(c); if (!root) return
    const copy = root.clone(); this.root.add(copy); root.visible = false
    this.strays.push({ root: copy, age: 0, ...(stomped ? { vx: 0, vy: -3, fall: 26, spin: away * 5 } : { vx: away * 13, vy: 11, fall: 28, spin: -away * 14 }) })
    if (stomped) copy.scale.y = 0.4
  }

  update(o: { time: number; clock: number; dt: number; from: number; to: number; calm: boolean }) {
    const { run, level } = this, { time, clock, dt, calm } = o, seen = (x: number, half = 1) => x > o.from - half && x < o.to + half && x > run.undone - 0.5
    level.stitches.forEach((s, i) => {
      const since = run.got.has(i) ? clock - (this.taken.get(i) ?? -9) : -1, gone = since > 0.28 || !seen(s.x)
      const k = gone ? 0 : since >= 0 ? 1 + since * 2 : 1, up = since >= 0 ? since * 5 : calm ? 0 : 0.07 * Math.sin(clock * 3.4 + i * 0.7)
      this.thread.setMatrixAt(i, m4.compose(at.set(s.x, s.y + 0.5 + up, 0.05), q.setFromAxisAngle(Z, this.angles[i]! + (since >= 0 ? since * 12 : 0)), size.setScalar(since >= 0 ? k * (1 - since / 0.28) : k)))
    })
    this.thread.instanceMatrix.needsUpdate = true
    this.buttons.forEach((g, i) => { g.visible = !run.buttons.has(i) && seen(g.position.x); g.rotation.y = calm ? 0.3 : 0.8 * Math.sin(clock * 2 + i); g.position.y = level.buttons[i]!.y + 0.62 + (calm ? 0 : 0.08 * Math.sin(clock * 2.7 + i)) })
    // A felt patch is only solid if he needs one.
    this.patches.forEach((g, i) => { g.visible = !run.patches.has(i) && seen(g.position.x); g.rotation.y = calm ? 0.3 : 0.7 * Math.sin(clock * 2.4 + i); g.scale.setScalar(run.patched ? 0.72 : 1.05 + (calm ? 0 : 0.09 * Math.sin(clock * 7))) })
    this.pegs.forEach((p, i) => { p.root.visible = seen(p.root.position.x); p.up += ((i <= run.peg ? 1 : 0) - p.up) * (1 - Math.exp(-dt * 9)); p.root.children[1]!.rotation.set(0, calm ? 0 : 0.18 * Math.sin(clock * 4 + i), lerp(-1.45, 0.08, p.up)) })
    for (const s of this.springs.values()) {
      s.press = Math.max(0, s.press - dt * 2.6); s.root.visible = seen(s.root.position.x)
      const h = 0.99 + 0.55 * Math.sin(s.press * 15) * s.press * s.press; s.root.children[0]!.scale.y = h - 0.1; s.root.children[1]!.position.y = h
    }
    for (const k of this.knitting) {
      const since = run.time - (run.loose.get(k.key) ?? Infinity), falling = since > RULES.hold, base = this.top(k.key)
      if (!falling) k.fall = 0; else k.fall += dt
      k.root.visible = seen(k.root.position.x) && k.fall < 0.7
      k.root.position.y = base - (since > 0 && !falling ? 0.13 * smooth(0, 0.2, since) + (calm ? 0 : 0.03 * Math.sin(time * 60)) : 0) - k.fall * k.fall * 24
      k.root.rotation.z = k.fall * 1.6 * (k.key % 2 ? 1 : -1)
      // It's knitted again just before it's back.
      const back = clamp((since - RULES.knit + 0.4) / 0.4, 0, 1); if (falling && back > 0) { k.root.visible = seen(k.root.position.x); k.root.position.y = base; k.root.rotation.z = 0; k.root.scale.setScalar(back) } else k.root.scale.setScalar(1)
    }
    for (const w of this.walls) w.root.visible = !run.burst.has(w.key) && seen(w.root.position.x)
    for (const v of this.movers) {
      const x = where(v.of, time); v.root.visible = seen(v.of.x, v.of.to - v.of.from + 2) && x > run.undone
      if (!v.root.visible) continue
      if (v.of.kind === 'reel') { v.moves.position.x = x; v.moves.rotation.z = -x / REEL; continue }
      v.dip += ((run.pup.on === v.of ? 0.12 : 0) - v.dip) * (1 - Math.exp(-dt * 12))
      v.moves.position.set(x, -v.dip, 0); v.moves.rotation.z = clamp((where(v.of, time - 0.05) - x) * 0.25, -0.07, 0.07)
    }
    for (const [c, g] of this.creatures) {
      g.visible = !run.gone.has(c) && seen(c.x, 3)
      if (!g.visible) continue
      const p = flit(c, time)
      if (c.kind === 'moth') {
        const way = Math.cos((time / 4 + c.phase) * TAU)
        g.position.set(p.x, p.y + 0.4, 0.1); g.rotation.set(0, way * 0.55, -way * 0.18)
        g.children.slice(1).forEach((w, i) => { w.rotation.y = (i ? 1 : -1) * (0.25 + 0.85 * Math.sin(clock * 19 + c.phase * 9)) })
      } else if (c.kind === 'pins') { const breath = calm ? 0 : 0.03 * Math.sin(clock * 4 + c.phase * 9); g.scale.set(1.05 - breath, 1 + breath, 1.05 - breath) }
      else {
        // It drops and shuts, stays shut for as long as it hurts, then goes back up. Just before the next one it opens wide.
        const t = beat(c, time), shut = SNIP / BEAT, high = t < shut ? 0 : smooth(shut, shut + 0.16, t) * (1 - smooth(0.93, 1, t)), open = t < shut ? 0 : lerp(0.16, 0.42, smooth(0.62, 0.86, t)) * high
        const shake = t > 0.68 && t < 0.93 && !calm ? 0.03 * Math.sin(clock * 70) : 0
        g.position.set(p.x + shake, p.y + 0.2 + high * 2, FRONT + 0.3); g.children[0]!.rotation.z = -open; g.children[1]!.rotation.z = open
      }
    }
    this.strays = this.strays.filter(s => {
      s.age += dt; s.vy -= s.fall * dt
      s.root.position.x += s.vx * dt; s.root.position.y += s.vy * dt; s.root.position.z += dt * 3; s.root.rotation.z += s.spin * dt
      if (s.age < 1.4) return true
      this.root.remove(s.root); return false
    })
  }
  private top(key: number) { return Math.floor(key / this.level.wide) + 1 }
  dispose() { this.thread.dispose(); this.root.clear() }
}

/** Where a level ends: two knitting needles, with pennants between them. */
export const goal = () => once('goal', () => {
  const maker = new Maker(), dip = (x: number) => 3.3 - 0.5 * (1 - (x / 1.7) ** 2)
  for (const x of [-1.7, 1.7]) maker.add(hard('#e8d9c0', 0.35), new CylinderGeometry(0.07, 0.09, 3.5, 12).translate(x, 1.75, -1.1)).add(hard('#f0397a', 0.3), ball(0.17, 16).translate(x, 3.55, -1.1))
  maker.add(hard('#fff3dc', 0.9), cord(Array.from({ length: 9 }, (_, i) => { const x = -1.7 + i * 0.425; return [x, dip(x), -1.1] as [number, number, number] }), 0.03))
  for (let i = 0; i < 6; i++) { const x = -1.4 + i * 0.56; maker.add(cloth('felt', ['#e8563f', '#ffc531', '#35a89c'][i % 3]!, 1, 0.08), cut([[-0.22, 0], [0.22, 0], [0, -0.5]], 0.06, 0.02).translate(x, dip(x), -1.1)) }
  return maker.build()
})

/** Patch's kennel, where a level starts: an A, like the one in the logo, with his name for its bar. */
export const kennel = () => once('kennel', () => {
  const wood = cloth('wood', '#d79a58', 0.6), red = cloth('cord', '#dc4a2c', 1.4), dark = cloth('felt', '#3a2018', 1), thread = cloth('felt', '#fff3dc', 2), H = 2.55, W = 1.36, lean = Math.atan2(W, H), long = Math.hypot(W, H)
  const front = new Shape([[-1.1, 0.1], [1.1, 0.1], [0, 2.2]].map(([x, y]) => new Vector2(x, y))), door = new Path()
  door.moveTo(-0.46, 0.1).lineTo(-0.46, 0.7).absarc(0, 0.7, 0.46, Math.PI, 0, true).lineTo(0.46, 0.1); front.holes.push(door)
  const group = new Maker().add(wood, cut(front, 0.12, 0.02).translate(0, 0, 0.72), new BoxGeometry(2.5, 0.12, 2).translate(0, 0.06, 0))
    .add(dark, cut([[-1.1, 0.1], [1.1, 0.1], [0, 2.2]], 0.06, 0.01).translate(0, 0, 0.45), cut([[-1.1, 0.1], [1.1, 0.1], [0, 2.2]], 0.08, 0.02).translate(0, 0, -0.75))
    .add(red, ...[-1, 1].map(k => drape(new RoundedBoxGeometry(0.17, long + 0.12, 1.9, 3, 0.06)).rotateZ(k * lean).translate(k * (W / 2 + 0.04), H / 2 + 0.06, 0)))
    .add(thread, ...[-1, 1].flatMap(k => Array.from({ length: 11 }, (_, i) => new CapsuleGeometry(0.02, 0.11, 2, 5).rotateZ(k * lean).translate(k * (W + 0.04) * (1 - (i + 0.5) / 11), H * (i + 0.5) / 11 + 0.06, 0.955))))
    .add(hard('#ffc531', 0.25, 0.6), new TorusGeometry(0.1, 0.028, 8, 20).translate(0.72, 0.3, 0.83)).build()
  const name = plain('#ffffff', { map: painted(512, 144, (c, w, h) => { c.fillStyle = '#ffe2a8'; c.fillRect(0, 0, w, h); c.fillStyle = '#5a2a18'; c.font = '700 118px Grandstander Variable, sans-serif'; c.textAlign = 'center'; c.fillText('PATCH', w / 2, 114) }) })
  const plate = new Mesh(new RoundedBoxGeometry(1.42, 0.4, 0.1, 3, 0.04).translate(0, 1.48, 0.95), [wood, wood, wood, wood, name, wood]); plate.castShadow = plate.receiveShadow = true; group.add(plate)
  return group
})
