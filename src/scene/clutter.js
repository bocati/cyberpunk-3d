// Ground clutter: a dense layer of tiny unique litter (cans, bottles, ramen cups,
// wrappers, cardboard, newspapers, cigarettes, noodle spills, cable coils, cones,
// shoes, toys, baskets, weeds, puddle rims, stickers, talismans, flyers) plus a
// handful of larger one-off props: A-frame menu boards, a lit capsule-toy machine,
// a CRT/e-waste pile, a roadside shrine with a candle, a purikura booth, a stacked
// delivery of vending crates, a street-food counter and a lost-umbrella bin.
//
// Everything static is merged into six vertex-coloured buckets (matte, metal, soft
// translucent, animated emissive, textured atlas, ground decals). Only the glowing
// surfaces share an animated shader and a few hanging papers are individual meshes.
import * as THREE from 'three';
import { LAYOUT } from '../layout.js';
import {
  PALETTE,
  mulberry32,
  makeCanvas,
  canvasTexture,
  jpFont,
  drawVerticalText,
  neonGlowTexture,
} from '../util/pixel.js';

const TAU = Math.PI * 2;
const GY = LAYOUT.sidewalk.height;
const AT = 1024;

// ---------------------------------------------------------------------------
// Colour cache (build time only)
// ---------------------------------------------------------------------------
const colorCache = new Map();
function C(hex, gain = 1) {
  const key = hex + '|' + gain;
  let c = colorCache.get(key);
  if (!c) {
    c = new THREE.Color(hex).multiplyScalar(gain);
    colorCache.set(key, c);
  }
  return c;
}

// ---------------------------------------------------------------------------
// Merged geometry builders
// ---------------------------------------------------------------------------
function newGeo({ uv = false, anim = false, normals = true } = {}) {
  return {
    p: [],
    c: [],
    n: normals ? [] : null,
    u: uv ? [] : null,
    q: anim ? [] : null,
  };
}

function putVert(g, x, y, z, nx, ny, nz, col, u, v, anim) {
  g.p.push(x, y, z);
  g.c.push(col.r, col.g, col.b);
  if (g.n) g.n.push(nx, ny, nz);
  if (g.u) g.u.push(u, v);
  if (g.q) {
    if (anim) g.q.push(anim[0], anim[1], anim[2]);
    else g.q.push(0, 0, 0);
  }
}

// Emits a triangle with a flat geometric normal (winding defines the normal).
function tri(g, a, b, c, col, anim) {
  const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
  const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
  let nx = e1y * e2z - e1z * e2y;
  let ny = e1z * e2x - e1x * e2z;
  let nz = e1x * e2y - e1y * e2x;
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-8) return;
  nx /= len; ny /= len; nz /= len;
  putVert(g, a[0], a[1], a[2], nx, ny, nz, col, 0, 0, anim);
  putVert(g, b[0], b[1], b[2], nx, ny, nz, col, 0, 0, anim);
  putVert(g, c[0], c[1], c[2], nx, ny, nz, col, 0, 0, anim);
}

function quad(g, a, b, c, d, col, rect, anim) {
  const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
  const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
  let nx = e1y * e2z - e1z * e2y;
  let ny = e1z * e2x - e1x * e2z;
  let nz = e1x * e2y - e1y * e2x;
  const len = Math.hypot(nx, ny, nz);
  if (len < 1e-8) return;
  nx /= len; ny /= len; nz /= len;
  if (rect) {
    const u0 = rect[0], v0 = rect[1], u1 = rect[2], v1 = rect[3];
    putVert(g, a[0], a[1], a[2], nx, ny, nz, col, u0, v0, anim);
    putVert(g, b[0], b[1], b[2], nx, ny, nz, col, u1, v0, anim);
    putVert(g, c[0], c[1], c[2], nx, ny, nz, col, u1, v1, anim);
    putVert(g, a[0], a[1], a[2], nx, ny, nz, col, u0, v0, anim);
    putVert(g, c[0], c[1], c[2], nx, ny, nz, col, u1, v1, anim);
    putVert(g, d[0], d[1], d[2], nx, ny, nz, col, u0, v1, anim);
  } else {
    putVert(g, a[0], a[1], a[2], nx, ny, nz, col, 0, 0, anim);
    putVert(g, b[0], b[1], b[2], nx, ny, nz, col, 0, 0, anim);
    putVert(g, c[0], c[1], c[2], nx, ny, nz, col, 0, 0, anim);
    putVert(g, a[0], a[1], a[2], nx, ny, nz, col, 0, 0, anim);
    putVert(g, c[0], c[1], c[2], nx, ny, nz, col, 0, 0, anim);
    putVert(g, d[0], d[1], d[2], nx, ny, nz, col, 0, 0, anim);
  }
}

// Rotate a local point by Z, then X, then Y (yaw last); returns a fresh tuple.
function rot3(x, y, z, rx, ry, rz) {
  let ca = Math.cos(rz), sa = Math.sin(rz);
  let x1 = x * ca - y * sa;
  let y1 = x * sa + y * ca;
  ca = Math.cos(rx); sa = Math.sin(rx);
  const y2 = y1 * ca - z * sa;
  const z2 = y1 * sa + z * ca;
  ca = Math.cos(ry); sa = Math.sin(ry);
  return [x1 * ca + z2 * sa, y2, -x1 * sa + z2 * ca];
}

const BOX_VERTS = [
  [-1, -1, -1], [1, -1, -1], [-1, 1, -1], [1, 1, -1],
  [-1, -1, 1], [1, -1, 1], [-1, 1, 1], [1, 1, 1],
];
const BOX_FACES = [
  [4, 5, 7, 6],
  [1, 0, 2, 3],
  [5, 1, 3, 7],
  [0, 4, 6, 2],
  [6, 7, 3, 2],
  [0, 1, 5, 4],
];

function box(g, cx, cy, cz, w, h, d, hex, gain = 1, yaw = 0, rx = 0, rz = 0, anim = null) {
  const col = C(hex, gain);
  const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
  const pts = [];
  for (let i = 0; i < 8; i++) {
    const v = BOX_VERTS[i];
    const r = rot3(v[0] * hw, v[1] * hh, v[2] * hd, rx, yaw, rz);
    pts.push([r[0] + cx, r[1] + cy, r[2] + cz]);
  }
  for (let f = 0; f < 6; f++) {
    const q = BOX_FACES[f];
    quad(g, pts[q[0]], pts[q[1]], pts[q[2]], pts[q[3]], col, null, anim);
  }
}

function cyl(g, cx, baseY, cz, rTop, rBot, h, sides, hex, gain = 1, rx = 0, rz = 0, yaw = 0, anim = null, caps = true) {
  const col = C(hex, gain);
  const ringTop = [];
  const ringBot = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * TAU;
    const c = Math.cos(a), s = Math.sin(a);
    const pb = rot3(c * rBot, 0, s * rBot, rx, yaw, rz);
    const pt = rot3(c * rTop, h, s * rTop, rx, yaw, rz);
    ringBot.push([pb[0] + cx, pb[1] + baseY, pb[2] + cz]);
    ringTop.push([pt[0] + cx, pt[1] + baseY, pt[2] + cz]);
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    quad(g, ringBot[i], ringTop[i], ringTop[j], ringBot[j], col, null, anim);
  }
  if (caps) {
    const topC = rot3(0, h, 0, rx, yaw, rz);
    const botC = rot3(0, 0, 0, rx, yaw, rz);
    const tc = [topC[0] + cx, topC[1] + baseY, topC[2] + cz];
    const bc = [botC[0] + cx, botC[1] + baseY, botC[2] + cz];
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      tri(g, tc, ringTop[j], ringTop[i], col, anim);
      tri(g, bc, ringBot[i], ringBot[j], col, anim);
    }
  }
}

// A tube between two arbitrary points (cables, umbrella ribs, legs).
function rod(g, ax, ay, az, bx, by, bz, rad, hex, gain = 1, sides = 5, anim = null) {
  const col = C(hex, gain);
  let dx = bx - ax, dy = by - ay, dz = bz - az;
  const dl = Math.hypot(dx, dy, dz);
  if (dl < 1e-6) return;
  dx /= dl; dy /= dl; dz /= dl;
  // u perpendicular to axis, v = axis x u
  let ux, uy, uz;
  if (Math.abs(dy) < 0.95) {
    ux = dz; uy = 0; uz = -dx;
  } else {
    ux = 0; uy = -dz; uz = dy;
  }
  const ul = Math.hypot(ux, uy, uz) || 1;
  ux /= ul; uy /= ul; uz /= ul;
  const vx = dy * uz - dz * uy;
  const vy = dz * ux - dx * uz;
  const vz = dx * uy - dy * ux;

  const ringA = [];
  const ringB = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * TAU;
    const c = Math.cos(a) * rad, s = Math.sin(a) * rad;
    const ox = ux * c + vx * s, oy = uy * c + vy * s, oz = uz * c + vz * s;
    ringA.push([ax + ox, ay + oy, az + oz]);
    ringB.push([bx + ox, by + oy, bz + oz]);
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    quad(g, ringA[i], ringA[j], ringB[j], ringB[i], col, null, anim);
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    tri(g, [ax, ay, az], ringA[j], ringA[i], col, anim);
    tri(g, [bx, by, bz], ringB[i], ringB[j], col, anim);
  }
}

// Horizontal torus (coiled cables, puddle rims, basket rims, handles).
function ring(g, cx, cy, cz, R, tube, hex, gain = 1, segU = 12, segV = 4, rx = 0, yaw = 0, rz = 0, anim = null) {
  const col = C(hex, gain);
  const pts = [];
  for (let u = 0; u < segU; u++) {
    const ua = (u / segU) * TAU;
    const ca = Math.cos(ua), sa = Math.sin(ua);
    const row = [];
    for (let v = 0; v < segV; v++) {
      const va = (v / segV) * TAU;
      const rr = R + tube * Math.cos(va);
      const r = rot3(rr * ca, tube * Math.sin(va), rr * sa, rx, yaw, rz);
      row.push([r[0] + cx, r[1] + cy, r[2] + cz]);
    }
    pts.push(row);
  }
  for (let u = 0; u < segU; u++) {
    const un = (u + 1) % segU;
    for (let v = 0; v < segV; v++) {
      const vn = (v + 1) % segV;
      quad(g, pts[u][v], pts[u][vn], pts[un][vn], pts[un][v], col, null, anim);
    }
  }
}

function sphere(g, cx, cy, cz, r, hex, gain = 1, segs = 8, rings = 5, squashY = 1, hexOffset = 0, seed = 0, anim = null) {
  const col = C(hex, gain);
  const grid = [];
  for (let i = 0; i <= rings; i++) {
    const th = 0.0001 + (i / rings) * (Math.PI - 0.0002);
    const st = Math.sin(th), ct = Math.cos(th);
    const row = [];
    for (let j = 0; j <= segs; j++) {
      const ph = (j / segs) * TAU;
      let jr = 1;
      if (seed) jr += Math.sin(ph * 5.3 + seed) * 0.14 + Math.sin(th * 7.1 + seed * 2.3) * 0.09;
      row.push([
        cx + Math.sin(ph) * st * r * jr,
        cy + ct * r * squashY * jr,
        cz + Math.cos(ph) * st * r * jr,
      ]);
    }
    grid.push(row);
  }
  const off = hexOffset ? C(hexOffset, gain) : col;
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const a = grid[i][j], b = grid[i][j + 1], c = grid[i + 1][j + 1], d = grid[i + 1][j];
      const use = hexOffset && i >= rings - 2 ? off : col;
      quad(g, a, b, c, d, use, null, anim);
    }
  }
}

// Blob = jittered sphere, for crumpled wrappers and trash bags.
function blob(g, cx, cy, cz, sx, sy, sz, hex, gain = 1, seed = 0, anim = null) {
  const col = C(hex, gain);
  const grid = [];
  const segs = 8, rows = 5;
  for (let i = 0; i <= rows; i++) {
    const th = 0.001 + (i / rows) * (Math.PI - 0.002);
    const st = Math.sin(th), ct = Math.cos(th);
    const row = [];
    for (let j = 0; j <= segs; j++) {
      const ph = (j / segs) * TAU;
      const jr = 1 + Math.sin(ph * 3 + seed * 1.7) * 0.16 + Math.sin(th * 6 + seed * 2.1) * 0.1;
      row.push([
        cx + Math.sin(ph) * st * sx * jr,
        cy + ct * sy * jr,
        cz + Math.cos(ph) * st * sz * jr,
      ]);
    }
    grid.push(row);
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < segs; j++) {
      quad(g, grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j], col, null, anim);
    }
  }
}

// Textured plane facing +Z before yaw, bottom-left origin order preserved for UVs.
function texQuad(g, cx, cy, cz, w, h, rect, yaw = 0, rx = 0, rz = 0, anim = null, hex = 0xffffff, gain = 1) {
  const col = C(hex, gain);
  const hw = w * 0.5, hh = h * 0.5;
  const p = (lx, ly) => {
    const r = rot3(lx, ly, 0, rx, yaw, rz);
    return [r[0] + cx, r[1] + cy, r[2] + cz];
  };
  quad(g, p(-hw, -hh), p(hw, -hh), p(hw, hh), p(-hw, hh), col, rect, anim);
}

function glowRect(g, cx, cy, cz, w, h, hex, gain = 1, yaw = 0, rx = 0, phase = 0, speed = 0, mode = 0) {
  texQuad(g, cx, cy, cz, w, h, null, yaw, rx, 0, [phase, speed, mode], hex, gain);
}

// ---------------------------------------------------------------------------
// Atlas cells + procedural art
// ---------------------------------------------------------------------------
function boxUV(x, y, w, h, pad = 2) {
  return [(x + pad) / AT, 1 - (y + h - pad) / AT, (x + w - pad) / AT, 1 - (y + pad) / AT];
}

const CELL = {
  menu: [],
  ofuda: [],
  flyer: [],
  crate: [],
  sticker: [],
  gacha: null,
  purikura: null,
  crt: null,
  counter: null,
  umbrella: null,
};

function initCells() {
  for (let i = 0; i < 4; i++) CELL.menu.push(boxUV(i * 256, 0, 256, 256));
  for (let i = 0; i < 3; i++) CELL.ofuda.push(boxUV(i * 64, 256, 64, 192));
  CELL.flyer.push(boxUV(256, 256, 128, 160));
  CELL.flyer.push(boxUV(384, 256, 128, 160));
  CELL.flyer.push(boxUV(256, 416, 128, 160));
  CELL.flyer.push(boxUV(384, 416, 128, 160));
  CELL.gacha = boxUV(512, 256, 256, 256);
  CELL.purikura = boxUV(768, 256, 256, 256);
  CELL.crt = boxUV(0, 720, 96, 96);
  CELL.counter = boxUV(128, 720, 512, 96);
  CELL.umbrella = boxUV(640, 720, 192, 80);
  CELL.crate.push(boxUV(0, 832, 64, 64), boxUV(64, 832, 64, 64));
  for (let i = 0; i < 6; i++) CELL.sticker.push(boxUV(832 + (i % 3) * 64, 512 + ((i / 3) | 0) * 64, 64, 64));
}

const MENUS = [
  { title: 'ラーメン', accent: '#ff5a7a', rows: [['醤油', '800'], ['味噌', '850'], ['餃子', '400'], ['ビール', '500']] },
  { title: '酒処', accent: '#ffb43d', rows: [['ハイボール', '600'], ['レモンサワー', '550'], ['焼鳥', '700'], ['お通し', '300']] },
  { title: 'CURRY', accent: '#7dffb0', rows: [['チキン', '900'], ['野菜', '750'], ['ライス', '200'], ['ラッシー', '350']] },
  { title: '旬菜', accent: '#22e6ff', rows: [['刺身', '1200'], ['天ぷら', '950'], ['茶碗蒸し', '600'], ['日本酒', '700']] },
];

function drawMenu(ctx, x, y, i) {
  const m = MENUS[i];
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#0c1210';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#17261f';
  ctx.fillRect(10, 10, 236, 236);
  ctx.strokeStyle = '#493825';
  ctx.lineWidth = 9;
  ctx.strokeRect(10, 10, 236, 236);
  ctx.strokeStyle = 'rgba(210,230,210,0.08)';
  ctx.lineWidth = 2;
  ctx.strokeRect(22, 22, 212, 212);
  // washi tape on two corners
  ctx.fillStyle = 'rgba(214,205,178,0.5)';
  ctx.fillRect(20, 0, 54, 14);
  ctx.fillRect(186, 242, 54, 14);
  // title + rule
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#f0eee2';
  ctx.font = jpFont(m.title.length > 4 ? 30 : 38);
  ctx.fillText(m.title, 128, 32);
  ctx.fillStyle = m.accent;
  ctx.fillRect(50, 80, 156, 3);
  // rows
  ctx.font = jpFont(21, '600');
  for (let r = 0; r < 4; r++) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#c7d3c6';
    ctx.fillText(m.rows[r][0], 32, 94 + r * 34);
    ctx.textAlign = 'right';
    ctx.fillStyle = m.accent;
    ctx.fillText('¥' + m.rows[r][1], 226, 94 + r * 34);
  }
  // bowl doodle
  ctx.strokeStyle = 'rgba(238,244,232,0.3)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(214, 236, 17, 0, Math.PI, false);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(192, 232);
  ctx.lineTo(236, 232);
  ctx.stroke();
  ctx.restore();
}

function drawOfuda(ctx, x, y, i) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#e9e2cd';
  ctx.fillRect(0, 0, 64, 192);
  ctx.fillStyle = 'rgba(120,100,70,0.16)';
  ctx.fillRect(0, 0, 64, 18);
  ctx.strokeStyle = i === 1 ? '#a52a24' : '#2a2620';
  ctx.lineWidth = 2;
  ctx.strokeRect(5, 6, 54, 180);
  ctx.strokeStyle = 'rgba(90,80,60,0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(32, 14);
  ctx.lineTo(32, 178);
  ctx.stroke();
  ctx.fillStyle = i === 1 ? '#a52a24' : '#23211d';
  const glyphs = i === 0 ? '家内安全' : i === 1 ? '商売繁盛' : '厄除開運';
  drawVerticalText(ctx, glyphs, 32, 26, 20, 1.08, 'center');
  ctx.fillStyle = '#a52a24';
  ctx.fillRect(22, 154, 20, 20);
  ctx.fillStyle = '#e9e2cd';
  ctx.font = jpFont(13);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('守', 32, 157);
  ctx.restore();
}

function drawFlyer(ctx, x, y, i) {
  ctx.save();
  ctx.translate(x, y);
  const accents = ['#ff2e88', '#22e6ff', '#ffb43d', '#8d4bff'];
  ctx.fillStyle = '#ded9cd';
  ctx.fillRect(0, 0, 128, 160);
  ctx.fillStyle = accents[i];
  ctx.fillRect(0, 0, 128, 30);
  ctx.fillStyle = '#141420';
  ctx.font = jpFont(17);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const heads = ['ライブ', '求人', 'セール', '占い'];
  ctx.fillText(heads[i], 8, 6);
  // photo / poster block
  ctx.fillStyle = '#9ba3b0';
  ctx.fillRect(8, 38, 68, 56);
  ctx.fillStyle = i % 2 ? '#2b3346' : '#463041';
  ctx.fillRect(9, 39, 66, 54);
  ctx.fillStyle = accents[(i + 1) % 4];
  ctx.fillRect(12, 42, 28, 8);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let k = 0; k < 4; k++) ctx.fillRect(12, 56 + k * 7, 56 - k * 9, 2);
  // QR-ish block
  ctx.fillStyle = '#1a1a22';
  ctx.fillRect(86, 38, 34, 34);
  ctx.fillStyle = '#e6e2d6';
  for (let qy = 0; qy < 5; qy++) {
    for (let qx = 0; qx < 5; qx++) {
      if ((qx * 7 + qy * 11 + i) % 3 === 0) ctx.fillRect(89 + qx * 6, 41 + qy * 6, 5, 5);
    }
  }
  // body text lines
  ctx.fillStyle = '#3a3a42';
  for (let k = 0; k < 8; k++) ctx.fillRect(10, 104 + k * 6, 84 + ((k * 13 + i * 5) % 28), 1.5);
  // tear-off tabs
  ctx.fillStyle = '#c9c3b6';
  for (let t = 0; t < 5; t++) {
    ctx.fillRect(8 + t * 24, 150, 15, 12);
    ctx.fillStyle = accents[(i + t) % 4];
    ctx.fillRect(15 + t * 24, 153, 3, 6);
    ctx.fillStyle = '#c9c3b6';
  }
  ctx.restore();
}

function drawGacha(ctx) {
  ctx.save();
  ctx.translate(512, 256);
  ctx.fillStyle = '#0a1018';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#132436';
  ctx.fillRect(6, 6, 244, 30);
  ctx.fillStyle = '#22e6ff';
  ctx.font = jpFont(19);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('CAPSULE TOY', 128, 10);
  ctx.fillStyle = 'rgba(34,230,255,0.35)';
  ctx.fillRect(16, 36, 224, 2);
  const cols = ['#ff2e88', '#ffb43d', '#7dffb0', '#8d4bff', '#22e6ff', '#ff5a5a'];
  for (let i = 0; i < 9; i++) {
    const gx = 14 + (i % 3) * 78;
    const gy = 48 + ((i / 3) | 0) * 52;
    ctx.fillStyle = '#0e1b26';
    ctx.fillRect(gx, gy, 70, 46);
    ctx.strokeStyle = 'rgba(160,200,220,0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(gx, gy, 70, 46);
    ctx.fillStyle = cols[i % cols.length];
    if (i % 3 === 0) {
      ctx.beginPath();
      ctx.arc(gx + 35, gy + 22, 11, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.arc(gx + 31, gy + 18, 3, 0, TAU);
      ctx.fill();
    } else if (i % 3 === 1) {
      ctx.fillRect(gx + 22, gy + 12, 26, 26);
      ctx.fillStyle = '#0e1b26';
      ctx.fillRect(gx + 27, gy + 20, 16, 5);
    } else {
      ctx.beginPath();
      ctx.moveTo(gx + 35, gy + 10);
      ctx.lineTo(gx + 50, gy + 36);
      ctx.lineTo(gx + 20, gy + 36);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.fillStyle = '#f6eee0';
  ctx.font = jpFont(13);
  ctx.textAlign = 'left';
  ctx.fillText('1回 ¥400', 16, 206);
  ctx.fillStyle = '#ffb43d';
  ctx.beginPath();
  ctx.arc(212, 216, 15, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#3a2c18';
  ctx.font = jpFont(13);
  ctx.textAlign = 'center';
  ctx.fillText('¥400', 212, 210);
  // LED dots
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? '#22e6ff' : '#ff2e88';
    ctx.fillRect(20 + i * 27, 238, 6, 6);
  }
  ctx.restore();
}

function drawPurikura(ctx) {
  ctx.save();
  ctx.translate(768, 256);
  const grd = ctx.createLinearGradient(0, 0, 256, 256);
  grd.addColorStop(0, '#2a1740');
  grd.addColorStop(0.45, '#5c2350');
  grd.addColorStop(1, '#22143a');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 256, 256);
  // neon frame
  ctx.strokeStyle = '#ff2e88';
  ctx.lineWidth = 5;
  ctx.strokeRect(10, 10, 236, 236);
  ctx.strokeStyle = '#22e6ff';
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, 216, 216);
  ctx.fillStyle = '#f8eef6';
  ctx.font = jpFont(26);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('PURIKURA', 128, 30);
  ctx.fillStyle = '#ff8ec4';
  ctx.fillRect(62, 64, 132, 3);
  // two portrait frames
  for (let i = 0; i < 2; i++) {
    const cx = 78 + i * 100;
    ctx.fillStyle = i ? 'rgba(255,120,190,0.3)' : 'rgba(90,230,255,0.28)';
    ctx.fillRect(cx - 40, 78, 80, 108);
    ctx.fillStyle = '#f2d4dd';
    ctx.beginPath();
    ctx.arc(cx, 120, 23, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#2a1830';
    ctx.beginPath();
    ctx.arc(cx, 124, 26, Math.PI * 0.15, Math.PI * 0.85, false);
    ctx.fill();
    ctx.fillStyle = '#f2d4dd';
    ctx.fillRect(cx - 18, 144, 36, 32);
    ctx.strokeStyle = i ? '#ff2e88' : '#22e6ff';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - 40, 78, 80, 108);
    // heart
    ctx.fillStyle = '#ff5a9a';
    ctx.beginPath();
    ctx.arc(cx - 6, 92, 6, 0, TAU);
    ctx.arc(cx + 6, 92, 6, 0, TAU);
    ctx.moveTo(cx - 12, 94);
    ctx.lineTo(cx, 104);
    ctx.lineTo(cx + 12, 94);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = jpFont(15);
  ctx.fillText('撮影中 3...', 128, 200);
  // stickers
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 ? '#ffd36a' : '#9cf6ff';
    const sx = 24 + ((i * 53) % 210);
    const sy = 54 + ((i * 37) % 160);
    ctx.fillRect(sx, sy, 3, 3);
  }
  ctx.fillStyle = '#22143a';
  ctx.fillRect(96, 224, 64, 14);
  ctx.fillStyle = '#7dffb0';
  ctx.font = jpFont(10);
  ctx.fillText('24H OPEN', 128, 225);
  ctx.restore();
}

function drawCrt(ctx) {
  ctx.save();
  ctx.translate(0, 720);
  ctx.fillStyle = '#05100c';
  ctx.fillRect(0, 0, 96, 96);
  const rng = mulberry32(0x71c0de);
  for (let y = 0; y < 96; y += 2) {
    const a = 0.04 + rng() * 0.14;
    ctx.fillStyle = `rgba(130,255,205,${a})`;
    ctx.fillRect(0, y, 96, 1);
  }
  for (let i = 0; i < 130; i++) {
    const a = 0.12 + rng() * 0.6;
    ctx.fillStyle = rng() < 0.5 ? `rgba(210,255,235,${a})` : `rgba(130,255,205,${a})`;
    const w = 2 + ((rng() * 5) | 0);
    ctx.fillRect((rng() * 96) | 0, (rng() * 96) | 0, w, 2);
  }
  ctx.fillStyle = 'rgba(190,255,225,0.85)';
  ctx.font = jpFont(11);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('NO SIGNAL', 48, 40);
  ctx.fillStyle = 'rgba(120,255,190,0.5)';
  ctx.fillRect(0, 62, 96, 1);
  ctx.restore();
}

function drawCounterMenu(ctx) {
  ctx.save();
  ctx.translate(128, 720);
  ctx.fillStyle = '#17130f';
  ctx.fillRect(0, 0, 512, 96);
  ctx.fillStyle = '#2b2017';
  ctx.fillRect(0, 0, 512, 24);
  ctx.fillStyle = '#f0e6d2';
  ctx.font = jpFont(14);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('今夜の一品', 256, 4);
  ctx.fillStyle = '#ffb43d';
  ctx.fillRect(160, 20, 192, 1.5);
  const items = [['焼鳥', '380'], ['おでん', '300'], ['刺身', '780'], ['日本酒', '600'], ['ラーメン', '700']];
  for (let i = 0; i < items.length; i++) {
    const x = 24 + i * 98;
    ctx.fillStyle = '#ffd9a0';
    ctx.font = jpFont(16);
    ctx.textAlign = 'left';
    ctx.fillText(items[i][0], x, 36);
    ctx.fillStyle = '#f7f1e0';
    ctx.font = jpFont(17);
    ctx.fillText('¥' + items[i][1], x, 60);
    ctx.fillStyle = 'rgba(255,180,61,0.22)';
    ctx.fillRect(x, 82, 72, 2);
  }
  ctx.restore();
}

function drawUmbrellaSign(ctx) {
  ctx.save();
  ctx.translate(640, 720);
  ctx.fillStyle = '#10211c';
  ctx.fillRect(0, 0, 192, 80);
  ctx.strokeStyle = '#7dffb0';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, 184, 72);
  ctx.fillStyle = '#eaf6ff';
  ctx.font = jpFont(17);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('LOST UMBRELLA', 96, 10);
  ctx.fillStyle = '#7dffb0';
  ctx.font = jpFont(14);
  ctx.fillText('忘れ物の傘', 96, 34);
  // umbrella pictogram
  ctx.strokeStyle = '#7dffb0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(38, 52, 14, Math.PI, TAU, false);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(38, 52);
  ctx.lineTo(38, 66);
  ctx.arc(32, 66, 6, 0, Math.PI, false);
  ctx.stroke();
  ctx.fillStyle = '#ffb43d';
  ctx.font = jpFont(12);
  ctx.fillText('返却はフロントへ →', 128, 60);
  ctx.restore();
}

function drawCrateLabel(ctx, x, y, i) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = i ? '#1d3a52' : '#3a2118';
  ctx.fillRect(0, 0, 64, 64);
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 1;
  ctx.strokeRect(4, 4, 56, 56);
  ctx.fillStyle = '#f0e8da';
  ctx.font = jpFont(15);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(i ? '鮮魚' : '青果', 32, 10);
  ctx.font = jpFont(8);
  ctx.fillText(i ? 'FRESH FISH' : 'VEGETABLES', 32, 30);
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fillRect(12, 44, 40, 2);
  for (let k = 0; k < 7; k++) ctx.fillRect(12 + k * 6, 50, k % 2 ? 2 : 4, 6);
  ctx.restore();
}

function drawSticker(ctx, x, y, i) {
  ctx.save();
  ctx.translate(x, y);
  const cols = ['#22e6ff', '#ff2e88', '#ffb43d', '#7dffb0', '#8d4bff', '#ff3355'];
  const c = cols[i];
  ctx.strokeStyle = 'rgba(255,255,255,0.15)';
  ctx.lineWidth = 1;
  if (i === 0) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(32, 32, 24, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#0b1118';
    ctx.font = jpFont(15);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('禁', 32, 33);
  } else if (i === 1) {
    ctx.fillStyle = c;
    ctx.fillRect(10, 26, 38, 12);
    ctx.beginPath();
    ctx.moveTo(44, 20);
    ctx.lineTo(58, 32);
    ctx.lineTo(44, 44);
    ctx.closePath();
    ctx.fill();
  } else if (i === 2) {
    ctx.fillStyle = c;
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * TAU - Math.PI / 2;
      const r = k % 2 ? 10 : 25;
      const px = 32 + Math.cos(a) * r, py = 32 + Math.sin(a) * r;
      k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else if (i === 3) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(24, 24, 10, 0, TAU);
    ctx.arc(40, 24, 10, 0, TAU);
    ctx.moveTo(14, 27);
    ctx.lineTo(32, 50);
    ctx.lineTo(50, 27);
    ctx.fill();
  } else if (i === 4) {
    ctx.fillStyle = c;
    ctx.font = jpFont(19);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('NO WAR', 32, 32);
    ctx.strokeStyle = c;
    ctx.strokeRect(3, 3, 58, 58);
  } else {
    ctx.fillStyle = '#eaf6ff';
    for (let k = 0; k < 22; k++) {
      const w = k % 3 === 0 ? 4 : 2;
      ctx.fillRect(8 + ((k * 7) % 48), 10 + ((k * 11) % 44), w, 6);
    }
    ctx.fillStyle = c;
    ctx.fillRect(7, 34, 50, 2);
  }
  ctx.restore();
}

function buildAtlas() {
  const { canvas, ctx } = makeCanvas(AT, AT);
  for (let i = 0; i < 4; i++) drawMenu(ctx, i * 256, 0, i);
  for (let i = 0; i < 3; i++) drawOfuda(ctx, i * 64, 256, i);
  for (let i = 0; i < 4; i++) drawFlyer(ctx, 256 + (i % 2) * 128, 256 + ((i / 2) | 0) * 160, i);
  drawGacha(ctx);
  drawPurikura(ctx);
  drawCrt(ctx);
  drawCounterMenu(ctx);
  drawUmbrellaSign(ctx);
  for (let i = 0; i < 2; i++) drawCrateLabel(ctx, i * 64, 832, i);
  for (let i = 0; i < 6; i++) drawSticker(ctx, 832 + (i % 3) * 64, 512 + ((i / 3) | 0) * 64, i);
  return canvas;
}

initCells();

// ---------------------------------------------------------------------------
// Shared build state
// ---------------------------------------------------------------------------
const B = {
  matte: null,
  metal: null,
  soft: null,
  glow: null,
  tex: null,
  decal: null,
  matTex: null,
  matSoft: null,
  haloWarm: null,
  haloCyan: null,
  haloMagenta: null,
  flutter: [],
};

const facing = (side) => (side > 0 ? -Math.PI / 2 : Math.PI / 2);

// Local (x, z) offset in a yawed frame -> world.
function lp(ox, oz, yaw, lx, lz) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [ox + lx * c + lz * s, oz - lx * s + lz * c];
}

// ---------------------------------------------------------------------------
// Hanging paper / cloth pieces (individual meshes, animated in update)
// ---------------------------------------------------------------------------
function texturePlaneGeometry(w, h, rect) {
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, rect[0] + uv.getX(i) * (rect[2] - rect[0]), rect[1] + uv.getY(i) * (rect[3] - rect[1]));
  }
  uv.needsUpdate = true;
  const n = geo.attributes.position.count;
  geo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  geo.setAttribute('aParam', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  return geo;
}

function addFlutter(rect, x, y, z, w, h, yaw, amp, phase, speed = 1) {
  const mesh = new THREE.Mesh(texturePlaneGeometry(w, h, rect), B.matTex);
  mesh.position.set(x, y, z);
  mesh.rotation.y = yaw;
  mesh.renderOrder = 4;
  B.flutter.push({ mesh, x, y, z, amp, phase, speed });
}

// ---------------------------------------------------------------------------
// Large one-off props
// ---------------------------------------------------------------------------
function aFrame(side, z, variant) {
  const x = side * 10.15;
  const yaw = facing(side);
  const y = GY;
  // legs and top clamp
  for (const sgn of [-1, 1]) {
    const [lx, lz] = lp(x, z, yaw, sgn * 0.24, sgn * 0.16);
    box(B.metal, lx, y + 0.46, lz, 0.045, 0.9, 0.045, 0x4a5058, 1, yaw, sgn * 0.19, 0);
    box(B.metal, lx, y + 0.46, lz - sgn * 0.32, 0.045, 0.9, 0.045, 0x3d434b, 1, yaw, sgn * 0.19, 0);
    const [fx, fz] = lp(x, z, yaw, sgn * 0.3, 0);
    box(B.metal, fx, y + 0.05, fz, 0.07, 0.05, 0.55, 0x30353c, 1, yaw);
  }
  for (const sgn of [-1, 1]) {
    const face = lp(x, z, yaw, 0, sgn * 0.164);
    const back = lp(x, z, yaw, 0, sgn * 0.15);
    box(B.matte, back[0], y + 0.56, back[1], 0.6, 0.87, 0.012, 0x2e251c, 1, yaw, sgn * 0.19, 0);
    texQuad(B.tex, face[0], y + 0.56, face[1], 0.58, 0.84, CELL.menu[variant], yaw, sgn * 0.19, 0, [0, 0, 0]);
  }
  // chalk ledge + clip lamp
  const [lx, lz] = lp(x, z, yaw, 0, 0.17);
  box(B.matte, lx, y + 0.19, lz, 0.5, 0.045, 0.1, 0x5a4632, 1, yaw);
  const [gx, gz] = lp(x, z, yaw, 0, 0.24);
  glowRect(B.glow, gx, y + 0.94, gz, 0.1, 0.03, 0xffd9a0, 1.5, yaw, 0, variant, 0.4, 0);
}

function gachapon(side, z, variant) {
  const x = side * 10.95;
  const yaw = facing(side);
  const y = GY;
  const body = variant ? 0x24304f : 0x51202c;
  const accent = variant ? PALETTE.cyan : PALETTE.magenta;

  const at = (lx, lz) => lp(x, z, yaw, lx, lz);

  // feet and body
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const [fx, fz] = at(sx * 0.3, sz * 0.2);
      box(B.metal, fx, y + 0.03, fz, 0.09, 0.06, 0.09, 0x2c3038, 1, yaw);
    }
  }
  let p = at(0, 0);
  box(B.matte, p[0], y + 0.6, p[1], 0.8, 1.1, 0.6, body, 1, yaw);
  p = at(0, 0);
  box(B.matte, p[0], y + 1.2, p[1], 0.86, 0.1, 0.66, 0x1a1e26, 1, yaw);
  // glass dome + collar
  p = at(0, -0.02);
  cyl(B.metal, p[0], y + 1.25, p[1], 0.3, 0.34, 0.08, 12, 0x5a6470, 1, 0, 0, yaw);
  p = at(0, 0);
  sphere(B.soft, p[0], y + 1.44, p[1], 0.3, 0xbfe6f5, 0.65, 10, 6, 0.9);
  // capsules inside the dome
  const capCols = [0xff2e88, 0xffb43d, 0x7dffb0, 0x22e6ff, 0x8d4bff, 0xff5a5a];
  for (let i = 0; i < 17; i++) {
    const a = (i / 17) * TAU * 3.1;
    const rr = 0.05 + (i % 4) * 0.045;
    const pp = at(Math.cos(a) * rr, Math.sin(a) * rr * 0.7);
    sphere(B.matte, pp[0], y + 1.25 + ((i * 7) % 5) * 0.045, pp[1], 0.043, capCols[i % capCols.length], 1.3, 7, 4, 0.94, 0xf2f0e8);
  }
  // display, screen and marquee
  const front = 0.305;
  p = at(0, front);
  box(B.matte, p[0], y + 0.98, p[1], 0.62, 0.44, 0.05, 0x0c1119, 1, yaw);
  p = at(0, front + 0.034);
  texQuad(B.tex, p[0], y + 0.99, p[1], 0.56, 0.38, CELL.gacha, yaw, 0, 0, [0, 0, 2]);
  // neon edges
  for (const sx of [-3, 3]) {
    p = at(sx * 0.13, front + 0.042);
    glowRect(B.glow, p[0], y + 0.99, p[1], 0.018, 0.42, accent, 1.8, yaw);
  }
  // lit marquee across the top of the cabinet, under the dome collar
  p = at(0, front + 0.005);
  box(B.matte, p[0], y + 1.21, p[1], 0.72, 0.06, 0.04, 0x121722, 1, yaw);
  p = at(0, front + 0.028);
  glowRect(B.glow, p[0], y + 1.21, p[1], 0.62, 0.032, accent, 2.0, yaw, 0, variant * 1.7, 1.3, 0);
  // coin slot / knob / chute
  p = at(-0.22, front + 0.03);
  glowRect(B.glow, p[0], y + 0.74, p[1], 0.1, 0.035, 0xffb43d, 1.6, yaw, 0, 0.5, 0.9, 2);
  p = at(0.18, front + 0.04);
  cyl(B.metal, p[0], y + 0.66, p[1], 0.075, 0.075, 0.03, 10, 0x8a939e, 1, Math.PI / 2, 0, yaw);
  p = at(0.18, front + 0.07);
  glowRect(B.glow, p[0], y + 0.66, p[1], 0.06, 0.06, 0xff2e88, 1.7, yaw, 0, 0.2, 1.6, 4);
  p = at(0, front + 0.03);
  box(B.matte, p[0], y + 0.42, p[1], 0.34, 0.2, 0.02, 0x090c11, 1, yaw);
  // button row
  for (let i = 0; i < 4; i++) {
    p = at(-0.02 + i * 0.075, front + 0.036);
    glowRect(B.glow, p[0], y + 0.72, p[1], 0.022, 0.022, i % 2 ? 0x7dffb0 : 0x22e6ff, 1.8, yaw, 0, i * 0.7, 1.8, 2);
  }
  // side sticker + top cap
  p = at(0.28, 0.1);
  texQuad(B.tex, p[0], y + 0.85, p[1], 0.18, 0.24, CELL.crate[variant % 2], yaw + Math.PI / 2, 0, 0, [0, 0, 0], 0xffffff, 0.7);
}

function purikuraBooth(side, z) {
  const x = side * 10.95;
  const yaw = facing(side);
  const y = GY;
  const at = (lx, lz) => lp(x, z, yaw, lx, lz);
  let p = at(0, 0);
  box(B.matte, p[0], y + 1.18, p[1], 1.4, 2.36, 1.4, 0x241a30, 1, yaw);
  // base and step
  p = at(0, 0.75);
  box(B.matte, p[0], y + 0.05, p[1], 1.5, 0.1, 0.4, 0x1a1622, 1, yaw);
  // screen
  p = at(0, 0.712);
  box(B.matte, p[0], y + 1.57, p[1], 0.94, 0.78, 0.06, 0x0c0712, 1, yaw);
  p = at(0, 0.75);
  texQuad(B.tex, p[0], y + 1.57, p[1], 0.84, 0.68, CELL.purikura, yaw, 0, 0, [0.4, 0.7, 3]);
  // neon frame
  for (const sgn of [-1, 1]) {
    p = at(sgn * 0.49, 0.755);
    glowRect(B.glow, p[0], y + 1.57, p[1], 0.028, 0.76, sgn > 0 ? 0xff2e88 : 0x22e6ff, 2.0, yaw, 0, sgn * 1.2, 1.2, 0);
  }
  p = at(0, 0.755);
  glowRect(B.glow, p[0], y + 2.0, p[1], 1.0, 0.035, 0xff2e88, 1.7, yaw);
  glowRect(B.glow, p[0], y + 1.15, p[1], 1.0, 0.025, 0x8d4bff, 1.6, yaw, 0, 0.7, 0.5, 2);
  // marquee above
  p = at(0, 0.72);
  box(B.glow, p[0], y + 2.22, p[1], 0.86, 0.13, 0.03, 0xff2e88, 1.3, yaw);
  // curtains at the entrance
  for (let i = 0; i < 4; i++) {
    p = at(-0.33 + i * 0.22, 0.74);
    box(B.soft, p[0], y + 0.56, p[1], 0.19, 0.7, 0.03, i % 2 ? 0x5a2050 : 0x2a1b42, 1.2, yaw, 0.03, 0);
  }
  // coin panel and lower vent
  p = at(0.42, 0.716);
  glowRect(B.glow, p[0], y + 0.78, p[1], 0.14, 0.05, 0xffb43d, 1.6, yaw, 0, 0, 1.1, 2);
  p = at(0, 0.712);
  box(B.matte, p[0], y + 0.32, p[1], 1.05, 0.4, 0.03, 0x160f1e, 1, yaw);
  for (let i = 0; i < 6; i++) {
    p = at(-0.35 + i * 0.14, 0.728);
    glowRect(B.glow, p[0], y + 0.34, p[1], 0.06, 0.018, 0x22e6ff, 1.1, yaw, 0, i, 0.25, 0);
  }
  // side stickers
  p = at(-0.712, 0.12);
  texQuad(B.tex, p[0], y + 1.4, p[1], 0.5, 0.62, CELL.flyer[1], yaw - Math.PI / 2, 0, 0, [0, 0, 0]);
}

function ewastePile(side, z) {
  const x = side * 11.0;
  const yaw = facing(side);
  const y = GY;
  const at = (lx, lz) => lp(x, z, yaw, lx, lz);
  const beige = 0x9a9382, grey = 0x5a5f66, dark = 0x24262c;
  // ground tarp
  let p = at(0, 0);
  box(B.soft, p[0], y + 0.012, p[1], 1.5, 0.015, 1.3, 0x2a3038, 0.7, yaw, 0, 0.03);
  // bottom CRT lying on its side
  p = at(-0.06, 0.16);
  box(B.matte, p[0], y + 0.27, p[1], 0.78, 0.46, 0.5, beige, 0.62, yaw + 0.12, 0.0, 0.03);
  p = at(-0.06, 0.42);
  box(B.matte, p[0], y + 0.27, p[1], 0.62, 0.36, 0.02, 0x3a332c, 1, yaw + 0.12);
  p = at(-0.06, 0.44);
  glowRect(B.glow, p[0], y + 0.28, p[1], 0.5, 0.27, 0x9fffe0, 0.5, yaw + 0.12, 0, 0.5, 2.3, 3);
  texQuad(B.tex, p[0], y + 0.28, p[1] + 0.002, 0.44, 0.24, CELL.crt, yaw + 0.12, 0, 0, [0.2, 1.7, 3], 0xffffff, 1.0);
  // second CRT on top
  p = at(-0.08, 0.18);
  box(B.matte, p[0], y + 0.63, p[1], 0.62, 0.38, 0.4, 0x8f8878, 0.58, yaw - 0.1, 0.0, 0.04);
  p = at(-0.08, 0.39);
  box(B.matte, p[0], y + 0.63, p[1], 0.47, 0.29, 0.02, 0x27231f, 0.9, yaw - 0.1);
  p = at(-0.08, 0.4);
  texQuad(B.tex, p[0], y + 0.63, p[1], 0.4, 0.23, CELL.crt, yaw - 0.1, 0, 0, [1.2, 0.8, 3], 0x9fd4c4, 0.7);
  // monitor tipped against the pile
  p = at(0.34, -0.18);
  box(B.matte, p[0], y + 0.28, p[1], 0.5, 0.34, 0.16, dark, 0.9, yaw + 0.5, 0.0, 0.5);
  p = at(0.31, -0.2);
  box(B.matte, p[0], y + 0.29, p[1], 0.16, 0.22, 0.12, 0x1a1c22, 1, yaw + 0.5, 0.0, 0.5);
  // microwave
  p = at(0.22, 0.22);
  box(B.matte, p[0], y + 0.78, p[1], 0.5, 0.3, 0.4, 0xa8a396, 0.5, yaw + 0.24);
  p = at(0.22, 0.42);
  box(B.matte, p[0], y + 0.78, p[1], 0.34, 0.22, 0.01, 0x16181e, 1, yaw + 0.24);
  glowRect(B.glow, p[0], y + 0.85, p[1], 0.08, 0.014, 0x22e6ff, 0.9, yaw + 0.24, 0, 1.7, 0.7, 2);
  // keyboard, cables, phone
  p = at(-0.48, 0.3);
  box(B.matte, p[0], y + 0.04, p[1], 0.42, 0.05, 0.16, 0x74736c, 0.6, yaw + 0.8);
  p = at(-0.5, -0.1);
  box(B.matte, p[0], y + 0.03, p[1], 0.09, 0.06, 0.17, 0x111318, 1, yaw + 0.2);
  ring(B.metal, p[0] + 0.12, y + 0.05, p[1] + 0.18, 0.14, 0.012, 0x111418, 1, 10, 4);
  ring(B.metal, p[0] + 0.12, y + 0.05, p[1] + 0.18, 0.1, 0.011, 0x111418, 1, 10, 4);
  rod(B.metal, p[0], y + 0.05, p[1], p[0] + 0.35, y + 0.05, p[1] + 0.3, 0.012, 0x101317, 1, 4);
  // tower PC tipped against the pile and a dead console on top
  p = at(0.44, 0.34);
  box(B.matte, p[0], y + 0.29, p[1], 0.2, 0.56, 0.44, 0x3a3d44, 0.7, yaw - 0.16, 0, 0.09);
  box(B.matte, p[0], y + 0.3, p[1], 0.015, 0.4, 0.32, 0x1a1c22, 1, yaw - 0.16, 0, 0.09);
  glowRect(B.glow, p[0] - 0.09, y + 0.44, p[1], 0.02, 0.03, 0x22e6ff, 0.9, yaw - 0.16, 0, 1.1, 0.5, 1);
  p = at(-0.04, 0.2);
  box(B.matte, p[0], y + 0.86, p[1], 0.34, 0.07, 0.24, 0x24262c, 0.7, yaw + 0.5);
  for (const qx of [-0.05, 0.05]) {
    p = at(-0.04 + qx, 0.2);
    box(B.matte, p[0], y + 0.83, p[1], 0.03, 0.015, 0.2, 0x14161a, 1, yaw + 0.5);
  }
  // dead phones on the tarp
  for (let i = 0; i < 2; i++) {
    p = at(-0.5 + i * 0.14, 0.4);
    box(B.matte, p[0], y + 0.04, p[1], 0.08, 0.016, 0.16, i ? 0x1a1c22 : 0x2a2c32, 0.8, yaw + 0.6 + i * 0.4);
    glowRect(B.glow, p[0], y + 0.05, p[1], 0.06, 0.1, i ? 0x22e6ff : 0xff2e88, 0.5, yaw + 0.6 + i * 0.4, -Math.PI / 2, i, 0.3, 0);
  }
  // power strip with LED
  p = at(-0.45, -0.35);
  box(B.matte, p[0], y + 0.035, p[1], 0.09, 0.05, 0.34, 0xe6e0ce, 0.6, yaw + 0.2);
  p = at(-0.49, -0.35);
  glowRect(B.glow, p[0], y + 0.048, p[1], 0.02, 0.014, 0x22ff88, 1.2, yaw + 0.2, 0, 0.2, 2.6, 1);
}

function roadsideShrine(side, z) {
  const x = side * 11.15;
  const yaw = facing(side);
  const y = GY;
  const at = (lx, lz) => lp(x, z, yaw, lx, lz);
  // mossy stone base
  let p = at(0, 0);
  box(B.matte, p[0], y + 0.08, p[1], 0.9, 0.16, 0.85, 0x3d4442, 0.9, yaw);
  // altar tucked at the back of the base
  p = at(0, -0.1);
  box(B.matte, p[0], y + 0.42, p[1], 0.56, 0.5, 0.42, 0x4a3a2c, 1, yaw);
  p = at(0, 0.12);
  box(B.matte, p[0], y + 0.3, p[1], 0.44, 0.34, 0.02, 0x2a2118, 1, yaw);
  p = at(0, 0.134);
  texQuad(B.tex, p[0], y + 0.3, p[1], 0.3, 0.24, CELL.ofuda[1], yaw, 0, 0, [0, 0, 0], 0xffffff, 1.6);
  // roof
  p = at(0, -0.1);
  box(B.matte, p[0], y + 0.76, p[1], 0.82, 0.05, 0.66, 0x2f4a42, 0.9, yaw);
  box(B.matte, p[0], y + 0.83, p[1], 0.62, 0.06, 0.5, 0x3a5a50, 0.9, yaw);
  // miniature torii across the street side
  for (const lx of [-0.3, 0.3]) {
    const q = at(lx, 0.4);
    box(B.matte, q[0], y + 0.27, q[1], 0.1, 0.54, 0.1, 0x8a2c22, 1.15, yaw);
  }
  p = at(0, 0.4);
  box(B.matte, p[0], y + 0.51, p[1], 0.78, 0.06, 0.1, 0x9a3226, 1.1, yaw);
  box(B.matte, p[0], y + 0.4, p[1], 0.62, 0.05, 0.08, 0x8a2c22, 1.1, yaw);
  // offering shelf, coins and bell rope
  p = at(0, 0.26);
  box(B.matte, p[0], y + 0.2, p[1], 0.5, 0.05, 0.18, 0x5a4632, 1, yaw);
  for (let i = 0; i < 5; i++) {
    p = at(-0.12 + i * 0.06, 0.26);
    box(B.metal, p[0], y + 0.235, p[1], 0.045, 0.012, 0.045, 0xd8c07a, 0.8, yaw + i);
  }
  p = at(0, 0.4);
  rod(B.matte, p[0], y + 0.38, p[1], p[0], y + 0.28, p[1], 0.009, 0xd8cbb0, 1, 4);
  sphere(B.metal, p[0], y + 0.26, p[1], 0.05, 0xb8a878, 0.9, 7, 4);
  // candle pair + flames
  for (let i = 0; i < 2; i++) {
    p = at(i ? 0.16 : -0.16, 0.27);
    cyl(B.metal, p[0], y + 0.23, p[1], 0.07, 0.075, 0.02, 8, 0x2a2a28, 0.8);
    cyl(B.matte, p[0], y + 0.25, p[1], 0.022, 0.026, 0.15, 7, 0xe8dfc2, 1);
    const ph = i * 2.1;
    glowRect(B.glow, p[0], y + 0.44, p[1], 0.035, 0.075, 0xffb43d, 2.2, yaw, 0, ph, 3.1, 2);
    glowRect(B.glow, p[0], y + 0.43, p[1], 0.022, 0.035, 0xffffff, 2.4, yaw, 0, ph, 2.7, 2);
  }
  // incense holder + sticks at the corner of the base
  p = at(0.38, 0.14);
  cyl(B.matte, p[0], y + 0.16, p[1], 0.09, 0.1, 0.05, 8, 0x3a3028, 1);
  for (let i = 0; i < 3; i++) {
    p = at(0.33 + i * 0.04, 0.18 - i * 0.02);
    rod(B.matte, p[0], y + 0.21, p[1], p[0] + 0.01, y + 0.4, p[1], 0.004, 0x8a6a4a, 0.8, 2);
    glowRect(B.glow, p[0] + 0.01, y + 0.4, p[1], 0.012, 0.018, 0xff5a2a, 2.0, yaw, 0, i * 1.3, 1.4, 2);
  }
  // weeds at the base
  for (let i = 0; i < 7; i++) {
    p = at(-0.42 + (i % 4) * 0.28, -0.36 + (i % 3) * 0.16);
    blade(p[0], p[1], 0.18 + (i % 3) * 0.08, 0x356a45, i);
  }
}

function crateDelivery(side, z) {
  const x = side * 10.9;
  const yaw = facing(side);
  const y = GY;
  const at = (lx, lz) => lp(x, z, yaw, lx, lz);
  // hand truck
  let p = at(0.4, -0.72);
  box(B.metal, p[0], y + 0.6, p[1], 0.04, 1.1, 0.04, 0x3a4048, 1, yaw);
  box(B.metal, p[0], y + 0.04, p[1], 0.5, 0.03, 0.5, 0x3a4048, 1, yaw);
  for (const s of [-1, 1]) {
    const q = at(0.4, -0.72 + s * 0.2);
    sphere(B.metal, q[0], y + 0.1, q[1], 0.1, 0x1a1c20, 0.8, 7, 4, 0.8);
  }
  const crates = [
    { lx: 0.0, lz: -0.32, hex: 0x2f5f78 },
    { lx: 0.06, lz: 0.22, hex: 0x7a5230 },
    { lx: 0.0, lz: -0.33, hex: 0x35533a, base: 0.32 },
    { lx: 0.1, lz: 0.2, hex: 0x6a2f3a, base: 0.32 },
    { lx: 0.0, lz: -0.32, hex: 0x2f5f78, base: 0.64 },
    { lx: 0.08, lz: 0.21, hex: 0x7a5230, base: 0.64 },
    { lx: 0.02, lz: -0.33, hex: 0x35533a, base: 0.96 },
    { lx: 0.12, lz: 0.2, hex: 0x2f4a5c, base: 0.96 },
  ];
  for (let i = 0; i < crates.length; i++) {
    const c = crates[i];
    p = at(c.lx, c.lz);
    plasticCrate(p[0], y + (c.base || 0), p[1], 0.55, 0.3, 0.42, c.hex, yaw + (i % 2 ? 0.08 : -0.06));
    if (i < 4) {
      for (let b = 0; b < 3; b++) {
        const q = at(c.lx - 0.16 + b * 0.16, c.lz - 0.06 + (b % 2) * 0.12);
        cyl(B.soft, q[0], y + (c.base || 0) + 0.18, q[1], 0.028, 0.028, 0.14, 5, b % 2 ? 0x3a6a8a : 0x6a7a4a, 0.7);
      }
    }
  }
  // shrink wrap around the top two crates
  p = at(0.02, -0.05);
  box(B.soft, p[0], y + 1.15, p[1], 0.64, 0.3, 0.94, 0xd8e4ea, 0.45, yaw + 0.05, 0, 0);
  // blinking delivery tag
  p = at(0.0, -0.54);
  glowRect(B.glow, p[0], y + 1.02, p[1], 0.14, 0.09, 0xff3355, 1.4, yaw, 0, 0.4, 1.8, 1);
  // label on crate
  p = at(0.0, -0.56);
  texQuad(B.tex, p[0], y + 0.68, p[1], 0.16, 0.16, CELL.crate[0], yaw, 0, 0, [0, 0, 0], 0xffffff, 0.9);
}

function foodCounter(side, z) {
  const x = side * 10.15;
  const yaw = facing(side);
  const y = GY;
  const at = (lx, lz) => lp(x, z, yaw, lx, lz);
  // counter body: long along the street (local X), shallow toward it (local Z)
  let p = at(0, 0);
  box(B.matte, p[0], y + 0.5, p[1], 1.9, 1.0, 0.85, 0x3a2a1e, 1, yaw);
  box(B.matte, p[0], y + 0.14, p[1], 1.96, 0.28, 0.92, 0x241b14, 1, yaw);
  box(B.metal, p[0], y + 1.01, p[1], 2.0, 0.05, 0.95, 0x5a6068, 0.8, yaw);
  // awning posts at both ends of the street face
  for (const lx of [-0.9, 0.9]) {
    const q = at(lx, 0.38);
    box(B.metal, q[0], y + 1.4, q[1], 0.05, 1.4, 0.05, 0x343a42, 1, yaw);
  }
  p = at(0, 0);
  box(B.matte, p[0], y + 2.12, p[1], 2.1, 0.06, 1.02, 0x17253a, 0.9, yaw);
  p = at(0, 0.46);
  box(B.matte, p[0], y + 2.04, p[1], 2.1, 0.16, 0.03, 0x9a2a38, 1.0, yaw);
  // lit menu strip on the street-facing panel
  p = at(0, 0.43);
  texQuad(B.tex, p[0], y + 0.8, p[1], 1.86, 0.3, CELL.counter, yaw, 0, 0, [0, 0, 0]);
  glowRect(B.glow, p[0], y + 0.985, p[1], 1.9, 0.025, 0xffb43d, 0.9, yaw);
  // hot plate / grill
  p = at(0, -0.08);
  box(B.metal, p[0], y + 1.04, p[1], 0.62, 0.04, 0.5, 0x181a1e, 1, yaw);
  for (let i = 0; i < 5; i++) {
    const q = at(-0.2 + i * 0.1, -0.08);
    box(B.glow, q[0], y + 1.062, q[1], 0.06, 0.008, 0.4, i % 2 ? 0xff6a2a : 0xffb43d, 1.5, yaw);
  }
  // pots, skewers and bottles on the counter
  for (let i = 0; i < 2; i++) {
    p = at(0.42, -0.18 + i * 0.3);
    cyl(B.metal, p[0], y + 1.04, p[1], 0.13, 0.11, 0.22, 10, 0x717a84, 0.9);
    cyl(B.metal, p[0], y + 1.26, p[1], 0.14, 0.14, 0.02, 10, 0x4a525c, 0.8);
  }
  for (let i = 0; i < 7; i++) {
    p = at(-0.55, -0.24 + i * 0.08);
    rod(B.matte, p[0], y + 1.05, p[1], p[0] + 0.22, y + 1.02, p[1] + 0.02, 0.006, 0x8a6a44, 0.8, 3);
    sphere(B.matte, p[0] + 0.18, y + 1.05, p[1] + 0.02, 0.025, i % 2 ? 0x5a3020 : 0x8a4a2a, 1.0, 6, 3);
  }
  for (let i = 0; i < 6; i++) {
    p = at(-0.78 + (i % 3) * 0.12, -0.24 + ((i / 3) | 0) * 0.1);
    cyl(B.metal, p[0], y + 1.04, p[1], 0.028, 0.028, 0.17, 5, i % 2 ? 0x2a5a4a : 0x6a3a24, 1.0, 0, 0, 0, null, false);
    cyl(B.metal, p[0], y + 1.21, p[1], 0.014, 0.016, 0.05, 4, 0x2a2a2a, 0.7, 0, 0, 0, null, false);
  }
  // string bulbs along the awning edge
  for (let i = 0; i < 6; i++) {
    p = at(-0.75 + i * 0.3, 0.48);
    glowRect(B.glow, p[0], y + 1.86, p[1], 0.055, 0.055, 0xffd6a0, 1.8, yaw, 0, i * 1.1, 1.6, i % 2 ? 4 : 0);
  }
  // paper lanterns at the corners
  for (let i = 0; i < 2; i++) {
    p = at(i ? 0.82 : -0.82, 0.44);
    sphere(B.matte, p[0], y + 1.72, p[1], 0.13, 0xc8482a, 1.4, 8, 5, 1.15);
    cyl(B.matte, p[0], y + 1.86, p[1], 0.05, 0.05, 0.03, 7, 0x1a0e08, 1);
    glowRect(B.glow, p[0], y + 1.72, p[1], 0.2, 0.2, 0xff6a2a, 1.2, yaw, 0, i * 2.2, 2.6, 2);
  }
  // stools in front of the counter
  for (let i = 0; i < 2; i++) {
    p = at(i ? 0.5 : -0.5, 0.72);
    cyl(B.matte, p[0], y + 0.46, p[1], 0.16, 0.14, 0.05, 9, 0x5a3a24, 0.9);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU;
      rod(B.metal, p[0] + Math.cos(a) * 0.04, y + 0.45, p[1] + Math.sin(a) * 0.04, p[0] + Math.cos(a) * 0.14, y + 0.01, p[1] + Math.sin(a) * 0.14, 0.013, 0x3a4048, 1, 4);
    }
  }
  // hanging noren panels (flutter)
  for (let i = 0; i < 3; i++) {
    p = at(-0.62 + i * 0.62, 0.5);
    addFlutter(i === 1 ? CELL.menu[1] : CELL.counter, p[0], y + 1.76, p[1], 0.44, 0.46, yaw, 0.06, i * 1.7, 1.2);
  }
  // warm halo
  p = at(0, 0.45);
  B.haloWarm(p[0], y + 1.8, p[1], 1.6);
}

function umbrellaBin(side, z) {
  const x = side * 11.05;
  const yaw = facing(side);
  const y = GY;
  const at = (lx, lz) => lp(x, z, yaw, lx, lz);
  let p = at(0, 0);
  cyl(B.metal, p[0], y, p[1], 0.34, 0.31, 0.78, 12, 0x3a4048, 0.8);
  ring(B.metal, p[0], y + 0.78, p[1], 0.33, 0.025, 0x59616a, 1, 14, 4);
  ring(B.metal, p[0], y + 0.12, p[1], 0.33, 0.02, 0x2a2f36, 1, 14, 4);
  // slats
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    box(B.metal, p[0] + Math.cos(a) * 0.33, y + 0.4, p[1] + Math.sin(a) * 0.33, 0.025, 0.62, 0.02, 0x4a515b, 1, -a);
  }
  // abandoned umbrellas
  const ucols = [0x1f3a5a, 0x6a2030, 0x2a3a2a, 0xd8d4c8, 0x302a4a, 0x5a3a24, 0x22303a];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.2;
    const rad = 0.12 + (i % 3) * 0.07;
    const bx = p[0] + Math.cos(a) * rad;
    const bz = p[1] + Math.sin(a) * rad;
    const lean = 0.12 + (i % 4) * 0.14;
    const topx = bx + Math.cos(a) * lean;
    const topz = bz + Math.sin(a) * lean;
    cyl(B.matte, bx, y + 0.18, bz, 0.028, 0.06, 0.75, 6, ucols[i % ucols.length], 0.85, lean * 0.7, 0, a);
    rod(B.matte, topx, y + 0.74, topz, topx, y + 1.02, topz, 0.02, 0x2a2a32, 0.9, 4);
    ring(B.metal, topx, y + 1.02, topz, 0.075, 0.014, 0x2a2a32, 1, 10, 4, Math.PI / 2);
    // folded canopy
    cyl(B.soft, bx, y + 0.42, bz, 0.045, 0.1, 0.3, 7, ucols[(i + 2) % ucols.length], 0.8, lean * 0.3, 0, a);
  }
  // sign
  p = at(0, 0.345);
  texQuad(B.tex, p[0], y + 1.05, p[1], 0.44, 0.18, CELL.umbrella, yaw, 0, 0, [0, 0, 0]);
  glowRect(B.glow, p[0], y + 1.05, p[1] + 0.002, 0.46, 0.02, 0x7dffb0, 1.0, yaw, 0, 0.6, 0.9, 2);
  // small battery LED on bin rim
  p = at(0.3, 0.3);
  glowRect(B.glow, p[0], y + 0.83, p[1], 0.03, 0.03, 0x7dffb0, 1.8, yaw, 0, 0, 1.2, 1);
}

// Helper: a skeletal crate so it reads as hollow and cheap.
function plasticCrate(cx, baseY, cz, w, h, d, hex, yaw) {
  box(B.matte, cx, baseY + 0.018, cz, w, 0.035, d, hex, 1, yaw);
  const hw = w / 2 - 0.028, hd = d / 2 - 0.028;
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const posts = [[-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd]];
  for (let i = 0; i < 4; i++) {
    const px = cx + posts[i][0] * cs + posts[i][1] * sn;
    const pz = cz - posts[i][0] * sn + posts[i][1] * cs;
    box(B.matte, px, baseY + h * 0.5, pz, 0.045, h, 0.045, hex, 0.85, yaw);
  }
  for (let level = 0; level < 3; level++) {
    const yy = baseY + 0.06 + level * (h - 0.08) * 0.5;
    box(B.matte, cx, yy, cz, w, 0.038, 0.026, hex, 0.95, yaw);
    box(B.matte, cx, yy, cz, 0.026, 0.038, d, hex, 0.95, yaw);
  }
}

// Small weed blade; reused by planters and shrines.
function blade(x, z, h, hex, seed) {
  const a = seed * 1.7;
  rod(B.matte, x, GY + 0.01, z, x + Math.cos(a) * 0.05, GY + h, z + Math.sin(a) * 0.05, 0.008, hex, 1, 3);
  rod(B.matte, x + 0.03, GY + 0.01, z, x + 0.03 + Math.sin(a) * 0.04, GY + h * 0.7, z + Math.cos(a) * 0.04, 0.006, hex, 0.9, 3);
  if (seed % 3 === 0) sphere(B.matte, x + Math.cos(a) * 0.04, GY + h * 0.85, z + Math.sin(a) * 0.04, 0.016, seed % 2 ? 0xc85a8a : 0xd8c060, 1.1, 5, 3);
}

// ---------------------------------------------------------------------------
// Ground litter
// ---------------------------------------------------------------------------
function groundLitter(rand) {
  const clusters = [];
  for (let i = 0; i < 30; i++) {
    const side = rand() < 0.5 ? -1 : 1;
    clusters.push({ x: side * (7.65 + rand() * 3.8), z: -124 + rand() * 170 });
  }
  const pick = () => {
    const c = clusters[(rand() * clusters.length) | 0];
    return [c.x + (rand() - 0.5) * 1.7, c.z + (rand() - 0.5) * 2.0];
  };

  const canCols = [0xb8c4c8, 0xc23a48, 0x3a70c2, 0xb8a13a, 0x2f8a5c];
  for (let i = 0; i < 48; i++) {
    const [x, z] = pick();
    if (rand() < 0.5) {
      const a = rand() * TAU;
      const hx = Math.cos(a) * 0.055, hz = Math.sin(a) * 0.055;
      rod(B.metal, x - hx, GY + 0.032, z - hz, x + hx, GY + 0.032, z + hz, 0.032, canCols[i % 5], 1.0, 7);
    } else {
      cyl(B.metal, x, GY, z, 0.032, 0.032, 0.115, 7, canCols[i % 5], 1.0);
      cyl(B.metal, x, GY + 0.116, z, 0.027, 0.027, 0.004, 7, 0xd8dde2, 0.8);
    }
  }

  const bottleCols = [0x2f5a3a, 0x243a54, 0x503a24, 0x2a6a58];
  for (let i = 0; i < 30; i++) {
    const [x, z] = pick();
    const hcol = bottleCols[i % 4];
    if (rand() < 0.62) {
      const a = rand() * TAU;
      const hx = Math.cos(a) * 0.085, hz = Math.sin(a) * 0.085;
      rod(B.metal, x - hx, GY + 0.045, z - hz, x + hx, GY + 0.045, z + hz, 0.045, hcol, 1.0, 8);
      rod(B.metal, x + hx, GY + 0.045, z + hz, x + hx * 1.8, GY + 0.04, z + hz * 1.8, 0.018, 0xb8ccc2, 0.9, 6);
    } else {
      cyl(B.metal, x, GY, z, 0.045, 0.043, 0.155, 8, hcol, 1.0);
      cyl(B.metal, x, GY + 0.155, z, 0.016, 0.014, 0.07, 6, 0xb8ccc2, 0.9);
    }
  }

  // ramen cups
  for (let i = 0; i < 24; i++) {
    const [x, z] = pick();
    const a = rand() * TAU;
    const yaw = Math.cos(a) * 0.4;
    cyl(B.matte, x, GY + 0.005, z, 0.055, 0.074, 0.095, 9, 0xd7c49a, 0.95, yaw, Math.sin(a) * 0.4);
    cyl(B.matte, x, GY + 0.1, z, 0.078, 0.078, 0.012, 9, i % 3 === 0 ? 0xc23a48 : 0xe6e0d2, 0.9, yaw, Math.sin(a) * 0.4);
    cyl(B.matte, x, GY + 0.113, z, 0.022, 0.03, 0.016, 6, 0x2a2a2e, 0.8, yaw, Math.sin(a) * 0.4);
    if (i % 4 === 0) {
      // chopsticks dropped beside the cup
      const ba = a + 1.1;
      rod(B.matte, x - Math.cos(ba) * 0.12, GY + 0.012, z - Math.sin(ba) * 0.12, x + Math.cos(ba) * 0.12, GY + 0.012, z + Math.sin(ba) * 0.12, 0.005, 0xb59a6a, 0.95, 3);
      rod(B.matte, x - Math.cos(ba) * 0.12 + 0.02, GY + 0.014, z - Math.sin(ba) * 0.12, x + Math.cos(ba) * 0.12 + 0.02, GY + 0.014, z + Math.sin(ba) * 0.12, 0.005, 0xb59a6a, 0.9, 3);
    }
  }

  // wrappers / foil packets
  const wrapCols = [0xd85a7a, 0x22a6b8, 0xd8a03a, 0xb8c8d0, 0x7a4aa8];
  for (let i = 0; i < 44; i++) {
    const [x, z] = pick();
    const a = rand() * TAU;
    const h = 0.02 + rand() * 0.024;
    box(B.matte, x, GY + h * 0.5, z, 0.11 + rand() * 0.08, h, 0.07 + rand() * 0.05, wrapCols[i % 5], 1.0, a, 0, (rand() - 0.5) * 0.4);
    blob(B.matte, x + 0.05, GY + h * 0.55, z - 0.03, 0.045, h * 0.7, 0.04, wrapCols[(i + 2) % 5], 0.85, i + 7);
  }

  // cardboard flats
  for (let i = 0; i < 11; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * (9.8 + rand() * 1.5);
    const z = -120 + rand() * 160;
    const a = rand() * TAU;
    box(B.matte, x, GY + 0.015, z, 0.5 + rand() * 0.4, 0.025, 0.34 + rand() * 0.3, 0x6a5138, 1.1, a);
    box(B.matte, x + (rand() - 0.5) * 0.16, GY + 0.043, z + (rand() - 0.5) * 0.16, 0.4, 0.02, 0.28, 0x7a5f42, 1.0, a + (rand() - 0.5) * 0.5);
    box(B.matte, x + 0.18, GY + 0.028, z - 0.08, 0.2, 0.006, 0.12, 0x3a2e20, 0.9, a);
  }

  // wet newspapers
  for (let i = 0; i < 14; i++) {
    const [x, z] = pick();
    const a = rand() * TAU;
    const w = 0.3 + rand() * 0.12, d = 0.22 + rand() * 0.1;
    box(B.matte, x, GY + 0.006, z, w, 0.006, d, 0xb8b4a4, 0.75, a);
    box(B.matte, x + 0.02, GY + 0.013, z, w * 0.82, 0.003, d * 0.86, 0x7a786e, 0.8, a + 0.1);
    for (let k = 0; k < 3; k++) {
      box(B.matte, x + (rand() - 0.5) * 0.2, GY + 0.016, z + (rand() - 0.5) * 0.11, 0.1, 0.002, 0.012, 0x34342f, 1, a);
    }
  }

  // plastic bags (static, translucent)
  for (let i = 0; i < 10; i++) {
    const [x, z] = pick();
    blob(B.soft, x, GY + 0.09, z, 0.13 + rand() * 0.08, 0.09 + rand() * 0.05, 0.12, 0xd0dae0, 1.0, i + 3);
    sphere(B.matte, x, GY + 0.03, z, 0.028, 0x9aa4ac, 1.0, 5, 3);
  }

  // cigarette butts
  for (let i = 0; i < 70; i++) {
    const [x, z] = pick();
    const a = rand() * TAU;
    const hx = Math.cos(a) * 0.036, hz = Math.sin(a) * 0.036;
    rod(B.matte, x - hx, GY + 0.014, z - hz, x + hx, GY + 0.014, z + hz, 0.013, 0xd8cfb8, 0.9, 4);
    rod(B.matte, x + hx, GY + 0.014, z + hz, x + hx * 1.55, GY + 0.014, z + hz * 1.55, 0.0135, 0x6a5030, 0.85, 4);
  }

  // chewed gum / damp spots
  for (let i = 0; i < 34; i++) {
    const [x, z] = pick();
    const r = 0.022 + rand() * 0.018;
    cyl(B.matte, x, GY, z, r, r, 0.006, 5, [0x6a6f76, 0x5a5e64, 0x7a5a62, 0x5f6a58][i % 4], 0.8);
  }

  // spilled noodles
  for (let i = 0; i < 9; i++) {
    const [x, z] = pick();
    cyl(B.matte, x, GY, z, 0.11, 0.13, 0.008, 9, 0x4a3a22, 0.8);
    for (let k = 0; k < 9; k++) {
      const a = rand() * TAU;
      const len = 0.05 + rand() * 0.1;
      const sx = x + (rand() - 0.5) * 0.12, sz = z + (rand() - 0.5) * 0.12;
      const mx = sx + Math.cos(a) * len * 0.5, mz = sz + Math.sin(a) * len * 0.5;
      rod(B.matte, sx, GY + 0.015, sz, mx, GY + 0.012, mz, 0.006, 0xe8d89a, 1.2, 3);
      rod(B.matte, mx, GY + 0.012, mz, mx + Math.cos(a + 1.1) * len * 0.5, GY + 0.01, mz + Math.sin(a + 1.1) * len * 0.5, 0.005, 0xe0ce8a, 1.1, 3);
    }
  }

  // cable coils
  for (let i = 0; i < 8; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * (8.2 + rand() * 2.8);
    const z = -118 + rand() * 158;
    const r = 0.09 + rand() * 0.05;
    const col = i % 3 === 0 ? 0x9a2a3a : i % 3 === 1 ? 0x1a2028 : 0x2a3a5a;
    for (let k = 0; k < 3; k++) {
      ring(B.metal, x + (k - 1) * 0.012, GY + 0.012 + k * 0.005, z, r - k * 0.018, 0.009, col, 1.0, 14, 4, 0.12, k * 0.4);
    }
    rod(B.metal, x + r, GY + 0.014, z, x + r + 0.3, GY + 0.008, z + 0.12, 0.012, col, 0.9, 4);
    box(B.metal, x + r + 0.33, GY + 0.03, z + 0.14, 0.05, 0.035, 0.03, 0x1a1c22, 0.9, 0.4);
  }

  // traffic cones at the curb
  for (const [s, cz] of [[1, 29.5], [1, -101], [-1, 9.8], [-1, -118]]) {
    const x = s * (7.95 + (cz % 2 ? 0.16 : 0));
    box(B.matte, x, GY + 0.015, cz, 0.36, 0.03, 0.36, 0x2a2a2e, 1, 0.3);
    cyl(B.matte, x, GY + 0.03, cz, 0.015, 0.14, 0.42, 9, 0xd85a24, 0.95, 0, 0.05);
    cyl(B.matte, x, GY + 0.19, cz, 0.078, 0.098, 0.07, 9, 0xe6e0d2, 1.15, 0, 0.05);
    cyl(B.matte, x, GY + 0.26, cz, 0.07, 0.078, 0.02, 9, 0xd85a24, 0.95, 0, 0.05);
  }

  // broken umbrellas
  for (let i = 0; i < 2; i++) {
    const side = i ? -1 : 1;
    const x = side * (8.6 + rand() * 1.6);
    const z = -110 + rand() * 140;
    const a = rand() * TAU;
    const ca = Math.cos(a), sa = Math.sin(a);
    rod(B.metal, x, GY + 0.02, z, x + ca * 0.52, GY + 0.12, z + sa * 0.52, 0.016, 0x5a6068, 1, 4);
    ring(B.metal, x + ca * 0.5, GY + 0.14, z + sa * 0.5, 0.07, 0.012, 0x32343a, 0.9, 10, 4, Math.PI / 2);
    for (let k = 0; k < 6; k++) {
      const ba = a + (k - 2.5) * 0.42;
      rod(B.metal, x + ca * 0.1, GY + 0.07, z + sa * 0.1, x + Math.cos(ba) * 0.46, GY + 0.15 + (k % 2) * 0.05, z + Math.sin(ba) * 0.46, 0.008, 0x5a6068, 3.5, 3);
    }
    cyl(B.soft, x + ca * 0.12, GY + 0.06, z + sa * 0.12, 0.3, 0.1, 0.07, 9, 0x25303f, 0.8, 0, 0, a);
    box(B.metal, x, GY + 0.02, z, 0.12, 0.028, 0.05, 0x2a2c32, 0.8, a);
  }

  // discarded shoes
  for (let i = 0; i < 6; i++) {
    const [x, z] = pick();
    const a = rand() * TAU;
    const col = [0x1a1c22, 0x3a2a20, 0x2a3040, 0x5a4a3a][i % 4];
    box(B.matte, x, GY + 0.045, z, 0.11, 0.07, 0.25, col, 1.0, a, 0, 0.12);
    box(B.matte, x, GY + 0.02, z, 0.12, 0.025, 0.26, 0x14161a, 1.1, a, 0, 0.12);
    box(B.matte, x, GY + 0.07, z - Math.cos(a) * 0.1, 0.09, 0.03, 0.09, col, 0.9, a, 0.2, 0.12);
  }

  // discarded toys / capsules
  const toyCols = [0xff2e88, 0x22e6ff, 0xffb43d, 0x7dffb0, 0x8d4bff];
  for (let i = 0; i < 13; i++) {
    const [x, z] = pick();
    const kind = i % 4;
    if (kind === 0) {
      sphere(B.matte, x, GY + 0.045, z, 0.045, toyCols[i % 5], 1.1, 7, 4);
    } else if (kind === 1) {
      box(B.matte, x, GY + 0.026, z, 0.06, 0.052, 0.06, toyCols[i % 5], 1.0, rand() * TAU);
    } else if (kind === 2) {
      // tiny toy car
      const a = rand() * TAU;
      box(B.matte, x, GY + 0.035, z, 0.13, 0.045, 0.07, toyCols[i % 5], 1.0, a);
      box(B.matte, x, GY + 0.066, z, 0.07, 0.03, 0.06, 0x2a3240, 1.0, a);
      for (let k = 0; k < 4; k++) {
        const q = lp(x, z, a, (k < 2 ? -1 : 1) * 0.04, (k % 2 ? -1 : 1) * 0.033);
        cyl(B.metal, q[0], GY + 0.008, q[1], 0.018, 0.018, 0.014, 6, 0x14161a, 1, Math.PI / 2, 0, a, null, false);
      }
    } else {
      sphere(B.matte, x, GY + 0.035, z, 0.038, toyCols[i % 5], 1.2, 7, 4, 0.9, 0xf8f2e4);
      sphere(B.matte, x, GY + 0.062, z, 0.028, 0xf8f2e4, 1.0, 6, 3, 0.8);
    }
  }

  // produce crates against the facade
  for (let i = 0; i < 12; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * (10.4 + rand() * 0.8);
    const z = -119 + rand() * 154;
    const a = rand() * 0.7;
    const base = i % 3 === 0 ? 0.24 : 0;
    plasticCrate(x, GY + base, z, 0.46, 0.24, 0.36, [0x6a4a2a, 0x2a5a70, 0x6a2a34, 0x3a553a][i % 4], a);
    if (i % 4 === 0) {
      // loose produce
      for (let k = 0; k < 4; k++) {
        const px = x + (rand() - 0.5) * 0.25, pz = z + (rand() - 0.5) * 0.2;
        sphere(B.matte, px, GY + base + 0.26, pz, 0.045 + rand() * 0.02, k % 2 ? 0x8a3a2a : 0xc89a3a, 1.0, 7, 4, 0.9);
      }
    }
  }

  // produce baskets
  for (let i = 0; i < 9; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * (9.2 + rand() * 2.0);
    const z = -116 + rand() * 150;
    const a = rand() * TAU;
    const r = 0.16 + rand() * 0.05;
    ring(B.matte, x, GY + 0.11, z, r, 0.014, 0x3a6a5a, 1.0, 12, 3);
    ring(B.matte, x, GY + 0.03, z, r * 0.86, 0.012, 0x2a4a40, 1.0, 12, 3);
    for (let k = 0; k < 5; k++) {
      const ba = (k / 5) * TAU + a;
      rod(B.matte, x + Math.cos(ba) * r * 0.85, GY + 0.03, z + Math.sin(ba) * r * 0.85, x + Math.cos(ba) * r, GY + 0.12, z + Math.sin(ba) * r, 0.008, 0x4a7a68, 1, 3);
    }
    if (i % 3 === 0) {
      sphere(B.matte, x + 0.04, GY + 0.14, z - 0.03, 0.05, 0xc8902a, 1.0, 7, 4);
      sphere(B.matte, x - 0.06, GY + 0.12, z + 0.05, 0.045, 0x8a5a2a, 1.0, 7, 4);
    }
  }

  // planter weeds near lamp posts and facade cracks
  for (let i = 0; i < 26; i++) {
    const [x, z] = pick();
    for (let k = 0; k < 4; k++) blade(x + (rand() - 0.5) * 0.16, z + (rand() - 0.5) * 0.16, 0.1 + rand() * 0.16, k % 3 ? 0x2f6a45 : 0x3a7a50, i + k);
  }

  // puddle rims and oily sheen
  for (let i = 0; i < 34; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * (7.9 + rand() * 3.4);
    const z = -124 + rand() * 168;
    const r = 0.100 + rand() * 0.28;
    ring(B.soft, x, GY + 0.002, z, r, 0.009, 0x2a3a48, 0.9, 18, 3, 0, rand() * TAU);
    if (i % 4 === 0) ring(B.soft, x, GY + 0.004, z, r * 0.72, 0.006, i % 8 ? 0x8d4bff : 0x22e6ff, 0.35, 16, 3, 0, rand() * TAU);
  }

  // sidewalk drain grates near the facade
  for (let i = 0; i < 6; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * 10.05;
    const z = -108 + i * 33 + rand() * 4;
    box(B.matte, x, GY + 0.006, z, 0.52, 0.012, 0.36, 0x151a1e, 1, 0);
    box(B.metal, x, GY + 0.015, z, 0.56, 0.012, 0.40, 0x3a4046, 1, 0);
    for (let k = 0; k < 7; k++) {
      box(B.matte, x, GY + 0.021, z - 0.15 + k * 0.05, 0.46, 0.01, 0.02, 0x0e1216, 1, 0);
    }
    ring(B.soft, x, GY + 0.005, z, 0.5, 0.01, 0x8ab4c8, 0.25, 16, 3, 0, rand());
  }

  // stickers on the pavers
  for (let i = 0; i < 46; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * (7.7 + rand() * 3.8);
    const z = -124 + rand() * 168;
    texQuad(B.decal, x, GY + 0.0035, z, 0.09 + rand() * 0.1, 0.09 + rand() * 0.1, CELL.sticker[i % 6], rand() * TAU, -Math.PI / 2, 0, null, 0xffffff, 0.85 + rand() * 0.3);
  }

  // flyers under the construction barriers
  for (const [bx, bz] of [[8.9, -42.6], [-8.3, -57.4], [8.85, -44.1]]) {
    for (let k = 0; k < 5; k++) {
      const x = bx + (rand() - 0.5) * 1.5;
      const z = bz + (rand() - 0.5) * 1.7;
      texQuad(B.decal, x, GY + 0.004, z, 0.12 + rand() * 0.08, 0.15 + rand() * 0.08, CELL.flyer[(k + 1) % 4], rand() * TAU, -Math.PI / 2, 0, null);
    }
  }

  // paper talismans on the barriers + shop doorframes (static)
  const staticTalismans = [[8.55, 1.02, -42.4], [8.8, 1.18, -43.9], [-8.35, 1.12, -57.6], [-8.1, 1.3, -56.9], [10.8, 2.1, -31.2], [-11.3, 2.35, -44.6]];
  for (let i = 0; i < staticTalismans.length; i++) {
    const t = staticTalismans[i];
    texQuad(B.tex, t[0], t[1], t[2], 0.11, 0.32, CELL.ofuda[i % 3], facing(Math.sign(t[0])), 0, (rand() - 0.5) * 0.16, [0, 0, 0], 0xffffff, 1.0);
  }

  // hanging talismans that flutter
  addFlutter(CELL.ofuda[0], 8.48, 1.5, -42.0, 0.1, 0.28, facing(1), 0.12, 0.3, 1.1);
  addFlutter(CELL.ofuda[2], 8.58, 1.62, -42.9, 0.1, 0.28, facing(1), 0.14, 1.1, 1.3);
  addFlutter(CELL.ofuda[0], -8.34, 1.46, -57.2, 0.1, 0.28, facing(-1), 0.13, 2.0, 0.9);
  addFlutter(CELL.ofuda[1], -8.28, 1.6, -57.9, 0.1, 0.28, facing(-1), 0.11, 2.8, 1.2);
  addFlutter(CELL.ofuda[2], 10.62, 2.28, -31.3, 0.12, 0.34, facing(1), 0.16, 3.7, 0.8);

  // fluttering plastic bags
  const bagGeo = new THREE.OctahedronGeometry(0.19, 0);
  bagGeo.scale(1, 0.7, 0.86);
  const bagXs = [[9.4, 0.34, -12.5], [-9.9, 0.3, -61.5], [8.8, 0.42, 18.5]];
  for (let i = 0; i < bagXs.length; i++) {
    const b = bagXs[i];
    const mesh = new THREE.Mesh(bagGeo, B.matSoft);
    mesh.position.set(b[0], GY + b[1], b[2]);
    mesh.renderOrder = 5;
    B.flutter.push({ mesh, x: b[0], y: GY + b[1], z: b[2], amp: 0.28 + i * 0.1, phase: i * 2.2, speed: 0.5 + i * 0.17 });
  }
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------
export function createClutter() {
  const group = new THREE.Group();
  group.name = 'clutter';
  const rand = mulberry32(0x7c0f7e);

  const atlas = canvasTexture(buildAtlas());

  B.matte = newGeo();
  B.metal = newGeo();
  B.soft = newGeo();
  B.glow = newGeo({ anim: true, normals: false });
  B.tex = newGeo({ uv: true, anim: true, normals: false });
  B.decal = newGeo({ uv: true, normals: false });
  B.flutter = [];

  // ------------------------------------------------------------------ materials
  const matMatte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.04 });
  const matMetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.72 });
  const matSoft = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.46,
    metalness: 0.12,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glowMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
    fog: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: `
      #include <fog_pars_vertex>
      attribute vec3 color;
      attribute vec3 aParam;
      uniform float uTime;
      varying vec3 vColor;
      void main() {
        float wave = 0.5 + 0.5 * sin(uTime * aParam.y + aParam.x);
        float k = 0.72 + 0.28 * wave;
        if (aParam.z > 2.5) {
          float jitter = step(0.91, fract(sin((uTime * (5.0 + aParam.y) + aParam.x) * 91.7) * 43758.5453));
          k = (0.45 + 0.55 * wave) * (1.0 - 0.72 * jitter);
        } else if (aParam.z > 1.5) {
          k = 0.34 + 0.82 * pow(wave, 3.0);
        } else if (aParam.z > 0.5) {
          k = 0.12 + 0.95 * step(0.45, wave);
        }
        vColor = color * k;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      varying vec3 vColor;
      void main() {
        gl_FragColor = vec4(vColor, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
  const texMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uTime: { value: 0 }, uMap: { value: atlas } },
    ]),
    fog: true,
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: `
      #include <fog_pars_vertex>
      attribute vec3 color;
      attribute vec3 aParam;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vK;
      void main() {
        float wave = 0.5 + 0.5 * sin(uTime * aParam.y + aParam.x);
        float k = 0.86 + 0.14 * wave;
        if (aParam.z > 2.5) {
          float jitter = step(0.91, fract(sin((uTime * (5.0 + aParam.y) + aParam.x) * 91.7) * 43758.5453));
          k = (0.5 + 0.5 * wave) * (1.0 - 0.72 * jitter) + 0.12;
        } else if (aParam.z > 1.5) {
          k = 0.55 + 0.55 * pow(wave, 2.0);
        } else if (aParam.z > 0.5 && aParam.y > 0.05) {
          k = 0.15 + 0.95 * step(0.45, wave);
        }
        vUv = uv;
        vColor = color;
        vK = k;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vK;
      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.06) discard;
        gl_FragColor = vec4(tex.rgb * vColor * vK, tex.a);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
  const decalMat = new THREE.MeshBasicMaterial({
    map: atlas,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  B.matTex = texMat;
  B.matSoft = matSoft;

  // ------------------------------------------------------------------ shared halos
  const haloTex = neonGlowTexture('#ffffff', 64);
  const halos = [];
  function halo(colorHex, x, y, z, scale, opacity) {
    const mat = new THREE.SpriteMaterial({
      map: haloTex,
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const s = new THREE.Sprite(mat);
    s.scale.set(scale, scale, 1);
    s.position.set(x, y, z);
    s.renderOrder = 6;
    group.add(s);
    halos.push({ s, base: opacity });
  }
  B.haloWarm = (x, y, z, scale) => halo(0xff9a4a, x, y, z, scale, 0.26);
  B.haloCyan = (x, y, z, scale) => halo(0x6ff2ff, x, y, z, scale, 0.24);
  B.haloMagenta = (x, y, z, scale) => halo(0xff4d9c, x, y, z, scale, 0.22);

  // ------------------------------------------------------------------ populate
  groundLitter(rand);

  aFrame(1, 6.4, 0);
  aFrame(-1, 24.2, 3);
  aFrame(1, -120.4, 2);
  gachapon(-1, 4.1, 1);
  gachapon(1, -36.4, 0);
  purikuraBooth(1, -26.4);
  ewastePile(-1, -49.2);
  roadsideShrine(1, -69.1);
  crateDelivery(-1, -71.2);
  foodCounter(-1, -82.0);
  umbrellaBin(1, -110.2);

  // a couple of halos for the big lit props
  B.haloCyan(10.95, GY + 0.99, -36.4 - 0.3, 1.3);
  B.haloMagenta(10.95, GY + 1.6, -26.4 - 0.8, 2.2);
  B.haloWarm(11.1, GY + 0.5, -69.0, 0.9);
  B.haloWarm(-10.15, GY + 1.8, -82.0, 2.0);

  // ------------------------------------------------------------------ merge meshes
  function buildMesh(geo, material, name) {
    if (!geo.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(geo.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(geo.c, 3));
    if (geo.n) g.setAttribute('normal', new THREE.Float32BufferAttribute(geo.n, 3));
    if (geo.u) g.setAttribute('uv', new THREE.Float32BufferAttribute(geo.u, 2));
    if (geo.q) g.setAttribute('aParam', new THREE.Float32BufferAttribute(geo.q, 3));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.name = name;
    return m;
  }

  const matteMesh = buildMesh(B.matte, matMatte, 'clutter-matte');
  if (matteMesh) group.add(matteMesh);
  const metalMesh = buildMesh(B.metal, matMetal, 'clutter-metal');
  if (metalMesh) group.add(metalMesh);
  const softMesh = buildMesh(B.soft, matSoft, 'clutter-soft');
  if (softMesh) {
    softMesh.renderOrder = 2;
    group.add(softMesh);
  }
  const texMesh = buildMesh(B.tex, texMat, 'clutter-textures');
  if (texMesh) {
    texMesh.renderOrder = 4;
    group.add(texMesh);
  }
  const glowMesh = buildMesh(B.glow, glowMat, 'clutter-emissive');
  if (glowMesh) {
    glowMesh.renderOrder = 5;
    group.add(glowMesh);
  }
  const decalMesh = buildMesh(B.decal, decalMat, 'clutter-decals');
  if (decalMesh) {
    decalMesh.renderOrder = 2;
    group.add(decalMesh);
  }

  for (let i = 0; i < B.flutter.length; i++) group.add(B.flutter[i].mesh);

  group.userData = {
    buckets: {
      matte: B.matte.p.length / 3,
      metal: B.metal.p.length / 3,
      soft: B.soft.p.length / 3,
      glow: B.glow.p.length / 3,
      textured: B.tex.p.length / 3,
      decals: B.decal.p.length / 3,
      flutter: B.flutter.length,
      sprites: halos.length,
    },
  };

  // ------------------------------------------------------------------ update
  const update = (t) => {
    glowMat.uniforms.uTime.value = t;
    texMat.uniforms.uTime.value = t;

    for (let i = 0; i < B.flutter.length; i++) {
      const f = B.flutter[i];
      const m = f.mesh;
      if (m.material === B.matSoft) {
        m.position.x = f.x + Math.sin(t * 0.5 * f.speed + f.phase) * f.amp;
        m.position.z = f.z + Math.cos(t * 0.4 * f.speed + f.phase) * f.amp * 1.3;
        m.position.y = f.y + Math.sin(t * 1.2 + f.phase) * 0.06;
        m.rotation.set(t * 0.4 + f.phase, t * 0.7 + f.phase, t * 0.31);
      } else {
        m.rotation.z = Math.sin(t * 1.35 * f.speed + f.phase) * f.amp;
        m.rotation.x = Math.sin(t * 0.9 + f.phase * 1.7) * 0.09;
        m.position.y = f.y + Math.sin(t * 2.1 + f.phase) * 0.012;
      }
    }

    for (let i = 0; i < halos.length; i++) {
      const h = halos[i];
      h.s.material.opacity = h.base * (0.82 + 0.18 * Math.sin(t * 2.1 + i * 1.7) + 0.06 * Math.sin(t * 11 + i));
    }
  };

  return { group, update };
}
