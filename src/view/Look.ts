import type { Kind } from './Fabric.ts'
import type { PropName } from './Props.ts'

/** One sheet of fabric that runs the length of a level, in front or behind. */
export interface Layer {
  /** Its front edge. 0 is where Patch runs, and more is nearer the camera. */
  z: number
  /** The height of its top edge, and the waves in it: metres high, metres long, and where they start. */
  y: number
  waves: [height: number, length: number, start: number][]
  fabric: Kind
  color: string
  /** Metres for one repeat of the texture. */
  scale: number
  stitch?: string
  /** Drawn in the soft-focus pass behind everything. */
  far?: boolean
  props?: { names: PropName[]; /** Metres between them, roughly. */ every: number; size?: number; back?: number; lift?: number }
}
export interface Look {
  name: string
  sky: { low: string; high: string }
  light: { key: string; power: number; above: string; below: string; fill: number }
  /** What the land is made of, and what's sewn along the top of it. */
  land: { fabric: Kind; color: string; scale: number; trim: Kind; top: string; thread: string; hem: 'scallop' | 'zigzag' | 'drip' | 'fringe' }
  /** Small things that grow on the land, behind Patch. */
  grows: { names: PropName[]; size: number; every: number }
  layers: Layer[]
  /** What hangs in the air on a thread. */
  hangs: { names: PropName[]; every: number; size: number; high: number }
  /** What his paws sound like: how high, and how dull. */
  paws: [pitch: number, soft: number]
}

export const LOOKS: Look[] = [
  {
    name: 'The Meadow', sky: { low: '#e4ecc0', high: '#58aeb8' }, light: { key: '#ffe7c0', power: 3.3, above: '#b4dbe4', below: '#6a6a3a', fill: 1.1 },
    land: { fabric: 'felt', color: '#bd7c44', scale: 5, trim: 'felt', top: '#86bd3f', thread: '#fdf6d8', hem: 'scallop' },
    grows: { names: ['bush', 'toadstool', 'bush', 'tree_pom'], size: 0.55, every: 7 },
    layers: [
      { z: 2.6, y: -1.7, waves: [[0.5, 23, 1], [0.3, 9, 0]], fabric: 'felt', color: '#5f9a3a', scale: 8, stitch: '#dcebaa' },
      { z: 3.5, y: -4.2, waves: [[0.6, 17, 2], [0.2, 7, 1]], fabric: 'felt', color: '#3f7d54', scale: 8, stitch: '#a9d3a2' },
      { z: 4.4, y: -7, waves: [[0.5, 14, 2]], fabric: 'cord', color: '#33798f', scale: 10 },
      { z: -9, y: 1.6, waves: [[1.7, 46, 0.6], [0.7, 19, 2]], fabric: 'felt', color: '#dcae3f', scale: 11, stitch: '#fff3cd', props: { names: ['tree_fir', 'tree_pom', 'tree_pom', 'toadstool'], every: 9, size: 1, back: 2 } },
      { z: -26, y: 4.4, waves: [[2.8, 71, 2], [1.1, 30, 0]], fabric: 'felt', color: '#6ba359', scale: 15, stitch: '#dcebb4', far: true, props: { names: ['tree_fir', 'tree_pom'], every: 13, size: 1.6, back: 3 } },
      { z: -50, y: 8, waves: [[4, 118, 4], [1.6, 52, 1]], fabric: 'cord', color: '#4b9aa8', scale: 24, far: true },
    ],
    hangs: { names: ['cloud'], every: 17, size: 0.8, high: 13 }, paws: [150, 700],
  },
  {
    name: 'Corduroy Canyon', sky: { low: '#fbe0a6', high: '#dd8a55' }, light: { key: '#ffdcae', power: 3.4, above: '#f3c49a', below: '#7a3a26', fill: 1 },
    land: { fabric: 'cord', color: '#b9532c', scale: 4, trim: 'cord', top: '#f2b24a', thread: '#fff3dc', hem: 'zigzag' },
    grows: { names: ['boulder', 'cactus'], size: 0.5, every: 9 },
    layers: [
      { z: 2.6, y: -1.8, waves: [[0.5, 27, 0], [0.3, 11, 3]], fabric: 'cord', color: '#933c22', scale: 5, stitch: '#f3c58f' },
      { z: 3.5, y: -4.4, waves: [[0.6, 19, 1]], fabric: 'hessian', color: '#7a2f20', scale: 6 },
      { z: 4.4, y: -7.2, waves: [[0.5, 15, 1]], fabric: 'cord', color: '#54202a', scale: 9 },
      { z: -9, y: 1, waves: [[1.5, 58, 1], [0.7, 23, 0]], fabric: 'hessian', color: '#eba452', scale: 8, stitch: '#fff0d2', props: { names: ['bunting', 'mesa', 'cactus', 'boulder'], every: 15, size: 0.9, back: 3 } },
      { z: -26, y: 4, waves: [[3, 83, 3], [1.2, 35, 1]], fabric: 'cord', color: '#c9602f', scale: 14, stitch: '#f5c99a', far: true, props: { names: ['mesa'], every: 26, size: 1.9, back: 3 } },
      { z: -50, y: 7.5, waves: [[4.5, 131, 0], [2, 60, 2]], fabric: 'cord', color: '#a34a38', scale: 24, far: true },
    ],
    hangs: { names: ['kite', 'cloud'], every: 19, size: 0.85, high: 13.5 }, paws: [210, 1300],
  },
  {
    name: 'The Woolly Woods', sky: { low: '#d2e4ea', high: '#5a80ac' }, light: { key: '#fff0dc', power: 3, above: '#a9c8ee', below: '#4f6a8a', fill: 1.25 },
    land: { fabric: 'knit', color: '#4c7aa6', scale: 3.4, trim: 'knit', top: '#f4f4ef', thread: '#8db4d4', hem: 'drip' },
    grows: { names: ['snowy', 'drift', 'drift'], size: 0.5, every: 8 },
    layers: [
      { z: 2.6, y: -1.7, waves: [[0.6, 25, 1], [0.3, 10, 0]], fabric: 'knit', color: '#d9e4ea', scale: 5 },
      { z: 3.5, y: -4.3, waves: [[0.6, 19, 3]], fabric: 'knit', color: '#7f9fc0', scale: 5 },
      { z: 4.4, y: -7, waves: [[0.5, 14, 2]], fabric: 'knit', color: '#3d5b8a', scale: 6 },
      { z: -9, y: 1.4, waves: [[1.7, 49, 0], [0.7, 21, 2]], fabric: 'knit', color: '#c9d9e4', scale: 7, props: { names: ['snowy', 'snowy', 'drift'], every: 8, size: 1.1, back: 2 } },
      { z: -26, y: 4.4, waves: [[2.8, 76, 2], [1.1, 33, 1]], fabric: 'knit', color: '#7ba0bf', scale: 11, far: true, props: { names: ['snowy'], every: 11, size: 1.8, back: 3 } },
      { z: -50, y: 8.5, waves: [[4, 121, 4], [1.5, 49, 0]], fabric: 'knit', color: '#6488b4', scale: 18, far: true },
    ],
    hangs: { names: ['cloud', 'cloud', 'cloud', 'moon'], every: 20, size: 0.8, high: 13.5 }, paws: [120, 450],
  },
  {
    name: 'The Sewing Table', sky: { low: '#d08a55', high: '#54365a' }, light: { key: '#ffd3a0', power: 3.6, above: '#b8a4d0', below: '#8a5236', fill: 1.35 },
    land: { fabric: 'wood', color: '#b87840', scale: 6, trim: 'hessian', top: '#e8cd97', thread: '#2f8f86', hem: 'fringe' },
    grows: { names: ['thimble', 'reel', 'thimble'], size: 0.42, every: 11 },
    layers: [
      { z: 2.6, y: -1.8, waves: [[0.4, 29, 1]], fabric: 'hessian', color: '#8f5a7a', scale: 5, stitch: '#f0c9d8' },
      { z: 3.5, y: -4.4, waves: [[0.4, 21, 0]], fabric: 'felt', color: '#5a3a66', scale: 8 },
      { z: 4.4, y: -7.2, waves: [[0.4, 16, 2]], fabric: 'felt', color: '#38264a', scale: 9 },
      { z: -9, y: 0.6, waves: [[0.5, 61, 1]], fabric: 'wood', color: '#96592f', scale: 9, props: { names: ['reel', 'tin', 'thimble', 'reel'], every: 11, size: 1, back: 3 } },
      { z: -26, y: 2.6, waves: [[0.8, 90, 2]], fabric: 'hessian', color: '#8a5a4a', scale: 12, far: true, props: { names: ['lamp', 'reel', 'tin', 'reel'], every: 21, size: 1.8, back: 3 } },
      { z: -50, y: 5, waves: [[1.4, 120, 4]], fabric: 'felt', color: '#6b4460', scale: 24, far: true },
    ],
    hangs: { names: [], every: 20, size: 1, high: 14 }, paws: [260, 2200],
  },
]
