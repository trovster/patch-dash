import { BufferAttribute, BufferGeometry, CapsuleGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Group, IcosahedronGeometry, LatheGeometry, Mesh, Shape, SphereGeometry, TubeGeometry, Vector2, Vector3 } from 'three'
import type { Material, MeshStandardMaterial } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { fabric, plain } from './Fabric.ts'
import type { Kind } from './Fabric.ts'

const TAU = Math.PI * 2
/** Repeatable wobble for a position: a few sines, so the same thing is always the same shape. */
const wobble = (x: number, y: number, z: number, f: number) => Math.sin(x * f + 1.3 * Math.sin(y * f * 0.7)) * Math.sin(y * f * 1.1 + 2) * Math.sin(z * f * 0.9 + 1.7 * Math.sin(x * f * 0.6))

/** A curved outline, written like an SVG path: M, L, C and Z only. */
function path(d: string) {
  const shape = new Shape(), n = d.match(/[MLCZ]|-?[\d.]+/g)!
  const next = () => Number(n.shift())
  for (let c = n.shift(); c; c = n.shift()) {
    if (c === 'M') shape.moveTo(next(), next())
    else if (c === 'L') shape.lineTo(next(), next())
    else if (c === 'C') shape.bezierCurveTo(next(), next(), next(), next(), next(), next())
    else shape.closePath()
  }
  return shape
}
/** Lays a texture flat over a shape, a metre at a time, instead of stretching it to fit each side. */
export function drape(g: BufferGeometry, scale = 1) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv')
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i))
    if (ny > nx && ny > nz) uv.setXY(i, p.getX(i) / scale, -p.getZ(i) / scale)
    else uv.setXY(i, (nx > nz ? p.getZ(i) : p.getX(i)) / scale, p.getY(i) / scale)
  }
  return g
}

/** Pushes a shape in and out, so it looks stuffed instead of machined. */
export function stuff(g: BufferGeometry, amount: number, f: number, shag = 0) {
  const p = g.getAttribute('position'), n = g.getAttribute('normal')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = amount * wobble(x, y, z, f) + shag * wobble(x + 9, y, z, f * 7.3)
    p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d)
  }
  g.computeVertexNormals()
  return g
}
export const ball = (r: number, detail = 28) => new SphereGeometry(r, detail, Math.round(detail * 0.7))
/** A shape cut from thick felt. Its texture is in metres. */
export function cut(points: [number, number][] | Shape, thick: number, soft = 0.07) {
  const shape = points instanceof Shape ? points : new Shape(points.map(p => new Vector2(...p)))
  return new ExtrudeGeometry(shape, { depth: Math.max(0.01, thick - soft * 2), bevelThickness: soft, bevelSize: soft * 0.8, bevelSegments: 3, curveSegments: 14 }).translate(0, 0, soft - thick / 2)
}
export const lathe = (points: [number, number][], around = 28) => new LatheGeometry(points.map(p => new Vector2(...p)), around)
export function cord(points: [number, number, number][], r: number, closed = false, steps = points.length * 8) {
  return new TubeGeometry(new CatmullRomCurve3(points.map(p => new Vector3(...p)), closed), steps, r, 7, closed)
}
/** A ring of stitches round a circle that lies flat, each standing up like blanket stitch or lying along it. */
export function hem(r: number, y: number, count: number, length: number, thick: number, lie = false, tilt = 0) {
  return mergeGeometries(Array.from({ length: count }, (_, i) => {
    const g = new CapsuleGeometry(thick, length, 2, 5)
    if (lie) g.rotateZ(Math.PI / 2); else g.rotateX(tilt)
    return g.translate(0, y, r).rotateY((i / count) * TAU)
  }))!
}

const cache = new Map<string, MeshStandardMaterial>()
export function cloth(kind: Kind, color: string, tile = 1, glow = 0) {
  const key = `${kind}${color}${tile}${glow}`
  if (!cache.has(key)) cache.set(key, fabric(kind, color, { tile, ...(glow ? { emissive: new Color(color), emissiveIntensity: glow } : {}) }))
  return cache.get(key)!
}
export function hard(color: string, roughness = 0.35, metalness = 0, glow = 0) {
  const key = `${color}${roughness}${metalness}${glow}`
  if (!cache.has(key)) cache.set(key, plain(color, { roughness, metalness, ...(glow ? { emissive: new Color(color), emissiveIntensity: glow } : {}) }))
  return cache.get(key)!
}

/** Collects shapes by material, so a whole prop takes only a few draw calls. */
export class Maker {
  private parts = new Map<Material, BufferGeometry[]>()
  add(material: Material, ...shapes: BufferGeometry[]) {
    const list = this.parts.get(material) ?? []
    for (const s of shapes) {
      const g = s.index ? s.toNonIndexed() : s
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name)
      if (!g.getAttribute('uv')) g.setAttribute('uv', new BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2))
      list.push(g)
    }
    this.parts.set(material, list)
    return this
  }
  build(shadow = true) {
    const group = new Group()
    for (const [material, shapes] of this.parts) {
      const mesh = new Mesh(mergeGeometries(shapes)!, material)
      mesh.castShadow = mesh.receiveShadow = shadow
      mesh.frustumCulled = false
      group.add(mesh)
    }
    return group
  }
}

export const pompom = (r: number, x: number, y: number, z = 0, detail = 14) => stuff(new IcosahedronGeometry(r, detail), r * 0.05, 3 / r, r * 0.075).translate(x, y, z)
const trunk = (r: number, h: number) => new CylinderGeometry(r * 0.85, r, h, 12).translate(0, h / 2, 0)
/** Felt with its hem cut in zigzags. */
function skirt(r: number, h: number, y: number) {
  const g = new ConeGeometry(r, h, 36, 5), p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) if (p.getY(i) < -h / 2 + 0.01) p.setY(i, p.getY(i) + (Math.round((Math.atan2(p.getX(i), p.getZ(i)) / TAU) * 36) % 2 ? 0.34 : 0))
  g.computeVertexNormals()
  return g.translate(0, y + h / 2, 0)
}
/** Stitches along a wavy line, seen from the front. */
export function seam(points: [number, number, number][], every: number, thick: number) {
  const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p))), count = Math.max(2, Math.floor(curve.getLength() / every))
  return mergeGeometries(Array.from({ length: count }, (_, i) => {
    const at = curve.getPointAt((i + 0.5) / count), way = curve.getTangentAt((i + 0.5) / count)
    return new CapsuleGeometry(thick, every * 0.5, 2, 5).rotateZ(Math.atan2(way.y, way.x) - Math.PI / 2).translate(at.x, at.y, at.z)
  }))!
}

const MAKE = {
  tree_pom: () => new Maker().add(cloth('wood', '#b98650', 1), trunk(0.24, 2.4))
    .add(cloth('felt', '#5f9a35', 3), pompom(1.55, 0, 3.4)).build(),
  tree_fir: () => new Maker().add(cloth('wood', '#a87645', 1), trunk(0.26, 1.3))
    .add(cloth('felt', '#2f6b45', 3), skirt(1.75, 2.5, 0.9), skirt(1.4, 2.3, 2.2), skirt(1, 2.1, 3.5)).build(),
  bush: () => new Maker().add(cloth('felt', '#c9a227', 2), pompom(0.72, -0.5, 0.55)).add(cloth('felt', '#a5c43a', 2), pompom(0.58, 0.55, 0.45, 0.25)).build(),
  toadstool: () => {
    const cap = stuff(new SphereGeometry(1, 30, 14, 0, TAU, 0, Math.PI * 0.55).scale(1, 0.85, 1), 0.03, 3).translate(0, 1.1, 0)
    const spots = [[0, 0.62, 0.33], [-0.55, 0.42, 0.3], [0.6, 0.35, 0.28], [0.2, 0.16, 0.2], [-0.2, 0.92, 0.18]].map(([x, y, r]) => {
      const z = Math.sqrt(Math.max(0, 1 - x! * x! - y! * y!))
      return ball(r!, 14).scale(1, 1, 0.3).lookAt(new Vector3(x, y, z)).translate(x! * 0.98, 1.1 + y! * 0.85, z * 0.98)
    })
    return new Maker().add(cloth('felt', '#d8402f', 2), cap).add(cloth('felt', '#fbf1da', 2), ...spots, lathe([[0.42, 0], [0.32, 0.5], [0.36, 1.2]], 18)).build()
  },
  kite: () => new Maker().add(cloth('felt', '#e8563f', 0.7), cut([[0, 1.5], [0, -1.7], [-1.1, 0.4]], 0.1, 0.03)).add(cloth('felt', '#f6c244', 0.7), cut([[0, 1.5], [1.1, 0.4], [0, -1.7]], 0.1, 0.03))
    .add(cloth('felt', '#fff3dc', 2), seam([[-0.95, 0.42, 0.07], [0.95, 0.42, 0.07]], 0.26, 0.03), seam([[0, 1.25, 0.07], [0, -1.4, 0.07]], 0.26, 0.03))
    .add(hard('#fff3dc', 0.9), cord([[0, -1.7, 0], [0.3, -2.4, 0], [-0.2, -3.1, 0], [0.2, -3.9, 0]], 0.03))
    .add(cloth('felt', '#3f9aa6', 1), ...[[0.28, -2.4], [-0.18, -3.1], [0.2, -3.8]].map(([x, y]) => cut([[-0.32, 0.18], [0, 0], [0.32, 0.18], [0.32, -0.18], [0, 0], [-0.32, -0.18]], 0.07, 0.02).translate(x!, y!, 0))).build(),
  moon: () => new Maker().add(cloth('felt', '#fbe3a0', 0.5), cut(path('M.6 2 C-1 2 -2 1 -2 0 C-2 -1 -1 -2 .6 -2 C-.3 -1.4 -.7 -.7 -.7 0 C-.7 .7 -.3 1.4 .6 2 Z'), 0.5, 0.18)).add(cloth('felt', '#fff8e4', 2), seam([[-0.1, 1.65, 0.27], [-1.3, 1.1, 0.27], [-1.72, 0, 0.27], [-1.3, -1.1, 0.27], [-0.1, -1.65, 0.27]], 0.32, 0.045)).build(),
  mesa: () => {
    const slab = (w: number, h: number, y: number, x: number) => stuff(new CylinderGeometry(w * 0.46, w * 0.5, h, 34, 6).scale(1, 1, 0.62), 0.16, 1.1).translate(x, y + h / 2, 0)
    return new Maker().add(cloth('hessian', '#c4602f', 3), slab(8.6, 2.2, 0, 0)).add(cloth('cord', '#e08a4a', 2), slab(6.8, 1.9, 2.1, 0.5)).add(cloth('hessian', '#9e4326', 3), slab(4.8, 1.7, 3.9, 0.1)).build()
  },
  boulder: () => new Maker().add(cloth('cord', '#b85a30', 1), stuff(ball(1.25).scale(1, 0.72, 0.8), 0.13, 1.7).translate(0, 0.75, 0))
    .add(cloth('felt', '#ffe9c8'), seam([[-1, 0.5, 0.62], [-0.5, 1, 0.86], [0.2, 1.05, 0.95], [0.9, 0.62, 0.72]], 0.3, 0.045)).build(),
  cactus: () => {
    const lobe = (r: number, h: number, x: number, y: number) => { const g = new SphereGeometry(r, 40, 20).scale(1, h, 1), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) { const k = 1 + 0.09 * Math.cos(Math.atan2(p.getZ(i), p.getX(i)) * 8); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k) } g.computeVertexNormals(); return g.translate(x, y, 0) }
    return new Maker().add(cloth('felt', '#4f9a80', 2), lobe(0.8, 1.75, 0, 1.3), lobe(0.42, 1.5, 1, 1.75), lobe(0.36, 1.4, -0.95, 1.45)).add(cloth('felt', '#f0668f', 2), pompom(0.26, 0, 2.75, 0, 6), pompom(0.17, 1, 2.42, 0, 6)).build()
  },
  /** A fir with snow on its hems. */
  snowy: () => new Maker().add(cloth('wood', '#8a6a4c', 1), trunk(0.26, 1.3)).add(cloth('knit', '#3f7a78', 3), skirt(1.75, 2.5, 0.9), skirt(1.4, 2.3, 2.2), skirt(1, 2.1, 3.5))
    .add(cloth('felt', '#f6f7f4', 2), ...[[0.95, 1.25, 2.15], [0.75, 1.15, 3.35], [0.55, 1.15, 4.5]].map(([r, h, y]) => skirt(r!, h!, y!).scale(1.12, 1, 1.12))).build(),
  drift: () => new Maker().add(cloth('knit', '#f6f7f4', 1.5), pompom(0.8, -0.6, 0.1).scale(1, 0.75, 1), pompom(0.62, 0.7, 0.05)).build(),
  /** A cotton reel as big as a house. */
  reel: () => new Maker().add(cloth('wood', '#d9a66a', 1), lathe([[0, 0], [2, 0], [2.05, 0.15], [2.05, 0.5], [1.9, 0.62], [1.2, 0.8]], 34), lathe([[1.2, 4.2], [1.9, 4.38], [2.05, 4.5], [2.05, 4.85], [2, 5], [0.4, 5], [0.4, 4.7], [0, 4.7]], 34))
    .add(cloth('cord', '#3f9aa6', 3), lathe([[1.2, 0.75], [1.65, 0.85], [1.72, 1.5], [1.66, 2.4], [1.74, 3.3], [1.65, 4.15], [1.2, 4.25]], 34)).build(),
  thimble: () => {
    const dents = Array.from({ length: 48 }, (_, i) => { const row = Math.floor(i / 16), a = ((i % 16) / 16 + (row % 2) / 32) * TAU, r = 1.13 - row * 0.09; return ball(0.09, 8).translate(Math.cos(a) * r, 1.05 + row * 0.42, Math.sin(a) * r) })
    return new Maker().add(hard('#cfd6de', 0.32, 0.4), lathe([[1.42, 0], [1.46, 0.1], [1.36, 0.22], [1.3, 0.3], [1.02, 2.2], [0.78, 2.6], [0, 2.75]], 36)).add(hard('#8f99a6', 0.5, 0.3), ...dents).build()
  },
  /** A tin of buttons, too full for its lid. */
  tin: () => {
    const heap = Array.from({ length: 34 }, (_, i) => { const a = i * 2.4, r = Math.sqrt(i / 34) * 1.75; return { i, g: new CylinderGeometry(0.42, 0.42, 0.14, 16).rotateX(0.5 * Math.sin(i * 3)).rotateZ(0.5 * Math.cos(i * 5)).translate(Math.cos(a) * r, 2.3 + 0.6 * (1 - r / 1.9), Math.sin(a) * r) } }), maker = new Maker()
    heap.forEach(({ i, g }) => maker.add(hard(['#ffc531', '#f0397a', '#35b8ab', '#ffffff', '#ff7a3c'][i % 5]!, 0.3), g))
    return maker.add(hard('#3a6fa8', 0.35, 0.35), lathe([[0, 0], [2.1, 0], [2.15, 0.1], [2.15, 2.3], [2.05, 2.35], [2, 2.2], [0, 2.1]], 40)).add(hard('#ffc531', 0.35, 0.3), lathe([[2.17, 0.5], [2.19, 0.55], [2.19, 0.75], [2.17, 0.8]], 40), lathe([[2.17, 1.5], [2.19, 1.55], [2.19, 1.75], [2.17, 1.8]], 40)).build()
  },
  /** The one lamp that has been left on. */
  lamp: () => new Maker().add(hard('#a8432f', 0.4, 0.2), lathe([[0, 0], [2.2, 0], [2.2, 0.3], [0.4, 0.6], [0.22, 1]], 30), new CylinderGeometry(0.2, 0.2, 8, 12).translate(0, 4.6, 0)).add(hard('#ffd48a', 0.8, 0, 1.3), lathe([[3.1, 8], [1.7, 11.4], [1.6, 11.4], [3, 8]], 36), ball(0.9, 16).translate(0, 8.9, 0)).build(),
  /** Pennants on a string, hung between two sticks. */
  bunting: () => {
    const maker = new Maker(), dip = (x: number) => 4.6 - 1.1 * (1 - (x / 5) ** 2)
    maker.add(cloth('wood', '#d9a66a', 1), ...[-5, 5].map(x => new CylinderGeometry(0.1, 0.12, 5, 10).translate(x, 2.4, 0))).add(hard('#fff3dc', 0.9), cord(Array.from({ length: 11 }, (_, i) => [i - 5, dip(i - 5), 0] as [number, number, number]), 0.045))
    for (let i = 0; i < 9; i++) { const x = i - 4; maker.add(cloth('felt', ['#e8563f', '#ffc531', '#35a89c', '#fff3dc'][i % 4]!, 1), cut([[-0.36, 0], [0.36, 0], [0, -0.8]], 0.08, 0.03).translate(x, dip(x), 0)) }
    return maker.build()
  },
  cloud: () => {
    const puffs: [number, number, number, number][] = [[1.5, 0, 0.2, 0], [1.15, -1.6, -0.2, 0.2], [1.2, 1.55, -0.15, 0.1], [0.8, -2.7, -0.45, 0], [0.85, 2.7, -0.4, 0], [0.9, 0.7, -0.5, 0.7]]
    return new Maker().add(cloth('felt', '#fffaf0', 2, 0.32), ...puffs.map(([r, x, y, z]) => stuff(new IcosahedronGeometry(r, 7), r * 0.12, 2.4 / r, r * 0.03).translate(x, y, z))).build()
  },
}
export type PropName = keyof typeof MAKE
const made = new Map<string, Group>()
/** A copy of a prop. Copies share their shapes. */
export function prop(name: PropName, tint?: string) {
  const key = name + (tint ?? '')
  if (!made.has(key)) {
    const group = MAKE[name]()
    if (tint) group.traverse(o => { if (o instanceof Mesh) o.material = cloth('felt', tint, 2) })
    made.set(key, group)
  }
  return made.get(key)!.clone()
}
