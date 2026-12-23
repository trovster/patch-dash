// Everything that has to be true of a level. Each world has its own test file, so that they run side by side.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { LEVELS, Level, PUP, RULES, Run, STEP, explore, route, server, sews, stuck } from './walker.mjs'
import { dice, play } from './player.mjs'

export function prove(world) {
  after(() => server.close())
  for (const sheet of LEVELS.filter(l => l.world === world)) test(`${sheet.id} ${sheet.name}`, () => {
    const level = new Level(sheet.drawing), all = explore(level), at = s => `${s.x},${s.y}`
    assert.equal(level.buttons.length, 3); assert.ok(level.pegs.length >= 3); assert.equal(level.tall, 14)
    assert.ok(level.seams.length >= 5 && level.seams.every(s => s.length >= 8 && s.length <= 12), 'seams of 8 to 12')
    assert.ok(all.finish, 'it can be finished without a dash')
    assert.deepEqual([...level.stitches, ...level.buttons].filter(s => !all.got.has(s)).map(at), [], 'out of reach')
    assert.deepEqual(stuck(all).map(at), [], 'dead ends')
    level.seams.forEach((seam, i) => assert.equal(sews(level, i, all.nodes), seam.length, `seam ${i + 1} in one go`))

    // The way that the search found works in the real rules, knitting that gives way and all.
    const controls = route(all.finish), run = new Run(level, { chase: sheet.chase, dashes: false })
    for (const c of controls) run.step(c)
    assert.ok(run.ended && run.patched && !run.tally.falls, 'the same way works in the game')
    // Wasting 15% of your time still leaves you ahead of the unravelling.
    if (sheet.chase) for (let n = all.finish; n.before; n = n.before) assert.ok(level.start.x - RULES.behind + RULES.undo * n.frame * STEP / 0.85 < n.pup.x - PUP.half, `caught at ${n.pup.x.toFixed(0)} m`)
    // Somebody with slow, uneven thumbs gets there too.
    for (const seed of [1, 2]) { const { ended, seconds, tally } = play(sheet, level, dice(seed * 7919), 4); assert.ok(ended && seconds < 150 && tally.falls + tally.knocks < 12, `player ${seed}: ${seconds.toFixed(0)} s, ${JSON.stringify(tally)}`) }
    // Nobody comes back somewhere that hurts.
    for (const peg of level.pegs) {
      const here = new Run(level, { dashes: false }); Object.assign(here.pup, { x: peg.x, y: peg.y })
      for (let i = 0; i < 60 * 8; i++) here.step({ side: i < 2 ? 1 - i * 2 : 0, jump: false })
      assert.ok(here.patched && here.pup.y === peg.y, `the peg at ${peg.x} is safe`)
      assert.ok(level.land(Math.floor(peg.x), peg.y - 1), `the peg at ${peg.x} is on land`)
    }
  })
}
