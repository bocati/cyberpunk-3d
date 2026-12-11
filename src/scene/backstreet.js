// Dead-end block behind the spawn (z = 26 .. 50). A five-storey apartment/commercial
// wall at z = 50 closes the street: konbini, tiled entrance, graffiti shutter and a
// ramen counter at street level, lit windows/balconies/laundry/fire escape above.
// Both sidewalks gain props (animated vending machines, phone booth, bike rack,
// dumpster, barricades, puddles, steam) and the side facades continue to the corner.
// Static geometry is merged by material; only signs, laundry, fans, drums, CCTV,
// a clock, an elevator indicator and steam move per frame.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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
const WALL_Z = 50;            // facade plane of the closing block
const WALL_W = 30;            // x in [-15, 15]
const WALL_H = 18.4;
const STOP_Z = 48;            // barricade line; walkable street ends here
const FACADE = WALL_Z - 0.03;

const _m4 = new THREE.Matrix4();
const _eul = new THREE.Euler();
const _q = new THREE.Quaternion();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _yAxis = new THREE.Vector3(0, 1, 0);
const _col = new THREE.Color();

// ---------------------------------------------------------------- geometry helpers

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

function boxGeo(w, h, d, uvScale = 0) {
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

function addBox(list, w, h, d, x, y, z, color = 0x5c6674, o = {}) {
  const g = boxGeo(w, h, d, o.uv ?? 0);
  tintGeo(g, color, o.mul ?? 1);
  place(g, x, y, z, o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  list.push(g);
}

function addCyl(list, rTop, rBot, h, x, y, z, color = 0x5c6674, o = {}) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, o.seg ?? 7, 1, false);
  g.clearGroups();
  tintGeo(g, color, o.mul ?? 1);
  place(g, x, y, z, o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  list.push(g);
}

function addTorus(list, r, tube, x, y, z, color, o = {}) {
  const g = new THREE.TorusGeometry(r, tube, o.segRad ?? 4, o.segTub ?? 14, o.arc ?? TAU);
  g.clearGroups();
  tintGeo(g, color, o.mul ?? 1);
  place(g, x, y, z, o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  list.push(g);
}

function addCircle(list, r, x, y, z, color, o = {}) {
  const g = new THREE.CircleGeometry(r, o.seg ?? 16);
  g.clearGroups();
  tintGeo(g, color, o.mul ?? 1);
  place(g, x, y, z, o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  list.push(g);
}

function addRod(list, ax, ay, az, bx, by, bz, r, color, o = {}) {
  _v1.set(bx - ax, by - ay, bz - az);
  const len = _v1.length();
  if (len < 1e-4) return;
  _v2.copy(_v1).normalize();
  const g = new THREE.CylinderGeometry(r, r, len, o.seg ?? 6, 1, false);
  g.clearGroups();
  tintGeo(g, color, o.mul ?? 1);
  _q.setFromUnitVectors(_yAxis, _v2);
  _m4.compose(_v1.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5), _q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(_m4);
  list.push(g);
}

// Plane sampling a sub-rect of a CanvasTexture atlas. cell = [px, py, pw, ph].
function addAtlasPlane(list, w, h, cell, atlasW, atlasH, x, y, z, o = {}) {
  const g = new THREE.PlaneGeometry(w, h);
  g.clearGroups();
  const uv = g.attributes.uv;
  const u0 = cell[0] / atlasW;
  const u1 = (cell[0] + cell[2]) / atlasW;
  const v0 = 1 - (cell[1] + cell[3]) / atlasH;
  const v1 = 1 - cell[1] / atlasH;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  }
  uv.needsUpdate = true;
  tintGeo(g, o.tint ?? 0xffffff, o.mul ?? 1);
  place(g, x, y, z, o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  list.push(g);
}

// ---------------------------------------------------------------- canvas textures

function neonText(ctx, text, x, y, size, color, align = 'center') {
  ctx.save();
  ctx.font = jpFont(size);
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.shadowColor = color;
  ctx.shadowBlur = size * 0.34;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.shadowBlur = size * 0.1;
  ctx.globalAlpha = 0.7;
  ctx.fillStyle = '#f5ffff';
  ctx.fillText(text, x, y);
  ctx.restore();
}

function wallTexture() {
  const rand = mulberry32(0xbac45);
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.fillStyle = '#252d3b';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = 'rgba(9,13,20,0.62)';
    ctx.fillRect(0, y, 256, 2);
    ctx.fillStyle = 'rgba(112,126,150,0.16)';
    ctx.fillRect(0, y + 2, 256, 1);
  }
  for (let x = 0; x < 256; x += 64) {
    ctx.fillStyle = 'rgba(6,9,14,0.5)';
    ctx.fillRect(x, 0, 2, 256);
  }
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = rand() < 0.6 ? `rgba(4,6,11,${0.1 + rand() * 0.2})` : `rgba(95,108,128,${0.04 + rand() * 0.08})`;
    ctx.fillRect(rand() * 256, rand() * 256, 3 + rand() * 30, 2 + rand() * 12);
  }
  // water streaks below the floor bands
  for (let i = 0; i < 18; i++) {
    const x = (rand() * 256) | 0;
    const y = ((rand() * 7) | 0) * 32;
    const g = ctx.createLinearGradient(0, y, 0, y + 90);
    g.addColorStop(0, 'rgba(3,5,9,0.5)');
    g.addColorStop(1, 'rgba(3,5,9,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y + 2, 1 + ((rand() * 4) | 0), 40 + rand() * 50);
  }
  return canvasTexture(canvas);
}

// 8 window interiors, one per 256px cell.
function windowAtlas() {
  const rand = mulberry32(0x51de);
  const W = 1024;
  const H = 512;
  const { canvas, ctx } = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  const cell = (i) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect((i % 4) * 256, ((i / 4) | 0) * 256, 256, 256);
    ctx.clip();
  };
  const base = (i, hex) => {
    ctx.fillStyle = hex;
    ctx.fillRect((i % 4) * 256, ((i / 4) | 0) * 256, 256, 256);
  };

  for (let i = 0; i < 8; i++) {
    cell(i);
    const ox = (i % 4) * 256;
    const oy = ((i / 4) | 0) * 256;
    if (i === 0) {
      // warm curtains, table lamp
      const g = ctx.createRadialGradient(ox + 178, oy + 160, 6, ox + 178, oy + 160, 150);
      g.addColorStop(0, 'rgba(255,186,96,0.95)');
      g.addColorStop(0.55, 'rgba(150,88,36,0.65)');
      g.addColorStop(1, 'rgba(22,12,6,0.9)');
      base(i, '#0b0806');
      ctx.fillStyle = g;
      ctx.fillRect(ox, oy, 256, 256);
      ctx.fillStyle = 'rgba(255,196,118,0.5)';
      ctx.fillRect(ox + 30, oy, 50, 256);
      ctx.fillRect(ox + 176, oy, 56, 256);
      ctx.fillStyle = 'rgba(24,13,6,0.7)';
      ctx.fillRect(ox + 72, oy, 18, 256);
      ctx.fillRect(ox + 160, oy, 14, 256);
      ctx.fillStyle = '#ffcf86';
      ctx.fillRect(ox + 88, oy + 128, 46, 26);
      ctx.fillStyle = '#3a230f';
      ctx.fillRect(ox + 101, oy + 154, 20, 50);
    } else if (i === 1) {
      // TV glow and sofa silhouette
      base(i, '#060a12');
      ctx.fillStyle = 'rgba(82,160,255,0.22)';
      ctx.fillRect(ox + 24, oy + 30, 208, 196);
      for (let k = 0; k < 90; k++) {
        ctx.fillStyle = `rgba(${80 + rand() * 100 | 0},${130 + rand() * 120 | 0},255,${0.05 + rand() * 0.16})`;
        ctx.fillRect(ox + 28 + (rand() * 196) | 0, oy + 34 + (rand() * 150) | 0, 2 + rand() * 10, 1 + rand() * 4);
      }
      ctx.fillStyle = '#0d1420';
      ctx.fillRect(ox + 152, oy + 118, 76, 62);
      ctx.fillStyle = '#1f497a';
      ctx.fillRect(ox + 158, oy + 124, 64, 50);
      ctx.fillStyle = '#05070c';
      ctx.beginPath();
      ctx.arc(ox + 64, oy + 210, 30, 0, TAU);
      ctx.fill();
      ctx.fillRect(ox + 34, oy + 210, 60, 46);
    } else if (i === 2) {
      // venetian blinds with a standing figure
      base(i, '#0a0d12');
      for (let y = 22; y < 236; y += 12) {
        const glow = 0.06 + 0.1 * Math.abs(Math.sin(y * 0.2));
        ctx.fillStyle = `rgba(190,178,140,${glow})`;
        ctx.fillRect(ox + 14, oy + y, 228, 7);
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.fillRect(ox + 14, oy + y + 7, 228, 1);
      }
      ctx.fillStyle = 'rgba(8,10,16,0.9)';
      ctx.beginPath();
      ctx.arc(ox + 146, oy + 96, 19, 0, TAU);
      ctx.fill();
      ctx.fillRect(ox + 128, oy + 112, 38, 122);
    } else if (i === 3) {
      // plants and an aquarium
      base(i, '#07100d');
      const g = ctx.createLinearGradient(0, oy + 120, 0, oy + 230);
      g.addColorStop(0, 'rgba(28,120,104,0.12)');
      g.addColorStop(1, 'rgba(70,255,190,0.4)');
      ctx.fillStyle = g;
      ctx.fillRect(ox, oy + 120, 256, 136);
      for (let k = 0; k < 12; k++) {
        ctx.fillStyle = `rgba(${20 + rand() * 40 | 0},${120 + rand() * 100 | 0},${70 + rand() * 60 | 0},0.55)`;
        ctx.beginPath();
        ctx.ellipse(ox + 44 + rand() * 168, oy + 130 + rand() * 92, 9 + rand() * 12, 4 + rand() * 7, rand() * 2, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(34,230,255,0.75)';
      ctx.fillRect(ox + 148, oy + 146, 82, 70);
      ctx.strokeStyle = 'rgba(0,12,18,0.8)';
      ctx.lineWidth = 4;
      ctx.strokeRect(ox + 148, oy + 146, 82, 70);
    } else if (i === 4) {
      // kitchen, hanging bulb
      base(i, '#0d0a07');
      ctx.fillStyle = 'rgba(255,176,84,0.2)';
      ctx.fillRect(ox, oy, 256, 256);
      const g = ctx.createRadialGradient(ox + 128, oy + 94, 4, ox + 128, oy + 94, 96);
      g.addColorStop(0, 'rgba(255,220,150,0.95)');
      g.addColorStop(0.4, 'rgba(255,164,66,0.28)');
      g.addColorStop(1, 'rgba(255,164,66,0)');
      ctx.fillStyle = g;
      ctx.fillRect(ox, oy, 256, 256);
      ctx.fillStyle = '#22140c';
      ctx.fillRect(ox, oy + 182, 256, 74);
      ctx.fillStyle = 'rgba(16,10,7,0.9)';
      ctx.fillRect(ox + 24, oy + 42, 68, 6);
      ctx.fillRect(ox + 160, oy + 42, 70, 6);
      for (let k = 0; k < 6; k++) {
        ctx.fillStyle = `rgba(${120 + rand() * 80 | 0},${80 + rand() * 70 | 0},40,0.5)`;
        ctx.fillRect(ox + 34 + k * 10, oy + 24, 5, 18);
      }
    } else if (i === 5) {
      // dark apartment, faint screen
      base(i, '#05070c');
      const g = ctx.createRadialGradient(ox + 72, oy + 92, 2, ox + 120, oy + 140, 160);
      g.addColorStop(0, 'rgba(52,80,120,0.26)');
      g.addColorStop(1, 'rgba(2,4,8,0)');
      ctx.fillStyle = g;
      ctx.fillRect(ox, oy, 256, 256);
      ctx.fillStyle = 'rgba(100,140,190,0.12)';
      ctx.fillRect(ox + 28, oy + 32, 96, 160);
      ctx.fillStyle = 'rgba(8,10,16,0.9)';
      ctx.fillRect(ox + 142, oy + 80, 80, 118);
    } else if (i === 6) {
      // magenta love-hotel light with a silhouette
      base(i, '#0b0710');
      const g = ctx.createLinearGradient(ox, oy + 256, ox + 256, oy);
      g.addColorStop(0, 'rgba(255,46,136,0.34)');
      g.addColorStop(0.6, 'rgba(141,75,255,0.16)');
      g.addColorStop(1, 'rgba(255,46,136,0.06)');
      ctx.fillStyle = g;
      ctx.fillRect(ox, oy, 256, 256);
      ctx.fillStyle = 'rgba(8,5,12,0.85)';
      ctx.beginPath();
      ctx.arc(ox + 82, oy + 104, 22, 0, TAU);
      ctx.fill();
      ctx.fillRect(ox + 54, oy + 126, 58, 112);
      ctx.beginPath();
      ctx.arc(ox + 178, oy + 122, 19, 0, TAU);
      ctx.fill();
      ctx.fillRect(ox + 156, oy + 140, 44, 92);
      ctx.fillStyle = 'rgba(255,120,190,0.85)';
      ctx.fillRect(ox + 24, oy + 24, 4, 190);
    } else {
      // office blinds, cold light
      base(i, '#070c12');
      const g = ctx.createLinearGradient(0, oy + 66, 0, oy + 76);
      g.addColorStop(0, 'rgba(170,220,230,0.04)');
      g.addColorStop(0.575, 'rgba(190,230,240,0.26)');
      g.addColorStop(1, 'rgba(190,230,240,0.04)');
      ctx.fillStyle = g;
      ctx.fillRect(ox, oy + 66, 256, 10);
      for (let y = 80; y < 210; y += 13) {
        ctx.fillStyle = 'rgba(205,228,235,0.09)';
        ctx.fillRect(ox + 16, oy + y, 224, 8);
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(ox + 16, oy + y + 8, 224, 2);
      }
      ctx.fillStyle = 'rgba(8,12,18,0.9)';
      ctx.fillRect(ox + 26, oy + 220, 90, 34);
      ctx.fillRect(ox + 132, oy + 220, 98, 34);
    }

    // mullions and grime shared by every variant
    const x0 = (i % 4) * 256;
    const y0 = ((i / 4) | 0) * 256;
    ctx.fillStyle = 'rgba(4,6,10,0.9)';
    ctx.fillRect(x0, y0, 256, 8);
    ctx.fillRect(x0, y0 + 248, 256, 8);
    ctx.fillRect(x0, y0, 7, 256);
    ctx.fillRect(x0 + 249, y0, 7, 256);
    ctx.fillRect(x0 + 122, y0, 12, 256);
    ctx.fillRect(x0, y0 + 164, 256, 10);
    ctx.fillStyle = 'rgba(8,10,15,0.2)';
    ctx.fillRect(x0, y0, 256, 256);
    ctx.restore();
  }
  return canvasTexture(canvas);
}

function shopAtlas() {
  const rand = mulberry32(0x8a51);
  const W = 1024;
  const H = 768;
  const { canvas, ctx } = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);

  // ---- konbini (0,0,512,256)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 512, 256);
  ctx.clip();
  ctx.fillStyle = '#132330';
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = 'rgba(255,214,160,0.16)';
  ctx.fillRect(0, 0, 512, 256);
  // ceiling light strips
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = 'rgba(245,255,255,0.95)';
    ctx.fillRect(24 + i * 128, 10, 100, 9);
    ctx.fillStyle = 'rgba(255,238,205,0.18)';
    ctx.fillRect(20 + i * 128, 19, 108, 70);
  }
  // shelves with product rows
  for (let row = 0; row < 4; row++) {
    const y = 54 + row * 44;
    ctx.fillStyle = '#1a242f';
    ctx.fillRect(18, y + 26, 312, 4);
    for (let i = 0; i < 13; i++) {
      const h = 10 + (rand() * 12) | 0;
      ctx.fillStyle = ['#ff5b7a', '#ffd35c', '#61e9ff', '#7dffb0', '#ef7dff', '#f2f4f8'][(rand() * 6) | 0];
      ctx.fillRect(22 + i * 23, y + 26 - h, 15, h);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(22 + i * 23, y + 24 - h, 15, 2);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(18, y + 30, 312, 1);
  }
  // fridge bank on the right
  ctx.fillStyle = '#0b1b25';
  ctx.fillRect(340, 30, 158, 196);
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = 'rgba(34,230,255,0.22)';
    ctx.fillRect(348 + i * 39, 36, 32, 180);
    ctx.fillStyle = 'rgba(220,250,255,0.5)';
    ctx.fillRect(348 + i * 39, 36, 32, 4);
    for (let k = 0; k < 7; k++) {
      ctx.fillStyle = `rgba(${120 + rand() * 120 | 0},${180 + rand() * 70 | 0},${200 + rand() * 55 | 0},0.5)`;
      ctx.fillRect(350 + i * 39, 48 + k * 23, 24, 14);
    }
  }
  // counter, clerk silhouette, hot-food case
  ctx.fillStyle = '#171f29';
  ctx.fillRect(0, 198, 330, 58);
  ctx.fillStyle = '#2b3945';
  ctx.fillRect(0, 190, 330, 12);
  ctx.fillStyle = '#0a1017';
  ctx.beginPath();
  ctx.arc(96, 156, 25, 0, TAU);
  ctx.fill();
  ctx.fillRect(66, 176, 62, 34);
  ctx.fillStyle = 'rgba(255,180,90,0.65)';
  ctx.fillRect(212, 150, 86, 38);
  ctx.fillStyle = 'rgba(20,14,8,0.55)';
  for (let i = 0; i < 4; i++) ctx.fillRect(218 + i * 20, 156, 8, 26);
  // window mullions
  ctx.fillStyle = '#0a0e14';
  ctx.fillRect(0, 0, 8, 256);
  ctx.fillRect(504, 0, 8, 256);
  ctx.fillRect(128, 0, 9, 256);
  ctx.fillRect(256, 0, 9, 256);
  ctx.fillRect(384, 0, 9, 256);
  ctx.fillRect(0, 0, 512, 6);
  ctx.fillRect(0, 250, 512, 6);
  // glass reflection streaks
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = `rgba(180,230,255,${0.03 + rand() * 0.05})`;
    ctx.fillRect(rand() * 512, 0, 3 + rand() * 50, 256);
  }
  ctx.restore();

  // ---- ramen counter (512,0,512,256)
  ctx.save();
  ctx.beginPath();
  ctx.rect(512, 0, 512, 256);
  ctx.clip();
  ctx.fillStyle = '#160c07';
  ctx.fillRect(512, 0, 512, 256);
  ctx.fillStyle = 'rgba(255,150,60,0.09)';
  ctx.fillRect(512, 0, 512, 256);
  // noren
  ctx.fillStyle = '#2b1520';
  ctx.fillRect(520, 0, 496, 48);
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = '#4a2231';
    ctx.fillRect(524 + i * 98, 0, 88, 42);
    ctx.fillStyle = 'rgba(220,200,190,0.75)';
    ctx.font = jpFont(30);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(i === 2 ? '麺' : '九龍', 568 + i * 98, 23);
  }
  // back wall menu strips + bottles
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = '#d7cdb4';
    ctx.fillRect(536 + i * 54, 66, 26, 54);
    ctx.fillStyle = '#3a2418';
    ctx.fillRect(542 + i * 54, 74, 14, 38);
  }
  ctx.fillStyle = 'rgba(60,34,16,0.85)';
  ctx.fillRect(512, 120, 512, 18);
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = ['#7a4a22', '#3b5c3f', '#5a2a2e'][(rand() * 3) | 0];
    ctx.fillRect(520 + i * 35, 100, 9, 26);
  }
  // counter and stools
  ctx.fillStyle = '#2b180c';
  ctx.fillRect(512, 160, 512, 96);
  ctx.fillStyle = '#5a3620';
  ctx.fillRect(512, 152, 512, 10);
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = '#1b0e08';
    ctx.beginPath();
    ctx.ellipse(560 + i * 120, 234, 24, 9, 0, 0, TAU);
    ctx.fill();
    ctx.fillRect(558 + i * 120, 200, 5, 34);
  }
  // bowls, steam, pendant lamps
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = '#e8d8b4';
    ctx.beginPath();
    ctx.ellipse(606 + i * 112, 151, 26, 7, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,230,180,0.35)';
    ctx.fillRect(588 + i * 112, 112, 6, 26);
  }
  for (let i = 0; i < 3; i++) {
    const g = ctx.createRadialGradient(600 + i * 120, 86, 2, 600 + i * 120, 86, 40);
    g.addColorStop(0, 'rgba(255,214,140,0.9)');
    g.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(552 + i * 120, 42, 96, 96);
    ctx.fillStyle = '#ffd28a';
    ctx.fillRect(596 + i * 120, 76, 8, 12);
  }
  // paper lanterns by the door
  ctx.fillStyle = 'rgba(255,80,60,0.9)';
  ctx.beginPath();
  ctx.arc(986, 104, 18, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,220,180,0.6)';
  ctx.fillRect(984, 84, 4, 8);
  ctx.fillStyle = '#0a0605';
  ctx.fillRect(512, 0, 8, 256);
  ctx.fillRect(1016, 0, 8, 256);
  ctx.fillRect(512, 0, 512, 6);
  ctx.restore();

  // ---- coin laundry (0,256,512,256)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 256, 512, 256);
  ctx.clip();
  ctx.fillStyle = '#0a1017';
  ctx.fillRect(0, 256, 512, 256);
  ctx.fillStyle = 'rgba(125,255,176,0.08)';
  ctx.fillRect(0, 256, 512, 256);
  for (let i = 0; i < 3; i++) {
    const cx = 88 + i * 168;
    ctx.fillStyle = '#141d26';
    ctx.fillRect(cx - 62, 262, 124, 176);
    ctx.fillStyle = 'rgba(170,235,250,0.3)';
    ctx.fillRect(cx - 56, 268, 112, 10);
    ctx.fillStyle = '#0c141c';
    ctx.beginPath();
    ctx.arc(cx, 372, 52, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(160,230,245,0.5)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, 372, 52, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = 'rgba(100,200,230,0.28)';
    ctx.beginPath();
    ctx.arc(cx, 372, 47, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(cx - 44, 278, 88, 24);
    ctx.fillStyle = 'rgba(130,255,190,0.9)';
    ctx.fillRect(cx + 36, 306, 12, 5);
    for (let k = 0; k < 3; k++) {
      ctx.fillStyle = ['rgba(244,150,180,0.5)', 'rgba(140,210,255,0.5)', 'rgba(255,220,150,0.5)'][k];
      ctx.beginPath();
      ctx.arc(cx - 18 + k * 20, 382 + (k % 2) * 12, 14, 0, TAU);
      ctx.fill();
    }
  }
  // bench, detergent shelf, ceiling signs
  ctx.fillStyle = '#1a2733';
  ctx.fillRect(0, 442, 512, 12);
  ctx.fillRect(18, 452, 16, 56);
  ctx.fillRect(478, 452, 16, 56);
  ctx.fillStyle = 'rgba(34,230,255,0.8)';
  ctx.fillRect(36, 272, 7, 140);
  ctx.fillRect(472, 272, 7, 140);
  ctx.fillStyle = '#eaf6ff';
  ctx.font = jpFont(22);
  ctx.textAlign = 'center';
  ctx.fillText('24H COIN LAUNDRY', 256, 246 + 22);
  ctx.fillStyle = 'rgba(34,230,255,0.14)';
  ctx.fillRect(0, 256, 512, 7);
  ctx.fillRect(0, 505, 512, 7);
  ctx.fillStyle = 'rgba(6,10,15,0.9)';
  ctx.fillRect(168, 256, 6, 256);
  ctx.fillRect(344, 256, 6, 256);
  ctx.restore();

  // ---- shutter + graffiti (512,256,512,256)
  ctx.save();
  ctx.beginPath();
  ctx.rect(512, 256, 512, 256);
  ctx.clip();
  ctx.fillStyle = '#2b333c';
  ctx.fillRect(512, 256, 512, 256);
  for (let y = 256; y < 512; y += 9) {
    const g = ctx.createLinearGradient(0, y, 0, y + 9);
    g.addColorStop(0, 'rgba(180,196,214,0.3)');
    g.addColorStop(0.4, 'rgba(80,92,106,0.12)');
    g.addColorStop(1, 'rgba(5,8,12,0.5)');
    ctx.fillStyle = g;
    ctx.fillRect(512, y, 512, 8);
  }
  // graffiti
  ctx.lineCap = 'round';
  const strokes = [
    [560, 400, 648, 330, '#22e6ff', 13],
    [648, 330, 700, 420, '#22e6ff', 13],
    [700, 420, 776, 336, '#ff2e88', 11],
    [776, 336, 860, 412, '#ff2e88', 11],
    [860, 412, 936, 338, '#ffb43d', 10],
    [600, 460, 850, 458, '#8d4bff', 8],
    [958, 300, 986, 470, '#7dffb0', 7],
  ];
  for (const [x1, y1, x2, y2, c, w] of strokes) {
    ctx.strokeStyle = c;
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = w;
    ctx.shadowColor = c;
    ctx.shadowBlur = 9;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo((x1 + x2) / 2 + 20, (y1 + y2) / 2 - 34, x2, y2);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 0.92;
    ctx.lineWidth = Math.max(2, w * 0.34);
    ctx.strokeStyle = '#eaf6ff';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo((x1 + x2) / 2 + 20, (y1 + y2) / 2 - 34, x2, y2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = '#eaf6ff';
  ctx.font = jpFont(44);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = '#ff2e88';
  ctx.shadowBlur = 14;
  ctx.fillText('閉店', 690, 300);
  ctx.shadowBlur = 0;
  // fly posters at the edges
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = ['#c9b99a', '#d9d4c4', '#b8a48a'][i % 3];
    ctx.fillRect(524 + i * 18, 272 + i * 44, 28, 40);
    ctx.fillStyle = 'rgba(20,16,16,0.5)';
    ctx.fillRect(528 + i * 18, 280 + i * 44, 20, 5);
    ctx.fillRect(528 + i * 18, 290 + i * 44, 16, 3);
  }
  // side posts and bottom rail
  ctx.fillStyle = '#1a2027';
  ctx.fillRect(512, 256, 10, 256);
  ctx.fillRect(1014, 256, 10, 256);
  ctx.fillRect(512, 256, 512, 12);
  ctx.fillRect(512, 500, 512, 12);
  ctx.restore();

  // ---- tiled entrance (0,512,256,256)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 512, 256, 256);
  ctx.clip();
  ctx.fillStyle = '#151b21';
  ctx.fillRect(0, 512, 256, 256);
  // tile frame
  for (let y = 0; y < 256; y += 26) {
    for (let x = 0; x < 256; x += 26) {
      const edge = x < 52 || x > 204 || y > 204;
      ctx.fillStyle = edge ? (x + y) % 52 === 0 ? '#38414a' : '#222a32' : '#10161c';
      ctx.fillRect(x + 1, 512 + y + 1, 24, 24);
    }
  }
  // glass double door with warm lobby
  const g = ctx.createLinearGradient(0, 560, 0, 750);
  g.addColorStop(0, 'rgba(255,214,150,0.85)');
  g.addColorStop(1, 'rgba(110,84,52,0.55)');
  ctx.fillStyle = g;
  ctx.fillRect(66, 566, 124, 186);
  ctx.fillStyle = 'rgba(255,230,180,0.12)';
  for (let i = 0; i < 5; i++) ctx.fillRect(72 + i * 25, 572, 18, 174);
  ctx.fillStyle = '#0a0e13';
  ctx.fillRect(64, 560, 6, 200);
  ctx.fillRect(124, 560, 8, 200);
  ctx.fillRect(186, 560, 6, 200);
  ctx.fillRect(64, 560, 128, 6);
  ctx.fillRect(64, 754, 128, 8);
  // address plate and intercom
  ctx.fillStyle = '#d8cdb6';
  ctx.fillRect(24, 596, 32, 40);
  ctx.fillStyle = '#282018';
  ctx.fillRect(29, 604, 22, 4);
  ctx.fillRect(29, 614, 17, 3);
  ctx.fillRect(29, 623, 20, 3);
  ctx.fillStyle = '#22e6ff';
  ctx.fillRect(202, 618, 25, 12);
  ctx.fillStyle = '#0a0e13';
  ctx.fillRect(204, 620, 21, 8);
  ctx.fillStyle = 'rgba(255,224,170,0.65)';
  ctx.fillRect(88, 534, 76, 9);
  ctx.fillStyle = 'rgba(4,6,10,0.55)';
  ctx.fillRect(0, 512, 256, 20);
  ctx.restore();

  // ---- elevator lobby (256,512,256,256)
  ctx.save();
  ctx.beginPath();
  ctx.rect(256, 512, 256, 256);
  ctx.clip();
  ctx.fillStyle = '#1a2027';
  ctx.fillRect(256, 512, 256, 256);
  ctx.fillStyle = '#2b3540';
  ctx.fillRect(256, 512, 256, 256);
  const eg = ctx.createLinearGradient(256, 0, 512, 0);
  eg.addColorStop(0, '#3b4652');
  eg.addColorStop(0.5, '#5b6874');
  eg.addColorStop(1, '#232c36');
  ctx.fillStyle = eg;
  ctx.fillRect(264, 536, 240, 200);
  ctx.fillStyle = 'rgba(8,11,16,0.9)';
  ctx.fillRect(380, 536, 6, 200);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (let i = 0; i < 6; i++) ctx.fillRect(268 + i * 26, 536, 2, 200);
  // warm downlight and display
  const lg = ctx.createLinearGradient(0, 520, 0, 570);
  lg.addColorStop(0, 'rgba(255,210,150,0.7)');
  lg.addColorStop(1, 'rgba(255,150,50,0)');
  ctx.fillStyle = lg;
  ctx.fillRect(290, 520, 144, 50);
  ctx.fillStyle = '#090c11';
  ctx.fillRect(448, 556, 40, 22);
  ctx.fillStyle = '#ffb43d';
  ctx.font = 'bold 18px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('8F', 468, 568);
  ctx.fillStyle = 'rgba(34,230,255,0.8)';
  ctx.fillRect(268, 740, 216, 4);
  ctx.fillStyle = '#0b0e13';
  ctx.fillRect(300, 610, 56, 92);
  ctx.fillStyle = '#8d4bff';
  ctx.font = jpFont(18);
  ctx.fillText('カプセル', 328, 626);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(310, 644, 36, 2);
  ctx.fillRect(310, 654, 28, 2);
  ctx.restore();

  return canvasTexture(canvas);
}

function signAtlas() {
  const W = 1024;
  const H = 1024;
  const { canvas, ctx } = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);

  // V1: big Kowloon building sign (0,0,256,768)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 256, 768);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,46,136,0.8)';
  ctx.lineWidth = 5;
  ctx.shadowColor = '#ff2e88';
  ctx.shadowBlur = 18;
  ctx.strokeRect(26, 20, 204, 728);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(34,230,255,0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(34, 28, 188, 712);
  ctx.shadowColor = '#22e6ff';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#22e6ff';
  ctx.font = jpFont(126);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  drawVerticalText(ctx, '九龍', 128, 74, 126, 1.03);
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,46,136,0.95)';
  ctx.font = jpFont(30);
  ctx.fillText('ビル', 128, 356);
  ctx.fillStyle = 'rgba(234,246,255,0.7)';
  ctx.font = 'bold 18px Consolas, monospace';
  ctx.save();
  ctx.translate(128, 610);
  ctx.rotate(Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.fillText('KOWLOON BLDG', 0, 0);
  ctx.restore();
  ctx.fillStyle = 'rgba(255,182,60,0.75)';
  ctx.fillRect(52, 520, 152, 4);
  ctx.fillRect(52, 688, 152, 4);
  ctx.restore();

  // V2: coin laundry (256,0,256,768)
  ctx.save();
  ctx.beginPath();
  ctx.rect(256, 0, 256, 768);
  ctx.clip();
  ctx.strokeStyle = 'rgba(34,230,255,0.7)';
  ctx.lineWidth = 4;
  ctx.shadowColor = '#22e6ff';
  ctx.shadowBlur = 16;
  ctx.strokeRect(282, 22, 204, 724);
  ctx.shadowColor = '#7dffb0';
  ctx.shadowBlur = 20;
  ctx.fillStyle = '#7dffb0';
  ctx.font = jpFont(62);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  drawVerticalText(ctx, 'コインランドリー', 384, 42, 62, 1.02);
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(234,246,255,0.75)';
  ctx.font = 'bold 20px Consolas, monospace';
  ctx.save();
  ctx.translate(384, 640);
  ctx.rotate(Math.PI / 2);
  ctx.fillText('COIN LAUNDRY 24H', 0, 0);
  ctx.restore();
  ctx.fillStyle = 'rgba(34,230,255,0.65)';
  ctx.fillRect(310, 720, 148, 3);
  ctx.restore();

  // V3: capsule hotel (512,0,256,768)
  ctx.save();
  ctx.beginPath();
  ctx.rect(512, 0, 256, 768);
  ctx.clip();
  ctx.strokeStyle = 'rgba(141,75,255,0.75)';
  ctx.lineWidth = 5;
  ctx.shadowColor = '#8d4bff';
  ctx.shadowBlur = 18;
  ctx.strokeRect(538, 20, 204, 728);
  ctx.shadowColor = '#ff2e88';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#ff62a8';
  ctx.font = jpFont(84);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  drawVerticalText(ctx, 'カプセル', 640, 62, 84, 1.04);
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,180,61,0.9)';
  ctx.font = 'bold 34px Consolas, monospace';
  ctx.save();
  ctx.translate(640, 520);
  ctx.rotate(Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.fillText('HOTEL 24H', 0, 0);
  ctx.restore();
  ctx.fillStyle = 'rgba(141,75,255,0.7)';
  ctx.fillRect(566, 690, 148, 78);
  ctx.fillStyle = 'rgba(234,246,255,0.8)';
  ctx.font = jpFont(26);
  ctx.fillText('空室', 640, 704);
  ctx.restore();

  // square security / camera sign (768,0,256,256)
  ctx.save();
  ctx.beginPath();
  ctx.rect(768, 0, 256, 256);
  ctx.clip();
  ctx.fillStyle = 'rgba(8,10,15,0.9)';
  ctx.fillRect(780, 18, 232, 220);
  ctx.strokeStyle = '#22e6ff';
  ctx.lineWidth = 3;
  ctx.shadowColor = '#22e6ff';
  ctx.shadowBlur = 12;
  ctx.strokeRect(780, 18, 232, 220);
  // camera pictogram
  ctx.fillStyle = '#22e6ff';
  ctx.fillRect(812, 72, 62, 40);
  ctx.fillRect(874, 82, 14, 20);
  ctx.beginPath();
  ctx.moveTo(812, 82);
  ctx.lineTo(792, 66);
  ctx.lineTo(792, 122);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  neonText(ctx, 'SECURITY', 896, 180, 22, '#eaf6ff');
  ctx.fillStyle = '#ff3355';
  ctx.fillRect(860, 200, 68, 4);
  ctx.fillStyle = 'rgba(234,246,255,0.6)';
  ctx.font = jpFont(22);
  ctx.textAlign = 'center';
  ctx.fillText('防犯カメラ', 896, 124);
  ctx.restore();

  // square keep-out sign (768,256,256,256)
  ctx.save();
  ctx.beginPath();
  ctx.rect(768, 256, 256, 256);
  ctx.clip();
  ctx.fillStyle = 'rgba(10,12,16,0.92)';
  ctx.fillRect(778, 268, 236, 232);
  ctx.strokeStyle = '#ffb43d';
  ctx.lineWidth = 5;
  ctx.shadowColor = '#ffb43d';
  ctx.shadowBlur = 12;
  ctx.strokeRect(778, 268, 236, 232);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffb43d';
  ctx.beginPath();
  ctx.moveTo(896, 296);
  ctx.lineTo(972, 350);
  ctx.lineTo(896, 404);
  ctx.lineTo(820, 350);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#141013';
  ctx.font = jpFont(42);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('立入禁止', 896, 350);
  ctx.fillStyle = 'rgba(234,246,255,0.75)';
  ctx.font = 'bold 18px Consolas, monospace';
  ctx.fillText('KEEP OUT', 896, 452);
  ctx.restore();

  // horizontal neon strips (wide cells so the type stays legible)
  const strips = [
    { x: 0, y: 768, w: 1024, h: 64, main: 'KONBINI 24H · 東京', sub: 'OPEN ALL NIGHT · 冷たい飲み物', color: '#22e6ff', size: 38 },
    { x: 0, y: 832, w: 512, h: 64, main: 'COIN LAUNDRY 24H', sub: '洗濯・乾燥', color: '#7dffb0', size: 34 },
    { x: 512, y: 832, w: 512, h: 64, main: '麺屋 九龍', sub: 'RAMEN · OPEN 24H', color: '#ffb43d', size: 36 },
    { x: 0, y: 896, w: 512, h: 64, main: 'CAPSULE HOTEL', sub: 'カプセルホテル 24H', color: '#ff62a8', size: 34 },
    { x: 512, y: 896, w: 512, h: 64, main: 'SECURITY CAMERA', sub: '防犯カメラ作動中', color: '#22e6ff', size: 32 },
    { x: 0, y: 960, w: 256, h: 64, main: '行き止まり', sub: 'DEAD END', color: '#ffb43d', size: 30 },
    { x: 768, y: 960, w: 256, h: 64, main: '防犯カメラ', sub: 'SECURITY', color: '#22e6ff', size: 28 },
  ];
  for (const st of strips) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(st.x, st.y, st.w, st.h);
    ctx.clip();
    ctx.fillStyle = 'rgba(6,8,13,0.8)';
    ctx.fillRect(st.x + 4, st.y + 4, st.w - 8, st.h - 8);
    ctx.strokeStyle = st.color;
    ctx.lineWidth = 2;
    ctx.shadowColor = st.color;
    ctx.shadowBlur = 12;
    ctx.strokeRect(st.x + 4, st.y + 4, st.w - 8, st.h - 8);
    neonText(ctx, st.main, st.x + st.w / 2, st.y + 28, st.size, st.color);
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(234,246,255,0.55)';
    ctx.font = jpFont(13);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(st.sub, st.x + st.w / 2, st.y + 50);
    ctx.restore();
  }

  return canvasTexture(canvas);
}

function laundryTexture() {
  const rand = mulberry32(0x77aa1);
  const { canvas, ctx } = makeCanvas(256, 128);
  ctx.clearRect(0, 0, 256, 128);
  ctx.strokeStyle = 'rgba(180,195,210,0.6)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 12);
  ctx.quadraticCurveTo(128, 18, 256, 11);
  ctx.stroke();
  const colors = ['#b9c6d4', '#7f8ea3', '#d8d2c0', '#4b566b', '#c98fa8', '#a7b99f', '#cdd8e4'];
  const cloth = (x, w, h, hex, kind) => {
    ctx.fillStyle = hex;
    if (kind === 0) {
      ctx.fillRect(x + w * 0.24, 18, w * 0.52, h * 0.78);
      ctx.fillRect(x, 20, w * 0.28, h * 0.24);
      ctx.fillRect(x + w * 0.72, 20, w * 0.28, h * 0.24);
    } else if (kind === 1) {
      ctx.fillRect(x, 18, w, h);
      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      for (let s = 0; s < 3; s++) ctx.fillRect(x, 18 + (h * s) / 3, w, 1);
    } else {
      ctx.fillRect(x, 18, w, h * 0.3);
      ctx.fillRect(x + 2, 18 + h * 0.3, w * 0.36, h * 0.64);
      ctx.fillRect(x + w * 0.62, 18 + h * 0.3, w * 0.36, h * 0.64);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(x, 18 + h * 0.82, w, 1);
    ctx.fillStyle = 'rgba(220,205,170,0.95)';
    ctx.fillRect(x + w * 0.22, 14, 2, 6);
    ctx.fillRect(x + w * 0.72, 14, 2, 6);
  };
  let x = 3;
  while (x < 240) {
    const w = 16 + ((rand() * 20) | 0);
    const h = 24 + rand() * 42;
    cloth(x, w, h, colors[(rand() * colors.length) | 0], (rand() * 3) | 0);
    x += w + 7 + ((rand() * 8) | 0);
  }
  return canvasTexture(canvas);
}

function vendingAtlas() {
  const W = 512;
  const H = 512;
  const { canvas, ctx } = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  const variants = [
    { body: '#d8333e', lite: '#ffd35c', drink: '#eaf6ff' },
    { body: '#1d5c8c', lite: '#22e6ff', drink: '#b8f4ff' },
  ];
  for (let v = 0; v < 2; v++) {
    const x = v * 256;
    const rnd = mulberry32(0x101 + v * 97);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, 0, 256, 512);
    ctx.clip();
    ctx.fillStyle = variants[v].body;
    ctx.fillRect(x, 0, 256, 512);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(x, 0, 256, 512);
    // lightbox
    ctx.fillStyle = 'rgba(10,14,20,0.92)';
    ctx.fillRect(x + 10, 10, 236, 66);
    neonText(ctx, v === 0 ? 'DRINK' : 'つめた〜い', x + 128, 42, v === 0 ? 42 : 34, variants[v].lite);
    // product window
    ctx.fillStyle = 'rgba(8,12,18,0.88)';
    ctx.fillRect(x + 12, 86, 232, 300);
    for (let row = 0; row < 4; row++) {
      const y = 100 + row * 64;
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fillRect(x + 18, y + 50, 220, 2);
      for (let i = 0; i < 6; i++) {
        const col = ['#ff5b7a', '#ffd35c', '#61e9ff', '#7dffb0', '#ef7dff', '#f2f4f8'][(rnd() * 6) | 0];
        ctx.fillStyle = col;
        ctx.fillRect(x + 24 + i * 36, y, 25, 44);
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.fillRect(x + 27 + i * 36, y + 5, 4, 20);
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(x + 24 + i * 36, y + 42, 25, 2);
      }
    }
    // price strip and buttons
    ctx.fillStyle = 'rgba(230,240,250,0.5)';
    for (let i = 0; i < 4; i++) ctx.fillRect(x + 18, 372 + i * 10, 220 - i * 20, 2);
    ctx.fillStyle = '#0b0f15';
    ctx.fillRect(x + 150, 420, 88, 70);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i === 1 ? '#ff2e88' : 'rgba(220,235,245,0.45)';
      ctx.fillRect(x + 162, 430 + i * 14, 28, 5);
    }
    // coin slot + dispenser
    ctx.fillStyle = '#05070b';
    ctx.fillRect(x + 28, 428, 34, 8);
    ctx.fillRect(x + 28, 462, 108, 28);
    ctx.fillStyle = 'rgba(240,250,255,0.3)';
    ctx.fillRect(x + 28, 462, 108, 4);
    ctx.fillStyle = '#05070b';
    ctx.fillRect(x, 0, 8, 512);
    ctx.fillRect(x + 248, 0, 8, 512);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x + 14, 86, 2, 300);
    ctx.restore();
  }
  return canvasTexture(canvas);
}

function drumTexture() {
  const rand = mulberry32(0xd40);
  const { canvas, ctx } = makeCanvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);
  ctx.fillStyle = '#111820';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#65727e';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(64, 64, 55, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = '#0a1720';
  ctx.beginPath();
  ctx.arc(64, 64, 50, 0, TAU);
  ctx.fill();
  // clothes tumbling inside
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    const r = 10 + rand() * 26;
    ctx.fillStyle = ['rgba(244,150,180,0.62)', 'rgba(140,210,255,0.6)', 'rgba(255,220,150,0.55)', 'rgba(190,210,225,0.5)'][i % 4];
    ctx.beginPath();
    ctx.ellipse(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 8 + rand() * 10, 5 + rand() * 7, a, 0, TAU);
    ctx.fill();
  }
  const g = ctx.createLinearGradient(0, 0, 128, 128);
  g.addColorStop(0, 'rgba(220,245,255,0.24)');
  g.addColorStop(0.45, 'rgba(220,245,255,0)');
  g.addColorStop(1, 'rgba(150,210,235,0.1)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.fillRect(16, 26, 40, 8);
  return canvasTexture(canvas);
}

function puddleTexture() {
  const rand = mulberry32(0x913);
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  const smears = [
    ['#22e6ff', 84, 130, 0.7],
    ['#ff2e88', 168, 148, 0.55],
    ['#ffb43d', 42, 88, 0.35],
    ['#8d4bff', 200, 92, 0.3],
  ];
  for (const [hex, x, y, a] of smears) {
    const c = new THREE.Color(hex);
    const rgb = `${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)}`;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(2.6, 0.9);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 52);
    g.addColorStop(0, `rgba(${rgb},${a})`);
    g.addColorStop(0.45, `rgba(${rgb},${a * 0.24})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(-56, -56, 112, 112);
    ctx.restore();
  }
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(200,235,255,${0.02 + rand() * 0.08})`;
    ctx.fillRect(rand() * 256, rand() * 200, 1 + rand() * 2, 2 + rand() * 16);
  }
  return canvasTexture(canvas);
}

function clockTexture() {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  ctx.strokeStyle = '#22e6ff';
  ctx.lineWidth = 10;
  ctx.shadowColor = '#22e6ff';
  ctx.shadowBlur = 20;
  ctx.beginPath();
  ctx.arc(128, 128, 102, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = '#ff2e88';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(128, 128, 116, 0, TAU);
  ctx.stroke();
  ctx.shadowBlur = 0;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU - Math.PI / 2;
    ctx.strokeStyle = i % 3 === 0 ? '#eaf6ff' : 'rgba(34,230,255,0.55)';
    ctx.lineWidth = i % 3 === 0 ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 84, 128 + Math.sin(a) * 84);
    ctx.lineTo(128 + Math.cos(a) * 99, 128 + Math.sin(a) * 99);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(10,20,28,0.75)';
  ctx.beginPath();
  ctx.arc(128, 128, 74, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(234,246,255,0.75)';
  ctx.font = 'bold 22px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('12', 128, 46);
  ctx.fillText('3', 210, 128);
  ctx.fillText('6', 128, 210);
  ctx.fillText('9', 46, 128);
  ctx.fillStyle = '#ff3355';
  ctx.beginPath();
  ctx.arc(128, 128, 5, 0, TAU);
  ctx.fill();
  return canvasTexture(canvas);
}

function elevatorTexture() {
  const { canvas, ctx } = makeCanvas(128, 512);
  ctx.clearRect(0, 0, 128, 512);
  ctx.fillStyle = 'rgba(6,9,13,0.95)';
  ctx.fillRect(0, 0, 128, 512);
  ctx.strokeStyle = 'rgba(141,75,255,0.6)';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, 120, 504);
  ctx.fillStyle = 'rgba(234,246,255,0.45)';
  ctx.font = 'bold 18px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i === 7 ? '#ffb43d' : 'rgba(190,210,225,0.38)';
    ctx.fillText(`${12 - i}F`, 48, 38 + i * 46);
    ctx.fillStyle = 'rgba(141,75,255,0.22)';
    ctx.fillRect(16, 54 + i * 46, 96, 1);
  }
  ctx.fillStyle = 'rgba(255,180,60,0.1)';
  ctx.fillRect(0, 338, 128, 46);
  ctx.fillStyle = 'rgba(234,246,255,0.55)';
  ctx.font = jpFont(16);
  ctx.fillText('ELEVATOR', 64, 484);
  return canvasTexture(canvas);
}

// ---------------------------------------------------------------- module

export function createBackstreet() {
  const group = new THREE.Group();
  group.name = 'backstreet';

  const rand = mulberry32(0x9e0de);
  const rnd = () => rand();

  // ---- textures / materials
  const wallTex = wallTexture();
  const winTex = windowAtlas();
  const shopsTex = shopAtlas();
  const signsTex = signAtlas();
  const clothesTex = laundryTexture();
  const vendTex = vendingAtlas();
  const drumTex = drumTexture();
  const puddleTex = puddleTexture();
  const clockTex = clockTexture();
  const elevTex = elevatorTexture();
  const softTex = neonGlowTexture('#ffffff', 64);

  const matWall = new THREE.MeshStandardMaterial({
    map: wallTex,
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.16,
    // Lifts the dead-end facade out of pure black: skyglow bounces back off the wall.
    emissive: 0x16222f,
    emissiveIntensity: 0.85,
  });
  const matTrim = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.68 });
  const matPaint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0.22 });
  const matGlass = new THREE.MeshStandardMaterial({
    color: 0x1a2a38,
    vertexColors: true,
    roughness: 0.06,
    metalness: 0.96,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });
  const matGlow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const matLantern = new THREE.MeshStandardMaterial({
    color: 0x2a1206,
    emissive: 0xffa733,
    emissiveIntensity: 1.8,
    roughness: 0.82,
    metalness: 0,
  });
  const matWindows = new THREE.MeshBasicMaterial({ map: winTex, vertexColors: true, toneMapped: false });
  const matShops = new THREE.MeshBasicMaterial({ map: shopsTex, color: 0xffffff, toneMapped: false });
  const matSigns = new THREE.MeshBasicMaterial({
    map: signsTex,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  const signFlickerMat = new THREE.MeshBasicMaterial({
    map: signsTex,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const matClothes = new THREE.MeshStandardMaterial({
    map: clothesTex,
    emissiveMap: clothesTex,
    transparent: true,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    roughness: 0.96,
    metalness: 0,
    emissive: 0x7e8b9c,
    emissiveIntensity: 0.7,
  });
  const matVend = new THREE.MeshBasicMaterial({ map: vendTex, toneMapped: false });
  const matDrum = new THREE.MeshBasicMaterial({ map: drumTex, toneMapped: false });
  const matPuddle = new THREE.MeshBasicMaterial({
    map: puddleTex,
    transparent: true,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const matClock = new THREE.MeshBasicMaterial({ map: clockTex, transparent: true, toneMapped: false, depthWrite: false });
  const matHands = new THREE.MeshBasicMaterial({ color: 0x9ff5ff, toneMapped: false });
  const matElev = new THREE.MeshBasicMaterial({ map: elevTex, toneMapped: false, transparent: true });
  const matLamp = new THREE.MeshBasicMaterial({ color: 0xffa050, toneMapped: false, transparent: true, opacity: 0.32 });
  const matLed = new THREE.MeshBasicMaterial({ color: 0xff3355, toneMapped: false, transparent: true });
  const matBeacon = new THREE.MeshBasicMaterial({ color: 0xff3355, toneMapped: false, transparent: true });
  const matScan = new THREE.MeshBasicMaterial({
    color: 0xbffaff,
    transparent: true,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const matFan = new THREE.MeshStandardMaterial({ color: 0x8c98a4, roughness: 0.34, metalness: 0.72 });
  const matArrow = new THREE.MeshBasicMaterial({ color: 0xffb43d, toneMapped: false });

  const haloCyanMat = new THREE.SpriteMaterial({
    map: softTex,
    color: 0x6ff2ff,
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const haloMagentaMat = new THREE.SpriteMaterial({
    map: softTex,
    color: 0xff4d9c,
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const haloWarmMat = new THREE.SpriteMaterial({
    map: softTex,
    color: 0xffa050,
    transparent: true,
    opacity: 0.3,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const haloRedMat = new THREE.SpriteMaterial({
    map: softTex,
    color: 0xff3355,
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  function sprite(mat, x, y, z, s) {
    const spr = new THREE.Sprite(mat);
    spr.position.set(x, y, z);
    spr.scale.set(s, s, 1);
    group.add(spr);
    return spr;
  }

  // Practical shopfront washes at the closing block: short-range points so the
  // konbini, entrance and ramen counter spill warm/cool light onto the forecourt
  // and lower storeys instead of filling the whole street. Animated gently below.
  const shopLamps = [
    { light: new THREE.PointLight(0xffcf9a, 32, 17, 2), p: [-6.1, 2.5, 47.2], base: 32, phase: 0.4 },
    { light: new THREE.PointLight(0xa8ecff, 22, 14, 2), p: [0.1, 2.4, 47.0], base: 22, phase: 2.1 },
    { light: new THREE.PointLight(0xffa050, 26, 15, 2), p: [9.6, 2.2, 47.2], base: 26, phase: 4.3 },
  ];
  for (const L of shopLamps) {
    L.light.position.set(L.p[0], L.p[1], L.p[2]);
    group.add(L.light);
  }

  // Additive light pools on the pavement in front of each shopfront: reads as
  // reflected interior light and keeps the dead end from bottoming out to black.
  const spillGeo = new THREE.PlaneGeometry(1, 1);
  const spillMat = (hex, op) => new THREE.MeshBasicMaterial({
    map: softTex,
    color: hex,
    transparent: true,
    opacity: op,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const spills = [
    { m: spillMat(0xffb060, 0.3), x: -5.6, z: 47.0, w: 10.5, d: 4.8 },
    { m: spillMat(0x8fe6ff, 0.2), x: 1.0, z: 46.8, w: 5.6, d: 4.2 },
    { m: spillMat(0xffa050, 0.22), x: 9.2, z: 46.9, w: 6.4, d: 4.4 },
  ];
  for (const s of spills) {
    const m = new THREE.Mesh(spillGeo, s.m);
    m.rotation.x = -Math.PI / 2;
    m.position.set(s.x, 0.045, s.z);
    m.scale.set(s.w, s.d, 1);
    m.renderOrder = 2;
    group.add(m);
  }

  // ---- merged buckets
  const wallGeos = [];
  const trimGeos = [];
  const paintGeos = [];
  const glassGeos = [];
  const glowGeos = [];
  const lanternGeos = [];
  const windowGeos = [];
  const shopGeos = [];
  const signGeos = [];
  const vendGeos = [];
  const puddleGeos = [];

  const drums = [];
  const laundry = [];

  // ================================================================ back wall
  addBox(wallGeos, WALL_W, WALL_H, 3.4, 0, WALL_H / 2, WALL_Z + 1.7, 0x77818f, { uv: 12 });
  // parapet, floor bands, plinth
  addBox(trimGeos, WALL_W + 0.6, 0.5, 3.7, 0, WALL_H + 0.22, WALL_Z + 1.7, 0x202833);
  addBox(trimGeos, WALL_W, 0.11, 0.2, 0, WALL_H - 0.02, WALL_Z + 0.02, 0x0b0e14);
  addBox(glowGeos, WALL_W - 1.4, 0.12, 0.05, 0, WALL_H + 0.48, WALL_Z - 0.06, PALETTE.cyan, { mul: 1.2 });
  addBox(glowGeos, 0.07, WALL_H - 0.4, 0.05, -14.75, WALL_H / 2, WALL_Z - 0.08, PALETTE.magenta, { mul: 1.5 });
  addBox(glowGeos, 0.07, WALL_H - 0.4, 0.05, 14.75, WALL_H / 2, WALL_Z - 0.08, PALETTE.cyan, { mul: 1.4 });
  addBox(trimGeos, WALL_W, 0.16, 0.18, 0, 3.7, FACADE + 0.12, 0x2a3444);
  addBox(trimGeos, WALL_W, 0.16, 0.18, 0, 7.2, FACADE + 0.12, 0x2a3444);
  addBox(trimGeos, WALL_W, 0.16, 0.18, 0, 10.7, FACADE + 0.12, 0x2a3444);
  addBox(trimGeos, WALL_W, 0.16, 0.18, 0, 14.2, FACADE + 0.12, 0x2a3444);
  addBox(trimGeos, WALL_W, 0.5, 0.36, 0, 0.2, FACADE + 0.18, 0x222b37);
  // roof clutter visible over the parapet
  addCyl(trimGeos, 1.45, 1.45, 2.4, -6.4, WALL_H + 1.1, WALL_Z + 1.8, 0x3c4650, { seg: 10 });
  addCyl(trimGeos, 1.55, 1.55, 0.18, -6.4, WALL_H + 2.36, WALL_Z + 1.8, 0x222a33, { seg: 10 });
  addRod(trimGeos, -9.8, WALL_H, WALL_Z + 1.5, 9.8, WALL_H, WALL_Z + 1.5, 0.05, 0x1a212a);
  addBox(trimGeos, 2.2, 0.9, 1.3, 4.2, WALL_H + 0.6, WALL_Z + 1.4, 0x2b333d);
  addBox(trimGeos, 1.5, 0.7, 1.0, 7.1, WALL_H + 0.5, WALL_Z + 1.8, 0x262e38);
  addCyl(trimGeos, 0.05, 0.09, 5.2, -11.2, WALL_H + 2.6, WALL_Z + 2.0, 0x2c343f, { seg: 5 });
  addBox(trimGeos, 1.4, 0.05, 0.05, -11.2, WALL_H + 4.5, WALL_Z + 2.0, 0x2c343f);
  addBox(trimGeos, 0.9, 0.05, 0.05, -11.2, WALL_H + 5.2, WALL_Z + 2.0, 0x2c343f);
  addCyl(trimGeos, 0.16, 0.22, 0.6, 1.4, WALL_H + 1.1, WALL_Z + 1.8, 0x2f3842, { seg: 7 });
  // rooftop service shed + glowing window, condenser bank and vent stack
  addBox(trimGeos, 2.3, 1.15, 1.55, 8.4, WALL_H + 0.62, 51.3, 0x232b35);
  addBox(trimGeos, 2.45, 0.1, 1.7, 8.4, WALL_H + 1.23, 51.3, 0x171d25);
  addBox(glowGeos, 0.42, 0.32, 0.04, 8.85, WALL_H + 0.74, 50.5, 0xffb060, { mul: 1.0 });
  addBox(trimGeos, 8.4, 0.28, 1.2, 8.4, WALL_H + 0.35, 51.26, 0x2d353f);
  addBox(trimGeos, 1.5, 0.62, 1.3, -2.0, WALL_H + 0.31, 51.5, 0x2b333d);
  addBox(trimGeos, 1.5, 0.06, 1.3, -2.0, WALL_H + 0.65, 51.5, 0x3a434d);
  addCyl(trimGeos, 0.5, 0.56, 1.6, 2.9, WALL_H + 0.8, 51.9, 0x3a434e, { seg: 8 });
  addCyl(trimGeos, 0.62, 0.62, 0.16, 2.9, WALL_H + 1.62, 51.9, 0x202832, { seg: 8 });
  addBox(glowGeos, 0.25, 0.06, 0.04, 1.6, WALL_H + 0.48, 50.55, PALETTE.amber, { mul: 0.9 });
  addBox(glowGeos, 0.2, 0.2, 0.2, -6.4, WALL_H + 2.5, WALL_Z + 1.8, 0xffb060, { mul: 1.2 });
  // drain pipe and gutter
  addCyl(trimGeos, 0.11, 0.13, WALL_H, 14.55, WALL_H / 2, FACADE + 0.16, 0x2c343f, { seg: 7 });
  addBox(trimGeos, WALL_W, 0.22, 0.3, 0, WALL_H - 0.18, FACADE + 0.14, 0x2a313b);
  for (let y = 1.2; y < WALL_H; y += 2.4) addBox(trimGeos, 0.32, 0.06, 0.24, 14.55, y, FACADE + 0.16, 0x39424c);

  // ---------------------------------------------------------------- windows
  const winCols = [-12.4, -9.4, -6.4, -3.4, -0.4, 2.6, 5.6, 8.6, 12.4];
  const winRows = [4.75, 8.25, 11.75, 15.25];
  const winCells = [
    [0, 0, 256, 256], [256, 0, 256, 256], [512, 0, 256, 256], [768, 0, 256, 256],
    [0, 256, 256, 256], [256, 256, 256, 256], [512, 256, 256, 256], [768, 256, 256, 256],
  ];
  for (let r = 0; r < winRows.length; r++) {
    for (let c = 0; c < winCols.length; c++) {
      const x = winCols[c];
      const y = winRows[r];
      let v;
      const q = rnd();
      // Fewer dark units: the closing block should read as inhabited, not boarded up.
      if (q < 0.2) v = 0;
      else if (q < 0.38) v = 3;
      else if (q < 0.5) v = 4;
      else if (q < 0.62) v = 6;
      else if (q < 0.76) v = 1;
      else if (q < 0.88) v = 2;
      else if (q < 0.95) v = 7;
      else v = 5;
      const mul = v === 5 ? 0.72 : 0.95 + rnd() * 0.35;
      addAtlasPlane(windowGeos, 1.5, 1.85, winCells[v], 1024, 512, x, y, FACADE, {
        ry: Math.PI,
        tint: 0xffffff,
        mul,
      });
      // frames and sill
      addBox(trimGeos, 1.78, 0.12, 0.22, x, y + 0.99, FACADE + 0.06, 0x313b46);
      addBox(trimGeos, 1.7, 0.1, 0.3, x, y - 0.98, FACADE + 0.08, 0x3a4550);
      addBox(trimGeos, 0.1, 2.02, 0.15, x - 0.82, y, FACADE + 0.05, 0x252e38);
      addBox(trimGeos, 0.1, 2.02, 0.15, x + 0.82, y, FACADE + 0.05, 0x252e38);
      if (rnd() < 0.24) {
        // window AC unit
        addBox(trimGeos, 1.15, 0.55, 0.52, x, y - 0.62, FACADE + 0.18, 0x57616d);
        addBox(trimGeos, 0.9, 0.36, 0.06, x, y - 0.62, FACADE + 0.46, 0x232b34);
        addBox(trimGeos, 1.6, 0.08, 0.45, x, y - 0.94, FACADE + 0.26, 0x303a44);
      }
    }
  }

  // ---------------------------------------------------------------- fire escape
  const feX = 5.3;
  const feY0 = 4.5;
  for (let f = 0; f < 5; f++) {
    const fy = feY0 + f * 3.05;
    addBox(trimGeos, 2.5, 0.09, 1.1, feX, fy, WALL_Z - 0.52, 0x38424d);
    addBox(trimGeos, 2.5, 0.07, 0.07, feX, fy + 0.92, WALL_Z - 1.03, 0x48525e);
    addBox(trimGeos, 0.07, 0.9, 0.07, feX - 1.24, fy + 0.46, WALL_Z - 1.03, 0x48525e);
    addBox(trimGeos, 0.07, 0.9, 0.07, feX + 1.24, fy + 0.46, WALL_Z - 1.03, 0x48525e);
    for (let p = 0; p < 6; p++) {
      addBox(trimGeos, 0.035, 0.82, 0.035, feX - 1.15 + p * 0.46, fy + 0.42, WALL_Z - 1.03, 0x39434e);
    }
    addBox(trimGeos, 0.05, 2.4, 0.5, feX + 1.2, fy + 0.2, WALL_Z - 0.35, 0x2c353f);
    if (f < 4) {
      addBox(trimGeos, 2.15, 0.06, 1.14, feX + (f % 2 ? 0.6 : -0.6), fy + 1.5, WALL_Z - 0.5, 0x36404b, {
        rz: (f % 2 ? 1 : -1) * 0.66,
      });
      for (let s = 0; s < 7; s++) {
        addBox(trimGeos, 0.55, 0.035, 0.035, feX + (f % 2 ? 0.6 : -0.6) - 0.9 + s * 0.32, fy + 0.9 + s * 0.12, WALL_Z - 1.02, 0x48525e);
      }
    }
  }
  // vertical ladder to the roof
  for (let l = 0; l < 10; l++) addBox(trimGeos, 0.5, 0.035, 0.035, feX + 0.7, 4.2 + l * 0.5, WALL_Z - 0.95, 0x48525e);

  // ---------------------------------------------------------------- balconies
  const balconyData = [
    { x: -6.3, y: 11.28, w: 3.3 },
    { x: 2.6, y: 14.78, w: 3.0 },
  ];
  for (const b of balconyData) {
    addBox(wallGeos, 1.15, 0.12, b.w, b.x, b.y, WALL_Z - 0.55, 0x1b222d, { uv: 2.2 });
    addBox(trimGeos, 1.15, 0.07, 0.06, b.x, b.y + 0.99, WALL_Z - 1.1, 0x2c353f);
    for (let p = 0; p < 9; p++) {
      addBox(trimGeos, 0.035, 0.92, 0.035, b.x, b.y + 0.52, WALL_Z - 1.1 - b.w / 2 + 0.17 + (p * (b.w - 0.3)) / 8, 0x35404b);
    }
    addBox(trimGeos, 1.12, 0.05, 0.08, b.x, b.y + 0.12, WALL_Z - 1.1, 0x2b343e);
    addBox(trimGeos, 0.4, 0.35, 0.05, b.x - 0.86, b.y + 0.48, WALL_Z - 1.08, 0x4b5763);
    addBox(trimGeos, 0.05, 0.44, b.w - 0.15, b.x - 0.86, b.y + 0.46, WALL_Z - 1.08, 0x323c47);
    // hanging laundry gets a real animated plane later
  }

  // ---------------------------------------------------------------- storefronts
  const STORE = {
    konbini: { x: -6.1, y: 1.68, w: 8.6, h: 3.05, cell: [0, 0, 512, 256] },
    entrance: { x: 0.05, y: 1.86, w: 2.7, h: 3.4, cell: [0, 512, 256, 256] },
    shutter: { x: 4.55, y: 1.52, w: 5.4, h: 2.66, cell: [512, 256, 512, 256] },
    ramen: { x: 9.65, y: 1.55, w: 3.9, h: 2.72, cell: [512, 0, 512, 256] },
  };
  for (const k in STORE) {
    const s = STORE[k];
    addAtlasPlane(shopGeos, s.w, s.h, s.cell, 1024, 768, s.x, s.y, FACADE - 0.01, { ry: Math.PI });
  }
  // shop frames
  const frames = [
    [-10.52, -1.78], [1.48, 7.18], [7.78, 11.52],
  ];
  for (const [x0, x1] of frames) {
    for (const x of [x0, x1]) {
      addBox(trimGeos, 0.22, 3.5, 0.28, x, 1.86, FACADE + 0.03, 0x2c353f);
    }
  }
  addBox(trimGeos, 9.0, 0.25, 0.3, -6.05, 3.3, FACADE + 0.05, 0x2c353f);
  addBox(trimGeos, 5.8, 0.24, 0.3, 4.55, 2.98, FACADE + 0.05, 0x2c353f);
  addBox(trimGeos, 4.3, 0.24, 0.3, 9.65, 2.98, FACADE + 0.05, 0x2c353f);
  addBox(trimGeos, 3.1, 0.22, 0.3, 0.05, 3.62, FACADE + 0.05, 0x2c353f);
  // glowing shop sills / edge strips
  addBox(glowGeos, 8.4, 0.035, 0.05, -6.1, 0.2, FACADE + 0.1, PALETTE.cyan, { mul: 1.2 });
  addBox(glowGeos, 8.4, 0.03, 0.05, -6.1, 3.18, FACADE + 0.09, PALETTE.cyan, { mul: 0.8 });
  addBox(glowGeos, 3.4, 0.035, 0.05, 9.65, 0.2, FACADE + 0.1, PALETTE.amber, { mul: 0.9 });
  addBox(glowGeos, 2.4, 0.03, 0.05, 0.05, 3.5, FACADE + 0.08, 0xffd28a, { mul: 0.8 });
  // tiled stoop and mat
  addBox(trimGeos, 23.5, 0.14, 0.5, 0, 0.08, WALL_Z - 0.45, 0x27303a);
  addBox(trimGeos, 2.1, 0.07, 0.7, 0.05, 0.145, WALL_Z - 0.8, 0x3a332b);
  addBox(trimGeos, 2.9, 0.18, 1.1, 0.05, 0.27, WALL_Z - 0.65, 0x323942);
  // ramen lanterns under the sign
  for (let i = 0; i < 2; i++) {
    const lx = 8.25 + i * 2.8;
    addCyl(trimGeos, 0.02, 0.02, 0.5, lx, 3.0, WALL_Z - 0.2, 0x1a1512, { seg: 5 });
    const lg = new THREE.SphereGeometry(0.17, 8, 1);
    lg.clearGroups();
    lg.translate(lx, 2.72, WALL_Z - 0.22);
    lanternGeos.push(lg);
    addCyl(trimGeos, 0.06, 0.06, 0.06, lx, 2.92, WALL_Z - 0.22, 0x17110c, { seg: 6 });
    addCyl(trimGeos, 0.06, 0.06, 0.06, lx, 2.53, WALL_Z - 0.22, 0x17110c, { seg: 6 });
  }
  // small signs on the shops
  addAtlasPlane(signGeos, 8.2, 0.52, [0, 768, 1024, 64], 1024, 1024, -6.1, 3.56, FACADE + 0.16, { ry: Math.PI, mul: 1.1 });
  addAtlasPlane(signGeos, 3.6, 0.49, [512, 832, 512, 64], 1024, 1024, 9.65, 3.32, FACADE + 0.16, { ry: Math.PI });
  

  // big vertical Kowloon neon sign (own material so it can pulse)
  const bigSign = new THREE.Mesh(
    (() => {
      const list = [];
      addAtlasPlane(list, 2.15, 8.6, [0, 0, 256, 768], 1024, 1024, 10.55, 9.35, FACADE - 0.1, { ry: Math.PI });
      const g = list[0];
      return g;
    })(),
    signFlickerMat
  );
  group.add(bigSign);
  sprite(haloCyanMat, 10.55, 8.8, WALL_Z - 0.5, 5.2);
  // sign brackets
  addBox(trimGeos, 0.12, 0.12, 0.5, 9.6, 5.35, FACADE + 0.1, 0x2b3440);
  addBox(trimGeos, 0.12, 0.12, 0.5, 11.5, 13.3, FACADE + 0.1, 0x2b3440);

  // security camera + warning sign
  addBox(trimGeos, 0.44, 0.3, 0.54, -12.15, 4.08, WALL_Z - 0.35, 0x3d4753, { rx: -0.28 });
  addCyl(trimGeos, 0.16, 0.18, 0.22, -12.15, 3.98, WALL_Z - 0.66, 0x1c242d, { seg: 8 });
  addCircle(glowGeos, 0.12, -12.15, 3.98, WALL_Z - 0.79, 0x0a1018, { seg: 12, ry: Math.PI });
  addAtlasPlane(signGeos, 1.35, 0.34, [768, 960, 256, 64], 1024, 1024, -12.15, 3.66, WALL_Z - 0.16, { ry: Math.PI, mul: 0.9 });
  const cctvLed = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 4), matLed);
  cctvLed.position.set(-11.96, 4.00, WALL_Z - 0.8);
  group.add(cctvLed);
  const cctvHalo = sprite(haloRedMat, -11.94, 4.0, WALL_Z - 0.9, 0.85);

  // flickering wall lamp
  addBox(trimGeos, 0.12, 0.12, 1.15, -6.55, 4.5, WALL_Z - 0.55, 0x28323d);
  const shade = new THREE.ConeGeometry(0.42, 0.32, 8, 1, true);
  shade.clearGroups();
  tintGeo(shade, 0x38434e);
  shade.applyMatrix4(_m4.makeRotationX(Math.PI));
  shade.translate(-6.55, 4.37, WALL_Z - 1.12);
  trimGeos.push(shade);
  const lampBulb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 5), matLamp);
  lampBulb.position.set(-6.55, 4.23, WALL_Z - 1.12);
  group.add(lampBulb);
  const lampHalo = sprite(haloWarmMat, -6.55, 4.2, WALL_Z - 1.2, 0.85);

  // neon clock
  const clock = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.75), matClock);
  clock.position.set(-0.9, 5.65, FACADE - 0.03);
  clock.rotation.y = Math.PI;
  clock.matrixAutoUpdate = false;
  clock.updateMatrix();
  group.add(clock);
  const handPivot = (len, wid, z) => {
    const pivot = new THREE.Group();
    const hand = new THREE.Mesh(new THREE.BoxGeometry(wid, len, 0.03), matHands);
    hand.position.y = len * 0.42;
    pivot.add(hand);
    pivot.position.set(-0.9, 5.65, z);
    group.add(pivot);
    return pivot;
  };
  const minuteHand = handPivot(0.58, 0.045, FACADE - 0.05);
  const hourHand = handPivot(0.38, 0.065, FACADE - 0.08);
  const clockHalo = sprite(haloCyanMat, -0.9, 5.65, WALL_Z - 0.15, 2.2);

  // AC fan on the wall edge
  addBox(trimGeos, 0.8, 0.8, 0.5, -13.9, 6.4, WALL_Z - 0.3, 0x4a545f);
  addBox(trimGeos, 0.72, 0.72, 0.06, -13.9, 6.4, WALL_Z - 0.58, 0x1d252e);
  addTorus(trimGeos, 0.38, 0.02, -13.9, 6.4, WALL_Z - 0.63, 0x65717d, { segRad: 3, segTub: 18 });
  const fanGeo = (() => {
    const parts = [];
    for (let i = 0; i < 3; i++) {
      const b = boxGeo(0.24, 0.08, 0.02, 0);
      tintGeo(b, 0x9aa6b1);
      b.translate(0.13, 0, 0);
      b.applyMatrix4(_m4.makeRotationZ((i / 3) * TAU));
      parts.push(b);
    }
    const g = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    return g;
  })();
  const fan = new THREE.Mesh(fanGeo, matFan);
  fan.position.set(-13.9, 6.4, WALL_Z - 0.61);
  group.add(fan);

  // ventilation + pipes on the blank left pier
  addBox(trimGeos, 1.1, 0.8, 0.9, -13.5, 2.95, WALL_Z - 0.18, 0x39434e);
  for (let i = 0; i < 5; i++) addBox(trimGeos, 0.82, 0.035, 0.05, -13.5, 2.64 + i * 0.14, WALL_Z - 0.66, 0x121820);
  addCyl(trimGeos, 0.08, 0.09, 4.1, -14.65, 2.2, WALL_Z - 0.2, 0x36404a, { seg: 6 });
  addCyl(trimGeos, 0.06, 0.07, 3.2, -11.38, 3.0, WALL_Z - 0.12, 0x2f3943, { seg: 6 });
  addBox(trimGeos, 0.22, 0.22, 0.35, -14.65, 4.28, WALL_Z - 0.18, 0x46515c);
  addBox(glowGeos, 0.16, 0.1, 0.03, -13.9, 5.74, WALL_Z - 0.62, PALETTE.amber, { mul: 1.2 });

  // ================================================================ side: laundry building (right)
  const rb = { x: 13.2, z: 46 };
  addBox(wallGeos, 2.4, 15, 8, rb.x, 7.5, rb.z, 0x171a26, { uv: 2.4 });
  addBox(trimGeos, 2.7, 0.35, 8.2, rb.x, 15.1, rb.z, 0x222a35);
  addBox(trimGeos, 2.6, 0.3, 8.2, rb.x, 2.95, rb.z, 0x28313c);
  addBox(trimGeos, 0.22, 15, 0.22, 11.9, 7.5, 42.05, 0x2b343f);
  addBox(trimGeos, 0.22, 15, 0.22, 11.9, 7.5, 49.95, 0x2b343f);
  addBox(glowGeos, 0.05, 0.05, 7.6, 11.86, 15.05, rb.z, PALETTE.lime, { mul: 0.8 });
  // storefront + sign
  addAtlasPlane(shopGeos, 6.2, 2.9, [0, 256, 512, 256], 1024, 768, 11.94, 1.66, rb.z, { ry: -Math.PI / 2 });
  addAtlasPlane(signGeos, 5.0, 0.62, [0, 832, 512, 64], 1024, 1024, 11.9, 3.3, rb.z, { ry: -Math.PI / 2, mul: 1.1 });
  addBox(trimGeos, 0.3, 0.25, 6.4, 11.9, 3.05, rb.z, 0x2c353f);
  addBox(glowGeos, 0.04, 0.04, 6.2, 11.85, 3.24, rb.z, PALETTE.lime, { mul: 0.9 });
  // vertical coin laundry sign
  addAtlasPlane(signGeos, 1.3, 4.5, [256, 0, 256, 768], 1024, 1024, 11.7, 7.0, 49.0, {
    ry: -Math.PI / 2,
    mul: 1.05,
  });
  sprite(haloCyanMat, 11.45, 7.0, 48.7, 3.6);
  // washer drums: shared circular geometry, individual meshes so they can spin
  const drumGeo = new THREE.CircleGeometry(0.62, 20);
  drumGeo.rotateY(-Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    const z = 44.55 + i * 1.35;
    const drum = new THREE.Mesh(drumGeo, matDrum);
    drum.position.set(11.82, 1.44, z);
    group.add(drum);
    drums.push(drum);
    addBox(trimGeos, 0.16, 1.5, 1.5, 11.99, 1.44, z, 0x313b45);
    addTorus(trimGeos, 0.66, 0.045, 11.88, 1.44, z, 0x6b7782, { ry: Math.PI / 2, segRad: 4, segTub: 20 });
  }
  addBox(trimGeos, 0.45, 0.1, 4.2, 11.75, 0.24, 46.0, 0x2b343f);
  // windows above the laundry
  const rWinCols = [43.2, 45.0, 46.8, 48.6];
  const rWinRows = [5.15, 8.35, 11.55, 13.8];
  for (let r = 0; r < rWinRows.length; r++) {
    for (let c = 0; c < rWinCols.length; c++) {
      const z = rWinCols[c];
      if (z > 47.8 && r < 3) continue;
      const v = (rnd() * 8) | 0;
      addAtlasPlane(windowGeos, 1.25, 1.5, winCells[v], 1024, 512, 11.97, rWinRows[r], z, {
        ry: -Math.PI / 2,
        mul: v === 5 ? 0.72 : 0.95 + rnd() * 0.3,
      });
      addBox(trimGeos, 0.18, 1.68, 0.12, 11.93, rWinRows[r], z + 0.74, 0x2c3643);
      addBox(trimGeos, 0.18, 0.12, 1.45, 11.94, rWinRows[r] - 0.8, z, 0x333d48);
    }
  }
  // AC units and a small fire ladder
  addBox(trimGeos, 0.65, 0.62, 1.2, 12.1, 5.95, 47.4, 0x4b5560);
  addBox(trimGeos, 0.08, 0.5, 0.9, 11.78, 5.95, 47.4, 0x202832);
  addBox(trimGeos, 0.9, 0.36, 0.85, 12.1, 10.1, 43.6, 0x46505b);
  addBox(trimGeos, 0.06, 0.72, 0.08, 12.08, 2.6, 42.15, 0x2f3943);
  addCyl(trimGeos, 0.07, 0.08, 13.2, 12.08, 7.0, 42.15, 0x2f3943, { seg: 6 });
  for (let y = 2.4; y < 13.4; y += 2.3) addBox(trimGeos, 0.2, 0.06, 0.24, 12.08, y, 42.15, 0x3b4651);
  // side door with steps
  addBox(trimGeos, 0.14, 2.7, 1.25, 11.96, 1.5, 42.8, 0x252e38);
  addBox(trimGeos, 0.9, 0.13, 1.5, 11.5, 0.2, 42.8, 0x323b46);
  addBox(trimGeos, 0.6, 0.13, 1.3, 11.25, 0.33, 42.8, 0x3a434e);
  addBox(glowGeos, 0.05, 0.26, 0.05, 11.9, 2.1, 43.35, PALETTE.amber, { mul: 1.3 });

  // ================================================================ side: capsule hotel (left)
  const lb = { x: -13.25, z: 48.5 };
  addBox(wallGeos, 2.5, 13.2, 3.0, lb.x, 6.6, lb.z, 0x121826, { uv: 2.4 });
  addBox(trimGeos, 2.8, 0.32, 3.2, lb.x, 13.3, lb.z, 0x222a35);
  addBox(trimGeos, 2.6, 0.28, 3.1, lb.x, 2.9, lb.z, 0x28313c);
  addBox(trimGeos, 0.22, 13.2, 0.22, -12.05, 6.6, 47.02, 0x2b343f);
  addBox(trimGeos, 0.22, 13.2, 0.22, -12.05, 6.6, 49.98, 0x2b343f);
  // lobby glass, steps, frame
  addAtlasPlane(shopGeos, 2.6, 2.9, [256, 512, 256, 256], 1024, 768, -11.95, 1.7, 48.5, { ry: Math.PI / 2 });
  addBox(trimGeos, 0.2, 3.5, 0.24, -11.94, 1.85, 47.15, 0x2c353f);
  addBox(trimGeos, 0.2, 3.5, 0.24, -11.94, 1.85, 49.85, 0x2c353f);
  addBox(trimGeos, 0.24, 0.24, 3.0, -11.94, 3.32, 48.5, 0x2c353f);
  addBox(trimGeos, 0.9, 0.14, 2.9, -11.6, 0.2, 48.5, 0x313a45);
  addBox(glowGeos, 0.045, 2.75, 0.06, -11.72, 1.55, 47.2, PALETTE.cyan, { mul: 1.5 });
  addBox(glowGeos, 0.045, 2.75, 0.06, -11.72, 1.55, 49.8, PALETTE.cyan, { mul: 1.5 });
  addBox(glowGeos, 0.05, 0.06, 2.55, -11.71, 0.3, 48.5, PALETTE.amber, { mul: 1.2 });
  addBox(trimGeos, 0.6, 0.14, 2.5, -11.4, 0.33, 48.5, 0x3a434e);
  // vertical capsule sign
  addAtlasPlane(signGeos, 1.25, 4.4, [512, 0, 256, 768], 1024, 1024, -11.7, 6.55, 48.85, {
    ry: Math.PI / 2,
    mul: 1.02,
  });
  sprite(haloMagentaMat, -11.45, 5.6, 48.75, 3.2);
  addAtlasPlane(signGeos, 2.5, 0.5, [0, 896, 512, 64], 1024, 1024, -11.92, 3.5, 48.5, {
    ry: Math.PI / 2,
    mul: 1.05,
  });
  addBox(trimGeos, 0.5, 0.12, 2.9, -11.72, 3.05, 48.5, 0x2b333d);
  addBox(glowGeos, 0.05, 0.05, 2.6, -11.47, 3.0, 48.5, 0xffd28a, { mul: 1.1 });
  // elevator display + moving indicator
  const elevScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 2.2), matElev);
  elevScreen.position.set(-11.9, 2.05, 48.0);
  elevScreen.rotation.y = Math.PI / 2;
  elevScreen.matrixAutoUpdate = false;
  elevScreen.updateMatrix();
  group.add(elevScreen);
  const elevArrowGeo = new THREE.PlaneGeometry(0.26, 0.12);
  const elevArrow = new THREE.Mesh(elevArrowGeo, matArrow);
  elevArrow.position.set(-11.84, 1.2, 48.0);
  elevArrow.rotation.y = Math.PI / 2;
  group.add(elevArrow);
  sprite(haloWarmMat, -11.75, 1.9, 48.0, 0.9);
  // capsule windows
  const capsuleWin = [0, 3, 4, 6, 0, 2];
  let cw = 0;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 2; c++) {
      if (r < 2 && c === 1) continue;
      const z = 47.7 + c * 1.45;
      const y = 5.2 + r * 2.9;
      const v = capsuleWin[cw++ % capsuleWin.length];
      addAtlasPlane(windowGeos, 1.35, 1.35, winCells[v], 1024, 512, -11.97, y, z, {
        ry: Math.PI / 2,
        mul: 0.92,
      });
      addBox(trimGeos, 0.16, 1.5, 1.22, -11.94, y, z, 0x2c3540);
    }
  }
  // wall shrine / torii niche above the entrance
  addBox(trimGeos, 0.28, 1.28, 0.09, -11.9, 4.0, 47.45, 0xa03a30);
  addBox(trimGeos, 0.28, 1.28, 0.09, -11.9, 4.0, 48.25, 0xa03a30);
  addBox(trimGeos, 0.3, 0.12, 1.0, -11.9, 4.66, 47.85, 0xa03a30);
  addBox(trimGeos, 0.32, 0.09, 1.15, -11.9, 4.76, 47.85, 0x1c1512);
  addBox(trimGeos, 0.35, 0.16, 1.0, -11.9, 3.67, 47.85, 0x2a2119);
  addBox(trimGeos, 0.42, 0.36, 0.5, -11.94, 3.92, 47.85, 0x4f3a24);
  addBox(glowGeos, 0.02, 0.35, 0.36, -11.72, 3.95, 47.85, 0xffd28a, { mul: 1.2 });
  addBox(glowGeos, 0.02, 0.07, 0.08, -11.7, 3.5, 48.15, PALETTE.amber, { mul: 1.2 });
  addBox(glowGeos, 0.02, 0.07, 0.08, -11.7, 3.5, 47.55, PALETTE.amber, { mul: 1.2 });
  sprite(haloWarmMat, -11.61, 4.0, 47.85, 1.3);
  // AC / pipes
  addBox(trimGeos, 0.6, 0.55, 0.9, -12.14, 8.0, 47.35, 0x46505b);
  addCyl(trimGeos, 0.07, 0.08, 11.8, -12.14, 6.6, 49.5, 0x2f3943, { seg: 6 });
  for (let y = 3.2; y < 12.4; y += 2.2) addBox(trimGeos, 0.2, 0.05, 0.22, -12.14, y, 49.5, 0x3b4651);

  sprite(haloWarmMat, -11.55, 2.7, 48.5, 1.6);
  sprite(haloCyanMat, -11.4, 8.0, 48.9, 2.0);
  sprite(haloWarmMat, -6.4, WALL_H + 2.5, WALL_Z + 1.8, 2.6);
  sprite(haloRedMat, 2.9, WALL_H + 1.78, 51.9, 1.1);
  sprite(haloRedMat, -11.2, WALL_H + 4.55, WALL_Z + 2.0, 1.4);

  // ================================================================ street props
  // ---- vending machines (left sidewalk)
  const vends = [
    { x: -10.5, z: 36.6, cell: [0, 0, 256, 512], body: 0xd8333e, strip: 0xff5b7a },
    { x: -10.5, z: 37.92, cell: [256, 0, 256, 512], body: 0x1d5c8c, strip: 0x22e6ff },
  ];
  for (let i = 0; i < vends.length; i++) {
    const v = vends[i];
    addBox(paintGeos, 0.86, 1.92, 1.08, v.x, 1.14, v.z, v.body);
    addBox(trimGeos, 0.9, 0.1, 1.12, v.x, 2.12, v.z, 0x161d24);
    addBox(trimGeos, 0.9, 0.14, 1.12, v.x, 0.2, v.z, 0x111820);
    addAtlasPlane(vendGeos, 0.76, 1.7, v.cell, 512, 512, v.x + 0.435, 1.16, v.z, { ry: Math.PI / 2 });
    addBox(glowGeos, 0.04, 1.65, 0.05, v.x + 0.43, 1.16, v.z - 0.5, v.strip, { mul: 1.5 });
    addBox(glowGeos, 0.04, 1.65, 0.05, v.x + 0.43, 1.16, v.z + 0.5, v.strip, { mul: 9 / 6 });
    sprite(i ? haloCyanMat : haloMagentaMat, v.x + 0.6, 1.2, v.z, 2.4);
  }
  // animated scan bar shared by both machines
  const scanGeo = (() => {
    const list = [];
    addAtlasPlane(list, 0.62, 0.07, [0, 0, 1, 1], 1, 1, -10.02, 0, 36.6, { ry: Math.PI / 2 });
    addAtlasPlane(list, 0.62, 0.07, [0, 0, 1, 1], 1, 1, -10.02, 0, 37.92, { ry: Math.PI / 2 });
    const g = mergeGeometries(list, false);
    for (const l of list) l.dispose();
    return g;
  })();
  const scan = new THREE.Mesh(scanGeo, matScan);
  group.add(scan);

  // ---- phone booth (left)
  const pb = { x: -10.35, z: 43.4 };
  addBox(trimGeos, 1.15, 0.14, 1.15, pb.x, 0.25, pb.z, 0x2a323c);
  for (const dx of [-0.5, 0.5]) {
    for (const dz of [-0.5, 0.5]) addBox(trimGeos, 0.07, 2.25, 0.07, pb.x + dx, 1.35, pb.z + dz, 0x3b4651);
  }
  addBox(trimGeos, 1.12, 0.2, 1.12, pb.x, 2.52, pb.z, 0x3a4450);
  addBox(glassGeos, 0.92, 1.7, 0.04, pb.x, 1.48, pb.z - 0.52, 0xffffff);
  addBox(glassGeos, 0.92, 1.7, 0.04, pb.x, 1.48, pb.z + 0.52, 0xffffff);
  addBox(glassGeos, 0.04, 1.7, 0.92, pb.x + 0.54, 1.48, pb.z, 0xffffff);
  addBox(glassGeos, 0.04, 1.7, 0.92, pb.x - 0.54, 1.48, pb.z, 0xffffff);
  addBox(glowGeos, 1.0, 0.09, 0.06, pb.x, 2.62, pb.z - 0.55, PALETTE.cyan, { mul: 1.5 });
  addBox(trimGeos, 0.07, 2.2, 0.07, pb.x + 0.54, 1.35, pb.z - 0.54, 0x2a333d);
  addBox(trimGeos, 0.07, 2.2, 0.07, pb.x - 0.54, 1.35, pb.z - 0.54, 0x2a333d);
  addBox(trimGeos, 0.5, 0.72, 0.34, pb.x + 0.14, 1.55, pb.z - 0.34, 0x202830);
  addBox(glowGeos, 0.06, 0.3, 0.3, pb.x + 0.02, 1.72, pb.z - 0.34, 0x22e6ff, { mul: 1.3 });
  addBox(trimGeos, 0.12, 0.22, 0.06, pb.x + 0.24, 1.15, pb.z - 0.14, 0x0d1217);
  addBox(glowGeos, 0.22, 0.08, 0.4, pb.x, 2.33, pb.z, 0xeaf6ff, { mul: 1.2 });
  sprite(haloCyanMat, pb.x, 1.8, pb.z, 2.1);

  // ---- bike rack (right)
  addBox(trimGeos, 0.07, 0.1, 2.3, 10.9, 0.5, 34.2, 0x5a6571);
  addBox(trimGeos, 0.07, 0.1, 2.3, 10.9, 0.34, 34.2, 0x515c68);
  addBox(trimGeos, 0.07, 0.42, 0.07, 10.9, 0.32, 33.15, 0x515c68);
  addBox(trimGeos, 0.07, 0.42, 0.07, 10.9, 0.32, 35.25, 0x515c68);
  const bikeColors = [0x2f6f7c, 0xa8323e, 0xb8bcc2];
  for (let i = 0; i < 3; i++) {
    const z = 33.3 + i * 0.82;
    const c = bikeColors[i];
    addTorus(trimGeos, 0.31, 0.025, 10.7, GY + 0.3, z - 0.54, 0x0a0c12, { ry: Math.PI / 2, segRad: 4, segTub: 18 });
    addTorus(trimGeos, 0.31, 0.025, 10.7, GY + 0.3, z + 0.54, 0x0a0c12, { ry: Math.PI / 2, segRad: 4, segTub: 18 });
    addTorus(paintGeos, 0.25, 0.012, 10.7, GY + 0.3, z - 0.54, 0x69727f, { ry: Math.PI / 2, segRad: 2, segTub: 16 });
    addTorus(paintGeos, 0.25, 0.012, 10.7, GY + 0.3, z + 0.54, 0x69727f, { ry: Math.PI / 2, segRad: 2, segTub: 16 });
    addRod(paintGeos, 10.7, GY + 0.3, z - 0.54, 10.7, GY + 0.36, z + 0.06, 0.022, c);
    addRod(paintGeos, 10.7, GY + 0.82, z - 0.12, 10.7, GY + 0.36, z + 0.06, 0.02, c);
    addRod(paintGeos, 10.7, GY + 0.3, z + 0.54, 10.7, GY + 0.82, z - 0.12, 0.022, c);
    addRod(paintGeos, 10.7, GY + 0.36, z + 0.06, 10.7, GY + 0.82, z - 0.12, 0.02, c);
    addBox(paintGeos, 0.34, 0.03, 0.08, 10.7, GY + 0.86, z - 0.14, 0x242a31);
    addBox(trimGeos, 0.42, 0.03, 0.05, 10.7, GY + 0.84, z - 0.12, 0x5d6672);
    addRod(trimGeos, 10.52, GY + 0.83, z - 0.28, 10.88, GY + 0.83, z - 0.28, 0.016, 0x3c444d);
  }

  // ---- dumpster, crates, bottles (right corner)
  const dumpZ = 45.9;
  addBox(paintGeos, 1.55, 1.18, 2.15, 10.15, 0.6, dumpZ, 0x214137);
  addBox(trimGeos, 1.6, 0.16, 2.22, 10.15, 1.22, dumpZ, 0x162e27);
  addBox(trimGeos, 0.16, 0.08, 1.82, 9.41, 1.31, dumpZ, 0x0c1611);
  addBox(trimGeos, 1.4, 0.12, 0.16, 9.5, 1.06, dumpZ, 0x0f1d19);
  for (const dz of [-0.8, 0.8]) {
    addTorus(trimGeos, 0.14, 0.05, 10.15, 0.18, dumpZ + dz, 0x0a0c10, { ry: Math.PI / 2, segRad: 3, segTub: 10 });
  }
  addBox(glowGeos, 0.03, 0.16, 0.7, 9.35, 1.02, dumpZ, PALETTE.magenta, { mul: 0.7 });
  addBox(glowGeos, 0.025, 0.22, 0.72, 9.34, 0.86, dumpZ, PALETTE.magenta, { mul: 0.55 });
  addBox(glowGeos, 0.025, 0.06, 0.5, 9.34, 0.5, dumpZ + 0.2, PALETTE.cyan, { mul: 0.45 });
  // trash bags
  for (let i = 0; i < 4; i++) {
    const s = new THREE.SphereGeometry(0.22 + rnd() * 0.1, 6, 4);
    s.clearGroups();
    tintGeo(s, 0x8e98a4);
    s.scale(1, 0.8, 0.85);
    s.translate(9.2 + rnd() * 0.6, 0.26, dumpZ - 0.9 + i * 0.4);
    paintGeos.push(s);
  }
  // crates and bottle cases at the corner
  addBox(paintGeos, 0.6, 0.4, 0.5, 11.15, GY + 0.2, 47.5, 0x8a6238);
  addBox(paintGeos, 0.55, 0.4, 0.5, 11.2, GY + 0.6, 47.52, 0x7a5530, { ry: 0.2 });
  addBox(paintGeos, 0.45, 0.24, 0.36, 11.2, GY + 0.14, 46.75, 0x5a3c22);
  addBox(trimGeos, 0.04, 0.4, 0.04, 10.87, GY + 0.2, 47.28, 0x5e4126);
  addBox(glowGeos, 0.34, 0.04, 0.02, 10.95, GY + 0.22, 47.24, PALETTE.amber, { mul: 0.8 });

  // ---- road barricades / dead-end sign
  const barricades = [-3.6, 3.6];
  for (const bx of barricades) {
    addBox(trimGeos, 2.1, 0.16, 0.1, bx, 0.92, STOP_Z + 0.1, 0x343e49);
    addBox(trimGeos, 2.1, 0.16, 0.1, bx, 0.74, STOP_Z + 0.1, 0x343e49);
    addBox(glowGeos, 2.0, 0.09, 0.03, bx, 0.83, STOP_Z + 0.16, PALETTE.amber, { mul: 1.25 });
    addBox(glowGeos, 0.32, 0.08, 0.03, bx - 0.66, 0.83, STOP_Z + 0.17, 0x1b1f24, { mul: 1 });
    addBox(glowGeos, 0.32, 0.08, 0.03, bx + 0.66, 0.83, STOP_Z + 0.17, 0x1b1f24, { mul: 1 });
    addRod(trimGeos, bx - 0.8, 0.98, STOP_Z + 0.1, bx - 0.65, 0.28, STOP_Z + 0.35, 0.035, 0x3d4752);
    addRod(trimGeos, bx + 0.8, 0.98, STOP_Z + 0.1, bx + 0.65, 0.28, STOP_Z + 0.35, 0.035, 0x3d4752);
    addBox(trimGeos, 0.24, 0.08, 0.24, bx - 0.65, 0.25, STOP_Z + 0.35, 0x1a2028);
    addBox(trimGeos, 0.24, 0.08, 0.24, bx + 0.65, 0.25, STOP_Z + 0.35, 0x1a2028);
  }
  // center dead end board
  addAtlasPlane(signGeos, 2.1, 0.54, [0, 960, 256, 64], 1024, 1024, 0, 1.18, STOP_Z + 0.02, { ry: Math.PI, mul: 1.1 });
  addBox(trimGeos, 2.2, 0.08, 0.18, 0, 1.48, STOP_Z + 0.08, 0x303a45);
  addRod(trimGeos, -0.7, 1.1, STOP_Z + 0.12, -0.7, 0.95, STOP_Z + 0.12, 0.035, 0x353f4a);
  addRod(trimGeos, 0.7, 1.1, STOP_Z + 0.12, 0.7, 0.95, STOP_Z + 0.12, 0.035, 0x353f4a);
  addRod(trimGeos, -0.55, 0.95, STOP_Z + 0.14, -0.45, 0.0, STOP_Z + 0.55, 0.03, 0x353f4a);
  addRod(trimGeos, 0.55, 0.95, STOP_Z + 0.14, 0.45, 0.0, STOP_Z + 0.55, 0.03, 0x353f4a);
  // cones
  const conePos = [-1.75, 0.45, 2.25];
  for (let i = 0; i < conePos.length; i++) {
    const cx = conePos[i];
    const g = new THREE.ConeGeometry(0.22, 0.62, 7);
    g.clearGroups();
    tintGeo(g, 0xd45a24);
    g.translate(cx, 0.33, STOP_Z - 0.9 + (i % 2) * 0.4);
    paintGeos.push(g);
    addBox(paintGeos, 0.36, 0.05, 0.36, cx, 0.04, STOP_Z - 0.9 + (i % 2) * 0.4, 0x24292f);
    addBox(glowGeos, 0.2, 0.05, 0.03, cx, 0.36, STOP_Z - 0.9 + (i % 2) * 0.4 - 0.19, 0xffffff, { mul: 0.8 });
  }

  // ---- overhead cable + paper lanterns across the lane
  const cableZ = 44.5;
  const cableA = new THREE.Vector3(-11.3, 7.9, cableZ);
  const cableB = new THREE.Vector3(9.5, 9.35, cableZ + 0.4);
  const cableM = new THREE.Vector3(-0.8, 6.9, cableZ + 0.1);
  const cableGeo = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(cableA, cableM, cableB), 16, 0.035, 5, false);
  cableGeo.clearGroups();
  tintGeo(cableGeo, 0x0a0d12);
  trimGeos.push(cableGeo);
  for (let i = 0; i < 4; i++) {
    const x = -7.4 + i * 3.05;
    const t = (x - cableA.x) / (cableB.x - cableA.x);
    const y = (1 - t) * (1 - t) * cableA.y + 2 * (1 - t) * t * cableM.y + t * t * cableB.y;
    const drop = 0.58 + (i % 2) * 0.22;
    addCyl(trimGeos, 0.014, 0.014, drop, x, y - drop / 2, cableZ + t * 0.4, 0x161a1f, { seg: 4 });
    const lg = new THREE.SphereGeometry(0.19, 8, 1);
    lg.clearGroups();
    lg.scale(1, 1.22, 1);
    lg.translate(x, y - drop - 0.14, cableZ + t * 0.4);
    lanternGeos.push(lg);
    addCyl(trimGeos, 0.065, 0.065, 0.055, x, y - drop - 0.02, cableZ + t * 0.4, 0x17110b, { seg: 6 });
    addCyl(trimGeos, 0.055, 0.055, 0.05, x, y - drop - 0.38, cableZ + t * 0.4, 0x17110b, { seg: 6 });
    sprite(haloWarmMat, x, y - drop - 0.14, cableZ + t * 0.4, 0.78);
  }

  // ---- puddles (additive sheen over the wet asphalt)
  const puddles = [
    { x: 2.4, z: 42.4, w: 4.2, h: 2.0, rot: 0.3, y: 0.02, mul: 0.6 },
    { x: -3.7, z: 38.2, w: 2.9, h: 1.4, rot: -0.1, y: 0.02, mul: 0.5 },
    { x: -8.4, z: 34.2, w: 1.9, h: 1.2, rot: 0.2, y: GY + 0.01, mul: 0.4 },
    { x: 9.4, z: 46.1, w: 2.2, h: 1.1, rot: -0.18, y: GY + 0.01, mul: 0.45 },
  ];
  for (const p of puddles) {
    addAtlasPlane(puddleGeos, p.w, p.h, [0, 0, 256, 256], 256, 256, p.x, p.y, p.z, {
      rx: -Math.PI / 2,
      rz: p.rot,
      tint: 0xffffff,
      mul: p.mul,
    });
  }

  // neon spill in front of the capsule lobby
  addAtlasPlane(puddleGeos, 2.8, 1.9, [0, 0, 256, 256], 256, 256, -10.1, GY + 0.012, 48.4, {
    rx: -Math.PI / 2,
    rz: 0.12,
    tint: 0xffffff,
    mul: 0.5,
  });

  // ---- grating under the steam vent
  addBox(trimGeos, 0.72, 0.04, 0.48, -4.15, GY + 0.012, 47.1, 0x20262d);
  for (let i = 0; i < 6; i++) addBox(trimGeos, 0.66, 0.02, 0.035, -4.15, GY + 0.04, 46.9 + i * 0.08, 0x0a0e12);
  addBox(trimGeos, 0.1, 0.05, 0.05, 7.12, 2.5, WALL_Z - 0.04, 0x252d36);

  // ================================================================ merge static meshes
  const addMesh = (name, list, mat) => {
    if (!list.length) return null;
    const merged = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    if (!merged) return null;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = name;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    return mesh;
  };

  addMesh('backstreet_walls', wallGeos, matWall);
  addMesh('backstreet_trim', trimGeos, matTrim);
  addMesh('backstreet_paint', paintGeos, matPaint);
  addMesh('backstreet_glass', glassGeos, matGlass);
  addMesh('backstreet_glow', glowGeos, matGlow);
  addMesh('backstreet_lanterns', lanternGeos, matLantern);
  addMesh('backstreet_windows', windowGeos, matWindows);
  addMesh('backstreet_shops', shopGeos, matShops);
  addMesh('backstreet_signs', signGeos, matSigns);
  addMesh('backstreet_vending', vendGeos, matVend);
  const puddleMesh = addMesh('backstreet_puddles', puddleGeos, matPuddle);
  if (puddleMesh) puddleMesh.renderOrder = 4;

  // laundry: pivoted planes outside the balconies
  const laundryPivots = [
    { x: -6.3, y: 11.26, z: WALL_Z - 1.13, w: 2.7, h: 1.35, phase: 0.0 },
    { x: 2.6, y: 14.76, z: WALL_Z - 1.13, w: 2.4, h: 1.2, phase: 1.7 },
  ];
  for (const l of laundryPivots) {
    const g = new THREE.PlaneGeometry(l.w, l.h);
    g.translate(0, -l.h / 2, 0);
    const m = new THREE.Mesh(g, matClothes);
    m.position.set(l.x, l.y, l.z);
    m.rotation.y = Math.PI;
    group.add(m);
    laundry.push({ mesh: m, phase: l.phase });
  }

  // ================================================================ steam (single draw, animated points)
  const steamGeo = new THREE.BufferGeometry();
  const STEAM_N = 34;
  const sp = new Float32Array(STEAM_N * 3);
  const ss = new Float32Array(STEAM_N);
  for (let i = 0; i < STEAM_N; i++) {
    const wallVent = i >= 20;
    sp[i * 3] = wallVent ? 7.1 + (rnd() - 0.5) * 0.08 : -4.15 + (rnd() - 0.5) * 0.35;
    sp[i * 3 + 1] = wallVent ? 2.5 : GY + 0.05;
    sp[i * 3 + 2] = wallVent ? WALL_Z - 0.1 : 47.1 + (rnd() - 0.5) * 0.16;
    ss[i] = rnd();
  }
  steamGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  steamGeo.setAttribute('aSeed', new THREE.BufferAttribute(ss, 1));
  steamGeo.computeBoundingSphere();
  const steamMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uTex: { value: softTex },
      uColor: { value: new THREE.Color(0x9fc2cf) },
    },
    vertexShader: `
      attribute float aSeed;
      uniform float uTime;
      varying float vFade;
      varying float vSeed;
      void main() {
        float life = fract(uTime * (0.11 + aSeed * 0.09) + aSeed * 7.0);
        vec3 p = position;
        p.y += life * 4.1;
        p.x += sin(life * 6.283 + aSeed * 10.0) * (0.15 + life * 0.55);
        p.z += cos(life * 4.0 + aSeed * 13.0) * 0.12;
        vFade = smoothstep(0.0, 0.14, life) * (1.0 - life);
        vSeed = aSeed;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (0.26 + life * 0.62) * (520.0 / max(0.8, -mv.z));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uTex;
      uniform vec3 uColor;
      varying float vFade;
      varying float vSeed;
      void main() {
        vec4 c = texture2D(uTex, gl_PointCoord);
        float a = c.a * vFade * (0.13 + vSeed * 0.07);
        gl_FragColor = vec4(uColor * (0.8 + vSeed * 0.3), a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const steam = new THREE.Points(steamGeo, steamMat);
  steam.frustumCulled = false;
  steam.renderOrder = 3;
  group.add(steam);

  // ================================================================ animation handles
  // roof beacon gets a dedicated small mesh so it can blink independently
  const beaconParts = [];
  for (const [bx, by, bz] of [[-11.2, WALL_H + 4.55, WALL_Z + 2.0], [2.9, WALL_H + 1.75, 51.9]]) {
    const bg = new THREE.SphereGeometry(0.12, 6, 4);
    bg.clearGroups();
    bg.translate(bx, by, bz);
    beaconParts.push(bg);
  }
  const beaconGeo = mergeGeometries(beaconParts, false);
  for (const bp of beaconParts) bp.dispose();
  const beacon = new THREE.Mesh(beaconGeo, matBeacon);
  group.add(beacon);

  // dedicated halo for the lamp so its flicker does not touch the other warm glows
  const lampHaloMat = haloWarmMat.clone();
  lampHalo.material = lampHaloMat;

  function update(t) {
    // signage pulse
    signFlickerMat.opacity = 0.72 + 0.2 * (0.5 + 0.5 * Math.sin(t * 1.9)) + (Math.sin(t * 13.7) > 0.965 ? -0.35 : 0);
    // vending scan line
    scan.position.y = 1.16 + 0.58 * Math.sin(t * 4.2);
    // fans
    fan.rotation.z = t * 11.0;
    // washer drums (facing -X, spin around world X)
    for (let i = 0; i < drums.length; i++) drums[i].rotation.x = t * (1.3 + i * 0.22) + i;
    // laundry
    for (let i = 0; i < laundry.length; i++) {
      const l = laundry[i];
      l.mesh.rotation.x = Math.sin(t * 1.25 + l.phase) * 0.055;
      l.mesh.rotation.z = Math.sin(t * 0.83 + l.phase * 1.7) * 0.045;
    }
    // clock (deliberately fast enough to read)
    minuteHand.rotation.z = -t * 0.52;
    hourHand.rotation.z = -t * 0.043;
    // cctv blinking with an occasional double blink
    const b = Math.sin(t * 3.2);
    matLed.opacity = b > 0.24 ? 1 : 0.12;
    haloRedMat.opacity = b > 0.24 ? 0.5 : 0.08;
    // roof beacon
    matBeacon.opacity = Math.sin(t * 2.1) > 0.2 ? 0.95 : 0.1;
    // wall lamp hum and stutter
    const hum = 0.82 + 0.08 * Math.sin(t * 43.0) + 0.04 * Math.sin(t * 7.0);
    const stutter = Math.sin(t * 0.9) > 0.985 ? 0.2 : 1;
    matLamp.opacity = Math.max(0.1, 0.3 * hum * stutter);
    lampHaloMat.opacity = 0.055 * hum * stutter;
    // lantern breathing
    matLantern.emissiveIntensity = 1.7 + 0.13 * Math.sin(t * 2.5) + 0.05 * Math.sin(t * 9.1);
    // capsule elevator: walk through floors and blink the arrow
    const floor = Math.floor(t / 2.3) % 10;
    elevArrow.position.y = 1.2 + floor * 0.205;
    matArrow.opacity = Math.sin(t * 5.0) > -0.2 ? 1 : 0.2;
    // neon clock halo
    clockHalo.material.opacity = 0.28 + 0.04 * Math.sin(t * 1.7);
    // puddle shimmer
    puddleTex.offset.x = Math.sin(t * 0.14) * 0.035;
    puddleTex.offset.y = Math.sin(t * 0.19 + 1.1) * 0.02;
    // steam
    steamMat.uniforms.uTime.value = t;
    // ambient neon halo shimmer
    haloWarmMat.opacity = 0.14 + 0.02 * Math.sin(t * 2.1);
    // shopfront practicals breathe on the mains so the dead end stays alive
    for (let i = 0; i < shopLamps.length; i++) {
      const L = shopLamps[i];
      L.light.intensity = L.base * (0.9 + 0.1 * Math.sin(t * 1.7 + L.phase));
    }
  }

  return { group, update };
}
