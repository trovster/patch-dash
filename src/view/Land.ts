import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Group, Mesh, Plane, Shape, Vector3 } from 'three'
import type { Material, Object3D } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Level } from '../sim/Level.ts'
import { hash, lerp } from '../sim/Noise.ts'
import { fabric, plain, sew } from './Fabric.ts'
import type { Stitch } from './Fabric.ts'
import type { Layer, Look } from './Look.ts'
import { cut, drape, hard, prop } from './Props.ts'
import { FAR } from './Stage.ts'

const TAU = Math.PI * 2
/** The front and back of the land, and how far it goes on past the ends of a level and below it. */
export const FRONT = 1.25, BACK = -2.3
const PAST = 40, DOWN = 40
/** Land to the left of this has come undone. */
export const CUT = new Plane(new Vector3(1, 0, 0), 1e4)

interface Corner { x: number; y: number }
/** The outlines of every piece of land, going round with the land on the left. Squares that only touch at a corner are separate. */
function outlines(level: Level) {
  const next = new Map<string, Corner[]>(), key = (x: number, y: number) => `${x},${y}`, edge = (ax: number, ay: number, bx: number, by: number) => { const k = key(ax, ay); if (!next.has(k)) next.set(k, []); next.get(k)!.push({ x: bx, y: by }) }
  // A spring sits in a hole of its own.
  const land = (x: number, y: number) => level.cell(x, y) === '#'
  for (let x = 0; x < level.wide; x++) for (let y = 0; y < level.tall; y++) if (land(x, y)) {
    if (!land(x, y - 1)) edge(x, y, x + 1, y)
    if (!land(x + 1, y)) edge(x + 1, y, x + 1, y + 1)
    if (!land(x, y + 1)) edge(x + 1, y + 1, x, y + 1)
    if (!land(x - 1, y)) edge(x, y + 1, x, y)
  }
  const loops: Corner[][] = []
  for (const [k, ends] of next) while (ends.length) {
    const [sx, sy] = k.split(',').map(Number) as [number, number], loop: Corner[] = [{ x: sx, y: sy }]
    let at = ends.pop()!
    while (at.x !== sx || at.y !== sy) {
      const last = loop.at(-1)!, ways = next.get(key(at.x, at.y))!, dx = at.x - last.x, dy = at.y - last.y
      loop.push(at)
      // Where two pieces touch at a corner, turn left, to stay on this one.
      let i = ways.length > 1 ? ways.findIndex(w => dx * (w.y - at.y) - dy * (w.x - at.x) > 0) : 0
      if (i < 0) i = 0
      at = ways.splice(i, 1)[0]!
    }
    loops.push(loop.filter((p, i) => { const a = loop.at(i - 1)!, b = loop[(i + 1) % loop.length]!; return (p.x - a.x) * (b.y - p.y) !== (p.y - a.y) * (b.x - p.x) }))
  }
  return loops
}
/** Rounds the corners off, as scissors would. */
function rounded(corners: Corner[], r: number) {
  const shape = new Shape(), n = corners.length
  corners.forEach((p, i) => {
    const a = corners.at(i - 1)!, b = corners[(i + 1) % n]!, la = Math.hypot(a.x - p.x, a.y - p.y), lb = Math.hypot(b.x - p.x, b.y - p.y), ka = Math.min(r, la / 2) / la, kb = Math.min(r, lb / 2) / lb
    const from = [lerp(p.x, a.x, ka), lerp(p.y, a.y, ka)] as const, to = [lerp(p.x, b.x, kb), lerp(p.y, b.y, kb)] as const
    if (i) shape.lineTo(...from); else shape.moveTo(...from)
    shape.quadraticCurveTo(p.x, p.y, ...to)
  })
  shape.closePath()
  return shape
}

/** The flap of trim that hangs over the front of the land. */
function flap(wide: number, how: Look['land']['hem'], seed: number) {
  const points: [number, number][] = [[0, 0], [wide, 0]], count = Math.max(1, Math.round(wide / (how === 'fringe' ? 0.25 : how === 'drip' ? 0.5 : 0.62))), w = wide / count
  for (let i = count - 1; i >= 0; i--) {
    const x = i * w
    if (how === 'zigzag') points.push([x + w, -0.3], [x + w / 2, -0.62])
    else if (how === 'fringe') points.push([x + w * 0.85, -0.34], [x + w * 0.8, -0.62], [x + w * 0.25, -0.62], [x + w * 0.2, -0.34])
    else { const long = how === 'drip' ? 0.2 + 0.5 * hash(i, seed, 4) : 0.26; for (let k = 0; k <= 6; k++) { const a = (k / 6) * Math.PI; points.push([x + w / 2 + Math.cos(a) * w * 0.49, -0.34 - Math.sin(a) * long]) } }
  }
  points.push([0, -0.3])
  return cut(points, 0.13, 0.04)
}

const height = (layer: Layer, x: number) => layer.waves.reduce((y, [h, length, start]) => y + h * Math.sin((x / length) * TAU + start), layer.y)
/** The rounded edge of a sheet of fabric, from the back over the top and down the front: how far back, how far down, and which way it faces. */
const EDGE = [[14, 0, 0], [0.8, 0, 0], [0.45, 0.05, 0.35], [0.15, 0.25, 0.8], [0, 0.6, 1.4], [0, 1.4, Math.PI / 2], [0, 34, Math.PI / 2]] as const
function sheet(layer: Layer, from: number, to: number) {
  const steps = Math.ceil((to - from) / 1.25), rows = EDGE.length, position: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = []
  for (let i = 0; i <= steps; i++) {
    const x = lerp(from, to, i / steps), y = height(layer, x), slope = (height(layer, x + 0.1) - height(layer, x - 0.1)) / 0.2
    let along = 0
    EDGE.forEach(([back, down, face], r) => {
      if (r) along += Math.hypot(EDGE[r - 1]![0] - back, EDGE[r - 1]![1] - down)
      const ny = Math.cos(face), nz = Math.sin(face), n = Math.hypot(slope * ny, ny, nz)
      position.push(x, y - down, layer.z - (layer.z > 0 ? back * 0.05 : back)); normal.push(-slope * ny / n, ny / n, nz / n); uv.push(x / layer.scale, -along / layer.scale)
    })
    if (i) for (let r = 1; r < rows; r++) { const a = (i - 1) * rows + r - 1, b = i * rows + r - 1; index.push(a, a + 1, b, b, a + 1, b + 1) }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  g.setIndex(index)
  return g
}

/** Everything that never moves: the land, what grows on it, and what's in front and behind. */
export class Land {
  readonly root = new Group()
  /** Hidden when they're nowhere near the picture. `reach` is how far from its middle something can be seen, for each metre across. */
  private near: { root: Object3D; x: number; half: number; far: number }[] = []
  private hanging: { root: Object3D; phase: number }[] = []
  private own: { dispose(): void }[] = []

  constructor(level: Level, look: Look, chase: boolean) {
    const { land } = look, clip = { clippingPlanes: [CUT], clipShadows: true }, seed = level.wide
    const body = fabric(land.fabric, land.color, { tile: 1 / land.scale, ...clip }), trim = fabric(land.trim, land.top, { tile: 1 / 2.4, ...clip }), thread = plain(land.thread, { roughness: 0.9, ...clip })
    this.own.push(body, trim, thread)
    const add = (g: BufferGeometry, material: Material) => { const mesh = new Mesh(g, material); mesh.castShadow = mesh.receiveShadow = true; this.own.push(g); this.root.add(mesh); return mesh }
    for (const loop of outlines(level)) {
      const out = loop.map(({ x, y }) => ({ x: x === 0 ? -PAST : x === level.wide ? level.wide + PAST : x, y: y === 0 ? -DOWN : y }))
      add(cut(rounded(out, 0.2), FRONT - BACK, 0.1).translate(0, -0.17, (FRONT + BACK) / 2), body)
    }
    // A dark lining at the back of every gap, so that you can't take what's behind it for land.
    const lining = fabric('felt', land.color, { tile: 1 / 4 }); lining.color.multiplyScalar(0.2); this.own.push(lining)
    const high = (x: number) => { let h = 0; while (level.land(x, h)) h++; return h }
    // In a chase there's one behind all of the land, for when it comes undone.
    for (let x = chase ? 0 : 1; x < level.wide; x++) if (chase || !level.land(x, 0)) {
      const from = x, h = high(x); while (x + 1 < level.wide && high(x + 1) === h) x++
      const top = (h || Math.min(high(from - 1), high(x + 1))) - 0.55, a = from ? from - 0.2 : -PAST, b = x + 1.2
      add(new BoxGeometry(b - a, top + DOWN, 0.2).translate((a + b) / 2, (top - DOWN) / 2, BACK + 0.15 + (h ? 0 : 0.03)), lining)
    }
    // The trim, over the top and down the front of each flat stretch.
    const flaps: BufferGeometry[] = [], stitches: Stitch[] = []
    const strip = (from: number, to: number, y: number) => {
      const a = from === 0 ? -PAST : from + 0.02, b = to === level.wide ? level.wide + PAST : to - 0.02
      flaps.push(drape(new BoxGeometry(b - a, 0.14, FRONT - BACK + 0.12, 1, 1, 1).translate((a + b) / 2, y - 0.06, (FRONT + BACK) / 2)), flap(b - a, land.hem, from).translate(a, y, FRONT + 0.1))
      const count = Math.max(1, Math.round((b - a) / 0.62)), w = (b - a) / count
      for (let i = 0; i < count; i++) stitches.push({ x: a + (i + 0.5) * w, y: y - 0.21, z: FRONT + 0.18, angle: 0.12 * (hash(i, y, 7) - 0.5), length: 0.36 })
    }
    for (let y = 0; y < level.tall; y++) for (let x = 0, from = -1; x <= level.wide; x++) {
      const top = x < level.wide && level.cell(x, y) === '#' && !level.land(x, y + 1)
      if (top && from < 0) from = x
      else if (!top && from >= 0) { strip(from, x, y + 1); from = -1 }
    }
    const pieces = new Map<number, BufferGeometry[]>() // 40 m at a time, so that most of it is never drawn
    for (const g of flaps) { g.computeBoundingBox(); const k = Math.floor((g.boundingBox!.min.x + g.boundingBox!.max.x) / 80); pieces.set(k, [...pieces.get(k) ?? [], g.index ? g.toNonIndexed() : g]) }
    for (const list of pieces.values()) add(mergeGeometries(list)!, trim)
    const sewn = sew(stitches, thread, 0.42); this.own.push(sewn); this.root.add(sewn)

    // What grows on it.
    const rnd = (n: number, k: number) => hash(n, k, seed)
    for (let x = 3, n = 0; x < level.wide - 2; x += look.grows.every * (0.6 + 0.8 * rnd(n, 1)), n++) {
      const cx = Math.floor(x); let y = level.tall
      while (y > 0 && !level.land(cx, y - 1)) y--
      if (!y || [-1, 1].some(d => !level.land(cx + d, y - 1) || level.land(cx + d, y))) continue
      this.place(prop(look.grows.names[Math.floor(rnd(n, 2) * look.grows.names.length)]!), cx + 0.5, y - 0.03, -1.45, look.grows.size * (0.8 + 0.4 * rnd(n, 3)), rnd(n, 4) * 6)
    }

    look.layers.forEach((layer, l) => {
      const far = !!layer.far, reach = PAST + (layer.z < 0 ? -layer.z * 1.4 : 0), from = -reach, to = level.wide + reach, cloth = fabric(layer.fabric, layer.color), mesh = add(sheet(layer, from, to), cloth)
      this.own.push(cloth)
      mesh.castShadow = false; mesh.receiveShadow = !far; mesh.frustumCulled = false
      if (far) mesh.layers.set(FAR)
      if (layer.stitch) {
        const every = far ? 2.6 : 1.5, line: Stitch[] = []
        for (let x = from + every / 2; x < to; x += every) {
          const dy = height(layer, x + 0.3) - height(layer, x - 0.3), k = Math.round(x * 10)
          line.push({ x, y: height(layer, x) - (far ? 1.3 : 0.8) + 0.06 * (hash(k, l, 3) - 0.5), z: layer.z + 0.03, angle: Math.atan2(dy, 0.6) + 0.16 * (hash(k, l, 4) - 0.5), length: far ? 1.5 : 0.8 })
        }
        const material = plain(layer.stitch, { roughness: 0.9 }), row = sew(line, material, far ? 1.7 : 1)
        this.own.push(row, material); this.root.add(row); if (far) row.layers.set(FAR)
      }
      const { props } = layer
      if (props) for (let x = from, n = 0; x < to; x += props.every * (0.65 + 0.7 * rnd(n, l + 20)), n++) {
        const size = (props.size ?? 1) * (0.8 + 0.4 * rnd(n, l + 30))
        this.place(prop(props.names[Math.floor(rnd(n, l + 40) * props.names.length)]!), x, height(layer, x) - 0.12 + (props.lift ?? 0), layer.z - (props.back ?? 2) - rnd(n, l + 50) * 2, size, (rnd(n, l + 60) - 0.5) * 0.7, far)
      }
    })
    const { hangs } = look, string = new CylinderGeometry(0.03, 0.03, 40, 5).translate(0, 20, 0); this.own.push(string)
    if (hangs.names.length) for (let x = -10, n = 0; x < level.wide + 20; x += hangs.every * (0.6 + 0.8 * rnd(n, 70)), n++) {
      const swing = new Group(), thing = prop(hangs.names[Math.floor(rnd(n, 71) * hangs.names.length)]!), line = new Mesh(string, hard('#fff3dc', 0.9)), size = hangs.size * (0.8 + 0.5 * rnd(n, 72))
      thing.scale.setScalar(size); thing.position.y = -40; line.position.y = -40 + size * 0.8; line.frustumCulled = false
      swing.add(thing, line)
      this.place(swing, x, hangs.high + 40 + rnd(n, 73) * 7, -7 - rnd(n, 74) * 5, 1, 0); this.hanging.push({ root: swing, phase: rnd(n, 75) * TAU })
    }
  }
  private place(root: Object3D, x: number, y: number, z: number, size: number, turn: number, far = false) {
    root.position.set(x, y, z); root.scale.setScalar(size); root.rotation.y = turn
    if (far) root.traverse(o => { o.layers.set(FAR); o.castShadow = false })
    this.near.push({ root, x, half: 5.5 * size, far: -z }); this.root.add(root)
  }
  /** `x` is the middle of the picture, `away` how far the camera is, and `spread` how much can be seen each side for each metre away. */
  update(x: number, away: number, spread: number, undone: number, time: number, calm: boolean) {
    CUT.constant = Number.isFinite(undone) ? -undone : 1e4
    for (const n of this.near) n.root.visible = Math.abs(n.x - x) < (away + n.far) * spread + n.half && (n.far > 3 || n.x > undone)
    if (!calm) for (const h of this.hanging) h.root.rotation.z = 0.02 * Math.sin(time * 0.7 + h.phase)
  }
  dispose() { for (const o of this.own) o.dispose(); this.root.clear() }
}
