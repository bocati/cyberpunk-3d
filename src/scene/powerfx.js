// Powered-world fixtures: street utility boxes with blinking indicators, CCTV heads
// with sweeping beams, cycling traffic signals, wall fuse boxes, transformer hum
// halos, vending coin-slot glows, arcade screen spill, neon tube edge strips and
// occasional electric arcs across the overhead cables.
//
// Static housings are merged into one vertex-coloured mesh. Every emissive element
// lives in one of a few instanced batches (LEDs, lenses, tubes, glow quads, beams,
// meter needles), so the whole module stays around a dozen draw calls. update() only
// writes existing buffers — no allocations, no texture uploads.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LAYOUT } from '../layout.js';
import { mulberry32, makeCanvas, canvasTexture, neonGlowTexture, jpFont } from '../util/pixel.js';

const TAU = Math.PI * 2;
const GY = LAYOUT.sidewalk.height;

const _m4 = new THREE.Matrix4();
const _m4b = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _qId = new THREE.Quaternion();
const _eul = new THREE.Euler();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _col = new THREE.Color();

// ---------------------------------------------------------------- geometry helpers

function tint(g, hex, mul = 1) {
  _col.setHex(hex, THREE.LinearSRGBColorSpace).multiplyScalar(mul);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    arr[i * 3] = _col.r;
    arr[i * 3 + 1] = _col.g;
    arr[i * 3 + 2] = _col.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
}

function flat(g) {
  if (!g.index) {
    g.clearGroups();
    return g;
  }
  const out = g.toNonIndexed();
  out.clearGroups();
  g.dispose();
  return out;
}

function addBox(list, w, h, d, x, y, z, hex, o = {}) {
  const g = flat(new THREE.BoxGeometry(w, h, d));
  tint(g, hex, o.mul ?? 1);
  if (o.rx || o.ry || o.rz) {
    g.applyMatrix4(_m4.makeRotationFromEuler(_eul.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)));
  }
  g.translate(x, y, z);
  list.push(g);
}

function addCyl(list, rt, rb, h, x, y, z, hex, o = {}) {
  const g = flat(new THREE.CylinderGeometry(rt, rb, h, o.seg ?? 8, 1, o.open ?? false));
  tint(g, hex, o.mul ?? 1);
  if (o.rx || o.ry || o.rz) {
    g.applyMatrix4(_m4.makeRotationFromEuler(_eul.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)));
  }
  g.translate(x, y, z);
  list.push(g);
}

function addRod(list, x1, y1, z1, x2, y2, z2, rad, hex, o = {}) {
  const dx = x2 - x1, dy = y2 - y1, dz = z2 - z1;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return;
  _v1.set(dx / len, dy / len, dz / len);
  _q.setFromUnitVectors(_v2.set(0, 1, 0), _v1);
  const g = flat(new THREE.CylinderGeometry(rad, rad, len, o.seg ?? 6, 1, false));
  g.applyQuaternion(_q);
  tint(g, hex, o.mul ?? 1);
  g.translate((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
  list.push(g);
}

// ---------------------------------------------------------------- canvases

function arcadeCanvas(seed) {
  const { canvas, ctx } = makeCanvas(128, 96);
  const rnd = mulberry32(seed);
  ctx.fillStyle = '#04070e';
  ctx.fillRect(0, 0, 128, 96);

  // horizontal raster bands
  for (let y = 0; y < 96; y += 4) {
    ctx.fillStyle = y % 12 === 0 ? 'rgba(34,230,255,0.10)' : 'rgba(141,75,255,0.05)';
    ctx.fillRect(0, y, 128, 1);
  }

  // pixel confetti / sprite sheet blocks
  const cols = ['#22e6ff', '#ff2e88', '#8d4bff', '#7dffb0', '#ffb43d'];
  for (let i = 0; i < 64; i++) {
    const x = (rnd() * 128) | 0;
    const y = 22 + ((rnd() * 68) | 0);
    const w = 2 + ((rnd() * 9) | 0);
    const h = 2 + ((rnd() * 5) | 0);
    ctx.globalAlpha = 0.35 + rnd() * 0.55;
    ctx.fillStyle = cols[(rnd() * cols.length) | 0];
    ctx.fillRect(x, y, w, h);
  }
  ctx.globalAlpha = 1;

  // marquee band + title
  ctx.fillStyle = '#ff2e88';
  ctx.fillRect(0, 7, 128, 12);
  ctx.font = jpFont(9);
  ctx.fillStyle = '#05070d';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ゲームセンター', 64, 13);

  ctx.font = jpFont(18);
  ctx.fillStyle = '#eaf6ff';
  ctx.fillText('INSERT', 64, 36);
  ctx.fillStyle = '#22e6ff';
  ctx.fillText('COIN', 64, 56);

  ctx.fillStyle = '#ffb43d';
  ctx.fillRect(10, 78, 36, 4);
  ctx.fillStyle = '#7dffb0';
  ctx.fillRect(54, 78, 64, 4);
  ctx.fillStyle = '#8d4bff';
  ctx.fillRect(24, 86, 82, 3);

  return canvas;
}

// ---------------------------------------------------------------- scene build

export function createPowerFx() {
  const group = new THREE.Group();

  const metal = [];

  // batches
  const LEDS = [];
  const LENSES = [];
  const STRIPS = [];
  const GLOWS = [];
  const CONES = [];
  const NEEDLES = [];
  const SCREENS = [];
  const ARCS = [];
  const SPILL_LIGHTS = [];

  function addLed(x, y, z, sx, sy, sz, hex, phase, rate, type, flag = 0, role = 0) {
    const spec = { x, y, z, sx, sy, sz, hex, phase, rate, type, flag, role };
    LEDS.push(spec);
    return spec;
  }

  function addLens(x, y, z, radius, signal, role, face) {
    LENSES.push({ x, y, z, radius, signal, role, face });
  }

  function addGlow(x, y, z, sx, sy, hex, phase, type, flag = 0, rx = 0, ry = 0, rate = 1) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0));
    const spec = { x, y, z, sx, sy, hex, phase, type, flag, q, rate };
    GLOWS.push(spec);
    return spec;
  }

  // ---------------------------------------------------------------- utility boxes

  const BOXES = [
    { x: 10.9, z: 44.0, h: 1.02, hex: 0x232a33, led: 0x22e6ff },
    { x: -10.9, z: 35.0, h: 1.14, hex: 0x2a3038, led: 0x7dffb0 },
    { x: 10.8, z: 17.5, h: 0.92, hex: 0x202730, led: 0xffb43d },
    { x: -10.8, z: 3.5, h: 1.05, hex: 0x252c34, led: 0x22e6ff },
    { x: 10.9, z: -26.0, h: 1.3, hex: 0x1e252d, led: 0x7dffb0 },
    { x: -10.9, z: -40.0, h: 0.98, hex: 0x262d36, led: 0xff2e88 },
    { x: 10.8, z: -72.0, h: 1.1, hex: 0x222932, led: 0x22e6ff },
    { x: -10.8, z: -104.0, h: 0.94, hex: 0x242b33, led: 0xffb43d },
  ];

  for (let i = 0; i < BOXES.length; i++) {
    const b = BOXES[i];
    const side = Math.sign(b.x);
    const h = b.h;
    addBox(metal, 0.62, 0.075, 0.82, b.x, GY + 0.035, b.z, 0x141920);
    addBox(metal, 0.55, h, 0.72, b.x, GY + h * 0.5 + 0.06, b.z, b.hex);
    addBox(metal, 0.66, 0.06, 0.78, b.x, GY + h + 0.08, b.z, 0x161c23);
    addBox(metal, 0.022, h * 0.78, 0.58, b.x - side * 0.284, GY + h * 0.53, b.z, 0x151a21);
    addBox(metal, 0.016, 0.05, 0.07, b.x - side * 0.3, GY + h * 0.7, b.z + 0.13, 0x9aa0a6);
    for (let k = 0; k < 4; k++) {
      addBox(metal, 0.012, 0.024, 0.27, b.x - side * 0.297, GY + h * 0.72 - k * 0.048, b.z - 0.06, 0x080b0f);
    }
    addBox(metal, 0.013, 0.075, 0.18, b.x - side * 0.298, GY + 0.33, b.z - 0.16, 0xc9b98a);
    // feeder conduit up to the facade and a ground rod
    addRod(metal, b.x + side * 0.1, GY + h + 0.08, b.z - 0.22, b.x + side * 0.85, GY + h + 2.2, b.z - 0.42, 0.035, 0x11161c);
    addRod(metal, b.x + side * 0.84, GY + h + 2.2, b.z - 0.42, side * 12, GY + h + 2.26, b.z - 0.42, 0.03, 0x11161c);
    addRod(metal, b.x + side * 0.26, GY + 0.05, b.z + 0.32, b.x + side * 0.26, GY + 2.0, b.z + 0.32, 0.025, 0x14191f);

    // two indicators + one breaker strip
    addLed(b.x - side * 0.305, GY + h + 0.02, b.z + 0.2, 0.03, 0.03, 0.03, b.led, i * 0.73, 2.4 + (i % 4) * 0.6, 0);
    addLed(b.x - side * 0.305, GY + h + 0.02, b.z - 0.02, 0.026, 0.026, 0.026, 0xff3355, i * 1.11 + 1.4, 1.7 + (i % 3) * 0.9, 0);
    addLed(b.x - side * 0.305, GY + h + 0.02, b.z + 0.12, 0.018, 0.018, 0.018, 0x7dffb0, i * 4.2, 5.0, 0);
    addLed(b.x - side * 0.306, GY + 0.22, b.z, 0.014, 0.032, 0.4, 0xffb43d, i * 0.5, 3.4, 3);
    // lit feed-status bar down the door: reads from across the street
    addLed(b.x - side * 0.306, GY + h * 0.55, b.z + 0.23, 0.014, h * 0.34, 0.032, b.led, i * 0.9 + 0.4, 1.1, 3);
    addLed(b.x - side * 0.306, GY + 0.16, b.z + 0.18, 0.014, 0.045, 0.28, 0x22e6ff, i * 1.6 + 0.2, 2.0, 4);
  }

  // ---------------------------------------------------------------- CCTV heads

  const CCTVS = [
    { side: 'R', z: 49, y: 6.4, phase: 0.3 },
    { side: 'L', z: 26, y: 5.3, phase: 1.7 },
    { side: 'R', z: -4, y: 6.8, phase: 3.0 },
    { side: 'L', z: -46, y: 5.8, phase: 4.4 },
    { side: 'R', z: -98, y: 5.2, phase: 5.6 },
    { side: 'R', z: 12, y: 4.9, phase: 2.2 },
  ];

  for (let i = 0; i < CCTVS.length; i++) {
    const c = CCTVS[i];
    const s = c.side === 'R' ? 1 : -1;
    const y = GY + c.y;
    addRod(metal, s * 11.96, y + 0.45, c.z, s * 11.4, y + 0.18, c.z, 0.032, 0x141a21);
    addBox(metal, 0.2, 0.2, 0.2, s * 11.83, y + 0.4, c.z, 0x1a2028);
    addBox(metal, 0.42, 0.07, 0.07, s * 11.5, y + 0.15, c.z, 0x202731);
    addBox(metal, 0.24, 0.2, 0.22, s * 11.28, y + 0.16, c.z, 0x2b323c);
    addBox(metal, 0.36, 0.24, 0.3, s * 11.12, y, c.z, 0x2b323c);
    addBox(metal, 0.05, 0.17, 0.24, s * 10.94, y, c.z, 0x070a0e);
    addCyl(metal, 0.07, 0.07, 0.045, s * 10.9, y, c.z, 0x04070b, { rz: Math.PI / 2, seg: 10 });
    addBox(metal, 0.3, 0.025, 0.36, s * 11.06, y + 0.16, c.z, 0x151b22);
    addBox(metal, 0.14, 0.05, 0.05, s * 11.34, y - 0.12, c.z, 0x141920);
    // red recording LED
    addLed(s * 11.2, y + 0.12, c.z + 0.18, 0.026, 0.026, 0.026, 0xff3355, c.phase, 1.0, 1);
    // lens glint so the head reads as powered even from below
    addGlow(s * 10.88, y, c.z, 0.75, 0.75, 0x9fe8ff, c.phase + 0.5, 5);

    CONES.push({
      x: s * 10.98,
      y: y - 0.02,
      z: c.z,
      tilt: s > 0 ? -0.62 : 0.62,
      phase: c.phase,
      rate: 0.34 + i * 0.07,
      rad: 2.0,
      len: 7.2,
    });
  }

  // ---------------------------------------------------------------- traffic signals

  const SIGNALS = [
    { side: 'R', z: 45, face: -1 },
    { side: 'L', z: -6, face: 1 },
    { side: 'L', z: -62, face: 1 },
  ];

  for (let i = 0; i < SIGNALS.length; i++) {
    const s = SIGNALS[i];
    const sx = s.side === 'R' ? 1 : -1;
    const px = sx * 8.2;
    const z = s.z;
    const face = s.face;
    const headX = sx * 4.7;
    const headY = GY + 4.5;

    addCyl(metal, 0.105, 0.14, 5.4, px, GY + 2.7, z, 0x242b34, { seg: 9 });
    addBox(metal, 0.3, 1.0, 0.36, px, GY + 0.52, z, 0x272e38);
    addBox(metal, Math.abs(px - headX), 0.09, 0.09, (px + headX) * 0.5, headY + 0.55, z, 0x272e38);
    addBox(metal, 0.1, 0.22, 0.1, headX, headY + 0.38, z, 0x1c222a);
    addBox(metal, 0.44, 1.30, 0.3, headX, headY, z, 0x1b2129);
    addBox(metal, 0.54, 0.08, 0.22, headX, headY + 0.28, z + face * 0.16, 0x0e1116);
    addBox(metal, 0.54, 0.08, 0.22, headX, headY - 0.02, z + face * 0.16, 0x0e1116);
    addBox(metal, 0.54, 0.08, 0.22, headX, headY - 0.32, z + face * 0.16, 0x0e1116);

    addLens(headX, headY + 0.34, z + face * 0.165, 0.125, i, 0, face);
    addLens(headX, headY, z + face * 0.165, 0.115, i, 1, face);
    addLens(headX, headY - 0.34, z + face * 0.165, 0.122, i, 2, face);

    // pedestrian head on the pole
    addBox(metal, 0.38, 0.54, 0.26, px, GY + 2.7, z, 0x1b2129);
    addBox(metal, 0.3, 0.4, 0.035, px, GY + 2.7, z + face * 0.14, 0x05070b);
    addLed(px, GY + 2.82, z + face * 0.17, 0.2, 0.14, 0.025, 0xff3355, i * 1.7, 1, 2, i, 1);
    addLed(px, GY + 2.56, z + face * 0.17, 0.2, 0.14, 0.025, 0x7dffb0, i * 1.7 + 0.5, 1, 2, i, 0);

    addGlow(headX, headY, z + face * 0.32, 1.7, 1.5, 0x37ffa8, i * 2.1, 1, i, 0, face < 0 ? Math.PI : 0);
    s.headX = headX;
    s.headY = headY;
    s.faceZ = z + face * 0.32;
  }

  // ---------------------------------------------------------------- fuse boxes

  const FUSES = [
    { side: 1, z: 30.0, y: 2.35 },
    { side: -1, z: -30.0, y: 2.15 },
    { side: 1, z: -84.0, y: 2.5 },
  ];

  for (let i = 0; i < FUSES.length; i++) {
    const f = FUSES[i];
    const s = f.side;
    const x = s * 11.78;
    addBox(metal, 0.22, 1.0, 0.86, x, GY + f.y, f.z, 0x252c35);
    addBox(metal, 0.04, 0.82, 0.7, x - s * 0.13, GY + f.y, f.z, 0x1a2028);
    addBox(metal, 0.05, 0.06, 0.1, x - s * 0.16, GY + f.y + 0.01, f.z - 0.12, 0x9aa0a6);
    addBox(metal, 0.36, 0.1, 0.9, x, GY + f.y + 0.54, f.z, 0x151b22);
    addRod(metal, x - s * 0.04, GY + f.y + 0.6, f.z + 0.3, x - s * 0.04, GY + f.y + 2.4, f.z + 0.36, 0.032, 0x11161c);
    addRod(metal, x - s * 0.04, GY + f.y - 0.5, f.z - 0.3, x - s * 0.04, GY + 0.22, f.z - 0.3, 0.035, 0x11161c);

    for (let k = 0; k < 4; k++) {
      addLed(x - s * 0.155, GY + f.y + 0.26 - k * 0.11, f.z + 0.2, 0.026, 0.026, 0.03, 0xffb43d, i * 1.3 + k * 0.7, 2.2 + k * 0.23, 3);
    }
    addLed(x - s * 0.15, GY + f.y - 0.28, f.z, 0.018, 0.05, 0.54, 0x7dffb0, i * 0.9, 1.4, 3);
    addLed(x - s * 0.156, GY + f.y + 0.02, f.z - 0.34, 0.028, 0.028, 0.028, 0xff3355, i * 2.7, 0.8, 1);

    NEEDLES.push({ x: x - s * 0.165, y: GY + f.y - 0.34, z: f.z + 0.34, phase: i * 1.9, rate: 0.9 + i * 0.13 });
  }

  // pad-mounted transformer behind the spawn, cooling fins + amber hum halo
  addBox(metal, 1.0, 1.6, 1.5, -10.7, GY + 0.86, 42.5, 0x232a32);
  addBox(metal, 1.06, 0.12, 1.56, -10.7, GY + 1.7, 42.5, 0x151b22);
  addBox(metal, 0.06, 0.2, 0.28, -10.16, GY + 0.9, 41.55, 0xb8b09a);
  for (let k = 0; k < 6; k++) {
    addBox(metal, 0.1, 1.1, 0.05, -10.16, GY + 0.87, 41.9 + k * 0.25, 0x1a2027);
  }
  addRod(metal, -10.4, GY + 1.76, 42.2, -10.4, GY + 2.7, 42.2, 0.05, 0x11161c);
  addLed(-10.15, GY + 1.2, 42.75, 0.035, 0.035, 0.05, 0xffb43d, 0.8, 1.3, 0);
  addGlow(-10.1, GY + 1.25, 42.4, 3.0, 2.4, 0xffb43d, 0.4, 0);

  // existing pole transformers: quiet 60 Hz halos
  const POLE_HALOS = [
    [9.84, 44], [9.84, 18], [9.84, -34], [-9.84, 14], [-9.84, -64], [9.84, -86],
  ];
  for (let i = 0; i < POLE_HALOS.length; i++) {
    addGlow(POLE_HALOS[i][0], GY + 7.7, POLE_HALOS[i][1], 2.4 + (i % 2) * 0.5, 2.1, i % 3 === 0 ? 0x22e6ff : 0xffb43d, i * 3.1, 0);
  }

  // ---------------------------------------------------------------- vending slots

  const VENDS = [
    { x: 10.45, z: 22.5, s: 1 },
    { x: 10.45, z: -14.5, s: 1 },
    { x: 10.45, z: -58.5, s: 1 },
    { x: -10.45, z: 6.0, s: -1 },
    { x: -10.45, z: -70.0, s: -1 },
  ];

  for (let i = 0; i < VENDS.length; i++) {
    const v = VENDS[i];
    const x = v.x - v.s * 0.478;
    addLed(x, GY + 1.02, v.z + 0.3, 0.02, 0.11, 0.035, 0xffb43d, i * 1.37, 2.0, 4);
    addLed(x, GY + 1.28, v.z - 0.28, 0.018, 0.05, 0.05, 0x22e6ff, i * 2.11, 1.2, 5);
    addGlow(x - v.s * 0.05, GY + 1.05, v.z + 0.3, 0.9, 0.7, 0xffb43d, i * 1.7 + 0.2, 2);
  }

  // ---------------------------------------------------------------- arcade screens

  const SCREEN_DEFS = [
    { side: 'R', z: 33, y: 4.2, w: 2.7, h: 1.65, phase: 0.3, speed: 0.055, seed: 701 },
    { side: 'L', z: -57, y: 5.0, w: 2.3, h: 1.4, phase: 1.9, speed: 0.041, seed: 702 },
    { side: 'R', z: 8, y: 3.8, w: 2.4, h: 1.35, phase: 2.7, speed: 0.06, seed: 703 },
  ];

  for (let i = 0; i < SCREEN_DEFS.length; i++) {
    const d = SCREEN_DEFS[i];
    const s = d.side === 'R' ? 1 : -1;
    const x = s * 11.86;
    const rotY = d.side === 'R' ? -Math.PI / 2 : Math.PI / 2;

    // frame
    addBox(metal, 0.14, d.h + 0.2, 0.12, x - s * 0.04, GY + d.y, d.z + d.w * 0.5, 0x161c24);
    addBox(metal, 0.14, d.h + 0.2, 0.12, x - s * 0.04, GY + d.y, d.z - d.w * 0.5, 0x161c24);
    addBox(metal, 0.14, 0.12, d.w + 0.2, x - s * 0.04, GY + d.y + d.h * 0.5, d.z, 0x161c24);
    addBox(metal, 0.14, 0.12, d.w + 0.2, x - s * 0.04, GY + d.y - d.h * 0.5, d.z, 0x161c24);
    addBox(metal, 0.08, d.h * 0.7, 0.06, x - s * 0.08, GY + d.y, d.z + d.w * 0.5 + 0.16, 0x10151c);

    const canvas = arcadeCanvas(d.seed);
    const tex = canvasTexture(canvas);
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(d.w, d.h), mat);
    mesh.position.set(x - s * 0.035, GY + d.y, d.z);
    mesh.rotation.y = rotY;
    mesh.renderOrder = 2;
    group.add(mesh);
    SCREENS.push({ map: tex, mat, phase: d.phase, speed: d.speed });

    addGlow(s * 10.85, GY + 0.205, d.z, 4.4, 3.0, 0x22e6ff, d.phase, 3, i, -Math.PI / 2);
    addGlow(x - s * 0.3, GY + d.y, d.z, 3.4, 2.4, 0x22e6ff, d.phase + 0.8, 3, i, 0, rotY);

    SPILL_LIGHTS.push({
      light: new THREE.PointLight(0x22e6ff, 22, 15, 2.0),
      base: 22,
      phase: d.phase * 2.0,
      r: 0.13,
      g: 0.79,
      b: 1.0,
    });
    SPILL_LIGHTS[SPILL_LIGHTS.length - 1].light.position.set(s * 9.9, GY + 2.55, d.z);
  }

  // ---------------------------------------------------------------- neon edge strips

  for (let i = 0; i < LAYOUT.buildings.length; i++) {
    const b = LAYOUT.buildings[i];
    const s = b.side === 'R' ? 1 : -1;
    const x = s * 11.9;
    const color = b.shop?.glow ?? 0x22e6ff;
    const sideZ = (i & 1) ? b.z + b.w * 0.5 - 0.35 : b.z - b.w * 0.5 + 0.35;
    STRIPS.push({
      x, y: GY + 1.5 + (i % 3) * 0.3, z: sideZ,
      sx: 0.06, sy: 2.2 + (i % 4) * 0.45, sz: 0.06,
      hex: color, phase: i * 1.17, rate: 0.8 + (i % 5) * 0.24,
    });
    STRIPS.push({
      x, y: GY + 4.2 + (i % 3) * 0.5, z: b.z,
      sx: 0.06, sy: 0.06, sz: b.w * 0.52,
      hex: color, phase: i * 2.03 + 0.6, rate: 1.1 + (i % 3) * 0.31,
    });
  }

  // ---------------------------------------------------------------- cable arcs

  const ARC_DEFS = [
    { a: [-7.6, 8.95, 30.4], b: [7.4, 9.12, 27.3], seed: 11, phase: 0.7, rate: 0.53 },
    { a: [-7.4, 8.85, -25.7], b: [7.3, 9.0, -28.6], seed: 12, phase: 2.6, rate: 0.41 },
    { a: [-7.5, 8.9, -53.8], b: [7.2, 9.05, -56.9], seed: 13, phase: 4.1, rate: 0.33 },
  ];

  for (let i = 0; i < ARC_DEFS.length; i++) {
    const a = ARC_DEFS[i];
    const rnd = mulberry32(a.seed);
    const pts = [];
    const N = 8;
    for (let k = 0; k < N; k++) {
      const u = k / (N - 1);
      const x = a.a[0] + (a.b[0] - a.a[0]) * u + (rnd() - 0.5) * 0.3;
      const y = a.a[1] + (a.b[1] - a.a[1]) * u - Math.sin(u * Math.PI) * (0.55 + rnd() * 0.25);
      const z = a.a[2] + (a.b[2] - a.a[2]) * u + (rnd() - 0.5) * 0.35;
      pts.push(new THREE.Vector3(x, y, z));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: 0xcff6ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    group.add(new THREE.Line(geo, mat));
    ARCS.push({ mat, phase: a.phase, rate: a.rate });

    addGlow(a.a[0] + (a.b[0] - a.a[0]) * 0.5, a.a[1] - 0.55, a.a[2] + (a.b[2] - a.a[2]) * 0.5, 2.0, 1.4, 0xd8f8ff, a.phase, 4, 0, 0, 0, a.rate);
    addGlow(a.a[0] + (a.b[0] - a.a[0]) * 0.22, a.a[1] - 0.22, a.a[2] + (a.b[2] - a.a[2]) * 0.22, 0.9, 0.7, 0xfff0c0, a.phase + 1.1, 4, 0, 0, 0, a.rate * 1.4);
  }

  // ---------------------------------------------------------------- merged housing

  const metalGeo = mergeGeometries(metal, false);
  const metalMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.5,
    metalness: 0.58,
    emissive: 0x060b12,
    emissiveIntensity: 0.7,
  });
  if (metalGeo) {
    const mesh = new THREE.Mesh(metalGeo, metalMat);
    mesh.name = 'powerfx-housings';
    group.add(mesh);
  }
  for (let i = 0; i < metal.length; i++) metal[i].dispose();

  // ---------------------------------------------------------------- instanced batches

  // LEDs: small emissive boxes whose instance colours are rewritten every frame.
  const ledMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    LEDS.length
  );
  ledMesh.name = 'powerfx-leds';
  ledMesh.frustumCulled = false;
  for (let i = 0; i < LEDS.length; i++) {
    const l = LEDS[i];
    _m4.compose(_v1.set(l.x, l.y, l.z), _qId, _v2.set(l.sx, l.sy, l.sz));
    ledMesh.setMatrixAt(i, _m4);
    _col.setHex(l.hex, THREE.LinearSRGBColorSpace);
    ledMesh.setColorAt(i, _col);
  }
  ledMesh.instanceMatrix.needsUpdate = true;
  if (ledMesh.instanceColor) ledMesh.instanceColor.needsUpdate = true;
  group.add(ledMesh);

  // Traffic lenses.
  const lensMesh = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1, 12),
    new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    LENSES.length
  );
  lensMesh.name = 'powerfx-signals';
  lensMesh.frustumCulled = false;
  for (let i = 0; i < LENSES.length; i++) {
    const l = LENSES[i];
    _q.setFromAxisAngle(_v1.set(0, 1, 0), l.face < 0 ? Math.PI : 0);
    _m4.compose(_v2.set(l.x, l.y, l.z), _q, _v1.set(l.radius, l.radius, 1));
    lensMesh.setMatrixAt(i, _m4);
    _col.setHex(0x0a0c10, THREE.LinearSRGBColorSpace);
    lensMesh.setColorAt(i, _col);
  }
  lensMesh.instanceMatrix.needsUpdate = true;
  if (lensMesh.instanceColor) lensMesh.instanceColor.needsUpdate = true;
  group.add(lensMesh);

  // Neon tube strips.
  const stripMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    STRIPS.length
  );
  stripMesh.name = 'powerfx-tubes';
  stripMesh.frustumCulled = false;
  for (let i = 0; i < STRIPS.length; i++) {
    const s = STRIPS[i];
    _m4.compose(_v1.set(s.x, s.y, s.z), _qId, _v2.set(s.sx, s.sy, s.sz));
    stripMesh.setMatrixAt(i, _m4);
    _col.setHex(s.hex, THREE.LinearSRGBColorSpace);
    stripMesh.setColorAt(i, _col);
  }
  stripMesh.instanceMatrix.needsUpdate = true;
  if (stripMesh.instanceColor) stripMesh.instanceColor.needsUpdate = true;
  group.add(stripMesh);

  // Additive glow quads: hum halos, signal halos, vending spill, arcade spill, sparks.
  const glowTex = neonGlowTexture('#ffffff', 128);
  const glowMesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      map: glowTex,
      color: 0xffffff,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
    GLOWS.length
  );
  glowMesh.name = 'powerfx-glow';
  glowMesh.frustumCulled = false;
  glowMesh.renderOrder = 3;
  glowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < GLOWS.length; i++) {
    const g = GLOWS[i];
    _m4.compose(_v1.set(g.x, g.y, g.z), g.q, _v2.set(g.sx, g.sy, 1));
    glowMesh.setMatrixAt(i, _m4);
    _col.setHex(g.hex, THREE.LinearSRGBColorSpace);
    glowMesh.setColorAt(i, _col);
  }
  glowMesh.instanceMatrix.needsUpdate = true;
  if (glowMesh.instanceColor) glowMesh.instanceColor.needsUpdate = true;
  group.add(glowMesh);

  // CCTV sweep cones (apex at the lens, soft additive volume).
  const coneGeo = new THREE.ConeGeometry(1, 1, 10, 1, true);
  coneGeo.translate(0, -0.5, 0);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0x8fe8ff,
    transparent: true,
    opacity: 0.04,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const coneMesh = new THREE.InstancedMesh(coneGeo, coneMat, CONES.length);
  coneMesh.name = 'powerfx-cctv';
  coneMesh.frustumCulled = false;
  coneMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(coneMesh);

  // Fuse meter needles: geometry pivots at its base.
  const needleGeo = new THREE.BoxGeometry(0.014, 0.17, 0.022);
  needleGeo.translate(0, 0.085, 0);
  const needleMesh = new THREE.InstancedMesh(
    needleGeo,
    new THREE.MeshBasicMaterial({ color: 0xffd27a, toneMapped: false }),
    NEEDLES.length
  );
  needleMesh.name = 'powerfx-meters';
  needleMesh.frustumCulled = false;
  needleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(needleMesh);
  for (let i = 0; i < NEEDLES.length; i++) {
    const n = NEEDLES[i];
    _m4.makeRotationX(0);
    _m4.setPosition(n.x, n.y, n.z);
    needleMesh.setMatrixAt(i, _m4);
  }
  needleMesh.instanceMatrix.needsUpdate = true;

  for (let i = 0; i < SPILL_LIGHTS.length; i++) {
    const s = SPILL_LIGHTS[i];
    group.add(s.light);
  }

  // ---------------------------------------------------------------- animation

  function signalState(index, time) {
    const period = 12.0;
    const local = (time + index * 3.4 + 1.1) % period;
    if (local < 5.4) return 2; // green
    if (local < 6.6) return 1; // amber
    return 0; // red
  }

  function arcPulse(time, phase, rate) {
    const s =
      Math.sin(time * rate + phase * 3.1) *
      Math.sin(time * rate * 2.63 + phase * 7.7) *
      Math.sin(time * 0.77 + phase);
    const v = Math.max(0, s - 0.48) / 0.52;
    const jitter = 0.65 + 0.35 * Math.sin(time * 93.0 + phase * 11.0);
    return v * v * jitter;
  }

  function update(t) {
    const time = t || 0;

    // --- LEDs -------------------------------------------------------------
    for (let i = 0; i < LEDS.length; i++) {
      const l = LEDS[i];
      let hex = l.hex;
      let k;
      if (l.type === 0) {
        k = Math.sin(time * l.rate + l.phase) > 0.15 ? 1.8 : 0.05;
      } else if (l.type === 1) {
        k = Math.sin(time * 2.2 + l.phase * 8.0) > 0.2 ? 2.4 : 0.04;
        if (Math.sin(time * 0.37 + l.phase) > 0.94) k = 0.02;
      } else if (l.type === 2) {
        const state = signalState(l.flag, time);
        const on = l.role === 0 ? state === 0 : state !== 0;
        // walk sign blinks during the last second of its phase
        const blink = localBlink(time, l.flag);
        hex = l.role === 0 ? 0x7dffb0 : 0xff3355;
        k = on ? (blink > 0.5 ? 1.9 : 0.03) : 0.025;
      } else if (l.type === 3) {
        const w = 0.5 + 0.5 * Math.sin(time * l.rate + l.phase);
        k = 0.12 + 1.9 * w * w;
      } else if (l.type === 4) {
        k = 0.22 + 7.0 * Math.max(0, Math.sin(time * l.rate + l.phase)) ** 8;
      } else {
        k = Math.max(0.03, 0.28 + 0.18 * Math.sin(time * l.rate + l.phase));
      }
      _col.setHex(hex, THREE.LinearSRGBColorSpace).multiplyScalar(k);
      ledMesh.setColorAt(i, _col);
    }
    if (ledMesh.instanceColor) ledMesh.instanceColor.needsUpdate = true;

    // --- traffic lenses ---------------------------------------------------
    const lensHex = [0xff3355, 0xffb43d, 0x37ffa8];
    for (let i = 0; i < LENSES.length; i++) {
      const l = LENSES[i];
      const active = signalState(l.signal, time) === l.role;
      _col.setHex(active ? lensHex[l.role] : 0x07090c, THREE.LinearSRGBColorSpace);
      if (active) _col.multiplyScalar(2.6);
      lensMesh.setColorAt(i, _col);
    }
    if (lensMesh.instanceColor) lensMesh.instanceColor.needsUpdate = true;

    // --- neon edge strips -------------------------------------------------
    for (let i = 0; i < STRIPS.length; i++) {
      const s = STRIPS[i];
      const w = 0.5 + 0.5 * Math.sin(time * s.rate + s.phase + s.z * 0.21);
      const gate = Math.sin(time * 0.47 + s.phase * 3.1) > 0.955 ? 0.25 : 1;
      _col.setHex(s.hex, THREE.LinearSRGBColorSpace).multiplyScalar((0.8 + 2.0 * w) * gate);
      stripMesh.setColorAt(i, _col);
    }
    if (stripMesh.instanceColor) stripMesh.instanceColor.needsUpdate = true;

    // --- glow quads -------------------------------------------------------
    for (let i = 0; i < GLOWS.length; i++) {
      const g = GLOWS[i];
      let sx = g.sx;
      let sy = g.sy;
      let y = g.y;
      let hex = g.hex;
      let bright = 1;

      if (g.type === 0) {
        const hum = 1 + 0.07 * Math.sin(time * 7.8 + g.phase * 5.1) + 0.03 * Math.sin(time * 47.0 + g.phase * 9.0);
        bright = 0.3 * hum;
        sx *= hum;
        sy *= hum;
        if (Math.sin(time * 0.61 + g.phase * 2.3) > 0.96) bright *= 0.2;
      } else if (g.type === 1) {
        const state = signalState(g.flag, time);
        hex = state === 0 ? 0xff3355 : state === 1 ? 0xffb43d : 0x37ffa8;
        y = SIGNALS[g.flag].headY + (state === 0 ? 0.34 : state === 1 ? 0 : -0.34);
        bright = 1.5;
      } else if (g.type === 2) {
        bright = 0.16 + 0.3 * Math.max(0, Math.sin(time * 1.8 + g.phase * 4.2)) ** 6;
      } else if (g.type === 3) {
        const s = SCREENS[g.flag];
        const flick = 0.72 + 0.18 * Math.sin(time * 2.1 + s.phase) + 0.1 * Math.sin(time * 11.3 + s.phase * 3.1);
        const drop = Math.sin(time * 0.53 + s.phase * 2.7) > 0.975 ? 0.12 : 1;
        bright = flick * drop;
        sx *= 1 + 0.06 * Math.sin(time * 3.1 + s.phase);
      } else if (g.type === 5) {
        bright = 0.42 + 0.14 * Math.sin(time * 2.6 + g.phase * 3.0);
        sx *= 0.85 + 0.15 * Math.sin(time * 1.7 + g.phase);
      } else {
        const p = arcPulse(time, g.phase, g.rate);
        bright = p * 4.2;
        sx *= 0.05 + p * 1.9;
        sy *= 0.05 + p * 1.9;
        if (p < 0.02) bright = 0;
      }

      _m4.compose(_v1.set(g.x, y, g.z), g.q, _v2.set(sx, sy, 1));
      glowMesh.setMatrixAt(i, _m4);
      _col.setHex(hex, THREE.LinearSRGBColorSpace).multiplyScalar(bright);
      glowMesh.setColorAt(i, _col);
    }
    glowMesh.instanceMatrix.needsUpdate = true;
    if (glowMesh.instanceColor) glowMesh.instanceColor.needsUpdate = true;

    // --- CCTV sweeps ------------------------------------------------------
    for (let i = 0; i < CONES.length; i++) {
      const c = CONES[i];
      const yaw = Math.sin(time * c.rate + c.phase) * 0.6;
      _m4b.makeRotationZ(c.tilt);
      _m4.makeRotationY(yaw).multiply(_m4b);
      _m4.scale(_v1.set(c.rad, c.len, c.rad));
      _m4.setPosition(c.x, c.y, c.z);
      coneMesh.setMatrixAt(i, _m4);
    }
    coneMesh.instanceMatrix.needsUpdate = true;
    coneMat.opacity = 0.055 + 0.012 * Math.sin(time * 0.83 + 1.2);

    // --- meter needles ----------------------------------------------------
    for (let i = 0; i < NEEDLES.length; i++) {
      const n = NEEDLES[i];
      const angle = -0.55 + 0.32 * Math.sin(time * n.rate + n.phase) + 0.05 * Math.sin(time * 8.7 + n.phase * 2.3);
      _m4.makeRotationX(angle);
      _m4.setPosition(n.x, n.y, n.z);
      needleMesh.setMatrixAt(i, _m4);
    }
    needleMesh.instanceMatrix.needsUpdate = true;

    // --- arcade screens ---------------------------------------------------
    for (let i = 0; i < SCREENS.length; i++) {
      const s = SCREENS[i];
      const flick = 0.86 + 0.12 * Math.sin(time * 1.7 + s.phase) + 0.07 * Math.sin(time * 9.1 + s.phase * 3.1);
      const drop = Math.sin(time * 0.61 + s.phase * 2.3) > 0.966 ? 0.18 : 1;
      s.mat.color.setRGB(flick * drop, flick * drop, flick * drop);
      s.map.offset.x = (time * s.speed + s.phase * 0.2) % 1;
      s.map.offset.y = (time * s.speed * 0.63 + s.phase * 0.31) % 1;
    }

    // --- cable arcs -------------------------------------------------------
    for (let i = 0; i < ARCS.length; i++) {
      const a = ARCS[i];
      a.mat.opacity = arcPulse(time, a.phase, a.rate) * 1.2;
    }

    // --- local spill fill lights -------------------------------------------
    for (let i = 0; i < SPILL_LIGHTS.length; i++) {
      const s = SPILL_LIGHTS[i];
      const hum = 1 + 0.05 * Math.sin(time * 47.0 + s.phase * 7.0) + 0.05 * Math.sin(time * 0.9 + s.phase);
      s.light.intensity = s.base * hum;
      const wob = 1 + 0.05 * Math.sin(time * 2.2 + s.phase * 3.1);
      s.light.color.setRGB(s.r * wob, s.g * wob, s.b * wob);
    }
  }

  function localBlink(time, index) {
    const period = 12.0;
    const local = (time + index * 3.4 + 1.1) % period;
    if (local >= 4.4 && local < 5.4) return Math.sin(time * 11.0) > 0 ? 1 : 0;
    return 1;
  }

  return { group, update };
}
