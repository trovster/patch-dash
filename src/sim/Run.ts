import { BEAT, SNIP, beat, flit, where } from './Level.ts'
import type { Creature, Level, Mover, Spot } from './Level.ts'
import { PUP, Pup, STEP } from './Pup.ts'
import type { Controls, Ground, Landed } from './Pup.ts'
export { PUP, STEP } from './Pup.ts'

export const RULES = {
  /** Seconds after a knock when nothing can hurt him, and before he's back at the peg. */
  safe: 1.6, away: 0.7,
  /** Seconds that loose knitting holds, and until it's back. */
  hold: 0.55, knit: 3.5,
  /** The chase: how fast the land comes undone, how far behind it starts, and how far behind the peg. */
  undo: 5.5, behind: 9, again: 11,
}
export type Event =
  | { type: 'jump' } | { type: 'land'; on: Landed } | { type: 'stitch'; at: number; nth: number; of: number } | { type: 'dash'; seam: number } | { type: 'lost' }
  | { type: 'button'; at: number } | { type: 'patch'; at: number } | { type: 'peg'; at: number }
  | { type: 'stomp' | 'bash'; creature: Creature } | { type: 'burst'; x: number; y: number } | { type: 'drop'; x: number; y: number }
  | { type: 'knock' } | { type: 'fall' } | { type: 'back' } | { type: 'end' }

/** What touches him where he is: something to bounce on, or something that hurts. */
export function meets(creature: Creature, pup: Pick<Pup, 'x' | 'y' | 'vy'>, time: number): 'bounce' | 'hurt' | undefined {
  const { x, y } = flit(creature, time), dx = Math.abs(x - pup.x) - PUP.half, over = (low: number, high: number) => pup.y < high && pup.y + PUP.tall > low
  if (creature.kind === 'moth') { if (dx > 0.4 || !over(y, y + 0.85)) return undefined; return pup.vy < 0 && pup.y > y + 0.2 ? 'bounce' : 'hurt' }
  if (creature.kind === 'pins') return dx < 0.3 && over(y, y + 0.7) ? 'hurt' : undefined
  // Scissors hang from their pivot, and their blades reach 2 m down.
  return dx < 0.35 && beat(creature, time) < SNIP / BEAT && over(y - 2, y + 0.6) ? 'hurt' : undefined
}
/** The side of a rolling reel. */
export const bumps = (m: Mover, pup: Pick<Pup, 'x' | 'y'>, time: number) => m.kind === 'reel' && pup.y < m.top - 0.45 && pup.y + PUP.tall > m.y && Math.abs(where(m, time) - pup.x) < 0.6 + PUP.half

/** One go at a level. The same controls always give the same run. */
export class Run {
  readonly level: Level
  readonly pup: Pup
  /** Everything moves by the clock. */
  time = 0
  /** His time, for the results. It starts when he does. */
  seconds = 0
  /** The patch over his eye. */
  patched = true
  safe = 0
  /** Seconds until he's back at the peg. */
  away = 0
  readonly got = new Set<number>()
  readonly buttons = new Set<number>()
  readonly patches = new Set<number>()
  readonly gone = new Set<Creature>()
  /** Walls that have been burst, and when each loose stitch of knitting was first stood on. */
  readonly burst = new Set<number>()
  readonly loose = new Map<number, number>()
  peg = -1
  /** Everything to the left of this has come undone. */
  undone = -Infinity
  readonly tally = { dashes: 0, falls: 0, knocks: 0 }
  ended = false
  private chase: boolean
  private dashes: boolean
  private left = false
  private sewn = new Set<number>()
  private lost = new Set<number>()
  private tell: (event: Event) => void
  private ground: Ground

  /** `dashes: false` is for proving that a level doesn't need any. */
  constructor(level: Level, { chase = false, dashes = true, tell = () => {} }: { chase?: boolean; dashes?: boolean; tell?: (event: Event) => void } = {}) {
    this.level = level; this.chase = chase; this.dashes = dashes; this.tell = tell
    this.pup = new Pup(level.start.x, level.start.y)
    if (chase) this.undone = level.start.x - RULES.behind
    const undone = (x: number) => x + 1 <= this.undone
    this.ground = {
      solid: (x, y, dashing) => !undone(x) && (level.land(x, y) || level.cell(x, y) === '%' && !dashing && !this.burst.has(this.key(x, y))),
      holds: (x, y) => !undone(x) && level.cell(x, y) === '~' && !((this.time - (this.loose.get(this.key(x, y)) ?? Infinity)) > RULES.hold),
    }
  }
  /** Falling off the bottom, with nothing to be done about it. */
  get sheer() { return this.pup.y < -0.2 }
  /** Gives up on this go, and starts again from the last peg. */
  retreat() { if (this.away <= 0 && !this.ended) this.away = STEP }
  key(x: number, y: number) { return y * this.level.wide + x }
  get dashing() { return this.pup.dash > 0 }

  step(c: Controls) {
    if (this.ended) return
    const { pup, level } = this
    this.time += STEP
    for (const [key, at] of this.loose) if (this.time - at > RULES.knit) this.loose.delete(key)
    if (this.away > 0) { this.away -= STEP; this.seconds += STEP; if (this.away <= 0) this.back(); return }
    if (c.side || c.jump) this.left = true
    if (!this.left) return
    this.seconds += STEP; this.safe = Math.max(0, this.safe - STEP)
    if (this.chase && this.undone < level.finish.x - 12) this.undone += RULES.undo * STEP

    const { jumped, landed } = pup.step(level, this.time, c, this.ground)
    if (jumped) this.tell({ type: 'jump' })
    if (landed) this.tell({ type: 'land', on: landed })
    if (landed === 'loose' || pup.grounded) for (const x of [pup.x - PUP.half, pup.x + PUP.half]) this.tread(Math.floor(x), Math.round(pup.y) - 1)
    if (pup.dash > 0) this.crash()
    this.collect()
    this.touch(c)
    if (pup.y < -2.5) this.fall()
    else if (pup.x > level.finish.x - 0.6 && Math.abs(pup.y - level.finish.y) < 2.5) { this.ended = true; this.tell({ type: 'end' }) }
  }
  private tread(x: number, y: number) {
    const key = this.key(x, y)
    if (this.level.cell(x, y) === '~' && !this.loose.has(key)) { this.loose.set(key, this.time); this.tell({ type: 'drop', x, y }) }
  }
  /** A dash goes straight through a wall that's only tacked up. */
  private crash() {
    const { pup, level } = this, x = Math.floor(pup.x + pup.face * (PUP.half + 0.1))
    for (let y = Math.floor(pup.y); y < pup.y + PUP.tall; y++) if (level.cell(x, y) === '%' && !this.burst.has(this.key(x, y))) {
      // The whole wall goes.
      const all = [[x, y]]
      for (const [cx, cy] of all) { const key = this.key(cx!, cy!); if (level.cell(cx!, cy!) !== '%' || this.burst.has(key)) continue; this.burst.add(key); this.tell({ type: 'burst', x: cx! + 0.5, y: cy! + 0.5 }); all.push([cx! + 1, cy!], [cx! - 1, cy!], [cx!, cy! + 1], [cx!, cy! - 1]) }
    }
  }
  private near(s: Spot, reach = 0.45) { const { pup } = this; return Math.abs(s.x - pup.x) < PUP.half + reach && s.y + 0.5 > pup.y - reach && s.y + 0.5 < pup.y + PUP.tall + reach }
  private collect() {
    const { level, pup } = this
    level.stitches.forEach((s, i) => {
      if (this.got.has(i) || !this.near(s)) return
      this.got.add(i)
      const seam = level.seams[s.seam]!, nth = seam.filter(n => this.got.has(n)).length
      this.tell({ type: 'stitch', at: i, nth, of: seam.length })
      if (nth < seam.length || this.sewn.has(s.seam)) return
      this.sewn.add(s.seam)
      if (this.dashes) { pup.dash = PUP.long; if (!pup.grounded) pup.vy = Math.max(pup.vy, PUP.lift); this.tally.dashes++; this.tell({ type: 'dash', seam: s.seam }) }
    })
    level.seams.forEach((seam, n) => {
      if (this.sewn.has(n) || this.lost.has(n) || pup.x < level.stitches[seam.at(-1)!]!.x + 2.5 || !seam.some(i => this.got.has(i))) return
      this.lost.add(n); this.tell({ type: 'lost' })
    })
    level.buttons.forEach((b, i) => { if (!this.buttons.has(i) && this.near(b)) { this.buttons.add(i); this.tell({ type: 'button', at: i }) } })
    level.patches.forEach((b, i) => { if (!this.patches.has(i) && !this.patched && this.near(b)) { this.patches.add(i); this.patched = true; this.tell({ type: 'patch', at: i }) } })
    level.pegs.forEach((p, i) => { if (i > this.peg && pup.x > p.x) { this.peg = i; this.tell({ type: 'peg', at: i }) } })
  }
  private touch(c: Controls) {
    const { pup, level, time } = this
    for (const creature of level.creatures) {
      if (this.gone.has(creature)) continue
      const how = meets(creature, pup, time)
      if (!how) continue
      if (pup.dash > 0) { if (creature.kind !== 'scissors') { this.gone.add(creature); this.tell({ type: 'bash', creature }) } }
      else if (how === 'bounce') { this.gone.add(creature); pup.bounce(c.jump); this.tell({ type: 'stomp', creature }) }
      else this.knock(Math.sign(pup.x - flit(creature, time).x) || -pup.face)
    }
    if (pup.dash <= 0) for (const m of level.movers) if (pup.on !== m && bumps(m, pup, time)) this.knock(Math.sign(pup.x - where(m, time)) || -pup.face)
  }
  private knock(away: number) {
    if (this.safe > 0 || this.away > 0) return
    this.tally.knocks++
    if (!this.patched) { this.away = RULES.away; this.tell({ type: 'knock' }); return }
    this.patched = false; this.safe = RULES.safe
    this.pup.vx = away * 6; this.pup.vy = 8; this.pup.grounded = false; this.pup.on = undefined
    this.tell({ type: 'knock' })
  }
  /** Falling off costs him his place, not his patch. */
  private fall() { this.tally.falls++; this.away = RULES.away; this.tell({ type: 'fall' }) }
  private back() {
    const { level, pup } = this, at = level.pegs[this.peg] ?? level.start
    Object.assign(pup, new Pup(at.x, at.y)); this.away = 0; this.safe = 0.5; this.left = false
    this.patched = true
    this.gone.clear(); this.loose.clear(); this.burst.clear()
    // A seam that wasn't finished goes back, so it can still be sewn in one go.
    level.seams.forEach((seam, n) => { if (!this.sewn.has(n) && level.stitches[seam.at(-1)!]!.x > at.x) { for (const i of seam) this.got.delete(i); this.lost.delete(n) } })
    if (this.chase) this.undone = at.x - RULES.again
    this.tell({ type: 'back' })
  }
}
