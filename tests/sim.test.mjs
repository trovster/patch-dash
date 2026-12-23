import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { Level, PUP, Run, STEP, explore, server } from './walker.mjs'
after(() => server.close())

/** A short level: rows from the top, over two rows of land. `P` and `F` are added at the ends. */
const strip = (land, ...above) => new Level([...above.map(r => r.padEnd(land.length)), ' P' + ' '.repeat(land.length - 4) + 'F ', land, land].join('\n'))
const right = { side: 1, jump: false }, still = { side: 0, jump: false }
const go = (run, c, seconds) => { for (let i = 0; i < seconds * 60 && !run.ended; i++) run.step(typeof c === 'function' ? c(run, i) : c) }
const gap = n => strip('#'.repeat(20) + ' '.repeat(n) + '#'.repeat(20))
const leap = (level, dash) => {
  let best = false
  // Every place to jump from, a tenth of a metre apart, for as long as the button is held.
  for (let from = 17; from < 21.2 && !best; from += 0.1) { const run = new Run(level); run.step(right); if (dash) run.pup.dash = 9; go(run, r => ({ side: 1, jump: r.pup.x > from }), 8); best = run.ended && !run.tally.falls }
  return best
}

test('jumps are as high and as long as the levels expect', () => {
  const jump = (hold, side = 0) => { const run = new Run(strip('#'.repeat(60))); go(run, right, 0.5); if (!side) go(run, still, 0.5); const { x, y } = run.pup; let top = 0, i = 0; do { run.step({ side, jump: i < hold }); top = Math.max(top, run.pup.y - y) } while (++i < 200 && !run.pup.grounded); return { top, far: run.pup.x - x, time: i * STEP } }
  const full = jump(99, 1), short = jump(3, 1)
  assert.ok(Math.abs(jump(99).top - 3.3) < 0.15, `${full.top} m high`); assert.ok(Math.abs(full.far - 5.6) < 0.35, `${full.far} m long`); assert.ok(Math.abs(short.top - 1.2) < 0.3, `a short one is ${short.top} m`)
})
test('the main way: 4 m gaps and 2 m steps always work, and 8 m needs a dash', () => {
  assert.ok(explore(gap(4)).finish); assert.ok(leap(gap(4))); assert.ok(leap(gap(5)))
  assert.ok(!explore(gap(8)).finish); assert.ok(!leap(gap(8))); assert.ok(leap(gap(8), true))
  assert.ok(explore(new Level([' P'.padEnd(20) + ' '.repeat(20), ' '.repeat(20) + ' '.repeat(18) + 'F ', ' '.repeat(20) + '#'.repeat(20), ' '.repeat(20) + '#'.repeat(20), '#'.repeat(40)].map((r, i, all) => (i === 0 ? ' '.repeat(40) : i === 3 ? ' P' + all[3].slice(2) : r)).join('\n'))).finish)
})
test('you can jump just after running off an edge, or press just before landing', () => {
  const run = new Run(gap(4)); go(run, r => right, 4); assert.equal(run.tally.falls, 1, 'without a jump he falls')
  const late = new Run(gap(4)); while (late.pup.grounded) late.step(right)
  for (let i = 0; i < 4; i++) late.step(right)
  late.step({ side: 1, jump: true }); assert.ok(late.pup.vy > 10, 'a late jump')
  const early = new Run(strip('#'.repeat(60))); early.step({ side: 1, jump: true }); while (early.pup.vy > 0 || early.pup.y > 2.7) early.step(right)
  let jumped = false; for (let i = 0; i < 10; i++) { early.step({ side: 1, jump: true }); jumped ||= early.pup.vy > 10 } assert.ok(jumped, 'an early jump')
})
test('a finished seam starts a dash, and a missed stitch does not', () => {
  const make = above => new Level([' '.repeat(60), ' '.repeat(60), ' '.repeat(60), (' P    ' + above).padEnd(57) + 'F  ', '#'.repeat(60), '#'.repeat(60)].join('\n'))
  const heard = []; const run = new Run(make('* '.repeat(8)), { tell: e => heard.push(e.type) }); go(run, right, 4)
  assert.equal(heard.filter(t => t === 'stitch').length, 8); assert.equal(heard.filter(t => t === 'dash').length, 1); assert.ok(run.seconds < 8)
  const missed = []; const other = new Run(make('* '.repeat(8)), { tell: e => missed.push(e.type) }); go(other, r => ({ side: 1, jump: r.pup.x > 9 && r.pup.x < 12 }), 5)
  assert.ok(!missed.includes('dash')); assert.equal(missed.filter(t => t === 'lost').length, 1)
})
test('the first knock takes the patch, and the second sends him back to the peg', () => {
  const pins = new Level([' '.repeat(60), ' '.repeat(60), ' P      p        ^           h     '.padEnd(57) + 'F  ', '#'.repeat(60), '#'.repeat(60)].join('\n'))
  const run = new Run(pins); let y = 0
  while (run.patched) { run.step(right); if (++y > 600) assert.fail('never knocked') }
  assert.ok(run.pup.vx < 0, 'knocked back'); assert.ok(run.safe > 1)
  while (run.tally.knocks < 2) { run.step(right); if (++y > 1200) break }
  assert.ok(run.tally.knocks === 2 || run.pup.x > 18, 'a second knock, or he got through while he was safe')
  const again = new Run(pins); go(again, right, 0.4); again.patched = false; while (!again.tally.knocks) again.step(right)
  go(again, still, 1); assert.equal(again.pup.x, 8.5, 'back at the peg'); assert.ok(again.patched)
})
test('a dash that starts in the air lifts him over the gap ahead', () => {
  const run = new Run(new Level([' P      ****      F ', '#########    #######'].join('\n'))); run.step(right)
  Object.assign(run.pup, { x: 8, y: 1.6, vx: 7, vy: -6, grounded: false }); go(run, right, 6); assert.equal(run.tally.dashes, 1); assert.equal(run.tally.falls, 0)
})
test('a dash goes through creatures and tacked-up walls, and nothing else does', () => {
  const wall = new Level([' '.repeat(60), ' '.repeat(60), ' '.repeat(20) + '%' + ' '.repeat(39), ' P'.padEnd(12) + '^' + ' '.repeat(7) + '%' + ' '.repeat(36) + 'F  ', '#'.repeat(60), '#'.repeat(60)].join('\n'))
  const run = new Run(wall); run.step(right); run.pup.dash = 9; go(run, right, 8); assert.ok(run.ended); assert.equal(run.tally.knocks, 0); assert.equal(run.burst.size, 2)
  const slow = new Run(wall); Object.assign(slow.pup, { x: 15 }); go(slow, right, 3); assert.ok(slow.pup.x < 20, 'a wall stops him')
})
test('loose knitting holds for a moment, gives way, and comes back', () => {
  const level = new Level([' '.repeat(40), ' '.repeat(40), ' P'.padEnd(37) + 'F  ', '#'.repeat(10) + '~'.repeat(10) + '#'.repeat(20), '#'.repeat(10) + ' '.repeat(10) + '#'.repeat(20)].join('\n'))
  const run = new Run(level); go(run, right, 8); assert.ok(run.ended && !run.tally.falls, 'running over it is safe')
  const slow = new Run(level); go(slow, r => (r.pup.x < 14 ? right : still), 3); assert.equal(slow.tally.falls, 1, 'stopping is not')
})
test('moths can be jumped on, and springs reach what a jump cannot', () => {
  const level = new Level([' '.repeat(40), ' '.repeat(40), ' '.repeat(40), ' '.repeat(40), ' P       m'.padEnd(37) + 'F  ', '#'.repeat(40)].join('\n')), moth = level.creatures[0], run = new Run(level)
  Object.assign(run.pup, { x: 9.5, y: 4, grounded: false }); run.step(right); for (let i = 0; i < 60 && !run.gone.size; i++) { run.pup.x = moth.x; moth.phase = -run.time / 4; run.step(still) }
  assert.equal(run.gone.size, 1); assert.ok(run.pup.vy > 10); assert.ok(run.patched)
  const spring = new Run(new Level([' '.repeat(40), ' P'.padEnd(37) + 'F  ', '#'.repeat(9) + 'S' + '#'.repeat(30)].join('\n'))); let top = 0; go(spring, r => { top = Math.max(top, r.pup.y); return right }, 3); assert.ok(top > 7, `${top} m`)
})
test('falling costs your place but not your patch, and an unfinished seam goes back', () => {
  const level = new Level([' '.repeat(50), ' P  p * * * * * '.padEnd(47) + 'F  ', '#'.repeat(20) + ' '.repeat(10) + '#'.repeat(20)].join('\n')), run = new Run(level)
  go(run, r => (r.tally.falls ? still : right), 6)
  assert.equal(run.tally.falls, 1); assert.ok(run.patched); assert.equal(run.pup.x, 4.5); assert.equal(run.got.size, 5, 'a sewn seam stays sewn')
})
test('the chase catches you if you stop', () => {
  const level = strip('#'.repeat(120)), run = new Run(level, { chase: true }); go(run, r => (r.pup.x < 20 ? right : still), 12); assert.ok(run.tally.falls >= 1)
  const quick = new Run(level, { chase: true }); go(quick, right, 30); assert.ok(quick.ended && !quick.tally.falls)
})
test('the same controls always give the same run', () => {
  const play = () => { const run = new Run(gap(4)); go(run, (r, i) => ({ side: i % 90 < 70 ? 1 : -1, jump: i % 37 < 12 }), 12); return [run.pup.x, run.pup.y, run.seconds, run.tally.falls] }
  assert.deepEqual(play(), play()); assert.ok(PUP.run)
})
test('a bad drawing is refused', () => {
  for (const [bad, why] of [['P F\n##', /long/], ['P FQ\n####', /drawn with/], ['  F \n####', /0 of P/], ['PPF \n####', /2 of P/]]) assert.throws(() => new Level(bad), why)
})
