/** Seconds. Everything that moves repeats within this, so a level can be searched. */
export const CYCLE = 8
export interface Spot { x: number; y: number }
/** Something to stand on that moves: a ruler on its string, or a rolling cotton reel. `top` is where your feet go. */
export interface Mover extends Spot { kind: 'ruler' | 'reel'; half: number; top: number; from: number; to: number; period: number; phase: number }
export interface Creature extends Spot { kind: 'moth' | 'pins' | 'scissors'; phase: number }
/** Half the thickness of a reel, and seconds of each beat that scissors are shut. */
export const REEL = 0.75, SNIP = 0.55, BEAT = 2
const TAU = Math.PI * 2

/**
 * A level is a drawing made of text, a metre to a character. A space is air, and:
 * # land   S spring (in the land)   % a wall that is only tacked up   ~ loose knitting   -===- a ruler on its string
 * O reel   m moth   ^ pincushion   X scissors   * + stitches (a seam is a run of the same sign)
 * o big button   h felt patch   p clothes peg   P start   F finish
 */
export class Level {
  readonly wide: number
  readonly tall: number
  readonly start: Spot
  readonly finish: Spot
  /** In the order you meet them. `seam` is which seam it belongs to. */
  readonly stitches: (Spot & { seam: number })[] = []
  readonly seams: number[][] = []
  readonly buttons: Spot[]
  readonly patches: Spot[]
  readonly pegs: Spot[]
  readonly movers: Mover[] = []
  readonly creatures: Creature[] = []
  private rows: string[]

  constructor(drawing: string) {
    this.rows = drawing.split('\n').filter(r => r.length)
    this.tall = this.rows.length; this.wide = this.rows[0]!.length
    const wrong = this.rows.findIndex(r => r.length !== this.wide)
    if (wrong >= 0) throw new Error(`Row ${wrong + 1} is ${this.rows[wrong]!.length} long, not ${this.wide}`)
    const strange = drawing.match(/[^ \n#S%~=\-Om^X*+ohpPF]/)
    if (strange) throw new Error(`Nothing is drawn with ${strange[0]}`)
    const only = (sign: string) => { const all = this.find(sign); if (all.length !== 1) throw new Error(`${all.length} of ${sign}`); return all[0]! }
    this.start = only('P'); this.finish = only('F'); this.buttons = this.find('o'); this.patches = this.find('h'); this.pegs = this.find('p')
    let sign = ''
    for (const s of [...this.find('*').map(s => ({ ...s, sign: '*' })), ...this.find('+').map(s => ({ ...s, sign: '+' }))].sort((a, b) => a.x - b.x || a.y - b.y)) {
      if (s.sign !== sign) { this.seams.push([]); sign = s.sign }
      this.seams.at(-1)!.push(this.stitches.length); this.stitches.push({ x: s.x, y: s.y, seam: this.seams.length - 1 })
    }
    this.rows.forEach((row, r) => {
      for (const m of row.matchAll(/-*=+-*/g)) {
        const half = (m[0].match(/=/g)!.length) / 2, from = m.index + half, to = m.index + m[0].length - half, y = this.tall - 1 - r
        this.movers.push({ kind: 'ruler', x: (from + to) / 2, y, half, top: y + 1, from, to, period: to - from < 5.5 ? 4 : 8, phase: ((m.index * 7) % 8) / 8 })
      }
    })
    for (const { x, y } of this.find('O')) {
      // It rolls until there's a wall, or no more land.
      const free = (at: number) => this.cell(at, y) !== '#' && this.cell(at, y) !== '%' && this.cell(at, y) !== 'S' && this.land(at, y - 1)
      let a = Math.floor(x), b = a
      while (free(a - 1)) a--
      while (free(b + 1)) b++
      const from = a + REEL, to = b + 1 - REEL
      this.movers.push({ kind: 'reel', x: (from + to) / 2, y, half: 0.6, top: y + REEL * 2, from, to, period: to - from < 6.5 ? 4 : 8, phase: ((a * 5) % 8) / 8 })
    }
    for (const [sign, kind] of [['m', 'moth'], ['^', 'pins'], ['X', 'scissors']] as const) for (const s of this.find(sign)) this.creatures.push({ kind, ...s, phase: ((Math.floor(s.x) * 3) % 8) / 8 })
  }
  private find(sign: string) {
    const all: Spot[] = []
    this.rows.forEach((row, r) => { for (let c = row.indexOf(sign); c >= 0; c = row.indexOf(sign, c + 1)) all.push({ x: c + 0.5, y: this.tall - 1 - r }) })
    return all.sort((a, b) => a.x - b.x || a.y - b.y)
  }
  /** What is drawn at a place. Above, below and past the ends there's only air. */
  cell(x: number, y: number) { return this.rows[this.tall - 1 - y]?.[x] ?? ' ' }
  land(x: number, y: number) { const c = this.cell(x, y); return c === '#' || c === 'S' }
}

/** Where a mover is. A ruler slows down at the ends of its string, and a reel just turns round. */
export function where(m: Mover, time: number) {
  const t = time / m.period + m.phase
  return m.kind === 'ruler' ? (m.from + m.to) / 2 + (m.to - m.from) / 2 * Math.sin(t * TAU) : m.from + (m.to - m.from) * Math.abs(((t % 1) + 1) % 1 * 2 - 1)
}
/** Where a creature is. Its box is measured from the bottom. */
export const flit = (c: Creature, time: number): Spot => c.kind === 'moth' ? { x: c.x + 1.4 * Math.sin((time / 4 + c.phase) * TAU), y: c.y + 0.3 * Math.sin((time / 2 + c.phase) * TAU) } : c
/** How far through its beat a pair of scissors is, from 0 to 1. It's shut at the start. */
export const beat = (c: Creature, time: number) => (((time / BEAT + c.phase) % 1) + 1) % 1
