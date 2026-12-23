import type { Controls } from './sim/Pup.ts'

type Control = 'jump' | 'left' | 'right'
const KEYS: Record<string, Control> = { ArrowUp: 'jump', KeyW: 'jump', Space: 'jump', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' }
interface Actions { pause(): void; mute(): void; /** The first touch. */ touched(): void; /** Whether keys play the game, instead of choosing a button. */ playing(): boolean }

/** Keys and thumbs. Each is its own source, so letting go of one never lets go of another. */
export class Input {
  private held = new Map<string, Control>()
  private zone: HTMLElement
  private keys: Record<Control, HTMLElement>
  private controller = new AbortController()

  /** `zone` is the area that thumbs can use: the left half runs and the right half jumps. */
  constructor(zone: HTMLElement, act: Actions) {
    this.zone = zone
    this.keys = { jump: zone.querySelector('.jump')!, left: zone.querySelector('.left')!, right: zone.querySelector('.right')! }
    const options = { signal: this.controller.signal }
    addEventListener('keydown', e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const control = KEYS[e.code]
      if (control && act.playing()) { e.preventDefault(); if (!e.repeat) this.down(e.code, control) }
      else if (e.repeat) return
      else if (e.code === 'KeyP' || e.code === 'Escape') act.pause()
      else if (e.code === 'KeyM') act.mute()
    }, options)
    addEventListener('keyup', e => this.up(e.code), options)
    addEventListener('blur', () => this.clear(), options)
    addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') act.touched() }, options)

    zone.addEventListener('pointerdown', e => {
      if (e.button) return
      e.preventDefault()
      zone.setPointerCapture(e.pointerId)
      this.down(`p${e.pointerId}`, this.under(e))
    }, options)
    zone.addEventListener('pointermove', e => {
      const id = `p${e.pointerId}`, was = this.held.get(id)
      // A thumb can slide between left and right, but a jump stays a jump.
      if (was && was !== 'jump') { const now = this.under(e); if (now !== was && now !== 'jump') this.down(id, now) }
    }, options)
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) zone.addEventListener(type, e => this.up(`p${e.pointerId}`), options)
    zone.addEventListener('contextmenu', e => e.preventDefault(), options)
  }
  private under(e: PointerEvent): Control {
    const box = this.zone.getBoundingClientRect()
    if (e.clientX - box.left > box.width / 2) return 'jump'
    const left = this.keys.left.getBoundingClientRect(), right = this.keys.right.getBoundingClientRect()
    return e.clientX < (left.right + right.left) / 2 ? 'left' : 'right'
  }
  private down(source: string, control: Control) { this.held.set(source, control); this.show() }
  private up(source: string) { if (this.held.delete(source)) this.show() }
  private has(control: Control) { return [...this.held.values()].includes(control) }
  private show() { for (const c of ['jump', 'left', 'right'] as const) this.keys[c].classList.toggle('held', this.has(c)) }
  read(): Controls { return { jump: this.has('jump'), side: Number(this.has('right')) - Number(this.has('left')) } }
  clear() { this.held.clear(); this.show() }
  dispose() { this.controller.abort() }
}
