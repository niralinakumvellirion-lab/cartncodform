// The liquid in the dark around the stacked cards, and the cards' glass edges.
//
// Dark, glossy liquid flows slowly behind the cards. Each card's outer few px are its glass edge, part of
// the card: the curved edge bends the liquid along it, most at the corners, and splits the light into
// colours there; going inward the glass takes on the card's own colour, so edge and card are one piece.
// The outer edge catches the light, which follows the pointer or finger; moving it ripples the liquid.
//
// Two WebGL canvases. The back one, fixed behind the cards, draws the liquid; the deck's strip at the top of
// the stack has to stay solid (it hides the cards scrolling underneath), so it gets a copy of those pixels
// each frame: one picture, no seam. The front one, over the cards and the deck, draws each card's glass
// edge where that card is on top, and nothing elsewhere, so a card sliding over another has its whole edge
// too.
//
// createLiquid returns null without WebGL; the page then keeps its plain dark background.

const VERT = `
attribute vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }
`;

const DROPS = 16; // ripples alive at once
const DROP_LIFE = 2.0; // s
const DROP_GAP = 0.13; // s between ripples, at least: DROPS * DROP_GAP > DROP_LIFE, so none is cut short

const FRAG = `
precision highp float;
#define SIZE 760.0
#define SLOPE 0.75
#define SPEC 0.13
#define STRIP 0.17
#define INK 0.28
#define RIPPLE 0.03
uniform float uMode;    // 0: the liquid, behind the cards; 1: the cards' glass edges, over them
uniform vec2 uRes;      // canvas size, device px
uniform float uScale;   // canvas px per CSS px
uniform float uTime;    // s
uniform float uScroll;  // page scroll, CSS px
uniform float uCount;   // how many card shapes, back to front
uniform float uRadius;  // the cards' corner radius, CSS px
uniform float uGlass;   // the glass edge's width, CSS px
uniform float uFade;    // how far the first card is still there: the one going out at the back fades
uniform vec4 uBox[4];   // card shapes: left, top, right, bottom in CSS px from the viewport's top-left
uniform vec3 uTint[4];  // each card's colour as it shows at its edge
uniform vec2 uLight;    // where the light is: the pointer, CSS px
uniform vec3 uDrop[${DROPS}];  // ripples: x, y in the liquid's own space, and when they started

vec2 hash2(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(dot(hash2(i), f), dot(hash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x),
             mix(dot(hash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)), dot(hash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * noise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p;
    a *= 0.5;
  }
  return s;
}
float ripples(vec2 lp) {
  float h = 0.0;
  for (int i = 0; i < ${DROPS}; i++) {
    vec3 d = uDrop[i];
    float age = uTime - d.z;
    if (age < 0.0 || age > ${DROP_LIFE.toFixed(1)}) continue;
    float x = length(lp - d.xy) - age * 300.0;
    h += sin(x * 0.075) * exp(-x * x / 2200.0) * exp(-age * 1.6);
  }
  return h * RIPPLE;
}
// the liquid's surface at lp (CSS px, the liquid's own space): broad folds of a slow flow
float surface(vec2 lp, vec2 w, float t) {
  return fbm(lp / SIZE * 1.1 + 2.2 * w + vec2(0.0, 0.5 * t));
}
// the liquid seen at lp, lit from the pointer as seen from screen point p
vec3 liquid(vec2 lp, vec2 p, out float spec) {
  vec3 base = vec3(0.043, 0.043, 0.071);
  float t = uTime * 0.06;
  vec2 q = lp / SIZE;
  vec2 w = vec2(fbm(q + vec2(t, -0.7 * t)), fbm(q + vec2(4.1, 1.7) + vec2(-0.6 * t, t)));
  float e = 2.0;
  // and the ripples on it
  float r0 = ripples(lp);
  float h0 = surface(lp, w, t) + r0;
  float hx = surface(lp + vec2(e, 0.0), w, t) + ripples(lp + vec2(e, 0.0));
  float hy = surface(lp + vec2(0.0, e), w, t) + ripples(lp + vec2(0.0, e));
  vec3 n = normalize(vec3((h0 - hx) * SIZE / e * SLOPE, (h0 - hy) * SIZE / e * SLOPE, 1.0));
  // lit like black satin: a light at the pointer, and a long strip light reflected in bands
  vec3 L = normalize(vec3((uLight - p) / 650.0, 0.62));
  vec3 R = reflect(vec3(0.0, 0.0, -1.0), n);
  spec = pow(max(dot(R, L), 0.0), 10.0);
  float s = dot(R.xy, normalize(L.xy + vec2(0.0001)));
  float strip = smoothstep(0.1, 0.32, s) * (1.0 - smoothstep(0.32, 0.6, s));
  float fres = pow(1.0 - n.z, 1.6);
  vec3 ink = mix(vec3(0.31, 0.28, 0.9), vec3(0.58, 0.36, 0.95), 0.5 + 0.5 * w.x); // indigo into violet
  float crest = smoothstep(0.0, 0.5 * RIPPLE, r0); // a ripple's crest catches a little light
  return base * 0.85 + ink * fres * INK + vec3(0.86, 0.88, 1.0) * (spec * SPEC + strip * STRIP + crest * 0.08);
}
float box(vec2 p, vec4 b, float r) {
  vec2 c = 0.5 * (b.xy + b.zw);
  vec2 h = 0.5 * (b.zw - b.xy);
  vec2 q = abs(p - c) - h + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
// a hue, 0..1 round the colour wheel
vec3 spectrum(float x) {
  return clamp(abs(fract(x + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
}

// the liquid, behind the cards
vec4 back(vec2 p, vec2 lp) {
  vec3 base = vec3(0.043, 0.043, 0.071); // #0B0B12, the page
  float d = 1e4; // to the nearest card; the one going out at the back is left out while it fades
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uCount) break;
    if (i == 0 && uFade < 0.999) continue;
    d = min(d, box(p, uBox[i], uRadius));
  }
  if (d < -2.0) return vec4(base, 1.0); // under a card: its glass edge or content covers this
  float spec;
  // a little darker where it meets a card
  return vec4(liquid(lp, p, spec) * (1.0 - 0.3 * exp(-max(d, 0.0) / 4.0)), 1.0);
}

// the glass edge of the card on top at p, over the cards; clear everywhere else
vec4 front(vec2 p, vec2 lp) {
  vec4 b = vec4(0.0);
  vec3 tint = vec3(1.0);
  float alpha = 0.0;
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uCount) break;
    if (box(p, uBox[i], uRadius) < 1.0 / uScale) {
      b = uBox[i];
      tint = uTint[i];
      alpha = i == 0 ? uFade : 1.0;
    }
  }
  if (alpha <= 0.0) return vec4(0.0);
  float d = box(p, b, uRadius);
  if (d < -uGlass - 3.0) return vec4(0.0); // the card's content
  vec2 g = vec2(box(p + vec2(1.0, 0.0), b, uRadius) - box(p - vec2(1.0, 0.0), b, uRadius),
                box(p + vec2(0.0, 1.0), b, uRadius) - box(p - vec2(0.0, 1.0), b, uRadius));
  g /= max(length(g), 0.001); // outward, across the edge
  vec2 cq = abs(p - 0.5 * (b.xy + b.zw)) - 0.5 * (b.zw - b.xy) + uRadius;
  float k = smoothstep(-4.0, 10.0, min(cq.x, cq.y)); // 1 at a rounded corner, 0 along a side
  float u = clamp(-d / uGlass, 0.0, 1.0); // 0 at the outer edge, 1 where the card's content starts
  // the curved edge bends the liquid: near the outer edge it shows liquid from well outside, pulled along
  // the curve; red bends least and blue most, so the light splits into colours
  float off = uGlass * (3.0 + 3.0 * k) * (1.0 - u) * (1.0 - u);
  float split = (0.12 + 0.28 * k) * (1.0 - u);
  float spec;
  float sR;
  float sB;
  vec3 c = liquid(lp + g * off, p, spec);
  c.r = liquid(lp + g * off * (1.0 - split), p, sR).r;
  c.b = liquid(lp + g * off * (1.0 + split), p, sB).b;
  // the glass is the card's colour, clear at the outer edge and solid where the content starts: a dark
  // card's edge shows the liquid; a light card's edge is light glass with the liquid's folds in it
  float clear = 1.0 - smoothstep(0.35, 1.0, u);
  float bl = dot(c, vec3(0.3, 0.59, 0.11));
  float tl = dot(tint, vec3(0.3, 0.59, 0.11));
  c = c * clear + tint * mix(0.62, 1.0, u);
  // at the corners the split light shows as a band of colour, brightest where the liquid is bright
  c += (spectrum(0.62 + 1.4 * u) - 0.55 * tl) * k * exp(-pow((u - 0.28) / 0.2, 2.0)) * (0.05 + 0.9 * bl) * (1.0 + tl);
  // the outer edge catches the light: most on the side facing it, a little on the far side
  vec2 toL = normalize(uLight - p + vec2(0.0001));
  float lit = max(dot(g, toL), 0.0);
  float away = max(-dot(g, toL), 0.0);
  c += vec3(0.95, 0.97, 1.0) * exp(-pow(u / 0.11, 2.0)) * (0.08 + 0.55 * lit * lit + 0.12 * away + 0.15 * k);
  c += vec3(1.0) * spec * 0.15 * clear;
  // the outer side smoothed over one canvas pixel; the inner side reaches 1.5 px into the content, in the
  // card's own colour, so no seam shows where they meet; premultiplied
  float a = alpha * clamp(0.5 - d * uScale, 0.0, 1.0) * clamp((d + uGlass + 1.5) * uScale + 0.5, 0.0, 1.0);
  return vec4(clamp(c, 0.0, 1.0) * a, a);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uScale;
  vec2 lp = p + vec2(0.0, uScroll * 0.18); // the liquid moves a little with the page
  gl_FragColor = uMode < 0.5 ? back(p, lp) : front(p, lp);
}
`;

const MAX_PIXELS = 1.6e6; // device px drawn per frame, at most, per canvas
const NAMES = ['uMode', 'uRes', 'uScale', 'uTime', 'uScroll', 'uCount', 'uRadius', 'uGlass', 'uFade', 'uLight', 'uBox', 'uTint', 'uDrop'];

const compile = (gl, type, src) => {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
};

// a WebGL context on `canvas` running the shader, or null
const setup = (canvas, alpha) => {
  let gl = null;
  try {
    gl = canvas.getContext('webgl', { alpha, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  } catch (e) {
    gl = null;
  }
  if (!gl) return null;
  const vs = compile(gl, gl.VERTEX_SHADER, VERT);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  const u = {};
  NAMES.forEach((name) => {
    u[name] = gl.getUniformLocation(prog, ['uBox', 'uTint', 'uDrop'].includes(name) ? `${name}[0]` : name);
  });
  return { gl, u, canvas };
};

// back: the canvas behind the cards; copy: the deck strip's 2D canvas; front: the canvas over the cards
export function createLiquid(backCanvas, copy, frontCanvas) {
  if (typeof window === 'undefined' || typeof window.WebGLRenderingContext === 'undefined' || !backCanvas || !frontCanvas) return null;
  const layers = [setup(backCanvas, false), setup(frontCanvas, true)];
  if (!layers[0] || !layers[1]) {
    layers.forEach((l) => l && l.gl.getExtension('WEBGL_lose_context')?.loseContext());
    return null;
  }
  const ctx = copy ? copy.getContext('2d') : null;
  const boxes = new Float32Array(16);
  const tints = new Float32Array(12).fill(1);
  const drops = new Float32Array(DROPS * 3).fill(-1000);
  let nextDrop = 0;
  let lastDropAt = -1000;
  let count = 0;
  let radius = 24;
  let glass = 7;
  let fade = 1;
  let scale = 1;
  let stripTop = 0;
  let width = 1;
  let height = 1;
  const rest = () => [-0.25 * width, -0.6 * height]; // the light with no pointer: high up on the left
  let light = rest();
  let target = null;

  const draw = ({ gl, u, canvas }, mode, time, scroll) => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform1f(u.uMode, mode);
    gl.uniform2f(u.uRes, canvas.width, canvas.height);
    gl.uniform1f(u.uScale, scale);
    gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uScroll, scroll);
    gl.uniform1f(u.uCount, count);
    gl.uniform1f(u.uRadius, radius);
    gl.uniform1f(u.uGlass, glass);
    gl.uniform1f(u.uFade, fade);
    gl.uniform2f(u.uLight, light[0], light[1]);
    gl.uniform4fv(u.uBox, boxes);
    gl.uniform3fv(u.uTint, tints);
    gl.uniform3fv(u.uDrop, drops);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  return {
    // the viewport's CSS size, and the strip the deck copies: from `top` to `bottom`, in CSS px
    resize(w, h, top, bottom) {
      width = w;
      height = h;
      const dpr = window.devicePixelRatio || 1;
      scale = Math.min(dpr, 1.5, Math.sqrt(MAX_PIXELS / Math.max(1, w * h)));
      layers.forEach(({ canvas }) => {
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
      });
      stripTop = top;
      if (copy) {
        copy.width = backCanvas.width;
        copy.height = Math.max(1, Math.round((bottom - top) * scale));
      }
      if (!target) light = rest();
    },
    // up to 4 card shapes, back to front, as [left, top, right, bottom] in CSS px; their corner radius and
    // glass edge width; each card's colour at its edge as [r, g, b] from 0 to 255; and how far the first is
    // still there (the card going out at the back fades)
    shapes(list, r, rim, colours = [], first = 1) {
      count = Math.min(4, list.length);
      for (let i = 0; i < count; i += 1) {
        boxes.set(list[i], i * 4);
        tints.set((colours[i] || [255, 255, 255]).map((v) => v / 255), i * 3);
      }
      radius = r;
      glass = rim;
      fade = first;
    },
    // the pointer, in CSS px from the viewport's top-left; null puts the light back where it rests
    point(x, y) {
      target = x === null ? null : [x, y];
    },
    // a ripple from x, y (CSS px from the viewport's top-left) at `time`, with the page scrolled to `scroll`
    drop(x, y, time, scroll, force) {
      if (!force && time - lastDropAt < DROP_GAP) return;
      lastDropAt = time;
      drops.set([x, y + scroll * 0.18, time], nextDrop * 3);
      nextDrop = (nextDrop + 1) % DROPS;
    },
    // whether a ripple is still spreading, or the light still moving: then every frame is worth drawing
    busy(time) {
      const [tx, ty] = target || rest();
      return time - lastDropAt < DROP_LIFE || Math.abs(tx - light[0]) + Math.abs(ty - light[1]) > 1;
    },
    render(time, scroll) {
      const [tx, ty] = target || rest();
      light = [light[0] + (tx - light[0]) * 0.18, light[1] + (ty - light[1]) * 0.18];
      draw(layers[0], 0, time, scroll);
      if (ctx && copy.height > 1) {
        ctx.drawImage(backCanvas, 0, Math.round(stripTop * scale), backCanvas.width, copy.height, 0, 0, copy.width, copy.height);
      }
      draw(layers[1], 1, time, scroll);
    },
    destroy() {
      layers.forEach(({ gl }) => gl.getExtension('WEBGL_lose_context')?.loseContext());
    },
  };
}
