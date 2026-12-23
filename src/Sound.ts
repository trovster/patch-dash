import { lerp, mulberry32 } from './sim/Noise.ts'

const LOUD = 0.9
interface Layer { filter: BiquadFilterNode; gain: GainNode }

/** Every sound is synthesised, so there are no recordings to download. */
export class Sound {
  readonly ctx: BaseAudioContext
  private master: GainNode
  /** Single sounds go through here, to stand out over the rumble. */
  private shots: GainNode
  private pink: AudioBuffer
  private roar: Layer
  private crackle: Layer

  /** Create this inside the first press: iOS only lets sound start from a touch. */
  constructor(muted = false, ctx: BaseAudioContext = new AudioContext()) {
    this.ctx = ctx
    this.master = ctx.createGain(); this.master.gain.value = muted ? 0 : LOUD
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -12; limit.ratio.value = 7
    this.master.connect(limit).connect(ctx.destination)
    this.shots = ctx.createGain(); this.shots.gain.value = 2.3; this.shots.connect(this.master)
    this.pink = this.noise()
    this.roar = this.layer('lowpass', 240, 0.7)
    this.crackle = this.layer('bandpass', 1100, 0.6, 1.37)
  }
  /** Paul Kellet's pink noise filter, with the end blended into the start so the loop has no click. */
  private noise() {
    const { ctx } = this, buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), data = buffer.getChannelData(0), random = mulberry32(5)
    let a = 0, b = 0, c = 0
    for (let i = 0; i < data.length; i++) { const w = random() * 2 - 1; a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913; data[i] = (a + b + c + w * 0.1848) * 0.16 }
    const fade = Math.floor(ctx.sampleRate / 5)
    for (let i = 0; i < fade; i++) data[data.length - fade + i] = lerp(data[data.length - fade + i]!, data[i]!, i / fade)
    return buffer
  }
  private layer(type: BiquadFilterType, frequency: number, q: number, rate = 1): Layer {
    const { ctx } = this, source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain()
    source.buffer = this.pink; source.loop = true; source.playbackRate.value = rate
    filter.type = type; filter.frequency.value = frequency; filter.Q.value = q; gain.gain.value = 0
    source.connect(filter).connect(gain).connect(this.master)
    source.start(0, Math.random() * 3)
    return { filter, gain }
  }
  setMuted(muted: boolean) { this.master.gain.setTargetAtTime(muted ? 0 : LOUD, this.ctx.currentTime, 0.04) }
  setActive(active: boolean) { if (this.ctx instanceof AudioContext) void (active ? this.ctx.resume() : this.ctx.suspend()).catch(() => {}) }

  /** One note that slides. */
  private hit(from: number, length: number, loud: number, type: OscillatorType = 'sine', to = from, wait = 0) {
    const { ctx } = this, t = ctx.currentTime + wait, o = ctx.createOscillator(), g = ctx.createGain()
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    o.connect(g).connect(this.shots); o.start(t); o.stop(t + length + 0.02)
  }
  /** A burst of filtered noise that slides. */
  private swish(from: number, to: number, length: number, loud: number, q = 1, wait = 0, type: BiquadFilterType = 'bandpass') {
    const { ctx } = this, t = ctx.currentTime + wait, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain()
    s.buffer = this.pink; f.type = type; f.Q.value = q
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + length)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + Math.min(0.02, length / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    s.connect(f).connect(g).connect(this.shots); s.start(t, Math.random() * 3); s.stop(t + length + 0.02)
  }
  private tick(pitch: number, loud: number, wait = 0) { this.hit(pitch, 0.03, loud, 'triangle', pitch * 0.7, wait) }

  /** A paw on the fabric of this world. */
  paw(pitch: number, soft: number) { this.hit(pitch * (0.9 + Math.random() * 0.2), 0.05, 0.13, 'sine', pitch * 0.6); this.swish(soft, soft * 0.6, 0.045, 0.16, 0.7) }
  jump() { this.hit(260, 0.16, 0.2, 'triangle', 620); this.swish(700, 1700, 0.12, 0.22, 0.8) }
  land(pitch: number, soft: number) { this.hit(pitch, 0.1, 0.3, 'sine', pitch * 0.45); this.swish(soft, soft * 0.5, 0.09, 0.34, 0.7) }
  /** A note up the scale for each stitch, so that a whole seam makes a tune. */
  stitch(nth: number, of: number) {
    const f = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760, 2093, 2349][Math.min(11, nth - 1)]!
    this.hit(f, 0.22, 0.17, 'triangle'); this.hit(f * 2, 0.12, 0.05); this.tick(1900, 0.05)
    if (nth === of) [0, 4, 7, 12].forEach((n, i) => this.hit(784 * 2 ** (n / 12), 0.4, 0.13, 'triangle', 784 * 2 ** (n / 12), 0.05 + i * 0.05))
  }
  /** One small bark, and he's off. */
  dash() {
    this.hit(520, 0.09, 0.34, 'sawtooth', 300, 0.02); this.hit(780, 0.07, 0.2, 'square', 420, 0.03); this.swish(900, 700, 0.09, 0.8, 2.5, 0.02)
    this.swish(400, 3600, 0.55, 0.7, 1.1, 0.05)
  }
  lost() { this.hit(420, 0.16, 0.1, 'triangle', 300) }
  boing() { this.hit(170, 0.5, 0.42, 'triangle', 720); for (let i = 0; i < 6; i++) this.hit(380 + i * 60, 0.07, 0.12 * (1 - i / 7), 'square', 300 + i * 50, 0.06 + i * 0.055) }
  /** A moth, underfoot. */
  squash() { this.hit(330, 0.14, 0.3, 'triangle', 120); this.swish(1300, 400, 0.12, 0.6) }
  bash() { this.hit(150, 0.16, 0.6, 'sine', 55); this.swish(2200, 500, 0.2, 1, 0.8) }
  button() { [659, 988, 1319].forEach((f, i) => { this.hit(f, 0.35, 0.17, 'triangle', f, i * 0.07); this.hit(f * 2, 0.2, 0.05, 'sine', f * 2, i * 0.07) }) }
  /** Three quick stitches put the patch back. */
  mend() { for (let i = 0; i < 3; i++) { this.tick(1500 + i * 300, 0.2, i * 0.07); this.hit(440 + i * 110, 0.12, 0.15, 'triangle', 500 + i * 120, i * 0.07) } }
  peg() { this.tick(900, 0.3); this.tick(640, 0.26, 0.05); this.hit(587, 0.25, 0.12, 'triangle', 587, 0.08); this.hit(880, 0.3, 0.12, 'triangle', 880, 0.16) }
  /** Cloth rips. */
  rip() { this.swish(2400, 400, 0.3, 1.5, 0.8); this.hit(500, 0.2, 0.3, 'sawtooth', 240, 0.05); for (let i = 0; i < 7; i++) this.tick(600 + Math.random() * 1200, 0.09, 0.05 + i * 0.03) }
  fall() { this.hit(700, 0.5, 0.2, 'triangle', 140) }
  back() { this.swish(500, 1600, 0.2, 0.35); this.hit(392, 0.14, 0.12, 'triangle', 523) }
  /** Heard before they're seen: `near` is from 0 to 1. */
  snip(near: number) { this.swish(3800, 6200, 0.05, 0.6 * near, 3); this.tick(2700, 0.2 * near, 0.045); this.tick(3300, 0.12 * near, 0.06) }
  give() { this.swish(1500, 600, 0.12, 0.3, 1.5) }
  end() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => { this.hit(f, 0.34, 0.17, 'triangle', f, i * 0.1); this.hit(f / 2, 0.3, 0.1, 'sine', f / 2, i * 0.1) }); for (const wait of [0.85, 1.1]) { this.hit(560, 0.08, 0.26, 'sawtooth', 330, wait); this.swish(900, 700, 0.08, 0.6, 2.5, wait) } }
  /** The land coming undone behind you. `near` is from 0 to 1. */
  rumble(near: number) { const t = this.ctx.currentTime; this.roar.gain.gain.setTargetAtTime(near * 0.5, t, 0.12); this.crackle.gain.gain.setTargetAtTime(near * 0.16, t, 0.12) }
}
