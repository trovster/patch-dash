import { CapsuleGeometry, Group, Quaternion, TorusGeometry, Vector3 } from 'three'
import type { BufferGeometry, Object3D } from 'three'
import { clamp, lerp } from '../sim/Noise.ts'
import { Maker, ball, cloth, cord, hard, lathe, pompom } from './Props.ts'

const TAU = Math.PI * 2, UP = new Vector3(0, 1, 0)
const COAT = '#e9d9b6', PALE = '#fbf1dc', DARK = '#dcc596', BROWN = '#8a5533'
export type Mood = 'open' | 'blink' | 'happy' | 'wide' | 'dizzy'
/** How far he turns towards the camera, so that you can see his face. */
const TURN = 0.5, LOOK = 0.42

export interface Pose {
  x: number; y: number; vx: number; vy: number; face: number; grounded: boolean; dashing: boolean; patched: boolean
  /** Sitting and waiting, and turning round and round at the finish. */
  sit: boolean; glad: boolean; mood: Mood
  dt: number; time: number; calm: boolean
}

/** A lock of wool with a soft end, growing up from the origin. */
const lock = (long: number, wide: number) => lathe([[0.001, 0], [wide * 0.9, long * 0.1], [wide, long * 0.28], [wide * 0.8, long * 0.55], [wide * 0.48, long * 0.82], [wide * 0.2, long * 0.96], [0.001, long]], 7).scale(1, 1, 0.8)
/** Tufts of wool all over a shape, lying the way that fur does. */
function shag(count: number, r: [number, number, number], at: [number, number, number], long: number, skip: (x: number, y: number, z: number) => boolean, seed: number) {
  const out: BufferGeometry[][] = [[], [], []]
  for (let i = 0; i < count; i++) {
    const y = 1 - (i + 0.5) / count * 2, a = i * 2.39996 + seed, k = Math.sqrt(1 - y * y), n = new Vector3(Math.cos(a) * k, y, Math.sin(a) * k)
    if (skip(n.x, n.y, n.z)) continue
    const lie = n.clone().add(new Vector3(-0.8, -0.95, 0)).normalize(), h = long * (0.75 + 0.5 * ((i * 37) % 10) / 10)
    out[i % 3]!.push(lock(h * 1.45, h * 0.31).translate(0, -h * 0.35, 0).applyQuaternion(new Quaternion().setFromUnitVectors(UP, lie)).translate(at[0] + n.x * r[0] * 0.96, at[1] + n.y * r[1] * 0.96, at[2] + n.z * r[2] * 0.96))
  }
  return out
}

/** Patch: oatmeal wool, with one brown ear that won't stand up. He runs along +x, and stands on y = 0. */
export class Puppy {
  readonly root = new Group()
  /** Where the lead is tied. */
  readonly collar = new Group()
  private body = new Group()
  private head = new Group()
  private legs: { root: Group; front: boolean; side: number }[] = []
  private ears: { root: Group; floppy: boolean; side: number; lift: number; lifting: number }[] = []
  private tail = new Group()
  private tongue = new Group()
  private patch = new Group()
  private bare: Object3D
  private faces = new Map<Mood, Object3D[]>()
  private showing: Mood = 'open'
  private stride = 0
  private turn = -TURN
  private squash = 0
  private squashing = 0
  private spin = 0
  private blink = 2

  constructor() {
    const coat = cloth('felt', COAT, 2), pale = cloth('felt', PALE, 2), dark = cloth('felt', DARK, 2), brown = cloth('felt', BROWN, 2), black = hard('#1f1720', 0.22), tufts = [coat, pale, dark]
    const fluffy = (m: Maker, all: BufferGeometry[][]) => { all.forEach((g, i) => { if (g.length) m.add(tufts[i]!, ...g) }); return m }

    const trunk = new Maker().add(coat, pompom(0.33, 0, 0, 0, 12).scale(1.5, 0.98, 1.02)).add(pale, pompom(0.24, 0, 0, 0, 9).scale(1, 1, 0.95).translate(0.3, -0.03, 0)).add(brown, pompom(0.2, 0, 0, 0, 8).scale(1.25, 0.6, 1.2).translate(-0.16, 0.22, 0))
    fluffy(trunk, shag(300, [0.5, 0.33, 0.34], [0, 0, 0], 0.15, (x, y) => x > 0.86 || (y > 0.55 && x > -0.75 && x < 0.15), 1))
    this.body.add(trunk.build())

    for (const front of [true, false]) for (const side of [-1, 1]) {
      const root = new Group(); root.position.set(front ? 0.3 : -0.33, -0.17, side * 0.17)
      const leg = new Maker().add(coat, new CapsuleGeometry(front ? 0.085 : 0.095, 0.2, 4, 12).translate(0, -0.11, 0)).add(front && side > 0 ? brown : pale, pompom(0.115, 0, 0, 0, 5).scale(1.15, 0.8, 1).translate(0.03, -0.26, 0))
      if (!front) leg.add(coat, pompom(0.16, 0, 0, 0, 6).scale(1.05, 1.15, 0.8).translate(-0.02, 0.02, 0))
      root.add(leg.build()); this.legs.push({ root, front, side }); this.body.add(root)
    }
    this.tail.position.set(-0.46, 0.13, 0)
    this.tail.add(new Maker().add(coat, cord([[0, 0, 0], [-0.13, 0.12, 0], [-0.17, 0.28, 0], [-0.09, 0.4, 0]], 0.062)).add(pale, pompom(0.11, 0, 0, 0, 6).scale(1, 1.25, 1).translate(-0.07, 0.43, 0)).build())
    this.body.add(this.tail)

    // The collar, with a brass tag.
    const ring = new TorusGeometry(0.235, 0.045, 8, 26).rotateY(Math.PI / 2).rotateZ(-0.5).translate(0.4, 0.13, 0)
    this.body.add(new Maker().add(cloth('cord', '#2f8fb0', 2), ring).add(hard('#ffc531', 0.25, 0.6), lathe([[0, -0.012], [0.07, -0.012], [0.075, 0], [0.07, 0.012], [0, 0.012]], 18).rotateZ(Math.PI / 2 - 0.3).translate(0.56, -0.08, 0)).build())
    this.collar.position.set(0.3, 0.3, 0); this.body.add(this.collar)

    // His head. Its middle is at the origin.
    this.head.position.set(0.5, 0.45, 0); this.head.scale.setScalar(1.13); this.body.add(this.head)
    const skull = new Maker().add(coat, pompom(0.34, 0, 0, 0, 13).scale(1, 0.97, 1.06)).add(pale, pompom(0.19, 0, 0, 0, 9).scale(1.1, 0.8, 1.05).translate(0.29, -0.1, 0)).add(black, ball(0.078, 16).scale(0.85, 0.8, 1.15).translate(0.5, -0.03, 0))
    fluffy(skull, shag(170, [0.34, 0.33, 0.36], [0, 0, 0], 0.13, (x, y) => x > 0.25 || y > 0.85, 3))
    // A tuft on top that never lies down.
    skull.add(pale, ...[-0.6, -0.15, 0.3].map((a, i) => lock(0.22, 0.05).rotateZ(a).translate(0.02 - i * 0.03, 0.29, (i - 1) * 0.045)))
    skull.add(cloth('felt', '#6b3a2a', 2), cord([[0.4, -0.2, 0.13], [0.45, -0.18, 0.06], [0.475, -0.135, 0], [0.45, -0.18, -0.06], [0.4, -0.2, -0.13]], 0.014))
    this.head.add(skull.build())
    this.tongue.position.set(0.43, -0.19, 0.03)
    this.tongue.add(new Maker().add(cloth('felt', '#f0668f', 2), ball(0.062, 14).scale(0.45, 1.5, 1).translate(0, -0.065, 0)).build()); this.head.add(this.tongue)

    for (const side of [-1, 1]) {
      const floppy = side > 0, root = new Group(); root.position.set(-0.03, 0.24, side * 0.2)
      root.add(new Maker().add(floppy ? brown : coat, pompom(0.13, 0, 0, 0, 8).scale(0.95, 1.75, 0.5).translate(0, 0.17, 0)).add(cloth('felt', '#e9a08c', 2), ball(0.085, 14).scale(0.9, 1.6, 0.3).translate(0.035, 0.17, -side * 0.035)).build())
      this.ears.push({ root, floppy, side, lift: 0, lifting: 0 }); this.head.add(root)
    }

    // Eyes, one set for each mood. The patch goes round the one on his right, under everything.
    const out = (y: number, z: number, more = 0) => { const n = new Vector3(Math.sqrt(Math.max(0.05, 1 - (y / 0.33) ** 2 - (z / 0.36) ** 2)), y / 0.33, z / 0.36); return { p: new Vector3(n.x * 0.34, y, z).multiplyScalar(1 + more / 0.34), n: n.normalize() } }
    const eye = (g: BufferGeometry, side: number, dy = 0, dz = 0, more = 0) => { const { p, n } = out(0.075 + dy, side * 0.15 + dz, more); return g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), n)).translate(p.x, p.y, p.z) }
    const line = cloth('felt', '#4a2a20', 2), arc = (side: number, bend: number) => cord([-0.075, -0.04, 0, 0.04, 0.075].map((z, i) => { const { p } = out(0.07 + bend * [0, 0.7, 1, 0.7, 0][i]!, side * 0.15 + z, 0.035); return [p.x, p.y, p.z] as [number, number, number] }), 0.019)
    const face = (mood: Mood, fill: (m: Maker, side: number) => void) => { const m = new Maker(); for (const s of [-1, 1]) fill(m, s); const set = m.build(false); set.visible = mood === 'open'; this.faces.set(mood, [set]); this.head.add(set) }
    const round = (m: Maker, s: number, r: number) => m.add(black, eye(ball(r, 18).scale(0.9, 1.15, 0.55), s, 0, 0, 0.03)).add(hard('#ffffff', 0.3), eye(ball(r * 0.33, 10).scale(1, 1, 0.6), s, r * 0.45, r * 0.25, 0.03 + r * 0.42))
    face('open', (m, s) => round(m, s, 0.066)); face('blink', (m, s) => m.add(line, arc(s, -0.02))); face('happy', (m, s) => m.add(line, arc(s, 0.055)))
    face('wide', (m, s) => m.add(hard('#ffffff', 0.3), eye(ball(0.09, 18).scale(1, 1.1, 0.5), s, 0, 0, 0.02)).add(black, eye(ball(0.042, 12).scale(1, 1, 0.7), s, 0, 0, 0.065)))
    face('dizzy', (m, s) => m.add(line, ...[-1, 1].map(t => eye(new CapsuleGeometry(0.019, 0.12, 3, 6).rotateZ(t * Math.PI / 4), s, 0, 0, 0.045))))
    // The patch over his eye: his only protection, so you can't miss it.
    const { p, n } = out(0.075, 0.15), flat = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), n)
    const disc = lathe([[0, -0.03], [0.14, -0.03], [0.155, 0], [0.145, 0.02], [0.08, 0.045], [0, 0.05]], 26).rotateX(Math.PI / 2)
    const stitches = Array.from({ length: 9 }, (_, i) => new CapsuleGeometry(0.011, 0.055, 2, 5).translate(0, 0.148, 0.028).rotateZ((i / 9) * TAU))
    this.patch.add(new Maker().add(cloth('felt', '#ff5a3c', 1, 0.12), disc).add(cloth('felt', '#fff3dc', 2), ...stitches).build(false)); this.patch.position.copy(p); this.patch.quaternion.copy(flat); this.head.add(this.patch)
    // Without it there are only loose ends.
    this.bare = new Maker().add(cloth('felt', '#fff3dc', 2), ...Array.from({ length: 5 }, (_, i) => new CapsuleGeometry(0.01, 0.06, 2, 5).translate(0, 0.13, 0.02).rotateZ((i / 5) * TAU + 0.3))).add(dark, lathe([[0, -0.02], [0.125, -0.02], [0.12, 0.004], [0, 0.012]], 22).rotateX(Math.PI / 2)).build(false)
    this.bare.position.copy(p); this.bare.quaternion.copy(flat); this.head.add(this.bare)
    this.root.add(this.body)
  }

  /** Coming down on something: 1 is a full jump. */
  land(strength: number) { this.squashing = -3.2 * strength }
  /** Seen from the side, or the other side. */
  face(way: number) { this.turn = way > 0 ? -TURN : -Math.PI + TURN }

  update(o: Pose) {
    const { dt, time, calm } = o, speed = Math.abs(o.vx), pace = clamp(speed / 7, 0, 1.6), air = !o.grounded, k = (rate: number) => 1 - Math.exp(-dt * rate)
    this.root.position.set(o.x, o.y, 0)
    // He turns round by way of the camera, never with his back to it.
    this.turn += ((o.face > 0 ? -TURN : -Math.PI + TURN) - this.turn) * k(16)
    this.spin = o.glad && !calm ? this.spin + dt * 9 : this.spin * (1 - k(12))
    this.root.rotation.y = this.turn
    const side = Math.cos(this.turn) // 1 to the right, -1 to the left
    this.squashing += (-this.squash * 320 - this.squashing * 15) * dt; this.squash = clamp(this.squash + this.squashing * dt, -0.3, 0.25)

    this.stride += speed * dt * (o.dashing ? 1.9 : 2.5)
    const s = this.stride, run = air ? 0 : clamp(pace, 0, 1), idle = run < 0.05 && !air, breath = idle ? Math.sin(time * 3) : 0, sit = o.sit && idle ? 1 : 0
    this.sitting += (sit - this.sitting) * k(9)
    const down = this.sitting, stretch = (o.dashing ? 0.13 : 0) + (calm ? 0 : -this.squash * 0.7), rise = clamp(o.vy / 15, -1, 1)
    this.body.position.set(0, 0.485 - down * 0.06 + run * 0.055 * Math.sin(s * 2) + breath * 0.006, 0)
    this.body.scale.set(1 + stretch, 1 - stretch * 0.6 + breath * 0.008, 1 - stretch * 0.4)
    this.body.rotation.z = lerp(run * 0.1 * Math.sin(s + 0.6), rise * 0.42, air ? 1 : 0) + down * 0.42
    this.body.rotation.x = 0
    this.body.rotation.y = this.spin % TAU

    for (const { root, front, side: z } of this.legs) {
      const gallop = Math.sin(s + (front ? 0 : 2.5) + z * 0.35), reach = front ? 0.75 + rise * 0.55 : -0.85 - rise * 0.35
      root.rotation.z = air ? lerp(root.rotation.z, reach, k(18)) : run * 1.05 * gallop + (front ? -down * 0.42 : down * 0.85)
      root.position.y = -0.17 + (air ? 0 : run * 0.06 * Math.max(0, Math.cos(s + (front ? 0 : 2.5) + z * 0.35)))
    }
    this.head.rotation.y = -LOOK * side
    this.head.rotation.z = -this.body.rotation.z * 0.75 + (idle ? 0.04 * Math.sin(time * 1.6) : 0) + (o.dashing ? -0.12 : 0) + down * 0.06
    this.head.rotation.x = idle && !calm ? 0.09 * Math.sin(time * 0.9) : 0

    // Up at a jump, flying as he falls, flat back in a dash. The brown one won't stand up.
    for (const e of this.ears) {
      const want = o.dashing ? 0.2 : air ? (rise > 0 ? 0.75 : 1) : 0.12 + run * 0.22 + run * 0.16 * Math.sin(s * 2)
      e.lifting += ((want - e.lift) * 210 - e.lifting * 13) * dt; e.lift += e.lifting * dt
      const droop = e.floppy ? lerp(2.45, 0.75, clamp(e.lift, -0.1, 1.15)) : lerp(0.75, 0.1, clamp(e.lift, -0.1, 1.15)), back = o.dashing ? 1.55 : run * 0.35
      e.root.rotation.set(e.side * droop * (o.dashing ? 0.45 : 1), 0, lerp(e.root.rotation.z, back, k(14)))
    }
    const wag = o.glad ? 26 : idle ? 11 : 17
    this.tail.rotation.set(calm ? 0 : (o.dashing ? 0.1 : 0.55) * Math.sin(time * wag), 0, o.dashing ? 1.15 : air ? 0.4 - rise * 0.5 : 0.1)
    this.tongue.visible = o.mood === 'open' || o.mood === 'happy' || o.mood === 'blink'
    this.tongue.rotation.z = -0.15 - run * 0.5 + 0.18 * Math.sin(time * (idle ? 7 : 15)); this.tongue.scale.y = idle && !o.glad ? 0.8 : 1.15
    this.patch.visible = o.patched; this.bare.visible = !o.patched

    this.blink -= dt; if (this.blink < 0) this.blink = 1.8 + Math.random() * 3
    const mood = o.mood === 'open' && this.blink < 0.11 ? 'blink' : o.mood
    if (mood !== this.showing) { for (const f of this.faces.get(this.showing)!) f.visible = false; for (const f of this.faces.get(mood)!) f.visible = true; this.showing = mood }
  }
  private sitting = 0
}
