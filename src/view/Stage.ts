import { ACESFilmicToneMapping, Color, DirectionalLight, HalfFloatType, HemisphereLight, Mesh, NoToneMapping, OrthographicCamera, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, WebGLRenderTarget, WebGLRenderer } from 'three'

/** three.js layers: 1 is the soft-focus pass behind everything. */
export const FAR = 1

const QUAD = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }'

/** The renderer, the light and the soft focus: things far behind are drawn small and blurred, like the back of a photograph of something tiny. */
export class Stage {
  readonly renderer: WebGLRenderer
  readonly scene = new Scene()
  readonly camera = new PerspectiveCamera(26, 1, 1, 400)
  readonly key = new DirectionalLight('#ffe7c0', 3.3)
  readonly fill = new HemisphereLight('#a9d2dc', '#5a5a34', 1)
  /** The cloth at the back: `low` behind you, `high` the way you're heading, and `up` is 1 when that's up. */
  readonly sky = { low: new Color(), high: new Color(), up: 0 }
  width = 1
  height = 1
  private ratio: number
  private flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private near = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 })
  private soft = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false })
  private softer = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false })
  private backdrop = new Scene()
  private pass = new Scene()
  private blur: ShaderMaterial
  private paper: ShaderMaterial
  private final: ShaderMaterial
  private slow = { time: 0, frames: 0 }

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.ratio = Math.min(devicePixelRatio, 2)
    const r = this.renderer
    r.toneMapping = ACESFilmicToneMapping; r.toneMappingExposure = 1.12
    r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap; r.shadowMap.autoUpdate = false
    r.autoClear = false; r.localClippingEnabled = true // for land that comes undone
    this.key.castShadow = true
    this.key.shadow.mapSize.set(2048, 2048); this.key.shadow.bias = -0.0006; this.key.shadow.normalBias = 0.05; this.key.shadow.radius = 5
    for (const light of [this.key, this.fill]) light.layers.enable(FAR)
    this.scene.add(this.key, this.key.target, this.fill)

    const quad = new PlaneGeometry(2, 2)
    this.paper = new ShaderMaterial({
      depthTest: false, depthWrite: false, vertexShader: QUAD,
      uniforms: { low: { value: this.sky.low }, high: { value: this.sky.high }, up: { value: 0 }, aspect: { value: 1 } },
      // The cloth at the very back, lit by a lamp that hangs a little left of the middle.
      fragmentShader: `varying vec2 vUv; uniform vec3 low, high; uniform float aspect, up;
        void main() {
          vec3 c = mix(low, high, smoothstep(0.0, 0.75, mix(vUv.x, vUv.y, up)));
          vec2 p = (vUv - vec2(0.42, 0.62)) * vec2(aspect, 1.15);
          c *= mix(1.12, 0.5, smoothstep(0.15, 1.35, length(p)));
          float drape = sin(vUv.x * 21.0 * aspect + sin(vUv.x * 6.0) * 2.0) * 0.5 + 0.5;
          c *= 0.94 + 0.08 * drape;
          gl_FragColor = vec4(c, 1.0);
        }`,
    })
    const back = new Mesh(quad, this.paper); back.frustumCulled = false; back.renderOrder = -1
    this.backdrop.add(back)
    this.blur = new ShaderMaterial({
      depthTest: false, depthWrite: false, vertexShader: QUAD, uniforms: { from: { value: null }, step: { value: new Vector2() } },
      fragmentShader: `varying vec2 vUv; uniform sampler2D from; uniform vec2 step;
        void main() {
          vec4 c = texture2D(from, vUv) * 0.2270270270;
          c += (texture2D(from, vUv + step * 1.3846153846) + texture2D(from, vUv - step * 1.3846153846)) * 0.3162162162;
          c += (texture2D(from, vUv + step * 3.2307692308) + texture2D(from, vUv - step * 3.2307692308)) * 0.0702702703;
          gl_FragColor = c;
        }`,
    })
    this.final = new ShaderMaterial({
      depthTest: false, depthWrite: false, vertexShader: QUAD, uniforms: { from: { value: null } },
      fragmentShader: `varying vec2 vUv; uniform sampler2D from;
        void main() { gl_FragColor = vec4(texture2D(from, vUv).rgb, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    const plate = new Mesh(quad, this.blur); plate.frustumCulled = false
    this.pass.add(plate)
  }

  /** Points the light, with its shadows, at a place. `size` is how many metres across they have to cover. */
  shine(x: number, y: number, size: number) {
    const { key } = this, box = key.shadow.camera, s = size / 2
    key.position.set(x - 24, y + 46, 52); key.target.position.set(x, y, 0)
    if (Math.abs(box.right - s) > 1) { box.left = -s; box.right = s; box.top = s; box.bottom = -s; box.near = 1; box.far = 190; box.updateProjectionMatrix() }
  }

  resize(width: number, height: number) {
    this.width = width; this.height = height
    this.renderer.setPixelRatio(this.ratio); this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height; this.camera.updateProjectionMatrix()
    const k = Math.min(1, 620 / Math.max(width, height)), w = Math.max(2, Math.round(width * k)), h = Math.max(2, Math.round(height * k))
    this.near.setSize(w, h); this.soft.setSize(w, h); this.softer.setSize(w, h)
    this.paper.uniforms.aspect!.value = width / height
  }

  private plate(material: ShaderMaterial, from: WebGLRenderTarget, to: WebGLRenderTarget | null, x = 0, y = 0) {
    material.uniforms.from!.value = from.texture
    if (material === this.blur) (material.uniforms.step!.value as Vector2).set(x / from.width, y / from.height)
    ;(this.pass.children[0] as Mesh).material = material
    this.renderer.setRenderTarget(to); this.renderer.render(this.pass, this.flat)
  }
  render(softness = 1) {
    const r = this.renderer, { camera } = this
    this.paper.uniforms.up!.value = this.sky.up
    r.toneMapping = NoToneMapping
    r.shadowMap.needsUpdate ||= !this.key.shadow.map // every material needs one to read, even before the first shadows
    r.setRenderTarget(this.near); r.clear(); r.render(this.backdrop, this.flat)
    camera.layers.set(FAR); r.render(this.scene, camera); camera.layers.set(0)
    this.plate(this.blur, this.near, this.soft, softness); this.plate(this.blur, this.soft, this.softer, 0, softness)
    this.plate(this.blur, this.softer, this.soft, softness * 1.9); this.plate(this.blur, this.soft, this.softer, 0, softness * 1.9)
    r.toneMapping = ACESFilmicToneMapping
    r.setRenderTarget(null); r.clear()
    this.plate(this.final, this.softer, null)
    r.shadowMap.needsUpdate = true
    r.render(this.scene, camera)
  }

  /** Draws fewer pixels if this device can't keep up. */
  pace(ms: number) {
    if (ms > 200) return
    this.slow.time += ms; this.slow.frames++
    if (this.slow.time < 2500) return
    const average = this.slow.time / this.slow.frames
    this.slow = { time: 0, frames: 0 }
    if (average > 21 && this.ratio > 1) { this.ratio = Math.max(1, this.ratio - 0.35); this.resize(this.width, this.height) }
    else if (average > 26 && this.key.shadow.mapSize.x > 1024) { this.key.shadow.mapSize.set(1024, 1024); this.key.shadow.map?.dispose(); this.key.shadow.map = null }
  }
  dispose() { for (const t of [this.near, this.soft, this.softer]) t.dispose(); this.renderer.dispose() }
}
