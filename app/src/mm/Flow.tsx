/**
 * The background "Flow" of the desktop (Settings, Appearance): four separate patches of soft light with a fine grain,
 * two of them under a halftone. They drift a little, each in its own place, while music plays, and rest when it is
 * paused. The mouse does nothing. In the app's blue, or in the colour of the cover that plays: every cover gives about
 * the same amount of light. It takes the place of the glow at the bottom; without WebGL the glow stays.
 */
import { useEffect, useRef } from 'react'
import { coloursOf } from './flowColours'
import { still } from './fx'

const SHADER = `
  precision highp float; uniform vec2 R; uniform float T, D, K; uniform vec3 A, B, C;
  float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
  float s(vec2 p) { return n(p) * .68 + n(p * 1.9 + 7.3) * .32; }
  /* one patch of light: an uneven oval that ends for good at its edge */
  float o(vec2 q, vec2 c, vec2 r, float t, float k) {
  float z = R.x / R.y; vec2 d = (q - c - vec2(sin(T * .031 + k * 2.1), cos(T * .026 + k * 1.7)) * vec2(.018, .028)) * vec2(z, 1.);
  d = mat2(cos(t), -sin(t), sin(t), cos(t)) * d; if (length(d / r) > 2.8) return 0.; d += (vec2(s(d * 2.6 + k * 9.1 + T * .012), s(d * 2.6 + k * 5.3 - T * .01)) - .5) * .2;
  float v = max(0., 1. - length(d / r) / 2.05); v = v * v * (3. - 2. * v); return pow(v, 1.7) * (.88 + .12 * sin(T * .045 + k * 2.4));
  }
  void main() {
  vec2 px = vec2(gl_FragCoord.x, R.y - gl_FragCoord.y) / K, r = R / K, u = px / r, p = px / 900.;
  float b1 = o(u, vec2(.87, .15), vec2(.4, .24), .45, 1.), b2 = o(u, vec2(.6, .66), vec2(.25, .17), -.5, 2.), b3 = o(u, vec2(.1, .93), vec2(.26, .19), .3, 3.), b4 = o(u, vec2(.98, .8), vec2(.2, .17), .8, 4.);
  float n1 = s(p * 1.7 + T * .01), n2 = s(p * 1.4 + 6. - T * .008);
  vec3 c, h1 = mix(A, B, n1), h2 = mix(B, C, n2 * .7), h3 = mix(A, B, n2 * .6);
  if (D > .5) c = h1 * b1 * .34 + h2 * b2 * .24 + h3 * b3 * .32 + h1 * b4 * .26;
  else { c = vec3(.988, .99, 1.); c = mix(c, h1, b1 * .72); c = mix(c, h2, b2 * .5); c = mix(c, h3, b3 * .72); c = mix(c, h1, b4 * .5); }
  /* the halftone lies on two of them: its rows bend and its dots grow towards the middle */
  vec2 w = vec2(s(p * .8 + vec2(T * .021, 3.1)), s(p * .8 + vec2(8.4, -T * .017))), g = px / 11.; g += vec2(sin(px.y / 170. + w.x * 5.) * 2.6, sin(px.x / 230. + w.y * 5. + T * .06) * 3.4); vec2 q = fract(g) - .5;
  float at = smoothstep(.02, .6, max(b1, b3)), rad = .07 + .15 * at, dt = smoothstep(rad + .09, rad - .05, length(q)) * at;
  c = mix(c, D > .5 ? mix(B, vec3(.86, .92, 1.), .4) : vec3(1.), dt * (D > .5 ? .15 : .75));
  float gr = h(gl_FragCoord.xy + 13.) + h(gl_FragCoord.yx * 1.31 + 71.) - 1.; float lum = dot(c, vec3(.33));
  c += gr * (D > .5 ? .012 + .05 * lum : .02);
  gl_FragColor = vec4(c, 1.);
  }
`
/** ms between two pictures: it moves so slowly that more would only cost */
const EACH = 40

interface Look {
  dark: boolean
  cover: string | null
  playing: boolean
}

function start(cv: HTMLCanvasElement, look: () => Look) {
  const gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' })
  if (!gl) return null
  const U: Record<string, WebGLUniformLocation | null> = {}
  function build() {
    const shader = (type: number, src: string) => {
      const s = gl!.createShader(type)!
      gl!.shaderSource(s, src)
      gl!.compileShader(s)
      return s
    }
    const p = gl!.createProgram()!
    gl!.attachShader(p, shader(gl!.VERTEX_SHADER, 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }'))
    gl!.attachShader(p, shader(gl!.FRAGMENT_SHADER, SHADER))
    gl!.bindAttribLocation(p, 0, 'p')
    gl!.linkProgram(p)
    if (!gl!.getProgramParameter(p, gl!.LINK_STATUS)) return false
    gl!.useProgram(p)
    gl!.bindBuffer(gl!.ARRAY_BUFFER, gl!.createBuffer())
    gl!.bufferData(gl!.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl!.STATIC_DRAW)
    gl!.enableVertexAttribArray(0)
    gl!.vertexAttribPointer(0, 2, gl!.FLOAT, false, 0, 0)
    for (const k of ['R', 'T', 'D', 'K', 'A', 'B', 'C']) U[k] = gl!.getUniformLocation(p, k)
    return true
  }
  if (!build()) return null
  cv.dataset.on = '1'

  let raf = 0
  let last = 0
  let time = 40
  /** 0 at rest, 1 while music plays */
  let pace = 0
  let dark = look().dark
  let now = coloursOf(look().cover, dark)
  const frame = (t: number) => {
    raf = 0
    if (last && t - last < EACH) return go()
    const dt = Math.min(120, last ? t - last : EACH)
    last = t
    const l = look()
    pace += ((l.playing && !still() ? 1 : 0) - pace) * Math.min(1, dt / 900)
    time += (dt / 1000) * pace
    const to = coloursOf(l.cover, l.dark)
    let far = 0
    if (l.dark !== dark) now = to
    dark = l.dark
    now = now.map((c, i) => {
      far = Math.max(far, Math.abs(to[i] - c))
      return c + (to[i] - c) * Math.min(1, dt / 420)
    })
    gl.viewport(0, 0, cv.width, cv.height)
    gl.uniform2f(U.R, cv.width, cv.height)
    gl.uniform1f(U.K, cv.width / Math.max(1, cv.offsetWidth))
    gl.uniform1f(U.T, time * 2.2)
    gl.uniform1f(U.D, dark ? 1 : 0)
    gl.uniform3fv(U.A, now.slice(0, 3))
    gl.uniform3fv(U.B, now.slice(3, 6))
    gl.uniform3fv(U.C, now.slice(6))
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (pace > 0.01 || far > 0.004) go()
    else last = 0
  }
  const go = () => {
    if (!raf) raf = requestAnimationFrame(frame)
  }
  const size = () => {
    const d = Math.min(1.25, window.devicePixelRatio || 1)
    const w = Math.round(cv.offsetWidth * d)
    const h = Math.round(cv.offsetHeight * d)
    if (!w || !h || (w === cv.width && h === cv.height)) return
    cv.width = w
    cv.height = h
    // the picture is gone until it is drawn again
    cancelAnimationFrame(raf)
    raf = last = 0
    frame(performance.now())
  }
  const ro = new ResizeObserver(size)
  ro.observe(cv)
  size()
  // the graphics card can drop it (sleep, a driver update)
  const lost = (e: Event) => (e.preventDefault(), cancelAnimationFrame(raf), (raf = 0))
  const back = () => build() && go()
  cv.addEventListener('webglcontextlost', lost)
  cv.addEventListener('webglcontextrestored', back)
  return {
    go,
    stop() {
      cancelAnimationFrame(raf)
      raf = -1
      ro.disconnect()
      cv.removeEventListener('webglcontextlost', lost)
      cv.removeEventListener('webglcontextrestored', back)
    },
  }
}

export function Flow({ dark, cover, playing }: Look) {
  const ref = useRef<HTMLCanvasElement>(null)
  const look = useRef<Look>({ dark, cover, playing })
  const run = useRef<ReturnType<typeof start>>(null)
  useEffect(() => {
    look.current = { dark, cover, playing }
    run.current?.go()
  }, [dark, cover, playing])
  useEffect(() => {
    run.current = start(ref.current!, () => look.current)
    return () => {
      run.current?.stop()
      run.current = null
    }
  }, [])
  return <canvas ref={ref} className="flow" aria-hidden="true" />
}
