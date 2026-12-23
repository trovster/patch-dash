// Plays the way a person does, dashes and all: it looks a couple of moves ahead, and its thumbs are a little late and a little uneven.
import { PUP, Run, STEP, bumps, home, meets } from './walker.mjs'

const RUN = { side: 1, hold: 0, long: 9 }, MOVES = [RUN, { side: 1, hold: 40 }, { side: 1, hold: 11 }, { side: 1, hold: 4 }, { side: 0, hold: 0, long: 14 }, { side: 0, hold: 40 }, { side: -1, hold: 0, long: 9 }, { side: 1, hold: 40, wait: 16 }]
const BACK = { side: -1, hold: 0, long: 24 }
const press = (m, i) => ({ side: i < (m.wait ?? 0) ? 0 : m.side, jump: i < m.hold })

/** What would happen, without telling anyone: where he'd be, or nothing if it would hurt. */
function imagine(run, from, move) {
  const pup = from.pup.copy(), gone = new Set(from.gone), { level } = run, least = move.hold ? 1 : move.long
  for (let i = 0; i < 200; i++) {
    const c = press(move, i), time = from.time + (i + 1) * STEP
    pup.step(level, time, c, run.ground)
    if (pup.dash <= 0) {
      for (const k of level.creatures) { if (Math.abs(k.x - pup.x) > 4 || run.gone.has(k) || gone.has(k)) continue; const how = meets(k, pup, time); if (how === 'hurt' && run.safe - i * STEP <= 0) return; if (how === 'bounce') { gone.add(k); pup.bounce(c.jump) } }
      for (const m of level.movers) if (m.kind === 'reel' && pup.on !== m && bumps(m, pup, time) && run.safe - i * STEP <= 0) return
    } else if (level.cell(Math.floor(pup.x + pup.face * 0.5), Math.floor(pup.y)) === '%') pup.x += pup.face * 0.4
    if (pup.y < -1 || pup.x - PUP.half < run.undone + 6 * i * STEP) return
    if (home(level, pup)) return { pup, time, gone, home: true }
    if (pup.grounded && i >= least) return { pup, time, gone }
  }
}
function plan(run, from, deep) {
  let best = { score: -Infinity, move: MOVES[4] }
  for (const move of MOVES) {
    const to = imagine(run, from, move); if (!to) continue
    // Sooner is better, and so is simply running.
    const score = to.home ? 1e6 - to.time : (deep ? plan(run, to, deep - 1).score : to.pup.x - (to.time - run.time) * 2.5) - (move === RUN ? 0 : 0.15)
    if (score > best.score) best = { score, move }
  }
  return best
}

export const dice = seed => () => ((seed = Math.imul(seed ^ seed >>> 15, 1 | seed) + 0x6D2B79F5 | 0), ((seed ^ seed >>> 14) >>> 0) / 4294967296)
/** Plays a whole level. `late` is the most frames that a press can come after it should. */
export function play(sheet, level, random, late = 3, tell) {
  const run = new Run(level, { chase: sheet.chase, tell: e => tell?.(e, run) }); let move = RUN, i = 99, wait = 0, hold = 0, far = 0, since = 0
  for (let n = 0; n < 60 * 240 && !run.ended; n++) {
    const done = run.pup.grounded && i >= (move.hold ? 2 : move.long)
    // Getting nowhere for a few seconds, it tries anything, as people do.
    if (Math.abs(run.pup.x - far) > 5) { far = run.pup.x; since = n }
    const lost = n - since > 240
    if (done && run.away <= 0) { move = lost ? [...MOVES, BACK][Math.floor(random() * (MOVES.length + 1))] : plan(run, { pup: run.pup, time: run.time, gone: [] }, 2).move; i = 0; wait = move.hold ? Math.floor(random() * (late + 1)) : 0; hold = Math.round(move.hold * (0.85 + random() * 0.3)) }
    if (wait > 0) { wait--; run.step({ side: 1, jump: false }) } else run.step({ side: i < (move.wait ?? 0) ? 0 : i > 90 ? 1 : move.side, jump: i++ < hold })
  }
  return run
}
