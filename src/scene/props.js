// Sidewalk clutter: parked bicycles and a delivery scooter, yatai food carts with
// steam and lanterns, crates and bottle cases, planters and street trees, a small
// shrine, construction kit, newspaper boxes, bins, a cardboard shelter, an umbrella
// stand, an arcade cabinet + slot machine, and a slow street-cleaning robot.
// Static parts are merged into a handful of vertex-coloured meshes; only steam,
// lantern flicker, beacons, the robot, the lucky-cat paw, a cat toy and one fan move.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LAYOUT } from '../layout.js';
import { mulberry32, makeCanvas, canvasTexture, jpFont, drawVerticalText, neonGlowTexture } from '../util/pixel.js';

const TAU = Math.PI * 2;
const GY = LAYOUT.sidewalk.height;

const _m4 = new THREE.Matrix4();
const _eul = new THREE.Euler();
const _q = new THREE.Quaternion();
const _v1 = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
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

// Every merged list is non-indexed so arbitrary primitive mixes merge cleanly.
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

// Local frame: +X points at the street, +Z runs toward the camera.
function rig(x, z, ry = 0) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return {
    x,
    z,
    pose(g, lx, ly, lz, rx = 0, lry = 0, rz = 0) {
      if (rx || lry || rz) g.applyMatrix4(_m4.makeRotationFromEuler(_eul.set(rx, lry, rz)));
      g.translate(lx, ly, lz);
      if (ry) g.applyMatrix4(_m4.makeRotationY(ry));
      g.translate(x, 0, z);
      return g;
    },
    wp(lx, ly, lz) {
      return [x + lx * c + lz * s, ly, z - lx * s + lz * c];
    },
  };
}

function addBox(list, r, w, h, d, x, y, z, hex, o = {}) {
  const g = flat(new THREE.BoxGeometry(w, h, d));
  tint(g, hex, o.mul ?? 1);
  r.pose(g, x, y, z, o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  list.push(g);
}

function addCyl(list, r, rt, rb, h, x, y, z, hex, o = {}) {
  const g = flat(new THREE.CylinderGeometry(rt, rb, h, o.seg ?? 8, 1, o.open ?? false));
  tint(g, hex, o.mul ?? 1);
  r.pose(g, x, y, z, o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  list.push(g);
}

function addCone(list, r, rad, h, x, y, z, hex, o = {}) {
  const g = flat(new THREE.ConeGeometry(rad, h, o.seg ?? 8, 1, o.open ?? false));
  tint(g, hex, o.mul ?? 1);
  r.pose(g, x, y, z, o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  list.push(g);
}

function addTorus(list, r, R, tube, x, y, z, hex, o = {}) {
  const g = flat(new THREE.TorusGeometry(R, tube, o.segRad ?? 5, o.segTub ?? 10, o.arc ?? TAU));
  tint(g, hex, o.mul ?? 1);
  r.pose(g, x, y, z, o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  list.push(g);
}

function addBall(list, r, rad, detail, x, y, z, hex, o = {}) {
  const g = flat(new THREE.IcosahedronGeometry(rad, detail ?? 1));
  if (o.sx || o.sy || o.sz) g.scale(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1);
  tint(g, hex, o.mul ?? 1);
  r.pose(g, x, y, z, o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  list.push(g);
}

function addRod(list, r, x1, y1, z1, x2, y2, z2, rad, hex, o = {}) {
  _v1.set(x2 - x1, y2 - y1, z2 - z1);
  const len = _v1.length();
  if (len < 1e-4) return;
  _v1.multiplyScalar(1 / len);
  const g = flat(new THREE.CylinderGeometry(rad, rad, len, o.seg ?? 6, 1, false));
  _q.setFromUnitVectors(_up, _v1);
  g.applyQuaternion(_q);
  tint(g, hex, o.mul ?? 1);
  r.pose(g, (x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2);
  list.push(g);
}

function addTexPlane(list, r, w, h, x, y, z, o = {}) {
  const g = new THREE.PlaneGeometry(w, h);
  r.pose(g, x, y, z, o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
  list.push(g);
}

// ---------------------------------------------------------------- canvas textures

function norenTexture() {
  const { canvas, ctx } = makeCanvas(256, 128);
  ctx.fillStyle = '#0d1730';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (let i = 0; i < 5; i++) ctx.fillRect(i * 52, 0, 2, 128);
  ctx.strokeStyle = 'rgba(180,210,255,0.18)';
  ctx.lineWidth = 2;
  ctx.strokeRect(6, 6, 244, 116);
  ctx.fillStyle = '#f2ead8';
  ctx.beginPath();
  ctx.arc(190, 54, 30, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#b6202c';
  ctx.font = jpFont(30);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('麺', 190, 55);
  ctx.fillStyle = '#f2ead8';
  drawVerticalText(ctx, 'らあめん', 54, 14, 42, 1.02);
  ctx.font = jpFont(16);
  ctx.textAlign = 'center';
  ctx.fillText('夜 鳴 屋', 190, 100);
  ctx.fillStyle = '#ff2e88';
  ctx.fillRect(10, 116, 236, 4);
  return canvasTexture(canvas);
}

function menuTexture() {
  const { canvas, ctx } = makeCanvas(128, 192);
  ctx.fillStyle = '#e6d6ad';
  ctx.fillRect(0, 0, 128, 192);
  ctx.fillStyle = '#1a1510';
  ctx.font = jpFont(22);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  drawVerticalText(ctx, 'おでん', 94, 10, 26, 1.05);
  ctx.font = jpFont(14);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const items = [
    ['だいこん', '120'],
    ['たまご', '100'],
    ['こんにゃく', '90'],
    ['ちくわ', '110'],
    ['牛すじ', '220'],
    ['熱燗', '400'],
  ];
  for (let i = 0; i < items.length; i++) {
    ctx.fillStyle = i % 2 ? '#3a3324' : '#241f16';
    ctx.fillText(items[i][0], 8, 16 + i * 25);
    ctx.fillStyle = '#a32025';
    ctx.fillText(items[i][1], 92, 16 + i * 25);
  }
  ctx.strokeStyle = 'rgba(40,30,18,0.5)';
  ctx.lineWidth = 2;
  ctx.strokeRect(3, 3, 122, 186);
  const g = ctx.createLinearGradient(0, 0, 0, 192);
  g.addColorStop(0, 'rgba(255,245,210,0.2)');
  g.addColorStop(1, 'rgba(60,40,10,0.35)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 192);
  return canvasTexture(canvas);
}

function newspaperTexture(variant) {
  const { canvas, ctx } = makeCanvas(96, 128);
  const accent = variant ? '#ff2e88' : '#22e6ff';
  ctx.fillStyle = '#111723';
  ctx.fillRect(0, 0, 96, 128);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 96, 14);
  ctx.fillStyle = '#05080d';
  ctx.font = 'bold 10px Consolas, monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(variant ? 'MIDNIGHT' : 'NEO TIMES', 4, 7);
  ctx.fillStyle = '#e8edf4';
  ctx.fillRect(6, 20, 52, 3);
  ctx.fillRect(6, 26, 34, 2);
  ctx.fillStyle = variant ? '#5a2440' : '#1b3f4c';
  ctx.fillRect(6, 34, 52, 34);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(10, 38, 44, 3);
  ctx.fillRect(10, 46, 28, 2);
  ctx.fillStyle = '#e8edf4';
  ctx.font = jpFont(8);
  ctx.textAlign = 'left';
  ctx.fillText(variant ? '夜の街' : '電脳新聞', 64, 26);
  ctx.fillStyle = '#9aa6b8';
  ctx.font = '7px Consolas, monospace';
  for (let i = 0; i < 5; i++) {
    ctx.fillRect(6, 76 + i * 8, 84, 1);
    ctx.fillRect(6, 76 + i * 8 + 3, 60 - (i % 2) * 18, 1);
  }
  ctx.fillStyle = accent;
  ctx.fillRect(6, 116, 84, 5);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, 0, 96, 128);
  const g = ctx.createLinearGradient(0, 0, 96, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.08)');
  g.addColorStop(0.55, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(0,0,0,0.4)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 96, 128);
  return canvasTexture(canvas);
}

function screenTexture() {
  const { canvas, ctx } = makeCanvas(192, 144);
  ctx.fillStyle = '#040910';
  ctx.fillRect(0, 0, 192, 144);
  // synth grid
  ctx.strokeStyle = 'rgba(34,230,255,0.36)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.moveTo(96 + (i - 3) * 10, 66);
    ctx.lineTo(96 + (i - 3) * 47, 144);
    ctx.stroke();
  }
  for (let i = 0; i < 6; i++) ctx.fillRect(0, 70 + i * i * 2.2, 192, 1);
  // enemies
  ctx.fillStyle = '#ff2e88';
  for (let i = 0; i < 9; i++) {
    const x = 12 + i * 21;
    const y = 26 + (i % 3) * 12;
    ctx.fillRect(x, y, 10, 4);
    ctx.fillRect(x + 3, y + 4, 4, 3);
  }
  // ship
  ctx.fillStyle = '#22e6ff';
  ctx.fillRect(88, 104, 16, 4);
  ctx.fillRect(92, 96, 8, 8);
  ctx.fillRect(95, 88, 2, 8);
  ctx.fillStyle = '#7dffb0';
  ctx.fillRect(12, 12, 54, 4);
  ctx.fillRect(12, 18, 36, 3);
  ctx.font = '9px Consolas, monospace';
  ctx.fillStyle = '#c8f6ff';
  ctx.fillText('SCORE 98420', 116, 16);
  ctx.fillText('1UP', 12, 132);
  ctx.fillStyle = 'rgba(160,230,255,0.12)';
  for (let y = 0; y < 144; y += 3) ctx.fillRect(0, y, 192, 1);
  return canvasTexture(canvas);
}

function marqueeTexture() {
  const { canvas, ctx } = makeCanvas(256, 64);
  ctx.fillStyle = '#0a0710';
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#ff2e88';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 56);
  ctx.font = jpFont(30);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ff5aa4';
  ctx.fillText('ゲーム', 76, 30);
  ctx.fillStyle = '#61e9ff';
  ctx.fillText('センター', 180, 32);
  ctx.fillStyle = '#ffb43d';
  ctx.fillRect(16, 48, 224, 3);
  ctx.fillStyle = 'rgba(255,46,136,0.22)';
  ctx.fillRect(0, 20, 256, 24);
  return canvasTexture(canvas);
}

function reelTexture() {
  const { canvas, ctx } = makeCanvas(64, 128);
  ctx.fillStyle = '#120b18';
  ctx.fillRect(0, 0, 64, 128);
  const rows = ['7', 'BAR', '7', '★', '7', 'BAR', '★', '7'];
  for (let i = 0; i < 8; i++) {
    const y = i * 16;
    ctx.fillStyle = i % 2 ? '#1c1024' : '#150c1d';
    ctx.fillRect(0, y, 64, 16);
    ctx.fillStyle = i % 3 === 0 ? '#ff4d9c' : i % 3 === 1 ? '#ffd35c' : '#61e9ff';
    ctx.font = 'bold 13px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(rows[i], 32, y + 8);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(0, y + 15, 64, 1);
  }
  return canvasTexture(canvas);
}

function emaTexture() {
  const { canvas, ctx } = makeCanvas(128, 96);
  ctx.clearRect(0, 0, 128, 96);
  const plaques = [[22, 28, -0.16], [58, 34, 0.11], [92, 26, -0.06]];
  for (let i = 0; i < plaques.length; i++) {
    const [x, y, a] = plaques[i];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.strokeStyle = 'rgba(220,220,210,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(0, -26);
    ctx.stroke();
    ctx.fillStyle = i === 1 ? '#d8c79c' : '#c9b48a';
    ctx.fillRect(-11, -14, 22, 26);
    ctx.strokeStyle = 'rgba(70,45,25,0.55)';
    ctx.strokeRect(-11, -14, 22, 26);
    ctx.fillStyle = '#35241a';
    ctx.font = jpFont(7);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(i === 2 ? '商売繁盛' : '家内安全', 0, -10);
    ctx.strokeStyle = '#a32025';
    ctx.beginPath();
    ctx.arc(0, 6, 2.6, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
  return canvasTexture(canvas);
}

function plaqueTexture() {
  const { canvas, ctx } = makeCanvas(64, 64);
  ctx.fillStyle = '#1b0f0c';
  ctx.fillRect(0, 0, 64, 64);
  ctx.strokeStyle = '#f0d8a8';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, 56, 56);
  ctx.fillStyle = '#f4e3bd';
  ctx.font = jpFont(24);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  drawVerticalText(ctx, '神社', 32, 12, 26, 1.0);
  return canvasTexture(canvas);
}

// ---------------------------------------------------------------- module

export function createProps() {
  const group = new THREE.Group();
  group.name = 'props';

  const rand = mulberry32(0x9a71c3);
  const rnd = () => rand();

  // ------------------------------------------------------------------ textures
  const norenTex = norenTexture();
  const menuTex = menuTexture();
  const newsATex = newspaperTexture(0);
  const newsBTex = newspaperTexture(1);
  const screenTex = screenTexture();
  const marqueeTex = marqueeTexture();
  const reelTex = reelTexture();
  const emaTex = emaTexture();
  const plaqueTex = plaqueTexture();
  const softTex = neonGlowTexture('#ffffff', 64);

  // ------------------------------------------------------------------ materials
  const matPaint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.3 });
  const matMetal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.86 });
  const matRubber = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.04 });
  const matWood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.03 });
  const matFoliage = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.0 });
  const matCard = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.0, side: THREE.DoubleSide });
  const matGlow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const matLantern = new THREE.MeshStandardMaterial({
    vertexColors: true,
    color: 0xffffff,
    emissive: 0xff8a3a,
    emissiveIntensity: 1.7,
    roughness: 0.8,
    metalness: 0.0,
  });
  const matBeacon = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const matRobotLed = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  // Kept separate from matGlow so the robot's strip can pulse on its own clock.
  const matNoren = new THREE.MeshStandardMaterial({
    map: norenTex,
    emissiveMap: norenTex,
    emissive: 0x66788c,
    emissiveIntensity: 0.55,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const matMenu = new THREE.MeshBasicMaterial({ map: menuTex, toneMapped: false, color: 0xbab09a });
  const matNewsA = new THREE.MeshBasicMaterial({ map: newsATex, toneMapped: false, color: 0xb8c0cc });
  const matNewsB = new THREE.MeshBasicMaterial({ map: newsBTex, toneMapped: false, color: 0xb8c0cc });
  const matScreen = new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false });
  const matMarquee = new THREE.MeshBasicMaterial({ map: marqueeTex, toneMapped: false });
  const matReel = new THREE.MeshBasicMaterial({ map: reelTex, toneMapped: false });
  const matEma = new THREE.MeshBasicMaterial({ map: emaTex, toneMapped: false, transparent: true, color: 0x9a948a });
  const matPlaque = new THREE.MeshBasicMaterial({ map: plaqueTex, toneMapped: false, color: 0xb4a086 });

  // Shared sprite materials keep the halo textures down to one.
  const haloAmber = new THREE.SpriteMaterial({
    map: softTex,
    color: new THREE.Color(0xff9a3d),
    transparent: true,
    opacity: 0.38,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const haloWarm = new THREE.SpriteMaterial({
    map: softTex,
    color: new THREE.Color(0xffb060),
    transparent: true,
    opacity: 0.3,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const haloCyan = new THREE.SpriteMaterial({
    map: softTex,
    color: new THREE.Color(0x6ff2ff),
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const haloMagenta = new THREE.SpriteMaterial({
    map: softTex,
    color: new THREE.Color(0xff4d9c),
    transparent: true,
    opacity: 0.4,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  function addHalo(mat, x, y, z, scale) {
    const s = new THREE.Sprite(mat);
    s.scale.set(scale, scale, 1);
    s.position.set(x, y, z);
    group.add(s);
    return s;
  }

  // ------------------------------------------------------------------ geo buckets
  const geo = {
    paint: [],
    metal: [],
    rubber: [],
    wood: [],
    foliage: [],
    card: [],
    glow: [],
    lantern: [],
    beacon: [],
    noren: [],
    menu: [],
    newsA: [],
    newsB: [],
    marquee: [],
    ema: [],
    plaque: [],
  };

  const steamPuffs = [];
  const flickerSprites = [];

  function addSteam(x, y, z, phase) {
    const mat = new THREE.SpriteMaterial({
      map: softTex,
      color: new THREE.Color(0xa8becb),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const s = new THREE.Sprite(mat);
    s.scale.set(0.4, 0.4, 1);
    s.position.set(x, y, z);
    group.add(s);
    steamPuffs.push({ s, x, y, z, phase, speed: 0.14 + rnd() * 0.06, size: 0.3 + rnd() * 0.14 });
  }

  // ------------------------------------------------------------------ bicycle
  function buildBike(x, z, ry, hex, opts = {}) {
    const r = rig(x, z, ry);
    const wh = GY + 0.33;
    const mode = opts.mode ?? 'city';

    for (let i = 0; i < 2; i++) {
      const wz = i ? 0.6 : -0.6;
      addTorus(geo.rubber, r, 0.315, 0.036, 0, wh, wz, 0x0a0c12, { ry: Math.PI / 2, segRad: 4, segTub: 14 });
      addTorus(geo.metal, r, 0.255, 0.013, 0, wh, wz, 0x67707e, { ry: Math.PI / 2, segRad: 2, segTub: 14, mul: 0.85 });
      addCyl(geo.metal, r, 0.032, 0.032, 0.13, 0, wh, wz, 0x8b93a1, { rz: Math.PI / 2, seg: 6 });
      // fender over the top half of each wheel
      addTorus(geo.paint, r, 0.36, 0.013, 0, wh, wz, hex, { ry: Math.PI / 2, arc: Math.PI, segRad: 2, segTub: 10, mul: 0.72 });
    }

    const bb = [0, GY + 0.33, 0.03];
    const seatTop = [0, GY + 0.93, -0.3];
    const headTop = [0, GY + 0.98, 0.4];
    const headLow = [0, GY + 0.68, 0.43];
    addRod(geo.paint, r, bb[0], bb[1], bb[2], seatTop[0], seatTop[1], seatTop[2], 0.023, hex);
    addRod(geo.paint, r, seatTop[0], seatTop[1], seatTop[2], headTop[0], headTop[1] - 0.02, headTop[2], 0.021, hex);
    addRod(geo.paint, r, bb[0], bb[1], bb[2], headLow[0], headLow[1], headLow[2], 0.027, hex);
    addRod(geo.paint, r, headTop[0], headTop[1], headTop[2], headLow[0], headLow[1] - 0.04, headLow[2], 0.024, hex);
    addRod(geo.paint, r, bb[0], bb[1], bb[2], 0, wh, -0.6, 0.014, hex);
    addRod(geo.paint, r, seatTop[0], seatTop[1], seatTop[2], 0, wh, -0.6, 0.014, hex);
    addRod(geo.paint, r, headLow[0], headLow[1], headLow[2], 0, wh, 0.6, 0.016, hex);
    addRod(geo.metal, r, headTop[0], headTop[1], headTop[2], 0, GY + 1.07, 0.4, 0.013, 0x3b424d);
    addRod(geo.metal, r, -0.21, GY + 1.07, 0.4, 0.21, GY + 1.07, 0.4, 0.014, 0x3b424d);
    addCyl(geo.rubber, r, 0.019, 0.019, 0.09, -0.23, GY + 1.07, 0.4, 0x15171c, { rz: Math.PI / 2, seg: 5 });
    addCyl(geo.rubber, r, 0.019, 0.019, 0.09, 0.23, GY + 1.07, 0.4, 0x15171c, { rz: Math.PI / 2, seg: 5 });
    // saddle, rear rack and kickstand
    addBox(geo.rubber, r, 0.15, 0.05, 0.28, 0, GY + 0.98, -0.32, 0x13161c);
    addBox(geo.metal, r, 0.26, 0.025, 0.46, 0, GY + 0.78, -0.55, 0x59616d);
    addRod(geo.metal, r, 0.04, GY + 0.5, -0.32, 0.09, GY + 0.008, -0.44, 0.012, 0x3a414b);
    // crank + pedals
    addCyl(geo.metal, r, 0.055, 0.055, 0.09, 0, GY + 0.33, 0.03, 0x777f8c, { rz: Math.PI / 2, seg: 7 });
    addBox(geo.rubber, r, 0.16, 0.025, 0.06, 0.1, GY + 0.28, 0.03, 0x1a1d24);
    addBox(geo.rubber, r, 0.16, 0.025, 0.06, -0.1, GY + 0.38, 0.03, 0x1a1d24);

    if (mode === 'delivery') {
      // insulated cargo box with a lit side panel
      addBox(geo.paint, r, 0.46, 0.42, 0.44, 0, GY + 0.84, -0.62, 0x153a42);
      addBox(geo.glow, r, 0.02, 0.16, 0.32, -0.235, GY + 0.86, -0.62, 0x35e0ff, { mul: 1.9 });
      addBox(geo.glow, r, 0.02, 0.16, 0.32, 0.235, GY + 0.86, -0.62, 0xff2e88, { mul: 1.6 });
      addBox(geo.paint, r, 0.48, 0.04, 0.46, 0, GY + 1.06, -0.62, 0x0c1c22);
      addHalo(haloCyan, ...r.wp(0, GY + 1.0, -0.62), 1.4);
      addBox(geo.glow, r, 0.22, 0.12, 0.02, 0, GY + 0.78, -0.84, 0xffe6c4, { mul: 1.1 });
    } else {
      // front basket
      addBox(geo.metal, r, 0.34, 0.02, 0.27, 0, GY + 0.875, 0.61, 0x5b6472);
      addBox(geo.metal, r, 0.34, 0.2, 0.02, 0, GY + 0.98, 0.745, 0x5b6472);
      addBox(geo.metal, r, 0.34, 0.2, 0.02, 0, GY + 0.98, 0.48, 0x5b6472);
      addBox(geo.metal, r, 0.02, 0.2, 0.27, -0.16, GY + 0.98, 0.61, 0x5b6472);
      addBox(geo.metal, r, 0.02, 0.2, 0.27, 0.16, GY + 0.98, 0.61, 0x5b6472);
      addBox(geo.card, r, 0.2, 0.12, 0.17, -0.04, GY + 0.95, 0.61, 0x6d4b2c, { ry: 0.18 });
      addBox(geo.glow, r, 0.09, 0.06, 0.02, 0, GY + 0.98, 0.86, 0xffe2ac, { mul: 2.2 });
    }

    // u-lock and coiled cable
    addTorus(geo.metal, r, 0.11, 0.019, 0.12, GY + 0.62, 0.26, 0x2b313a, { rx: -0.3, ry: 0.4 });
    addTorus(geo.rubber, r, 0.085, 0.012, -0.03, GY + 0.58, -0.1, 0x101216, { ry: 1.2, segTub: 8 });

    return r;
  }

  function buildRack(x, z, ry, slots = 4, hex = 0x4c5663) {
    const r = rig(x, z, ry);
    addBox(geo.metal, r, 0.14, 0.06, 0.5 + slots * 0.55, 0, GY + 0.04, 0, hex);
    for (let i = 0; i < slots; i++) {
      const zz = -((slots - 1) * 0.55) / 2 + i * 0.55;
      addRod(geo.metal, r, 0, GY + 0.06, zz - 0.26, 0, GY + 0.86, zz - 0.26, 0.018, hex);
      addRod(geo.metal, r, 0, GY + 0.06, zz + 0.26, 0, GY + 0.86, zz + 0.26, 0.018, hex);
      addRod(geo.metal, r, 0, GY + 0.86, zz - 0.3, 0, GY + 0.86, zz + 0.3, 0.02, hex);
    }
    return r;
  }

  // ------------------------------------------------------------------ scooter
  function buildScooter(x, z, ry) {
    const r = rig(x, z, ry);
    const y0 = GY;
    for (let i = 0; i < 2; i++) {
      const wz = i ? 0.5 : -0.5;
      addTorus(geo.rubber, r, 0.2, 0.055, 0, y0 + 0.21, wz, 0x0a0c12, { ry: Math.PI / 2, segRad: 4, segTub: 12 });
      addTorus(geo.metal, r, 0.13, 0.02, 0, y0 + 0.21, wz, 0x6b7481, { ry: Math.PI / 2, segRad: 2, segTub: 10 });
      addCyl(geo.metal, r, 0.03, 0.03, 0.14, 0, y0 + 0.21, wz, 0x9199a3, { rz: Math.PI / 2, seg: 6 });
    }
    addBox(geo.paint, r, 0.34, 0.09, 0.78, 0, y0 + 0.29, 0, 0x1a2c38);
    addBox(geo.paint, r, 0.2, 0.18, 0.6, 0, y0 + 0.38, -0.02, 0x13232c);
    // front shield + seat
    addBox(geo.paint, r, 0.44, 0.66, 0.1, 0, y0 + 0.68, 0.43, 0x8f2438, { rx: -0.18 });
    addBox(geo.card, r, 0.28, 0.08, 0.46, 0, y0 + 0.72, -0.16, 0x141418);
    addBox(geo.paint, r, 0.3, 0.24, 0.34, 0, y0 + 0.58, -0.28, 0x1c2b34);
    // stem, bars, mirrors, headlight
    addRod(geo.metal, r, 0, y0 + 0.94, 0.46, 0, y0 + 1.2, 0.35, 0.022, 0x39424c);
    addRod(geo.metal, r, -0.26, y0 + 1.21, 0.35, 0.26, y0 + 1.21, 0.35, 0.018, 0x39424c);
    addCyl(geo.rubber, r, 0.022, 0.022, 0.1, -0.28, y0 + 1.21, 0.35, 0x121418, { rz: Math.PI / 2, seg: 5 });
    addCyl(geo.rubber, r, 0.022, 0.022, 0.1, 0.28, y0 + 1.21, 0.35, 0x121418, { rz: Math.PI / 2, seg: 5 });
    addRod(geo.metal, r, -0.26, y0 + 1.22, 0.35, -0.34, y0 + 1.38, 0.3, 0.01, 0x2a3038);
    addRod(geo.metal, r, 0.26, y0 + 1.22, 0.35, 0.34, y0 + 1.38, 0.3, 0.01, 0x2a3038);
    addBox(geo.paint, r, 0.12, 0.07, 0.03, -0.34, y0 + 1.4, 0.3, 0x20262e, { ry: 0.2 });
    addBox(geo.paint, r, 0.12, 0.07, 0.03, 0.34, y0 + 1.4, 0.3, 0x20262e, { ry: -0.2 });
    addBox(geo.glow, r, 0.17, 0.11, 0.03, 0, y0 + 0.82, 0.53, 0xfff0c8, { mul: 2.4 });
    addHalo(haloCyan, ...r.wp(0, y0 + 0.94, 0.62), 1.2);
    // insulated rear delivery box with lit panels
    addBox(geo.paint, r, 0.5, 0.5, 0.46, 0, y0 + 0.9, -0.6, 0x1d4652);
    addBox(geo.paint, r, 0.52, 0.05, 0.48, 0, y0 + 1.17, -0.6, 0x0f2026);
    addBox(geo.glow, r, 0.02, 0.24, 0.34, -0.255, y0 + 0.94, -0.6, 0x35e0ff, { mul: 2.0 });
    addBox(geo.glow, r, 0.02, 0.1, 0.3, 0.255, y0 + 0.96, -0.6, 0xff2e88, { mul: 1.5 });
    addBox(geo.glow, r, 0.34, 0.05, 0.02, 0, y0 + 1.02, -0.84, 0x35e0ff, { mul: 2.4 });
    addRod(geo.metal, r, 0.3, y0 + 0.3, -0.5, 0.34, y0 + 0.01, -0.62, 0.012, 0x3a414b);
    addHalo(haloCyan, ...r.wp(0, y0 + 0.95, -0.85), 2.1);
  }

  // ------------------------------------------------------------------ yatai cart
  function buildYatai(x, z, ry, variant) {
    const r = rig(x, z, ry);
    const y0 = GY;
    const wood = variant ? 0x4a3524 : 0x553a24;
    const cloth = variant ? 0x8c2c2c : 0x243a52;

    // base body, skirt and counter
    addBox(geo.wood, r, 0.96, 0.52, 1.9, 0, y0 + 0.62, 0, wood);
    addBox(geo.paint, r, 1.02, 0.24, 1.98, 0, y0 + 0.24, 0, 0x2a2018);
    addBox(geo.wood, r, 1.16, 0.07, 2.04, 0, y0 + 0.98, 0, 0x8a6238);
    // cart wheels
    for (let i = 0; i < 2; i++) {
      const wz = i ? 0.78 : -0.78;
      addTorus(geo.wood, r, 0.3, 0.05, -0.36, y0 + 0.33, wz, 0x4a3625, { ry: Math.PI / 2, segRad: 3, segTub: 12 });
      addCyl(geo.metal, r, 0.035, 0.035, 0.24, -0.36, y0 + 0.33, wz, 0x6b7480, { rz: Math.PI / 2, seg: 6 });
    }
    // canopy posts and roof
    for (let i = 0; i < 4; i++) {
      const px = i % 2 ? 0.5 : -0.5;
      const pz = i < 2 ? -0.92 : 0.92;
      addRod(geo.metal, r, px, y0 + 0.99, pz, px, y0 + 2.12, pz, 0.022, 0x2c333d);
    }
    addBox(geo.paint, r, 1.26, 0.07, 2.08, 0, y0 + 2.18, 0, cloth);
    addBox(geo.paint, r, 0.06, 0.2, 2.08, -0.63, y0 + 2.07, 0, variant ? 0x5b2020 : 0x1b2c3f);
    // scalloped valance along the street side of the canopy
    for (let i = 0; i < 7; i++) {
      const vz = -0.88 + i * 0.29;
      addBox(geo.paint, r, 0.03, 0.15, 0.27, 0.6, y0 + 2.06, vz, i % 2 ? 0x1b2433 : cloth, { rx: 0.12 });
      addBox(geo.glow, r, 0.012, 0.03, 0.24, 0.618, y0 + 2.02, vz, 0xffd28a, { mul: 0.7 });
    }
    addBox(geo.glow, r, 1.22, 0.02, 0.03, 0, y0 + 2.13, -1.04, 0xffb43d, { mul: 1.5 });
    addBox(geo.glow, r, 1.22, 0.02, 0.03, 0, y0 + 2.13, 1.04, 0xffb43d, { mul: 1.5 });
    // hanging noren banner (one merged texture plane per cart)
    addTexPlane(geo.noren, r, 1.42, 0.5, 0.56, y0 + 1.78, -0.18, { ry: Math.PI / 2 });
    addBox(geo.metal, r, 0.02, 0.02, 1.5, 0.58, y0 + 2.04, -0.18, 0x323a44);
    // stove, pots, bottles, bowls
    addBox(geo.metal, r, 0.62, 0.14, 1.04, 0, y0 + 1.08, 0, 0x22272e);
    addBox(geo.glow, r, 0.56, 0.02, 0.9, 0, y0 + 1.02, 0, 0xff4a2a, { mul: 1.4 });
    for (let i = 0; i < 2; i++) {
      const pz = i ? 0.3 : -0.32;
      addCyl(geo.metal, r, 0.13, 0.11, 0.2, 0.02, y0 + 1.25, pz, 0x8a919b, { open: false, seg: 10 });
      addCyl(geo.metal, r, 0.135, 0.135, 0.03, 0.02, y0 + 1.36, pz, 0x565e69, { seg: 10 });
      addCyl(geo.metal, r, 0.012, 0.012, 0.26, 0.2, y0 + 1.27, pz, 0x6c747e, { rz: 0.4, seg: 5 });
      const p = r.wp(0.02, y0 + 1.42, pz);
      addSteam(p[0], p[1], p[2], i * 0.5 + (variant ? 0.24 : 0));
    }
    // counter dressing: bottles, stacked bowls, condiment trays
    for (let i = 0; i < 5; i++) {
      addCyl(geo.glow, r, 0.026, 0.026, 0.19, -0.32 + (i % 3) * 0.11, y0 + 1.12, -0.74 + ((i / 3) | 0) * 0.12, i % 3 ? 0x7dffb0 : 0xffb43d, { mul: 0.85, seg: 5 });
      addCyl(geo.metal, r, 0.028, 0.028, 0.03, -0.32 + (i % 3) * 0.11, y0 + 1.22, -0.74 + ((i / 3) | 0) * 0.12, 0x9aa3ae, { seg: 5 });
    }
    for (let i = 0; i < 3; i++) {
      addCyl(geo.paint, r, 0.075, 0.075, 0.02, 0.28, y0 + 1.02 + i * 0.022, 0.72, 0xe8dcc0, { seg: 8 });
    }
    addBox(geo.paint, r, 0.2, 0.04, 0.3, 0.36, y0 + 1.02, -0.16, 0x3a2f24);
    // menu board leaning at the end of the counter
    addTexPlane(geo.menu, r, 0.34, 0.5, 0.76, y0 + 1.1, 0.98, { ry: Math.PI / 2, rx: -0.1 });
    addRod(geo.metal, r, 0.76, y0 + 1.36, 1.15, 0.66, y0 + 1.32, 1.32, 0.012, 0x3d444d);
    // red lanterns with caps, plus warm halos
    for (let i = 0; i < 2; i++) {
      const lz = i ? 0.78 : -0.78;
      addRod(geo.metal, r, 0.56, y0 + 2.08, lz, 0.62, y0 + 1.98, lz, 0.01, 0x2b313a);
      addBall(geo.lantern, r, 0.115, 1, 0.62, y0 + 1.84, lz, 0xff5c22, { sy: 1.22, mul: 0.9 });
      addCyl(geo.lantern, r, 0.05, 0.05, 0.035, 0.62, y0 + 1.98, lz, 0x1a0b06, { seg: 7 });
      addCyl(geo.lantern, r, 0.05, 0.05, 0.035, 0.62, y0 + 1.7, lz, 0x1a0b06, { seg: 7 });
      const lp = r.wp(0.72, y0 + 1.84, lz);
      addHalo(haloAmber, lp[0], lp[1], lp[2], 2.2);
    }
    // a small fan clipped to the cart
    addRod(geo.metal, r, -0.44, y0 + 0.99, 0.38, -0.44, y0 + 1.44, 0.38, 0.016, 0x3a414b);
    addRod(geo.metal, r, -0.44, y0 + 0.99, 0.38, -0.62, y0 + 1.5, 0.3, 0.014, 0x3a414b);
    return r;
  }

  // ------------------------------------------------------------------ stools
  function buildStool(x, z, ry, hex = 0x6c4c30) {
    const r = rig(x, z, ry);
    addCyl(geo.wood, r, 0.17, 0.15, 0.05, 0, GY + 0.46, 0, hex, { seg: 9 });
    const legs = 3;
    for (let i = 0; i < legs; i++) {
      const a = (i / legs) * TAU + 0.4;
      addRod(geo.metal, r, Math.sin(a) * 0.05, GY + 0.45, Math.cos(a) * 0.05, Math.sin(a) * 0.14, GY + 0.01, Math.cos(a) * 0.14, 0.014, 0x3b414a);
    }
    addTorus(geo.metal, r, 0.12, 0.008, 0, GY + 0.16, 0, 0x3b414a, { segRad: 2, segTub: 10 });
    return r;
  }

  // ------------------------------------------------------------------ crates & bottles
  function buildCrate(x, z, ry, base, w = 0.52, h = 0.34, d = 0.48, hex = 0x8a6238) {
    const r = rig(x, z, ry);
    const y = GY + base;
    addBox(geo.wood, r, w, 0.035, d, 0, y + 0.018, 0, hex);
    const posts = [[-w / 2 + 0.03, -d / 2 + 0.03], [w / 2 - 0.03, -d / 2 + 0.03], [-w / 2 + 0.03, d / 2 - 0.03], [w / 2 - 0.03, d / 2 - 0.03]];
    for (let i = 0; i < 4; i++) addBox(geo.wood, r, 0.055, h, 0.055, posts[i][0], y + h / 2, posts[i][1], 0x5e4126);
    for (let i = 0; i < 2; i++) {
      const sy = y + 0.09 + i * 0.15;
      addBox(geo.wood, r, w, 0.055, 0.02, 0, sy, -d / 2 + 0.02, hex);
      addBox(geo.wood, r, w, 0.055, 0.02, 0, sy, d / 2 - 0.02, hex);
      addBox(geo.wood, r, 0.02, 0.055, d - 0.05, -w / 2 + 0.02, sy, 0, hex);
      addBox(geo.wood, r, 0.02, 0.055, d - 0.05, w / 2 - 0.02, sy, 0, hex);
    }
    return r;
  }

  function buildBottleCase(x, z, ry, base, hex = 0x21405c) {
    const r = rig(x, z, ry);
    const y = GY + base;
    addBox(geo.paint, r, 0.42, 0.24, 0.32, 0, y + 0.12, 0, hex);
    addBox(geo.paint, r, 0.44, 0.03, 0.34, 0, y + 0.245, 0, hex);
    for (let i = 0; i < 8; i++) {
      const bx = -0.135 + (i % 4) * 0.09;
      const bz = i < 4 ? -0.07 : 0.07;
      addCyl(geo.glow, r, 0.031, 0.031, 0.16, bx, y + 0.34, bz, 0x7dffb0, { mul: 0.6, seg: 5 });
      addCyl(geo.paint, r, 0.031, 0.031, 0.03, bx, y + 0.43, bz, 0x9a6430, { seg: 5 });
    }
    addBox(geo.glow, r, 0.3, 0.04, 0.02, 0, y + 0.16, 0.17, 0xffb43d, { mul: 1.1 });
    return r;
  }

  // ------------------------------------------------------------------ planters / trees
  function buildPlanter(x, z, ry, w = 0.72, kind = 0) {
    const r = rig(x, z, ry);
    const y = GY;
    addBox(geo.paint, r, w, 0.42, w, 0, y + 0.21, 0, 0x373f4a);
    addBox(geo.paint, r, w + 0.05, 0.06, w + 0.05, 0, y + 0.44, 0, 0x4a545f);
    addBox(geo.wood, r, w - 0.09, 0.04, w - 0.09, 0, y + 0.43, 0, 0x1d1912);
    if (kind === 0) {
      addBall(geo.foliage, r, 0.24, 1, 0, y + 0.58, 0, 0x1d4d2e, { sx: 1.2, sy: 0.8, sz: 1.1, mul: 0.85 });
      addBall(geo.foliage, r, 0.16, 0, 0.14, y + 0.68, 0.08, 0x2c6a3c, { sx: 1.1, sy: 0.7, sz: 0.95 });
      addBall(geo.foliage, r, 0.1, 0, -0.16, y + 0.66, -0.1, 0x2a5b38, { sy: 0.8 });
      if (rnd() < 0.55) addBall(geo.foliage, r, 0.07, 0, 0.06, y + 0.74, 0.16, 0xc43a63, { sy: 0.7, mul: 0.9 });
    } else if (kind === 1) {
      // bonsai: gnarled trunk and flat pads
      addRod(geo.wood, r, 0, y + 0.44, 0, 0.06, y + 0.72, -0.04, 0.035, 0x3b2b1c, { seg: 5 });
      addRod(geo.wood, r, 0.06, y + 0.72, -0.04, -0.07, y + 0.86, 0.03, 0.024, 0x3b2b1c, { seg: 5 });
      addRod(geo.wood, r, 0.06, y + 0.72, -0.04, 0.14, y + 0.84, -0.09, 0.02, 0x3b2b1c, { seg: 5 });
      addBall(geo.foliage, r, 0.16, 1, -0.09, y + 0.88, 0.04, 0x1f4a2c, { sx: 1.35, sy: 0.42, sz: 1.1 });
      addBall(geo.foliage, r, 0.13, 1, 0.16, y + 0.86, -0.09, 0x275a34, { sx: 1.2, sy: 0.38, sz: 0.95 });
      addBall(geo.foliage, r, 0.05, 0, 0.13, y + 0.93, -0.07, 0xff5e9e, { sy: 0.7 });
    }
    return r;
  }

  function buildTree(x, z, ry, scale = 1) {
    const r = rig(x, z, ry);
    const y = GY;
    addBox(geo.paint, r, 0.85 * scale, 0.36, 0.85 * scale, 0, y + 0.18, 0, 0x343c46);
    addBox(geo.paint, r, 0.9 * scale, 0.06, 0.9 * scale, 0, y + 0.38, 0, 0x48525d);
    addBox(geo.wood, r, 0.68 * scale, 0.04, 0.68 * scale, 0, y + 0.4, 0, 0x1b1710);
    // trunk with two bends
    addRod(geo.wood, r, 0, y + 0.4, 0, 0.05, y + 1.35 * scale, -0.03, 0.075 * scale, 0x3a2a1b, { seg: 6 });
    addRod(geo.wood, r, 0.05, y + 1.35 * scale, -0.03, -0.1, y + 2.15 * scale, 0.05, 0.05 * scale, 0x3a2a1b, { seg: 5 });
    addRod(geo.wood, r, 0.02, y + 1.44 * scale, 0, 0.42, y + 1.95 * scale, -0.22, 0.038 * scale, 0x332417, { seg: 5 });
    addRod(geo.wood, r, -0.04, y + 1.58 * scale, 0.02, -0.48, y + 1.9 * scale, 0.32, 0.034 * scale, 0x332417, { seg: 5 });
    // canopy blobs
    addBall(geo.foliage, r, 0.58 * scale, 1, -0.14, y + 2.45 * scale, 0.06, 0x1c462b, { sx: 1.15, sy: 0.85, sz: 1.05 });
    addBall(geo.foliage, r, 0.44 * scale, 1, 0.52, y + 2.06 * scale, -0.28, 0x245534, { sx: 1.05, sy: 0.8, sz: 0.95 });
    addBall(geo.foliage, r, 0.4 * scale, 1, -0.52, y + 2.12 * scale, 0.36, 0x1f4c2e, { sx: 0.95, sy: 0.75, sz: 1.05 });
    addBall(geo.foliage, r, 0.3 * scale, 0, 0.18, y + 2.62 * scale, 0.28, 0x2a5f3b, { sx: 1.1, sy: 0.9 });
    // blossom flecks and a string of warm fairy lights
    for (let i = 0; i < 4; i++) {
      addBall(geo.foliage, r, 0.055 * scale, 0, -0.35 + i * 0.19, y + (2.1 + (i % 2) * 0.18) * scale, 0.12 + (i % 3) * 0.12, 0xff5e9e, { sy: 0.8, mul: Zen(i) });
    }
    addBall(geo.glow, r, 0.035, 0, 0.4, y + 1.72 * scale, -0.2, 0xffd28a, { mul: 2.2 });
    addBall(geo.glow, r, 0.032, 0, 0.25, y + 1.92 * scale, 0.05, 0xffd28a, { mul: 2.0 });
    addBall(geo.glow, r, 0.03, 0, -0.32, y + 1.82 * scale, 0.26, 0xffd28a, { mul: 2.1 });
    addHalo(haloWarm, ...r.wp(-0.14, y + 2.4 * scale, 0.06), 1.3);
    return r;
  }

  function Zen(i) {
    return 0.85 + (i % 3) * 0.12;
  }

  // ------------------------------------------------------------------ traffic kit
  function buildCone(x, z, ry = 0) {
    const r = rig(x, z, ry);
    addBox(geo.paint, r, 0.3, 0.035, 0.3, 0, GY + 0.018, 0, 0x35251a);
    addCone(geo.glow, r, 0.145, 0.44, 0, GY + 0.25, 0, 0xe2521f, { mul: 0.95, seg: 7 });
    addCyl(geo.glow, r, 0.09, 0.115, 0.075, 0, GY + 0.28, 0, 0xe8edf2, { seg: 7, mul: 0.9 });
  }

  function buildBarrier(x, z, ry, len = 1.15) {
    const r = rig(x, z, ry);
    // striped plank
    const stripes = 6;
    for (let i = 0; i < stripes; i++) {
      const sxx = -len / 2 + len / stripes * (i + 0.5);
      addBox(geo.paint, r, len / stripes, 0.18, 0.05, sxx, GY + 0.62, 0, i % 2 ? 0x171a20 : 0xe0a328);
    }
    addBox(geo.metal, r, len + 0.06, 0.05, 0.07, 0, GY + 0.72, 0, 0x39404a);
    addBox(geo.metal, r, len + 0.06, 0.05, 0.07, 0, GY + 0.52, 0, 0x39404a);
    // A-frame legs
    for (let i = 0; i < 2; i++) {
      const lx = i ? len / 2 - 0.08 : -len / 2 + 0.08;
      addRod(geo.metal, r, lx, GY + 0.58, 0, lx + 0.16, GY + 0.01, -0.22, 0.016, 0x454d58);
      addRod(geo.metal, r, lx, GY + 0.58, 0, lx - 0.14, GY + 0.01, 0.2, 0.016, 0x454d58);
    }
    // blinking amber beacon
    addBox(geo.metal, r, 0.1, 0.06, 0.1, 0, GY + 0.75, 0, 0x2c3138);
    addCyl(geo.beacon, r, 0.055, 0.05, 0.08, 0, GY + 0.81, 0, 0xffb43d, { seg: 7, mul: 1.9 });
    addBall(geo.beacon, r, 0.06, 0, 0, GY + 0.86, 0, 0xffc65c, { mul: 2.2 });
    return r;
  }

  function buildToolbox(x, z, ry) {
    const r = rig(x, z, ry);
    addBox(geo.paint, r, 0.44, 0.2, 0.24, 0, GY + 0.1, 0, 0x8c2f2c);
    addBox(geo.metal, r, 0.46, 0.04, 0.26, 0, GY + 0.22, 0, 0x3b414a);
    addCyl(geo.metal, r, 0.03, 0.03, 0.28, 0.14, GY + 0.26, 0, 0x6d757f, { rz: Math.PI / 2, seg: 5 });
    return r;
  }

  // ------------------------------------------------------------------ newspaper boxes / bins
  function buildNewsBox(x, z, ry, variant) {
    const r = rig(x, z, ry);
    const y = GY;
    addBox(geo.metal, r, 0.18, 0.08, 0.22, 0, y + 0.04, 0, 0x3c434d);
    addBox(geo.paint, r, 0.48, 0.92, 0.42, 0, y + 0.56, 0, variant ? 0x402838 : 0x233340);
    addBox(geo.paint, r, 0.5, 0.06, 0.44, 0, y + 1.04, 0, variant ? 0x1d121a : 0x151c26);
    addBox(geo.metal, r, 0.04, 0.05, 0.34, 0.25, y + 0.82, 0, 0x69717c);
    addBox(geo.glow, r, 0.02, 0.16, 0.03, 0.245, y + 0.62, 0.15, variant ? 0xff2e88 : 0x22e6ff, { mul: 1.4 });
    addTexPlane(variant ? geo.newsB : geo.newsA, r, 0.36, 0.5, 0.245, y + 0.74, 0, { ry: Math.PI / 2 });
    addBox(geo.glow, r, 0.06, 0.012, 0.05, 0.245, y + 0.36, 0.08, 0xffd27a, { mul: 1.3 });
    addBox(geo.metal, r, 0.02, 0.18, 0.3, 0.245, y + 0.22, 0, 0x545c66);
  }

  function buildBin(x, z, ry, variant) {
    const r = rig(x, z, ry);
    const y = GY;
    addCyl(geo.paint, r, 0.32, 0.29, 0.82, 0, y + 0.42, 0, variant ? 0x1f3b46 : 0x2a313b, { seg: 10 });
    addTorus(geo.metal, r, 0.31, 0.022, 0, y + 0.83, 0, 0x59616c, { segRad: 3, segTub: 12 });
    addBall(geo.paint, r, 0.3, 1, 0, y + 0.86, 0, variant ? 0x2a4d59 : 0x343c47, { sy: 0.4, detail: 1 });
    addBox(geo.paint, r, 0.24, 0.05, 0.16, 0, y + 0.98, 0, 0x151a21);
    addBox(geo.glow, r, 0.18, 0.02, 0.12, 0, y + 0.995, 0, variant ? 0x7dffb0 : 0xffb43d, { mul: 1.6 });
    addBox(geo.card, r, 0.34, 0.42, 0.34, 0.5, y + 0.23, 0.22, 0x8e8774, { ry: 0.6, rx: 0.06 });
    addBox(geo.glow, r, 0.02, 0.3, 0.03, 0.325, y + 0.5, 0.14, variant ? 0x7dffb0 : 0xffb43d, { mul: 1.2 });
  }

  // ------------------------------------------------------------------ umbrella stand / shelter
  function buildUmbrellaStand(x, z, ry) {
    const r = rig(x, z, ry);
    const y = GY;
    addCyl(geo.metal, r, 0.3, 0.28, 0.52, 0, y + 0.26, 0, 0x2f363f, { seg: 12 });
    addCyl(geo.metal, r, 0.31, 0.31, 0.04, 0, y + 0.53, 0, 0x4b535e, { seg: 12 });
    addCyl(geo.paint, r, 0.26, 0.26, 0.02, 0, y + 0.05, 0, 0x171b21, { seg: 12 });
    addBox(geo.glow, r, 0.22, 0.1, 0.02, 0, y + 0.42, 0.3, 0x9fe9ff, { mul: 1.2 });
    // leaning closed umbrellas
    const cols = [0xff2e88, 0x1e3b58, 0xc9c2b2, 0x7dffb0, 0x8d4bff];
    for (let i = 0; i < 5; i++) {
      const a = i * 1.4 + 0.3;
      const bx = Math.sin(a) * 0.14;
      const bz = Math.cos(a) * 0.14;
      const tx = Math.sin(a) * 0.3;
      const tz = Math.cos(a) * 0.3;
      addRod(geo.metal, r, bx, y + 0.06, bz, bx * 1.6 + tx * 0.35, y + 1.05, bz * 1.6 + tz * 0.35, 0.013, 0x9aa2ac);
      addCyl(geo.paint, r, 0.035, 0.085, 0.6, bx * 1.35 + tx * 0.24, y + 0.82, bz * 1.35 + tz * 0.24, cols[i], { rx: tx * 0.2, rz: -tz * 0.2, seg: 6 });
      addTorus(geo.rubber, r, 0.06, 0.014, bx * 1.6 + tx * 0.35, y + 1.06, bz * 1.6 + tz * 0.35, 0x1a1c22, { arc: Math.PI, rx: 0.3, segRad: 3, segTub: 6 });
    }
    return r;
  }

  function buildShelter(x, z, ry) {
    const r = rig(x, z, ry);
    const y = GY;
    // lean-to cardboard: back low against the wall, front propped on a crate
    addBox(geo.card, r, 1.65, 0.05, 2.5, -0.15, y + 1.24, 0, 0x8d6f4b, { rz: -0.22 });
    addBox(geo.paint, r, 1.78, 0.04, 2.6, -0.18, y + 1.32, 0.03, 0x17324f, { rz: -0.22 });
    addBox(geo.card, r, 0.05, 1.1, 2.3, -0.95, y + 0.55, 0, 0x7c5c3d, { ry: 0.02 });
    addBox(geo.card, r, 1.6, 0.85, 0.05, -0.05, y + 0.55, -1.2, 0x8a6a46, { rz: 0.12 });
    addBox(geo.card, r, 1.45, 0.95, 0.05, 0.01, y + 0.53, 1.16, 0x95744e, { rz: 0.1 });
    // crate props and bedding
    buildCrate(x + 0.15, z - 1.0, ry, 0.0, 0.5, 0.34, 0.44, 0x967343);
    addBox(geo.card, r, 1.1, 0.13, 1.5, 0.1, y + 0.24, 0.02, 0x4a4e56, { ry: 0.06 });
    addBox(geo.card, r, 0.45, 0.16, 0.7, 0.25, y + 0.32, 0.28, 0x7a5a35);
    addBox(geo.paint, r, 1.6, 0.06, 0.08, 0, y + 0.55, -1.22, 0x2c333d);
    // interior lantern
    addBox(geo.glow, r, 0.1, 0.16, 0.1, -0.35, y + 0.5, -0.5, 0xffbd6e, { mul: 1.7 });
    addHalo(haloWarm, ...r.wp(-0.35, y + 0.58, -0.5), 1.6);
    // a loose bicycle wheel leaning at the opening
    addTorus(geo.rubber, r, 0.3, 0.032, 0.85, y + 0.32, 0.85, 0x101318, { ry: 1.3, rx: 0.14, segRad: 4, segTub: 12 });
    addTorus(geo.metal, r, 0.24, 0.01, 0.85, y + 0.32, 0.85, 0x59616c, { ry: 1.3, rx: 0.14, segRad: 2, segTub: 12 });
    addBox(geo.paint, r, 0.35, 0.02, 0.7, -0.6, y + 1.14, 0.9, 0x2b4d6b, { rz: 0.15 });
    return r;
  }

  // ------------------------------------------------------------------ shrine
  function buildShrine(x, z, ry) {
    const r = rig(x, z, ry);
    const y = GY;
    const red = 0xb63a2e;
    // stone base
    addBox(geo.paint, r, 1.4, 0.12, 1.9, -0.35, y + 0.06, 0, 0x3c434d);
    // torii pillars, beams
    addCyl(geo.paint, r, 0.075, 0.09, 1.5, 0.05, y + 0.78, -0.58, red, { seg: 8 });
    addCyl(geo.paint, r, 0.075, 0.09, 1.5, 0.05, y + 0.78, 0.58, red, { seg: 8 });
    addBox(geo.paint, r, 0.13, 0.12, 1.62, 0.03, y + 1.5, 0, red);
    addBox(geo.paint, r, 0.15, 0.14, 1.85, 0.03, y + 1.62, 0, 0x1a1210);
    addBox(geo.paint, r, 0.18, 0.09, 1.1, 0.03, y + 1.28, 0, red);
    // upturned ends of the kasagi
    addBox(geo.paint, r, 0.24, 0.13, 0.34, 0.03, y + 1.68, -0.94, 0x1a1210, { ry: -0.32 });
    addBox(geo.paint, r, 0.24, 0.13, 0.34, 0.03, y + 1.68, 0.94, 0x1a1210, { ry: 0.32 });
    addTexPlane(geo.plaque, r, 0.2, 0.26, 0.14, y + 1.32, 0, { ry: Math.PI / 2 });
    // hanging shimenawa rope
    addCyl(geo.card, r, 0.02, 0.02, 1.0, 0.02, y + 1.2, 0, 0xd7cba6, { rx: Math.PI / 2, seg: 6 });
    addBall(geo.card, r, 0.05, 0, 0.02, y + 1.12, -0.3, 0xe8dcc0, { sy: 1.4 });
    addBall(geo.card, r, 0.04, 0, 0.02, y + 1.1, 0.25, 0xe8dcc0, { sy: 1.5 });
    // shrine body
    addBox(geo.wood, r, 0.72, 0.14, 0.94, -0.72, y + 0.19, 0, 0x4f3a24);
    addBox(geo.wood, r, 0.66, 0.6, 0.86, -0.72, y + 0.52, 0, 0x5c4229);
    addBox(geo.paint, r, 0.56, 0.44, 0.04, -0.72, y + 0.5, 0.44, 0x2e2118);
    addBox(geo.glow, r, 0.34, 0.03, 0.02, -0.72, y + 0.56, 0.47, 0xffd28a, { mul: 1.2 });
    // hipped roof with two sloping slabs
    addBox(geo.paint, r, 0.88, 0.06, 1.02, -0.72, y + 0.88, 0, 0x231a15);
    addBox(geo.paint, r, 0.5, 0.05, 0.98, -0.92, y + 0.98, 0, 0x2c2018, { rz: 0.5 });
    addBox(geo.paint, r, 0.5, 0.05, 0.98, -0.52, y + 0.98, 0, 0x2c2018, { rz: -0.5 });
    addBox(geo.paint, r, 0.14, 0.08, 1.04, -0.72, y + 1.1, 0, 0x161111);
    addCyl(geo.paint, r, 0.03, 0.03, 0.28, -0.72, y + 0.92, 0, 0x3a2b1d, { rz: Math.PI / 2, seg: 5 });
    // offering box and sake
    addBox(geo.wood, r, 0.36, 0.24, 0.44, -0.35, y + 0.15, 0.78, 0x46331f);
    for (let i = 0; i < 4; i++) addBox(geo.paint, r, 0.3, 0.03, 0.03, -0.35, y + 0.27 - i * 0.055, 0.78, 0x231a12);
    addBox(geo.glow, r, 0.08, 0.05, 0.08, -0.12, y + 0.3, 1.18, 0xffd28a, { mul: 1.3 });
    // stone lanterns flanking the gate
    for (let i = 0; i < 2; i++) {
      const lz = i ? 0.86 : -0.86;
      addCyl(geo.paint, r, 0.12, 0.15, 0.18, 0.02, y + 0.09, lz, 0x4b525c, { seg: 6 });
      addCyl(geo.paint, r, 0.06, 0.07, 0.42, 0.02, y + 0.38, lz, 0x4b525c, { seg: 6 });
      addBox(geo.paint, r, 0.22, 0.18, 0.22, 0.02, y + 0.66, lz, 0x535a64);
      addBox(geo.glow, r, 0.13, 0.1, 0.13, 0.02, y + 0.66, lz, 0xffc46c, { mul: 1.5 });
      addCone(geo.paint, r, 0.2, 0.16, 0.02, y + 0.83, lz, 0x4b525c, { seg: 6 });
      addHalo(haloWarm, ...r.wp(0.02, y + 0.66, lz), 2.0);
    }
    // ema rack
    addBox(geo.wood, r, 0.06, 0.06, 0.72, -0.18, y + 0.85, 0.35, 0x4f3a24);
    addBox(geo.wood, r, 0.06, 0.5, 0.06, -0.18, y + 0.65, 0.02, 0x4f3a24);
    addBox(geo.wood, r, 0.06, 0.5, 0.06, -0.18, y + 0.65, 0.68, 0x4f3a24);
    addTexPlane(geo.ema, r, 0.72, 0.54, -0.11, y + 0.66, 0.35, { ry: Math.PI / 2, rx: -0.06 });
    return r;
  }

  // ------------------------------------------------------------------ maneki-neko + cat toy
  let pawPivot = null;
  function buildManeki(x, z, ry) {
    const r = rig(x, z, ry);
    const y = GY;
    buildCrate(x, z, ry, 0, 0.5, 0.34, 0.46, 0x9a7444);
    addBox(geo.paint, r, 0.44, 0.05, 0.4, 0, y + 0.37, 0, 0x5b3a24);
    // body + head
    addBall(geo.paint, r, 0.18, 1, 0, y + 0.53, 0, 0xeee4cf, { sx: 1, sy: 1.1, sz: 0.9 });
    addBall(geo.paint, r, 0.155, 1, 0, y + 0.74, 0.01, 0xf2ead9, { sx: 1.05, sy: 0.95, sz: 0.98 });
    // ears
    addCone(geo.paint, r, 0.055, 0.1, -0.09, y + 0.86, 0.01, 0xf2ead9, { seg: 4, rz: 0.18 });
    addCone(geo.paint, r, 0.055, 0.1, 0.09, y + 0.86, 0.01, 0xf2ead9, { seg: 4, rz: -0.18 });
    // face: eyes glow, nose, collar
    addBox(geo.glow, r, 0.028, 0.026, 0.02, -0.055, y + 0.78, 0.15, 0xffe26a, { mul: 1.6 });
    addBox(geo.glow, r, 0.028, 0.026, 0.02, 0.055, y + 0.78, 0.15, 0xffe26a, { mul: 1.6 });
    addBall(geo.paint, r, 0.018, 0, 0, y + 0.75, 0.155, 0xd4896f, { sz: 0.8 });
    addTorus(geo.glow, r, 0.105, 0.014, 0, y + 0.63, 0, 0xff2e88, { rx: Math.PI / 2, segRad: 2, segTub: 10, mul: 1.2 });
    addBox(geo.glow, r, 0.06, 0.05, 0.02, 0, y + 0.55, 0.155, 0xffb43d, { mul: 1.3 });
    // raised paw on a pivot, waving
    const py = y + 0.72;
    const pivot = new THREE.Group();
    const pmat = new THREE.MeshStandardMaterial({ color: 0xeee4cf, roughness: 0.72, metalness: 0.0 });
    const pawGeo = new THREE.BoxGeometry(0.055, 0.16, 0.06);
    pawGeo.translate(0, 0.08, 0);
    const paw = new THREE.Mesh(pawGeo, pmat);
    pivot.add(paw);
    const wp = r.wp(0.145, py + 0.12, 0.075);
    pivot.position.set(wp[0], wp[1], wp[2]);
    pivot.rotation.z = -0.4;
    group.add(pivot);
    pawPivot = pivot;
    addHalo(haloWarm, ...r.wp(0, y + 0.7, 0.2), 1.2);
  }

  let toyPivot = null;
  function buildCatToy(x, y, z) {
    const pivot = new THREE.Group();
    // string + dangling fish charm
    const parts = [];
    const s = new THREE.CylinderGeometry(0.003, 0.003, 0.34, 4);
    s.translate(0, -0.17, 0);
    parts.push(s);
    const body = new THREE.BoxGeometry(0.09, 0.035, 0.05);
    body.rotateZ(0.5);
    body.translate(0, -0.36, 0);
    parts.push(body);
    const tail = new THREE.BoxGeometry(0.055, 0.02, 0.055);
    tail.rotateZ(-0.6);
    tail.translate(0.05, -0.4, 0);
    parts.push(tail);
    const eye = new THREE.SphereGeometry(0.008, 4, 3);
    eye.translate(-0.03, -0.36, 0.03);
    parts.push(eye);
    const flats = parts.map(flat);
    const merged = mergeGeometries(flats, false);
    for (let i = 0; i < flats.length; i++) flats[i].dispose();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.12 });
    // tint merged manually: charm orange, string dark
    const n = merged.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const isString = merged.attributes.position.getY(i) > -0.2;
      arr[i * 3] = isString ? 0.02 : 0.95;
      arr[i * 3 + 1] = isString ? 0.02 : 0.32;
      arr[i * 3 + 2] = isString ? 0.03 : 0.06;
    }
    merged.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    const mesh = new THREE.Mesh(merged, mat);
    pivot.add(mesh);
    pivot.position.set(x, y, z);
    group.add(pivot);
    toyPivot = pivot;
  }

  // ------------------------------------------------------------------ arcade
  let screenMaterial = null;
  let reelMaterial = null;
  let slotHalo = null;
  function buildArcadeReal(x, z, ry) {
    const r = rig(x, z, ry);
    const y = GY;
    addBox(geo.paint, r, 0.42, 0.02, 0.62, 0, y + 0.02, 0, 0x1a1d24);
    addBox(geo.paint, r, 0.62, 1.7, 0.66, 0, y + 0.87, 0, 0x191d27);
    addBox(geo.paint, r, 0.66, 0.24, 0.7, 0, y + 1.62, 0, 0x0e1118);
    addBox(geo.paint, r, 0.5, 0.14, 0.6, 0, y + 1.5, 0, 0x262232, { rx: 0.2 });
    addTexPlane(geo.marquee, r, 0.54, 0.16, 0.345, y + 1.53, 0, { ry: Math.PI / 2, rx: 0.16 });
    // screen
    addBox(geo.paint, r, 0.03, 0.5, 0.54, 0.3, y + 1.15, 0, 0x080a0e);
    const scr = new THREE.PlaneGeometry(0.46, 0.36);
    r.pose(scr, 0.325, y + 1.18, 0, 0, Math.PI / 2, 0);
    const screenMesh = new THREE.Mesh(scr, matScreen);
    screenMesh.matrixAutoUpdate = false;
    screenMesh.updateMatrix();
    group.add(screenMesh);
    screenMaterial = matScreen;
    // control panel, buttons, marquee glow, coin slot
    addBox(geo.paint, r, 0.42, 0.12, 0.6, 0.12, y + 0.9, 0, 0x252a34, { rx: 0.34 });
    addCyl(geo.glow, r, 0.023, 0.023, 0.03, 0.35, y + 0.96, -0.14, 0x22e6ff, { rx: 0.34, seg: 6, mul: 1.8 });
    addCyl(geo.glow, r, 0.023, 0.023, 0.03, 0.36, y + 0.94, 0.02, 0xff2e88, { rx: 0.34, seg: 6, mul: 1.6 });
    addCyl(geo.glow, r, 0.023, 0.023, 0.03, 0.34, y + 0.93, 0.18, 0xffb43d, { rx: 0.34, seg: 6, mul: 1.7 });
    addBox(geo.glow, r, 0.02, 0.05, 0.16, 0.325, y + 0.62, 0, 0x22e6ff, { mul: 1.2 });
    addBox(geo.glow, r, 0.02, 0.5, 0.03, 0.32, y + 0.84, -0.33, 0xff2e88, { mul: 1.5 });
    addBox(geo.glow, r, 0.02, 0.5, 0.03, 0.32, y + 0.84, 0.33, 0x8d4bff, { mul: 1.4 });
    addHalo(haloCyan, ...r.wp(0.4, y + 1.18, 0), 2.4);
    addHalo(haloMagenta, ...r.wp(0.3, y + 1.6, 0), 2.0);
    // player stool
    buildStool(x - 0.88, z, ry, 0x3d3145);
    return r;
  }

  function buildSlot(x, z, ry) {
    const r = rig(x, z, ry);
    const y = GY;
    addBox(geo.paint, r, 0.44, 0.02, 0.5, 0, y + 0.02, 0, 0x181a20);
    addBox(geo.paint, r, 0.52, 1.46, 0.46, 0, y + 0.76, 0, 0x3a1a26);
    addBox(geo.paint, r, 0.56, 0.22, 0.5, 0, y + 1.56, 0, 0x1a0d12);
    addTexPlane(geo.marquee, r, 0.48, 0.13, 0.295, y + 1.6, 0, { ry: Math.PI / 2 });
    addBox(geo.paint, r, 0.04, 0.5, 0.34, 0.25, y + 1.05, 0, 0x120a0e);
    // reels merged into one plane
    for (let i = 0; i < 3; i++) {
      const g = new THREE.PlaneGeometry(0.13, 0.24);
      r.pose(g, 0.275, y + 1.12, -0.14 + i * 0.14, 0, Math.PI / 2, 0);
      // reuse merged mesh list
      if (!geo.__reels) geo.__reels = [];
      geo.__reels.push(g);
    }
    reelMaterial = matReel;
    addBox(geo.glow, r, 0.02, 0.06, 0.3, 0.28, y + 0.86, 0, 0xffb43d, { mul: 1.2 });
    addBox(geo.glow, r, 0.06, 0.04, 0.08, 0.27, y + 0.76, 0.12, 0xffd27a, { mul: 1.4 });
    addBox(geo.paint, r, 0.2, 0.14, 0.3, 0.28, y + 0.34, 0.02, 0x241016);
    addBox(geo.glow, r, 0.16, 0.02, 0.2, 0.36, y + 0.83, 0, 0x22e6ff, { mul: 1.3 });
    slotHalo = addHalo(haloMagenta, ...r.wp(0.3, y + 1.1, 0), 2.0);
    return r;
  }

  // ------------------------------------------------------------------ street-cleaning robot
  let robot = null;
  let robotBrushL = null;
  let robotBrushR = null;
  function buildRobot() {
    const paint = [];
    const metal = [];
    const rubber = [];
    const leds = [];
    const blink = [];
    const y = 0;
    // skirt, chassis, lid
    addBox(paint, rig(0, 0, 0), 0.98, 0.3, 1.15, 0, y + 0.22, 0, 0xe9eef2);
    addBox(paint, rig(0, 0, 0), 1.02, 0.1, 1.2, 0, y + 0.38, 0, 0x223340);
    addBox(paint, rig(0, 0, 0), 0.9, 0.5, 0.95, 0, y + 0.62, 0.02, 0xdde5eb);
    addBox(paint, rig(0, 0, 0), 0.72, 0.12, 0.76, 0, y + 0.91, 0.03, 0x2a3a47);
    addBox(paint, rig(0, 0, 0), 0.5, 0.08, 0.5, 0, y + 1.0, 0.03, 0xc9d3da);
    // sensor bubble
    addBall(paint, rig(0, 0, 0), 0.2, 1, 0, y + 1.0, -0.18, 0x24323c, { sy: 0.55 });
    // sensor mast + antenna
    addCyl(metal, rig(0, 0, 0), 0.022, 0.028, 0.3, 0, y + 1.15, 0.12, 0x5c6570, { seg: 6 });
    addBox(metal, rig(0, 0, 0), 0.16, 0.08, 0.1, 0, y + 1.31, 0.1, 0x1a222a);
    addRod(metal, rig(0, 0, 0), 0.06, y + 1.32, 0.1, 0.14, y + 1.5, 0.08, 0.008, 0x3c444e);
    addBall(leds, rig(0, 0, 0), 0.03, 0, 0, y + 1.34, 0.05, 0xffd27a, { mul: 2.2 });
    // hazard beacon on the lid
    addCyl(paint, rig(0, 0, 0), 0.075, 0.09, 0.08, 0, y + 1.07, -0.2, 0x2a2f36, { seg: 7 });
    addBall(blink, rig(0, 0, 0), 0.075, 1, 0, y + 1.16, -0.2, 0xffb43d, { sy: 1.15, mul: 1.8 });
    // front bumper and headlight bars
    addBox(metal, rig(0, 0, 0), 0.92, 0.08, 0.08, 0, y + 0.35, -0.62, 0x38424c);
    addBox(leds, rig(0, 0, 0), 0.18, 0.055, 0.02, -0.28, y + 0.44, -0.63, 0xfff0c8, { mul: 2.4 });
    addBox(leds, rig(0, 0, 0), 0.18, 0.055, 0.02, 0.28, y + 0.44, -0.63, 0xfff0c8, { mul: 2.4 });
    // side light strips and status pips
    addBox(leds, rig(0, 0, 0), 0.02, 0.06, 0.62, -0.48, y + 0.6, 0.04, 0x22e6ff, { mul: 1.8 });
    addBox(leds, rig(0, 0, 0), 0.02, 0.06, 0.62, 0.48, y + 0.6, 0.04, 0x22e6ff, { mul: 1.8 });
    addBox(leds, rig(0, 0, 0), 0.3, 0.02, 0.02, 0, y + 0.79, -0.48, 0x7dffb0, { mul: 2.2 });
    // vacuum hose loop at the back
    addTorus(metal, rig(0, 0, 0), 0.16, 0.045, 0, y + 0.72, 0.52, 0x2c363f, { rx: Math.PI / 2, arc: Math.PI * 1.35, segRad: 3, segTub: 8 });
    // wheels
    for (let i = 0; i < 2; i++) {
      addCyl(rubber, rig(0, 0, 0), 0.13, 0.13, 0.08, i ? 0.46 : -0.46, y + 0.13, 0.34, 0x15181d, { rz: Math.PI / 2, seg: 8 });
      addCyl(rubber, rig(0, 0, 0), 0.13, 0.13, 0.08, i ? 0.46 : -0.46, y + 0.13, -0.34, 0x15181d, { rz: Math.PI / 2, seg: 8 });
    }

    robot = new THREE.Group();
    // The sweeper runs on the road surface, close to the right curb.
    robot.position.set(6.95, 0, 12);
    const addRobotMesh = (list, mat, name) => {
      const merged = mergeGeometries(list, false);
      for (let i = 0; i < list.length; i++) list[i].dispose();
      merged.computeBoundingSphere();
      const m = new THREE.Mesh(merged, mat);
      m.name = name;
      m.matrixAutoUpdate = false;
      robot.add(m);
      return m;
    };
    addRobotMesh(paint, matPaint, 'robot_body');
    addRobotMesh(metal, matMetal, 'robot_metal');
    addRobotMesh(rubber, matRubber, 'robot_wheels');
    addRobotMesh(leds, matRobotLed, 'robot_leds');
    addRobotMesh(blink, matBeacon, 'robot_beacon');

    // brush discs (shared geometry, spun in update)
    const brushParts = [];
    const disc = new THREE.CylinderGeometry(0.17, 0.17, 0.05, 10);
    brushParts.push(disc);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      const tuft = new THREE.BoxGeometry(0.035, 0.03, 0.11);
      tuft.translate(0.14 * Math.sin(a), -0.02, 0.14 * Math.cos(a));
      tuft.rotateY(-a);
      brushParts.push(tuft);
    }
    const brushFlats = brushParts.map(flat);
    const brushGeo = mergeGeometries(brushFlats, false);
    for (let i = 0; i < brushFlats.length; i++) brushFlats[i].dispose();
    const brushMat = new THREE.MeshStandardMaterial({ color: 0x27392f, roughness: 0.88, metalness: 0.1 });
    robotBrushL = new THREE.Mesh(brushGeo, brushMat);
    robotBrushL.position.set(-0.33, 0.1, -0.58);
    robotBrushR = new THREE.Mesh(brushGeo, brushMat);
    robotBrushR.position.set(0.33, 0.1, -0.58);
    robot.add(robotBrushL, robotBrushR);

    group.add(robot);
    // headlight halos ride with the robot
    const sprA = new THREE.Sprite(haloCyan);
    sprA.scale.set(1.2, 1.2, 1);
    sprA.position.set(-0.28, 0.44, -0.66);
    const sprB = new THREE.Sprite(haloCyan);
    sprB.scale.set(1.2, 1.2, 1);
    sprB.position.set(0.28, 0.44, -0.66);
    robot.add(sprA, sprB);
    const beaconSpr = new THREE.Sprite(haloWarm);
    beaconSpr.scale.set(0.9, 0.9, 1);
    beaconSpr.position.set(0, 1.24, -0.2);
    robot.add(beaconSpr);
  }

  // ------------------------------------------------------------------ fan
  let fanBlades = null;
  function buildFan(x, z, ry) {
    const r = rig(x, z, ry);
    const y = GY;
    addCyl(geo.metal, r, 0.2, 0.22, 0.06, 0, y + 0.03, 0, 0x353c45, { seg: 10 });
    addCyl(geo.metal, r, 0.025, 0.03, 1.05, 0, y + 0.55, 0, 0x515a64, { seg: 6 });
    addBall(geo.metal, r, 0.15, 1, 0, y + 1.08, 0.02, 0x2b323a, { sy: 0.9 });
    // cage facing local +X
    addTorus(geo.metal, r, 0.24, 0.012, 0.28, y + 1.14, 0, 0x7b8590, { ry: Math.PI / 2, segRad: 2, segTub: 16 });
    addTorus(geo.metal, r, 0.17, 0.009, 0.3, y + 1.14, 0, 0x7b8590, { ry: Math.PI / 2, segRad: 2, segTub: 14 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      addRod(geo.metal, r, 0.3, y + 1.14 + 0.1 * Math.sin(a), 0.1 * Math.cos(a), 0.3, y + 1.14 + 0.24 * Math.sin(a), 0.24 * Math.cos(a), 0.006, 0x6d7781);
    }
    // spinning blade mesh: blades sweep in the plane normal to local X
    const blades = [];
    for (let i = 0; i < 3; i++) {
      const b = new THREE.BoxGeometry(0.02, 0.19, 0.09);
      b.translate(0, 0.1, 0);
      b.rotateX((i / 3) * TAU);
      blades.push(b);
    }
    const bladeFlats = blades.map(flat);
    const bg = mergeGeometries(bladeFlats, false);
    for (let i = 0; i < bladeFlats.length; i++) bladeFlats[i].dispose();
    fanBlades = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ color: 0x9aa4ae, roughness: 0.3, metalness: 0.72 }));
    const p = r.wp(0.3, y + 1.14, 0);
    fanBlades.position.set(p[0], p[1], p[2]);
    group.add(fanBlades);
  }

  // ================================================================== placement

  const ryR = Math.PI; // right side: local +X faces the street
  const ryL = 0; // left side: local +X faces the street

  // ---- right side (x > 0)
  buildRack(10.85, 20.3, ryR, 4);
  buildBike(10.8, 19.45, ryR + 0.16, 0x2f6f7c, { mode: 'city' });
  buildBike(10.7, 20.55, ryR - 0.12, 0xa8323e);
  buildBike(10.95, 21.75, ryR + 0.3, 0xb8bcc2);
  buildBike(10.75, 13.9, ryR + 0.42, 0x6b3b1f);
  buildScooter(10.75, 10.4, ryR + 0.18);

  buildYatai(9.35, 2.8, ryR, 0);
  buildStool(8.55, 2.0, ryR + 0.1);
  buildStool(8.6, 3.6, ryR - 0.2);
  buildStool(8.35, 3.3, ryR + 0.6);
  buildFan(10.25, 4.9, ryR + 0.5);

  buildCrate(11.05, -4.9, ryR + 0.08, 0.0);
  buildCrate(11.15, -4.85, ryR - 0.28, 0.36);
  buildCrate(10.55, -5.2, ryR + 0.2, 0.0, 0.48, 0.3, 0.44, 0x8a6238);
  buildBottleCase(11.05, -3.9, ryR - 0.1, 0.0, 0x24405a);
  buildBottleCase(10.25, -3.7, ryR + 0.4, 0.0, 0x5a2230);
  buildBottleCase(11.05, -3.9, ryR - 0.1, 0.26, 0x24405a);
  buildManeki(10.15, -7.4, ryR + 0.2);

  buildArcadeReal(11.42, -12.4, ryR);
  buildSlot(11.35, -11.35, ryR);

  buildPlanter(8.35, -19.6, ryR + 0.1, 0.72, 0);
  buildPlanter(8.4, -22.4, ryR - 0.14, 0.7, 0);
  buildTree(10.65, -31.0, ryR + 0.42, 0.9);

  buildBarrier(8.9, -42.6, ryR + 0.02);
  buildBarrier(8.85, -44.1, ryR - 0.03);
  buildCone(7.95, -41.4);
  buildCone(8.25, -43.3);
  buildCone(8.35, -45.2);
  buildCone(8.1, -46.8);
  buildToolbox(9.8, -45.6, ryR + 0.24);

  buildBin(9.05, -52.4, ryR, 0);
  buildBin(11.1, -53.6, ryR + 0.22, 1);

  buildNewsBox(8.4, -64.4, ryR, 0);
  buildNewsBox(8.38, -65.6, ryR + 0.04, 1);

  buildShelter(11.0, -77.0, ryR);
  buildUmbrellaStand(11.25, -96.0, ryR + 0.14);
  buildBike(10.55, -87.2, ryR - 0.22, 0x1f4b6b, { mode: 'delivery' });
  buildPlanter(10.8, -106.5, ryR - 0.2, 0.78, 1);

  // ---- left side (x < 0)
  buildRack(-10.8, 18.4, ryL, 3, 0x47525f);
  buildBike(-10.7, 17.6, ryL - 0.12, 0xb8bcc2);
  buildBike(-10.95, 18.7, ryL + 0.22, 0x2f6f7c);
  buildBike(-10.65, 19.8, ryL - 0.35, 0x8a2f3f);
  buildBike(-10.85, -45.0, ryL + 0.1, 0x3d3f66);
  buildBike(-10.0, -44.2, ryL - 0.3, 0x9a6a2a);
  buildBike(-10.35, 11.2, ryL + 0.26, 0x7a3fa0);
  buildCrate(-10.9, 8.8, ryL - 0.08, 0.0, 0.5, 0.34, 0.46, 0x9a7444);
  buildCrate(-10.8, 8.85, ryL + 0.2, 0.36, 0.44, 0.28, 0.4, 0x7d5c35);

  buildYatai(-9.3, -1.2, ryL, 1);
  buildStool(-8.5, -1.9, ryL - 0.2);
  buildStool(-8.55, -0.4, ryL + 0.4);
  buildStool(-8.94, -0.45, ryL + 0.1);
  buildCatToy(-8.82, GY + 2.08, -0.9);

  buildCrate(-11.0, -7.3, ryL - 0.12, 0.0);
  buildCrate(-11.05, -7.3, ryL + 0.16, 0.36);
  buildBottleCase(-10.45, -7.6, ryL + 0.26, 0.0, 0x3a2a4a);

  buildShrine(-10.65, -15.6, ryL);

  buildPlanter(-8.4, -26.6, ryL - 0.12, 0.74, 0);
  buildPlanter(-8.35, -29.2, ryL + 0.16, 0.68, 1);
  buildTree(-10.7, -34.4, ryL - 0.45, 0.8);

  buildBarrier(-8.3, -57.4, ryL + 0.06);
  buildCone(-7.95, -58.6);
  buildCone(-8.2, -56.0);
  buildToolbox(-9.4, -59.4, ryL - 0.2);

  buildNewsBox(-8.38, -67.6, ryL, 0);
  buildNewsBox(-8.4, -68.7, ryL - 0.05, 1);

  buildBin(-9.05, -75.2, ryL + 0.3, 1);
  buildShelter(-11.0, -89.0, ryL);
  buildUmbrellaStand(-11.2, -103.2, ryL - 0.1);
  buildBike(-10.4, -111.4, ryL + 0.18, 0x2a3f6b);

  buildRobot();

  // ------------------------------------------------------------------ merge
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

  addMesh('props_paint', geo.paint, matPaint);
  addMesh('props_metal', geo.metal, matMetal);
  addMesh('props_rubber', geo.rubber, matRubber);
  addMesh('props_wood', geo.wood, matWood);
  addMesh('props_foliage', geo.foliage, matFoliage);
  addMesh('props_card', geo.card, matCard);
  addMesh('props_glow', geo.glow, matGlow);
  addMesh('props_lanterns', geo.lantern, matLantern);
  addMesh('props_beacons', geo.beacon, matBeacon);
  addMesh('props_noren', geo.noren, matNoren);
  addMesh('props_menu', geo.menu, matMenu);
  addMesh('props_news_a', geo.newsA, matNewsA);
  addMesh('props_news_b', geo.newsB, matNewsB);
  addMesh('props_marquee', geo.marquee, matMarquee);
  addMesh('props_ema', geo.ema, matEma);
  addMesh('props_plaque', geo.plaque, matPlaque);
  if (geo.__reels) addMesh('props_reels', geo.__reels, matReel);

  // ------------------------------------------------------------------ update
  function update(t) {
    // steam drifting off the pots
    for (let i = 0; i < steamPuffs.length; i++) {
      const p = steamPuffs[i];
      const u = (t * p.speed + p.phase) % 1;
      p.s.position.set(p.x + Math.sin(t * 0.8 + p.phase * 9) * 0.07, p.y + u * 0.55, p.z + Math.cos(t * 0.6 + p.phase * 7) * 0.06);
      const s = p.size * (0.5 + u * 1.1);
      p.s.scale.set(s, s, 1);
      p.s.material.opacity = Math.sin(u * Math.PI) * 0.32;
    }
    // lantern flicker shared by every paper lantern
    const flick = Math.sin(t * 6.7) * 0.1 + Math.sin(t * 17.3 + 1.3) * 0.07;
    matLantern.emissiveIntensity = 1.75 + flick;
    haloAmber.opacity = 0.38 + flick * 0.4;
    // construction/robot beacons
    const blink = Math.sin(t * 4.4 + 0.6) > 0;
    matBeacon.color.setScalar(blink ? 1.9 : 0.3);

    // street-cleaning robot along the right curb
    if (robot) {
      const zStart = 21;
      const zEnd = -121;
      const span = zStart - zEnd;
      const u = (t * 0.9 + 6) % (span * 2);
      const z = zStart - (u < span ? u : span * 2 - u);
      robot.position.z = z;
      robot.rotation.y = u < span ? 0 : Math.PI;
      robotBrushL.rotation.y = t * 7.5;
      robotBrushR.rotation.y = -t * 7.5;
    }
    if (pawPivot) pawPivot.rotation.z = -0.35 + Math.sin(t * 3.1) * 0.5;
    if (toyPivot) {
      toyPivot.rotation.z = Math.sin(t * 1.4) * 0.28;
      toyPivot.rotation.x = Math.sin(t * 1.05 + 1.0) * 0.2;
    }
    if (fanBlades) {
      fanBlades.rotation.x = t * 11.5;
      fanBlades.rotation.y = Math.sin(t * 0.7) * 0.18;
    }
    // arcade screen breathing + spinning slot reels
    if (screenMaterial) screenMaterial.color.setScalar(0.92 + Math.sin(t * 1.7) * 0.06 + Math.sin(t * 7.9) * 0.03);
    if (reelMaterial) reelMaterial.map.offset.y = (t * 0.55) % 1;
    if (slotHalo) slotHalo.material.opacity = 0.36 + Math.max(0, Math.sin(t * 2.3)) * 0.18;
    // Merged electronic glows (arcade buttons, coin slots, marquee, cabinet strips)
    // share one material: a global pulse is cheaper than per-instance grouping.
    const glowPulse = 0.9 + 0.09 * Math.sin(t * 2.4) + 0.015 * Math.sin(t * 17.0);
    matGlow.color.setScalar(glowPulse);
    matMarquee.color.setScalar(0.9 + 0.1 * (0.5 + 0.5 * Math.sin(t * 4.6)));
    // Cleaning-robot LED strip / status pips: cyan breathing with slow colour drift.
    const ledPulse = 0.5 + 0.5 * Math.sin(t * 3.2 + 0.7);
    matRobotLed.color.setRGB(0.55 + 0.45 * ledPulse, 0.86 + 0.14 * ledPulse, 0.94 + 0.06 * ledPulse);
  }

  return { group, update };
}
