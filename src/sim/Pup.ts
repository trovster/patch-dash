import { clamp } from './Noise.ts'
import { where } from './Level.ts'
import type { Level, Mover } from './Level.ts'

export const STEP = 1 / 60
/** Metres and seconds. Every level depends on these, so run the tests after any change. */
export const PUP = {
  half: 0.4, tall: 1.2,
  run: 7, dash: 11, /** Seconds of dash for a whole seam. */ long: 2.5, /** Seconds to get up to speed. */ get: 0.15,
  leap: 15.65, up: 36, down: 52, most: 22, /** What's left of a jump that's let go early. */ cut: 0.45,
  /** You can still jump this long after running off an edge, or press this long before landing. */
  late: 0.1, early: 0.12,
  spring: 23, bounce: 12.5, /** A dash that starts in the air comes with a leap, so that it never drops him in the gap he was about to clear. */ lift: 10,
  /** How far it helps you round a corner. */
  kind: 0.3,
}
export interface Controls { side: number; jump: boolean }
/** What's there at the moment, since some of it comes undone. */
export interface Ground { /** Nothing gets through it. */ solid(x: number, y: number, dashing: boolean): boolean; /** Loose knitting that holds you up, but that you can jump up through. */ holds(x: number, y: number): boolean }
export type Landed = 'land' | 'spring' | 'loose' | 'mover'

/** Patch, as far as the rules care: a box that runs and jumps. `x` is his middle and `y` is under his feet. */
export class Pup {
  x: number
  y: number
  vx = 0
  vy = 0
  face = 1
  grounded = true
  /** Seconds of dash left. */
  dash = 0
  /** What he's riding on. */
  on?: Mover
  private late = 0
  private early = 0
  private held = false
  private rising = false

  constructor(x: number, y: number) { this.x = x; this.y = y }
  copy() { return Object.assign(new Pup(0, 0), this) }

  /** One step. Says whether he has just jumped, and what he has just landed on. */
  step(level: Level, time: number, c: Controls, ground: Ground): { jumped: boolean; landed?: Landed } {
    const dashing = this.dash > 0, inside = (x: number, y: number) => {
      for (const px of [x - PUP.half, x + PUP.half - 1e-6]) for (const py of [y, y + 0.6, y + PUP.tall - 1e-6]) if (ground.solid(Math.floor(px), Math.floor(py), dashing)) return true
      return false
    }
    this.dash = Math.max(0, this.dash - STEP)
    // Riding along.
    if (this.on) { const by = where(this.on, time) - where(this.on, time - STEP); if (!inside(this.x + by, this.y)) this.x += by }

    const top = dashing ? PUP.dash : PUP.run, wish = c.side * top, most = top / PUP.get * STEP
    this.vx += clamp(wish - this.vx, -most, most)
    if (c.side) this.face = Math.sign(c.side)

    this.early = c.jump && !this.held ? PUP.early : Math.max(0, this.early - STEP)
    this.held = c.jump
    this.late = this.grounded ? PUP.late : Math.max(0, this.late - STEP)
    let jumped = false
    if (this.early > 0 && this.late > 0) { this.vy = PUP.leap; this.early = this.late = 0; this.grounded = false; this.on = undefined; this.rising = true; jumped = true }
    if (this.rising && !c.jump && this.vy > 0) { this.vy *= PUP.cut; this.rising = false }
    if (this.vy <= 0) this.rising = false

    // Across.
    let x = clamp(this.x + this.vx * STEP, PUP.half, level.wide - PUP.half)
    if (inside(x, this.y)) {
      const lip = Math.floor(this.y + PUP.kind) // a toe that only just catches the edge is lifted over it
      if (!this.grounded && this.vy < 4 && lip > this.y && !inside(x, lip)) { this.y = lip; this.vy = Math.max(0, this.vy) } else { x = this.x; this.vx = 0 }
    }
    this.x = x

    // Up and down.
    if (this.grounded) {
      const under = this.under(level, time, ground, this.y + 0.02)
      if (under?.kind === 'spring') return { jumped, landed: this.launch() }
      this.on = under?.mover
      if (under && under.top > this.y - 0.05) return { jumped }
      this.grounded = false; this.on = undefined
    }
    this.vy = Math.max(-PUP.most, this.vy - (this.vy > 0 ? PUP.up : PUP.down) * STEP)
    const was = this.y
    let y = was + this.vy * STEP
    if (this.vy > 0 && inside(this.x, y)) {
      // A head that only just catches a corner slides round it.
      const round = [PUP.kind, -PUP.kind].find(by => !inside(this.x + by, y))
      if (round === undefined) { y = this.y; this.vy = 0 } else this.x += round
    }
    this.y = y
    if (this.vy > 0) return { jumped }
    const under = this.under(level, time, ground, Math.max(was, y))
    if (!under || under.top < y) return { jumped }
    this.y = under.top; this.vy = 0; this.grounded = true; this.on = under.mover
    return { jumped, landed: under.kind === 'spring' ? this.launch() : under.kind }
  }
  /** Something bounces him: a moth. Holding jump goes higher. */
  bounce(jump: boolean) { this.vy = jump ? PUP.leap : PUP.bounce; this.grounded = false; this.on = undefined; this.late = 0; this.rising = false }

  private launch(): Landed { this.vy = PUP.spring; this.grounded = false; this.on = undefined; this.late = 0; return 'spring' }
  /** The highest thing under his feet that isn't above `from`. */
  private under(level: Level, time: number, ground: Ground, from: number) {
    let best: { top: number; kind: Landed; mover?: Mover } | undefined
    for (const px of [this.x - PUP.half, this.x + PUP.half - 1e-6]) {
      const cx = Math.floor(px)
      for (let cy = Math.floor(from + 1e-6); cy >= Math.floor(this.y) - 1; cy--) {
        const top = cy + 1, sign = level.cell(cx, cy)
        if (top > from + 1e-6 || !ground.solid(cx, cy, this.dash > 0) && !ground.holds(cx, cy)) continue
        // A spring only counts if his middle is over it.
        const kind: Landed = sign === 'S' && Math.floor(this.x) === cx ? 'spring' : sign === '~' ? 'loose' : 'land'
        if (!best || top > best.top || top === best.top && kind === 'spring') best = { top, kind }
        break
      }
    }
    for (const m of level.movers) if (m.top <= from + 0.08 && m.top > this.y - 1 && this.x > m.from - 2 && this.x < m.to + 2 && (!best || m.top > best.top) && Math.abs(where(m, time) - this.x) < m.half + PUP.half * 0.7) best = { top: m.top, kind: 'mover', mover: m }
    return best
  }
}
