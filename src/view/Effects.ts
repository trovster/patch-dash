import { BoxGeometry, Color, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three'
import type { BufferGeometry, Material } from 'three'
import { fabric } from './Fabric.ts'
import { stuff } from './Props.ts'

const m = new Matrix4(), q = new Quaternion(), p = new Vector3(), s = new Vector3(), axis = new Vector3(), tint = new Color()
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; turn: number; spin: number; life: number; age: number; size: number; grow: number; fall: number; ax: number }

/** A pool of small things that fly about and shrink away. */
class Bits {
  readonly mesh: InstancedMesh
  private bits: (Bit | undefined)[]
  private next = 0
  constructor(shape: BufferGeometry, material: Material, count: number) {
    this.mesh = new InstancedMesh(shape, material, count)
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.mesh.castShadow = true; this.mesh.frustumCulled = false
    this.bits = Array.from({ length: count })
    m.makeScale(0, 0, 0)
    for (let i = 0; i < count; i++) { this.mesh.setMatrixAt(i, m); this.mesh.setColorAt(i, tint.set('#fff')) }
  }
  add(color: string, bit: Partial<Bit>) {
    const i = this.next; this.next = (this.next + 1) % this.bits.length
    this.bits[i] = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, turn: Math.random() * 6, spin: (Math.random() - 0.5) * 9, life: 0.8, age: 0, size: 1, grow: 0, fall: 0, ax: Math.random() * 6, ...bit }
    this.mesh.setColorAt(i, tint.set(color)); this.mesh.instanceColor!.needsUpdate = true
  }
  update(dt: number) {
    this.bits.forEach((b, i) => {
      if (!b) return
      b.age += dt
      const drag = Math.exp(-dt * 1.4)
      b.vx *= drag; b.vy = b.vy * drag - b.fall * dt; b.vz *= drag
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.turn += b.spin * dt
      const t = b.age / b.life, k = t >= 1 ? 0 : b.size * (1 + b.grow * t) * Math.min(1, (1 - t) * 3)
      this.mesh.setMatrixAt(i, m.compose(p.set(b.x, b.y, b.z), q.setFromAxisAngle(axis.set(Math.sin(b.ax), Math.cos(b.ax), 0.6).normalize(), b.turn), s.setScalar(k)))
      if (t >= 1) this.bits[i] = undefined
    })
    this.mesh.instanceMatrix.needsUpdate = true
  }
  clear() { m.makeScale(0, 0, 0); this.bits.fill(undefined); for (let i = 0; i < this.bits.length; i++) this.mesh.setMatrixAt(i, m); this.mesh.instanceMatrix.needsUpdate = true }
}

const any = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)]!
const about = (n: number) => (Math.random() - 0.5) * 2 * n

/** Everything small that flies about. */
export class Effects {
  readonly root = new Group()
  private scraps = new Bits(new BoxGeometry(0.2, 0.2, 0.05), fabric('felt', '#ffffff', { tile: 1 }), 170)
  private fluff = new Bits(stuff(new IcosahedronGeometry(0.2, 3), 0.035, 9), fabric('felt', '#ffffff', { tile: 1 }), 120)
  private owed = 0

  constructor() { this.root.add(this.scraps.mesh, this.fluff.mesh) }
  clear() { this.scraps.clear(); this.fluff.clear() }

  /** Fluff from under his paws. */
  dust(x: number, y: number, color: string, count: number, way = 0) { for (let i = 0; i < count; i++) this.fluff.add(color, { x: x + about(0.35), y: y + 0.1, z: about(0.4), vx: about(2.2) - way * 2, vy: 0.8 + Math.random() * 2, life: 0.4 + Math.random() * 0.25, size: 0.4 + Math.random() * 0.5, grow: 0.8, fall: 3 }) }
  /** Threads that stream from him in a dash, for one frame. */
  stream(x: number, y: number, way: number, dt: number) {
    this.owed += dt * 42
    while (this.owed > 1) { this.owed--; this.scraps.add(any(['#ff2f45', '#ffc531', '#fff3dc', '#ff7a3c']), { x: x - way * 0.6, y: y + 0.2 + Math.random() * 0.9, z: about(0.4), vx: -way * (3 + Math.random() * 4), vy: about(1), life: 0.35 + Math.random() * 0.3, size: 0.5 + Math.random() * 0.6 }) }
  }
  /** Something bursts: stuffing, then scraps of whatever it was made of. */
  burst(x: number, y: number, colors: string[], many = 1) {
    for (let i = 0; i < 9 * many; i++) { const a = Math.random() * 7, v = 1.5 + Math.random() * 4; this.fluff.add(any(['#fffaf0', '#fff2dc', '#ffffff']), { x, y, z: 0.4, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 1.5, vz: Math.random() * 3, life: 0.5 + Math.random() * 0.5, size: 0.6 + Math.random() * 0.9, grow: 0.3, fall: 6 }) }
    for (let i = 0; i < 10 * many; i++) { const a = Math.random() * 7, v = 3 + Math.random() * 6; this.scraps.add(any(colors), { x, y, z: 0.6, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 2, vz: Math.random() * 3, life: 0.6 + Math.random() * 0.5, size: 0.6 + Math.random() * 0.8, fall: 12 }) }
  }
  sparkle(x: number, y: number, color: string, count = 8) { for (let i = 0; i < count; i++) { const a = i / count * 6.28, v = 3.5 + Math.random() * 2; this.scraps.add(color, { x, y, z: 0.7, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.3 + Math.random() * 0.2, size: 0.42 }) } }
  /** Land coming undone, for one frame, along an edge. */
  unravel(x: number, low: number, high: number, colors: string[], dt: number) { if (Math.random() < dt * 40) this.scraps.add(any(colors), { x: x + about(0.3), y: low + Math.random() * (high - low), z: about(1.2), vx: -2 - Math.random() * 4, vy: 2 + Math.random() * 5, life: 0.7, size: 1 + Math.random(), fall: 14 }) }
  update(dt: number) { this.scraps.update(dt); this.fluff.update(dt) }
}
