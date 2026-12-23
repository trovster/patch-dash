const NS = 'patch-dash:'
const read = (key: string) => { try { return localStorage.getItem(NS + key) } catch { return null } }
const write = (key: string, value: string) => { try { localStorage.setItem(NS + key, value) } catch { /* Storage may be full or switched off. */ } }

/** The best of every go at a level: its time in seconds, the most stitches, and which of its three big buttons have ever been found. */
export interface Best { time: number; stitches: number; buttons: boolean[] }
export type Quilt = Partial<Record<string, Best>>

/** What has been sewn so far. Any square that doesn't make sense is left out. */
export function readQuilt(): Quilt {
  let saved: unknown
  try { saved = JSON.parse(read('quilt') ?? '') } catch { return {} }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {}
  return Object.fromEntries(Object.entries(saved).flatMap(([id, b]) => {
    const { time, stitches, buttons } = (b ?? {}) as Partial<Best>
    if (!/^[1-4]-[1-3]$/.test(id) || typeof time !== 'number' || !(time > 0) || !Number.isFinite(time)) return []
    return [[id, { time, stitches: Number.isInteger(stitches) && stitches! > 0 ? stitches! : 0, buttons: [0, 1, 2].map(i => Array.isArray(buttons) && buttons[i] === true) }]]
  }))
}
export const saveQuilt = (quilt: Quilt) => write('quilt', JSON.stringify(quilt))
export const readMuted = () => read('muted') === '1'
export const saveMuted = (muted: boolean) => write('muted', muted ? '1' : '0')
