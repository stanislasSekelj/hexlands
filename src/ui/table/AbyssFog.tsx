// The fog of war around the island: a bank of mist that turns slowly around
// the land, rolls in against its shore, glows with distant fires and, now and
// then, lights up from within. It is drawn by a small WebGL shader on its own
// layer, so the board above it never repaints. Below it lies a painted,
// motionless slab, which is also what shows if WebGL is unavailable.

import { useEffect, useRef } from 'react';
import { BOARD_FRAME, BOARD_S, BOARD_VIEW, frameHexPoints } from '../Board';

const VERT = `
attribute vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }
`;

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec4 u_map;    // gl_FragCoord -> board units (one unit = one hex size)
uniform float u_time;
uniform float u_frame; // circumradius of the board's frame
uniform vec3 u_flash;  // a flash inside the fog: position, strength
uniform float u_doom;  // how far the fog track has run, 0 to 1

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
const mat2 OCT = mat2(1.6, 1.2, -1.2, 1.6);
float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 5; i++) {
    v += amp * noise(p);
    p = OCT * p + 17.1;
    amp *= 0.5;
  }
  return v;
}
mat2 rot(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}
// Hexagon with flat top and bottom; r is the apothem. Negative inside.
float sdHex(vec2 p, float r) {
  const vec3 k = vec3(-0.866025404, 0.5, 0.577350269);
  p = abs(p);
  p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
  p -= vec2(clamp(p.x, -k.z * r, k.z * r), r);
  return length(p) * sign(p.y);
}

void main() {
  vec2 p = vec2(u_map.x * gl_FragCoord.x + u_map.y, u_map.z * gl_FragCoord.y + u_map.w);
  float outer = sdHex(p, u_frame * 0.8660254);
  if (outer > 0.05) { gl_FragColor = vec4(0.0); return; }
  // The island is close to a hexagon of apothem 3.85; under it nothing shows.
  float land = sdHex(p, 3.85);
  if (land < -0.6) { gl_FragColor = vec4(0.012, 0.013, 0.02, 1.0); return; }

  float t = u_time;

  // The bank turns slowly around the island; a finer layer drifts against it.
  vec2 a = rot(t * 0.016) * p;
  vec2 b = rot(-t * 0.028) * p;
  vec2 q = vec2(fbm(a * 0.5 + vec2(0.0, t * 0.055)), fbm(a * 0.5 + vec2(5.2, 1.3) - vec2(t * 0.048, 0.0)));
  vec2 warp = a * 0.85 + 2.2 * q + vec2(t * 0.032, -t * 0.02);
  float body = fbm(warp);
  float towardLight = fbm(warp + vec2(-0.09, -0.09)); // moonlight from the upper left
  float wisp = fbm(b * 1.7 + 1.3 * q + vec2(-t * 0.08, t * 0.055));

  // As the track fills, the bank thickens and the gaps in it close.
  float dense = smoothstep(0.3 - 0.22 * u_doom, 0.8 - 0.18 * u_doom, body);
  float relief = clamp((body - towardLight) * 6.0, 0.0, 1.0);

  vec3 col = vec3(0.016, 0.018, 0.028);
  col = mix(col, vec3(0.10, 0.10, 0.135), dense * 0.9);
  col += vec3(0.34, 0.33, 0.40) * relief * dense * 0.55;
  col = mix(col, vec3(0.42, 0.41, 0.48), smoothstep(0.55, 0.9, wisp) * 0.32);
  col *= 1.0 - 0.3 * u_doom * dense;

  // Mist rolling off the shore, in two crossfaded cycles so it never smears.
  float shore = max(land, 0.0);
  vec2 dir = p / max(length(p), 0.001);
  float cyc = t * 0.085;
  float ph1 = fract(cyc);
  float ph2 = fract(cyc + 0.5);
  float l1 = fbm(p * 1.7 - dir * ph1 * 1.6);
  float l2 = fbm(p * 1.7 - dir * ph2 * 1.6 + 7.3);
  float lap = mix(l1, l2, abs(ph1 * 2.0 - 1.0));
  float coast = smoothstep(0.0, 0.12, shore) * exp(-shore * mix(2.8, 1.5, u_doom)) * smoothstep(0.35 - 0.12 * u_doom, 0.75, lap);
  col = mix(col, vec3(0.50, 0.49, 0.56), coast * (0.42 + 0.24 * u_doom));

  // Fires of the war beyond, seen through the mist.
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float ang = 1.047 + fi * 2.094 + sin(fi * 7.3) * 0.14;
    vec2 c = vec2(cos(ang), sin(ang)) * 5.1;
    float d2 = dot(p - c, p - c);
    float burn = 0.55 + 0.25 * sin(t * 1.3 + fi * 4.0) + 0.2 * noise(vec2(t * 2.2, fi * 10.0));
    vec3 fire = vec3(0.85, 0.28, 0.07) * burn * (1.0 - 0.55 * u_doom); // the fires drown
    col += fire * exp(-d2 / 0.09) * (0.35 + 0.65 * (1.0 - dense)) * 0.55;
    col += fire * exp(-d2 / 0.7) * dense * 0.22;
  }

  // A flash deep in the bank.
  float fd2 = dot(p - u_flash.xy, p - u_flash.xy);
  col += vec3(0.55, 0.56, 0.78) * u_flash.z * exp(-fd2 / 1.4) * (0.25 + dense * 0.9) * 0.7;

  // The mist falls away into darkness at the board's edge.
  col *= mix(1.0, 0.35, smoothstep(-0.8, 0.0, outer));
  col += (hash(gl_FragCoord.xy + fract(t) * 61.0) - 0.5) / 255.0;

  float alpha = 1.0 - smoothstep(-0.03, 0.03, outer);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.warn('Fog shader:', gl.getShaderInfoLog(sh));
    return null;
  }
  return sh;
}

/** Strength of a flash `dt` seconds after it struck: a bright flicker, then a second, softer one. */
function flashEnvelope(dt: number) {
  if (dt < 0) return 0;
  return Math.exp(-dt * 12) + (dt > 0.16 ? 0.7 * Math.exp(-(dt - 0.16) * 7) : 0);
}

/** doom: how far the fog track has run (0 to 1). The fog eases toward it, and flashes when it rises. */
export function AbyssFog({ doom = 0 }: { doom?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const doomRef = useRef(doom);
  doomRef.current = doom;
  const redraw = useRef<(() => void) | null>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const gl = canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    });
    if (!gl) return;
    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const uMap = gl.getUniformLocation(prog, 'u_map');
    const uTime = gl.getUniformLocation(prog, 'u_time');
    const uFlash = gl.getUniformLocation(prog, 'u_flash');
    const uDoom = gl.getUniformLocation(prog, 'u_doom');
    gl.uniform1f(gl.getUniformLocation(prog, 'u_frame'), BOARD_FRAME);

    // Map canvas pixels to board units the way the board's SVG does
    // (viewBox, preserveAspectRatio "xMidYMid meet"). Fog is soft, so half
    // resolution is plenty.
    const V = BOARD_VIEW;
    const fit = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return false;
      const k = Math.min(window.devicePixelRatio || 1, 2) * 0.5;
      canvas.width = Math.max(1, Math.round(w * k));
      canvas.height = Math.max(1, Math.round(h * k));
      gl.viewport(0, 0, canvas.width, canvas.height);
      const s = Math.min(w / V.w, h / V.h);
      const ox = (w - V.w * s) / 2;
      const oy = (h - V.h * s) / 2;
      const kx = canvas.width / w;
      const ky = canvas.height / h;
      gl.uniform4f(uMap, 1 / (kx * s * BOARD_S), (V.x - ox / s) / BOARD_S, -1 / (ky * s * BOARD_S), (V.y + (h - oy) / s) / BOARD_S);
      return true;
    };

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let flashAt = performance.now() + 8000 + Math.random() * 8000;
    let flashPos: [number, number] = [0, 0];
    const aimFlash = () => {
      const ang = Math.random() * Math.PI * 2;
      flashPos = [Math.cos(ang) * 5, Math.sin(ang) * 5];
    };
    aimFlash();

    let shownDoom = doomRef.current;
    let aimedDoom = doomRef.current;
    const draw = (now: number) => {
      const target = doomRef.current;
      if (target > aimedDoom && !still) {
        flashAt = now; // the fog answers a Wild Surge at once
        aimFlash();
      }
      aimedDoom = target;
      shownDoom = still ? target : shownDoom + (target - shownDoom) * 0.025;
      let strength = 0;
      if (!still) {
        const dt = (now - flashAt) / 1000;
        strength = flashEnvelope(dt);
        if (dt > 1.5) {
          // Flashes come more often as the fog closes in.
          flashAt = now + (14000 + Math.random() * 16000) * (1 - 0.6 * target);
          aimFlash();
        }
      }
      gl.uniform1f(uDoom, shownDoom);
      gl.uniform1f(uTime, still ? 140 : (now / 1000) % 7200);
      gl.uniform3f(uFlash, flashPos[0], flashPos[1], strength);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    let raf = 0;
    let last = -Infinity;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - last < 32) return; // ~30 fps: the fog moves slowly
      last = now;
      draw(now);
    };

    const ro = new ResizeObserver(() => {
      if (fit()) draw(performance.now());
    });
    ro.observe(canvas);
    if (fit()) draw(performance.now());
    if (!still) raf = requestAnimationFrame(loop);
    else redraw.current = () => draw(performance.now());

    const lost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(raf);
    };
    canvas.addEventListener('webglcontextlost', lost);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('webglcontextlost', lost);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      redraw.current = null;
    };
  }, []);

  // With reduced motion the fog is drawn once, so redraw it when the track moves.
  useEffect(() => redraw.current?.(), [doom]);

  return <canvas ref={ref} className="abyss-fog" aria-hidden="true" />;
}

/** The board's base: a dark slab with painted, motionless mist. It casts the board's shadow on the table. */
export function BoardSlab() {
  const V = BOARD_VIEW;
  const R = BOARD_FRAME * BOARD_S;
  return (
    <svg className="board-slab" viewBox={`${V.x} ${V.y} ${V.w} ${V.h}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs>
        <radialGradient id="slab-abyss" cx="50%" cy="45%" r="65%">
          <stop offset="0%" stopColor="#141a26" />
          <stop offset="70%" stopColor="#0a0d14" />
          <stop offset="100%" stopColor="#040509" />
        </radialGradient>
        <filter id="slab-mist">
          <feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="3" seed="7" />
          <feColorMatrix values="0 0 0 0 0.55  0 0 0 0 0.6  0 0 0 0 0.7  0 0 0 0.35 -0.08" />
        </filter>
        <clipPath id="slab-clip">
          <polygon points={frameHexPoints(R)} />
        </clipPath>
      </defs>
      <polygon points={frameHexPoints(R)} fill="url(#slab-abyss)" />
      <rect x={-R} y={-R} width={2 * R} height={2 * R} filter="url(#slab-mist)" opacity={0.6} clipPath="url(#slab-clip)" />
    </svg>
  );
}
