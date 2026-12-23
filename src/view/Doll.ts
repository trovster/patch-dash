import { CapsuleGeometry, CylinderGeometry, Group, SphereGeometry, TorusGeometry, Vector3 } from 'three'
import type { BufferGeometry, Object3D } from 'three'
import { Maker, ball, cloth, cord, cut, hard, hem, lathe, pompom, seam, stuff } from './Props.ts'

/** The head: its radius before it is made BIG, and how far its middle is above the collar it sits in. */
const TAU = Math.PI * 2, R = 0.88, BIG = 1.14, LIFT = 0.86
export type Mood = 'open' | 'blink' | 'happy'

/** Denim, who holds the lead. She's the doll from Bobble Up, standing on y = 0 and looking at the camera. */
export class Doll {
  readonly root = new Group()
  /** Where the lead is held. */
  readonly hand = new Group()
  private body = new Group()
  private head = new Group()
  private arms: Group[] = []
  private plaits: Group[] = []
  private faces = new Map<Mood, Object3D>()
  private mood: Mood = 'open'
  private blink = 2
  private hop = 0

  constructor() {
    const skin = cloth('felt', '#b87850', 1.6, 0.1), thread = cloth('felt', '#fff3dc', 2), jumper = cloth('knit', '#ff7a5c', 1), stripe = cloth('cord', '#fff3dc', 2), jean = cloth('hessian', '#3f669f', 2.4), hair = cloth('cord', '#5a2f22', 1.4)
    // A jumper and dungarees, with a bib, braces and orange stitching.
    const torso = new Maker().add(jumper, scale(lathe([[0.02, 0.3], [0.3, 0.3], [0.41, 0.4], [0.44, 0.58], [0.38, 0.82], [0.25, 0.99], [0.14, 1.03]], 36), 1.5, 0.5))
      .add(stripe, new TorusGeometry(0.19, 0.075, 10, 26).rotateX(Math.PI / 2).translate(0, 0.99, 0), new TorusGeometry(0.33, 0.07, 10, 30).rotateX(Math.PI / 2).translate(0, 0.33, 0))
      .add(jean, scale(lathe([[0.02, 0.28], [0.34, 0.29], [0.44, 0.4], [0.47, 0.56], [0.462, 0.66], [0.43, 0.67]], 36), 3, 1), cut([[-0.2, -0.14], [0.2, -0.14], [0.17, 0.14], [-0.17, 0.14]], 0.06, 0.02).rotateX(-0.24).translate(0, 0.75, 0.41),
        ...[-1, 1].map(s => cord([[s * 0.14, 0.86, 0.39], [s * 0.19, 0.95, 0.27], [s * 0.18, 1.02, 0.08]], 0.035)))
      .add(cloth('felt', '#ff9f3c', 2), hem(0.474, 0.61, 26, 0.05, 0.011, true), seam([[-0.13, 0.67, 0.455], [0.13, 0.67, 0.455]], 0.07, 0.011)).add(hard('#ffc531', 0.3), ...[-1, 1].map(s => ball(0.04, 12).scale(1, 1, 0.5).translate(s * 0.14, 0.85, 0.42)))
    this.body.add(torso.build())
    for (const side of [-1, 1]) {
      const arm = new Group(); arm.position.set(side * 0.33, 0.86, 0.02)
      arm.add(new Maker().add(jumper, new CapsuleGeometry(0.105, 0.24, 5, 14).translate(0, -0.18, 0)).add(stripe, new TorusGeometry(0.095, 0.04, 8, 18).rotateX(Math.PI / 2).translate(0, -0.33, 0)).add(skin, ball(0.125, 16).translate(0, -0.43, 0)).build())
      if (side > 0) { this.hand.position.y = -0.45; arm.add(this.hand) }
      this.arms.push(arm); this.body.add(arm)
      const leg = new Group(); leg.position.set(side * 0.2, 0.36, 0)
      leg.add(new Maker().add(jean, new CapsuleGeometry(0.1, 0.12, 4, 12).translate(0, -0.12, 0)).add(cloth('felt', '#ffb81c', 2), stuff(new SphereGeometry(0.19, 20, 12, 0, TAU, 0, Math.PI / 2).scale(0.95, 0.95, 1.4), 0.008, 7).translate(0, -0.33, 0.05)).add(thread, new CylinderGeometry(0.19, 0.19, 0.05, 20).scale(0.97, 1, 1.42).translate(0, -0.335, 0.05)).build())
      this.body.add(leg)
    }

    this.head.position.y = 1
    const skull = new Group(); skull.position.y = LIFT; skull.scale.setScalar(BIG); this.head.add(skull)
    const m = new Maker().add(skin, scale(stuff(ball(R, 44).scale(1.07, 0.96, 1), 0.012, 4), 3, 2)).add(cloth('felt', '#d9694f', 2), ...[-1, 1].map(s => on(ball(0.15, 16).scale(1, 0.8, 0.22), s * 0.55, -0.33))).add(cloth('felt', '#cf7350', 2), on(ball(0.085, 16).scale(1, 1, 0.8), 0, -0.24, 0.03))
    // Hair round the back and sides, a fringe, and two plaits.
    m.add(hair, scale(stuff(new SphereGeometry(R * 1.045, 44, 28, Math.PI - 0.5, Math.PI + 1, 0, Math.PI * 0.74).scale(1.07, 0.96, 1), 0.012, 5), 4, 1), ...[-1, 1].map(s => on(ball(0.2, 20).scale(1.7, 0.5, 0.35).rotateZ(-s * 0.32), s * 0.3, 0.2)))
    for (const s of [-1, 1]) {
      const plait = new Group(); plait.position.set(s * 0.92, -0.1, 0.12); this.plaits.push(plait); skull.add(plait)
      plait.add(new Maker().add(hair, ...[0.165, 0.155, 0.14, 0.12].map((r, i) => ball(r, 18).scale(1, 0.85, 0.9).translate(0, -0.04 - i * 0.18, 0)), ball(0.1, 14).scale(1, 1.5, 0.9).translate(0, -0.83, 0)).add(cloth('cord', '#ffc531', 2), new TorusGeometry(0.075, 0.04, 8, 18).rotateX(Math.PI / 2).translate(0, -0.7, 0)).build())
    }
    // The hat, tipped back a little so the face shows.
    const crown: [number, number][] = Array.from({ length: 14 }, (_, i) => { const a = 0.24 + (i / 13) * (Math.PI / 2 - 0.24); return [Math.max(0.001, Math.cos(a) * 0.985), Math.sin(a) * 1.3 - 0.06] })
    const strip = crown.slice(3, 7).map(([r, y]) => [r + 0.014, y + 0.004] as [number, number]), cuff = turned(new TorusGeometry(0.93, 0.125, 14, 60).rotateX(Math.PI / 2).scale(1.02, 1.35, 1.02).translate(0, 0.27, 0), 9), back = (g: BufferGeometry) => g.rotateX(-0.14)
    m.add(cloth('knit', '#4678b8', 1), back(scale(stuff(lathe(crown, 48), 0.012, 5), 3, 1))).add(cloth('knit', '#fff3dc', 1), back(scale(lathe(strip, 48), 3, 0.28))).add(cloth('cord', '#4678b8', 1), back(cuff)).add(thread, back(hem(crown[8]![0] + 0.012, crown[8]![1], 22, 0.12, 0.022, true)), pompom(0.24, 0, 1.33, -0.17))
    skull.add(m.build())

    // Faces, embroidered. One shows at a time.
    const line = cloth('felt', '#5a1f2a', 2), curve = (points: [number, number][], thick = 0.024) => cord(points.map(([x, y]) => { const p = spot(x, y, 0.012); return [p.x, p.y, p.z] }), thick), smile = () => curve([[-0.17, -0.4], [-0.09, -0.48], [0, -0.505], [0.09, -0.48], [0.17, -0.4]])
    const face = (mood: Mood, fill: (m: Maker, side: number) => void, mouth: BufferGeometry) => { const maker = new Maker(); for (const s of [-1, 1]) fill(maker, s); const set = maker.add(line, mouth).build(false); set.visible = false; this.faces.set(mood, set); skull.add(set) }
    face('open', (m, s) => m.add(hard('#1c1730', 0.18), on(ball(0.115, 20).scale(0.9, 1.25, 0.5), s * 0.31, -0.09)).add(hard('#ffffff', 0.3), on(ball(0.036, 10).scale(1, 1, 0.5), s * 0.31 + 0.035, -0.035, 0.05)), smile())
    face('blink', (m, s) => m.add(line, curve([[s * 0.31 - 0.11, -0.1], [s * 0.31, -0.13], [s * 0.31 + 0.11, -0.1]])), smile())
    face('happy', (m, s) => m.add(line, curve([-0.12, -0.07, 0, 0.07, 0.12].map((x, i) => [s * 0.31 + x, -0.13 + [0, 0.09, 0.12, 0.09, 0][i]!]), 0.03)), on(ball(0.13, 16).scale(1.1, 0.95, 0.3), 0, -0.45, -0.008))
    this.body.add(this.head); this.root.add(this.body); this.feel('open')
  }
  feel(mood: Mood) { this.mood = mood; this.show(mood) }
  private show(mood: Mood) { for (const [name, set] of this.faces) set.visible = name === mood }
  /** `glad` is from 0 to 1: she waves and jumps about. `turn` is which way she looks. */
  update(time: number, dt: number, glad: number, turn: number, calm: boolean) {
    const breath = 0.012 * Math.sin(time * 2.4), hop = calm ? 0 : glad * Math.abs(Math.sin(time * 6.5))
    this.hop += (hop - this.hop) * (1 - Math.exp(-dt * 22))
    this.body.position.y = this.hop * 0.42; this.body.scale.set(1 + (0.06 - this.hop * 0.1) * glad, 1 + breath - (0.08 - this.hop * 0.14) * glad, 1); this.body.rotation.y = turn
    this.head.rotation.set(0.03 * Math.sin(time * 1.7), turn * 0.3, 0.04 * Math.sin(time * 1.1))
    this.arms.forEach((arm, i) => { const s = i ? 1 : -1; arm.rotation.z = s * (0.35 + breath * 4 + glad * (2.1 + 0.35 * Math.sin(time * 13 + i))) })
    this.plaits.forEach((p, i) => { const s = i ? 1 : -1; p.rotation.z = s * (0.16 + this.hop * 0.7) + 0.03 * Math.sin(time * 1.9) })
    this.blink -= dt
    if (this.mood === 'open') { this.show(this.blink < 0.11 ? 'blink' : 'open'); if (this.blink < 0) this.blink = 1.6 + Math.random() * 3 }
  }
}
/** A point on the front of the head. */
function spot(x: number, y: number, out = 0) { const z = Math.sqrt(Math.max(0.05, 1 - (x / (R * 1.07)) ** 2 - (y / (R * 0.96)) ** 2)) * R; return new Vector3(x, y, z).multiplyScalar(1 + out / R) }
/** Puts something that faces forwards onto the front of the head. */
function on(g: BufferGeometry, x: number, y: number, out = 0) { const p = spot(x, y, out); return g.lookAt(p.clone().normalize()).translate(p.x, p.y, p.z) }
/** Repeats a texture this many times each way. */
function scale(g: BufferGeometry, u: number, v: number) { const uv = g.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v); return g }
/** Ribbing runs up and down a cuff, not round it. */
function turned(g: BufferGeometry, times: number) { const uv = g.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i) * times / 3); return g }
