// Street architecture, shopfront interiors and street furniture.
// Everything is static geometry merged into a handful of draw calls; only beacon
// blinks and one shop light flicker run per frame.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LAYOUT, facadeX, buildingCenterX, facadeRotY } from '../layout.js';
import { PALETTE, mulberry32, makeCanvas, canvasTexture, jpFont, glowSprite } from '../util/pixel.js';

const FACADE_Y0 = 3.5;
const SHOP_TOP = 3.0;
const TOP_Y = 3.5;
const RECESS = 1.4;
// Per-shop-type emissive gains: konbini/pachinko run hot, host/love stay moody.
const SHOP_GLOW = { ramen: 1.75, konbini: 2.65, pachinko: 2.4, arcade: 2.25, host: 1.55, love: 1.45 };

const _m4 = new THREE.Matrix4();
const _eul = new THREE.Euler();
const _col = new THREE.Color();

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function css(hex, mul = 1, alpha = 1) {
  const r = Math.min(255, Math.round(((hex >> 16) & 255) * mul));
  const g = Math.min(255, Math.round(((hex >> 8) & 255) * mul));
  const b = Math.min(255, Math.round((hex & 255) * mul));
  return alpha >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
}

function tintGeo(g, hex, mul = 1) {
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

// Box whose UVs tile in roughly world units (per-face).
function boxGeo(w, h, d, uvScale = 2.4) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.clearGroups();
  if (uvScale > 0) {
    const uv = g.attributes.uv;
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) {
      const su = dims[f][0] / uvScale;
      const sv = dims[f][1] / uvScale;
      for (let k = 0; k < 4; k++) {
        const i = f * 4 + k;
        uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
      }
    }
    uv.needsUpdate = true;
  }
  return g;
}

function place(g, x, y, z, rx = 0, ry = 0, rz = 0) {
  if (rx || ry || rz) g.applyMatrix4(_m4.makeRotationFromEuler(_eul.set(rx, ry, rz)));
  g.translate(x, y, z);
  return g;
}

function pushBox(list, w, h, d, x, y, z, opts = {}) {
  const g = boxGeo(w, h, d, opts.uv ?? 2.4);
  if (opts.color != null) tintGeo(g, opts.color, opts.tintMul ?? 1);
  place(g, x, y, z, opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0);
  list.push(g);
}

function pushCyl(list, rTop, rBot, h, x, y, z, seg = 8, opts = {}) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, false);
  g.clearGroups();
  if (opts.color != null) tintGeo(g, opts.color, opts.tintMul ?? 1);
  place(g, x, y, z, opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0);
  list.push(g);
}

function pushPlane(list, w, h, x, y, z, ry = 0, rx = 0, opts = {}) {
  const g = new THREE.PlaneGeometry(w, h);
  g.clearGroups();
  if (opts.color != null) tintGeo(g, opts.color, opts.tintMul ?? 1);
  if (rx) g.applyMatrix4(_m4.makeRotationFromEuler(_eul.set(rx, 0, 0)));
  if (ry) g.applyMatrix4(_m4.makeRotationFromEuler(_eul.set(0, ry, 0)));
  g.translate(x, y, z);
  list.push(g);
}

// ---------------------------------------------------------------- textures

function concreteTexture() {
  const rand = mulberry32(101);
  const { canvas, ctx } = makeCanvas(128, 128);
  ctx.fillStyle = '#151a24';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = rand() < 0.55 ? `rgba(8,11,18,${0.1 + rand() * 0.16})` : `rgba(50,60,78,${0.05 + rand() * 0.1})`;
    ctx.fillRect(rand() * 128, rand() * 128, 4 + rand() * 22, 3 + rand() * 14);
  }
  for (let i = 0; i < 260; i++) {
    const a = rand();
    ctx.fillStyle = a < 0.5 ? 'rgba(4,6,10,0.5)' : 'rgba(90,104,124,0.16)';
    ctx.fillRect(rand() * 128, rand() * 128, 1, 1 + ((rand() * 2) | 0));
  }
  ctx.fillStyle = 'rgba(4,6,11,0.9)';
  ctx.fillRect(0, 0, 2, 128);
  ctx.fillRect(63, 0, 2, 128);
  ctx.fillStyle = 'rgba(80,94,116,0.18)';
  ctx.fillRect(2, 0, 1, 128);
  ctx.fillRect(65, 0, 1, 128);
  for (let y = 0; y < 128; y += 32) {
    ctx.fillStyle = 'rgba(5,7,12,0.55)';
    ctx.fillRect(0, y, 128, 2);
    ctx.fillStyle = 'rgba(90,104,126,0.08)';
    ctx.fillRect(0, y + 2, 128, 1);
  }
  const g = ctx.createLinearGradient(0, 70, 0, 128);
  g.addColorStop(0, 'rgba(3,5,9,0)');
  g.addColorStop(1, 'rgba(3,5,9,0.7)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 70, 128, 58);
  return canvasTexture(canvas);
}

function sidewalkTexture() {
  const rand = mulberry32(202);
  const { canvas, ctx } = makeCanvas(128, 128);
  ctx.fillStyle = '#1a2029';
  ctx.fillRect(0, 0, 128, 128);
  for (let ty = 0; ty < 4; ty++) {
    for (let tx = 0; tx < 4; tx++) {
      const v = 0.82 + rand() * 0.26;
      ctx.fillStyle = `rgb(${(30 * v) | 0},${(36 * v) | 0},${(47 * v) | 0})`;
      ctx.fillRect(tx * 32 + 1, ty * 32 + 1, 30, 30);
      if (rand() < 0.22) {
        ctx.fillStyle = 'rgba(10,14,20,0.5)';
        ctx.fillRect(tx * 32 + 2, ty * 32 + 2, 28, 28);
      }
    }
  }
  ctx.fillStyle = 'rgba(6,9,14,0.85)';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(i * 32, 0, 2, 128);
    ctx.fillRect(0, i * 32, 128, 2);
  }
  for (let i = 0; i < 220; i++) {
    ctx.fillStyle = rand() < 0.5 ? 'rgba(4,6,10,0.35)' : 'rgba(120,136,158,0.09)';
    ctx.fillRect(rand() * 128, rand() * 128, 1 + ((rand() * 3) | 0), 1);
  }
  for (let i = 0; i < 7; i++) {
    const x = rand() * 128;
    const y = rand() * 128;
    const r = 6 + rand() * 20;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(8,12,20,0.45)');
    g.addColorStop(1, 'rgba(8,12,20,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return canvasTexture(canvas);
}

function curbTexture() {
  const rand = mulberry32(203);
  const { canvas, ctx } = makeCanvas(64, 64);
  ctx.fillStyle = '#262c36';
  ctx.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = rand() < 0.5 ? 'rgba(9,12,17,0.3)' : 'rgba(130,144,164,0.1)';
    ctx.fillRect(rand() * 64, rand() * 64, 1 + rand() * 9, 1 + rand() * 5);
  }
  ctx.fillStyle = 'rgba(6,8,12,0.6)';
  ctx.fillRect(0, 0, 64, 3);
  return canvasTexture(canvas);
}

function grateTexture() {
  const rand = mulberry32(204);
  const { canvas, ctx } = makeCanvas(64, 64);
  ctx.fillStyle = '#0a0e14';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#39434f';
  ctx.fillRect(2, 2, 60, 60);
  ctx.fillStyle = '#0a0e14';
  for (let i = 0; i < 12; i++) ctx.fillRect(7, 6 + i * 4.4, 50, 2);
  for (let i = 0; i < 20; i++) {
    ctx.fillStyle = rand() < 0.5 ? 'rgba(6,9,13,0.7)' : 'rgba(150,166,186,0.22)';
    ctx.fillRect(2 + rand() * 60, 2 + rand() * 60, 2, 2);
  }
  return canvasTexture(canvas);
}

function grilleTexture() {
  const rand = mulberry32(205);
  const { canvas, ctx } = makeCanvas(64, 64);
  ctx.fillStyle = '#20262e';
  ctx.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 22; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(7,10,15,0.85)' : 'rgba(96,110,128,0.18)';
    ctx.fillRect(1, i * 3, 62, 2);
  }
  ctx.fillStyle = 'rgba(5,7,11,0.8)';
  ctx.fillRect(30, 0, 3, 64);
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = 'rgba(160,176,196,0.14)';
    ctx.fillRect(rand() * 64, rand() * 64, 1, 2);
  }
  return canvasTexture(canvas);
}

function manholeTexture() {
  const rand = mulberry32(206);
  const { canvas, ctx } = makeCanvas(64, 64);
  ctx.fillStyle = '#0c1015';
  ctx.fillRect(0, 0, 64, 64);
  ctx.strokeStyle = '#2b333d';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(32, 32, 30, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#1d242c';
  ctx.beginPath();
  ctx.arc(32, 32, 21, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = i % 3 === 0 ? 'rgba(70,84,100,0.55)' : 'rgba(8,11,15,0.8)';
    ctx.fillRect(12 + rand() * 40, 12 + rand() * 40, 2, 2);
  }
  return canvasTexture(canvas);
}

function spillTexture() {
  const { canvas, ctx } = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return canvasTexture(canvas);
}

function norenTexture() {
  const { canvas, ctx } = makeCanvas(128, 64);
  ctx.clearRect(0, 0, 128, 64);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i === 1 ? '#182033' : '#121a2a';
    ctx.fillRect(2 + i * 42, 2, 38, 58);
    ctx.fillStyle = 'rgba(180,200,230,0.12)';
    ctx.fillRect(2 + i * 42, 2, 38, 3);
  }
  // crest on the middle panel (no text, just a ring)
  ctx.strokeStyle = 'rgba(220,230,245,0.85)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(63, 26, 11, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(220,230,245,0.5)';
  ctx.beginPath();
  ctx.arc(63, 26, 5, 0, Math.PI * 2);
  ctx.stroke();
  return canvasTexture(canvas);
}

function walkTexture() {
  const { canvas, ctx } = makeCanvas(64, 64);
  ctx.fillStyle = '#02060a';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = 'rgba(55,255,168,0.18)';
  ctx.fillRect(2, 2, 60, 60);
  ctx.fillStyle = '#37ffa8';
  // stylised walking pedestrian
  ctx.fillRect(26, 12, 12, 10);
  ctx.fillRect(31, 22, 5, 16);
  ctx.fillRect(24, 24, 5, 12);
  ctx.fillRect(37, 24, 7, 11);
  ctx.fillRect(27, 38, 5, 14);
  ctx.fillRect(34, 38, 6, 12);
  ctx.fillRect(23, 43, 4, 10);
  ctx.fillRect(40, 48, 5, 6);
  return canvasTexture(canvas);
}

function walkStopTexture() {
  const { canvas, ctx } = makeCanvas(64, 64);
  ctx.fillStyle = '#03060a';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = 'rgba(255,47,69,0.16)';
  ctx.fillRect(2, 2, 60, 60);
  ctx.fillStyle = '#ff2f45';
  // standing pedestrian, feet together
  ctx.fillRect(27, 12, 11, 10);
  ctx.fillRect(31, 22, 4, 18);
  ctx.fillRect(28, 40, 4, 15);
  ctx.fillRect(35, 40, 4, 15);
  ctx.fillRect(21, 24, 5, 13);
  ctx.fillRect(40, 24, 5, 13);
  return canvasTexture(canvas);
}

function laundryTexture() {
  const rand = mulberry32(305);
  const { canvas, ctx } = makeCanvas(128, 96);
  ctx.clearRect(0, 0, 128, 96);
  // washing line
  ctx.strokeStyle = 'rgba(190,205,220,0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 12);
  ctx.quadraticCurveTo(64, 17, 128, 10);
  ctx.stroke();
  const cloth = (x, y, w, h, hex, kind) => {
    ctx.fillStyle = css(hex, 1, 0.94);
    if (kind === 0) {
      // t-shirt
      ctx.fillRect((x + w * 0.24) | 0, y, (w * 0.52) | 0, h * 0.78);
      ctx.fillRect(x | 0, y + h * 0.08, (w * 0.28) | 0, h * 0.26);
      ctx.fillRect((x + w * 0.72) | 0, y + h * 0.08, (w * 0.28) | 0, h * 0.26);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect((x + w * 0.24) | 0, y + h * 0.6, (w * 0.52) | 0, 2);
    } else if (kind === 1) {
      // towel / sheet
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      for (let s = 0; s < 3; s++) ctx.fillRect(x, y + (h * s) / 3, w, 1);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(x + 2, y, 1, h);
    } else {
      // trousers
      ctx.fillRect(x, y, w, h * 0.3);
      ctx.fillRect(x + 2, y + h * 0.3, (w * 0.36) | 0, h * 0.66);
      ctx.fillRect((x + w * 0.62) | 0, y + h * 0.3, (w * 0.36) | 0, h * 0.66);
    }
    // pegs
    ctx.fillStyle = 'rgba(210,190,150,0.9)';
    ctx.fillRect((x + w * 0.22) | 0, y - 4, 2, 6);
    ctx.fillRect((x + w * 0.72) | 0, y - 4, 2, 6);
    // fold shading
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(x, y + h * 0.8, w, 1);
  };
  const colors = [0xb9c6d4, 0x7f8ea3, 0xd8d2c0, 0x4b566b, 0xc98fa8, 0xa7b99f];
  let x = 2;
  while (x < 120) {
    const w = 11 + ((rand() * 13) | 0);
    const h = 22 + rand() * 24;
    const kind = (rand() * 3) | 0;
    cloth(x, 14 + rand() * 3, w, h, colors[(rand() * colors.length) | 0], kind);
    x += w + 5 + ((rand() * 6) | 0);
  }
  ctx.fillStyle = 'rgba(4,6,10,0.25)';
  ctx.fillRect(0, 0, 128, 96);
  return canvasTexture(canvas);
}

function shutterTexture() {
  const rand = mulberry32(306);
  const { canvas, ctx } = makeCanvas(96, 96);
  ctx.fillStyle = '#3a434e';
  ctx.fillRect(0, 0, 96, 96);
  for (let y = 0; y < 96; y += 6) {
    const g = ctx.createLinearGradient(0, y, 0, y + 6);
    g.addColorStop(0, 'rgba(160,176,194,0.32)');
    g.addColorStop(0.35, 'rgba(70,82,96,0.1)');
    g.addColorStop(1, 'rgba(8,11,16,0.55)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y, 96, 5);
    ctx.fillStyle = 'rgba(4,6,10,0.6)';
    ctx.fillRect(0, y + 5, 96, 1);
  }
  for (let i = 0; i < 20; i++) {
    ctx.fillStyle = rand() < 0.6 ? 'rgba(6,9,13,0.36)' : 'rgba(88,70,52,0.15)';
    ctx.fillRect(rand() * 96, rand() * 96, 2 + rand() * 16, 1 + rand() * 4);
  }
  // bottom rail and pull handle
  ctx.fillStyle = '#1a2028';
  ctx.fillRect(0, 86, 96, 8);
  ctx.fillStyle = 'rgba(140,156,172,0.3)';
  ctx.fillRect(0, 86, 96, 1);
  ctx.fillStyle = '#0c0f14';
  ctx.fillRect(40, 90, 20, 3);
  return canvasTexture(canvas);
}

function doorTexture() {
  const rand = mulberry32(307);
  const { canvas, ctx } = makeCanvas(96, 144);
  ctx.fillStyle = '#0a0d13';
  ctx.fillRect(0, 0, 96, 144);
  // warm glass with reflection
  const g = ctx.createLinearGradient(0, 12, 0, 132);
  g.addColorStop(0, 'rgba(255,214,150,0.65)');
  g.addColorStop(0.4, 'rgba(200,150,90,0.3)');
  g.addColorStop(1, 'rgba(20,18,22,0.95)');
  ctx.fillStyle = g;
  ctx.fillRect(10, 10, 76, 124);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(10, 10, 30, 124);
  // interior silhouettes
  ctx.fillStyle = 'rgba(20,14,12,0.55)';
  ctx.fillRect(18, 84, 60, 44);
  ctx.fillStyle = 'rgba(255,235,190,0.5)';
  ctx.fillRect(66, 30, 8, 4);
  ctx.fillStyle = 'rgba(4,6,10,0.45)';
  ctx.fillRect(10, 76, 76, 2);
  // frame + mullions + handle
  ctx.strokeStyle = '#1a2029';
  ctx.lineWidth = 3;
  ctx.strokeRect(9, 9, 78, 126);
  ctx.fillStyle = 'rgba(140,156,174,0.5)';
  ctx.fillRect(10, 70, 76, 1);
  ctx.fillRect(46, 10, 1, 124);
  ctx.fillStyle = 'rgba(210,224,240,0.5)';
  ctx.fillRect(34, 70, 2, 22);
  ctx.fillRect(38, 88, 2, 2);
  // transom light
  ctx.fillStyle = 'rgba(255,230,180,0.8)';
  ctx.fillRect(22, 6, 46, 3);
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = `rgba(3,5,8,${0.05 + rand() * 0.12})`;
    ctx.fillRect(rand() * 96, rand() * 144, 1 + rand() * 3, 6 + rand() * 40);
  }
  return canvasTexture(canvas);
}

function alleyTexture() {
  const rand = mulberry32(308);
  const { canvas, ctx } = makeCanvas(96, 160);
  const g = ctx.createLinearGradient(0, 0, 0, 160);
  g.addColorStop(0, '#05070b');
  g.addColorStop(0.5, '#171019');
  g.addColorStop(1, '#3b2418');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 96, 160);
  // warm doorway at the end of the alley
  const dg = ctx.createRadialGradient(56, 128, 2, 56, 124, 40);
  dg.addColorStop(0, 'rgba(255,196,120,0.85)');
  dg.addColorStop(0.4, 'rgba(255,150,80,0.32)');
  dg.addColorStop(1, 'rgba(255,140,70,0)');
  ctx.fillStyle = dg;
  ctx.fillRect(10, 80, 86, 70);
  ctx.fillStyle = 'rgba(10,7,9,0.9)';
  ctx.fillRect(31, 92, 10, 48);
  ctx.fillRect(60, 92, 10, 48);
  ctx.fillStyle = 'rgba(255,205,140,0.5)';
  ctx.fillRect(50, 100, 14, 34);
  // reverse silhouettes: pipes, stairs, crates
  ctx.fillStyle = 'rgba(4,5,9,0.92)';
  ctx.fillRect(0, 0, 10, 160);
  ctx.fillRect(86, 0, 10, 160);
  ctx.fillRect(0, 0, 96, 12);
  for (let s = 0; s < 7; s++) ctx.fillRect(10, 132 + s * 4, 26, 3);
  ctx.fillStyle = 'rgba(7,8,13,0.9)';
  ctx.fillRect(16, 108, 8, 24);
  ctx.fillRect(10, 76, 4, 84);
  ctx.fillRect(82, 60, 3, 100);
  for (let i = 0; i < 8; i++) ctx.fillRect(79, 62 + i * 11, 9, 2);
  ctx.fillStyle = 'rgba(30,18,12,0.85)';
  ctx.fillRect(66, 142, 20, 18);
  ctx.fillRect(70, 134, 12, 8);
  // wet specks and hanging cable
  ctx.strokeStyle = 'rgba(4,5,8,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(4, 2);
  ctx.quadraticCurveTo(50, 30, 92, 0);
  ctx.stroke();
  for (let i = 0; i < 24; i++) {
    ctx.fillStyle = rand() < 0.5 ? 'rgba(255,190,120,0.7)' : 'rgba(255,120,150,0.4)';
    ctx.fillRect(rand() * 96, rand() * 160, 1, 1);
  }
  return canvasTexture(canvas);
}

function litColor(rand) {
  const r = rand();
  if (r < 0.44) return '#ffdf9f';
  if (r < 0.6) return '#fff2cf';
  if (r < 0.75) return '#ffc370';
  if (r < 0.84) return '#9fe8ff';
  if (r < 0.92) return '#ff9dc4';
  if (r < 0.97) return '#c7a3ff';
  return '#b6ffd3';
}

function facadeTexture(b, seed, facadeH) {
  const rand = mulberry32(seed);
  facadeH = Math.max(2, facadeH);
  const pxW = 384;
  const pxH = clamp(Math.round((pxW * facadeH) / b.w), 224, 640);
  const { canvas, ctx } = makeCanvas(pxW, pxH);
  const style = Math.floor(rand() * 6);

  // Draws a lit room behind a window: curtains, blinds, silhouettes, TVs, plants
  // and ceiling lamps, so the facade reads as inhabited rather than a decal grid.
  const litWindow = (x, y, w, h) => {
    ctx.fillStyle = litColor(rand);
    ctx.fillRect(x, y, w, h);
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, 'rgba(255,255,255,0.24)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.03)');
    grad.addColorStop(1, 'rgba(0,0,0,0.32)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);
    const kind = (rand() * 7) | 0;
    if (kind === 0) {
      // television: cool glow, scanline and a dark viewer silhouette
      const tw = w * (0.46 + rand() * 0.16);
      const th = h * 0.4;
      const tx = x + (w - tw) * 0.5;
      const ty = y + h * (0.18 + rand() * 0.14);
      ctx.fillStyle = rand() < 0.5 ? 'rgba(120,205,255,0.72)' : 'rgba(190,150,255,0.62)';
      ctx.fillRect(tx | 0, ty | 0, tw | 0, th | 0);
      ctx.fillStyle = 'rgba(245,252,255,0.6)';
      ctx.fillRect(tx | 0, ty | 0, tw | 0, 2);
      ctx.fillStyle = 'rgba(6,8,14,0.65)';
      ctx.fillRect((x + w * 0.12) | 0, (y + h * 0.62) | 0, (w * 0.24) | 0, (h * 0.38) | 0);
    } else if (kind === 1) {
      // curtains, gathered to both sides
      ctx.fillStyle = 'rgba(24,18,30,0.52)';
      for (let s = 0; s < 2; s++) {
        const cx = s === 0 ? x : x + w * 0.72;
        const cw = w * 0.28;
        ctx.beginPath();
        ctx.moveTo(cx, y);
        ctx.lineTo(cx + cw, y);
        ctx.lineTo(cx + cw * (0.7 + rand() * 0.1), y + h * 0.5);
        ctx.lineTo(cx + cw, y + h);
        ctx.lineTo(cx, y + h);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255,240,220,0.08)';
        for (let f = 1; f < 4; f++) ctx.fillRect((cx + (cw * f) / 4) | 0, y, 1, h);
        ctx.fillStyle = 'rgba(24,18,30,0.52)';
      }
    } else if (kind === 2) {
      // venetian blinds, a couple of slats knocked askew
      for (let yy = y + 2; yy < y + h - 1; yy += 4) {
        ctx.fillStyle = 'rgba(4,6,11,0.35)';
        ctx.fillRect(x, yy, w, 1.5);
        ctx.fillStyle = 'rgba(255,246,224,0.07)';
        ctx.fillRect(x, yy + 2, w, 6);
      }
      ctx.fillStyle = 'rgba(2,3,6,0.45)';
      ctx.fillRect(x, y + h * (0.34 + rand() * 0.2), w, 2);
    } else if (kind === 3) {
      // standing figure + desk silhouette
      ctx.fillStyle = 'rgba(5,7,12,0.72)';
      const sx2 = x + w * (0.28 + rand() * 0.42);
      const sh = h * 0.52;
      ctx.beginPath();
      ctx.arc(sx2, y + h - sh - h * 0.13, w * 0.075, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect((sx2 - w * 0.09) | 0, (y + h - sh) | 0, (w * 0.18) | 0, (sh * 0.9) | 0);
      ctx.fillRect(x, (y + h * 0.72) | 0, w, (h * 0.1) | 0);
    } else if (kind === 4) {
      // potted plants on the sill
      ctx.fillStyle = 'rgba(8,14,12,0.7)';
      for (let p = 0; p < 2 + ((rand() * 2) | 0); p++) {
        const px2 = x + w * (0.16 + rand() * 0.68);
        const py2 = y + h * (0.66 + rand() * 0.1);
        ctx.fillRect((px2 - w * 0.09) | 0, (py2 + h * 0.12) | 0, (w * 0.18) | 0, (h * 0.09) | 0);
        for (let l = 0; l < 3; l++) {
          ctx.beginPath();
          ctx.ellipse(px2, py2, w * 0.05, h * 0.16, (l - 1) * 0.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = 'rgba(190,255,210,0.1)';
      ctx.fillRect(x, y, w, 2);
    } else if (kind === 5) {
      // ceiling lamp + warm pool of light
      const lx = x + w * (0.3 + rand() * 0.4);
      const g2 = ctx.createRadialGradient(lx, y + 4, 0, lx, y + 4, h * 0.9);
      g2.addColorStop(0, 'rgba(255,240,205,0.55)');
      g2.addColorStop(0.4, 'rgba(255,230,190,0.12)');
      g2.addColorStop(1, 'rgba(255,220,180,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = 'rgba(255,250,235,0.9)';
      ctx.fillRect((lx - w * 0.1) | 0, y + 3, (w * 0.2) | 0, 2);
    } else {
      // shelves / louvred wardrobe
      ctx.fillStyle = 'rgba(18,22,32,0.55)';
      ctx.fillRect(x + w * 0.18, y + h * 0.18, w * 0.64, h * 0.68);
      ctx.fillStyle = 'rgba(210,230,255,0.06)';
      for (let s = 0; s < 4; s++) ctx.fillRect(x + w * 0.18, y + h * (0.18 + s * 0.16), w * 0.64, 1);
    }
    // frame + mullion
    ctx.fillStyle = 'rgba(2,3,6,0.8)';
    ctx.fillRect(x - 1, y - 1, w + 2, 1);
    ctx.fillRect(x - 1, y + h, w + 2, 1);
    ctx.fillRect(x - 1, y - 1, 1, h + 2);
    ctx.fillRect(x + w, y - 1, 1, h + 2);
    ctx.fillStyle = 'rgba(2,3,6,0.6)';
    ctx.fillRect(x, y + h * 0.5, w, 1);
  };

  ctx.fillStyle = css(b.tint, 1.7);
  ctx.fillRect(0, 0, pxW, pxH);
  const bg = ctx.createLinearGradient(0, 0, pxW, pxH);
  bg.addColorStop(0, 'rgba(30,40,58,0.16)');
  bg.addColorStop(0.55, 'rgba(6,8,13,0.2)');
  bg.addColorStop(1, 'rgba(2,3,7,0.35)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, pxW, pxH);

  const mx = Math.round(pxW * 0.055);
  const my = Math.round(pxH * 0.04);
  const cols = clamp(Math.round(b.w / 1.9), 3, 10);
  const floors = clamp(Math.round(facadeH / 3.05), 3, 16);
  const cw = (pxW - mx * 2) / cols;
  const ch = (pxH - my * 2) / floors;
  const panel = '#070a10';
  const litFloor = Math.floor(rand() * floors);
  const doLitFloor = rand() < 0.72;

  if (style === 0 || style === 5) {
    // punched windows, slightly irregular grid (style 5 adds glazed corner bays)
    for (let r = 0; r < floors; r++) {
      for (let c = 0; c < cols; c++) {
        const jitter = (rand() - 0.5) * cw * 0.1;
        const x = (mx + c * cw + cw * 0.17 + jitter) | 0;
        const y = (my + r * ch + ch * 0.22) | 0;
        const w = (cw * 0.64) | 0;
        const h = (ch * 0.52) | 0;
        const isBay = style === 5 && (c === 0 || c === cols - 1) && r % 2 === 0;
        if (isBay) {
          ctx.fillStyle = '#0a111a';
          ctx.fillRect(x, (my + r * ch + ch * 0.08) | 0, w, (ch * 0.78) | 0);
          ctx.fillStyle = rand() < 0.5 ? 'rgba(100,170,230,0.18)' : 'rgba(255,205,150,0.16)';
          ctx.fillRect(x, (my + r * ch + ch * 0.08) | 0, w, (ch * 0.78) | 0);
        } else if (rand() < 0.38) {
          litWindow(x, y, w, h);
          if (rand() < 0.3) {
            ctx.fillStyle = 'rgba(0,0,0,0.4)';
            for (let k = 1; k < 4; k++) ctx.fillRect(x, (y + (h * k) / 4) | 0, w, 1);
          }
        } else {
          ctx.fillStyle = panel;
          ctx.fillRect(x, y, w, h);
          if (rand() < 0.5) {
            ctx.fillStyle = 'rgba(60,90,130,0.09)';
            ctx.fillRect(x, y, w, (h * 0.45) | 0);
          }
          if (rand() < 0.2) {
            ctx.fillStyle = 'rgba(120,160,200,0.08)';
            ctx.fillRect(x + 1, y + 1, (w * 0.24) | 0, h - 2);
          }
        }
      }
    }
  } else if (style === 1) {
    // continuous vertical window bands with per-floor blinds
    for (let c = 0; c < cols; c++) {
      const x = (mx + c * cw + cw * 0.26) | 0;
      const w = (cw * 0.46) | 0;
      ctx.fillStyle = rand() < 0.24 ? litColor(rand) : panel;
      ctx.fillRect(x, my, w, pxH - my * 2);
      for (let r = 0; r < floors; r++) {
        if (rand() < 0.32) {
          litWindow(x, (my + r * ch + ch * 0.12) | 0, w, (ch * 0.42) | 0);
        } else if (rand() < 0.28) {
          ctx.fillStyle = 'rgba(24,30,42,0.6)';
          ctx.fillRect(x, (my + r * ch + ch * 0.12) | 0, w, (ch * 0.42) | 0);
        }
        ctx.fillStyle = 'rgba(4,6,10,0.85)';
        ctx.fillRect(x, (my + r * ch) | 0, w, 2);
      }
      ctx.fillStyle = 'rgba(120,190,255,0.05)';
      ctx.fillRect(x + 1, my, (w * 0.3) | 0, pxH - my * 2);
    }
  } else if (style === 2) {
    // curtain wall: tight glass grid, mostly dark with coloured sheen
    for (let r = 0; r < floors; r++) {
      for (let c = 0; c < cols; c++) {
        const x = (mx + c * cw + 1) | 0;
        const y = (my + r * ch + 1) | 0;
        const w = (cw - 3) | 0;
        const h = (ch - 3) | 0;
        if (rand() < 0.22) {
          litWindow(x, y, w, h);
        } else {
          const v = rand();
          ctx.fillStyle = v < 0.42 ? '#0a0f18' : v < 0.72 ? '#0c1520' : '#12202c';
          ctx.fillRect(x, y, w, h);
        }
        ctx.fillStyle = 'rgba(120,180,230,0.06)';
        ctx.fillRect(x, y, w, (h * 0.3) | 0);
        if (rand() < 0.06) {
          ctx.fillStyle = 'rgba(255,255,255,0.06)';
          ctx.fillRect(x, y, w, h);
        }
      }
    }
  } else if (style === 3) {
    // ribbon windows per floor
    for (let r = 0; r < floors; r++) {
      for (let c = 0; c < cols; c++) {
        const x = (mx + c * cw + 2) | 0;
        const y = (my + r * ch + ch * 0.24) | 0;
        const w = (cw - 4) | 0;
        const h = (ch * 0.5) | 0;
        if (rand() < 0.28) {
          litWindow(x, y, w, h);
        } else {
          ctx.fillStyle = rand() < 0.5 ? panel : '#0a1018';
          ctx.fillRect(x, y, w, h);
          ctx.fillStyle = 'rgba(90,130,180,0.07)';
          ctx.fillRect(x, y, w, (h * 0.4) | 0);
        }
        if (rand() < 0.25) {
          ctx.fillStyle = 'rgba(2,3,6,0.6)';
          for (let k = 1; k < 4; k++) ctx.fillRect(x, (y + (h * k) / 4) | 0, w, 1);
        }
      }
    }
  } else {
    // balcony windows: tall doors behind painted railings
    for (let r = 0; r < floors; r++) {
      const slabY = (my + r * ch + ch * 0.86) | 0;
      ctx.fillStyle = 'rgba(7,9,14,0.7)';
      ctx.fillRect(mx, slabY, pxW - mx * 2, 3);
      for (let c = 0; c < cols; c++) {
        const x = (mx + c * cw + cw * 0.14) | 0;
        const y = (my + r * ch + ch * 0.16) | 0;
        const w = (cw * 0.72) | 0;
        const h = (ch * 0.64) | 0;
        if (rand() < 0.34) litWindow(x, y, w, h);
        else {
          ctx.fillStyle = panel;
          ctx.fillRect(x, y, w, h);
          ctx.fillStyle = 'rgba(80,120,170,0.08)';
          ctx.fillRect(x, y, w, (h * 0.4) | 0);
        }
        // railing
        ctx.fillStyle = 'rgba(16,20,28,0.85)';
        ctx.fillRect(x - 2, (y + h * 0.72) | 0, w + 4, 1);
        for (let b = 0; b < 5; b++) ctx.fillRect((x + (w * b) / 4) | 0, (y + h * 0.72) | 0, 1, (h * 0.28) | 0);
      }
    }
  }

  // one fully lit floor (office / apartment strip)
  if (doLitFloor) {
    const fy = my + litFloor * ch;
    ctx.fillStyle = 'rgba(255,212,148,0.2)';
    ctx.fillRect(mx, fy + ch * 0.1, pxW - mx * 2, ch * 0.66);
    for (let c = 0; c < cols; c++) {
      const x = (mx + c * cw + cw * 0.12) | 0;
      const y = (fy + ch * 0.2) | 0;
      const w = (cw * 0.74) | 0;
      const h = (ch * 0.46) | 0;
      ctx.fillStyle = c % 2 === 0 ? '#ffe6b1' : '#ffd48d';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = 'rgba(20,26,40,0.32)';
      for (let p = 0; p < 2; p++) {
        ctx.fillRect((x + w * (0.2 + p * 0.38)) | 0, (y + h * 0.32) | 0, (w * 0.16) | 0, (h * 0.66) | 0);
      }
      ctx.fillStyle = 'rgba(4,6,10,0.7)';
      ctx.fillRect(x, y, w, 1);
    }
  }

  // structural grid: vertical panel seams and floor slabs
  for (let r = 0; r <= floors; r++) {
    ctx.fillStyle = 'rgba(3,5,9,0.55)';
    ctx.fillRect(0, (my + r * ch) | 0, pxW, 2);
    ctx.fillStyle = 'rgba(90,104,124,0.08)';
    ctx.fillRect(0, ((my + r * ch) | 0) + 2, pxW, 1);
  }
  for (let c = 0; c <= cols; c++) {
    ctx.fillStyle = 'rgba(3,5,9,0.5)';
    ctx.fillRect((mx + c * cw) | 0, 0, 2, pxH);
    ctx.fillStyle = 'rgba(100,116,140,0.07)';
    ctx.fillRect(((mx + c * cw) | 0) + 2, 0, 1, pxH);
  }

  // grime: rain streaks, rust patches, top and bottom AO
  for (let i = 0; i < 74; i++) {
    const x = (rand() * pxW) | 0;
    const w = 1 + ((rand() * 4) | 0);
    const h = 14 + rand() * pxH * 0.8;
    ctx.fillStyle = rand() < 0.75 ? `rgba(2,3,7,${0.03 + rand() * 0.1})` : `rgba(88,70,52,${0.03 + rand() * 0.06})`;
    ctx.fillRect(x, rand() * pxH * 0.2, w, h);
  }
  for (let i = 0; i < 22; i++) {
    ctx.fillStyle = `rgba(150,172,200,${0.015 + rand() * 0.035})`;
    ctx.fillRect(0, rand() * pxH, (rand() * pxW) | 0, 1);
  }
  let g = ctx.createLinearGradient(0, pxH * 0.68, 0, pxH);
  g.addColorStop(0, 'rgba(2,3,7,0)');
  g.addColorStop(1, 'rgba(2,3,7,0.74)');
  ctx.fillStyle = g;
  ctx.fillRect(0, pxH * 0.68, pxW, pxH * 0.32);
  g = ctx.createLinearGradient(0, 0, 0, pxH * 0.16);
  g.addColorStop(0, 'rgba(1,2,5,0.55)');
  g.addColorStop(1, 'rgba(1,2,5,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, pxW, pxH * 0.16);

  // wavy curtain silhouettes behind a random few windows for extra variation
  for (let i = 0; i < 6; i++) {
    const x = mx + rand() * (pxW - mx * 2 - 20);
    const y = my + rand() * (pxH - my * 2 - 40);
    ctx.fillStyle = 'rgba(10,12,20,0.22)';
    ctx.fillRect(x | 0, y | 0, 14 + ((rand() * 22) | 0), 3);
  }

  // neon bleed from the street on lower rows, tinted by this building's shop glow
  g = ctx.createLinearGradient(0, pxH * 0.5, 0, pxH);
  g.addColorStop(0, css(b.shop.glow, 1, 0));
  g.addColorStop(0.72, css(b.shop.glow, 0.7, 0.06));
  g.addColorStop(1, css(b.shop.glow, 1, 0.16));
  ctx.fillStyle = g;
  ctx.fillRect(0, pxH * 0.5, pxW, pxH * 0.5);
  return canvasTexture(canvas);
}

function shopTexture(type, glow, seed) {
  const rand = mulberry32(seed);
  const pxW = 320;
  const pxH = 184;
  const { canvas, ctx } = makeCanvas(pxW, pxH);
  ctx.fillStyle = '#04060a';
  ctx.fillRect(0, 0, pxW, pxH);
  let g = ctx.createLinearGradient(0, 0, 0, pxH);
  g.addColorStop(0, css(glow, 1, 0.62));
  g.addColorStop(0.28, css(glow, 0.85, 0.28));
  g.addColorStop(0.7, css(glow, 0.42, 0.06));
  g.addColorStop(1, 'rgba(2,3,6,0.96)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, pxW, pxH);

  const lamp = (x, y, r, hex, alpha = 0.9) => {
    const gg = ctx.createRadialGradient(x, y, 0, x, y, r);
    gg.addColorStop(0, `rgba(255,255,255,${alpha})`);
    gg.addColorStop(0.2, css(hex, 1, alpha * 0.85));
    gg.addColorStop(1, css(hex, 1, 0));
    ctx.fillStyle = gg;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.fillStyle = '#fffdf2';
    ctx.fillRect((x - 3) | 0, (y - 3) | 0, 6, 6);
  };
  const label = (str, x, y, size, color, align = 'left') => {
    ctx.font = jpFont(size);
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  };
  const vtext = (str, x, y, size, color, gap = 1.15) => {
    ctx.font = jpFont(size);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = color;
    let yy = y;
    for (const ch of str) {
      ctx.fillText(ch, x, yy);
      yy += size * gap;
    }
    return yy;
  };
  const products = (x0, y0, w, rows, h) => {
    const palette = ['#ff6f8f', '#79e4ff', '#ffd35c', '#9fffbc', '#e8f4ff', '#ffb0d4'];
    for (let r = 0; r < rows; r++) {
      const y = y0 + r * h;
      ctx.fillStyle = 'rgba(20,30,42,0.9)';
      ctx.fillRect(x0, y + h * 0.78, w, 2.5);
      for (let p = 0; p < Math.floor(w / 11); p++) {
        ctx.fillStyle = palette[(rand() * palette.length) | 0];
        ctx.fillRect((x0 + 2 + p * 11) | 0, (y + h * 0.3 + rand() * h * 0.12) | 0, 7, (h * 0.44) | 0);
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.fillRect((x0 + 2 + p * 11) | 0, (y + h * 0.3) | 0, 7, 1);
      }
    }
  };

  if (type === 'ramen') {
    // wooden counter shop, menu board, warm pendants and steam
    ctx.fillStyle = '#2a1a10';
    ctx.fillRect(0, 0, pxW, pxH * 0.14);
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,196,120,0.09)' : 'rgba(255,196,120,0.05)';
      ctx.fillRect(i * 46, 0, 2, pxH * 0.14);
    }
    lamp(pxW * 0.2, 24, 26, 0xffb43d);
    lamp(pxW * 0.52, 20, 22, 0xffb43d);
    lamp(pxW * 0.82, 24, 24, 0xffb43d);

    // menu board with vertical kanji and prices
    const mbx = 12;
    const mby = 30;
    const mbw = 86;
    const mbh = 100;
    ctx.fillStyle = '#0d0805';
    ctx.fillRect(mbx, mby, mbw, mbh);
    ctx.strokeStyle = 'rgba(255,180,90,0.8)';
    ctx.lineWidth = 1;
    ctx.strokeRect(mbx + 0.5, mby + 0.5, mbw - 1, mbh - 1);
    ctx.fillStyle = 'rgba(255,190,110,0.85)';
    ctx.fillRect(mbx + 6, mby + 9, mbw - 12, 2);
    label('本日の一杯', mbx + mbw / 2, mby + 22, 12, '#ffd9a0', 'center');
    vtext('醤油', mbx + 16, mby + 32, 15, '#ffe6c0');
    vtext('味噌', mbx + 44, mby + 32, 15, '#ffe6c0');
    vtext('塩', mbx + 72, mby + 32, 15, '#ffe6c0');
    ctx.fillStyle = 'rgba(255,170,90,0.7)';
    for (let i = 0; i < 3; i++) ctx.fillRect(mbx + 10 + i * 28, mby + 84, 16, 1.5);
    label('¥800', mbx + 18, mby + 92, 10, '#ffcf8a', 'center');
    label('¥750', mbx + 46, mby + 92, 10, '#ffcf8a', 'center');
    label('¥700', mbx + 74, mby + 92, 10, '#ffcf8a', 'center');

    // bottles on a glowing shelf
    ctx.fillStyle = '#100b07';
    ctx.fillRect(110, pxH * 0.36, pxW - 118, 5);
    for (let i = 0; i < 16; i++) {
      const x = 114 + i * 12.6;
      ctx.fillStyle = i % 3 ? 'rgba(255,196,110,0.55)' : 'rgba(160,255,210,0.4)';
      ctx.fillRect(x, pxH * 0.28 + rand() * 7, 4, 16);
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.fillRect(x, pxH * 0.28 + 2, 4, 1);
    }
    label('らーめん 一楽', 116, 44, 14, '#ffd9a0');

    // counter with bowls + chopsticks
    ctx.fillStyle = '#3a2417';
    ctx.fillRect(0, pxH * 0.57, pxW, pxH * 0.14);
    ctx.fillStyle = 'rgba(255,198,130,0.55)';
    ctx.fillRect(0, pxH * 0.57, pxW, 2);
    for (let i = 0; i < 4; i++) {
      const bx = 44 + i * 72;
      ctx.fillStyle = 'rgba(255,240,215,0.7)';
      ctx.beginPath();
      ctx.ellipse(bx, pxH * 0.61, 9, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,160,80,0.5)';
      ctx.beginPath();
      ctx.ellipse(bx, pxH * 0.61, 6, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(40,28,18,0.8)';
      ctx.fillRect(bx + 11, pxH * 0.6, 1, 24);
    }
    // stools
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = '#160d08';
      ctx.fillRect((pxW * (0.17 + i * 0.26)) | 0, (pxH * 0.73) | 0, 24, 22);
      ctx.fillStyle = '#3a2417';
      ctx.fillRect((pxW * (0.17 + i * 0.26) - 3) | 0, (pxH * 0.71) | 0, 30, 5);
      ctx.fillStyle = 'rgba(255,170,90,0.3)';
      ctx.fillRect((pxW * (0.17 + i * 0.26)) | 0, (pxH * 0.89) | 0, 24, 2);
    }
    // steam
    const st = ctx.createRadialGradient(pxW * 0.5, pxH * 0.3, 4, pxW * 0.5, pxH * 0.34, 84);
    st.addColorStop(0, 'rgba(255,240,220,0.22)');
    st.addColorStop(1, 'rgba(255,240,220,0)');
    ctx.fillStyle = st;
    ctx.fillRect(pxW * 0.16, 9, pxW * 0.75, pxH * 0.78);
  } else if (type === 'konbini') {
    // bright konbini: ceiling tubes, dense shelves, fridges, register
    ctx.fillStyle = 'rgba(220,245,255,0.08)';
    ctx.fillRect(0, 0, pxW, pxH);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = 'rgba(245,255,255,0.95)';
      ctx.fillRect(12 + i * 78, 5, 62, 5);
      ctx.fillStyle = 'rgba(150,225,255,0.16)';
      ctx.fillRect(12 + i * 78, 10, 62, 16);
    }
    label('24時間営業', 16, 30, 11, 'rgba(220,246,255,0.85)');
    label('KONBINI', 304, 30, 11, 'rgba(220,246,255,0.7)', 'right');
    // shelves with products
    products(6, 46, 196, 3, 34);
    label('¥120', 200, 50, 8, 'rgba(255,255,255,0.6)', 'left');
    // fridge bank
    ctx.fillStyle = 'rgba(150,240,255,0.3)';
    ctx.fillRect(206, 36, 106, 106);
    ctx.fillStyle = 'rgba(235,255,255,0.92)';
    ctx.fillRect(206, 36, 2, 106);
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = 'rgba(10,16,24,0.8)';
      ctx.fillRect(238 + i * 24, 38, 2, 102);
      for (let r = 0; r < 4; r++) {
        ctx.fillStyle = ['#8ff0ff', '#ffd35c', '#ff8aa6'][((i + r) % 3)];
        ctx.fillRect(210 + i * 24, 44 + r * 25, 3, 12);
        ctx.fillRect(214 + i * 24, 48 + r * 25, 2, 8);
      }
    }
    label('COLD', 210, 132, 9, 'rgba(230,250,255,0.7)');
    // checkout counter + register
    ctx.fillStyle = '#1b2a33';
    ctx.fillRect(0, pxH * 0.74, pxW * 0.55, pxH * 0.26);
    ctx.fillStyle = 'rgba(120,230,255,0.3)';
    ctx.fillRect(14, pxH * 0.72, 70, 6);
    ctx.fillStyle = '#0d141b';
    ctx.fillRect(24, pxH * 0.64, 42, 20);
    ctx.fillStyle = 'rgba(150,240,255,0.72)';
    ctx.fillRect(28, pxH * 0.66, 34, 12);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (let i = 0; i < 3; i++) ctx.fillRect(29, pxH * 0.66 + 3 + i * 3, 32, 1);
    label('レジ', 45, pxH * 0.83, 11, 'rgba(200,240,255,0.7)', 'center');
    // floor sheen
    ctx.fillStyle = 'rgba(180,240,255,0.07)';
    ctx.fillRect(0, pxH * 0.9, pxW, pxH * 0.1);
  } else if (type === 'pachinko') {
    // wall of cabinets, sparkles, prize shelf
    ctx.fillStyle = 'rgba(255,46,136,0.1)';
    ctx.fillRect(0, 0, pxW, pxH);
    ctx.fillStyle = '#0b0710';
    ctx.fillRect(6, 20, pxW - 12, pxH * 0.6);
    ctx.fillStyle = 'rgba(255,214,150,0.28)';
    ctx.fillRect(6, 20, pxW - 12, 2);
    for (let i = 0; i < 6; i++) {
      const x = 12 + i * 50;
      ctx.fillStyle = css(glow, 1.05, 0.24);
      ctx.fillRect(x, pxH * 0.16, 44, pxH * 0.5);
      ctx.strokeStyle = css(glow, 1.45, 0.9);
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, pxH * 0.16, 43, pxH * 0.5);
      for (let k = 0; k < 10; k++) {
        ctx.fillStyle = rand() < 0.5 ? '#fff6e0' : css(glow, 1.7, 0.95);
        ctx.fillRect(x + 4 + rand() * 34, pxH * 0.2 + rand() * pxH * 0.42, 2, 2);
      }
      // tray and knobs
      ctx.fillStyle = '#160b16';
      ctx.fillRect(x + 3, pxH * 0.56, 38, 8);
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.fillRect(x + 4, pxH * 0.16, 3, 3);
      ctx.fillStyle = '#ffcf6a';
      ctx.fillRect(x + 11, pxH * 0.555, 2, 2);
    }
    label('大当り', 160, 32, 15, 'rgba(255,235,175,0.95)', 'center');
    // prize shelf
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = ['#ff5c8a', '#ffd35c', '#8ff0ff'][i % 3];
      ctx.fillRect(20 + i * 35, pxH * 0.13, 12, 8);
    }
    // red carpet + smoke haze
    ctx.fillStyle = 'rgba(255,46,136,0.24)';
    ctx.fillRect(0, pxH * 0.78, pxW, pxH * 0.22);
    ctx.fillStyle = 'rgba(255,230,180,0.6)';
    ctx.fillRect(0, pxH * 0.79, pxW, 2);
    lamp(pxW * 0.5, 15, 30, glow, 0.7);
  } else if (type === 'arcade') {
    // cabinet rows, screens and seats
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 2; j++) {
        const x = 10 + i * 104;
        const y = pxH * (0.1 + j * 0.29);
        ctx.fillStyle = '#0b1018';
        ctx.fillRect(x, y, 86, 48);
        ctx.fillStyle = (i + j) % 2 ? 'rgba(34,230,255,0.6)' : 'rgba(255,46,136,0.6)';
        ctx.fillRect(x + 4, y + 4, 78, 27);
        ctx.fillStyle = 'rgba(5,8,14,0.7)';
        for (let k = 0; k < 5; k++) ctx.fillRect(x + 4, y + 8 + k * 4, 78, 2);
        ctx.fillStyle = 'rgba(255,255,255,0.78)';
        ctx.fillRect(x + 4, y + 4, 78, 2);
        // control panel
        ctx.fillStyle = '#222c38';
        ctx.fillRect(x + 10, y + 34, 54, 5);
        ctx.fillStyle = '#ffcf6a';
        ctx.fillRect(x + 16, y + 35, 4, 3);
        ctx.fillRect(x + 24, y + 35, 4, 3);
      }
    }
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = 'rgba(4,6,10,0.9)';
      ctx.fillRect(12 + i * 60, pxH * 0.6, 26, 40);
      ctx.fillStyle = 'rgba(180,240,255,0.3)';
      ctx.fillRect(14 + i * 60, pxH * 0.6, 4, 8);
    }
    label('GAME', 160, 14, 13, 'rgba(120,240,255,0.85)', 'center');
    ctx.fillStyle = 'rgba(34,230,255,0.18)';
    ctx.fillRect(0, pxH * 0.86, pxW, pxH * 0.14);
    lamp(pxW * 0.5, 8, 24, 0x22e6ff);
  } else if (type === 'host') {
    // host club entry: gold double doors, name board, chandeliers
    ctx.fillStyle = 'rgba(255,46,136,0.16)';
    ctx.fillRect(0, 0, pxW, pxH);
    ctx.fillStyle = 'rgba(30,12,28,0.9)';
    ctx.fillRect(0, 0, pxW, pxH * 0.08);
    for (let i = 0; i < 3; i++) lamp(30 + i * 130, 25, 20, 0xffb43d, 0.85);
    // curtains
    ctx.fillStyle = 'rgba(60,16,48,0.85)';
    for (let s = 0; s < 2; s++) {
      const cx = s === 0 ? 0 : pxW - 56;
      ctx.fillRect(cx, 0, 56, pxH * 0.7);
      ctx.fillStyle = 'rgba(255,90,160,0.08)';
      for (let f = 1; f < 5; f++) ctx.fillRect(cx + f * 11, 0, 2, pxH * 0.7);
      ctx.fillStyle = 'rgba(60,16,48,0.85)';
    }
    // gold-framed double door
    ctx.fillStyle = '#2a1a10';
    ctx.fillRect(102, 40, 116, 116);
    ctx.fillStyle = '#0d0a09';
    ctx.fillRect(108, 46, 48, 104);
    ctx.fillRect(164, 46, 48, 104);
    ctx.fillStyle = 'rgba(255,196,110,0.75)';
    ctx.fillRect(156, 46, 2, 104);
    ctx.fillRect(102, 40, 116, 2);
    ctx.fillRect(102, 154, 116, 2);
    ctx.fillRect(102, 40, 2, 116);
    ctx.fillRect(216, 40, 2, 116);
    // name board above
    ctx.fillStyle = '#0a0710';
    ctx.fillRect(112, 16, 96, 20);
    ctx.strokeStyle = 'rgba(255,196,110,0.7)';
    ctx.strokeRect(112.5, 16.5, 95, 19);
    label('HOST CLUB 一流', 160, 26, 11, '#ffd9a0', 'center');
    // podium + rope posts
    ctx.fillStyle = '#241224';
    ctx.fillRect(88, pxH * 0.66, 40, pxH * 0.16);
    ctx.fillStyle = 'rgba(255,196,110,0.45)';
    ctx.fillRect(88, pxH * 0.66, 40, 3);
    ctx.fillStyle = '#160d14';
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(230 + i * 4, pxH * 0.78, 3, 20);
    }
    ctx.fillStyle = 'rgba(255,46,136,0.22)';
    ctx.fillRect(0, pxH * 0.84, pxW, pxH * 0.16);
    ctx.fillStyle = 'rgba(255,120,170,0.16)';
    ctx.fillRect(0, pxH * 0.44, pxW, 2);
  } else {
    // love hotel lobby: velvet, elevator, chandelier
    ctx.fillStyle = 'rgba(255,78,140,0.18)';
    ctx.fillRect(0, 0, pxW, pxH);
    lamp(pxW * 0.5, 22, 26, 0xff6f9f);
    // chandelier drops
    ctx.fillStyle = 'rgba(255,214,150,0.65)';
    for (let i = 0; i < 7; i++) ctx.fillRect(pxW * 0.25 + i * 15, 22 + (i % 3) * 6, 2, 10 + (i % 2) * 6);
    // elevator doors
    ctx.fillStyle = '#2a1220';
    ctx.fillRect(120, 58, 80, 96);
    ctx.fillStyle = '#120a12';
    ctx.fillRect(126, 64, 34, 84);
    ctx.fillRect(164, 64, 34, 84);
    ctx.fillStyle = 'rgba(255,140,190,0.28)';
    ctx.fillRect(158, 64, 2, 84);
    ctx.fillStyle = 'rgba(255,214,150,0.4)';
    ctx.fillRect(120, 58, 80, 2);
    // reception counter
    ctx.fillStyle = '#2a1220';
    ctx.fillRect(20, pxH * 0.55, 82, pxH * 0.2);
    ctx.fillStyle = 'rgba(255,214,150,0.4)';
    ctx.fillRect(20, pxH * 0.55, 82, 3);
    ctx.fillStyle = '#120a12';
    ctx.fillRect(34, pxH * 0.4, 18, pxH * 0.16);
    // plant silhouette
    ctx.fillStyle = 'rgba(8,20,16,0.9)';
    ctx.fillRect(252, pxH * 0.68, 18, 26);
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.ellipse(261 + Math.sin(i * 2.1) * 12, pxH * 0.6 + (i % 3) * 8, 7, 15, i * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
    label('HOTEL', 280, 104, 12, 'rgba(255,160,200,0.8)', 'center');
    ctx.fillStyle = 'rgba(255,120,180,0.28)';
    ctx.fillRect(0, pxH * 0.84, pxW, pxH * 0.16);
  }

  // glass reflection + vignette
  ctx.fillStyle = 'rgba(205,232,255,0.05)';
  ctx.beginPath();
  ctx.moveTo(pxW * 0.64, 0);
  ctx.lineTo(pxW * 0.78, 0);
  ctx.lineTo(pxW * 0.48, pxH);
  ctx.lineTo(pxW * 0.34, pxH);
  ctx.closePath();
  ctx.fill();
  g = ctx.createRadialGradient(pxW / 2, pxH * 0.5, pxH * 0.4, pxW / 2, pxH * 0.5, pxW * 0.72);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, pxW, pxH);
  return canvasTexture(canvas);
}

function vendingTexture(bodyHex, panelHex, seed) {
  const rand = mulberry32(seed);
  const { canvas, ctx } = makeCanvas(192, 288);
  ctx.scale(1.5, 1.5);
  ctx.fillStyle = css(bodyHex);
  ctx.fillRect(0, 0, 128, 192);
  ctx.fillStyle = css(panelHex);
  ctx.fillRect(0, 0, 128, 30);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fillRect(8, 9, 44, 4);
  ctx.fillRect(8, 17, 26, 3);
  ctx.font = jpFont(12);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('つめた〜い', 120, 16);
  ctx.fillStyle = '#e8f4ff';
  ctx.fillRect(9, 38, 110, 80);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 5; c++) {
      ctx.fillStyle = ['#ff4d6d', '#ffd35c', '#5ce1ff', '#93ffc0', '#ff9ec4'][(rand() * 5) | 0];
      ctx.fillRect(13 + c * 21, 43 + r * 24, 15, 17);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(14 + c * 21, 44 + r * 24, 13, 2);
    }
    ctx.fillStyle = 'rgba(10,20,30,0.5)';
    ctx.fillRect(9, 62 + r * 24, 110, 2);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fillRect(9, 126, 110, 3);
  // buttons + coin slot
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i === 0 ? '#ffe27a' : 'rgba(20,30,40,0.9)';
    ctx.fillRect(86, 136 + i * 10, 12, 6);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(14, 137, 48, 22);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(14, 154, 48, 2);
  // delivery slot
  ctx.fillStyle = '#05080c';
  ctx.fillRect(18, 168, 92, 14);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(18, 168, 92, 2);
  ctx.font = jpFont(9);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillText('おつり', 16, 131);
  const side = ctx.createLinearGradient(0, 0, 128, 0);
  side.addColorStop(0, 'rgba(0,0,0,0.35)');
  side.addColorStop(0.4, 'rgba(255,255,255,0.04)');
  side.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = side;
  ctx.fillRect(0, 0, 128, 192);
  return canvasTexture(canvas);
}

// ---------------------------------------------------------------- module

export function createStreet() {
  const group = new THREE.Group();
  group.name = 'street';

  const rand = mulberry32(0x51ee7);
  const rnd = () => rand();

  // ---- textures
  const concreteTex = concreteTexture();
  const sidewalkTex = sidewalkTexture();
  const curbTex = curbTexture();
  const grateTex = grateTexture();
  const grilleTex = grilleTexture();
  const manholeTex = manholeTexture();
  const spillTex = spillTexture();
  const norenTex = norenTexture();
  const walkTex = walkTexture();
  const walkStopTex = walkStopTexture();
  const laundryTex = laundryTexture();
  const shutterTex = shutterTexture();
  const doorTex = doorTexture();
  const alleyTex = alleyTexture();

  // ---- materials
  const matBody = new THREE.MeshStandardMaterial({
    map: concreteTex,
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.26,
  });
  const matShopDark = new THREE.MeshStandardMaterial({ color: 0x0b0e14, roughness: 0.46, metalness: 0.52 });
  const matFrame = new THREE.MeshStandardMaterial({ color: 0x151b23, roughness: 0.38, metalness: 0.68 });
  const matSign = new THREE.MeshStandardMaterial({ color: 0x0d1118, roughness: 0.72, metalness: 0.34 });
  const matGlass = new THREE.MeshStandardMaterial({
    color: 0x16283a,
    roughness: 0.06,
    metalness: 0.95,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });
  const matStrip = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const matSpill = new THREE.MeshBasicMaterial({
    map: spillTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const matSidewalk = new THREE.MeshStandardMaterial({ map: sidewalkTex, roughness: 0.24, metalness: 0.42 });
  const matCurb = new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.38, metalness: 0.3 });
  const matPaint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.24 });
  const matGrate = new THREE.MeshStandardMaterial({ map: grateTex, roughness: 0.42, metalness: 0.66 });
  const matManhole = new THREE.MeshStandardMaterial({ map: manholeTex, roughness: 0.36, metalness: 0.62 });
  const matPole = new THREE.MeshStandardMaterial({ color: 0x20262f, roughness: 0.6, metalness: 0.56 });
  const matCable = new THREE.MeshStandardMaterial({ color: 0x05070b, roughness: 0.88, metalness: 0.18 });
  const matGrille = new THREE.MeshStandardMaterial({ map: grilleTex, roughness: 0.58, metalness: 0.5 });
  const matBag = new THREE.MeshStandardMaterial({
    color: 0x9ea8b5,
    roughness: 0.3,
    metalness: 0.05,
    emissive: 0x0b1220,
    emissiveIntensity: 0.5,
  });
  const matHydrant = new THREE.MeshStandardMaterial({
    color: 0x8d2028,
    roughness: 0.4,
    metalness: 0.34,
    emissive: 0x2a0408,
    emissiveIntensity: 0.6,
  });
  const matLantern = new THREE.MeshStandardMaterial({
    color: 0x2a1206,
    emissive: 0xffa733,
    emissiveIntensity: 1.9,
    roughness: 0.82,
    metalness: 0.0,
  });
  const matNoren = new THREE.MeshStandardMaterial({
    map: norenTex,
    roughness: 0.92,
    metalness: 0.0,
    transparent: true,
    side: THREE.DoubleSide,
  });
  const matLampRed = new THREE.MeshStandardMaterial({
    color: 0x1a0305,
    emissive: 0xff2f45,
    emissiveIntensity: 2.2,
    roughness: 0.35,
    metalness: 0.2,
  });
  const matLampAmber = new THREE.MeshStandardMaterial({
    color: 0x1a0f02,
    emissive: 0xffb43d,
    emissiveIntensity: 0.45,
    roughness: 0.35,
    metalness: 0.2,
  });
  const matLampGreen = new THREE.MeshStandardMaterial({
    color: 0x02140b,
    emissive: 0x37ffa8,
    emissiveIntensity: 2.0,
    roughness: 0.35,
    metalness: 0.2,
  });
  const matBeaconA = new THREE.MeshStandardMaterial({
    color: 0x220508,
    emissive: PALETTE.red,
    emissiveIntensity: 3.0,
    roughness: 0.4,
    metalness: 0.1,
  });
  const matBeaconB = matBeaconA.clone();
  const matVendBody = new THREE.MeshStandardMaterial({ color: 0x1b2229, roughness: 0.45, metalness: 0.5 });
  const matUtilityHum = new THREE.MeshBasicMaterial({
    color: 0x3fd8ff,
    transparent: true,
    opacity: 0.07,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const matLaundry = new THREE.MeshStandardMaterial({
    map: laundryTex,
    roughness: 0.94,
    metalness: 0.0,
    transparent: true,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
  });
  const matShutter = new THREE.MeshStandardMaterial({ map: shutterTex, roughness: 0.44, metalness: 0.62 });
  const matDoor = new THREE.MeshStandardMaterial({
    map: doorTex,
    emissiveMap: doorTex,
    emissive: 0xffffff,
    emissiveIntensity: 1.05,
    color: 0x0a0d13,
    roughness: 0.42,
    metalness: 0.34,
  });
  const matAlley = new THREE.MeshBasicMaterial({ map: alleyTex, toneMapped: false });

  // ---- geometry batches
  const bodyGeos = [];
  const shopDarkGeos = [];
  const frameGeos = [];
  const signGeos = [];
  const glassGeos = [];
  const stripGeos = [];
  const spillGeos = [];
  const norenGeos = [];
  const acGeos = [];
  const grilleGeos = [];
  const poleGeos = [];
  const cableGeos = [];
  const sidewalkGeos = [];
  const curbGeos = [];
  const paintGeos = [];
  const grateGeos = [];
  const manholeGeos = [];
  const bagGeos = [];
  const lanternGeos = [];
  const hydrantGeos = [];
  const vendBodyGeos = [];
  const beaconAGeos = [];
  const beaconBGeos = [];
  const humGeos = [];
  const vendScanGeos = [];
  const screenBarGeos = [];
  const laundryGeos = [];
  const shutterGeos = [];
  const doorGeos = [];
  const alleyGeos = [];

  const addMesh = (name, geoms, mat) => {
    if (!geoms.length) return null;
    const merged = mergeGeometries(geoms, false);
    for (let i = 0; i < geoms.length; i++) geoms[i].dispose();
    if (!merged) return null;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = name;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    return mesh;
  };

  let flickerMat = null;
  let vendScanMat = null;
  let screenBarMat = null;
  const signals = [];
  const vendPanels = [];
  const shopAnchors = [];

  // Additive scanline overlay for arcade/pachinko counter screens. Collected into
  // one merged mesh so the chase costs a single extra draw call.
  const addScreenBar = (fx, sx, rotY, z, hex, phase) => {
    const g = new THREE.PlaneGeometry(0.52, 0.5);
    g.rotateY(rotY);
    g.translate(fx + sx * 1.045, 1.28, z);
    const n = g.attributes.position.count;
    const ph = new Float32Array(n);
    for (let k = 0; k < n; k++) ph[k] = phase;
    g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    _col.setHex(hex, THREE.LinearSRGBColorSpace);
    const tr = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      tr[k * 3] = _col.r;
      tr[k * 3 + 1] = _col.g;
      tr[k * 3 + 2] = _col.b;
    }
    g.setAttribute('aTint', new THREE.BufferAttribute(tr, 3));
    screenBarGeos.push(g);
  };

  // ------------------------------------------------------------ buildings
  for (let i = 0; i < LAYOUT.buildings.length; i++) {
    const b = LAYOUT.buildings[i];
    const sx = b.side === 'R' ? 1 : -1;
    const fx = facadeX(b.side);
    const rotY = facadeRotY(b.side);
    const cx = buildingCenterX(b);
    const z0 = b.z - b.w / 2;
    const z1 = b.z + b.w / 2;
    const seed = 4021 + i * 131;

    const hasTier = b.h > 24 && rnd() > 0.38;
    const bodyH = hasTier ? b.h * 0.74 : b.h;
    const tierH = b.h - bodyH;
    let tierD = 0;
    let tierW = 0;
    let tierZ = b.z;
    let tcx = cx;

    // ------- shop opening
    const sw = Math.min(b.w * 0.64, 6.9);
    const shopZ = b.z + (rnd() - 0.5) * (b.w - sw - 0.9) * 0.85;
    const openZ0 = shopZ - sw / 2;
    const openZ1 = shopZ + sw / 2;
    const glow = b.shop.glow;

    // ------- mass: split around the shop opening so the recess is hollow
    const lw = z1 - openZ1;
    if (lw > 0.08) pushBox(bodyGeos, b.d, TOP_Y, lw, cx, TOP_Y / 2, openZ1 + lw / 2, { color: b.tint });
    const rw = openZ0 - z0;
    if (rw > 0.08) pushBox(bodyGeos, b.d, TOP_Y, rw, cx, TOP_Y / 2, z0 + rw / 2, { color: b.tint });
    pushBox(bodyGeos, b.d, bodyH - TOP_Y, b.w, cx, TOP_Y + (bodyH - TOP_Y) / 2, b.z, { color: b.tint });

    // ------- setback crown
    const hasCrown = hasTier && tierH > 1.2;
    if (hasCrown) {
      tierD = b.d * (0.62 + rnd() * 0.18);
      tierW = b.w * (0.68 + rnd() * 0.18);
      tierZ = b.z + (rnd() - 0.5) * 1.6;
      tcx = cx + sx * (0.85 + (b.d - tierD) * 0.5);
      pushBox(bodyGeos, tierD, tierH, tierW, tcx, bodyH + tierH / 2, tierZ, { color: b.tint });
      const tierFace = tcx - sx * tierD / 2;
      pushBox(stripGeos, 0.07, 0.07, tierW, tierFace - sx * 0.03, bodyH + 0.12, tierZ, { color: glow, tintMul: 0.6 });
      pushBox(stripGeos, 0.07, 0.07, tierW, tierFace - sx * 0.03, bodyH + tierH - 0.12, tierZ, { color: glow, tintMul: 0.6 });
    }

    // ------- rooftop clutter
    const roofTop = hasCrown ? b.h : bodyH;
    const roofCx = hasCrown ? tcx : cx;
    const roofCz = hasCrown ? tierZ : b.z;
    const roofHalfX = (hasCrown ? tierD : b.d) * 0.5;
    const roofHalfZ = (hasCrown ? tierW : b.w) * 0.5;
    const nRoof = 1 + (rnd() < 0.45 ? 1 : 0);
    for (let k = 0; k < nRoof; k++) {
      const rw2 = Math.min(1.6 + rnd() * 3.2, roofHalfZ * 1.5);
      const rd = Math.min(1.4 + rnd() * 3.0, roofHalfX * 1.5);
      const rh = 1.1 + rnd() * 1.9;
      const rx2 = roofCx + sx * ((rnd() - 0.5) * roofHalfX * 0.7);
      const rz2 = roofCz + (rnd() - 0.5) * Math.max(0, roofHalfZ - rw2 * 0.5 - 0.4);
      pushBox(bodyGeos, rd, rh, rw2, rx2, roofTop + rh / 2, rz2, { color: b.tint, uv: 1.8 });
    }

    // water tank on some roofs
    if (!hasCrown && rnd() < 0.34) {
      const tr = 0.85 + rnd() * 0.5;
      const th = 1.3 + rnd() * 0.8;
      const tx2 = cx + sx * (rnd() * 1.6 - 0.2);
      const tz = b.z + (rnd() - 0.5) * (b.w * 0.45);
      pushCyl(poleGeos, tr, tr, th, tx2, bodyH + 0.6 + th / 2, tz, 10);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + 0.4;
        pushCyl(poleGeos, 0.05, 0.05, 0.7, tx2 + Math.cos(a) * tr * 0.7, bodyH + 0.35, tz + Math.sin(a) * tr * 0.7, 4);
      }
      pushBox(poleGeos, tr * 1.5, 0.08, 0.3, tx2, bodyH + 0.75, tz);
    }

    // antenna mast + beacons
    if (rnd() < 0.62) {
      const mastH = 2.4 + rnd() * 3.2;
      const ax = roofCx + sx * ((rnd() - 0.5) * roofHalfX * 0.6);
      const az = roofCz + (rnd() - 0.5) * roofHalfZ * 0.8;
      pushCyl(poleGeos, 0.045, 0.08, mastH, ax, roofTop + mastH / 2, az, 5);
      pushBox(poleGeos, 0.9, 0.05, 0.05, ax, roofTop + mastH * 0.72, az);
      const beaconList = (i & 1) ? beaconAGeos : beaconBGeos;
      const bg = new THREE.SphereGeometry(0.15, 6, 4);
      bg.clearGroups();
      bg.translate(ax, roofTop + mastH + 0.1, az);
      beaconList.push(bg);
    }

    // facade pipes, brackets and drip glints
    const nPipes = rnd() < 0.55 ? 2 : 1;
    for (let k = 0; k < nPipes; k++) {
      const pz = b.z + (rnd() - 0.5) * (b.w * 0.82);
      const ph = bodyH - FACADE_Y0 - 1.2;
      pushCyl(poleGeos, 0.06, 0.07, ph, fx - sx * 0.1, (bodyH + FACADE_Y0 - 1.2) / 2, pz, 5);
      for (let y = 4.9; y < bodyH - 2.2; y += 4.4) {
        pushBox(frameGeos, 0.18, 0.04, 0.09, fx - sx * 0.06, y, pz);
      }
      if (rnd() < 0.55) {
        const dripY = 3.7 + rnd() * 1.6;
        pushBox(stripGeos, 0.032, 0.16, 0.032, fx - sx * 0.12, dripY, pz, { color: 0xafe8ff, tintMul: 1.6 });
        pushBox(stripGeos, 0.022, 0.06, 0.022, fx - sx * 0.1, dripY - 0.6, pz + 0.02, { color: 0xafe8ff, tintMul: 1.0 });
      }
      // hopper head at the top run
      pushBox(poleGeos, 0.24, 0.18, 0.24, fx - sx * 0.1, bodyH - 1.9, pz);
    }

    // AC units on the wall
    const nAC = 2 + ((rnd() * 3) | 0);
    for (let k = 0; k < nAC; k++) {
      const ay = 5.2 + rnd() * Math.max(1, bodyH - 8);
      const az = b.z + (rnd() - 0.5) * (b.w * 0.84);
      pushBox(acGeos, 0.5, 0.58, 0.9, fx - sx * 0.25, ay, az);
      pushPlane(grilleGeos, 0.78, 0.46, fx - sx * 0.505, ay, az, rotY);
      if (rnd() < 0.5) pushBox(poleGeos, 0.06, 0.06, 1.1, fx - sx * 0.6, ay + 0.34, az);
      // drip pipe from the unit
      pushCyl(poleGeos, 0.022, 0.022, 0.7, fx - sx * 0.2, ay - 0.62, az + rnd() * 0.3 - 0.15, 4);
    }

    // protruding vent banks
    if (rnd() < 0.45) {
      const vy = 7.4 + rnd() * Math.max(1, bodyH - 11);
      const vz = b.z + (rnd() - 0.5) * (b.w * 0.74);
      pushBox(acGeos, 0.32, 0.74, 1.08, fx - sx * 0.16, vy, vz);
      pushPlane(grilleGeos, 0.7, 0.62, fx - sx * 0.33, vy, vz, rotY);
      pushBox(frameGeos, 0.08, 0.11, 1.24, fx - sx * 0.15, vy + 0.44, vz);
    }

    // balconies: slab, railing, washing line
    if (bodyH > 16 && rnd() < 0.54) {
      const nBal = 1 + ((rnd() * 3) | 0);
      for (let k = 0; k < nBal; k++) {
        const wy = 5.7 + rnd() * Math.max(2, bodyH - 9.5);
        const wz = b.z + (rnd() - 0.5) * (b.w * 0.66);
        const bw = Math.min(3.2, 1.7 + rnd() * 1.5);
        pushBox(bodyGeos, 0.92, 0.11, bw, fx - sx * 0.44, wy, wz, { color: b.tint, tintMul: 1.7 });
        pushBox(frameGeos, 0.92, 0.52, 0.05, fx - sx * 0.44, wy + 0.32, wz - bw / 2);
        pushBox(frameGeos, 0.92, 0.52, 0.05, fx - sx * 0.44, wy + 0.32, wz + bw / 2);
        pushBox(frameGeos, 0.045, 0.045, bw, fx - sx * 0.88, wy + 0.88, wz);
        for (let p = 0; p < 5; p++) {
          pushBox(frameGeos, 0.026, 0.8, 0.026, fx - sx * 0.88, wy + 0.46, wz - bw * 0.4 + (p * bw) / 4);
        }
        pushBox(frameGeos, 0.05, 0.42, bw, fx - sx * 0.86, wy + 0.27, wz);
        if (rnd() < 0.6) {
          const lw = Math.min(bw * 0.82, 2.1);
          pushPlane(laundryGeos, lw, lw * 0.58, fx - sx * 0.87, wy + 0.12, wz, rotY);
        }
        // small potted plant silhouette
        if (rnd() < 0.5) pushBox(acGeos, 0.16, 0.24, 0.16, fx - sx * 0.76, wy + 0.22, wz - bw * 0.34);
      }
    }

    // fire escape with staggered flights
    if (bodyH > 20 && rnd() < 0.5) {
      const fz = b.z + (rnd() - 0.5) * (b.w * 0.64);
      const nFl = Math.min(7, Math.floor((bodyH - 7) / 3.05));
      for (let f = 0; f < nFl; f++) {
        const fy = 6.4 + f * 3.05;
        pushBox(frameGeos, 1.02, 0.055, 2.0, fx - sx * 0.57, fy, fz);
        pushBox(frameGeos, 0.05, 0.8, 2.0, fx - sx * 1.05, fy + 0.42, fz);
        pushBox(frameGeos, 0.05, 0.05, 2.0, fx - sx * 1.05, fy + 0.84, fz);
        pushBox(frameGeos, 0.05, 0.84, 0.05, fx - sx * 1.05, fy + 0.42, fz - 0.98);
        pushBox(frameGeos, 0.05, 0.84, 0.05, fx - sx * 1.05, fy + 0.42, fz + 0.98);
        if (f < nFl - 1) {
          pushBox(frameGeos, 0.62, 0.035, 1.85, fx - sx * 0.62, fy + 1.5, fz, { rx: 0.72 });
        }
      }
      pushBox(frameGeos, 0.05, 2.9, 0.05, fx - sx * 0.54, 4.6, fz);
      for (let r = 0; r < 8; r++) pushBox(frameGeos, 0.36, 0.04, 0.04, fx - sx * 0.54, 3.5 + r * 0.34, fz);
    }

    // roof parapet, edge light and corner service lamp
    pushBox(frameGeos, 0.2, 0.34, b.w, fx - sx * 0.08, bodyH + 0.17, b.z);
    pushBox(stripGeos, 0.05, 0.05, b.w * 0.94, fx - sx * 0.22, bodyH + 0.36, b.z, { color: glow, tintMul: 1.5 });
    if (rnd() < 0.5) {
      const roofLamp = new THREE.SphereGeometry(0.12, 5, 4);
      roofLamp.clearGroups();
      roofLamp.translate(fx - sx * 0.3, bodyH + 0.44, b.z + (rnd() - 0.5) * b.w * 0.7);
      lanternGeos.push(roofLamp);
    }

    // blinking utility boxes scattered up the facade
    if (rnd() < 0.7) {
      const nBox = 1 + ((rnd() * 3) | 0);
      for (let k = 0; k < nBox; k++) {
        const by = 6 + rnd() * Math.max(2, bodyH - 8);
        const bz2 = b.z + (rnd() - 0.5) * (b.w * 0.86);
        const blinkList = rnd() < 0.5 ? beaconAGeos : beaconBGeos;
        pushBox(blinkList, 0.15, 0.2, 0.24, fx - sx * 0.14, by, bz2);
        pushBox(poleGeos, 0.03, 0.55, 0.03, fx - sx * 0.08, by - 0.36, bz2);
      }
    }

    // side entrance door with a stoop
    if (rnd() < 0.8) {
      const doorZ = clamp(b.z + (shopZ >= b.z ? -1 : 1) * (b.w / 2 - 1.05), z0 + 0.85, z1 - 0.85);
      const doorW = 1.14;
      pushBox(bodyGeos, 0.85, 0.24, doorW + 1.0, fx - sx * 0.45, 0.12, doorZ, { color: b.tint, tintMul: 1.6 });
      pushBox(bodyGeos, 0.55, 0.13, doorW + 0.7, fx - sx * 0.3, 0.24, doorZ, { color: b.tint, tintMul: 1.9 });
      pushBox(signGeos, 0.28, 2.6, doorW + 0.4, fx - sx * 0.08, 1.4, doorZ);
      pushPlane(doorGeos, doorW, 2.3, fx - sx * 0.23, 1.4, doorZ, rotY);
      pushBox(signGeos, 0.46, 0.1, doorW + 0.72, fx - sx * 0.23, 2.72, doorZ);
      const lampGeo = new THREE.SphereGeometry(0.1, 5, 4);
      lampGeo.clearGroups();
      lampGeo.translate(fx - sx * 0.3, 2.52, doorZ + doorW * 0.62);
      lanternGeos.push(lampGeo);
    }

    // ------- facade windows
    const fh = Math.max(1, bodyH - FACADE_Y0);
    const ftex = facadeTexture(b, seed + 17, fh);
    const fmat = new THREE.MeshStandardMaterial({
      map: ftex,
      emissiveMap: ftex,
      emissive: 0xffffff,
      emissiveIntensity: 2.2,
      color: 0x0a0d13,
      roughness: 0.6,
      metalness: 0.24,
    });
    const facadePlane = new THREE.PlaneGeometry(Math.max(1, b.w - 0.28), fh);
    const facadeMesh = new THREE.Mesh(facadePlane, fmat);
    facadeMesh.name = `facade_${b.id}`;
    facadeMesh.position.set(fx - sx * 0.015, FACADE_Y0 + fh / 2, b.z);
    facadeMesh.rotation.y = rotY;
    facadeMesh.matrixAutoUpdate = false;
    facadeMesh.updateMatrix();
    group.add(facadeMesh);

    // ------- shop frame
    pushBox(frameGeos, 0.36, 3.4, 0.36, fx - sx * 0.08, 1.88, openZ0 - 0.1);
    pushBox(frameGeos, 0.36, 3.4, 0.36, fx - sx * 0.08, 1.88, openZ1 + 0.1);
    pushBox(frameGeos, 0.36, 0.4, sw + 0.92, fx - sx * 0.08, 3.38, shopZ);
    pushBox(frameGeos, 0.36, 0.12, sw + 0.92, fx - sx * 0.08, 0.24, shopZ);
    // door frame
    pushBox(frameGeos, 0.22, 2.86, 0.07, fx - sx * 0.1, 1.62, shopZ + sw * 0.26);
    pushBox(frameGeos, 0.22, 0.06, 2.9, fx - sx * 0.1, 3.0, shopZ);
    // sign band above the frame
    pushBox(signGeos, 0.3, 0.84, sw + 0.9, fx - sx * 0.14, 3.92, shopZ);
    pushBox(stripGeos, 0.06, 0.06, sw + 0.82, fx - sx * 0.3, 3.55, shopZ, { color: glow, tintMul: 1.3 });
    pushBox(stripGeos, 0.06, 0.06, sw + 0.82, fx - sx * 0.3, 4.29, shopZ, { color: glow, tintMul: 1.1 });
    // glass edge highlights
    pushBox(stripGeos, 0.05, 2.7, 0.05, fx - sx * 0.29, 1.55, openZ0 + 0.09, { color: glow, tintMul: 4 });
    pushBox(stripGeos, 0.05, 2.7, 0.05, fx - sx * 0.29, 1.55, openZ1 - 0.09, { color: glow, tintMul: 4 });

    // ------- interior
    // Match the shop type to the layout's neon so interior lighting reads correct:
    // amber -> ramen/konbini, cyan -> konbini/arcade, magenta -> host/love, violet -> pachinko.
    const shopPool =
      glow === PALETTE.amber ? ['ramen', 'konbini', 'ramen'] :
      glow === PALETTE.cyan ? ['konbini', 'arcade', 'konbini'] :
      glow === PALETTE.magenta ? ['host', 'love', 'host'] :
      glow === PALETTE.violet ? ['pachinko', 'love', 'host'] :
      glow === PALETTE.lime ? ['konbini', 'arcade', 'konbini'] :
      ['konbini', 'arcade', 'ramen'];
    const shopType = shopPool[(rnd() * shopPool.length) | 0];
    const stex = shopTexture(shopType, glow, seed + 733);
    const smat = new THREE.MeshStandardMaterial({
      map: stex,
      emissiveMap: stex,
      emissive: 0xffffff,
      emissiveIntensity: SHOP_GLOW[shopType],
      color: 0x06090f,
      roughness: 0.5,
      metalness: 0.14,
    });
    if (i === 5) flickerMat = smat;
    const interiorGeo = new THREE.PlaneGeometry(sw - 0.12, 2.66);
    const interior = new THREE.Mesh(interiorGeo, smat);
    interior.name = `shop_${b.id}`;
    interior.position.set(fx + sx * (RECESS - 0.06), 1.6, shopZ);
    interior.rotation.y = rotY;
    interior.matrixAutoUpdate = false;
    interior.updateMatrix();
    group.add(interior);

    // room shell
    pushBox(shopDarkGeos, RECESS + 0.25, SHOP_TOP - 0.22, 0.07, fx + sx * (RECESS / 2), (SHOP_TOP + 0.22) / 2, openZ0 + 0.03);
    pushBox(shopDarkGeos, RECESS + 0.25, SHOP_TOP - 0.22, 0.07, fx + sx * (RECESS / 2), (SHOP_TOP + 0.22) / 2, openZ1 - 0.03);
    pushBox(shopDarkGeos, RECESS + 0.25, 0.09, sw, fx + sx * (RECESS / 2), SHOP_TOP - 0.02, shopZ);
    pushBox(shopDarkGeos, RECESS + 0.25, 0.16, sw, fx + sx * (RECESS / 2), 0.2, shopZ);
    // counter / furniture silhouettes, unique per shop seed
    if (shopType === 'ramen') {
      pushBox(shopDarkGeos, 1.05, 0.62, 0.6, fx + sx * 0.62, 0.52, shopZ);
      pushBox(shopDarkGeos, 1.3, 0.05, 0.8, fx + sx * 0.62, 0.86, shopZ);
      const nStools = 2 + ((rnd() * 3) | 0);
      for (let s = 0; s < nStools; s++) {
        const sz = shopZ - sw * 0.3 + (s * sw * 0.6) / Math.max(1, nStools - 1);
        pushCyl(shopDarkGeos, 0.17, 0.15, 0.5, fx + sx * 1.0, 0.44, sz, 7);
        pushCyl(shopDarkGeos, 0.21, 0.21, 0.05, fx + sx * 1.0, 0.7, sz, 7);
      }
      pushBox(stripGeos, 0.03, 0.05, sw * 0.62, fx + sx * 1.02, 0.9, shopZ, { color: glow, tintMul: 0.8 });
      pushBox(stripGeos, 0.16, 0.05, sw * 0.7, fx + sx * 0.95, 1.05, shopZ, { color: 0xffb43d, tintMul: 0.6 });
    } else if (shopType === 'konbini') {
      pushBox(shopDarkGeos, 0.7, 0.95, 1.5, fx + sx * 0.5, 0.66, shopZ - sw * 0.26);
      pushBox(shopDarkGeos, 0.5, 1.5, 0.5, fx + sx * 0.95, 0.9, shopZ + sw * 0.3);
      for (let s = 0; s < 3; s++) {
        const sz = shopZ - sw * 0.24 + s * sw * 0.13;
        pushBox(shopDarkGeos, 0.34, 1.24, 0.12, fx + sx * 0.88, 0.78, sz);
        pushBox(stripGeos, 0.02, 0.035, sw * 0.1, fx + sx * 0.7, 0.7 + s * 0.28, sz, { color: glow, tintMul: 1.5 });
      }
      pushBox(stripGeos, 0.02, 0.03, sw * 0.42, fx + sx * 0.56, 2.15, shopZ - sw * 0.24, { color: 0xbfefff, tintMul: 1.2 });
    } else if (shopType === 'arcade' || shopType === 'pachinko') {
      pushBox(shopDarkGeos, 0.9, 1.5, 0.9, fx + sx * 0.6, 0.92, shopZ + sw * 0.27);
      pushBox(shopDarkGeos, 0.9, 1.5, 0.9, fx + sx * 0.6, 0.92, shopZ - sw * 0.27);
      const screenColor = shopType === 'arcade' ? 0x22e6ff : glow;
      pushBox(stripGeos, 0.03, 0.46, 0.5, fx + sx * 1.06, 1.28, shopZ + sw * 0.27, { color: screenColor, tintMul: 0.9 });
      pushBox(stripGeos, 0.03, 0.46, 0.5, fx + sx * 1.06, 1.28, shopZ - sw * 0.27, { color: 0xff2e88, tintMul: 0.7 });
      addScreenBar(fx, sx, rotY, shopZ + sw * 0.27, screenColor, i * 0.63);
      addScreenBar(fx, sx, rotY, shopZ - sw * 0.27, 0xff2e88, i * 0.63 + 1.9);
      pushBox(shopDarkGeos, 0.5, 0.5, 0.34, fx + sx * 1.0, 0.25, shopZ);
    } else if (shopType === 'host') {
      pushBox(shopDarkGeos, 0.8, 0.42, 2.0, fx + sx * 0.6, 0.5, shopZ);
      pushBox(shopDarkGeos, 0.42, 1.1, 0.42, fx + sx * 0.78, 0.55, shopZ + sw * 0.33);
      pushBox(shopDarkGeos, 0.16, 1.5, 0.05, fx + sx * 1.16, 1.0, shopZ - sw * 0.24);
      pushBox(stripGeos, 0.03, 0.03, sw * 0.5, fx + sx * 1.1, 2.5, shopZ, { color: 0xffb43d, tintMul: 1.1 });
    } else {
      pushBox(shopDarkGeos, 0.8, 0.42, 2.0, fx + sx * 0.6, 0.5, shopZ);
      pushBox(shopDarkGeos, 0.55, 0.5, 0.9, fx + sx * 1.0, 0.42, shopZ - sw * 0.34);
      pushBox(stripGeos, 0.03, 0.03, sw * 0.44, fx + sx * 0.92, 2.62, shopZ, { color: 0xff2e88, tintMul: 0.7 });
    }
    // ceiling strip inside the recess
    pushBox(stripGeos, 0.16, 0.035, sw * 0.74, fx + sx * 0.95, 2.82, shopZ, { color: glow, tintMul: 0.7 });

    // glass pane in the opening
    pushPlane(glassGeos, sw - 0.05, 2.72, fx - sx * 0.05, 1.62, shopZ, rotY);

    // half-raised security shutter on some shops
    if (rnd() < 0.3) {
      pushPlane(shutterGeos, sw - 0.14, 1.2, fx - sx * 0.075, 2.36, shopZ, rotY);
      pushBox(frameGeos, 0.12, 0.16, sw + 0.06, fx - sx * 0.13, 2.98, shopZ);
      pushBox(frameGeos, 0.14, 0.07, sw + 0.06, fx - sx * 0.13, 1.73, shopZ);
    }

    // ground glow spill
    pushPlane(spillGeos, sw * 1.05, 3.4, fx - sx * 1.6, 0.192, shopZ, 0, -Math.PI / 2, {
      color: glow,
      tintMul: 2.2,
    });

    // ------- awning
    const hasAwning = rnd() < 0.82;
    const aw = sw + 0.86;
    if (hasAwning) {
      const depth = 1.3;
      pushBox(frameGeos, depth, 0.09, aw, fx - sx * (depth / 2 + 0.03), 3.06, shopZ, { rz: sx * 0.13 });
      pushBox(stripGeos, depth * 0.92, 0.035, aw - 0.12, fx - sx * (depth / 2 + 0.03), 2.965, shopZ, {
        rz: sx * 0.13,
        color: glow,
        tintMul: 1.5,
      });
      // hanger rods
      pushBox(frameGeos, 0.05, 0.05, 0.05, fx - sx * 0.9, 3.24, shopZ - aw * 0.4);
      pushBox(frameGeos, 0.05, 0.05, 0.05, fx - sx * 0.9, 3.24, shopZ + aw * 0.4);
      // diagonal cross-brace struts from facade to awning lip
      pushBox(frameGeos, 1.2, 0.045, 0.045, fx - sx * 0.58, 2.76, shopZ - aw * 0.4, { rz: sx * 0.6 });
      pushBox(frameGeos, 1.2, 0.045, 0.045, fx - sx * 0.58, 2.76, shopZ + aw * 0.4, { rz: sx * 0.6 });
      // under-awning tube light
      pushBox(stripGeos, depth * 0.56, 0.026, 0.05, fx - sx * (depth * 0.58 + 0.03), 2.93, shopZ - aw * 0.36, {
        color: glow,
        tintMul: 1.4,
      });
    }

    // ------- noren curtain
    if (rnd() < 0.34) {
      pushPlane(norenGeos, Math.min(sw * 0.72, 4.6), 0.8, fx - sx * 0.45, 2.62, shopZ, rotY);
      pushCyl(poleGeos, 0.045, 0.045, Math.min(sw * 0.78, 4.9), fx - sx * 0.45, 3.04, shopZ, 5, { rx: Math.PI / 2 });
    }

    // ------- blade signage (structural, no text)
    const bbNear = LAYOUT.billboards.some((bb2) => {
      const sideOfBb = bb2.pos[0] > 0 ? 'R' : 'L';
      return sideOfBb === b.side && Math.abs(bb2.pos[2] - b.z) < bb2.w * 0.55 + 6.5 && bb2.rotY !== 0;
    });
    if (!bbNear && rnd() < 0.8) {
      const by = 5.4 + rnd() * Math.max(1, bodyH - 12);
      const bz = b.z + (rnd() - 0.5) * (b.w * 0.55);
      pushBox(signGeos, 0.95, 2.6, 0.24, fx - sx * 0.55, by, bz);
      pushBox(stripGeos, 0.06, 2.4, 0.05, fx - sx * 1.0, by, bz + 0.13, { color: glow, tintMul: 1.4 });
      pushBox(stripGeos, 0.06, 2.4, 0.05, fx - sx * 1.0, by, bz - 0.13, { color: glow, tintMul: 0.8 });
      pushBox(stripGeos, 0.9, 0.06, 0.05, fx - sx * 0.55, by + 1.32, bz + 0.13, { color: glow, tintMul: 0.6 });
      if (rnd() < 0.6) {
        // horizontal shop sign slab just above the awning line
        pushBox(signGeos, 0.24, 0.62, Math.min(sw * 0.9, 5), fx - sx * 0.18, 4.85, shopZ + (rnd() - 0.5) * 1.2);
      }
    }

    // ------- lanterns under the awning
    if (hasAwning && rnd() < 0.55) {
      const count = 2 + ((rnd() * 2) | 0);
      for (let k = 0; k < count; k++) {
        const lz = shopZ - aw * 0.42 + (k * aw * 0.84) / Math.max(1, count - 1);
        const lg = new THREE.SphereGeometry(0.19, 6, 5);
        lg.clearGroups();
        lg.scale(1, 1.22, 1);
        lg.translate(fx - sx * 0.82, 2.42, lz);
        lanternGeos.push(lg);
        pushCyl(poleGeos, 0.012, 0.012, 0.3, fx - sx * 0.82, 2.64, lz, 4);
      }
    }

    shopAnchors.push({ b, sx, fx, shopZ, sw, glow });
  }

  // ------------------------------------------------------------ gap infill
  function fillGaps(side) {
    const sx = side === 'R' ? 1 : -1;
    const fx = facadeX(side);
    const segs = LAYOUT.buildings
      .filter((b) => b.side === side)
      .map((b) => [b.z - b.w / 2, b.z + b.w / 2])
      .sort((a, b) => b[1] - a[1]);
    const gaps = [];
    let cursor = LAYOUT.backWallZ;
    for (let i = 0; i < segs.length; i++) {
      if (cursor - segs[i][1] > 0.12) gaps.push([segs[i][1], cursor]);
      cursor = segs[i][0];
    }
    if (cursor > LAYOUT.endWall.z + 0.12) gaps.push([LAYOUT.endWall.z, cursor]);

    for (let i = 0; i < gaps.length; i++) {
      const g0 = gaps[i][0];
      const g1 = gaps[i][1];
      const gw = g1 - g0;
      const isEnd = g1 >= LAYOUT.backWallZ - 0.01 || g0 <= LAYOUT.endWall.z + 0.01;
      const gh = isEnd ? 16 + rnd() * 9 : 8 + rnd() * 8;
      const gd = isEnd ? 6 + rnd() * 4 : 3 + rnd() * 2.5;
      const set = 0.34;
      const gcx = fx + sx * (set + gd / 2);
      pushBox(bodyGeos, gd, gh, gw, gcx, gh / 2, (g0 + g1) / 2, { color: 0x0b0f16 });
      // alley openings: warm recessed glow, dark reveal, spill, service door
      const face = fx + sx * set;
      const mid = (g0 + g1) / 2;
      const rotY = facadeRotY(side);
      if (gw > 2.2) {
        const openingW = Math.min(2.1, gw * 0.48);
        const warmZ = mid - gw * 0.22;
        pushPlane(alleyGeos, openingW, 2.5, face - sx * 0.02, 1.42, warmZ, rotY);
        pushBox(signGeos, 0.12, 2.7, 0.12, face - sx * 0.04, 1.35, warmZ - openingW / 2);
        pushBox(signGeos, 0.12, 2.7, 0.12, face - sx * 0.04, 1.35, warmZ + openingW / 2);
        pushBox(signGeos, 0.2, 0.2, openingW + 0.24, face - sx * 0.06, 2.72, warmZ);
        pushBox(stripGeos, 0.06, 0.06, openingW, face - sx * 0.1, 2.61, warmZ, { color: 0xffb43d, tintMul: 1.2 });
        pushPlane(spillGeos, Math.min(2.6, gw * 0.62), 2.4, fx - sx * 1.15, 0.192, warmZ, 0, -Math.PI / 2, {
          color: 0xffb43d,
          tintMul: 1.2,
        });
        pushCyl(lanternGeos, 0.06, 0.06, 0.16, face - sx * 0.18, 2.62, warmZ, 5, { rx: Math.PI / 2 });
      }
      if (gw > 1.2) {
        const doorW = Math.min(1.4, gw * 0.42);
        const doorZ = mid + (gw > 2.2 ? gw * 0.28 : 0);
        pushBox(signGeos, 0.14, 2.1, doorW, face - sx * 0.07, 1.3, doorZ);
        pushPlane(doorGeos, doorW * 0.86, 1.9, face - sx * 0.15, 1.26, doorZ, rotY);
        pushBox(stripGeos, 0.05, 0.9, 0.05, face - sx * 0.12, 2.1, doorZ + doorW * 0.38, {
          color: 0x22e6ff,
          tintMul: 1.1,
        });
      }
      pushCyl(poleGeos, 0.06, 0.07, gh * 0.8, face - sx * 0.12, gh * 0.4, g0 + gw * 0.2, 5);
      if (gw > 2.5) {
        pushBox(stripGeos, 0.06, 0.06, gw * 0.8, face - sx * 0.05, gh - 0.5, (g0 + g1) / 2, {
          color: 0xff2e88,
          tintMul: 0.7,
        });
      }
    }
  }
  fillGaps('R');
  fillGaps('L');

  // ------------------------------------------------------------ sidewalks
  const Z0 = LAYOUT.backWallZ;
  const Z1 = LAYOUT.endWall.z;
  const midZ = (Z0 + Z1) / 2;
  const lenZ = Z0 - Z1;
  const walkMidX = (LAYOUT.sidewalk.inner + LAYOUT.sidewalk.outer) / 2;
  pushBox(sidewalkGeos, 4.5, 0.18, lenZ, -walkMidX, 0.09, midZ, { uv: 1.25 });
  pushBox(sidewalkGeos, 4.5, 0.18, lenZ, walkMidX, 0.09, midZ, { uv: 1.25 });

  // curbs (top slightly above the sidewalk)
  pushBox(curbGeos, 0.6, 0.24, lenZ, -7.6, 0.12, midZ, { uv: 1.2 });
  pushBox(curbGeos, 0.6, 0.24, lenZ, 7.6, 0.12, midZ, { uv: 1.2 });
  // painted curb edge stripes
  pushBox(paintGeos, 0.16, 0.02, lenZ, -7.36, 0.249, midZ, { color: 0xd8b45a, tintMul: 2.2 });
  pushBox(paintGeos, 0.16, 0.02, lenZ, 7.36, 0.249, midZ, { color: 0xd8b45a, tintMul: 2.2 });

  // storm drains along the curb
  for (let z = 50; z > -128; z -= 21) {
    pushBox(grateGeos, 0.55, 0.035, 1.0, -7.86, 0.172, z, { uv: 1 });
    pushBox(grateGeos, 0.55, 0.035, 1.0, 7.86, 0.172, z + 9, { uv: 1 });
  }

  // manholes on the wet road
  const holes = [[2.4, 8], [-3.6, -16], [1.0, -52], [-2.8, -76], [3.2, -104]];
  for (let i = 0; i < holes.length; i++) {
    const g = new THREE.CircleGeometry(0.58, 14);
    g.clearGroups();
    g.rotateX(-Math.PI / 2);
    g.translate(holes[i][0], 0.012, holes[i][1]);
    manholeGeos.push(g);
  }

  // crosswalk near z = -90
  for (let i = 0; i < 10; i++) {
    pushBox(paintGeos, 13.6, 0.02, 0.62, 0, 0.013, -86.4 - i * 0.95, { color: 0xdde7ef, tintMul: 1.5 });
  }
  // stop line
  pushBox(paintGeos, 13.8, 0.02, 0.4, 0, 0.013, -84.4, { color: 0xd8e2ea, tintMul: 1.3 });

  // ------------------------------------------------------------ utility poles + cables
  const poleR = [44, 18, -8, -34, -60, -86, -112];
  const poleL = [40, 14, -12, -38, -64, -90, -116];
  const poleX = 9.5;
  const buildPole = (x, z, flip) => {
    pushCyl(poleGeos, 0.13, 0.17, 11.5, x, 5.75, z, 8);
    pushBox(poleGeos, 0.16, 0.16, 1.7, x, 9.5, z, { ry: flip ? 0.04 : 0 });
    pushBox(poleGeos, 0.14, 0.14, 1.4, x, 8.85, z);
    // transformers
    const tx = x + (flip ? -0.34 : 0.34);
    const tx2 = x + (flip ? 0.3 : -0.3);
    pushCyl(poleGeos, 0.29, 0.29, 0.78, tx, 7.7, z - 0.22, 8);
    pushCyl(poleGeos, 0.22, 0.22, 0.62, tx2, 7.72, z + 0.24, 8);
    // additive hum shells wrapped around the coils (one merged draw call)
    pushCyl(humGeos, 0.315, 0.315, 0.82, tx, 7.7, z - 0.22, 8);
    pushCyl(humGeos, 0.245, 0.245, 0.66, tx2, 7.72, z + 0.24, 8);
    // insulators + junction box
    pushBox(poleGeos, 0.28, 0.55, 0.34, x, 6.6, z + 0.3);
    pushBox(poleGeos, 0.1, 0.18, 0.1, x, 8.72, z - 0.6);
    pushBox(poleGeos, 0.1, 0.18, 0.1, x, 8.72, z + 0.6);
    // status LEDs on the transformer and junction box (existing blink batches)
    pushBox(beaconAGeos, 0.045, 0.035, 0.045, tx, 8.12, z - 0.22, { uv: 0 });
    pushBox(beaconBGeos, 0.035, 0.045, 0.035, x, 6.9, z + 0.3, { uv: 0 });
    // signage strap
    pushBox(signGeos, 0.24, 1.1, 0.24, x, 3.5, z);
    pushBox(stripGeos, 0.05, 0.9, 0.05, x + (flip ? -0.14 : 0.14), 3.5, z, { color: 0xffb43d, tintMul: 1.0 });
  };
  for (let i = 0; i < poleR.length; i++) buildPole(poleX, poleR[i], false);
  for (let i = 0; i < poleL.length; i++) buildPole(-poleX, poleL[i], true);

  for (let i = 0; i < poleR.length - 1; i++) {
    const zA = poleR[i];
    const zB = poleR[i + 1];
    for (let k = 0; k < 3; k++) {
      const a = new THREE.Vector3(poleX + (k - 1) * 0.36, 9.35 - k * 0.3, zA);
      const b = new THREE.Vector3(poleX + (k - 1) * 0.36, 9.35 - k * 0.3, zB);
      const m = new THREE.Vector3(poleX + (k - 1) * 0.36, 9.35 - k * 0.3 - (0.95 + k * 0.24), (zA + zB) / 2);
      cableGeos.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, m, b), 9, 0.032, 3, false));
    }
  }
  for (let i = 0; i < poleL.length - 1; i++) {
    const zA = poleL[i];
    const zB = poleL[i + 1];
    for (let k = 0; k < 3; k++) {
      const a = new THREE.Vector3(-poleX + (1 - k) * 0.34, 9.3 - k * 0.34, zA);
      const b = new THREE.Vector3(-poleX + (1 - k) * 0.34, 9.3 - k * 0.34, zB);
      const m = new THREE.Vector3(-poleX + (1 - k) * 0.34, 9.3 - k * 0.34 - (1.0 + k * 0.2), (zA + zB) / 2);
      cableGeos.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, m, b), 9, 0.03, 3, false));
    }
  }
  // cables crossing the street
  for (let i = 0; i < 4; i++) {
    const z = 30 - i * 28;
    const a = new THREE.Vector3(-poleX, 9.1 + i * 0.1, z);
    const b = new THREE.Vector3(poleX, 9.25 + i * 0.08, z - 3);
    const m = new THREE.Vector3(0, 7.4 - i * 0.1, z + 1);
    cableGeos.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, m, b), 10, 0.034, 3, false));
    const a2 = a.clone();
    a2.y += 0.2;
    const b2 = b.clone();
    b2.y += 0.2;
    cableGeos.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a2, m, b2), 10, 0.028, 3, false));
  }
  // tangled drops from a few poles
  for (let i = 0; i < poleR.length; i += 2) {
    const a = new THREE.Vector3(poleX - 0.2, 8.9, poleR[i]);
    const b = new THREE.Vector3(poleX - 1.8, 5.2, poleR[i] + 0.8);
    const m = new THREE.Vector3(poleX - 2.4, 7.4, poleR[i] + 1.2);
    cableGeos.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, m, b), 8, 0.024, 3, false));
  }

  // ------------------------------------------------------------ vending machines
  const vends = [
    { x: 10.45, z: 22.5, body: 0xd8333e, panel: 0xeaf6ff },
    { x: 10.45, z: -14.5, body: 0x2b6fd6, panel: 0xdfe9f5 },
    { x: 10.45, z: -58.5, body: 0xd8dde4, panel: 0xff3b6b },
    { x: -10.45, z: 6.0, body: 0x2f9e64, panel: 0xf1f6ff },
    { x: -10.45, z: -70.0, body: 0xc23a4a, panel: 0xf4f7ff },
  ];
  for (let i = 0; i < vends.length; i++) {
    const v = vends[i];
    const sx = v.x > 0 ? 1 : -1;
    const rotY = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
    pushBox(vendBodyGeos, 0.84, 1.9, 1.0, v.x, 1.13, v.z);
    pushBox(stripGeos, 0.05, 1.7, 0.05, v.x - sx * 0.44, 1.13, v.z - 0.45, { color: v.panel, tintMul: 1.6 });
    const vt = vendingTexture(v.body, v.panel, 8801 + i * 37);
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 1.68), new THREE.MeshBasicMaterial({ map: vt, toneMapped: false }));
    pm.name = `vending_${i}`;
    pm.position.set(v.x - sx * 0.45, 1.15, v.z);
    pm.rotation.y = rotY;
    pm.matrixAutoUpdate = false;
    pm.updateMatrix();
    group.add(pm);
    const spr = glowSprite(css(v.body, 1, 1), 3.2, 0.24);
    spr.position.set(v.x - sx * 0.85, 1.2, v.z);
    group.add(spr);
    vendPanels.push({ mat: pm.material, spr, phase: i * 0.37 });
    // additive display scan / coin-slot pulse overlay (merged once below)
    const sg = new THREE.PlaneGeometry(0.74, 1.68);
    sg.rotateY(rotY);
    sg.translate(v.x - sx * 0.468, 1.15, v.z);
    const sv = sg.attributes.position.count;
    const sph = new Float32Array(sv);
    for (let k = 0; k < sv; k++) sph[k] = (i * 0.37) % 1;
    sg.setAttribute('aPhase', new THREE.BufferAttribute(sph, 1));
    vendScanGeos.push(sg);
  }

  // ------------------------------------------------------------ hydrant, bags, bollards
  pushCyl(hydrantGeos, 0.17, 0.2, 0.42, -8.9, 0.38, 14, 8);
  const cap = new THREE.SphereGeometry(0.19, 8, 5);
  cap.clearGroups();
  cap.translate(-8.9, 0.63, 14);
  hydrantGeos.push(cap);
  pushCyl(hydrantGeos, 0.07, 0.07, 0.42, -8.9, 0.42, 14, 6, { rz: Math.PI / 2 });
  pushCyl(hydrantGeos, 0.24, 0.26, 0.08, -8.9, 0.19, 14, 8);

  // trash bags clustered by shop frames
  for (let i = 0; i < shopAnchors.length; i++) {
    if (rnd() > 0.55) continue;
    const a = shopAnchors[i];
    const cluster = 2 + ((rnd() * 3) | 0);
    for (let k = 0; k < cluster; k++) {
      const bag = new THREE.SphereGeometry(0.2 + rnd() * 0.12, 6, 4);
      bag.clearGroups();
      bag.scale(1, 0.86, 0.82);
      bag.rotateY(rnd() * Math.PI);
      bag.translate(a.fx - a.sx * (0.9 + rnd() * 0.7), 0.3 + rnd() * 0.06, a.shopZ + a.sw * 0.5 + 0.35 + rnd() * 0.5);
      bagGeos.push(bag);
    }
  }

  // bollards near the crossing and shop fronts
  const bollards = [12.5, 9.5, -18.5, -21.5, -84.2, -95.4];
  for (let i = 0; i < bollards.length; i++) {
    for (let s = -1; s <= 1; s += 2) {
      pushCyl(poleGeos, 0.075, 0.085, 0.78, s * 7.95, 0.39, bollards[i], 8);
      pushCyl(stripGeos, 0.082, 0.082, 0.05, s * 7.95, 0.62, bollards[i], 8, { color: 0xffb43d, tintMul: 1.0 });
    }
  }

  // ------------------------------------------------------------ traffic signals
  const buildSignal = (side, z, offset) => {
    const sx = side === 'R' ? 1 : -1;
    const px = sx * 8.3;
    pushCyl(poleGeos, 0.09, 0.12, 5.4, px, 2.7, z, 8);
    pushBox(signGeos, 0.26, 0.9, 0.3, px, 0.45, z);
    // arm over the road
    const headX = sx * 5.7;
    pushBox(signGeos, 2.7, 0.1, 0.1, (px + headX) / 2, 5.05, z);
    pushBox(signGeos, 0.1, 0.2, 0.1, headX, 4.9, z);
    // vertical signal head
    pushBox(signGeos, 0.46, 1.16, 0.32, headX, 4.0, z);
    pushBox(signGeos, 0.62, 0.2, 0.44, headX, 4.6, z);
    // lamps (facing +Z, toward the camera): live lens meshes driven per frame
    const lens = (mat, radius, y) => {
      const g = new THREE.CircleGeometry(radius, 12);
      g.clearGroups();
      g.translate(headX, y, z + 0.18);
      const mesh = new THREE.Mesh(g, mat);
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      return mesh;
    };
    const matRed = matLampRed.clone();
    const matAmber = matLampAmber.clone();
    const matGreen = matLampGreen.clone();
    lens(matRed, 0.115, 4.32);
    lens(matAmber, 0.1, 4.0);
    lens(matGreen, 0.105, 3.66);
    // hoods
    pushBox(signGeos, 0.34, 0.09, 0.3, headX, 4.46, z + 0.12);
    pushBox(signGeos, 0.34, 0.09, 0.3, headX, 4.14, z + 0.12);
    pushBox(signGeos, 0.34, 0.09, 0.3, headX, 3.8, z + 0.12);
    // pedestrian box with its own walk/stop material
    pushBox(signGeos, 0.36, 0.5, 0.26, px, 2.5, z);
    const pedMat = new THREE.MeshBasicMaterial({ map: walkTex, toneMapped: false });
    const pedGeo = new THREE.PlaneGeometry(0.3, 0.4);
    pedGeo.translate(px, 2.52, z + 0.14);
    const ped = new THREE.Mesh(pedGeo, pedMat);
    ped.matrixAutoUpdate = false;
    group.add(ped);
    pushBox(signGeos, 0.2, 0.2, 0.32, px, 2.86, z + 0.04);
    // white glow sprite tinted per active phase (one draw call per signal)
    const spr = glowSprite(0xffffff, 1.8, 0.5);
    spr.position.set(headX, 4.32, z + 0.35);
    group.add(spr);
    signals.push({ offset, red: matRed, amber: matAmber, green: matGreen, pedMat, spr, walk: true });
  };
  buildSignal('R', -20, 8.4);
  buildSignal('L', -90, 0.0);

  // ------------------------------------------------------------ merge
  addMesh('body', bodyGeos, matBody);
  addMesh('shop_dark', shopDarkGeos, matShopDark);
  addMesh('shop_frames', frameGeos, matFrame);
  addMesh('signage_dark', signGeos, matSign);
  addMesh('shop_glass', glassGeos, matGlass);
  addMesh('light_strips', stripGeos, matStrip);
  addMesh('light_spill', spillGeos, matSpill);
  addMesh('noren', norenGeos, matNoren);
  addMesh('ac_boxes', acGeos, matPole);
  addMesh('ac_grilles', grilleGeos, matGrille);
  addMesh('poles', poleGeos, matPole);
  addMesh('cables', cableGeos, matCable);
  addMesh('sidewalks', sidewalkGeos, matSidewalk);
  addMesh('curbs', curbGeos, matCurb);
  addMesh('paint', paintGeos, matPaint);
  addMesh('grates', grateGeos, matGrate);
  addMesh('manholes', manholeGeos, matManhole);
  addMesh('trash', bagGeos, matBag);
  addMesh('lanterns', lanternGeos, matLantern);
  addMesh('hydrant', hydrantGeos, matHydrant);
  addMesh('vending_bodies', vendBodyGeos, matVendBody);
  addMesh('beacons_a', beaconAGeos, matBeaconA);
  addMesh('beacons_b', beaconBGeos, matBeaconB);
  addMesh('utility_hum', humGeos, matUtilityHum);
  addMesh('laundry', laundryGeos, matLaundry);
  addMesh('security_shutters', shutterGeos, matShutter);
  addMesh('entrance_doors', doorGeos, matDoor);
  addMesh('alley_interiors', alleyGeos, matAlley);

  // Additive chase/scan overlays: one merged mesh each, driven by a time uniform.
  if (screenBarGeos.length) {
    const merged = mergeGeometries(screenBarGeos, false);
    for (let i = 0; i < screenBarGeos.length; i++) screenBarGeos[i].dispose();
    merged.computeBoundingSphere();
    screenBarMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: `
        attribute float aPhase;
        attribute vec3 aTint;
        varying vec2 vUv;
        varying float vPhase;
        varying vec3 vTint;
        void main() {
          vUv = uv;
          vPhase = aPhase;
          vTint = aTint;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        varying float vPhase;
        varying vec3 vTint;
        void main() {
          float y = fract(vUv.y - uTime * 0.95 + vPhase);
          float scan = smoothstep(0.86, 0.97, y);
          float flick = 0.72 + 0.28 * sin(uTime * 6.1 + vPhase * 6.283);
          float edge = smoothstep(0.0, 0.04, vUv.x) * smoothstep(0.0, 0.04, 1.0 - vUv.x);
          float a = edge * (0.07 + scan * 0.5 * flick);
          gl_FragColor = vec4(vTint * (0.55 + scan * 1.8 * flick), a);
        }
      `,
    });
    const barMesh = new THREE.Mesh(merged, screenBarMat);
    barMesh.name = 'arcade_screen_fx';
    barMesh.matrixAutoUpdate = false;
    barMesh.renderOrder = 3;
    group.add(barMesh);
  }
  if (vendScanGeos.length) {
    const merged = mergeGeometries(vendScanGeos, false);
    for (let i = 0; i < vendScanGeos.length; i++) vendScanGeos[i].dispose();
    merged.computeBoundingSphere();
    vendScanMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: `
        attribute float aPhase;
        varying vec2 vUv;
        varying float vPhase;
        void main() {
          vUv = uv;
          vPhase = aPhase;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        varying float vPhase;
        void main() {
          float scanY = fract(vUv.y - uTime * 0.22 + vPhase);
          float scan = smoothstep(0.955, 1.0, scanY);
          float display = smoothstep(0.14, 0.17, vUv.y) * smoothstep(0.0, 0.03, 0.99 - vUv.y);
          float slotPulse = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 2.6 + vPhase * 6.283));
          float slot = smoothstep(0.66, 0.675, vUv.x) * smoothstep(0.0, 0.015, 0.775 - vUv.x) *
                       smoothstep(0.235, 0.25, vUv.y) * smoothstep(0.0, 0.015, 0.305 - vUv.y);
          float edge = smoothstep(0.0, 0.04, vUv.x) * smoothstep(0.0, 0.04, 1.0 - vUv.x);
          float a = edge * (display * (0.028 + scan * 0.5) + slot * 0.42 * slotPulse);
          vec3 col = mix(vec3(0.62, 0.9, 1.0), vec3(1.0, 0.82, 0.38), slot);
          gl_FragColor = vec4(col * (0.8 + scan * 1.4), a);
        }
      `,
    });
    const scanMesh = new THREE.Mesh(merged, vendScanMat);
    scanMesh.name = 'vending_scan_fx';
    scanMesh.matrixAutoUpdate = false;
    scanMesh.renderOrder = 3;
    group.add(scanMesh);
  }

  // ------------------------------------------------------------ update
  const beacons = [
    { mat: matBeaconA, rate: 1.15, phase: 0.0 },
    { mat: matBeaconB, rate: 1.67, phase: 2.2 },
  ];
  const SIGNAL_CYCLE = 14.0;
  const SIGNAL_GREEN = 6.2;
  const SIGNAL_AMBER = 7.8;

  function update(t) {
    for (let i = 0; i < beacons.length; i++) {
      const b = beacons[i];
      const s = Math.sin(t * b.rate + b.phase);
      b.mat.emissiveIntensity = s > 0.45 ? 3.4 : 0.2;
    }
    if (flickerMat) {
      const f = Math.sin(t * 8.7) * 0.6 + Math.sin(t * 23.1) * 0.4;
      flickerMat.emissiveIntensity = f < -0.5 ? 0.45 : 1.55 + f * 0.14;
    }

    // Deterministic vehicle signal cycle; pedestrians walk while vehicles are red.
    for (let i = 0; i < signals.length; i++) {
      const s = signals[i];
      const p = (t + s.offset) % SIGNAL_CYCLE;
      const phase = p < SIGNAL_GREEN ? 'green' : p < SIGNAL_AMBER ? 'amber' : 'red';
      s.red.emissiveIntensity = phase === 'red' ? 2.6 : 0.03;
      s.amber.emissiveIntensity = phase === 'amber' ? 2.2 : 0.03;
      s.green.emissiveIntensity = phase === 'green' ? 2.4 : 0.03;
      s.spr.material.color.setHex(phase === 'red' ? 0xff2f45 : phase === 'amber' ? 0xffb43d : 0x37ffa8);
      s.spr.position.y = phase === 'red' ? 4.32 : phase === 'amber' ? 4.0 : 3.66;
      s.spr.material.opacity = 0.4 + 0.08 * Math.sin(t * 5.3 + i * 1.4);
      const redPhase = phase === 'red';
      const flashStop = redPhase && p > SIGNAL_CYCLE - 1.7 && Math.sin(t * 9.0) > 0;
      const walk = redPhase && !flashStop;
      if (walk !== s.walk) {
        s.pedMat.map = walk ? walkTex : walkStopTex;
        s.walk = walk;
      }
    }

    // Facade light strips, shop spill and vending screens breathe instead of
    // staying baked static; time uniforms drive the two additive overlays.
    matStrip.color.setScalar(0.95 + 0.05 * Math.sin(t * 0.85) + 0.015 * Math.sin(t * 11.7));
    matSpill.opacity = 0.5 + 0.07 * (0.5 + 0.5 * Math.sin(t * 1.35 + 0.5));
    matUtilityHum.opacity = 0.055 + 0.04 * (0.5 + 0.5 * Math.sin(t * 1.7));
    if (screenBarMat) screenBarMat.uniforms.uTime.value = t;
    if (vendScanMat) vendScanMat.uniforms.uTime.value = t;
    for (let i = 0; i < vendPanels.length; i++) {
      const v = vendPanels[i];
      v.mat.color.setScalar(0.9 + 0.08 * Math.sin(t * 2.3 + v.phase * 6.283));
      v.spr.material.opacity = 0.16 + 0.08 * (0.5 + 0.5 * Math.sin(t * 1.6 + v.phase * 6.283));
    }
  }

  return { group, update };
}
