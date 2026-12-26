![Patch Dash: The Runaway Stitch. Leap seam to seam.](public/assets/img/og-image.jpg)

# Patch Dash: The Runaway Stitch

> **Leap seam to seam.**

[![Play Patch Dash: The Runaway Stitch](play-the-game.svg)](https://patch-dash.games.trovster.com)
<br>
[Find out more](https://games.trovster.com/patch-dash/)

A side-scrolling platformer, built with three.js. Patch, a scruffy knitted puppy, has popped a stitch, and it's running away. Chase it through twelve levels in four worlds: felt meadows, corduroy canyons, woolly snow and the inside of a sewing box.

**Every stitch in a seam makes a dash.** The red stitches come in seams of 10. Collect a whole one without missing any and Patch does a **Patch dash**: 2.5 seconds, half as fast again, straight through anything in the way. The next seam starts about where the dash ends, so a good run is one dash after another.

**The third level of each world comes undone behind you.** Don't hang about.

## Controls

| | Touch | Keyboard |
| --- | --- | --- |
| Run | Hold ‹ or ›, bottom left | ← → or A D |
| Jump | Hold anywhere on the right half | Space, ↑ or W |
| Choose a level | Tap a square of the quilt | Arrows, then Space or Enter |
| Pause / mute | Buttons, top right | P or Escape / M |

- **Hold for longer to jump higher.** A quick press is a hop.
- **The patch over his eye is his only protection.** The first knock takes it off, and the next sends him back to the last peg. A felt patch puts it back.
- **Falling costs your place**, but not your patch. A clothes peg marks where you'll come back.
- **Land on a moth** to bounce off it. Pincushions, rolling reels and scissors are best jumped, or dashed through.
- **Three big buttons** are hidden in each level, off the main way.

Each finished level is a square sewn on to the quilt, with your best time and the big buttons that you've found.

## Development

Use Node 24 (`.nvmrc`). Run `npm ci`, then `npm run dev`. `npm run build` type-checks and builds `dist/`.

`npm test` checks the rules, and proves these things about every level by searching all the ways through it:

- It can be finished without a dash and without losing the patch.
- Every stitch and big button can be reached, and every seam can be collected in one go.
- There is nowhere to get stuck, and no peg brings him back somewhere that hurts.
- You can waste 15% of your time and still stay ahead of the unravelling.
- A bot with slow, uneven thumbs gets to the end.

Add these to the URL to jump to a view:

- `?level=2-3` starts that level. Add `&x=120` to start that far along, which doesn't count towards the quilt.
- `?unlock` opens every level.
- `?dash` never stops dashing.
- `?touch` shows the touch controls.
- `?stats` shows the frame rate, draw calls and how far along Patch is.

The levels are drawings in `src/levels.ts`, one character to a metre. The signs are explained at the top of `src/sim/Level.ts`. Run the tests after any change to one.

The rules are in `src/sim/`, which knows nothing about the picture. A push to `main` publishes the game to GitHub Pages.

See [docs/artwork.md](docs/artwork.md) for the fabrics and the images.
