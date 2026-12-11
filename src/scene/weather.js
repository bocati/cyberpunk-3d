import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { LAYOUT } from '../layout.js';
import { makeCanvas, canvasTexture, mulberry32, valueNoise2D } from '../util/pixel.js';

// ---------------------------------------------------------------------------
// Procedural texture helpers (built once; Canvas2D only, no network assets)
// ---------------------------------------------------------------------------

function softTexture(canvas) {
  const tex = canvasTexture(canvas, { nearest: false });
  // canvasTexture leaves the mipmap min filter; without generated mips that
  // makes the texture incomplete, so force plain linear sampling.
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function paintAlphaTexture(w, h, seed, shade) {
  const { canvas, ctx } = makeCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const n1 = valueNoise2D(seed);
  const n2 = valueNoise2D(seed * 7 + 13);
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const a = shade(u, v, n1, n2);
      const i = (y * w + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = Math.max(0, Math.min(255, (a * 255) | 0));
    }
  }
  ctx.putImageData(img, 0, 0);
  return softTexture(canvas);
}

function makeMistTexture(seed) {
  return paintAlphaTexture(160, 160, seed, (u, v, n1, n2) => {
    const dx = (u - 0.5) * 1.9;
    const dy = (v - 0.5) * 3.2;
    const radial = Math.max(0, 1 - Math.hypot(dx, dy));
    const n = n1(u * 3.1, v * 2.4) * 0.65 + n2(u * 7.3, v * 4.9) * 0.35;
    const wisps = Math.max(0, n2(u * 13.0, v * 3.0) - 0.45) * 0.7;
    return Math.max(0, n + wisps - 0.3) * 1.7 * radial * radial;
  });
}

function makeSteamTexture(seed) {
  return paintAlphaTexture(128, 128, seed, (u, v, n1, n2) => {
    const dx = (u - 0.5) * 2.0;
    const dy = (v - 0.52) * 1.9;
    const radial = Math.max(0, 1 - Math.hypot(dx, dy));
    const base = n1(u * 4.5, v * 4.5) * 0.6 + n2(u * 8.5, v * 9.5) * 0.4;
    const spike = n2(u * 19.0, v * 17.0);
    const puff = Math.max(0, base * 0.75 + spike * 0.55 - 0.4);
    return Math.min(1, puff * 2.4) * Math.pow(radial, 1.15) * 1.1;
  });
}

function makeCloudTexture(seed) {
  return paintAlphaTexture(192, 96, seed, (u, v, n1, n2) => {
    const dx = (u - 0.5) * 1.7;
    const dy = (v - 0.5) * 2.4;
    const radial = Math.max(0, 1 - Math.hypot(dx, dy));
    const n = n1(u * 2.7 + 5.0, v * 1.9) * 0.6 + n2(u * 6.1, v * 4.3) * 0.4;
    return Math.max(0, n - 0.36) * 1.75 * radial * radial;
  });
}

function makeSmearTexture() {
  const size = 96;
  const { canvas, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      const radial = Math.max(0, 1 - Math.hypot(dx * 2.4, dy * 1.1));
      const a = Math.pow(radial, 1.7) * 0.9;
      const i = (y * size + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = (a * 255) | 0;
    }
  }
  ctx.putImageData(img, 0, 0);
  return softTexture(canvas);
}

function makeDustTexture() {
  const { canvas, ctx } = makeCanvas(32, 32);
  const img = ctx.createImageData(32, 32);
  const data = img.data;
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const dx = (x + 0.5) / 32 - 0.5;
      const dy = (y + 0.5) / 32 - 0.5;
      const d = Math.hypot(dx, dy) * 2;
      const core = Math.max(0, 1 - d);
      const a = Math.pow(core, 2.4);
      const i = (y * 32 + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = (a * 255) | 0;
    }
  }
  ctx.putImageData(img, 0, 0);
  return softTexture(canvas);
}

// Jagged distant bolt with two levels of branching.
function makeBoltTexture(seed) {
  const w = 256;
  const h = 256;
  const { canvas, ctx } = makeCanvas(w, h);
  const r = mulberry32(seed);
  const drawBolt = (x0, y0, x1, y1, width, alpha, depth) => {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    const steps = 11;
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      const jitter = i < steps ? (r() * 2 - 1) * 20 * (1 - Math.pow(Math.abs(k * 2 - 1), 2)) : 0;
      ctx.lineTo(x0 + (x1 - x0) * k + jitter, y0 + (y1 - y0) * k);
    }
    ctx.lineWidth = width;
    ctx.strokeStyle = `rgba(214, 238, 255, ${alpha})`;
    ctx.shadowColor = 'rgba(120, 190, 255, 0.85)';
    ctx.shadowBlur = 16;
    ctx.stroke();
    if (depth > 0) {
      const bx = x0 + (x1 - x0) * 0.4 + (r() * 2 - 1) * 28;
      const by = y0 + (y1 - y0) * 0.4;
      drawBolt(bx, by, bx + (r() * 2 - 1) * 74, by + 50 + r() * 80, width * 0.55, alpha * 0.6, depth - 1);
    }
  };
  drawBolt(w * 0.56, -12, w * 0.47, h + 12, 4.2, 0.95, 3);
  drawBolt(w * 0.47, h * 0.28, w * 0.20, h * 0.62, 2.2, 0.5, 1);
  drawBolt(w * 0.53, h * 0.52, w * 0.79, h * 0.8, 2.0, 0.45, 1);
  ctx.shadowBlur = 0;
  return softTexture(canvas);
}

// ---------------------------------------------------------------------------
// Puddle basins. The reflection layer owns y=0 and generates ~38 soft puddle
// holes across the road; these are our own deterministic basins that roughly
// cover the same wet patches. Water sits a few millimetres above the pavement.
// ---------------------------------------------------------------------------

function buildPuddleBasins() {
  const r = mulberry32(0x7a1d3f);
  const basins = [];
  const add = (x, z, rx, rz, surface, level) => {
    const ang = r() * Math.PI;
    basins.push({
      x, z, rx, rz, ang, surface, level,
      cos: Math.cos(ang), sin: Math.sin(ang),
      invX: 1 / (rx * rx), invZ: 1 / (rz * rz),
      tint: basins.length % 4 === 0 ? 0x8d4bff : basins.length % 3 === 0 ? 0x3f7fd0 : 0x2fa8c5,
      phase: r(),
    });
  };
  // Hero basins kept near the opening camera path so puddle impacts read early.
  add(-4.6, 3.0, 2.6, 3.4, 0, 0.030);
  add(3.2, -12.0, 2.1, 2.8, 0, 0.032);
  add(-1.8, -27.0, 3.0, 4.1, 0, 0.029);
  add(5.1, -38.0, 1.8, 2.4, 0, 0.031);
  add(-4.4, -58.0, 2.4, 3.0, 0, 0.030);
  add(0.8, -78.0, 2.8, 3.8, 0, 0.033);
  // Road basins spread along the mirror strip.
  for (let i = 0; i < 24; i++) {
    const x = (r() * 2 - 1) * 6.2;
    const z = 44 - r() * 168;
    add(x, z, 0.55 + r() * 1.8, 0.85 + r() * 2.8, 0, 0.028 + r() * 0.012);
  }
  // Sidewalk basins at both curbs.
  for (let i = 0; i < 8; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (8.25 + r() * 2.8);
    const z = 46 - r() * 168;
    add(x, z, 0.5 + r() * 1.5, 0.75 + r() * 2.2, LAYOUT.sidewalk.height, LAYOUT.sidewalk.height + 0.026 + r() * 0.008);
  }
  return basins;
}

export const PUDDLE_BASINS = buildPuddleBasins();

// ---------------------------------------------------------------------------
// Splash crown geometry: two flat rings plus a low ring of spikes. The vertex
// shader scales the rings outward and collapses the crown over the splash
// lifetime, so instance matrices only need to be written when an impact lands.
// ---------------------------------------------------------------------------

function makeSplashGeometry() {
  const SEG = 12;
  const TAU = Math.PI * 2;
  const pos = [];
  const kind = [];
  const pushVert = (x, y, z, k) => {
    pos.push(x, y, z);
    kind.push(k);
  };
  const band = (r0, r1, y0, y1, k) => {
    for (let s = 0; s < SEG; s++) {
      const a0 = (s / SEG) * TAU;
      const a1 = ((s + 1) / SEG) * TAU;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      // Two triangles per segment (double-sided material).
      pushVert(c0 * r0, y0, s0 * r0, k);
      pushVert(c0 * r1, y1, s0 * r1, k);
      pushVert(c1 * r0, y0, s1 * r0, k);

      pushVert(c1 * r0, y0, s1 * r0, k);
      pushVert(c0 * r1, y1, s0 * r1, k);
      pushVert(c1 * r1, y1, s1 * r1, k);
    }
  };
  band(0.78, 1.0, 0.001, 0.001, 0.0);
  // Crown spikes: a low crown of fine spray on the outer ring.
  for (let s = 0; s < 12; s++) {
    const a = (s / 12) * TAU + 0.11;
    const w = 0.15;
    const h = 0.055 + ((s * 37) % 11) / 11 * 0.075;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const ca = Math.cos(a - w);
    const sa = Math.sin(a - w);
    const cb = Math.cos(a + w);
    const sb = Math.sin(a + w);
    const rad = 0.88;
    pushVert(ca * rad, 0.0, sa * rad, 1.0);
    pushVert(cb * rad, 0.0, sb * rad, 1.0);
    pushVert(c * (rad + 0.05), h, sn * (rad + 0.05), 1.0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1));
  return geo;
}

// Shallow basin geometry: water disc, raised meniscus lip and a short side
// wall that gives the puddle visible thickness at grazing angles.
function makeBasinGeometry() {
  const SEG = 26;
  const TAU = Math.PI * 2;
  const pos = [];
  const uv = [];
  const push = (r, y, a) => {
    pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
    uv.push(0.5 + Math.cos(a) * r * 0.5, 0.5 + Math.sin(a) * r * 0.5);
  };
  // Water surface fan.
  push(0, 0, 0);
  for (let s = 0; s <= SEG; s++) push(0.92, 0, (s / SEG) * TAU);
  // Meniscus lip.
  for (let s = 0; s <= SEG; s++) push(1.0, 0.009, (s / SEG) * TAU);
  // Skirt down to the pavement.
  for (let s = 0; s <= SEG; s++) push(1.012, -0.045, (s / SEG) * TAU);

  const idx = [];
  for (let s = 0; s < SEG; s++) {
    const i0 = 1 + s;
    const i1 = 1 + s + 1;
    const lip0 = 1 + SEG + 1 + s;
    const lip1 = 1 + SEG + 1 + s + 1;
    const skirt0 = 2 + (SEG + 1) * 2 + s;
    const skirt1 = 2 + (SEG + 1) * 2 + s + 1;
    idx.push(0, i1, i0);
    idx.push(i0, i1, lip0);
    idx.push(i1, lip1, lip0);
    idx.push(lip0, lip1, skirt0);
    idx.push(lip1, skirt1, skirt0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

// ---------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------

// Raindrops are real simulated points; each quad is stretched in view space
// between the drop and its position a few milliseconds ago. Perspective makes
// near drops wider and faster, and a minimum angular width keeps far drops from
// disappearing into sub-pixel noise.
const RAIN_DROP_VERT = /* glsl */ `
  attribute vec3 aPos;
  attribute vec3 aVel;
  attribute vec3 aCfg;
  varying vec2 vUv;
  varying float vAlpha;
  void main() {
    vec4 vh = modelViewMatrix * vec4(aPos, 1.0);
    vec4 vt = modelViewMatrix * vec4(aPos - aVel * aCfg.y, 1.0);
    vec2 axis = vh.xy - vt.xy;
    float al = length(axis);
    axis = al > 0.0001 ? axis / al : vec2(0.0, 1.0);
    vec2 perp = vec2(-axis.y, axis.x);
    vec4 v = mix(vh, vt, position.y + 0.5);
    float depth = max(-v.z, 0.7);
    float width = max(aCfg.x, depth * 0.0026);
    v.xy += perp * position.x * width;
    float nearFade = 1.0 - smoothstep(3.0, 34.0, depth);
    vAlpha = aCfg.z * (0.24 + 0.76 * nearFade);
    vUv = uv;
    gl_Position = projectionMatrix * v;
  }
`;

const RAIN_DROP_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying vec2 vUv;
  varying float vAlpha;

  void main() {
    float across = abs(vUv.x - 0.5) * 2.0;
    float core = pow(max(0.0, 1.0 - across), 1.65);
    float soft = pow(max(0.0, 1.0 - across), 0.45);
    float tail = 1.0 - smoothstep(0.03, 2.0, vUv.y);
    float head = 1.0 - smoothstep(0.0, 0.16, vUv.y);
    float a = (core * 0.70 + soft * 0.30) * (0.26 + 0.74 * tail) * (1.0 + head * 0.5) * vAlpha;
    if (a < 0.003) discard;
    gl_FragColor = vec4(uColor, min(a, 1.0));
  }
`;

const PUDDLE_VERT = /* glsl */ `
  attribute float aPhase;
  attribute vec3 aTint;
  varying vec2 vUv;
  varying float vPhase;
  varying vec3 vTint;
  varying float vRim;

  void main() {
    vUv = uv;
    vPhase = aPhase;
    vTint = aTint;
    float r = length(position.xz);
    vRim = smoothstep(0.90, 1.0, r);
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

const PUDDLE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uFlash;
  varying vec2 vUv;
  varying float vPhase;
  varying vec3 vTint;
  varying float vRim;

  void main() {
    vec2 q = vUv - 0.5;
    float d = length(q) * 2.0;
    float ang = atan(q.y, q.x);
    float wobble = sin(ang * 3.0 + vPhase * 6.283) * 0.025 + sin(ang * 7.0 - vPhase * 2.0) * 0.012;
    float r = d + wobble;
    float ring = 0.5 + 0.5 * sin(r * 48.0 - uTime * 3.0 + vPhase * 12.0);
    float ring2 = 0.5 + 0.5 * sin(r * 27.0 + uTime * 1.9 + vPhase * 5.0);
    float caustic = (0.5 + 0.5 * sin((vUv.x + uTime * 0.021) * 31.0))
                  * (0.5 + 0.5 * sin((vUv.y - uTime * 0.017) * 24.0 + vPhase * 8.0));
    float shimmer = pow(ring, 5.0) * 0.68 + pow(ring2, 7.0) * 0.32;
    float edge = smoothstep(0.86, 1.0, d);
    float a = (0.030 + shimmer * 0.085 + caustic * 0.024 + vRim * (0.12 + 0.11 * ring) + edge * 0.030);
    a *= (1.0 - smoothstep(0.975, 1.0, d)) * (0.86 + uFlash * 0.55);
    if (a < 0.004) discard;
    vec3 col = mix(vTint, vec3(0.82, 0.97, 1.0), vRim * 0.45 + shimmer * 0.30);
    gl_FragColor = vec4(col * (1.05 + uFlash * 0.3), min(a, 1.0));
  }
`;

const SPLASH_VERT = /* glsl */ `
  attribute float aLife;
  attribute float aKind;
  attribute vec3 aCfg; // strength, seed, brightness
  attribute vec3 aTint;
  varying float vAlpha;
  varying float vKind;
  varying float vTip;
  varying float vRad;
  varying vec3 vTint;

  void main() {
    vKind = aKind;
    vTip = smoothstep(0.0, 0.11, position.y);
    vRad = length(position.xz);
    vTint = aTint;
    if (aLife >= 0.999) {
      gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
      vAlpha = 0.0;
      return;
    }
    float life = clamp(aLife, 0.0, 0.999);
    float grow = (0.028 + 0.21 * sqrt(life)) * aCfg.x;
    float rise = pow(1.0 - life, 1.35) * aCfg.x;
    vec3 p = position;
    p.xz *= grow;
    p.y *= rise;
    p.y += 0.006;
    vAlpha = pow(1.0 - life, 1.6) * aCfg.z;
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const SPLASH_FRAG = /* glsl */ `
  uniform float uFlash;
  varying float vAlpha;
  varying float vKind;
  varying float vTip;
  varying float vRad;
  varying vec3 vTint;

  void main() {
    vec3 col = mix(vTint, vec3(0.92, 0.98, 1.0), vKind * 0.5);
    // Ripple bands are a thin rim, not a filled hoop: fade the inner half so the
    // crown reads as spray instead of a glowing wireframe ring.
    float rim = mix(mix(0.40, 1.0, smoothstep(0.72, 0.99, vRad)), 1.0, vKind);
    float a = vAlpha * mix(0.40, 0.54, vKind) * rim * (1.0 - vTip * 0.55) * (0.90 + uFlash * 0.5);
    if (a < 0.004) discard;
    gl_FragColor = vec4(col * (1.05 + uFlash * 0.35), min(a, 1.0));
  }
`;

const DROPLET_VERT = /* glsl */ `
  attribute float aAlpha;
  attribute float aSize;
  attribute vec3 aTint;
  varying float vAlpha;
  varying vec3 vTint;

  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * (900.0 / max(-mv.z, 1.0)), 1.0, 7.0);
    vAlpha = aAlpha;
    vTint = aTint;
    gl_Position = projectionMatrix * mv;
  }
`;

const DROPLET_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  varying float vAlpha;
  varying vec3 vTint;

  void main() {
    vec4 tx = texture2D(uMap, gl_PointCoord);
    gl_FragColor = vec4(vTint * 1.7, tx.a * vAlpha);
  }
`;

const SPRITE_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  varying float vAlpha;

  void main() {
    vec4 tx = texture2D(uMap, gl_PointCoord);
    gl_FragColor = vec4(uColor * 1.7, tx.a * vAlpha);
  }
`;

const MIST_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uWind;
  attribute vec3 aCenter;
  attribute vec4 aSize;
  attribute vec2 aPhase;
  attribute vec3 aTint;
  varying vec2 vUv;
  varying float vAlpha;
  varying vec3 vTint;

  void main() {
    float a = uTime * aPhase.y + aPhase.x;
    float gust = 0.7 + 0.3 * sin(uTime * 0.37 + aPhase.x);
    vec3 c = aCenter;
    c.x += sin(a) * aSize.z + uWind * 2.6 * gust;
    c.z += cos(a * 0.73 + 1.4) * aSize.z * 0.5;
    c.y += sin(a * 1.9 + aPhase.x) * 0.17;
    vec4 mv = modelViewMatrix * vec4(c, 1.0);
    mv.xy += position.xy * aSize.xy * (0.95 + 0.05 * sin(a * 2.3));
    vUv = uv;
    vTint = aTint;
    vAlpha = aSize.w * (0.72 + 0.28 * sin(a * 1.7 + 0.6));
    gl_Position = projectionMatrix * mv;
  }
`;

const MIST_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uFlash;
  varying vec2 vUv;
  varying float vAlpha;
  varying vec3 vTint;

  void main() {
    vec4 tx = texture2D(uMap, vUv);
    gl_FragColor = vec4(vTint * (1.0 + 0.4 * tx.rgb + uFlash * 0.6), tx.a * vAlpha);
  }
`;

const STEAM_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uWind;
  attribute vec4 aVent;
  attribute vec4 aCfg;
  attribute vec3 aTint;
  varying vec2 vUv;
  varying float vAlpha;
  varying vec3 vTint;

  void main() {
    float u = fract(uTime * aCfg.z + aVent.w);
    float fade = smoothstep(0.0, 0.14, u) * (1.0 - smoothstep(0.72, 1.0, u));
    float sway = sin(u * 5.2 + aVent.w * 31.0);
    float swirl = sin(u * 11.0 + aVent.w * 17.0);
    vec3 c = aVent.xyz;
    c.y += u * aCfg.x;
    c.x += (sway * aCfg.w + swirl * 0.26) * u + uWind * u * u * 2.2;
    c.z += cos(u * 3.7 + aVent.w * 23.0) * aCfg.w * 0.6 * u;
    float size = aCfg.y * (0.35 + 1.2 * u);
    float ang = aVent.w * 6.283 + u * 1.9;
    float cs = cos(ang);
    float sn = sin(ang);
    vec2 q = vec2(position.x * cs - position.y * sn, position.x * sn + position.y * cs);
    vec4 mv = modelViewMatrix * vec4(c, 1.0);
    mv.xy += q * size;
    vUv = uv;
    vTint = aTint;
    vAlpha = fade * (0.68 + 0.32 * sin(u * 8.0 + aVent.w * 13.0));
    gl_Position = projectionMatrix * mv;
  }
`;

const STEAM_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uFlash;
  varying vec2 vUv;
  varying float vAlpha;
  varying vec3 vTint;

  void main() {
    vec4 tx = texture2D(uMap, vUv);
    vec3 col = vTint * (1.15 + 0.5 * tx.rgb + uFlash * 0.8);
    gl_FragColor = vec4(col, tx.a * vAlpha * uOpacity);
  }
`;

const SHAFT_VERT = /* glsl */ `
  attribute vec3 aTint;
  attribute vec2 aPhase;
  varying vec3 vTint;
  varying float vH;
  varying float vPhase;
  varying float vOpacity;
  varying vec2 vUv;

  void main() {
    vTint = aTint;
    vH = uv.y;
    vPhase = aPhase.x;
    vOpacity = aPhase.y;
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

const SHAFT_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uFlash;
  varying vec3 vTint;
  varying float vH;
  varying float vPhase;
  varying float vOpacity;
  varying vec2 vUv;

  void main() {
    float bands = 0.58 + 0.42 * sin(vH * 17.0 - uTime * 0.7 + vPhase * 6.283);
    float rays = 0.72 + 0.28 * sin(vUv.x * 24.0 + uTime * 0.5 + vPhase * 9.0) * sin(vH * 8.0 - uTime * 0.4);
    float fall = smoothstep(0.0, 0.7, vH) * (0.34 + 0.66 * (1.0 - vH));
    float a = vOpacity * bands * rays * fall * (0.8 + 0.2 * sin(uTime * 0.31 + vPhase * 12.0));
    gl_FragColor = vec4(vTint * (0.9 + uFlash * 0.6), a);
  }
`;

const DUST_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uSize;
  uniform float uWind;
  attribute vec4 aSeed;
  varying float vFade;
  varying vec3 vTint;

  void main() {
    vec3 p = position;
    float ph = aSeed.w * 6.2831853;
    p.x += sin(uTime * 0.19 + ph) * 1.25 + sin(uTime * 0.071 + ph * 1.7) * 0.6 + uWind * 0.9;
    p.y += sin(uTime * 0.13 + ph * 2.1) * 0.75;
    p.z += cos(uTime * 0.11 + ph) * 0.85;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp(uSize * aSeed.z * (24.0 / max(-mv.z, 1.0)), 1.0, 2.6);
    vFade = 0.2 + 0.4 * fract(aSeed.w * 3.7);
    vTint = mix(vec3(0.58, 0.9, 1.0), vec3(1.0, 0.62, 0.32), step(0.85, aSeed.w));
    gl_Position = projectionMatrix * mv;
  }
`;

const DUST_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  varying float vFade;
  varying vec3 vTint;

  void main() {
    vec4 tx = texture2D(uMap, gl_PointCoord);
    gl_FragColor = vec4(vTint * tx.rgb * 1.4, tx.a * vFade);
  }
`;

const SPARK_VERT = /* glsl */ `
  uniform float uTime;
  attribute vec4 aSeed;
  varying float vAlpha;

  void main() {
    float life = fract(uTime * (0.6 + aSeed.y) + aSeed.x);
    float fall = smoothstep(0.0, 0.22, life) * (1.0 - smoothstep(0.7, 1.0, life));
    vec3 p = position;
    p.y -= life * 0.2 * aSeed.z;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp((1.0 + aSeed.w) * (22.0 / max(-mv.z, 1.0)), 1.0, 2.8);
    vAlpha = sin(life * 3.14159) * fall * 0.85;
    gl_Position = projectionMatrix * mv;
  }
`;

const CHAIN_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uWind;
  attribute vec4 aChain;
  varying float vAlpha;

  void main() {
    float k = aChain.w;
    float phase = aChain.x * 0.7 + aChain.z * 0.5;
    float bend = sin(uTime * 0.82 + phase) * (0.12 + uWind * 0.5) * (1.0 - k);
    vec3 p = vec3(aChain.x + bend * (0.4 + 0.6 * k), aChain.y - k * 4.2, aChain.z + cos(uTime * 0.7 + phase) * 0.16 * (1.0 - k));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp((1.1 - k * 0.4) * (22.0 / max(-mv.z, 1.0)), 1.0, 2.2);
    vAlpha = 0.28 * (1.0 - k * 0.55);
    gl_Position = projectionMatrix * mv;
  }
`;

const DECAL_VERT = /* glsl */ `
  attribute vec2 aPhase;
  attribute vec3 aTint;
  varying vec2 vUv;
  varying float vPhase;
  varying vec3 vTint;

  void main() {
    vUv = uv;
    vPhase = aPhase.x;
    vTint = aTint;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

const SMEAR_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uFlash;
  varying vec2 vUv;
  varying float vPhase;
  varying vec3 vTint;

  void main() {
    float pulse = 0.62 + 0.38 * sin(uTime * 0.9 + vPhase * 6.283);
    vec2 off = vec2(sin(uTime * 0.2 + vPhase * 5.0) * 0.02, uTime * 0.006);
    float a1 = texture2D(uMap, vUv + off).a;
    float a2 = texture2D(uMap, vUv * vec2(1.0, 1.25) - off).a;
    vec3 col = vTint * (1.0 + 0.5 * a2);
    gl_FragColor = vec4(col, (a1 * 0.8 + a2 * 0.25) * pulse * uOpacity * (0.9 + uFlash * 1.2));
  }
`;

// ---------------------------------------------------------------------------
// Wind
// ---------------------------------------------------------------------------

function windAt(t) {
  return (
    Math.sin(t * 0.21) * 0.55 +
    Math.sin(t * 0.53 + 1.3) * 0.38 +
    Math.sin(t * 1.71 + 0.7) * 0.2 +
    Math.sin(t * 0.067 + 2.1) * 0.4
  );
}

function gustAt(t) {
  const g = Math.sin(t * 0.19 + 2.1) * 0.5 + Math.sin(t * 0.47 + 0.3) * 0.3;
  const pulse = Math.max(0, g + 0.12);
  return pulse * pulse * 1.3;
}

// ---------------------------------------------------------------------------
// Weather system
// ---------------------------------------------------------------------------

export function createWeather() {
  const group = new THREE.Group();
  group.name = 'weather';
  // Atmosphere sits apart so integration can exclude only the non-solid layers
  // from the planar reflection while keeping puddles and splashes mirrored.
  const atmosphere = new THREE.Group();
  atmosphere.name = 'weather-atmosphere';
  group.add(atmosphere);

  const rand = mulberry32(0x51a7e2);
  const unitPlane = new THREE.PlaneGeometry(1, 1);
  const groundPlane = new THREE.PlaneGeometry(1, 1);
  groundPlane.rotateX(-Math.PI / 2);
  const dummy = new THREE.Object3D();
  const tintColor = new THREE.Color();

  const timeMats = []; // materials that need uTime each frame
  const windMats = []; // materials that need uTime + uWind each frame

  function registerTime(mat) {
    timeMats.push(mat);
    return mat;
  }
  function registerWind(mat) {
    windMats.push(mat);
    return mat;
  }

  // -------------------------------------------------------------------------
  // 1. Simulated raindrops. 1400 3D drops, each one recycles at its actual
  //    local ground contact (road y=0, sidewalk y=0.18, or a puddle surface).
  // -------------------------------------------------------------------------
  const RAIN_COUNT = 1500;
  const RAIN_HEIGHT = 30;
  const RAIN_BOUND_X = 11.7;
  const SIDEWALK_Y = LAYOUT.sidewalk.height;

  const rainPos = new Float32Array(RAIN_COUNT * 3);
  const rainVel = new Float32Array(RAIN_COUNT * 3);
  const rainCfg = new Float32Array(RAIN_COUNT * 3); // width, exposure, alpha
  const dropSpeed = new Float32Array(RAIN_COUNT);
  const dropDrift = new Float32Array(RAIN_COUNT * 2);

  const rainGeo = unitPlane.clone();
  const rainPosAttr = new THREE.InstancedBufferAttribute(rainPos, 3);
  const rainVelAttr = new THREE.InstancedBufferAttribute(rainVel, 3);
  const rainCfgAttr = new THREE.InstancedBufferAttribute(rainCfg, 3);
  rainPosAttr.setUsage(THREE.DynamicDrawUsage);
  rainVelAttr.setUsage(THREE.DynamicDrawUsage);
  rainGeo.setAttribute('aPos', rainPosAttr);
  rainGeo.setAttribute('aVel', rainVelAttr);
  rainGeo.setAttribute('aCfg', rainCfgAttr);
  const rainMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xd9efff) },
    },
    vertexShader: RAIN_DROP_VERT,
    fragmentShader: RAIN_DROP_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });
  const rain = new THREE.InstancedMesh(rainGeo, rainMat, RAIN_COUNT);
  rain.frustumCulled = false;
  rain.renderOrder = 14;
  atmosphere.add(rain);

  let camX = CONFIG.camera.position[0];
  let camZ = CONFIG.camera.position[2];

  function seedDrop(i, initial) {
    const zMin = Math.max(LAYOUT.road.zEnd + 1, camZ - 24);
    const zMax = Math.min(LAYOUT.road.zStart - 1, camZ + 24);
    rainPos[i * 3] = (rand() * 2 - 1) * RAIN_BOUND_X;
    rainPos[i * 3 + 1] = initial ? 0.35 + rand() * (RAIN_HEIGHT - 0.35) : RAIN_HEIGHT * (0.86 + rand() * 0.14);
    rainPos[i * 3 + 2] = zMin + rand() * (zMax - zMin);
    dropSpeed[i] = 13.5 + rand() * 11.5;
    dropDrift[i * 2] = (rand() * 2 - 1) * 0.75;
    dropDrift[i * 2 + 1] = (rand() * 2 - 1) * 0.9;
    const w = rand();
    const cfg = i * 3;
    rainCfg[cfg] = 0.0075 + w * w * 0.036;
    rainCfg[cfg + 1] = 0.032 + rand() * 0.04;
    rainCfg[cfg + 2] = 0.26 + rand() * 0.44;
  }

  for (let i = 0; i < RAIN_COUNT; i++) seedDrop(i, true);

  // --- ground lookup --------------------------------------------------------
  // Returns the solid/water surface under (x,z). Sets `puddleHit` to the basin
  // index when the point lies in water, otherwise -1.
  let puddleHit = -1;
  function surfaceAt(x, z) {
    puddleHit = -1;
    const base = Math.abs(x) > LAYOUT.road.maxX ? SIDEWALK_Y : 0;
    for (let i = 0; i < PUDDLE_BASINS.length; i++) {
      const p = PUDDLE_BASINS[i];
      const dx = x - p.x;
      const dz = z - p.z;
      const lx = dx * p.cos + dz * p.sin;
      const lz = -dx * p.sin + dz * p.cos;
      if (lx * lx * p.invX + lz * lz * p.invZ <= 1) {
        puddleHit = i;
        return p.level;
      }
    }
    return base;
  }

  // -------------------------------------------------------------------------
  // 2. Shallow 3D puddle basins with animated caustics and a raised lip.
  // -------------------------------------------------------------------------
  const basinGeo = makeBasinGeometry();
  const puddlePhase = new Float32Array(PUDDLE_BASINS.length);
  const puddleTint = new Float32Array(PUDDLE_BASINS.length * 3);
  for (let i = 0; i < PUDDLE_BASINS.length; i++) {
    const p = PUDDLE_BASINS[i];
    puddlePhase[i] = p.phase;
    tintColor.setHex(p.tint);
    puddleTint[i * 3] = tintColor.r;
    puddleTint[i * 3 + 1] = tintColor.g;
    puddleTint[i * 3 + 2] = tintColor.b;
  }
  basinGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(puddlePhase, 1));
  basinGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(puddleTint, 3));
  const puddleMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFlash: { value: 0 } },
    vertexShader: PUDDLE_VERT,
    fragmentShader: PUDDLE_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    fog: false,
  });
  registerTime(puddleMat);
  const puddles = new THREE.InstancedMesh(basinGeo, puddleMat, PUDDLE_BASINS.length);
  puddles.frustumCulled = false;
  puddles.renderOrder = 3;
  for (let i = 0; i < PUDDLE_BASINS.length; i++) {
    const p = PUDDLE_BASINS[i];
    dummy.position.set(p.x, p.level, p.z);
    dummy.rotation.set(0, -p.ang, 0);
    dummy.scale.set(p.rx, 1, p.rz);
    dummy.updateMatrix();
    puddles.setMatrixAt(i, dummy.matrix);
  }
  puddles.instanceMatrix.needsUpdate = true;
  group.add(puddles);

  // -------------------------------------------------------------------------
  // 3. Splash pool — one instanced crown/ring mesh, driven entirely by real
  //    drop contacts. Instance matrices are written only on impact; the vertex
  //    shader grows the rings and collapses the crown using per-instance life.
  // -------------------------------------------------------------------------
  const SPLASH_POOL = 360;
  const SPLASH_MATRIX = new THREE.Matrix4();
  const splashGeo = makeSplashGeometry();
  const splashLife = new Float32Array(SPLASH_POOL);
  const splashCfg = new Float32Array(SPLASH_POOL * 3);
  const splashTint = new Float32Array(SPLASH_POOL * 3);
  const splashStart = new Float64Array(SPLASH_POOL);
  const splashDur = new Float32Array(SPLASH_POOL);
  splashLife.fill(1);
  for (let i = 0; i < SPLASH_POOL; i++) {
    splashCfg[i * 3] = 1;
    splashCfg[i * 3 + 1] = 0;
    splashCfg[i * 3 + 2] = 0.65;
  }
  const splashLifeAttr = new THREE.InstancedBufferAttribute(splashLife, 1);
  const splashCfgAttr = new THREE.InstancedBufferAttribute(splashCfg, 3);
  const splashTintAttr = new THREE.InstancedBufferAttribute(splashTint, 3);
  splashLifeAttr.setUsage(THREE.DynamicDrawUsage);
  splashCfgAttr.setUsage(THREE.DynamicDrawUsage);
  splashTintAttr.setUsage(THREE.DynamicDrawUsage);
  splashGeo.setAttribute('aLife', splashLifeAttr);
  splashGeo.setAttribute('aCfg', splashCfgAttr);
  splashGeo.setAttribute('aTint', splashTintAttr);
  const splashMat = new THREE.ShaderMaterial({
    uniforms: { uFlash: { value: 0 } },
    vertexShader: SPLASH_VERT,
    fragmentShader: SPLASH_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    fog: false,
  });
  const splashes = new THREE.InstancedMesh(splashGeo, splashMat, SPLASH_POOL);
  splashes.frustumCulled = false;
  splashes.renderOrder = 6;
  for (let i = 0; i < SPLASH_POOL; i++) {
    dummy.position.set(0, -1000, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    splashes.setMatrixAt(i, dummy.matrix);
  }
  splashes.instanceMatrix.needsUpdate = true;
  group.add(splashes);
  let splashCursor = 0;

  // Ballistic splash droplets. Pooled Points, CPU integrated; no allocation.
  const DROP_POOL = 1800;
  const dropPos = new Float32Array(DROP_POOL * 3);
  const dropVel = new Float32Array(DROP_POOL * 3);
  const dropAge = new Float32Array(DROP_POOL);
  const dropTtl = new Float32Array(DROP_POOL);
  const dropGround = new Float32Array(DROP_POOL);
  const dropSize = new Float32Array(DROP_POOL);
  const dropAlpha = new Float32Array(DROP_POOL);
  const dropColor = new Float32Array(DROP_POOL * 3);
  for (let i = 0; i < DROP_POOL; i++) {
    dropPos[i * 3 + 1] = -1000;
    dropAge[i] = 1;
    dropTtl[i] = 1;
  }
  const dropGeo = new THREE.BufferGeometry();
  const dropPosAttr = new THREE.BufferAttribute(dropPos, 3);
  const dropAlphaAttr = new THREE.BufferAttribute(dropAlpha, 1);
  const dropSizeAttr = new THREE.BufferAttribute(dropSize, 1);
  const dropColorAttr = new THREE.BufferAttribute(dropColor, 3);
  dropPosAttr.setUsage(THREE.DynamicDrawUsage);
  dropAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  dropSizeAttr.setUsage(THREE.DynamicDrawUsage);
  dropColorAttr.setUsage(THREE.DynamicDrawUsage);
  dropGeo.setAttribute('position', dropPosAttr);
  dropGeo.setAttribute('aAlpha', dropAlphaAttr);
  dropGeo.setAttribute('aSize', dropSizeAttr);
  dropGeo.setAttribute('aTint', dropColorAttr);
  const dropletMat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: makeDustTexture() } },
    vertexShader: DROPLET_VERT,
    fragmentShader: DROPLET_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });
  const droplets = new THREE.Points(dropGeo, dropletMat);
  droplets.frustumCulled = false;
  droplets.renderOrder = 5;
  group.add(droplets);
  let dropCursor = 0;

  function spawnSplash(x, y, z, strength, tintR, tintG, tintB) {
    const slot = splashCursor++ % SPLASH_POOL;
    const s = slot * 3;
    const puddle = strength > 1.2;
    splashStart[slot] = currentTime;
    splashDur[slot] = puddle ? 0.52 : 0.34;
    splashLife[slot] = 0;
    splashCfg[s] = strength;
    splashCfg[s + 1] = rand();
    splashCfg[s + 2] = puddle ? 1.05 : 0.8;
    splashTint[s] = tintR;
    splashTint[s + 1] = tintG;
    splashTint[s + 2] = tintB;
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    splashes.setMatrixAt(slot, dummy.matrix);
  }

  function spawnDroplets(x, y, z, strength, groundY, tintR, tintG, tintB) {
    const count = strength > 1.2 ? 7 : 4;
    for (let k = 0; k < count; k++) {
      const i = dropCursor++ % DROP_POOL;
      const p = i * 3;
      const ang = rand() * Math.PI * 2;
      const out = (0.45 + rand() * 0.95) * strength;
      dropPos[p] = x + Math.cos(ang) * 0.04;
      dropPos[p + 1] = y + 0.02;
      dropPos[p + 2] = z + Math.sin(ang) * 0.04;
      dropVel[p] = Math.cos(ang) * out;
      dropVel[p + 1] = (0.9 + rand() * 1.7) * Math.sqrt(strength);
      dropVel[p + 2] = Math.sin(ang) * out;
      dropAge[i] = 0;
      dropTtl[i] = 0.24 + rand() * 0.22;
      dropGround[i] = groundY;
      dropSize[i] = 0.007 + rand() * 0.012;
      dropAlpha[i] = 0.8;
      dropColor[p] = tintR;
      dropColor[p + 1] = tintG;
      dropColor[p + 2] = tintB;
    }
  }

  // -------------------------------------------------------------------------
  // 4. Mist sheets / ground fog / sign haloes — one instanced billboard mesh.
  // -------------------------------------------------------------------------
  const mistTex = makeMistTexture(0x1f3a);
  const mistDefs = [
    { x: -1.2, y: 0.55, z: 2, w: 40, h: 6.0, op: 0.10, drift: 3.2, sp: 0.07, tint: 0x93bdd2 },
    { x: 2.4, y: 1.15, z: -8, w: 36, h: 5.4, op: 0.08, drift: 4.0, sp: 0.10, tint: 0x9cc4d8 },
    { x: -3.6, y: 0.5, z: -19, w: 34, h: 5.2, op: 0.09, drift: 2.6, sp: 0.06, tint: 0x86b0c7 },
    { x: 2.0, y: 1.8, z: -32, w: 30, h: 4.6, op: 0.07, drift: 4.4, sp: 0.12, tint: 0xa8cee0 },
    { x: -2.2, y: 0.9, z: -48, w: 34, h: 6.4, op: 0.08, drift: 3.0, sp: 0.08, tint: 0x7fa9c0 },
    { x: 1.4, y: 0.6, z: -64, w: 32, h: 5.0, op: 0.075, drift: 3.6, sp: 0.095, tint: 0x8fb9cc },
    { x: -2.8, y: 1.0, z: -82, w: 36, h: 6.0, op: 0.07, drift: 4.2, sp: 0.075, tint: 0x88b1c8 },
    { x: 0.4, y: 1.5, z: -106, w: 40, h: 7.2, op: 0.08, drift: 2.2, sp: 0.05, tint: 0x97bed2 },
    { x: -10.1, y: 6.6, z: -10, w: 9.5, h: 5.6, op: 0.075, drift: 1.1, sp: 0.16, tint: 0x63c6dc },
    { x: 9.8, y: 8.2, z: 0, w: 8.5, h: 5.0, op: 0.065, drift: 0.9, sp: 0.14, tint: 0xd07fa0 },
    { x: 9.4, y: 5.4, z: -42, w: 8.0, h: 4.4, op: 0.06, drift: 1.2, sp: 0.18, tint: 0xa06fbc },
    { x: -9.6, y: 5.8, z: -62, w: 8.5, h: 4.6, op: 0.06, drift: 1.0, sp: 0.15, tint: 0xc09a6c },
    { x: 0.2, y: 10.5, z: -56, w: 52, h: 14, op: 0.045, drift: 2.4, sp: 0.04, tint: 0x7d9fbc },
    { x: 0.0, y: 16.0, z: -112, w: 56, h: 22, op: 0.05, drift: 1.8, sp: 0.035, tint: 0x8aa6c4 },
    { x: 3.0, y: 0.34, z: 13, w: 20, h: 2.4, op: 0.075, drift: 1.6, sp: 0.12, tint: 0xb3cfd9 },
    { x: -4.0, y: 0.3, z: -36, w: 18, h: 2.0, op: 0.07, drift: 1.4, sp: 0.15, tint: 0x9dbccb },
    { x: 0.6, y: 3.4, z: -22, w: 30, h: 7.4, op: 0.10, drift: 2.8, sp: 0.09, tint: 0x54c8e8 },
    { x: 3.2, y: 3.0, z: -46, w: 26, h: 8.0, op: 0.095, drift: 3.2, sp: 0.075, tint: 0x9d6ed0 },
    { x: -5.0, y: 4.2, z: -68, w: 24, h: 8.5, op: 0.09, drift: 2.4, sp: 0.065, tint: 0xd06a9a },
    { x: 6.5, y: 4.6, z: -36, w: 12, h: 6.5, op: 0.095, drift: 4.2, sp: 0.14, tint: 0x49d8f0 },
    { x: -7.0, y: 4.0, z: -18, w: 10, h: 6.0, op: 0.09, drift: 3.8, sp: 0.12, tint: 0xe05a9e },
  ];
  const mistGeo = unitPlane.clone();
  const mistCenter = new Float32Array(mistDefs.length * 3);
  const mistSize = new Float32Array(mistDefs.length * 4);
  const mistPhase = new Float32Array(mistDefs.length * 2);
  const mistTint = new Float32Array(mistDefs.length * 3);
  for (let i = 0; i < mistDefs.length; i++) {
    const d = mistDefs[i];
    mistCenter[i * 3] = d.x;
    mistCenter[i * 3 + 1] = d.y;
    mistCenter[i * 3 + 2] = d.z;
    mistSize[i * 4] = d.w;
    mistSize[i * 4 + 1] = d.h;
    mistSize[i * 4 + 2] = d.drift;
    mistSize[i * 4 + 3] = d.op;
    mistPhase[i * 2] = rand() * Math.PI * 2;
    mistPhase[i * 2 + 1] = d.sp;
    tintColor.setHex(d.tint);
    mistTint[i * 3] = tintColor.r;
    mistTint[i * 3 + 1] = tintColor.g;
    mistTint[i * 3 + 2] = tintColor.b;
  }
  mistGeo.setAttribute('aCenter', new THREE.InstancedBufferAttribute(mistCenter, 3));
  mistGeo.setAttribute('aSize', new THREE.InstancedBufferAttribute(mistSize, 4));
  mistGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(mistPhase, 2));
  mistGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(mistTint, 3));
  const mistMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uWind: { value: 0 }, uFlash: { value: 0 }, uMap: { value: mistTex } },
    vertexShader: MIST_VERT,
    fragmentShader: MIST_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    fog: false,
  });
  registerWind(mistMat);
  const mists = new THREE.InstancedMesh(mistGeo, mistMat, mistDefs.length);
  mists.frustumCulled = false;
  mists.renderOrder = 6;
  atmosphere.add(mists);

  // -------------------------------------------------------------------------
  // 5. Volumetric neon shafts — instanced open cones, animated in shader.
  // -------------------------------------------------------------------------
  const shaftDefs = [
    { x: 10.0, z: -10, h: 14.5, r: 2.6, tilt: 0.13, tint: 0x22e6ff, op: 0.10 },
    { x: -9.8, z: 0, h: 12.5, r: 2.3, tilt: -0.1, tint: 0xff2e88, op: 0.09 },
    { x: 10.3, z: -60, h: 10.5, r: 1.9, tilt: 0.18, tint: 0xff2e88, op: 0.08 },
    { x: -9.9, z: -42, h: 8.0, r: 1.7, tilt: -0.12, tint: 0xffb43d, op: 0.07 },
    { x: 9.7, z: -36, h: 13.0, r: 2.4, tilt: 0.09, tint: 0x22e6ff, op: 0.09 },
    { x: -9.7, z: -95, h: 15.0, r: 2.8, tilt: -0.16, tint: 0x8d4bff, op: 0.08 },
    { x: 0.0, z: -131, h: 18.0, r: 5.2, tilt: 0.05, tint: 0x8fd6ff, op: 0.06 },
  ];
  const shaftGeo = new THREE.ConeGeometry(1, 1, 16, 1, true);
  const shaftTint = new Float32Array(shaftDefs.length * 3);
  const shaftPhase = new Float32Array(shaftDefs.length * 2);
  for (let i = 0; i < shaftDefs.length; i++) {
    const d = shaftDefs[i];
    tintColor.setHex(d.tint);
    shaftTint[i * 3] = tintColor.r;
    shaftTint[i * 3 + 1] = tintColor.g;
    shaftTint[i * 3 + 2] = tintColor.b;
    shaftPhase[i * 2] = rand() * Math.PI * 2;
    shaftPhase[i * 2 + 1] = d.op;
  }
  shaftGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(shaftTint, 3));
  shaftGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(shaftPhase, 2));
  const shaftMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFlash: { value: 0 } },
    vertexShader: SHAFT_VERT,
    fragmentShader: SHAFT_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    fog: false,
  });
  registerTime(shaftMat);
  const shafts = new THREE.InstancedMesh(shaftGeo, shaftMat, shaftDefs.length);
  shafts.frustumCulled = false;
  shafts.renderOrder = 5;
  for (let i = 0; i < shaftDefs.length; i++) {
    const d = shaftDefs[i];
    dummy.position.set(d.x, d.h * 0.5 + 0.3, d.z);
    dummy.scale.set(d.r, d.h, d.r);
    dummy.rotation.set(d.tilt, rand() * Math.PI * 2, d.tilt * 0.7);
    dummy.updateMatrix();
    shafts.setMatrixAt(i, dummy.matrix);
  }
  shafts.instanceMatrix.needsUpdate = true;
  atmosphere.add(shafts);

  // -------------------------------------------------------------------------
  // 6. Steam vents + ramen haze — one instanced billboard mesh.
  // -------------------------------------------------------------------------
  const steamTex = makeSteamTexture(0x7c11);
  const steamGeo = unitPlane.clone();
  const steamVents = [
    { x: 9.55, y: 0.2, z: -36, rise: 8.2, size: 4.6, spread: 2.5, tint: 0xd3ecf4, puffs: 8, speed: 0.085 },
    { x: -9.55, y: 0.2, z: -8, rise: 7.2, size: 4.2, spread: 2.1, tint: 0xcfe9f1, puffs: 8, speed: 0.1 },
    { x: 9.4, y: 0.2, z: 2, rise: 5.8, size: 3.4, spread: 1.8, tint: 0xc8e4ee, puffs: 6, speed: 0.12 },
    { x: -9.4, y: 0.2, z: -64, rise: 7.6, size: 4.4, spread: 2.4, tint: 0xd6eef8, puffs: 7, speed: 0.09 },
    { x: 0.4, y: 0.08, z: -96, rise: 9.0, size: 5.2, spread: 3.0, tint: 0xc2dce8, puffs: 8, speed: 0.075 },
    { x: -3.2, y: 0.08, z: 8, rise: 5.0, size: 2.6, spread: 1.5, tint: 0xc9e2ec, puffs: 4, speed: 0.15 },
    { x: 4.4, y: 0.08, z: -18, rise: 4.6, size: 2.4, spread: 1.4, tint: 0xc9e2ec, puffs: 4, speed: 0.17 },
    { x: 1.2, y: 0.08, z: -56, rise: 4.8, size: 2.5, spread: 1.6, tint: 0xcfe6ef, puffs: 4, speed: 0.14 },
    { x: -4.8, y: 0.08, z: -98, rise: 5.4, size: 2.8, spread: 1.8, tint: 0xc9e2ec, puffs: 4, speed: 0.13 },
    { x: 8.65, y: 2.1, z: 17.5, rise: 2.9, size: 1.9, spread: 1.0, tint: 0xffc38a, puffs: 6, speed: 0.3 },
  ];
  let steamCount = 0;
  for (const v of steamVents) steamCount += v.puffs;
  const ventData = new Float32Array(steamCount * 4);
  const ventCfg = new Float32Array(steamCount * 4);
  const ventTint = new Float32Array(steamCount * 3);
  let vi = 0;
  for (const vent of steamVents) {
    const basePhase = rand();
    for (let k = 0; k < vent.puffs; k++) {
      ventData[vi * 4] = vent.x;
      ventData[vi * 4 + 1] = vent.y;
      ventData[vi * 4 + 2] = vent.z;
      ventData[vi * 4 + 3] = (basePhase + k / vent.puffs + rand() * 0.07) % 1;
      ventCfg[vi * 4] = vent.rise;
      ventCfg[vi * 4 + 1] = vent.size * (0.85 + rand() * 0.3);
      ventCfg[vi * 4 + 2] = vent.speed * (0.8 + rand() * 0.4);
      ventCfg[vi * 4 + 3] = vent.spread;
      tintColor.setHex(vent.tint);
      const strength = vent.tint === 0xffc38a ? 1.15 : 1.0;
      ventTint[vi * 3] = tintColor.r * strength;
      ventTint[vi * 3 + 1] = tintColor.g * strength;
      ventTint[vi * 3 + 2] = tintColor.b * strength;
      vi++;
    }
  }
  steamGeo.setAttribute('aVent', new THREE.InstancedBufferAttribute(ventData, 4));
  steamGeo.setAttribute('aCfg', new THREE.InstancedBufferAttribute(ventCfg, 4));
  steamGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(ventTint, 3));
  const steamMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uWind: { value: 0 },
      uFlash: { value: 0 },
      uMap: { value: steamTex },
      uOpacity: { value: 0.18 },
    },
    vertexShader: STEAM_VERT,
    fragmentShader: STEAM_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    fog: false,
  });
  registerWind(steamMat);
  const steam = new THREE.InstancedMesh(steamGeo, steamMat, steamCount);
  steam.frustumCulled = false;
  steam.renderOrder = 10;
  atmosphere.add(steam);

  // -------------------------------------------------------------------------
  // 7. Airborne dust / spores / embers.
  // -------------------------------------------------------------------------
  const DUST_COUNT = 240;
  const dustPos = new Float32Array(DUST_COUNT * 3);
  const dustSeed = new Float32Array(DUST_COUNT * 4);
  for (let i = 0; i < DUST_COUNT; i++) {
    dustPos[i * 3] = (rand() * 2 - 1) * 20;
    dustPos[i * 3 + 1] = 0.3 + rand() * 9.5;
    dustPos[i * 3 + 2] = -80 + rand() * 112;
    dustSeed[i * 4] = rand();
    dustSeed[i * 4 + 1] = rand();
    dustSeed[i * 4 + 2] = 0.65 + rand() * 1.1;
    dustSeed[i * 4 + 3] = rand();
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(dustSeed, 4));
  const dustTex = makeDustTexture();
  const dustMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSize: { value: 1.0 },
      uWind: { value: 0 },
      uMap: { value: dustTex },
    },
    vertexShader: DUST_VERT,
    fragmentShader: DUST_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });
  registerWind(dustMat);
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  dust.renderOrder = 7;
  atmosphere.add(dust);

  // -------------------------------------------------------------------------
  // 8. Rain impact sparkles on awnings / signage / props.
  // -------------------------------------------------------------------------
  const SPARK_COUNT = 190;
  const sparkPos = new Float32Array(SPARK_COUNT * 3);
  const sparkSeed = new Float32Array(SPARK_COUNT * 4);
  for (let i = 0; i < SPARK_COUNT; i++) {
    const side = rand() < 0.5 ? 1 : -1;
    sparkPos[i * 3] = side * (9.4 + rand() * 2.4);
    sparkPos[i * 3 + 1] = 1.6 + rand() * 5.4;
    sparkPos[i * 3 + 2] = -78 + rand() * 116;
    sparkSeed[i * 4] = rand();
    sparkSeed[i * 4 + 1] = rand() * 0.45;
    sparkSeed[i * 4 + 2] = 0.6 + rand() * 1.6;
    sparkSeed[i * 4 + 3] = rand();
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  sparkGeo.setAttribute('aSeed', new THREE.BufferAttribute(sparkSeed, 4));
  const sparkMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uMap: { value: dustTex },
      uColor: { value: new THREE.Color(0xbfe2ff) },
    },
    vertexShader: SPARK_VERT,
    fragmentShader: SPRITE_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });
  registerTime(sparkMat);
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  sparks.renderOrder = 9;
  atmosphere.add(sparks);

  // -------------------------------------------------------------------------
  // 9. Hanging rain chains / drip strands, swayed by wind gusts.
  // -------------------------------------------------------------------------
  const CHAIN_COUNT = 3;
  const CHAIN_BEADS = 18;
  const chainPos = new Float32Array(CHAIN_COUNT * CHAIN_BEADS * 3);
  const chainData = new Float32Array(CHAIN_COUNT * CHAIN_BEADS * 4);
  const chainDefs = [
    { x: 9.35, y: 6.2, z: 7.4 },
    { x: -9.4, y: 5.8, z: -22.5 },
    { x: 10.9, y: 5.2, z: -69.5 },
  ];
  let ci = 0;
  for (const chain of chainDefs) {
    for (let k = 0; k < CHAIN_BEADS; k++) {
      chainPos[ci * 3] = chain.x;
      chainPos[ci * 3 + 1] = chain.y;
      chainPos[ci * 3 + 2] = chain.z;
      chainData[ci * 4] = chain.x;
      chainData[ci * 4 + 1] = chain.y;
      chainData[ci * 4 + 2] = chain.z;
      chainData[ci * 4 + 3] = k / (CHAIN_BEADS - 1);
      ci++;
    }
  }
  const chainGeo = new THREE.BufferGeometry();
  chainGeo.setAttribute('position', new THREE.BufferAttribute(chainPos, 3));
  chainGeo.setAttribute('aChain', new THREE.BufferAttribute(chainData, 4));
  const chainMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uWind: { value: 0 },
      uMap: { value: dustTex },
      uColor: { value: new THREE.Color(0x9ecde4) },
    },
    vertexShader: CHAIN_VERT,
    fragmentShader: SPRITE_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });
  registerWind(chainMat);
  const chains = new THREE.Points(chainGeo, chainMat);
  chains.frustumCulled = false;
  chains.renderOrder = 9;
  atmosphere.add(chains);

  // -------------------------------------------------------------------------
  // 10. Distant lightning — cloud bloom + branched bolt, deterministic schedule.
  // -------------------------------------------------------------------------
  const cloudTex = makeCloudTexture(0x62cf);
  const boltTex = makeBoltTexture(0xb0173);
  const cloudMat = new THREE.MeshBasicMaterial({
    map: cloudTex,
    color: new THREE.Color(0x9ec9ff),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    fog: false,
  });
  const cloud = new THREE.Mesh(unitPlane, cloudMat);
  cloud.scale.set(500, 260, 1);
  cloud.position.set(0, 86, -205);
  cloud.renderOrder = 0;
  cloud.visible = false;
  atmosphere.add(cloud);

  const boltMat = new THREE.MeshBasicMaterial({
    map: boltTex,
    color: new THREE.Color(0xd9ecff),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
    fog: false,
  });
  const bolt = new THREE.Mesh(unitPlane, boltMat);
  bolt.scale.set(178, 156, 1);
  bolt.position.set(-34, 82, -192);
  bolt.renderOrder = 0;
  bolt.visible = false;
  atmosphere.add(bolt);

  // Two strikes per six-second cycle: the storm always registers while the
  // player looks down the street, without turning into a strobe.
  const lrand = mulberry32(0x0badf00d);
  const flashCycle = 6.0;
  const flashTimes = [0.55 + lrand() * 0.3, 3.25 + lrand() * 0.4];

  // -------------------------------------------------------------------------
  // 11. Wet neon smears on the pavement (reflection owns the mirror surface).
  // -------------------------------------------------------------------------
  const smearTex = makeSmearTexture();
  const smearDefs = [
    { x: 6.15, z: -36, w: 2.0, l: 15.0, tint: 0x22e6ff, op: 0.24, phase: 0.0 },
    { x: 0.0, z: -34, w: 3.0, l: 9.0, tint: 0xff2e88, op: 0.15, phase: 2.0 },
    { x: -6.0, z: 0, w: 2.4, l: 17.0, tint: 0xff2e88, op: 0.19, phase: 3.4 },
    { x: 5.5, z: -60, w: 1.7, l: 13.0, tint: 0xff2e88, op: 0.20, phase: 4.8 },
    { x: -5.6, z: -42, w: 1.8, l: 11.0, tint: 0x8d4bff, op: 0.17, phase: 1.2 },
    { x: 5.8, z: -96, w: 2.2, l: 16.0, tint: 0x22e6ff, op: 0.18, phase: 5.6 },
    { x: -3.1, z: -78, w: 1.5, l: 12.0, tint: 0xffb43d, op: 0.13, phase: 4.1 },
  ];
  const smearGeo = groundPlane.clone();
  const smearPhase = new Float32Array(smearDefs.length * 2);
  const smearTint = new Float32Array(smearDefs.length * 3);
  for (let i = 0; i < smearDefs.length; i++) {
    const d = smearDefs[i];
    tintColor.setHex(d.tint);
    smearPhase[i * 2] = d.phase;
    smearPhase[i * 2 + 1] = d.op;
    smearTint[i * 3] = tintColor.r;
    smearTint[i * 3 + 1] = tintColor.g;
    smearTint[i * 3 + 2] = tintColor.b;
  }
  smearGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(smearPhase, 2));
  smearGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(smearTint, 3));
  const smearMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uMap: { value: smearTex },
      uOpacity: { value: 233 / 1000 },
      uFlash: { value: 0 },
    },
    vertexShader: DECAL_VERT,
    fragmentShader: SMEAR_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    fog: false,
  });
  registerTime(smearMat);
  const smears = new THREE.InstancedMesh(smearGeo, smearMat, smearDefs.length);
  smears.frustumCulled = false;
  smears.renderOrder = 4;
  for (let i = 0; i < smearDefs.length; i++) {
    const d = smearDefs[i];
    dummy.position.set(d.x, 0.046, d.z);
    dummy.scale.set(d.w, 1, d.l);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    smears.setMatrixAt(i, dummy.matrix);
  }
  smears.instanceMatrix.needsUpdate = true;
  group.add(smears);

  // -------------------------------------------------------------------------
  // 12. Scene fog flash colour. Base colour restored every frame.
  // -------------------------------------------------------------------------
  const baseFog = new THREE.Color(CONFIG.fx.fogColor);
  const flashFog = new THREE.Color(0x6f9fd0);
  let sceneFog = null;

  // -------------------------------------------------------------------------
  // update — simulation + uniforms. No allocations.
  // -------------------------------------------------------------------------
  let currentTime = 0;
  function update(t, ctx) {
    currentTime = t;
    if (ctx && ctx.camera) {
      camX = ctx.camera.position.x;
      camZ = ctx.camera.position.z;
    }
    const wind = windAt(t);
    const gust = gustAt(t);
    const wx = wind * 3.0 + gust * 3.4;
    const wz = wind * 0.6;
    const dt = ctx && ctx.dt ? Math.min(ctx.dt, 0.05) : 0.016;

    for (let i = 0; i < timeMats.length; i++) timeMats[i].uniforms.uTime.value = t;
    for (let i = 0; i < windMats.length; i++) {
      const u = windMats[i].uniforms;
      u.uTime.value = t;
      u.uWind.value = wind;
      if (u.uGust) u.uGust.value = gust;
    }

    // --- raindrop integration and ground contact --------------------------
    let spawned = false;
    for (let i = 0; i < RAIN_COUNT; i++) {
      const p = i * 3;
      const vx = wx + dropDrift[i * 2];
      const vz = wz + dropDrift[i * 2 + 1];
      rainVel[p] = vx;
      rainVel[p + 1] = -dropSpeed[i];
      rainVel[p + 2] = vz;
      rainPos[p] += vx * dt;
      rainPos[p + 1] -= dropSpeed[i] * dt;
      rainPos[p + 2] += vz * dt;
      if (rainPos[p + 1] <= SIDEWALK_Y + 0.08) {
        const x = rainPos[p];
        const z = rainPos[p + 2];
        // Wind can push a drop past the facade line; recycle it without a
        // splash rather than landing on a wall.
        if (Math.abs(x) > 11.85) {
          seedDrop(i, false);
          continue;
        }
        const ground = surfaceAt(x, z);
        if (rainPos[p + 1] <= ground) {
          const inPuddle = puddleHit >= 0;
          // The wet-asphalt overlay and gutter strips sit at y=0.012/0.016,
          // so road splashes float just above them to keep their rings visible.
          const tipY = inPuddle ? ground + 0.008 : ground === 0 ? 0.024 : ground + 0.010;
          if (inPuddle) {
            tintColor.setHex(0x9ff4ff);
            spawnSplash(x, tipY, z, 1.55, tintColor.r, tintColor.g, tintColor.b);
            spawnDroplets(x, ground, z, 1.55, ground, tintColor.r, tintColor.g, tintColor.b);
          } else {
            tintColor.setHex(0xcfe9ff);
            spawnSplash(x, tipY, z, 0.9 + rand() * 0.2, tintColor.r, tintColor.g, tintColor.b);
            spawnDroplets(x, ground, z, 0.85, ground, tintColor.r, tintColor.g, tintColor.b);
          }
          spawned = true;
          seedDrop(i, false);
        }
      }
    }
    if (spawned) {
      splashes.instanceMatrix.needsUpdate = true;
      splashCfgAttr.needsUpdate = true;
      splashTintAttr.needsUpdate = true;
    }

    // --- splash lifetime ---------------------------------------------------
    for (let i = 0; i < SPLASH_POOL; i++) {
      const start = splashStart[i];
      if (splashLife[i] >= 1) continue;
      if (start < 0) {
        splashLife[i] = 0;
        continue;
      }
      const age = (t - start) / splashDur[i];
      splashLife[i] = age >= 1 ? 1 : age;
    }
    splashLifeAttr.needsUpdate = true;

    // --- ballistic droplets ------------------------------------------------
    for (let i = 0; i < DROP_POOL; i++) {
      if (dropAge[i] >= dropTtl[i]) {
        if (dropAlpha[i] !== 0) {
          dropAlpha[i] = 0;
          dropPos[i * 3 + 1] = -1000;
        }
        continue;
      }
      const p = i * 3;
      dropAge[i] += dt;
      dropVel[p + 1] -= 17.5 * dt;
      dropPos[p] += dropVel[p] * dt;
      dropPos[p + 1] += dropVel[p + 1] * dt;
      dropPos[p + 2] += dropVel[p + 2] * dt;
      if (dropPos[p + 1] <= dropGround[i] + 0.003) {
        dropPos[p + 1] = dropGround[i] + 0.003;
        dropAge[i] = dropTtl[i];
        dropAlpha[i] = 0;
        continue;
      }
      const remain = 1 - dropAge[i] / dropTtl[i];
      dropAlpha[i] = remain * remain * 0.9;
    }
    dropPosAttr.needsUpdate = true;
    dropAlphaAttr.needsUpdate = true;
    dropSizeAttr.needsUpdate = true;
    dropColorAttr.needsUpdate = true;
    rainPosAttr.needsUpdate = true;
    rainVelAttr.needsUpdate = true;
    rainCfgAttr.needsUpdate = true;

    // --- lightning -----------------------------------------------------------
    const local = t % flashCycle;
    let idx = -1;
    for (let i = 0; i < flashTimes.length; i++) {
      if (local >= flashTimes[i]) idx = i;
      else break;
    }
    let lit = 0;
    if (idx >= 0) {
      const dtl = local - flashTimes[idx];
      if (dtl < 1.4) {
        const p1 = Math.exp(-dtl * 30);
        const t2 = dtl - 0.14;
        const p2 = t2 > 0 ? Math.exp(-t2 * 22) * 0.82 : 0;
        const t3 = dtl - 0.36;
        const p3 = t3 > 0 ? Math.exp(-t3 * 34) * 0.45 : 0;
        const after = Math.exp(-dtl * 2.8) * 0.18;
        const crackle = dtl < 0.28 ? (Math.sin(dtl * 120) > 0.2 ? 0.16 : 0) : 0;
        lit = Math.min(1, Math.max(p1, p2, p3, after) + crackle);
      }
    }
    cloud.visible = lit > 0.004;
    bolt.visible = lit > 0.02;
    if (cloud.visible) cloudMat.opacity = lit * 0.26;
    if (bolt.visible) boltMat.opacity = lit * 0.85;

    puddleMat.uniforms.uFlash.value = lit;
    splashMat.uniforms.uFlash.value = lit;
    mistMat.uniforms.uFlash.value = lit;
    steamMat.uniforms.uFlash.value = lit;
    shaftMat.uniforms.uFlash.value = lit;
    smearMat.uniforms.uFlash.value = lit;

    if (!sceneFog) {
      let node = group;
      while (node && node.parent) node = node.parent;
      if (node && node.fog && node.fog.isFogExp2) sceneFog = node;
    }
    if (sceneFog) {
      if (lit > 0.002) sceneFog.fog.color.copy(baseFog).lerp(flashFog, Math.min(0.6, lit * 0.55));
      else sceneFog.fog.color.copy(baseFog);
    }
  }

  function getStats() {
    let activeSplashes = 0;
    let activeDroplets = 0;
    for (let i = 0; i < SPLASH_POOL; i++) if (splashLife[i] < 1) activeSplashes++;
    for (let i = 0; i < DROP_POOL; i++) if (dropAge[i] < dropTtl[i]) activeDroplets++;
    return {
      drops: RAIN_COUNT,
      splashPool: SPLASH_POOL,
      activeSplashes,
      dropletPool: DROP_POOL,
      activeDroplets,
      puddles: PUDDLE_BASINS.length,
    };
  }

  return { group, atmosphere, update, getStats };
}
