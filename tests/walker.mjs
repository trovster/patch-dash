// Proves things about a level by trying every sensible run and jump from every place that Patch can stand. He's moved by Pup.ts itself, so the two can't disagree.
import { modules } from './harness.mjs'

export const { server, result: [{ Level, where, BEAT }, { PUP, Pup, STEP }, { RULES, Run, bumps, meets }, { LEVELS }] } = await modules(['sim/Level', 'sim/Pup', 'sim/Run', 'levels'])
/** [which way, how many frames to hold jump, how many frames to go straight up first] */
const ACTS = [[1, 0], [-1, 0], [1, 3], [1, 9], [1, 40], [-1, 3], [-1, 9], [-1, 40], [0, 40], [0, 9], [1, 40, 14], [-1, 40, 14], [0, 0]]
const held = ([side, jump, wait = 0], i) => ({ side: i < wait ? 0 : side, jump: i < jump })
const solid = level => ({ solid: (x, y) => level.land(x, y) || level.cell(x, y) === '%', holds: (x, y) => level.cell(x, y) === '~' })
const near = (s, p, reach = 0.45) => Math.abs(s.x - p.x) < PUP.half + reach && s.y + 0.5 > p.y - reach && s.y + 0.5 < p.y + PUP.tall + reach
export const home = (level, p) => p.x > level.finish.x - 0.6 && Math.abs(p.y - level.finish.y) < 2.5

/** Does one thing until he's standing again. `each` sees every frame. Nothing comes back if he falls or gets hurt. */
function act(level, ground, node, what, each) {
  const pup = node.pup.copy(), gone = new Set(), long = what[1] ? 1 : what[0] ? 5 : 14, from = pup.x - 14, to = pup.x + 14
  const creatures = level.creatures.filter(c => c.x > from && c.x < to), movers = level.movers.filter(m => m.kind === 'reel' && m.to > from && m.from < to)
  for (let i = 0; i < 260; i++) {
    const c = held(what, i), time = (node.frame + i + 1) * STEP
    pup.step(level, time, c, ground)
    for (const creature of creatures) {
      if (Math.abs(creature.x - pup.x) > 4 || gone.has(creature)) continue
      const how = meets(creature, pup, time)
      if (how === 'hurt') return { end: 'hurt' }
      if (how) { gone.add(creature); pup.bounce(c.jump) }
    }
    for (const m of movers) if (pup.on !== m && bumps(m, pup, time)) return { end: 'hurt' }
    each?.(pup, node.frame + i + 1)
    if (pup.y < -2.5) return { end: 'fall' }
    if (home(level, pup)) return { end: 'home', pup, frame: node.frame + i + 1 }
    if (pup.grounded && i >= long) return { pup, frame: node.frame + i + 1 }
  }
  return { end: 'hurt' }
}
/** The same place, moving the same way, at the same point in whatever is moving nearby. */
function keyOf(level, { pup, frame }) {
  let cycle = 0
  for (const m of level.movers) if (pup.x > m.from - 12 && pup.x < m.to + 12) cycle = Math.max(cycle, m.period)
  for (const c of level.creatures) if (c.kind !== 'pins' && Math.abs(c.x - pup.x) < 11) cycle = Math.max(cycle, c.kind === 'moth' ? 4 : BEAT)
  return `${Math.round(pup.x * 3)},${Math.round(pup.y * 2)},${Math.sign(Math.round(pup.vx))},${cycle && Math.floor((frame * STEP % cycle) / cycle * 8)}`
}
const begin = level => ({ pup: new Pup(level.start.x, level.start.y), frame: 0 })

/** Everywhere he can get to, soonest first, and what he can touch on the way. */
export function explore(level, from = begin(level), until = () => false) {
  const ground = solid(level), nodes = new Map(), queue = [], got = new Set(), want = [...level.stitches, ...level.buttons]
  const add = node => { const key = keyOf(level, node); if (nodes.has(key)) return key; nodes.set(key, node); node.to = []; (queue[node.frame - from.frame] ??= []).push(node); return key }
  add(from)
  let finish
  for (let f = 0; f < queue.length; f++) for (const node of queue[f] ?? []) {
    if (until(node.pup)) return { nodes, got, finish: node }
    for (const what of ACTS) {
      // Loose knitting doesn't wait.
      if ((!what[0] || what[2]) && level.cell(Math.floor(node.pup.x), Math.round(node.pup.y) - 1) === '~') continue
      const out = act(level, ground, node, what, p => { for (const s of want) if (Math.abs(s.x - p.x) < 1 && !got.has(s) && near(s, p)) got.add(s) })
      if (out.end === 'fall' || out.end === 'hurt') node.falls = true
      else if (out.end === 'home') { node.home = true; if (!finish || out.frame < finish.frame) finish = { ...out, before: node, what } }
      else if (out.pup) node.to.push(add({ ...out, before: node, what }))
    }
  }
  return { nodes, got, finish }
}
/** Places with no way to the finish, and no way to fall or be hurt, and so go back to the peg. */
export function stuck({ nodes }) {
  const back = new Map(), fine = new Set(), queue = []
  for (const [key, n] of nodes) { for (const to of n.to) { if (!back.has(to)) back.set(to, []); back.get(to).push(key) } if (n.home || n.falls) { fine.add(key); queue.push(key) } }
  for (const key of queue) for (const b of back.get(key) ?? []) if (!fine.has(b)) { fine.add(b); queue.push(b) }
  return [...nodes].filter(([key]) => !fine.has(key)).map(([, n]) => n.pup)
}
/** What he did to get somewhere, frame by frame. */
export function route(node) {
  const steps = []
  for (let n = node; n.before; n = n.before) steps.unshift(Array.from({ length: n.frame - n.before.frame }, (_, i) => held(n.what, i)))
  return steps.flat()
}
/** Whether a whole seam can be sewn without going back. */
export function sews(level, seam, nodes) {
  const all = level.seams[seam].map(i => level.stitches[i]), first = Math.min(...all.map(s => s.x)), last = Math.max(...all.map(s => s.x)), ground = solid(level), full = 2 ** all.length - 1, seen = new Set(), stacks = all.map(() => []); stacks.push([])
  const count = mask => { let n = 0; for (let m = mask; m; m &= m - 1) n++; return n }
  let most = 0
  const add = (node, mask) => { const key = keyOf(level, node) + '|' + mask; if (seen.has(key) || node.pup.x < first - 9 || node.pup.x > last + 9) return; seen.add(key); most = Math.max(most, count(mask)); stacks[count(mask)].push([node, mask]) }
  for (const n of nodes.values()) if (n.pup.x < first && n.pup.x > first - 4) add(n, 0)
  for (let tries = 0; tries < 6000; tries++) {
    const stack = stacks.findLast(s => s.length)
    if (!stack) break
    const [node, was] = stack.pop()
    for (const what of ACTS) {
      let mask = was
      const out = act(level, ground, node, what, p => all.forEach((s, i) => { if (!(mask >> i & 1) && near(s, p)) mask |= 1 << i }))
      if (mask === full) return all.length
      if (out.pup && !out.end) add(out, mask)
    }
  }
  return most
}
