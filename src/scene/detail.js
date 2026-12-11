import * as THREE from 'three';
import { LAYOUT } from '../layout.js';
import { PALETTE, mulberry32, makeCanvas, canvasTexture, jpFont } from '../util/pixel.js';

// Ground-level detail layer: litter, street furniture seams, wall/ground art.
// Everything is merged into a handful of draw calls. Ground decals float just
// above y=0 / the sidewalk so the planar reflection stays visible.

const TAU = Math.PI * 2;
const AT = 2048;
const D2R = Math.PI / 180;

// ---------------------------------------------------------------------------
// Small colour cache (build-time only)
// ---------------------------------------------------------------------------
const colourCache = new Map();
function tint(hex, gain = 1) {
  const key = hex + '|' + gain;
  let c = colourCache.get(key);
  if (!c) {
    c = new THREE.Color(hex).multiplyScalar(gain);
    colourCache.set(key, c);
  }
  return c;
}

// ---------------------------------------------------------------------------
// Geometry builders (merged, low-poly, vertex coloured)
// ---------------------------------------------------------------------------
function makeGeo(withUV = false) {
  return { p: [], n: [], c: [], uv: withUV ? [] : null, i: [] };
}

function addQuad(g, a, b, c, d, nx, ny, nz, col, uvs) {
  const base = g.p.length / 3;
  const verts = [a, b, c, d];
  for (let k = 0; k < 4; k++) {
    const v = verts[k];
    g.p.push(v[0], v[1], v[2]);
    g.n.push(nx, ny, nz);
    g.c.push(col.r, col.g, col.b);
    if (g.uv) {
      g.uv.push(uvs[k * 2], uvs[k * 2 + 1]);
    }
  }
  g.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function addTri(g, a, b, c, nx, ny, nz, col) {
  const base = g.p.length / 3;
  const verts = [a, b, c];
  for (let k = 0; k < 3; k++) {
    const v = verts[k];
    g.p.push(v[0], v[1], v[2]);
    g.n.push(nx, ny, nz);
    g.c.push(col.r, col.g, col.b);
    if (g.uv) g.uv.push(0, 0);
  }
  g.i.push(base, base + 1, base + 2);
}

function pushBox(g, x, y, z, sx, sy, sz, hex, gain = 1, rotY = 0) {
  const col = tint(hex, gain);
  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;
  const co = Math.cos(rotY);
  const si = Math.sin(rotY);
  const P = (lx, ly, lz) => [x + lx * co + lz * si, y + ly, z - lx * si + lz * co];
  const N = (lx, ly, lz) => [lx * co + lz * si, ly, -lx * si + lz * co];
  let nn;

  nn = N(1, 0, 0);
  addQuad(g, P(hx, -hy, hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(hx, hy, hz), nn[0], nn[1], nn[2], col);
  nn = N(-1, 0, 0);
  addQuad(g, P(-hx, -hy, -hz), P(-hx, -hy, hz), P(-hx, hy, hz), P(-hx, hy, -hz), nn[0], nn[1], nn[2], col);
  nn = N(0, 1, 0);
  addQuad(g, P(-hx, hy, hz), P(hx, hy, hz), P(hx, hy, -hz), P(-hx, hy, -hz), nn[0], nn[1], nn[2], col);
  nn = N(0, -1, 0);
  addQuad(g, P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, -hy, hz), P(-hx, -hy, hz), nn[0], nn[1], nn[2], col);
  nn = N(0, 0, 1);
  addQuad(g, P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz), nn[0], nn[1], nn[2], col);
  nn = N(0, 0, -1);
  addQuad(g, P(hx, -hy, -hz), P(-hx, -hy, -hz), P(-hx, hy, -hz), P(hx, hy, -hz), nn[0], nn[1], nn[2], col);
}


function pushCyl(g, x, baseY, z, r0, r1, h, sides, hex, gain = 1, tiltZ = 0, tiltX = 0, yaw = 0) {
  const col = tint(hex, gain);
  const cz = Math.cos(tiltZ);
  const sz = Math.sin(tiltZ);
  const cx = Math.cos(tiltX);
  const sx = Math.sin(tiltX);
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const T = (lx, ly, lz) => {
    const a = lx * cz - ly * sz;
    const b = lx * sz + ly * cz;
    const y2 = b * cx - lz * sx;
    const z2 = b * sx + lz * cx;
    return [x + a * cy + z2 * sy, baseY + y2, z - a * sy + z2 * cy];
  };
  const N = (lx, ly, lz) => {
    const a = lx * cz - ly * sz;
    const b = lx * sz + ly * cz;
    const y2 = b * cx - lz * sx;
    const z2 = b * sx + lz * cx;
    return [a * cy + z2 * sy, y2, -a * sy + z2 * cy];
  };
  const top = [];
  const bot = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * TAU;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    top.push(T(ca * r1, h, sa * r1));
    bot.push(T(ca * r0, 0, sa * r0));
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const a = ((i + 0.5) / sides) * TAU;
    let nn = N(Math.cos(a), 0, Math.sin(a));
    addQuad(g, bot[i], top[i], top[j], bot[j], nn[0], nn[1], nn[2], col);
  }
  if (r1 > 0.001) {
    const center = T(0, h, 0);
    let nn = N(0, 1, 0);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      addTri(g, center, top[j], top[i], nn[0], nn[1], nn[2], col);
    }
  }
  if (r0 > 0.001) {
    const center = T(0, 0, 0);
    let nn = N(0, -1, 0);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      addTri(g, center, bot[i], bot[j], nn[0], nn[1], nn[2], col);
    }
  }
}

// crumpled low-poly blob
function pushBlob(g, x, y, z, sx, sy, sz, hex, gain = 1, rotY = 0) {
  const col = tint(hex, gain);
  const co = Math.cos(rotY);
  const si = Math.sin(rotY);
  const P = (lx, ly, lz) => [x + lx * co + lz * si, y + ly, z - lx * si + lz * co];
  const v = [
    P(0, sy, 0),
    P(sx, 0, 0),
    P(0, 0, sz),
    P(-sx, 0, 0),
    P(0, 0, -sz),
    P(0, -sy * 0.55, 0),
  ];
  const faces = [
    [0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 1, 4],
    [5, 1, 2], [5, 2, 3], [5, 3, 4], [5, 4, 1],
  ];
  for (const f of faces) {
    const a = v[f[0]];
    const b = v[f[1]];
    const c = v[f[2]];
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const wx = c[0] - a[0];
    const wy = c[1] - a[1];
    const wz = c[2] - a[2];
    let nx = uy * wz - uz * wy;
    let ny = uz * wx - ux * wz;
    let nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    addTri(g, a, b, c, nx, ny, nz, col);
  }
}

// ---------------------------------------------------------------------------
// Decal builders (textured atlas quads)
// ---------------------------------------------------------------------------
function groundDecal(g, cx, cz, w, d, cell, hex, gain = 1, rot = 0, y = 0.186) {
  const col = tint(hex, gain);
  const ca = Math.cos(rot);
  const sa = Math.sin(rot);
  const P = (lx, lz) => [cx + lx * ca + lz * sa, y, cz - lx * sa + lz * ca];
  const u0 = cell[0];
  const vb = cell[1];
  const u1 = cell[2];
  const vt = cell[3];
  addQuad(g,
    P(-w * 0.5, -d * 0.5),
    P(-w * 0.5, d * 0.5),
    P(w * 0.5, d * 0.5),
    P(w * 0.5, -d * 0.5),
    0, 1, 0, col,
    [u0, vt, u0, vb, u1, vb, u1, vt]);
}

function wallDecal(g, side, z, y, w, h, cell, hex, gain = 1, rot = 0) {
  const col = tint(hex, gain);
  const x = side === 'R' ? LAYOUT.facadeX - 0.055 : -LAYOUT.facadeX + 0.055;
  const sgn = side === 'R' ? 1 : -1;
  const ca = Math.cos(rot);
  const sa = Math.sin(rot);
  const P = (lx, ly) => [x, y + lx * sa + ly * ca, z + sgn * (lx * ca - ly * sa)];
  const u0 = cell[0];
  const vb = cell[1];
  const u1 = cell[2];
  const vt = cell[3];
  addQuad(g,
    P(-w * 0.5, -h * 0.5),
    P(w * 0.5, -h * 0.5),
    P(w * 0.5, h * 0.5),
    P(-w * 0.5, h * 0.5),
    sgn, 0, 0, col,
    [u0, vb, u1, vb, u1, vt, u0, vt]);
}

// ---------------------------------------------------------------------------
// Atlas (all painted once at boot)
// ---------------------------------------------------------------------------
function boxUV(x, y, w, h, pad = 2) {
  return [(x + pad) / AT, 1 - (y + h - pad) / AT, (x + w - pad) / AT, 1 - (y + pad) / AT];
}
function posterUV(i) { return boxUV((i % 4) * 256, ((i / 4) | 0) * 256, 256, 256, 2); }
function graffitiUV(i) { return boxUV(1024 + (i % 2) * 256, ((i / 2) | 0) * 256, 256, 256, 2); }
function stickerUV(i) { return boxUV(1536 + (i % 4) * 64, ((i / 4) | 0) * 64, 64, 64, 1); }
function chalkUV(i) { return boxUV(1792 + (i % 2) * 128, ((i / 2) | 0) * 128, 128, 128, 1); }
function roadUV(i) { return boxUV(1024 + (i % 4) * 256, 512 + ((i / 4) | 0) * 256, 256, 256, 2); }
function newsUV(i) { return boxUV((i % 2) * 256, 1024 + ((i / 2) | 0) * 256, 256, 256, 2); }
function maskUV(i) { return boxUV(512 + (i % 2) * 128, 1024 + ((i / 2) | 0) * 128, 128, 128, 1); }
function leafUV(i) { return boxUV(768 + (i % 2) * 128, 1024 + ((i / 2) | 0) * 128, 128, 128, 1); }
const GRATE_UV = boxUV(0, 1280, 512, 256, 2);
const HALO_UV = boxUV(512, 1280, 256, 256, 1);

function text(ctx, str, x, y, size, color, align = 'center', weight = 'bold') {
  ctx.fillStyle = color;
  ctx.font = jpFont(size, weight);
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function drawTape(ctx, S, rng) {
  for (let i = 0; i < 2; i++) {
    const w = 24 + rng() * 16;
    const h = 9 + rng() * 6;
    ctx.save();
    ctx.translate(i ? S - 18 - rng() * 14 : 14 + rng() * 14, 12 + rng() * 22);
    ctx.rotate((rng() - 0.5) * 0.7);
    ctx.fillStyle = 'rgba(214,205,178,0.62)';
    ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(-w * 0.5, -h * 0.5, w, 2);
    ctx.restore();
  }
}

function drawTears(ctx, S, rng, n) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < n; i++) {
    const x = rng() * S;
    const y = rng() * S;
    const r = 5 + rng() * 20;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + r, y + r * 0.4);
    ctx.lineTo(x + r * 0.4, y + r);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawPoster(ctx, i, S, rng) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, S, S);
  ctx.clip();
  const d = i % 16;

  if (d === 0) {
    ctx.fillStyle = '#ca165a';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = 'rgba(8,6,16,0.9)';
    ctx.fillRect(0, 30, S, 64);
    text(ctx, 'NEURO//SYNC', S / 2, 62, 26, '#eaf6ff');
    text(ctx, '電', S / 2, 160, 128, '#eaf6ff');
    ctx.fillStyle = 'rgba(34,230,255,0.9)';
    ctx.fillRect(0, 214, S, 6);
    text(ctx, '欲望を接続せよ', S / 2, 236, 20, '#22e6ff');
  } else if (d === 1) {
    ctx.fillStyle = '#f1e6cd';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#c01c2e';
    ctx.beginPath();
    ctx.arc(S / 2, 110, 76, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#f4f0e4';
    ctx.lineWidth = 5;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.arc(S / 2 + k * 10 - 10, 110 + k * 6, 56 - k * 8, 0.4, Math.PI - 0.3);
      ctx.stroke();
    }
    ctx.fillStyle = '#161018';
    text(ctx, '拉麺', S / 2, 205, 80, '#161018');
    text(ctx, 'KABUKI NOODLE', S / 2, 246, 16, '#c01c2e');
  } else if (d === 2) {
    ctx.fillStyle = '#e2bb25';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#15131b';
    for (let k = -S; k < S * 2; k += 58) {
      ctx.save();
      ctx.translate(k, 0);
      ctx.rotate(-0.5);
      ctx.fillRect(0, -40, 22, S * 1.6);
      ctx.restore();
    }
    ctx.fillStyle = '#15131b';
    ctx.fillRect(10, 80, S - 20, 96);
    text(ctx, '立入禁止', S / 2, 128, 54, '#e2bb25');
    text(ctx, 'KEEP OUT', S / 2, 216, 24, '#15131b');
  } else if (d === 3) {
    ctx.fillStyle = '#0b0712';
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = '#c9a24a';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, S - 16, S - 16);
    text(ctx, 'HOST CLUB', S / 2, 52, 24, '#c9a24a');
    text(ctx, '月', S / 2, 138, 112, '#f0d497');
    text(ctx, '月夜  -TSUKIYO-', S / 2, 218, 20, '#ff2e88');
  } else if (d === 4) {
    ctx.fillStyle = '#e9e2d0';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#121016';
    ctx.font = jpFont(40);
    ctx.textAlign = 'center';
    ctx.fillText('NO', S / 2, 70);
    ctx.fillText('FUTURE', S / 2, 114);
    ctx.strokeStyle = '#c02038';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(24, 140);
    ctx.lineTo(S - 20, 122);
    ctx.stroke();
    text(ctx, '未来は無い', S / 2, 192, 32, '#121016');
    text(ctx, '2099', S / 2, 232, 24, '#c02038');
  } else if (d === 5) {
    const gr = ctx.createLinearGradient(0, 0, 0, S);
    gr.addColorStop(0, '#ff2e88');
    gr.addColorStop(1, '#5d0c3c');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#eaf6ff';
    ctx.beginPath();
    ctx.ellipse(S / 2, 76, 24, 34, 0.3, 0, TAU);
    ctx.fill();
    ctx.fillRect(S / 2 - 5, 104, 10, 40);
    text(ctx, 'カラオケ', S / 2, 190, 54, '#eaf6ff');
    text(ctx, '24H  /  ALL NIGHT', S / 2, 232, 22, '#22e6ff');
  } else if (d === 6) {
    ctx.fillStyle = '#07101d';
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = 'rgba(34,230,255,0.55)';
    ctx.lineWidth = 2;
    for (let k = 0; k < 8; k++) {
      ctx.beginPath();
      ctx.moveTo(20 + k * 30, 20);
      ctx.lineTo(20 + k * 30, S - 20);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(20, 30 + k * 30);
      ctx.lineTo(S - 20, 30 + k * 30);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(4,8,16,0.85)';
    ctx.fillRect(30, 50, S - 60, 150);
    text(ctx, '電脳', S / 2, 124, 84, '#22e6ff');
    text(ctx, 'C Y B E R - N E T', S / 2, 224, 22, '#8d4bff');
  } else if (d === 7) {
    ctx.fillStyle = '#1c0a2e';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#ff2e88';
    ctx.beginPath();
    ctx.moveTo(S / 2, 130);
    ctx.bezierCurveTo(S / 2 - 80, 70, 20, 150, S / 2, 208);
    ctx.bezierCurveTo(S - 20, 150, S / 2 + 80, 70, S / 2, 130);
    ctx.fill();
    text(ctx, 'LOVE', S / 2, 46, 40, '#eaf6ff');
    text(ctx, 'HOTEL', S / 2, 234, 34, '#c9a24a');
  } else if (d === 8) {
    ctx.fillStyle = '#0b0d24';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#e9e5d6';
    ctx.beginPath();
    ctx.ellipse(S / 2, 94, 76, 42, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1b9bd0';
    ctx.beginPath();
    ctx.arc(S / 2, 94, 22, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#05060d';
    ctx.beginPath();
    ctx.arc(S / 2, 94, 10, 0, TAU);
    ctx.fill();
    text(ctx, '占い', S / 2, 190, 62, '#ffb43d');
    text(ctx, 'YOUR LUCK / 300¥', S / 2, 236, 18, '#8d4bff');
  } else if (d === 9) {
    ctx.fillStyle = '#f0c93a';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#161018';
    text(ctx, 'SALE', S / 2, 66, 58, '#161018');
    text(ctx, '90%', S / 2, 140, 80, '#c01c2e');
    text(ctx, '全品  /  EVERYTHING', S / 2, 206, 24, '#161018');
    ctx.fillStyle = '#161018';
    for (let k = 0; k < 16; k++) ctx.fillRect(26 + k * 13, 228, 5 + (k % 3) * 3, 18);
  } else if (d === 10) {
    ctx.fillStyle = '#efe9da';
    ctx.fillRect(0, 0, S, S);
    text(ctx, '迷子', S / 2, 35, 40, '#b32230');
    ctx.fillStyle = '#161018';
    ctx.beginPath();
    ctx.ellipse(S / 2, 120, 46, 30, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(S / 2 - 22, 90);
    ctx.lineTo(S / 2 - 10, 62);
    ctx.lineTo(S / 2 + 4, 90);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(S / 2 + 32, 96);
    ctx.lineTo(S / 2 + 44, 66);
    ctx.lineTo(S / 2 + 50, 98);
    ctx.fill();
    text(ctx, 'MISSING', S / 2, 168, 22, '#161018');
    text(ctx, '03-2099-0911', S / 2, 204, 24, '#b32230');
    text(ctx, 'REWARD 50,000', S / 2, 234, 16, '#161018');
  } else if (d === 11) {
    ctx.fillStyle = '#0c2418';
    ctx.fillRect(0, 0, S, S);
    for (let k = 0; k < 40; k++) {
      ctx.fillStyle = k % 5 === 0 ? '#ffb43d' : 'rgba(230,240,160,0.25)';
      ctx.beginPath();
      ctx.arc(20 + rng() * (S - 40), 60 + rng() * (S - 100), 5 + rng() * 7, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#c9a24a';
    text(ctx, 'PACHINKO', S / 2, 120, 40, '#c9a24a');
    text(ctx, 'パチンコ', S / 2, 176, 48, '#7dffb0');
    text(ctx, 'NEW MACHINE', S / 2, 224, 18, '#ffb43d');
  } else if (d === 12) {
    ctx.fillStyle = '#111611';
    ctx.fillRect(0, 0, S, S);
    ctx.strokeStyle = '#7dffb0';
    ctx.fillStyle = '#7dffb0';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(S / 2, 100, 54, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(S / 2, 100, 22, 0, TAU);
    ctx.stroke();
    for (let k = 0; k < 3; k++) {
      const a = -Math.PI / 2 + k * TAU / 3;
      ctx.beginPath();
      ctx.arc(S / 2 + Math.cos(a) * 46, 100 + Math.sin(a) * 46, 18, 0, TAU);
      ctx.fill();
    }
    text(ctx, 'BIO', S / 2, 194, 48, '#7dffb0');
    text(ctx, '危険 / CONTAINMENT', S / 2, 236, 18, '#eaf6ff');
  } else if (d === 13) {
    ctx.fillStyle = '#051024';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#dfe9de';
    ctx.beginPath();
    ctx.arc(S / 2, 92, 62, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(12,20,40,0.25)';
    ctx.beginPath();
    ctx.arc(S / 2 - 18, 82, 14, 0, TAU);
    ctx.arc(S / 2 + 22, 110, 9, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#161018';
    ctx.fillRect(0, 196, S, 60);
    ctx.fillStyle = '#22e6ff';
    for (let k = 0; k < 20; k++) ctx.fillRect(8 + k * 12, 196 + (k % 3) * 12, 4, 8);
    text(ctx, '深夜', S / 2, 242, 42, '#eaf6ff');
  } else if (d === 14) {
    ctx.fillStyle = '#1a0d08';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#f1e6cd';
    ctx.beginPath();
    ctx.moveTo(70, 112);
    ctx.lineTo(S - 68, 112);
    ctx.lineTo(S - 86, 214);
    ctx.lineTo(88, 214);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#b32230';
    ctx.fillRect(82, 122, S - 164, 22);
    text(ctx, 'HOT', S / 2, 136, 26, '#f1e6cd');
    text(ctx, '自販機', S / 2, 58, 30, '#ffb43d');
    text(ctx, 'STEAM / 24H', S / 2, 242, 18, '#e2bb25');
  } else {
    ctx.fillStyle = '#f2efe6';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#0c3d2a';
    text(ctx, '現金', S / 2, 74, 66, '#0c3d2a');
    text(ctx, 'CASH ONLY', S / 2, 148, 30, '#161018');
    ctx.fillStyle = 'rgba(102,214,168,0.5)';
    ctx.fillRect(20, 176, S - 40, 8);
    ctx.fillStyle = '#161018';
    for (let k = 0; k < 26; k++) ctx.fillRect(18 + k * 17, 206, 3 + ((k * 7) % 7), 26);
  }

  // grime streaks
  for (let k = 0; k < 22; k++) {
    ctx.fillStyle = 'rgba(0,0,0,' + (0.02 + rng() * 0.05).toFixed(3) + ')';
    ctx.fillRect(rng() * S, rng() * S, rng() * 34 + 1, rng() * 2.5 + 1);
  }
  if (rng() < 0.55) drawTape(ctx, S, rng);
  drawTears(ctx, S, rng, (rng() * 4) | 0);
  ctx.restore();
}

function drawGraffiti(ctx, i, S) {
  const words = ['NEO', '蛇', 'WAVE', '零'];
  const cols = ['#22e6ff', '#ff2e88', '#ffb43d', '#7dffb0'];
  ctx.save();
  ctx.translate(S / 2, S / 2 + 10);
  ctx.rotate(-0.10 + (i % 4) * 0.05);
  ctx.font = jpFont(i === 1 || i === 3 ? 158 : 118);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 11;
  ctx.strokeStyle = 'rgba(3,5,11,0.92)';
  ctx.strokeText(words[i], 0, 0);
  ctx.fillStyle = cols[i];
  ctx.fillText(words[i], 0, 0);
  // underline swoosh + drips
  ctx.strokeStyle = cols[i];
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(-88, 76);
  ctx.quadraticCurveTo(0, 96, 94, 66);
  ctx.stroke();
  ctx.fillStyle = cols[i];
  for (let k = 0; k < 5; k++) {
    ctx.fillRect(-70 + k * 35, 76 + (k % 2) * 7, 4, 14 + (k % 3) * 15);
  }
  // crown / star accent
  ctx.fillStyle = 'rgba(234,246,255,0.8)';
  ctx.beginPath();
  ctx.arc(-96, -96, 5, 0, TAU);
  ctx.arc(96, -100, 4, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawSticker(ctx, i, S) {
  const rng = mulberry32(0x900 + i);
  const palette = ['#22e6ff', '#ff2e88', '#ffb43d', '#7dffb0', '#eaf6ff'];
  const c = palette[i % palette.length];
  ctx.save();
  ctx.translate(S / 2, S / 2);
  if (i % 3 === 0) {
    ctx.fillStyle = 'rgba(6,9,16,0.85)';
    ctx.beginPath();
    ctx.arc(0, 0, S * 0.38, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = c;
    ctx.lineWidth = 4;
    ctx.stroke();
  } else if (i % 3 === 1) {
    ctx.fillStyle = c;
    ctx.fillRect(-S * 0.4, -S * 0.26, S * 0.8, S * 0.52);
    ctx.fillStyle = 'rgba(5,8,13,0.86)';
    ctx.fillRect(-S * 0.34, -S * 0.2, S * 0.68, S * 0.4);
  } else {
    ctx.strokeStyle = c;
    ctx.lineWidth = 4;
    ctx.strokeRect(-S * 0.38, -S * 0.38, S * 0.76, S * 0.76);
  }
  const glyphs = ['毒', '24', 'NO', '★', '波', 'X', '目', 'RAD', '◎', '走', '7', '愛', '∅', 'Z', '虫', '全'];
  ctx.fillStyle = i % 3 === 1 ? c : c;
  ctx.font = jpFont(S * 0.46);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(glyphs[i % glyphs.length], 0, 0);
  ctx.fillStyle = 'rgba(234,246,255,0.65)';
  if (i % 4 === 0) ctx.fillRect(-S * 0.3, -S * 0.46, rng() * S * 0.5 + 8, 2);
  ctx.restore();
}

function roughStroke(ctx, path, color, width, jitter) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  for (let k = 0; k < 3; k++) {
    ctx.beginPath();
    path(jitter() * 2 - 1, jitter() * 2 - 1);
    ctx.stroke();
  }
}

function drawChalk(ctx, i, S) {
  const rng = mulberry32(0x5100 + i);
  const c = i < 2 ? 'rgba(232,240,224,0.82)' : 'rgba(240,198,120,0.82)';
  ctx.save();
  ctx.translate(10, 6);
  if (i === 0) {
    roughStroke(ctx, (jx, jy) => {
      ctx.moveTo(20, S - 26);
      ctx.lineTo(S - 24, S - 26);
      ctx.moveTo(S - 38, S - 58);
      ctx.lineTo(S - 24, S - 26);
      ctx.lineTo(S - 46, S - 2);
    }, c, 9, () => rng());
  } else if (i === 1) {
    roughStroke(ctx, (jx) => {
      ctx.moveTo(22, 22);
      ctx.lineTo(S - 22, S - 22);
      ctx.moveTo(S - 22, 22);
      ctx.lineTo(22, S - 22);
    }, c, 10, () => rng());
  } else if (i === 2) {
    roughStroke(ctx, (jx) => {
      ctx.arc(S / 2, S / 2, S * 0.3, 0.3, Math.PI * 1.85);
    }, c, 128 * 0.07, () => rng());
    roughStroke(ctx, () => {
      ctx.moveTo(S * 0.66, S * 0.36);
      ctx.lineTo(S * 0.82, S * 0.5);
      ctx.lineTo(S * 0.62, S * 0.6);
    }, c, 8, () => rng());
  } else {
    ctx.save();
    ctx.rotate(-0.1);
    ctx.fillStyle = c;
    ctx.font = jpFont(S * 0.52);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('出口', S / 2, S * 0.44);
    ctx.font = jpFont(S * 0.16);
    ctx.fillText('EXIT', S / 2, S * 0.78);
    ctx.restore();
  }
  ctx.restore();
}

function drawRoad(ctx, i, S) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, S, S);
  ctx.clip();
  const white = 'rgba(225,235,244,0.86)';
  if (i === 0) {
    ctx.fillStyle = white;
    ctx.fillRect(S * 0.42, 16, S * 0.16, S - 32);
  } else if (i === 1) {
    ctx.fillStyle = white;
    ctx.fillRect(S * 0.43, S * 0.34, S * 0.14, S * 0.56);
    ctx.beginPath();
    ctx.moveTo(S * 0.5, 16);
    ctx.lineTo(S * 0.78, S * 0.36);
    ctx.lineTo(S * 0.22, S * 0.36);
    ctx.closePath();
    ctx.fill();
  } else if (i === 2) {
    ctx.strokeStyle = 'rgba(225,235,244,0.5)';
    ctx.lineWidth = 18;
    for (let k = -S; k < S * 2; k += 48) {
      ctx.beginPath();
      ctx.moveTo(k, S);
      ctx.lineTo(k + S, 0);
      ctx.stroke();
    }
  } else if (i === 3) {
    ctx.fillStyle = white;
    ctx.font = jpFont(72);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('止まれ', S / 2, S / 2);
  } else if (i === 4) {
    ctx.strokeStyle = 'rgba(236,190,58,0.9)';
    ctx.lineWidth = 16;
    ctx.beginPath();
    for (let y = 14; y < S - 14; y += 32) {
      const x = (y / 32) % 2 === 0 ? 34 : S - 34;
      if (y === 14) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  } else if (i === 5) {
    ctx.fillStyle = 'rgba(236,190,58,0.88)';
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        ctx.beginPath();
        ctx.arc(24 + x * 30, 24 + y * 30, 7, 0, TAU);
        ctx.fill();
      }
    }
  } else if (i === 6) {
    ctx.strokeStyle = white;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(S * 0.28, 20);
    ctx.lineTo(S * 0.28, S - 20);
    ctx.moveTo(S * 0.28, 20);
    ctx.lineTo(S * 0.62, 20);
    ctx.moveTo(S * 0.28, S * 0.48);
    ctx.lineTo(S * 0.62, S * 0.48);
    ctx.stroke();
    ctx.fillStyle = 'rgba(236,190,58,0.88)';
    ctx.font = jpFont(52);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('P', S * 0.7, S * 0.34);
  } else {
    ctx.strokeStyle = white;
    ctx.lineWidth = 8;
    ctx.strokeRect(18, 46, S - 36, S - 92);
    ctx.fillStyle = white;
    ctx.font = jpFont(58);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BUS', S / 2, S * 0.4);
    ctx.font = jpFont(22);
    ctx.fillText('ONLY', S / 2, S * 0.6);
  }
  ctx.restore();
}

function drawNews(ctx, i, S, rng) {
  const flyer = i >= 2;
  if (flyer) {
    const gr = ctx.createLinearGradient(0, 0, S, S);
    gr.addColorStop(0, i === 2 ? '#22e6ff' : '#ff2e88');
    gr.addColorStop(1, '#101525');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = 'rgba(9,12,20,0.78)';
    ctx.fillRect(14, 14, S - 28, S - 28);
    text(ctx, i === 2 ? 'LIVE' : 'CLUB', S / 2, 84, 62, i === 2 ? '#22e6ff' : '#ff2e88');
    text(ctx, i === 2 ? 'NEO KABUKI' : 'VOID / 2099', S / 2, 142, 24, '#eaf6ff');
    text(ctx, i === 2 ? 'TODAY 23:00' : 'DOORS 22:00', S / 2, 186, 22, '#ffb43d');
    for (let k = 0; k < 10; k++) {
      ctx.fillStyle = 'rgba(234,246,255,' + (0.06 + rng() * 0.14).toFixed(3) + ')';
      ctx.fillRect(22, 204 + k * 6, S - 44, 2);
    }
  } else {
    ctx.fillStyle = '#e6e0d2';
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = '#14121a';
    ctx.font = jpFont(30);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(i === 0 ? 'TOKYO 2099' : '夜の街', 16, 34);
    ctx.fillRect(16, 54, S - 32, 2);
    for (let c = 0; c < 3; c++) {
      for (let k = 0; k < 18; k++) {
        ctx.fillStyle = 'rgba(20,18,26,' + (0.14 + rng() * 0.14).toFixed(3) + ')';
        ctx.fillRect(16 + c * 78, 66 + k * 8, 62 - (k % 4) * 10, 2);
      }
    }
    ctx.fillStyle = '#b32230';
    ctx.fillRect(16, 214, S - 32, 26);
    text(ctx, '電脳新聞', S / 2, 227, 16, '#e6e0d2');
  }
}

function drawMask(ctx, i, S, rng) {
  ctx.save();
  ctx.translate(S / 2, S / 2);
  ctx.rotate((rng() - 0.5) * 0.4);
  ctx.fillStyle = 'rgba(238,242,240,0.96)';
  ctx.beginPath();
  ctx.ellipse(0, 0, S * 0.3, S * 0.22, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,36,46,0.5)';
  ctx.lineWidth = 2;
  for (let k = 0; k < 4; k++) {
    ctx.beginPath();
    ctx.moveTo(-S * 0.24, -S * 0.12 + k * S * 0.08);
    ctx.lineTo(S * 0.24, -S * 0.12 + k * S * 0.08);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(210,218,224,0.85)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(-S * 0.4, 0, S * 0.14, Math.PI * 0.6, Math.PI * 1.4);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(S * 0.4, 0, S * 0.14, -Math.PI * 0.4, Math.PI * 0.4);
  ctx.stroke();
  ctx.restore();
}

function drawLeaf(ctx, i, S, rng) {
  const cols = [['#b5712c', '#7d8f3c'], ['#8e3a2c', '#c78a35'], ['#6f8a3a', '#a4a23e'], ['#9a5a2c', '#5b6e32']];
  const pair = cols[i];
  for (let k = 0; k < 6; k++) {
    ctx.save();
    ctx.translate(S * (0.25 + rng() * 0.5), S * (0.25 + rng() * 0.5));
    ctx.rotate(rng() * TAU);
    ctx.fillStyle = k % 2 === 0 ? pair[0] : pair[1];
    ctx.beginPath();
    ctx.ellipse(0, 0, S * (0.1 + rng() * 0.1), S * (0.035 + rng() * 0.04), 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(12,15,18,0.35)';
    ctx.fillRect(-S * 0.13, 0, S * 0.26, 1.5);
    ctx.restore();
  }
}

function drawGrate(ctx, w, h) {
  ctx.fillStyle = 'rgba(5,7,11,0.88)';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(120,136,150,0.30)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, w - 4, h - 4);
  for (let y = 10; y < h - 8; y += 12) {
    ctx.fillStyle = 'rgba(112,130,146,0.26)';
    ctx.fillRect(8, y, w - 16, 3);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(8, y + 3, w - 16, 5);
  }
  const gr = ctx.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, 'rgba(0,0,0,0.4)');
  gr.addColorStop(0.5, 'rgba(0,0,0,0)');
  gr.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, w, h);
}

function drawHalo(ctx, S) {
  const gr = ctx.createRadialGradient(S / 2, S / 2, S * 0.08, S / 2, S / 2, S * 0.48);
  gr.addColorStop(0, 'rgba(2,4,8,0.65)');
  gr.addColorStop(0.6, 'rgba(2,4,8,0.28)');
  gr.addColorStop(1, 'rgba(2,4,8,0)');
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, S, S);
}

function buildAtlas() {
  const { canvas, ctx } = makeCanvas(AT, AT);
  ctx.clearRect(0, 0, AT, AT);
  const rng = mulberry32(0x1a71e5);

  for (let i = 0; i < 16; i++) {
    ctx.save();
    ctx.translate((i % 4) * 256, ((i / 4) | 0) * 256);
    drawPoster(ctx, i, 256, rng);
    ctx.restore();
  }
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate(1024 + (i % 2) * 256, ((i / 2) | 0) * 256);
    drawGraffiti(ctx, i, 256);
    ctx.restore();
  }
  for (let i = 0; i < 16; i++) {
    ctx.save();
    ctx.translate(1536 + (i % 4) * 64, ((i / 4) | 0) * 64);
    drawSticker(ctx, i, 64);
    ctx.restore();
  }
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate(1792 + (i % 2) * 128, ((i / 2) | 0) * 128);
    drawChalk(ctx, i, 128);
    ctx.restore();
  }
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.translate(1024 + (i % 4) * 256, 512 + ((i / 4) | 0) * 256);
    drawRoad(ctx, i, 256);
    ctx.restore();
  }
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate((i % 2) * 256, 1024 + ((i / 2) | 0) * 256);
    drawNews(ctx, i, 256, rng);
    ctx.restore();
  }
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate(512 + (i % 2) * 128, 1024 + ((i / 2) | 0) * 128);
    drawMask(ctx, i, 128, rng);
    ctx.restore();
  }
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate(768 + (i % 2) * 128, 1024 + ((i / 2) | 0) * 128);
    drawLeaf(ctx, i, 128, rng);
    ctx.restore();
  }
  ctx.save();
  ctx.translate(0, 1280);
  drawGrate(ctx, 512, 256);
  ctx.restore();
  ctx.save();
  ctx.translate(512, 1280);
  drawHalo(ctx, 256);
  ctx.restore();

  return canvas;
}

// ---------------------------------------------------------------------------
// Hologram ad canvas (animated, redrawn at <= 10fps)
// ---------------------------------------------------------------------------
function makeHolo() {
  const { canvas, ctx } = makeCanvas(512, 256);
  const tex = canvasTexture(canvas);
  return { canvas, ctx, tex };
}

function drawHolo(h, t) {
  const { ctx } = h;
  ctx.clearRect(0, 0, 512, 256);

  // left: neon floor directory
  ctx.save();
  ctx.translate(0, 0);
  ctx.fillStyle = 'rgba(6,14,28,0.55)';
  ctx.fillRect(10, 10, 236, 236);
  ctx.strokeStyle = 'rgba(34,230,255,0.9)';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 236, 236);
  const spin = t * 8;
  ctx.strokeStyle = 'rgba(34,230,255,0.45)';
  ctx.lineWidth = 2;
  for (let k = 0; k < 12; k++) {
    const a = spin * D2R + k * TAU / 12;
    ctx.beginPath();
    ctx.arc(128, 112, 78, a, a + 0.15);
    ctx.stroke();
  }
  text(ctx, '地下街', 128, 96, 46, '#22e6ff');
  text(ctx, 'B1F  /  NEO-KABUKI', 128, 148, 18, '#eaf6ff');
  text(ctx, '↓  SHOPPING  ↓', 128, 186, 16, '#ff2e88');
  ctx.fillStyle = 'rgba(34,230,255,0.16)';
  const scan = (t * 80) % 256;
  ctx.fillRect(0, scan, 256, 10);
  ctx.restore();

  // right: sale / fortune ticker
  ctx.save();
  ctx.translate(256, 0);
  ctx.fillStyle = 'rgba(20,6,20,0.5)';
  ctx.fillRect(10, 10, 236, 236);
  ctx.strokeStyle = 'rgba(255,46,136,0.9)';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 236, 236);
  text(ctx, '占い', 128, 64, 34, '#ffb43d');
  text(ctx, '今日の運勢', 128, 106, 24, '#eaf6ff');
  const blink = Math.sin(t * 6) > 0 ? 1 : 0.25;
  ctx.fillStyle = blink > 0.5 ? 'rgba(255,46,136,0.6)' : 'rgba(255,46,136,0.15)';
  ctx.fillRect(34, 138, 188, 40);
  text(ctx, '大吉', 128, 158, 30, '#eaf6ff');
  text(ctx, 'LUCK  +2099', 128, 206, 20, '#22e6ff');
  ctx.fillStyle = 'rgba(234,246,255,0.22)';
  for (let k = 0; k < 6; k++) ctx.fillRect(18, 218 + k * 4, 210, 1);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Builder helpers
// ---------------------------------------------------------------------------
function buildMesh(g, material, name) {
  if (!g.p.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(g.c, 3));
  if (g.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
  geo.setIndex(g.i);
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = name;
  return mesh;
}

function nearestGlow(z) {
  let best = PALETTE.cyan;
  let dist = 1e9;
  for (const b of LAYOUT.buildings) {
    const d = Math.abs(b.z - z);
    if (d < dist) {
      dist = d;
      best = b.shop.glow;
    }
  }
  return best;
}

function paperGeo(cell, w, h) {
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) > 0.5 ? cell[2] : cell[0], uv.getY(i) > 0.5 ? cell[3] : cell[1]);
  }
  uv.needsUpdate = true;
  return geo;
}

// ---------------------------------------------------------------------------
// Main export
// ---------------------------------------------------------------------------
export function createDetail() {
  const group = new THREE.Group();
  group.name = 'detail';
  const rng = mulberry32(0x51ee7a);

  const solid = makeGeo(false);
  const emis = makeGeo(false);
  const ledsA = makeGeo(false);
  const ledsB = makeGeo(false);
  const decal = makeGeo(true);

  const sidePick = () => (rng() < 0.5 ? -1 : 1);
  const range = (a, b) => a + rng() * (b - a);
  const zNear = () => -124 + rng() * 168;

  // ---- wall art -----------------------------------------------------------
  for (let i = 0; i < 20; i++) {
    const side = i % 2 ? 'L' : 'R';
    const w = range(0.78, 1.55);
    const hgt = w * range(1.25, 1.5);
    const z = range(-122, 42);
    const y = range(0.82, 3.15);
    wallDecal(decal, side, z, y, w, hgt, posterUV((i * 7 + 3) % 16), PALETTE.paper, range(0.55, 0.92), range(-0.02, 0.02));
  }
  for (let i = 0; i < 12; i++) {
    const side = i % 2 ? 'L' : 'R';
    const w = range(1.5, 3.1);
    const hgt = w * range(0.5, 0.78);
    const z = range(-124, 44);
    const y = range(0.62, 2.9);
    wallDecal(decal, side, z, y, w, hgt, graffitiUV(i % 4), 0xffffff, range(0.7, 1.25), range(-0.03, 0.03));
  }
  for (let i = 0; i < 28; i++) {
    const side = i % 2 ? 'L' : 'R';
    const s = range(0.13, 0.3);
    wallDecal(decal, side, range(-124, 44), range(0.55, 2.7), s, s, stickerUV(i % 16), 0xffffff, range(0.8, 1.2));
  }
  for (let i = 0; i < 6; i++) {
    const side = i % 2 ? 'L' : 'R';
    const s = range(0.5, 0.95);
    wallDecal(decal, side, range(-120, 40), range(0.7, 2.5), s, s, chalkUV(i % 4), 0xbfeaff, range(0.8, 1.25), range(-0.06, 0.06));
  }

  // ---- ground decals ------------------------------------------------------
  // centre dashed lane line
  for (let z = 40; z > -80; z -= 7) {
    groundDecal(decal, 0, z, 0.18, 3.1, roadUV(0), 0xffffff, 0.9, 0, 0.021);
  }
  // lane arrows
  for (const [x, z] of [[3.15, 23], [-3.15, 8], [3.15, -12], [-3.15, -44], [3.15, -62]]) {
    groundDecal(decal, x, z, 1.35, 2.6, roadUV(1), 0xffffff, 0.8, Math.PI, 0.022);
  }
  // stop text + hatch
  groundDecal(decal, 3.0, -80.5, 1.5, 2.1, roadUV(3), 0xffffff, 0.9, 0, 0.022);
  groundDecal(decal, -6.3, 30, 2.2, 4.5, roadUV(2), 0xffffff, 0.5, 0, 0.021);
  // yellow zigzag no-parking
  for (const [x, z] of [[-7.12, 32], [7.12, 16], [-7.12, -26], [7.12, -72]]) {
    groundDecal(decal, x, z, 0.5, 12, roadUV(4), 0xffffff, 0.85, 0, 0.023);
  }
  // parking bay / bus markings
  groundDecal(decal, 6.55, 4, 1.6, 2.2, roadUV(6), 0xffffff, 0.8, 0, 0.022);
  groundDecal(decal, 6.4, 38, 1.4, 2.4, roadUV(7), 0xffffff, 0.75, 0, 0.022);
  // tactile paving at the far crossing
  for (const s of [-1, 1]) {
    groundDecal(decal, s * 9.7, -83.2, 3.6, 0.4, roadUV(5), 0xffffff, 0.75, 0, 0.188);
  }

  // trench drains + wet halos in the gutter
  const drainZ = [45, 12, -18, -47, -81, -108];
  for (let i = 0; i < drainZ.length; i++) {
    const s = i % 2 ? 1 : -1;
    const z = drainZ[i];
    const y = 0.023;
    groundDecal(decal, s * 7.22, z, 0.48, 2.7, GRATE_UV, 0xffffff, 1, 0, y);
    groundDecal(decal, s * 7.2, z, 1.25, 3.6, HALO_UV, 0x9fb4c8, 0.6, 0, y + 0.001);
  }
  // shallow darkness around the street's storm drains
  for (let z = 50; z > -128; z -= 21) {
    groundDecal(decal, -7.86, z, 1.2, 1.55, HALO_UV, 0x9fb4c8, 0.8, 0, 0.191);
    groundDecal(decal, 7.86, z + 9, 1.2, 1.55, HALO_UV, 0x9fb4c8, 0.8, 0, 0.191);
  }
  // wet halos under larger litter clusters
  for (let i = 0; i < 22; i++) {
    const x = sidePick() * range(7.9, 11.4);
    const z = zNear();
    groundDecal(decal, x, z, range(0.8, 1.8), range(0.7, 1.5), HALO_UV, 0x9fb4c8, 0.65, rng() * TAU, 0.181);
  }
  // flyers & newspapers on the sidewalk
  for (let i = 0; i < 16; i++) {
    const x = sidePick() * range(7.9, 11.4);
    const w = range(0.42, 0.66);
    groundDecal(decal, x, zNear(), w, w * range(1.2, 1.5), newsUV(i % 4), 0xffffff, range(0.6, 0.9), rng() * TAU, 0.186);
  }
  for (let i = 0; i < 10; i++) {
    groundDecal(decal, sidePick() * range(7.9, 11.5), zNear(), 0.3, 0.42, newsUV(2 + (i % 2)), 0xffffff, range(0.55, 0.8), rng() * TAU, 0.187);
  }
  // discarded masks
  for (let i = 0; i < 12; i++) {
    groundDecal(decal, sidePick() * range(7.9, 11.4), zNear(), range(0.15, 0.2), range(0.11, 0.15), maskUV(i % 4), 0xffffff, range(0.6, 0.85), rng() * TAU, 0.188);
  }
  // wet leaves
  for (let i = 0; i < 90; i++) {
    const x = sidePick() * range(7.75, 11.6);
    const z = zNear();
    groundDecal(decal, x, z, range(0.14, 0.22), range(0.1, 0.16), leafUV(i % 4), 0xffffff, range(0.5, 0.9), rng() * TAU, 0.187);
  }
  // chalk arrows
  for (let i = 0; i < 8; i++) {
    const s = range(0.5, 0.85);
    groundDecal(decal, sidePick() * range(8.4, 11.1), zNear(), s, s, chalkUV(i % 4), 0xffffff, range(0.5, 0.82), rng() * TAU, 0.189);
  }

  // ---- litter (solid) -----------------------------------------------------
  const clusters = [];
  for (let i = 0; i < 12; i++) {
    clusters.push({ x: sidePick() * range(7.8, 11.3), z: zNear() });
  }
  const clusterAt = () => clusters[(rng() * clusters.length) | 0];

  // aluminium cans
  for (let i = 0; i < 34; i++) {
    const c = clusterAt();
    const x = c.x + range(-1.1, 1.1);
    const z = c.z + range(-0.8, 0.8);
    const col = [0xb8c4c8, 0xc23a48, 0x3a70c2, 0xb8a13a, 0x2f8a5c][i % 5];
    if (rng() < 0.55) {
      pushCyl(solid, x, 0.215, z, 0.032, 0.032, 0.115, 7, col, 0.9, Math.PI / 2, 0, rng() * TAU);
    } else {
      pushCyl(solid, x, 0.185, z, 0.032, 0.032, 0.115, 7, col, 0.9);
    }
  }
  // bottles
  for (let i = 0; i < 22; i++) {
    const c = clusterAt();
    const x = c.x + range(-1.2, 1.2);
    const z = c.z + range(-1, 1);
    const col = [0x2f5a3a, 0x243a54, 0x503a24, 0x2a6a58][i % 4];
    const lying = rng() < 0.62;
    const yaw = rng() * TAU;
    if (lying) {
      pushCyl(solid, x, 0.226, z, 0.045, 0.045, 0.16, 7, col, 1.1, Math.PI / 2, 0, yaw);
      pushCyl(solid, x - 0.165 * Math.cos(yaw), 0.226, z + 0.165 * Math.sin(yaw), 0.018, 0.014, 0.06, 6, 0xacc8bf, 1.1, Math.PI / 2, 0, yaw);
    } else {
      pushCyl(solid, x, 0.185, z, 0.045, 0.043, 0.16, 7, col, 1.1);
      pushCyl(solid, x, 0.345, z, 0.017, 0.015, 0.055, 6, 0xacc8bf, 1.1);
    }
  }
  // ramen cups
  for (let i = 0; i < 16; i++) {
    const c = clusterAt();
    const x = c.x + range(-0.9, 0.9);
    const z = c.z + range(-0.7, 0.7);
    pushCyl(solid, x, 0.186, z, 0.055, 0.074, 0.1, 8, 0xd7c49a, 1.0);
    pushCyl(solid, x, 0.286, z, 0.078, 0.078, 0.012, 8, i % 3 === 0 ? 0xc23a48 : 0xe6e0d2, 0.9);
    pushCyl(solid, x, 0.298, z, 0.023, 0.03, 0.018, 6, 0x2a2a2e, 0.8);
  }
  // cigarettes
  for (let i = 0; i < 54; i++) {
    const x = sidePick() * range(7.7, 11.5);
    const z = zNear();
    const yaw = rng() * TAU;
    pushCyl(solid, x, 0.196, z, 0.014, 0.014, 0.075, 3, 0xd8cfb8, 0.9, Math.PI / 2, 0, yaw);
    pushCyl(solid, x - 0.045 * Math.cos(yaw), 0.196, z + 0.045 * Math.sin(yaw), 0.0145, 0.0145, 0.022, 3, 0x7a5a3a, 0.8, Math.PI / 2, 0, yaw);
  }
  // chewing gum
  for (let i = 0; i < 44; i++) {
    const x = sidePick() * range(7.8, 11.6);
    const z = zNear();
    const col = [0x8a8f96, 0x5b5f66, 0x93606a, 0x6f7a68][i % 4];
    pushCyl(solid, x, 0.182, z, range(0.022, 0.034), range(0.016, 0.025), 0.008, 5, col, 1.1);
  }
  // cardboard sheets
  for (let i = 0; i < 9; i++) {
    const s = i % 2 ? 1 : -1;
    const x = s * range(10.2, 11.2);
    const z = zNear();
    const a = rng() * TAU;
    pushBox(solid, x, 0.196, z, range(0.55, 1.0), 0.03, range(0.35, 0.65), 0x6a5138, 1.1, a);
    if (rng() < 0.5) {
      pushBox(solid, x + range(-0.2, 0.2), 0.228, z + range(-0.2, 0.2), range(0.4, 0.7), 0.028, range(0.25, 0.5), 0x7a5f42, 1.1, a + range(-0.4, 0.4));
    }
  }
  // broken umbrellas
  for (let i = 0; i < 3; i++) {
    const s = i % 2 ? 1 : -1;
    const x = s * range(8.3, 10.8);
    const z = zNear();
    const yaw = rng() * TAU;
    pushCyl(solid, x, 0.19, z, 0.52, 0.05, 0.15, 8, 0x24202c, 1.0);
    pushCyl(solid, x, 0.19, z, 0.035, 0.028, 0.4, 5, 0x5a6068, 1.0, 0, 0, 0);
    pushBox(solid, x, 0.34, z, 0.72, 0.035, 0.05, 0x5a6068, 1.0, yaw);
    pushBox(solid, x + Math.cos(yaw) * 0.32, 0.25, z + Math.sin(yaw) * 0.32, 0.36, 0.03, 0.04, 0x5a6068, 1.0, yaw + 0.5);
  }
  // static plastic bags
  for (let i = 0; i < 5; i++) {
    pushBlob(solid, sidePick() * range(8.1, 11.3), 0.32, zNear(), range(0.14, 0.24), range(0.1, 0.17), range(0.1, 0.18), 0xc7d2d9, 1.0, rng() * TAU);
  }

  // ---- street furniture ---------------------------------------------------
  // parking meters
  for (const [s, z] of [[1, 6], [-1, -20], [1, -46], [-1, -74]]) {
    const x = s * 7.95;
    pushCyl(solid, x, 0.18, z, 0.055, 0.045, 1.2, 6, 0x30343c, 1.0);
    pushBox(solid, x, 1.58, z, 0.26, 0.34, 0.2, 0x3d4652, 1.0);
    pushBox(emis, x, 1.65, z + 0.101, 0.16, 0.13, 0.012, 0x1effa8, 1.7);
    pushBox(emis, x, 1.52, z - 0.101, 0.12, 0.09, 0.012, 0x22e6ff, 1.2);
    pushBox(solid, x, 1.36, z, 0.18, 0.12, 0.04, 0x20242c, 1.0);
  }
  // bollards
  const bollardZ = [42, 31, 19, 7, -5, -17, -29, -41, -55, -69, -83, -97, -111];
  for (let i = 0; i < bollardZ.length; i++) {
    for (let s = -1; s <= 1; s += 2) {
      const z = bollardZ[i] + (s > 0 ? 1.8 : 0);
      const x = s * 8.14;
      pushCyl(solid, x, 0.18, z, 0.075, 0.07, 0.82, 8, 0x262a32, 1.0);
      pushCyl(solid, x, 1.0, z, 0.085, 0.055, 0.03, 8, 0x363c46, 1.0);
      pushCyl(emis, x, 0.94, z, 0.077, 0.075, 0.045, 8, 0xffb43d, 0.34);
      pushCyl(emis, x, 0.86, z, 0.076, 0.076, 0.018, 8, 0x22e6ff, 0.25);
    }
  }
  // payphones
  for (const [s, z] of [[1, 21], [-1, -47]]) {
    const x = s * 11.35;
    pushBox(solid, x, 1.33, z, 0.62, 2.3, 0.9, 0x171c24, 1.0);
    pushBox(solid, x - s * 0.32, 1.05, z, 0.02, 1.2, 0.66, 0x0b0e14, 1.0);
    pushBox(emis, x - s * 0.33, 1.47, z, 0.02, 0.4, 0.34, 0x1bff96, 1.2);
    pushBox(solid, x - s * 0.25, 1.47, z, 0.12, 0.16, 0.08, 0x0a0d10, 1.0);
    pushBox(solid, x - s * 0.3, 1.83, z, 0.06, 0.24, 0.74, 0x0a0d10, 1.0);
    pushBox(emis, x - s * 0.32, 2.66, z, 0.05, 0.2, 0.7, 0x22e6ff, 0.8);
    for (let k = 0; k < 3; k++) {
      pushBox(emis, x - s * 0.33, 1.56 + k * 0.06, z + 0.06, 0.012, 0.018, 0.024, 0xff2e88, 1.1);
    }
  }
  // fire hydrants
  for (const [s, z] of [[1, 12], [-1, -33], [1, -64]]) {
    const x = s * 8.62;
    pushCyl(solid, x, 0.18, z, 0.11, 0.095, 0.62, 7, 0x8c1f2a, 1.2);
    pushCyl(solid, x, 0.79, z, 0.13, 0.045, 0.08, 7, 0x9a2633, 1.2);
    pushCyl(solid, x, 0.87, z, 0.035, 0.025, 0.13, 5, 0x6a1420, 1.2);
    pushCyl(solid, x, 0.5, z, 0.14, 0.12, 0.07, 6, 0x6a1420, 1.0, 0, Math.PI / 2);
    pushCyl(emis, x, 0.82, z, 0.132, 0.13, 0.016, 7, 0xff3355, 0.5);
  }
  // utility boxes with tiny LEDs
  for (let i = 0; i < 6; i++) {
    const s = i % 2 ? 1 : -1;
    const x = s * range(10.5, 11.55);
    const z = range(-116, 34);
    const w = range(0.6, 1.0);
    const h = range(0.9, 1.35);
    pushBox(solid, x, 0.18 + h / 2, z, 0.55, h, w, 0x2c323c, 1.0);
    pushBox(solid, x - s * 0.28, 0.18 + h / 2, z, 0.015, h * 0.72, w * 0.7, 0x151a21, 1.0);
    for (let k = 0; k < 4; k++) {
      pushBox(solid, x - s * 0.29, 0.36 + k * 0.06, z - w * 0.2, 0.012, 0.02, w * 0.4, 0x0e1116, 1.0);
    }
    for (let k = 0; k < 2; k++) {
      pushBox(k ? ledsB : ledsA, x - s * 0.3, 0.4 + k * 0.11, z + w * 0.18, 0.014, 0.024, 0.024, k ? 0x22e6ff : 0x7dffb0, 1.4);
    }
    // stencilled ID plate
    pushBox(solid, x - s * 0.29, 0.18 + h * 0.85, z - w * 0.15, 0.014, 0.08, 0.18, 0xb8b09a, 1.2);
  }
  // sidewalk utility covers (manhole seams)
  for (const [s, z] of [[1, 9], [-1, -39], [1, -93]]) {
    const x = s * range(9.3, 10.4);
    pushCyl(solid, x, 0.182, z, 0.31, 0.31, 0.014, 10, 0x2b3038, 1.0);
    pushCyl(solid, x, 0.194, z, 0.26, 0.26, 0.006, 10, 0x1a1e25, 1.0);
    for (let k = 0; k < 4; k++) {
      pushBox(solid, x, 0.199, z, 0.42, 0.004, 0.035, 0x3d434c, 1.0, k * Math.PI / 4);
    }
  }

  // ---- animated junk ------------------------------------------------------
  const paperMat = new THREE.MeshBasicMaterial({
    map: null,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const atlasCanvas = buildAtlas();
  const atlasTex = canvasTexture(atlasCanvas);
  paperMat.map = atlasTex;

  const flying = [];
  for (let i = 0; i < 3; i++) {
    const geo = paperGeo(newsUV(i % 2), 0.38, 0.5);
    const mesh = new THREE.Mesh(geo, paperMat);
    mesh.position.set(sidePick() * range(8.2, 10.8), 0.5, -20 + i * 9);
    mesh.rotation.set(rng() * TAU, rng() * TAU, rng() * TAU);
    mesh.renderOrder = 6;
    group.add(mesh);
    flying.push({
      mesh,
      x0: mesh.position.x,
      z0: mesh.position.z,
      dir: i % 2 ? 1 : -1,
      phase: rng(),
      range: range(14, 26),
      sway: range(0.3, 1.1),
      spin: range(0.5, 1.4),
    });
  }

  const bagMat = new THREE.MeshStandardMaterial({
    color: 0xc9d4da,
    transparent: true,
    opacity: 0.42,
    roughness: 0.32,
    metalness: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const bagGeo = new THREE.OctahedronGeometry(0.24, 0);
  bagGeo.scale(1.0, 0.72, 0.82).translate(0, 0, 0);
  const bags = [];
  for (let i = 0; i < 3; i++) {
    const mesh = new THREE.Mesh(bagGeo, bagMat);
    mesh.position.set(sidePick() * range(8.4, 10.5), 0.32, -55 + i * 11);
    mesh.renderOrder = 6;
    group.add(mesh);
    bags.push({
      mesh,
      x0: mesh.position.x,
      z0: mesh.position.z,
      phase: rng() * TAU,
      speed: range(1.1, 1.9),
      sway: range(0.4, 0.9),
    });
  }

  // ---- hologram floor ads ------------------------------------------------
  const holo = makeHolo();
  drawHolo(holo, 0);
  holo.tex.needsUpdate = true;
  const holoMat = new THREE.MeshBasicMaterial({
    map: holo.tex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const holoMeshes = [];
  for (const [s, z, cellX] of [[1, 8, 0], [-1, -58, 0.5]]) {
    const w = 2.35;
    const h = 1.16;
    const geo = new THREE.PlaneGeometry(w, h);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setX(i, cellX ? 0.5 + uv.getX(i) * 0.5 : uv.getX(i) * 0.5);
    }
    uv.needsUpdate = true;
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, holoMat);
    mesh.position.set(s * 9.65, 0.214, z);
    mesh.renderOrder = 5;
    mesh.rotation.y = rng() * TAU;
    group.add(mesh);
    holoMeshes.push(mesh);
    // physical projection frame on the pavers
    const half = 0.5;
    pushBox(emis, s * 9.65 - Math.cos(mesh.rotation.y) * w * half, 0.205, z - Math.sin(mesh.rotation.y) * w * half, 0.05, 0.012, 0.05, 0x22e6ff, 0.7);
    pushBox(emis, s * 9.65 + Math.cos(mesh.rotation.y) * w * half, 0.205, z + Math.sin(mesh.rotation.y) * w * half, 0.05, 0.012, 0.05, 0x22e6ff, 0.7);
  }

  // ---- puddle neon reflections (procedural additive shader) ----------------
  const pp = [];
  const pu = [];
  const pt = [];
  const ps = [];
  const pi = [];
  const addPuddle = (cx, cz, w, d, hex, seed, y) => {
    const c = new THREE.Color(hex);
    const base = pp.length / 3;
    const corners = [
      [cx - w / 2, y, cz - d / 2],
      [cx - w / 2, y, cz + d / 2],
      [cx + w / 2, y, cz + d / 2],
      [cx + w / 2, y, cz - d / 2],
    ];
    const uvs = [[0, 0], [0, 1], [1, 1], [1, 0]];
    for (let k = 0; k < 4; k++) {
      pp.push(corners[k][0], corners[k][1], corners[k][2]);
      pu.push(uvs[k][0], uvs[k][1]);
      pt.push(c.r, c.g, c.b);
      ps.push(seed);
    }
    pi.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (let i = 0; i < 30; i++) {
    const s = i % 2 ? 1 : -1;
    let x;
    if (i % 5 === 0) x = range(-5.4, 5.4);
    else x = s * range(5.2, 7.25);
    const z = zNear();
    addPuddle(x, z, range(0.42, 1.15), range(1.4, 4.4), nearestGlow(z), rng() * 8, 0.0205 + (i % 4) * 0.0012);
  }
  for (let i = 0; i < 10; i++) {
    addPuddle(sidePick() * range(10.4, 11.6), zNear(), range(0.3, 0.85), range(0.9, 2.6), nearestGlow(-40), rng() * 8, 0.1835);
  }

  const puddleGeo = new THREE.BufferGeometry();
  puddleGeo.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
  puddleGeo.setAttribute('uv', new THREE.Float32BufferAttribute(pu, 2));
  puddleGeo.setAttribute('aTint', new THREE.Float32BufferAttribute(pt, 3));
  puddleGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(ps, 1));
  puddleGeo.setIndex(pi);
  puddleGeo.computeBoundingSphere();

  const puddleMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    vertexShader: `
      attribute vec3 aTint;
      attribute float aSeed;
      varying vec3 vTint;
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        vTint = aTint;
        vUv = uv;
        vSeed = aSeed;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vTint;
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        vec2 p = vUv;
        float edge = smoothstep(0.0, 0.15, p.x) * smoothstep(0.0, 0.15, 1.0 - p.x) *
                     smoothstep(0.0, 0.09, p.y) * smoothstep(0.0, 0.09, 1.0 - p.y);
        float wob = sin(p.y * 9.0 + vSeed * 5.0 + uTime * 0.7);
        float streak = pow(max(0.0, 1.0 - abs(p.x - 0.5) * 1.9), 2.0) * (0.45 + 0.55 * (0.5 + 0.5 * wob));
        float rings = 0.0;
        for (int i = 0; i < 3; i++) {
          float ph = fract(uTime * 0.33 + vSeed * 1.37 + float(i) * 0.333);
          float r = ph * 0.62;
          vec2 q = (p - vec2(0.5, 0.55)) * vec2(1.0, 1.35);
          float ring = 1.0 - smoothstep(0.008, 0.05, abs(length(q) - r));
          rings += ring * (1.0 - ph);
        }
        float a = edge * (0.06 + streak * 0.16 + rings * 0.42);
        vec3 col = vTint * (0.85 + 0.75 * streak);
        gl_FragColor = vec4(col, a);
      }
    `,
  });

  const puddleMesh = new THREE.Mesh(puddleGeo, puddleMat);
  puddleMesh.name = 'puddles';
  puddleMesh.renderOrder = 4;
  group.add(puddleMesh);

  // ---- build merged meshes ------------------------------------------------
  const solidMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.45,
    metalness: 0.32,
  });
  const emisMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const ledMatA = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const ledMatB = ledMatA.clone();
  const decalMat = new THREE.MeshBasicMaterial({
    map: atlasTex,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const solidMesh = buildMesh(solid, solidMat, 'detail-solid');
  if (solidMesh) group.add(solidMesh);
  const emisMesh = buildMesh(emis, emisMat, 'detail-emissive');
  if (emisMesh) {
    emisMesh.renderOrder = 3;
    group.add(emisMesh);
  }
  const ledMeshA = buildMesh(ledsA, ledMatA, 'detail-leds-a');
  if (ledMeshA) {
    ledMeshA.renderOrder = 3;
    group.add(ledMeshA);
  }
  const ledMeshB = buildMesh(ledsB, ledMatB, 'detail-leds-b');
  if (ledMeshB) {
    ledMeshB.renderOrder = 3;
    group.add(ledMeshB);
  }
  const decalMesh = buildMesh(decal, decalMat, 'detail-decals');
  if (decalMesh) {
    decalMesh.renderOrder = 2;
    group.add(decalMesh);
  }

  // ---- animation state ----------------------------------------------------
  let holoLast = -1;
  const update = (t) => {
    puddleMat.uniforms.uTime.value = t;
    // Utility-box status LEDs blink in two out-of-phase groups; the rest of the
    // electronic detail layer breathes very slightly so nothing stays frozen.
    ledMatA.opacity = Math.sin(t * 1.9) > 0.25 ? 0.95 : 0.15;
    ledMatB.opacity = Math.sin(t * 1.45 + 2.4) > 0.1 ? 0.9 : 0.12;
    emisMat.color.setScalar(0.95 + 0.05 * Math.sin(t * 1.6));

    if (t - holoLast > 0.115) {
      drawHolo(holo, t);
      holo.tex.needsUpdate = true;
      holoLast = t;
    }
    holoMat.opacity = 0.72 + Math.sin(t * 13.0) * 0.06 + Math.sin(t * 31.0) * 0.03;
    const flick = 0.94 + Math.sin(t * 2.3) * 0.06;
    holoMeshes[0].scale.set(flick, 1, 1);
    holoMeshes[1].scale.set(1.12 - flick * 0.12, 1, 1);

    for (let i = 0; i < flying.length; i++) {
      const f = flying[i];
      const ph = (t * 0.055 + f.phase) % 1;
      const travel = (ph - 0.5) * f.range;
      f.mesh.position.x = f.x0 + Math.sin(t * 0.9 + f.phase * 6.28) * f.sway;
      f.mesh.position.z = f.z0 + f.dir * travel;
      f.mesh.position.y = 0.28 + Math.sin(t * 1.7 + f.phase * 6.28) * 0.16 + ph * 0.5;
      f.mesh.rotation.set(
        Math.sin(t * 2.1 + f.phase * 6.28) * 0.9,
        t * f.spin + f.phase * 6.28,
        Math.sin(t * 1.3 + f.phase * 4.0) * 0.7
      );
    }
    for (let i = 0; i < bags.length; i++) {
      const b = bags[i];
      b.mesh.position.x = b.x0 + Math.sin(t * 0.55 * b.speed + b.phase) * b.sway;
      b.mesh.position.z = b.z0 + Math.cos(t * 0.34 * b.speed + b.phase) * b.sway * 1.4;
      b.mesh.position.y = 0.3 + Math.sin(t * 1.4 + b.phase) * 0.1;
      b.mesh.rotation.set(t * 0.4 + b.phase, t * 0.7 + b.phase, t * 0.31);
    }
  };

  return { group, update };
}
