// Seeded voxel pedestrians, umbrellas, stray cats and drones.
// The whole population is drawn through a handful of InstancedMeshes (+ four
// drone sprites), so the street costs ~13 draw calls. update() only writes
// instance matrices and a couple of material uniforms: no allocation at all.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE, mulberry32, glowSprite } from '../util/pixel.js';
import { LAYOUT } from '../layout.js';

const WALKERS = 32;
const CROSSERS = 7;
const CATS = 3;
const DRONES = 4;

const Z_MIN = -126;
const Z_MAX = 50;
const Z_LEN = Z_MAX - Z_MIN;
const SW_Y = LAYOUT.sidewalk.height;
const CROSS_HALF = 8.5;

const BODY_SLOTS = 20;
// Neon trim lives in the same unlit glow mesh as the visors: extra instances,
// never extra draw calls.
const GLOW_SLOTS = 12;
const CAT_SLOTS = 11;

const S_TORSO = 0;
const S_HEAD = 1;
const S_HAIR = 2;
const S_THIGH_L = 3;
const S_SHIN_L = 4;
const S_FOOT_L = 5;
const S_THIGH_R = 6;
const S_SHIN_R = 7;
const S_FOOT_R = 8;
const S_ARM_U_L = 9;
const S_ARM_F_L = 10;
const S_ARM_U_R = 11;
const S_ARM_F_R = 12;
const S_PACK = 13;
const S_SHAFT = 14;
const S_BAG = 15;
const S_ITEM = 16;
const S_ITEM2 = 17;
const S_COAT = 18;
const S_HAT = 19;

const G_VISOR = 0;
const G_WRIST = 1;
const G_PIN = 2;
const G_FACE = 3;
const G_ITEM = 4;
const G_EDGE_L = 5;
const G_EDGE_R = 6;
const G_COLLAR = 7;
const G_HALO = 8;
const G_SOLE_L = 9;
const G_SOLE_R = 10;
const G_BAG = 11;

const C_BODY = 0;
const C_HEAD = 1;
const C_EAR_L = 2;
const C_EAR_R = 3;
const C_TAIL1 = 4;
const C_TAIL2 = 5;
const C_TAIL3 = 6;
const C_LEG_FL = 7;
const C_LEG_FR = 8;
const C_LEG_BL = 9;
const C_LEG_BR = 10;

// gaits
const GAIT_BRISK = 0;
const GAIT_STROLL = 1;
const GAIT_LIMP = 2;

// idle poses
const POSE_NONE = -1;
const POSE_PHONE = 0;
const POSE_SMOKE = 1;
const POSE_UMBRELLA = 2;
const POSE_LEAN = 3;
const POSE_CROUCH = 4;
const POSE_DANCE = 5;
const POSE_BOW = 6;
const POSE_VENDOR = 7;
const POSE_CHAT = 8;

// hand-held / carried props
const ITEM_NONE = 0;
const ITEM_TAKEOUT = 1;
const ITEM_SKATE = 2;
const ITEM_LANTERN = 3;
const ITEM_CARRIER = 4;
const ITEM_FAN = 5;
const ITEM_CANE = 6;
const ITEM_FLOWERS = 7;
const ITEM_BOOK = 8;

// Hero pedestrians get props/colours outside the normal seeded palettes so they
// stay recognisable at 1440p.
const HERO_YELLOW = 0xf4c24a;
const HERO_HOLO = 0xa8f4ff;
const HERO_NONE = 0;
const HERO_UMBRELLA = 1;
const HERO_NEON = 2;
const HERO_LANTERN = 3;

const COATS = [0x171d2c, 0x232a40, 0x2a1c38, 0x322d26, 0x1a2a36, 0x40233d, 0x29332e];
const ACCENTS = [PALETTE.cyan, PALETTE.magenta, PALETTE.violet, PALETTE.amber, PALETTE.lime];
const SKINS = [0xc9a184, 0xb08668, 0x8a644e, 0xe4bfa3, 0x6e5240, 0x9c7860];
const HAIRS = [0x07080c, 0x14101a, 0x241a2c, 0x2e2a36, 0x3a2f2a, 0x101820, 0x1f1410];
const PANTS = [0x11141f, 0x1a2030, 0x242a36, 0x2a2026, 0x0c0e16];
const UMB_COLORS = [PALETTE.cyan, PALETTE.magenta, PALETTE.amber, PALETTE.cyan, PALETTE.magenta];

const PUDDLES = [
  { x: -4.6, z: 18, r: 0.9, road: true },
  { x: 3.2, z: -12, r: 0.7, road: true },
  { x: -6.1, z: -44, r: 1.0, road: true },
  { x: 5.8, z: -78, r: 0.8, road: true },
  { x: 9.55, z: -6, r: 0.5, road: false },
  { x: -9.4, z: -58, r: 0.55, road: false },
];

const IDLE_SPECS = [
  { x: 10.35, z: 15.5, yaw: 0.5, pose: POSE_UMBRELLA, umbrella: true, umbC: PALETTE.cyan, seed: 0x1a2b3c, item: ITEM_NONE },
  { x: -10.8, z: -3, yaw: -Math.PI / 2 + 0.15, pose: POSE_SMOKE, umbrella: false, umbC: PALETTE.amber, seed: 0x2b3c4d, item: ITEM_NONE },
  { x: 10.85, z: -22, yaw: Math.PI / 2 - 0.14, pose: POSE_PHONE, umbrella: false, umbC: PALETTE.magenta, seed: 0x3c4d5e, item: ITEM_TAKEOUT },
  { x: -10.35, z: -48, yaw: -Math.PI / 2 - 0.2, pose: POSE_LEAN, umbrella: false, umbC: PALETTE.violet, seed: 0x4d5e6f, item: ITEM_NONE },
  { x: 10.7, z: -68, yaw: Math.PI / 2 + 0.12, pose: POSE_DANCE, umbrella: false, umbC: PALETTE.lime, seed: 0x5e6f70, item: ITEM_FAN },
  { x: 8.15, z: 9.4, yaw: -Math.PI / 2 + 0.09, pose: POSE_UMBRELLA, umbrella: true, umbC: PALETTE.magenta, seed: 0x11223344, item: ITEM_NONE },
  { x: -8.2, z: 4.0, yaw: Math.PI / 2 - 0.1, pose: POSE_CHAT, umbrella: false, umbC: PALETTE.cyan, seed: 0x22334455, item: ITEM_FLOWERS },
  { x: 9.05, z: 7.5, yaw: -Math.PI / 2 - 0.12, pose: POSE_SMOKE, umbrella: false, umbC: PALETTE.amber, seed: 0x33445566, item: ITEM_NONE },
  { x: -10.9, z: 6.0, yaw: Math.PI / 2 + 0.09, pose: POSE_UMBRELLA, umbrella: true, umbC: PALETTE.cyan, seed: 0x44556677, item: ITEM_NONE },
  { x: -9.8, z: -16, yaw: Math.PI / 2 - 0.08, pose: POSE_BOW, umbrella: false, umbC: PALETTE.magenta, seed: 0x55667788, item: ITEM_NONE },
  { x: 10.9, z: -36, yaw: -Math.PI / 2 + 0.14, pose: POSE_VENDOR, umbrella: false, umbC: PALETTE.amber, seed: 0x66778899, item: ITEM_LANTERN },
  { x: -8.3, z: -60, yaw: Math.PI / 2 - 0.3, pose: POSE_CROUCH, umbrella: false, umbC: PALETTE.cyan, seed: 0x778899aa, item: ITEM_NONE },
  { x: 9.6, z: -84, yaw: -Math.PI / 2 - 0.15, pose: POSE_DANCE, umbrella: false, umbC: PALETTE.lime, seed: 0x8899aabb, item: ITEM_NONE },
  // near-side stopper filling the empty left sidewalk in the spawn view
  { x: -9.0, z: 17.6, yaw: Math.PI / 2 + 0.16, pose: POSE_CHAT, umbrella: false, umbC: PALETTE.violet, seed: 0x99aabbcc, item: ITEM_NONE },

  // hero pedestrians: large, near the spawn camera, each with one loud prop.
  { x: -8.9, z: 13.2, yaw: 0.7, pose: POSE_UMBRELLA, umbrella: true, umbC: HERO_YELLOW, seed: 0x0badf00d, item: ITEM_NONE, heroKind: HERO_UMBRELLA, accent: PALETTE.amber, coat: 0x24241a, hair: 0x1a1410, scale: 1.09, umbScale: 1.2 },
  { x: 8.4, z: 12.6, yaw: -0.75, pose: POSE_UMBRELLA, umbrella: true, umbC: HERO_HOLO, holo: true, seed: 0x1c0ffee1, item: ITEM_NONE, heroKind: HERO_NEON, accent: PALETTE.cyan, coat: PALETTE.magenta, hair: PALETTE.magenta, scale: 1.11, umbScale: 1.12 },
  { x: -9.4, z: 9.2, yaw: 0.9, pose: POSE_VENDOR, umbrella: false, umbC: PALETTE.amber, seed: 0x2deadbee, item: ITEM_LANTERN, heroKind: HERO_LANTERN, accent: PALETTE.amber, coat: 0x1e2230, hair: 0x14100c, scale: 1.06 },
];

const CAT_SPECS = [
  { x: 11.05, z: 12.5, phase: 1.3, coat: 0x1a1d26, eye: PALETTE.lime, roam: 1.8, speed: 0.33, sit: false },
  { x: -8.05, z: -27, phase: 4.1, coat: 0x241a20, eye: PALETTE.amber, roam: 2.5, speed: 0.26, sit: false },
  { x: 10.25, z: -58, phase: 2.4, coat: 0x2a2620, eye: PALETTE.cyan, roam: 0, speed: 0, sit: true },
];

const DRONE_SPECS = [
  { x: -3.2, y: 8.4, z: -10, phase: 0.3, ax: 1.5, ay: 0.45, az: 3.5, spin: 0.5, glow: PALETTE.cyan },
  { x: 4.0, y: 10.8, z: -28, phase: 2.1, ax: 1.2, ay: 0.55, az: 3.0, spin: -0.4, glow: PALETTE.magenta },
  { x: -1.6, y: 7.6, z: -48, phase: 4.0, ax: 1.8, ay: 0.4, az: 2.5, spin: 0.7, glow: PALETTE.amber },
  { x: 3.1, y: 12.2, z: -66, phase: 5.3, ax: 1.1, ay: 0.6, az: 3.2, spin: -0.55, glow: PALETTE.lime },
];

const _dummy = new THREE.Object3D();
_dummy.rotation.order = 'YXZ';
const _col = new THREE.Color();

// per-frame scratch (never reallocated)
let _hlx = 0;
let _hly = 0;
let _hlz = 0;
let _hrx = 0;
let _hry = 0;
let _hrz = 0;
let _fLowX = 0;
let _fLowY = 0;
let _fLowZ = 0;

function put(mesh, idx, x, y, z, sx, sy, sz, rx, ry, rz) {
  _dummy.position.set(x, y, z);
  _dummy.rotation.set(rx, ry, rz);
  _dummy.scale.set(sx, sy, sz);
  _dummy.updateMatrix();
  mesh.setMatrixAt(idx, _dummy.matrix);
}

function setColor(mesh, idx, hex, mul) {
  _col.setHex(hex);
  // Character palettes are authored dark; lift the linear values so silhouettes
  // survive ACES + the night grade without turning them into flat white blobs.
  _col.multiplyScalar(mul !== undefined ? mul : 2.9);
  mesh.setColorAt(idx, _col);
}

function rotX(lx, lz, cy, sy) {
  return lx * cy + lz * sy;
}

function rotZ(lx, lz, cy, sy) {
  return -lx * sy + lz * cy;
}

function wrapZ(v) {
  let x = (v - Z_MIN) % Z_LEN;
  if (x < 0) x += Z_LEN;
  return Z_MIN + x;
}

function makeInst(geo, mat, count) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.array.fill(0);
  return mesh;
}

function canopyTint(hex) {
  if (hex === PALETTE.cyan) return 0x1c667a;
  if (hex === PALETTE.magenta) return 0x7a1c52;
  if (hex === PALETTE.amber) return 0x7a5a14;
  if (hex === HERO_YELLOW) return 0xb08a2a;
  if (hex === HERO_HOLO) return 0x14485c;
  return 0x40245c;
}

function itemColor(type, accent) {
  switch (type) {
    case ITEM_TAKEOUT: return 0x7d5f3a;
    case ITEM_SKATE: return 0x1c202b;
    case ITEM_LANTERN: return 0x3c2a18;
    case ITEM_CARRIER: return 0x27303c;
    case ITEM_FAN: return accent;
    case ITEM_CANE: return 0x2b1a12;
    case ITEM_FLOWERS: return 0x1b3324;
    case ITEM_BOOK: return 0x3b2a4a;
    default: return accent;
  }
}

function finishChar(c) {
  const s = c.scale;
  c.torsoH = 0.52 * s;
  c.torsoW = (0.3 + c.build * 0.1) * s;
  c.torsoD = 0.22 * s;
  c.headW = 0.21 * s;
  c.headH = 0.25 * s;
  c.headD = 0.21 * s;
  c.thighLen = 0.34 * s;
  c.shinLen = 0.36 * s;
  c.upperLen = 0.27 * s;
  c.foreLen = 0.25 * s;
  c.legX = 0.1 * s;
  c.shoulderX = c.torsoW * 0.5 + 0.055 * s;
  c.hipBase = 0.8 * s;
  c.footW = 0.12 * s;
  c.footH = 0.08 * s;
  c.footL = 0.25 * s;
  c.gaitRate = c.gait === GAIT_BRISK ? 5.4 : c.gait === GAIT_STROLL ? 3.9 : 4.5;
  c.cycleRate = c.speed * c.gaitRate;
  c.cy = Math.cos(c.yaw);
  c.sy = Math.sin(c.yaw);
  c.umbIdx = -1;
  c.phoneIdx = -1;
  c.ringIdx = -1;
  c.fxBase = 0;
  c.wispN = 0;
  c.dripN = 0;
  c.crossTravel = (CROSS_HALF * 2) / Math.max(0.35, c.speed);
  c.crossPause = 1.8 + c.scale * 0.9;
  c.crossPeriod = (c.crossTravel + c.crossPause) * 2;
  c.crossPhaseT = c.crossPhase || 0;
  if (c.item === undefined) c.item = ITEM_NONE;
  if (c.itemHex === undefined) c.itemHex = itemColor(c.item, c.accent);
  c.item2Hex = c.accent;
  c.faceLight = c.hasPhone && (c.pose === POSE_PHONE || c.walk);
  c.heroKind = c.heroKind || HERO_NONE;
  c.holo = !!c.holo;
  c.umbScale = c.umbScale || 1;
  return c;
}

function buildWalkers(chars) {
  const master = mulberry32(0x9e3779b9);
  while (chars.length < WALKERS) {
    const seed = (master() * 0x7fffffff) | 0;
    const r = mulberry32(seed);
    const dir = r() < 0.5 ? 1 : -1;
    const gaitRoll = r();
    const gait = gaitRoll < 0.34 ? GAIT_BRISK : gaitRoll < 0.76 ? GAIT_STROLL : GAIT_LIMP;
    const speed = gait === GAIT_BRISK
      ? 1.12 + r() * 0.55
      : gait === GAIT_STROLL ? 0.48 + r() * 0.26 : 0.6 + r() * 0.24;
    const side = r() < 0.5 ? -1 : 1;
    const baseX = 8.75 + r() * 1.85;
    const z0 = -118 + r() * 150;
    const roll = r();
    let group = roll < 0.28 ? 2 : roll < 0.33 ? 3 : 1;
    if (chars.length + group > WALKERS) group = 1;
    const basePhase = r() * Math.PI * 2;

    for (let g = 0; g < group; g++) {
      const rr = mulberry32((seed + g * 7919) >>> 0);
      const laneOff = group === 3 ? (g - 1) * 0.55 : group === 2 ? (g === 0 ? -0.34 : 0.34) : 0;
      const accent = ACCENTS[(rr() * ACCENTS.length) | 0];
      const vivid = rr() < 0.2;
      const hasUmbrella = rr() < 0.38;
      const umbC = UMB_COLORS[(rr() * UMB_COLORS.length) | 0];
      const hasPhone = !hasUmbrella && rr() < 0.24;
      const itemRoll = rr();
      let item = ITEM_NONE;
      if (itemRoll < 0.22) item = ITEM_TAKEOUT;
      else if (itemRoll < 0.34) item = ITEM_SKATE;
      else if (itemRoll < 0.43) item = ITEM_LANTERN;
      else if (itemRoll < 0.51) item = ITEM_CARRIER;
      else if (itemRoll < 0.59) item = ITEM_FAN;
      else if (itemRoll < 0.63) item = ITEM_FLOWERS;
      if (gait === GAIT_LIMP && item === ITEM_NONE && rr() < 0.8) item = ITEM_CANE;
      const wristMode = rr() < 0.17 ? 2 : rr() < 0.52 ? 1 : 0;
      const yaw = dir > 0 ? 0 : Math.PI;
      const hasHat = rr() < 0.24;
      const hasCoat = !hasHat && rr() < 0.4;

      chars.push(finishChar({
        walk: true,
        crosser: false,
        seed,
        dir,
        gait,
        speed,
        x: side * (baseX + laneOff),
        z0,
        phase: basePhase + g * 0.9,
        crossPhase: g * 1.7,
        scale: 0.88 + rr() * 0.2,
        build: rr(),
        yaw,
        pose: POSE_NONE,
        coat: vivid ? accent : COATS[(rr() * COATS.length) | 0],
        hair: rr() < 0.11 ? accent : HAIRS[(rr() * HAIRS.length) | 0],
        skin: SKINS[(rr() * SKINS.length) | 0],
        pants: PANTS[(rr() * PANTS.length) | 0],
        accent,
        visorHex: rr() < 0.25 ? PALETTE.white : accent,
        hasUmbrella,
        umbC,
        hasBackpack: rr() < 0.28,
        hasBag: !hasPhone && rr() < 0.2,
        hasPhone,
        item,
        wristMode,
        hasPin: rr() < 0.3,
        hasHat,
        hasCoat,
        hairLong: rr() < 0.25,
      }));
    }
  }
}

function buildCrossers(chars) {
  const master = mulberry32(0x517cc1b7);
  for (let i = 0; i < CROSSERS; i++) {
    const seed = (master() * 0x7fffffff) | 0;
    const rr = mulberry32(seed);
    const gait = rr() < 0.6 ? GAIT_BRISK : GAIT_STROLL;
    const speed = 0.72 + rr() * 0.55;
    const accent = ACCENTS[(rr() * ACCENTS.length) | 0];
    const hasUmbrella = rr() < 0.4;
    const itemRoll = rr();
    let item = ITEM_NONE;
    if (itemRoll < 0.2) item = ITEM_TAKEOUT;
    else if (itemRoll < 0.32) item = ITEM_CARRIER;
    else if (itemRoll < 0.42) item = ITEM_SKATE;
    else if (itemRoll < 0.5) item = ITEM_BOOK;

    const c = finishChar({
      walk: true,
      crosser: true,
      seed,
      dir: 1,
      gait,
      speed,
      x: 0,
      // crosser 0 is the guaranteed spawn-view crosser: road level, ~35m out
      z0: i === 0 ? -9.2 : -102 + rr() * 145,
      phase: rr() * Math.PI * 2,
      crossPhase: rr() * 20,
      scale: 0.88 + rr() * 0.18,
      build: rr(),
      yaw: Math.PI / 2,
      pose: POSE_NONE,
      coat: rr() < 0.22 ? accent : COATS[(rr() * COATS.length) | 0],
      hair: HAIRS[(rr() * HAIRS.length) | 0],
      skin: SKINS[(rr() * SKINS.length) | 0],
      pants: PANTS[(rr() * PANTS.length) | 0],
      accent,
      visorHex: accent,
      hasUmbrella,
      umbC: UMB_COLORS[(rr() * UMB_COLORS.length) | 0],
      hasBackpack: rr() < 0.35,
      hasBag: rr() < 0.18,
      hasPhone: !hasUmbrella && rr() < 0.16,
      item,
      wristMode: rr() < 0.15 ? 2 : 1,
      hasPin: rr() < 0.25,
      hasHat: rr() < 0.3,
      hasCoat: rr() < 0.25,
    });
    if (i === 0) c.crossPhaseT = c.crossTravel * 0.55;
    chars.push(c);
  }
}

function buildIdles(chars) {
  for (let i = 0; i < IDLE_SPECS.length; i++) {
    const spec = IDLE_SPECS[i];
    const rr = mulberry32(spec.seed);
    const accent = spec.accent !== undefined ? spec.accent : ACCENTS[(rr() * ACCENTS.length) | 0];
    const pose = spec.pose;
    const gait = rr() < 0.5 ? GAIT_BRISK : GAIT_STROLL;
    chars.push(finishChar({
      walk: false,
      crosser: false,
      seed: spec.seed,
      dir: 1,
      gait,
      speed: 0,
      x: spec.x,
      z0: spec.z,
      phase: rr() * Math.PI * 2,
      scale: spec.scale !== undefined ? spec.scale : 0.92 + rr() * 0.13,
      build: rr(),
      yaw: spec.yaw,
      pose,
      coat: spec.coat !== undefined ? spec.coat : pose === POSE_LEAN ? 0x141826 : COATS[(rr() * COATS.length) | 0],
      hair: spec.hair !== undefined ? spec.hair : HAIRS[(rr() * HAIRS.length) | 0],
      skin: SKINS[(rr() * SKINS.length) | 0],
      pants: PANTS[(rr() * PANTS.length) | 0],
      accent,
      visorHex: rr() < 0.4 ? PALETTE.white : accent,
      hasUmbrella: spec.umbrella,
      umbC: spec.umbC,
      hasBackpack: rr() < 0.2,
      hasBag: rr() < 0.24,
      hasPhone: pose === POSE_PHONE || rr() < 0.12,
      item: spec.item,
      wristMode: pose === POSE_SMOKE ? 2 : 1,
      hasPin: rr() < 0.4,
      hasHat: rr() < 0.3,
      hasCoat: rr() < 0.35,
      hairLong: rr() < 0.3,
      heroKind: spec.heroKind || HERO_NONE,
      holo: !!spec.holo,
      umbScale: spec.umbScale || 1,
    }));
  }
}

export function createPeople() {
  const group = new THREE.Group();
  group.name = 'people';

  const chars = [];
  buildWalkers(chars);
  buildCrossers(chars);
  buildIdles(chars);
  const nChars = chars.length;

  // ---- index pools ---------------------------------------------------------
  let umbTotal = 0;
  let phoneTotal = 0;
  let fxTotal = 0;
  let ringTotal = 0;
  for (let i = 0; i < nChars; i++) {
    const c = chars[i];
    if (c.hasUmbrella) c.umbIdx = umbTotal++;
    if (c.hasPhone) c.phoneIdx = phoneTotal++;
    if (c.walk) c.ringIdx = ringTotal++;
    c.fxBase = fxTotal;
    if (c.pose === POSE_SMOKE) c.wispN = 3;
    else if (c.pose === POSE_VENDOR) c.wispN = 3;
    c.dripN = c.hasUmbrella ? 3 : 0;
    fxTotal += c.wispN + c.dripN;
  }
  const puddleRingBase = ringTotal;
  ringTotal += PUDDLES.length * 2;

  const bodyCount = nChars * BODY_SLOTS + CATS * CAT_SLOTS;
  const glowCount = nChars * GLOW_SLOTS + CATS + DRONES * 4;
  const rotorCount = DRONES * 8;
  const beamCount = DRONES;

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.08,
    emissive: 0x34496b,
    emissiveIntensity: 0.74,
  });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const phoneMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
    transparent: true,
    opacity: 0.95,
  });
  const rimMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  // Neon fabric: additive so the underside of the canopy glows instead of reading
  // as a black silhouette when looking up from the pavement.
  const canopyMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const fxMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const rotorMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
    transparent: true,
    opacity: 0.085,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const canopyGeo = (() => {
    const parts = [new THREE.ConeGeometry(0.66, 0.3, 10, 1, false)];
    for (let i = 0; i < 8; i++) {
      const rib = new THREE.BoxGeometry(0.6, 0.012, 0.015);
      rib.translate(0.31, 0, 0);
      rib.rotateY(i * Math.PI / 4);
      rib.translate(0, -0.163, 0);
      parts.push(rib);
    }
    const hub = new THREE.CylinderGeometry(0.045, 0.055, 0.022, 8);
    hub.translate(0, -0.17, 0);
    parts.push(hub);
    return mergeGeometries(parts, false);
  })();
  const rimGeo = new THREE.TorusGeometry(0.665, 0.022, 3, 18);
  rimGeo.rotateX(Math.PI / 2);
  const ringGeo = new THREE.TorusGeometry(0.14, 0.013, 3, 14);
  ringGeo.rotateX(Math.PI / 2);
  const beamGeo = new THREE.ConeGeometry(1.15, 7, 10, 1, true);
  beamGeo.translate(0, -3.5, 0);

  const bodyMesh = makeInst(boxGeo, bodyMat, bodyCount);
  const glowMesh = makeInst(boxGeo, glowMat, glowCount);
  const phoneMesh = makeInst(boxGeo, phoneMat, phoneTotal);
  const canopyMesh = makeInst(canopyGeo, canopyMat, umbTotal);
  const rimMesh = makeInst(rimGeo, rimMat, umbTotal);
  const fxMesh = makeInst(boxGeo, fxMat, fxTotal);
  const ringMesh = makeInst(ringGeo, ringMat, ringTotal);
  const rotorMesh = makeInst(boxGeo, rotorMat, rotorCount);
  const beamMesh = makeInst(beamGeo, beamMat, beamCount);

  // ---- per-instance palettes (static) --------------------------------------
  for (let i = 0; i < nChars; i++) {
    const c = chars[i];
    const b = i * BODY_SLOTS;
    const g = i * GLOW_SLOTS;
    const hero = c.heroKind !== HERO_NONE;
    setColor(bodyMesh, b + S_TORSO, c.coat);
    setColor(bodyMesh, b + S_HEAD, c.skin);
    setColor(bodyMesh, b + S_HAIR, c.hair, 3.2);
    setColor(bodyMesh, b + S_THIGH_L, c.pants);
    setColor(bodyMesh, b + S_SHIN_L, c.pants);
    setColor(bodyMesh, b + S_FOOT_L, 0x06070b);
    setColor(bodyMesh, b + S_THIGH_R, c.pants);
    setColor(bodyMesh, b + S_SHIN_R, c.pants);
    setColor(bodyMesh, b + S_FOOT_R, 0x06070b);
    setColor(bodyMesh, b + S_ARM_U_L, c.coat);
    setColor(bodyMesh, b + S_ARM_F_L, c.coat);
    setColor(bodyMesh, b + S_ARM_U_R, c.coat);
    setColor(bodyMesh, b + S_ARM_F_R, c.coat);
    setColor(bodyMesh, b + S_PACK, c.accent);
    setColor(bodyMesh, b + S_SHAFT, 0x101318);
    setColor(bodyMesh, b + S_BAG, c.accent);
    setColor(bodyMesh, b + S_ITEM, c.itemHex);
    setColor(bodyMesh, b + S_ITEM2, c.item2Hex);
    setColor(bodyMesh, b + S_COAT, c.coat);
    setColor(bodyMesh, b + S_HAT, c.hasHat ? c.accent : c.hair);
    setColor(glowMesh, g + G_VISOR, c.visorHex, 1.85);
    setColor(glowMesh, g + G_WRIST, c.wristMode === 2 ? PALETTE.amber : c.accent, 2.0);
    setColor(glowMesh, g + G_PIN, c.accent, 1.75);
    setColor(glowMesh, g + G_FACE, PALETTE.cyan, 1.7);
    setColor(glowMesh, g + G_ITEM, c.item === ITEM_LANTERN ? PALETTE.amber : c.accent, c.heroKind === HERO_LANTERN ? 3.0 : 2.2);
    // neon trim: jacket seams, collar line, hair halo, glowing soles, bag LED
    setColor(glowMesh, g + G_EDGE_L, c.accent, hero ? 2.2 : 1.45);
    setColor(glowMesh, g + G_EDGE_R, c.accent, hero ? 2.2 : 1.45);
    setColor(glowMesh, g + G_COLLAR, c.accent, hero ? 2.0 : 1.25);
    setColor(glowMesh, g + G_HALO, c.hair === c.accent ? PALETTE.white : c.accent, hero ? 1.8 : 1.35);
    setColor(glowMesh, g + G_SOLE_L, c.accent, hero ? 1.7 : 1.05);
    setColor(glowMesh, g + G_SOLE_R, c.accent, hero ? 1.7 : 1.05);
    setColor(glowMesh, g + G_BAG, c.accent, 1.55);

    if (c.umbIdx >= 0) {
      setColor(canopyMesh, c.umbIdx, c.holo ? 0x050a10 : canopyTint(c.umbC));
      setColor(rimMesh, c.umbIdx, c.umbC, c.heroKind === HERO_HOLO ? 3.2 : c.heroKind === HERO_UMBRELLA ? 2.9 : 2.3);
    }

    // fx: smoke/steam wisps, then umbrella drips
    for (let w = 0; w < c.wispN; w++) {
      setColor(fxMesh, c.fxBase + w, c.pose === POSE_VENDOR ? PALETTE.amber : 0x8fa8bc, c.pose === POSE_VENDOR ? 1.2 : 1.7);
    }
    for (let d = 0; d < c.dripN; d++) {
      setColor(fxMesh, c.fxBase + c.wispN + d, c.heroKind === HERO_UMBRELLA ? 0xffe2a0 : c.holo ? 0xd8fbff : 0x9fe6ff, 3.4);
    }

    if (c.ringIdx >= 0) {
      setColor(ringMesh, c.ringIdx, c.accent, 0.85);
    }
  }

  for (let p = 0; p < PUDDLES.length; p++) {
    setColor(ringMesh, puddleRingBase + p * 2, PALETTE.cyan, 0.6);
    setColor(ringMesh, puddleRingBase + p * 2 + 1, PALETTE.white, 0.5);
  }

  // ---- cats ----------------------------------------------------------------
  const catBodyBase = nChars * BODY_SLOTS;
  const catGlowBase = nChars * GLOW_SLOTS;
  const cats = [];
  for (let i = 0; i < CATS; i++) {
    const spec = CAT_SPECS[i];
    const c = {
      spec,
      x: spec.x,
      z0: spec.z,
      phase: spec.phase,
      bodyBase: catBodyBase + i * CAT_SLOTS,
      glowIdx: catGlowBase + i,
    };
    cats.push(c);
    const b = c.bodyBase;
    for (let s = 0; s < CAT_SLOTS; s++) setColor(bodyMesh, b + s, spec.coat);
    setColor(glowMesh, c.glowIdx, spec.eye, 2.4);
  }

  // ---- drones --------------------------------------------------------------
  const droneGlowBase = catGlowBase + CATS;
  const droneRotorBase = 0;
  const drones = [];
  for (let i = 0; i < DRONES; i++) {
    const spec = DRONE_SPECS[i];
    const sprite = glowSprite(spec.glow, 1.9, 0.75);
    sprite.position.set(spec.x, spec.y, spec.z);
    group.add(sprite);
    drones.push({
      spec,
      sprite,
      hullIdx: droneGlowBase + i * 4,
      underIdx: droneGlowBase + i * 4 + 1,
      navLIdx: droneGlowBase + i * 4 + 2,
      navRIdx: droneGlowBase + i * 4 + 3,
      rotorIdx: droneRotorBase + i * 8,
      beamIdx: i,
    });
    setColor(glowMesh, droneGlowBase + i * 4, 0x2c3a50, 1.7);
    setColor(glowMesh, droneGlowBase + i * 4 + 1, spec.glow, 2.1);
    setColor(glowMesh, droneGlowBase + i * 4 + 2, PALETTE.red, 2.6);
    setColor(glowMesh, droneGlowBase + i * 4 + 3, PALETTE.white, 2.0);
    setColor(beamMesh, i, spec.glow, 1.2);
    for (let r = 0; r < 8; r++) {
      setColor(rotorMesh, i * 8 + r, 0x9fc3e0, 1.8);
    }
  }

  group.add(bodyMesh, glowMesh, phoneMesh, canopyMesh, rimMesh, fxMesh, ringMesh, rotorMesh, beamMesh);

  // ---- animation -----------------------------------------------------------
  function update(t) {
    const time = t || 0;
    const gust = 0.5 * Math.sin(time * 0.62) + 0.5 * Math.sin(time * 1.53 + 1.4);

    for (let i = 0; i < nChars; i++) {
      const c = chars[i];
      const s = c.scale;
      const b = i * BODY_SLOTS;
      const g = i * GLOW_SLOTS;

      // ---- world placement ------------------------------------------------
      let x = c.x;
      let z = c.z0;
      let yaw = c.yaw;
      let moving = false;
      let cycle = time * 1.1 + c.phase;

      if (c.crosser) {
        const u = (time + c.crossPhaseT) % c.crossPeriod;
        if (u < c.crossTravel) {
          x = -CROSS_HALF + u * c.speed;
          yaw = Math.PI / 2;
          moving = true;
          cycle = x * c.gaitRate + c.phase;
        } else if (u < c.crossTravel + c.crossPause) {
          x = CROSS_HALF;
          yaw = Math.PI / 2;
          cycle = CROSS_HALF * c.gaitRate + c.phase;
        } else {
          const v = u - c.crossTravel - c.crossPause;
          if (v < c.crossTravel) {
            x = CROSS_HALF - v * c.speed;
            yaw = -Math.PI / 2;
            moving = true;
            cycle = (CROSS_HALF - x) * c.gaitRate + c.phase;
          } else {
            x = -CROSS_HALF;
            yaw = -Math.PI / 2;
            cycle = CROSS_HALF * c.gaitRate + c.phase;
          }
        }
        z = c.z0 + Math.sin(x * 0.4 + c.phase * 3.1) * 0.3;
        for (let p = 0; p < PUDDLES.length; p++) {
          const pu = PUDDLES[p];
          const dx = x - pu.x;
          const dz = z - pu.z;
          if (Math.abs(dx) < 1.15 && Math.abs(dz) < 0.95) {
            z += (dz >= 0 ? 1 : -1) * (1 - Math.abs(dx) / 1.15) * 0.42;
          }
        }
      } else if (c.walk) {
        moving = true;
        z = wrapZ(c.z0 + c.dir * c.speed * time);
        cycle = time * c.cycleRate + c.phase;
        // sidestep puddles while keeping the trajectory
        for (let p = 0; p < PUDDLES.length; p++) {
          const pu = PUDDLES[p];
          const dx = x - pu.x;
          const dz = z - pu.z;
          if (Math.abs(dx) < 1.1 && Math.abs(dz) < pu.r + 0.55) {
            z += (dz >= 0 ? 1 : -1) * (1 - Math.abs(dx) / 1.1) * 0.38;
          }
        }
      } else {
        cycle = time * 1.15 + c.phase;
      }

      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const walk = c.walk;
      const sw = Math.sin(cycle);
      const sw2 = Math.sin(cycle * 2 + 0.4);

      // ---- body attitude ---------------------------------------------------
      let bob = 0;
      let leanX = 0;
      let leanZ = 0;
      let shiftX = 0;
      let hipDrop = 0;
      let headDrop = 0;
      let torsoTwist = 0;

      if (walk && moving) {
        if (c.gait === GAIT_BRISK) {
          bob = 0.024 * s * sw2;
          leanX = 0.105 + 0.013 * Math.sin(cycle * 2);
          leanZ = 0.045 * sw;
          torsoTwist = -0.05 * sw;
        } else if (c.gait === GAIT_STROLL) {
          bob = 0.011 * s * Math.sin(cycle * 2);
          leanX = 0.035 + 0.01 * Math.sin(cycle * 0.5);
          leanZ = 0.055 * sw;
          torsoTwist = 0.03 * sw;
        } else {
          const hitch = Math.max(0, Math.sin(cycle * 2 + 0.9));
          bob = 0.012 * s * Math.sin(cycle * 2 + 0.4) - 0.03 * s * hitch * hitch;
          leanX = 0.075;
          leanZ = 0.09 * Math.sin(cycle + 0.4);
          torsoTwist = -0.07 * sw;
          shiftX = 0.02 * s * Math.sin(cycle * 2);
        }
      } else if (walk) {
        // paused crosser at the curb
        bob = 0.004 * s * Math.sin(time * 2.2 + c.phase);
        leanX = 0.015;
        leanZ = 0.01 * Math.sin(time * 1.3 + c.phase);
      } else {
        const breath = Math.sin(time * 1.35 + c.phase);
        if (c.pose === POSE_SMOKE) {
          bob = 0.005 * s * breath;
          leanX = 0.05;
          leanZ = 0.035 * Math.sin(time * 0.47 + c.phase);
          shiftX = 0.035 * s * Math.sin(time * 0.37 + c.phase);
        } else if (c.pose === POSE_PHONE) {
          bob = 0.004 * s * breath;
          leanX = 0.03;
          shiftX = 0.02 * s * Math.sin(time * 0.55 + c.phase);
        } else if (c.pose === POSE_UMBRELLA) {
          bob = 0.005 * s * breath;
          leanX = 0.02;
          leanZ = 0.03 * Math.sin(time * 0.6 + c.phase);
        } else if (c.pose === POSE_LEAN) {
          bob = 0.003 * s * breath;
          leanX = -0.2;
          leanZ = -0.12;
          shiftX = 0.015 * s * Math.sin(time * 0.5 + c.phase);
        } else if (c.pose === POSE_CROUCH) {
          hipDrop = 0.26;
          bob = 0.004 * s * Math.sin(time * 1.1 + c.phase);
          leanX = 0.52;
          leanZ = 0.05 * Math.sin(time * 0.8 + c.phase);
          headDrop = 0.18;
        } else if (c.pose === POSE_DANCE) {
          const beat = Math.sin(time * 4.2 + c.phase);
          bob = 0.02 * s * Math.abs(beat);
          leanX = 0.03 + 0.02 * beat;
          leanZ = 0.15 * Math.sin(time * 2.1 + c.phase);
          shiftX = 0.1 * s * Math.sin(time * 2.1 + c.phase);
          torsoTwist = 0.2 * Math.sin(time * 2.1 + c.phase + 0.4);
          hipDrop = 0.03;
        } else if (c.pose === POSE_BOW) {
          const bowRaw = Math.sin(time * 0.42 + c.phase);
          const bow = bowRaw > 0 ? Math.pow(bowRaw, 6) : 0;
          bob = 0.004 * s * breath;
          leanX = 0.05 + bow * 0.92;
          headDrop = bow * 0.12;
        } else if (c.pose === POSE_VENDOR) {
          bob = 0.006 * s * Math.sin(time * 1.6 + c.phase);
          leanX = 0.075;
          leanZ = 0.05 * Math.sin(time * 0.65 + c.phase);
          shiftX = 0.06 * s * Math.sin(time * 0.5 + c.phase);
          torsoTwist = 0.08 * Math.sin(time * 0.5 + c.phase);
        } else if (c.pose === POSE_CHAT) {
          bob = 0.004 * s * breath;
          leanX = 0.045;
          leanZ = 0.035 * Math.sin(time * 0.7 + c.phase);
          shiftX = 0.025 * s * Math.sin(time * 0.45 + c.phase);
          torsoTwist = 0.1 * Math.sin(time * 0.8 + c.phase);
        }
      }

      const hipY = SW_Y + c.hipBase * (1 - hipDrop) + bob;
      const torsoH = c.torsoH * (1 + 0.012 * Math.sin(time * 2.1 + c.phase));
      const shoulderY = hipY + torsoH * 0.94;
      const torsoY = hipY + torsoH * 0.5;

      // torso
      const torsoX = x + rotX(shiftX, 0, cy, sy);
      const torsoZ = z + rotZ(shiftX, 0, cy, sy);
      put(
        bodyMesh, b + S_TORSO,
        torsoX, torsoY, torsoZ,
        c.torsoW, torsoH, c.torsoD, leanX, yaw + torsoTwist, leanZ,
      );

      // neon piping down both jacket front seams + a lit collar line
      const twistYaw = yaw + torsoTwist;
      const tcy = Math.cos(twistYaw);
      const tsy = Math.sin(twistYaw);
      const edgeOffX = c.torsoW * 0.47;
      const edgeOffZ = c.torsoD * 0.53;
      put(
        glowMesh, g + G_EDGE_L,
        torsoX + rotX(-edgeOffX, edgeOffZ, tcy, tsy), torsoY,
        torsoZ + rotZ(-edgeOffX, edgeOffZ, tcy, tsy),
        0.024 * s, torsoH * 0.9, 0.03 * s, leanX, twistYaw, leanZ,
      );
      put(
        glowMesh, g + G_EDGE_R,
        torsoX + rotX(edgeOffX, edgeOffZ, tcy, tsy), torsoY,
        torsoZ + rotZ(edgeOffX, edgeOffZ, tcy, tsy),
        0.024 * s, torsoH * 0.9, 0.03 * s, leanX, twistYaw, leanZ,
      );
      put(
        glowMesh, g + G_COLLAR,
        torsoX + rotX(0, edgeOffZ * 0.94, tcy, tsy),
        shoulderY - 0.05 * s,
        torsoZ + rotZ(0, edgeOffZ * 0.94, tcy, tsy),
        c.torsoW * 0.82, 0.02 * s, 0.026 * s, leanX, twistYaw, leanZ,
      );

      // head / hair / visor
      const headTurn = 0.46
        * Math.sin(time * 0.3 + c.phase * 4.3)
        * Math.sin(time * 0.57 + c.phase * 2.2);
      let headYaw = yaw + headTurn;
      let headPitch = walk && moving
        ? 0.02 + 0.05 * Math.sin(cycle * 2)
        : 0.04 + 0.03 * Math.sin(time * 0.8 + c.phase);
      if (c.pose === POSE_PHONE) {
        headYaw = yaw + 0.1 * Math.sin(time * 0.5 + c.phase);
        headPitch = 0.36 + 0.04 * Math.sin(time * 1.1 + c.phase);
      } else if (c.pose === POSE_CROUCH) {
        headPitch = 0.44 + 0.06 * Math.sin(time * 0.9 + c.phase);
        headYaw = yaw + 0.16 * Math.sin(time * 0.55 + c.phase);
      } else if (c.pose === POSE_DANCE) {
        headPitch = 0.05 + 0.1 * Math.max(0, Math.sin(time * 4.2 + c.phase));
        headYaw = yaw + 0.24 * Math.sin(time * 2.1 + c.phase);
      } else if (c.pose === POSE_VENDOR) {
        headYaw = yaw + 0.32 * Math.sin(time * 0.65 + c.phase);
        headPitch = 0.02;
      } else if (c.pose === POSE_BOW) {
        headYaw = yaw + headTurn * 0.4;
        headPitch = headDrop + 0.04;
      } else if (walk && c.hasPhone) {
        headPitch = 0.28 + 0.06 * Math.sin(time * 1.4 + c.phase);
      }
      const headY = hipY + torsoH + c.headH * 0.5 + 0.015 * s - headDrop;
      const headLX = shiftX * 0.9;
      const headWX = x + rotX(headLX, 0, cy, sy);
      const headWZ = z + rotZ(headLX, 0, cy, sy);
      put(bodyMesh, b + S_HEAD, headWX, headY, headWZ, c.headW, c.headH, c.headD, headPitch, headYaw, 0);

      const hairOff = -0.012 * s;
      const hairH = c.hairLong ? c.headH * 0.9 : c.headH * 0.36;
      put(
        bodyMesh, b + S_HAIR,
        headWX + Math.sin(headYaw) * hairOff,
        headY + c.headH * (c.hairLong ? 0.02 : 0.46),
        headWZ + Math.cos(headYaw) * hairOff,
        c.headW * 1.1, hairH, c.headD * 1.04,
        headPitch * 0.55, headYaw, 0,
      );
      // lit crown streak: keeps the head silhouette readable from above
      put(
        glowMesh, g + G_HALO,
        headWX + Math.sin(headYaw) * hairOff * 0.5,
        headY + c.headH * (c.hairLong ? 0.52 : 0.68),
        headWZ + Math.cos(headYaw) * hairOff * 0.5,
        c.headW * 0.72, 0.018 * s, c.headD * 0.62,
        headPitch * 0.55, headYaw, 0,
      );

      if (c.hasHat) {
        put(
          bodyMesh, b + S_HAT,
          headWX + Math.sin(headYaw) * 0.004,
          headY + c.headH * 0.52,
          headWZ + Math.cos(headYaw) * 0.004,
          c.headW * 1.16, 0.075 * s, c.headD * 1.14,
          headPitch * 0.4, headYaw, 0.03,
        );
      }

      const visorLZ = c.headD * 0.52;
      put(
        glowMesh, g + G_VISOR,
        headWX + Math.sin(headYaw) * visorLZ,
        headY + c.headH * 0.04,
        headWZ + Math.cos(headYaw) * visorLZ,
        c.headW * 1.0, 0.05 * s, 0.03 * s,
        headPitch, headYaw, 0,
      );

      // ---- legs ------------------------------------------------------------
      const crouch = !walk && c.pose === POSE_CROUCH;
      for (let k = 0; k < 2; k++) {
        const side = k === 0 ? -1 : 1;
        const legX = side * c.legX;
        const ph = cycle + (k === 0 ? 0 : Math.PI);
        let thA;
        let kneeBend;

        if (walk && moving) {
          if (c.gait === GAIT_BRISK) {
            thA = Math.sin(ph) * 0.64;
            kneeBend = Math.max(0, -Math.sin(ph)) * 0.88 + 0.08;
          } else if (c.gait === GAIT_STROLL) {
            thA = Math.sin(ph) * 0.34;
            kneeBend = Math.max(0, -Math.sin(ph)) * 0.5 + 0.04;
          } else {
            const lim = Math.sin(ph);
            thA = lim * (k === 0 ? 0.26 : 0.5);
            kneeBend = Math.max(0, -lim) * (k === 0 ? 0.36 : 0.9) + 0.12;
          }
        } else if (crouch) {
          thA = -0.55;
          kneeBend = 1.35;
        } else if (!walk && c.pose === POSE_DANCE) {
          const beat = Math.sin(time * 4.2 + c.phase + k * Math.PI);
          thA = side * 0.06 + beat * 0.12;
          kneeBend = 0.13 + 0.1 * Math.max(0, -beat);
        } else if (!walk && c.pose === POSE_LEAN) {
          if (k === 1) {
            thA = -0.28;
            kneeBend = 0.72;
          } else {
            thA = 0.04;
            kneeBend = 0.05;
          }
        } else {
          thA = side * 0.03 + 0.015 * Math.sin(time * 1.2 + c.phase + k);
          kneeBend = 0.06;
        }
        const shA = thA + kneeBend;
        const halfTh = c.thighLen * 0.5;
        const dThZ = -Math.sin(thA) * halfTh;
        const thX = x + rotX(legX, dThZ, cy, sy);
        const thZ = z + rotZ(legX, dThZ, cy, sy);
        put(
          bodyMesh, b + S_THIGH_L + k * 3,
          thX, hipY - Math.cos(thA) * halfTh, thZ,
          0.16 * s, c.thighLen, 0.19 * s, thA, yaw, 0,
        );

        const kneeY = hipY - c.thighLen * Math.cos(thA);
        const kneeLZ = -c.thighLen * Math.sin(thA);
        const halfSh = c.shinLen * 0.5;
        const dShZ = kneeLZ - Math.sin(shA) * halfSh;
        put(
          bodyMesh, b + S_SHIN_L + k * 3,
          x + rotX(legX, dShZ, cy, sy),
          kneeY - Math.cos(shA) * halfSh,
          z + rotZ(legX, dShZ, cy, sy),
          0.14 * s, c.shinLen, 0.17 * s, shA, yaw, 0,
        );

        const ankleY = kneeY - c.shinLen * Math.cos(shA);
        const ankleLZ = kneeLZ - c.shinLen * Math.sin(shA);
        const footLZ = ankleLZ + 0.06 * s;
        const footX = x + rotX(legX, footLZ, cy, sy);
        const footZ = z + rotZ(legX, footLZ, cy, sy);
        put(
          bodyMesh, b + S_FOOT_L + k * 3,
          footX, ankleY - 0.055 * s, footZ,
          c.footW, c.footH, c.footL, shA * 0.35, yaw, 0,
        );
        // lit sole edge, slightly proud of the shoe so it reads in silhouette
        put(
          glowMesh, g + G_SOLE_L + k,
          footX, ankleY - 0.055 * s - c.footH * 0.52, footZ,
          c.footW * 1.05, 0.02 * s, c.footL * 1.05,
          shA * 0.35, yaw, 0,
        );
        if (k === 0) {
          _fLowX = footX;
          _fLowY = ankleY;
          _fLowZ = footZ;
        } else if (ankleY < _fLowY) {
          _fLowX = footX;
          _fLowY = ankleY;
          _fLowZ = footZ;
        }
      }

      // ---- arms ------------------------------------------------------------
      for (let k = 0; k < 2; k++) {
        const side = k === 0 ? -1 : 1;
        const shoulderX = side * c.shoulderX;
        const ph = cycle + (k === 0 ? Math.PI : 0);
        let upA;
        let foreA;

        if (walk && moving) {
          const amp = c.gait === GAIT_BRISK ? 0.56 : c.gait === GAIT_STROLL ? 0.27 : 0.34;
          upA = -Math.sin(ph) * amp;
          foreA = upA - (c.gait === GAIT_BRISK ? 0.44 : 0.24);
          if (c.hasUmbrella && k === 1) {
            upA = -1.92;
            foreA = -1.6;
          } else if (c.hasPhone && k === 1) {
            upA = -0.72 + 0.035 * Math.sin(time * 1.8 + c.phase);
            foreA = -2.42;
          } else if (c.item !== ITEM_NONE && k === 0) {
            if (c.item === ITEM_TAKEOUT || c.item === ITEM_CARRIER) {
              upA = -0.48;
              foreA = -0.34;
            } else if (c.item === ITEM_FAN) {
              upA = -0.72;
              foreA = -1.2;
            } else if (c.item === ITEM_FLOWERS) {
              upA = -0.25;
              foreA = -0.35;
            } else if (c.item === ITEM_BOOK) {
              upA = -0.34;
              foreA = -1.05;
            }
          } else if (c.gait === GAIT_LIMP && k === 1) {
            upA = -Math.sin(ph) * 0.22;
            foreA = upA - 0.18;
          }
        } else if (!walk) {
          if (c.pose === POSE_PHONE) {
            if (k === 1) {
              upA = -0.78 + 0.05 * Math.sin(time * 1.5 + c.phase);
              foreA = -2.3;
            } else {
              upA = 0.04;
              foreA = -0.16;
            }
          } else if (c.pose === POSE_SMOKE) {
            if (k === 1) {
              const lift = 0.5 + 0.5 * Math.sin(time * 0.85 + c.phase);
              upA = -1.15 - lift * 0.85;
              foreA = -1.5 - lift * 0.32;
            } else {
              upA = 0.05;
              foreA = -0.1;
            }
          } else if (c.pose === POSE_UMBRELLA) {
            if (k === 1) {
              upA = -1.88 + 0.05 * Math.sin(time * 2.1 + c.phase);
              foreA = -1.62;
            } else {
              upA = 0.04;
              foreA = -0.08;
            }
          } else if (c.pose === POSE_LEAN) {
            if (k === 1) {
              upA = -2.28;
              foreA = -2.0;
            } else {
              upA = -0.32;
              foreA = -0.75;
            }
          } else if (c.pose === POSE_CROUCH) {
            upA = -1.02 + 0.05 * Math.sin(time * 1.1 + c.phase + k);
            foreA = -0.6;
          } else if (c.pose === POSE_DANCE) {
            const beat = Math.sin(time * 4.2 + c.phase + (k === 0 ? Math.PI : 0));
            upA = -0.55 - 0.75 * Math.max(0, beat);
            foreA = upA - 0.7 - 0.3 * Math.max(0, -beat);
          } else if (c.pose === POSE_BOW) {
            upA = -0.5;
            foreA = -0.16;
          } else if (c.pose === POSE_VENDOR) {
            const gest = Math.sin(time * 0.95 + c.phase + k * 0.7);
            upA = -0.95 + gest * 0.3;
            foreA = -1.25 + gest * 0.32;
            if (k === 0 && c.item === ITEM_LANTERN) {
              upA = -1.42 + gest * 0.08;
              foreA = -1.95;
            }
          } else if (c.pose === POSE_CHAT) {
            const gest = Math.sin(time * 0.8 + c.phase + k * 1.3);
            upA = -0.55 + gest * 0.26;
            foreA = -1.0 - gest * 0.3;
          } else {
            upA = k === 1 ? -0.15 : 0.04;
            foreA = upA - 0.12;
          }
        } else {
          // paused crosser
          upA = k === 1 ? -0.18 : 0.05;
          foreA = upA - 0.12;
        }

        const halfU = c.upperLen * 0.5;
        const upLZ = -Math.sin(upA) * halfU;
        put(
          bodyMesh, b + S_ARM_U_L + k * 2,
          x + rotX(shoulderX, upLZ, cy, sy),
          shoulderY - Math.cos(upA) * halfU,
          z + rotZ(shoulderX, upLZ, cy, sy),
          0.11 * s, c.upperLen, 0.12 * s, upA, yaw, -side * 0.05,
        );

        const elbowY = shoulderY - c.upperLen * Math.cos(upA);
        const elbowLZ = -Math.sin(upA) * c.upperLen;
        const halfF = c.foreLen * 0.5;
        const foreLZ = elbowLZ - Math.sin(foreA) * halfF;
        put(
          bodyMesh, b + S_ARM_F_L + k * 2,
          x + rotX(shoulderX, foreLZ, cy, sy),
          elbowY - Math.cos(foreA) * halfF,
          z + rotZ(shoulderX, foreLZ, cy, sy),
          0.1 * s, c.foreLen, 0.11 * s, foreA, yaw, -side * 0.04,
        );

        const endLZ = elbowLZ - Math.sin(foreA) * c.foreLen;
        const handY = elbowY - Math.cos(foreA) * c.foreLen;
        const handX = x + rotX(shoulderX, endLZ, cy, sy);
        const handZ = z + rotZ(shoulderX, endLZ, cy, sy);
        if (k === 0) {
          _hlx = handX;
          _hly = handY;
          _hlz = handZ;
        } else {
          _hrx = handX;
          _hry = handY;
          _hrz = handZ;
        }
      }

      // ---- wrist / cigarette / phone hand glow -----------------------------
      if (c.wristMode === 2) {
        const es = 0.04 * s + 0.014 * s * Math.sin(time * 4.2 + c.phase);
        put(glowMesh, g + G_WRIST, _hrx, _hry + 0.02, _hrz, es, es, es, 0, 0, 0);
      } else if (c.wristMode === 1) {
        put(glowMesh, g + G_WRIST, _hrx, _hry + 0.02, _hrz, 0.055 * s, 0.055 * s, 0.024 * s, 0, yaw, 0);
      }

      // ---- chest pin -------------------------------------------------------
      if (c.hasPin) {
        const pinLZ = c.torsoD * 0.58;
        put(
          glowMesh, g + G_PIN,
          x + rotX(-0.09 * s, pinLZ, cy, sy),
          hipY + torsoH * 0.68,
          z + rotZ(-0.09 * s, pinLZ, cy, sy),
          0.045 * s, 0.045 * s, 0.02 * s, 0, yaw, 0,
        );
      }

      // ---- backpack / shoulder bag / coat tail -----------------------------
      if (c.hasBackpack) {
        const packLZ = -(c.torsoD * 0.5 + 0.085 * s);
        put(
          bodyMesh, b + S_PACK,
          x + rotX(0, packLZ, cy, sy),
          hipY + torsoH * 0.58,
          z + rotZ(0, packLZ, cy, sy),
          c.torsoW * 0.78, c.torsoH * 0.55, 0.16 * s, 0, yaw, 0,
        );
      }
      if (c.hasBag) {
        const swing = (walk && moving ? 0.026 : 0.012) * Math.sin(cycle + 0.8);
        put(
          bodyMesh, b + S_BAG,
          x + rotX(c.shoulderX * 0.82, 0.06 * s + swing, cy, sy),
          hipY + c.torsoH * 0.16 - Math.abs(swing) * 0.4,
          z + rotZ(c.shoulderX * 0.82, 0.06 * s + swing, cy, sy),
          0.19 * s, 0.23 * s, 0.14 * s, swing * 0.5, yaw, swing * 0.6,
        );
        put(
          glowMesh, g + G_BAG,
          x + rotX(c.shoulderX * 0.82, 0.06 * s + swing + 0.075 * s, cy, sy),
          hipY + c.torsoH * 0.16 + 0.055 * s - Math.abs(swing) * 0.4,
          z + rotZ(c.shoulderX * 0.82, 0.06 * s + swing + 0.075 * s, cy, sy),
          0.08 * s, 0.018 * s, 0.02 * s, swing * 0.5, yaw, swing * 0.6,
        );
      }
      if (c.hasCoat) {
        const flap = walk && moving
          ? 0.1 * Math.sin(cycle + 0.6) + 0.06 * c.speed
          : 0.03 * Math.sin(time * 0.9 + c.phase);
        put(
          bodyMesh, b + S_COAT,
          x + rotX(0, -(c.torsoD * 0.5 + 0.02 * s), cy, sy),
          hipY - 0.04 * s,
          z + rotZ(0, -(c.torsoD * 0.5 + 0.02 * s), cy, sy),
          c.torsoW * 0.94, 0.28 * s, 0.06 * s, -0.2 - flap, yaw, 0,
        );
      }

      // ---- phone -----------------------------------------------------------
      if (c.phoneIdx >= 0) {
        const pY = _hry + 0.035 * s;
        put(
          phoneMesh, c.phoneIdx,
          _hrx, pY, _hrz,
          0.095 * s, 0.145 * s, 0.022 * s,
          -0.35, yaw + 0.16, 0.04,
        );
        if (c.faceLight) {
          const pulse = 0.85 + 0.25 * Math.sin(time * 2.1 + c.phase);
          put(
            glowMesh, g + G_FACE,
            headWX + Math.sin(headYaw) * c.headD * 0.62,
            headY - c.headH * 0.08,
            headWZ + Math.cos(headYaw) * c.headD * 0.62,
            0.2 * s * pulse, 0.16 * s * pulse, 0.02 * s,
            headPitch, headYaw, 0,
          );
        }
      }

      // ---- held items ------------------------------------------------------
      if (c.item !== ITEM_NONE) {
        const swing = (walk && moving ? 0.02 : 0.006) * Math.sin(cycle * 1.2 + c.phase);
        if (c.item === ITEM_TAKEOUT) {
          put(
            bodyMesh, b + S_ITEM,
            _hlx, _hly + 0.12 * s + swing, _hlz,
            0.2 * s, 0.24 * s, 0.2 * s,
            0.03, yaw + 0.15, 0.04,
          );
          put(
            bodyMesh, b + S_ITEM2,
            _hlx, _hly + 0.25 * s + swing, _hlz,
            0.21 * s, 0.045 * s, 0.21 * s,
            0.03, yaw + 0.15, 0.04,
          );
        } else if (c.item === ITEM_SKATE) {
          put(
            bodyMesh, b + S_ITEM,
            x + rotX(c.shoulderX * 1.16, -0.03 * s, cy, sy),
            hipY + c.torsoH * 0.28 + swing,
            z + rotZ(c.shoulderX * 1.16, -0.03 * s, cy, sy),
            0.07 * s, 0.7 * s, 0.2 * s,
            0.16, yaw, -0.25 - leanZ * 0.4,
          );
          put(
            bodyMesh, b + S_ITEM2,
            x + rotX(c.shoulderX * 1.16, -0.09 * s, cy, sy),
            hipY + c.torsoH * 0.05 + swing,
            z + rotZ(c.shoulderX * 1.16, -0.09 * s, cy, sy),
            0.08 * s, 0.08 * s, 0.2 * s,
            0.16, yaw, -0.25 - leanZ * 0.4,
          );
        } else if (c.item === ITEM_LANTERN) {
          const lm = c.heroKind === HERO_LANTERN ? 1.55 : 1;
          const lx = _hlx;
          const ly = _hly - 0.18 * s * lm + swing;
          const lz = _hlz;
          put(bodyMesh, b + S_ITEM, lx, ly, lz, 0.15 * s * lm, 0.22 * s * lm, 0.15 * s * lm, swing, yaw, 0);
          const lp = 0.85 + 0.22 * Math.sin(time * 4.5 + c.phase);
          put(glowMesh, g + G_ITEM, lx, ly, lz, 0.11 * s * lp * lm, 0.16 * s * lp * lm, 0.11 * s * lm, 0, yaw, 0);
        } else if (c.item === ITEM_CARRIER) {
          put(
            bodyMesh, b + S_ITEM,
            _hlx, _hly + 0.13 * s + swing, _hlz,
            0.28 * s, 0.26 * s, 0.4 * s,
            0, yaw, 0.03,
          );
          put(
            bodyMesh, b + S_ITEM2,
            _hlx, _hly + 0.29 * s + swing, _hlz,
            0.16 * s, 0.05 * s, 0.03 * s,
            0, yaw, 0,
          );
          put(
            glowMesh, g + G_ITEM,
            _hlx + rotX(0, 0.205 * s, cy, sy),
            _hly + 0.13 * s + swing,
            _hlz + rotZ(0, 0.205 * s, cy, sy),
            0.14 * s, 0.03 * s, 0.01 * s,
            0, yaw, 0,
          );
        } else if (c.item === ITEM_FAN) {
          const spin = time * 5.2 + c.phase;
          put(
            bodyMesh, b + S_ITEM,
            _hlx, _hly + 0.02 + swing, _hlz - 0.03,
            0.22 * s, 0.22 * s, 0.025 * s,
            0.15, yaw, spin,
          );
          put(
            glowMesh, g + G_ITEM,
            _hlx, _hly + 0.02 + swing, _hlz - 0.03,
            0.17 * s, 0.17 * s, 0.03 * s,
            0.15, yaw, spin,
          );
        } else if (c.item === ITEM_CANE) {
          const caneLen = Math.max(0.35, _hly - SW_Y);
          put(
            bodyMesh, b + S_ITEM,
            _hlx, SW_Y + caneLen * 0.5, _hlz,
            0.028 * s, caneLen, 0.028 * s,
            0.14, yaw, -0.12,
          );
          put(
            bodyMesh, b + S_ITEM2,
            _hlx, _hly + 0.01, _hlz,
            0.07 * s, 0.04 * s, 0.07 * s,
            0.14, yaw, -0.12,
          );
        } else if (c.item === ITEM_FLOWERS) {
          put(
            bodyMesh, b + S_ITEM,
            _hlx, _hly + 0.1 * s, _hlz,
            0.03 * s, 0.26 * s, 0.03 * s,
            0.15, yaw, 0.08,
          );
          put(
            bodyMesh, b + S_ITEM2,
            _hlx, _hly + 0.24 * s, _hlz,
            0.12 * s, 0.1 * s, 0.12 * s,
            0.15, yaw, 0.08,
          );
        } else if (c.item === ITEM_BOOK) {
          put(
            bodyMesh, b + S_ITEM,
            _hlx, _hly + 0.06 * s, _hlz,
            0.18 * s, 0.24 * s, 0.04 * s,
            0.32, yaw + 0.3, 0.1,
          );
          put(
            bodyMesh, b + S_ITEM2,
            _hlx, _hly + 0.06 * s, _hlz,
            0.185 * s, 0.03 * s, 0.045 * s,
            0.32, yaw + 0.3, 0.1,
          );
        }
      }

      // ---- umbrella --------------------------------------------------------
      if (c.umbIdx >= 0) {
        const uLX = 0.03 * s;
        const uLZ = 0.02 * s;
        const ux = x + rotX(uLX, uLZ, cy, sy) + (_hrx - x) * 0.35;
        const uz = z + rotZ(uLX, uLZ, cy, sy) + (_hrz - z) * 0.35;
        const umbY = headY + c.headH * 0.5 + 0.32 * s + bob * 0.6;
        const shakeBurst = c.pose === POSE_UMBRELLA
          ? Math.pow(Math.max(0, Math.sin(time * 0.37 + c.phase * 1.7)), 8)
          : 0;
        const shake = shakeBurst * 0.22 * Math.sin(time * 8.5 + c.phase);
        const tiltX = 0.06 * Math.sin(time * 1.7 + c.phase * 2.1) + gust * 0.16 + shake;
        const tiltZ = 0.07 * Math.sin(time * 1.3 + c.phase * 3.7) - gust * 0.14 + shake * 0.5;
        const us = s * c.umbScale;
        put(canopyMesh, c.umbIdx, ux, umbY, uz, us, us, us, tiltX, yaw, tiltZ);
        put(rimMesh, c.umbIdx, ux, umbY - 0.15 * us, uz, us, us, us, tiltX, yaw, tiltZ);

        const baseY = umbY - 0.15 * us;
        const shaftLen = baseY - _hry;
        if (shaftLen > 0.16) {
          put(
            bodyMesh, b + S_SHAFT,
            (_hrx + ux) * 0.5, _hry + shaftLen * 0.5, (_hrz + uz) * 0.5,
            0.024 * s, shaftLen, 0.024 * s, 0, yaw, 0,
          );
        }

        for (let d = 0; d < c.dripN; d++) {
          const fall = (time * 1.35 + c.phase * 0.4 + d * 0.37) % 1;
          const ang = c.phase * 3.3 + d * 2.09;
          const dx = Math.cos(ang) * 0.58 * s;
          const dz = Math.sin(ang) * 0.58 * s;
          const dropY = umbY - 0.12 * s - fall * Math.max(0.08, umbY - SW_Y - 0.2);
          put(
            fxMesh, c.fxBase + c.wispN + d,
            ux + rotX(dx, dz, cy, sy) * (1 - fall * 0.25),
            dropY,
            uz + rotZ(dx, dz, cy, sy) * (1 - fall * 0.25),
            0.025 * s, 0.045 * s + fall * 0.05, 0.025 * s, 0, yaw, 0,
          );
        }
      } else {
        for (let d = 0; d < c.dripN; d++) {
          put(fxMesh, c.fxBase + c.wispN + d, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        }
      }

      // ---- smoke / steam wisps --------------------------------------------
      if (c.wispN > 0) {
        const baseX = c.pose === POSE_VENDOR ? _hlx : _hrx;
        const baseY = (c.pose === POSE_VENDOR ? _hly + 0.2 * s : _hry + 0.04);
        const baseZ = c.pose === POSE_VENDOR ? _hlz : _hrz;
        for (let w = 0; w < c.wispN; w++) {
          const rise = (time * 0.3 + c.phase * 0.13 + w * 0.29) % 1;
          const ws = (0.022 + rise * 0.055) * s;
          put(
            fxMesh, c.fxBase + w,
            baseX + Math.sin(time * 0.9 + c.phase + w * 2.1) * (0.02 + rise * 0.16) * s,
            baseY + rise * 0.72 * s,
            baseZ + Math.cos(time * 0.7 + c.phase * 1.3 + w * 1.7) * (0.02 + rise * 0.12) * s,
            ws, ws * 1.24, ws,
            0.2 * Math.sin(time * 1.2 + w), 0, 0.2 * Math.cos(time + w),
          );
        }
      }

      // ---- splash ring at planted foot ------------------------------------
      if (c.ringIdx >= 0) {
        if (walk && moving) {
          const pulse = 0.65 + 0.55 * Math.max(0, Math.sin(cycle * 2 + 0.4));
          const rs = 0.9 + 1.9 * pulse;
          put(
            ringMesh, c.ringIdx,
            _fLowX, SW_Y + 0.008, _fLowZ,
            rs, 1, rs,
            0, 0, 0,
          );
        } else {
          put(ringMesh, c.ringIdx, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        }
      }
    }

    // ---- cats --------------------------------------------------------------
    for (let i = 0; i < cats.length; i++) {
      const cat = cats[i];
      const spec = cat.spec;
      const b = cat.bodyBase;
      const walkC = time * 3.4 + cat.phase;
      const dirCos = Math.cos(time * 0.36 + cat.phase);
      const walking = !spec.sit;
      const dir = dirCos >= 0 ? 1 : -1;
      const yaw = spec.sit ? 1.15 : dir > 0 ? 0 : Math.PI;
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const z = spec.sit ? cat.z0 : cat.z0 + Math.sin(time * 0.36 + cat.phase) * spec.roam;
      const baseY = SW_Y + 0.135;
      const bob = walking ? 0.012 * Math.sin(walkC * 2 + 0.6) : 0.006 * Math.sin(time * 1.5 + cat.phase);
      const sitAmt = spec.sit ? (0.72 + 0.28 * (0.5 + 0.5 * Math.sin(time * 0.42 + cat.phase))) : 0;
      const bodyY = baseY + bob - sitAmt * 0.045;
      const headY = bodyY + 0.12 + sitAmt * 0.05;
      const groom = spec.sit ? Math.max(0, Math.sin(time * 0.36 + cat.phase + 1.2)) : 0;
      const tailSway = Math.sin(time * (walking ? 2.4 : 0.9) + cat.phase);
      const tailUp = spec.sit ? 0.6 + 0.16 * tailSway : 0.18 + 0.08 * Math.abs(tailSway);

      put(bodyMesh, b + C_BODY, cat.x, bodyY, z, 0.27, 0.21 - sitAmt * 0.06, 0.5, 0, yaw, 0);
      put(
        bodyMesh, b + C_HEAD,
        cat.x + rotX(0, 0.27, cy, sy) + (groom > 0.4 ? Math.cos(yaw) * 0.08 : 0),
        headY + (groom > 0.4 ? -0.03 : 0.01),
        z + rotZ(0, 0.27, cy, sy) + (groom > 0.4 ? -Math.sin(yaw) * 0.08 : 0),
        0.19, 0.17, 0.19,
        0.06 + groom * 0.45 * tailSway, yaw + groom * 0.5, 0,
      );
      for (let e = 0; e < 2; e++) {
        const ex = e === 0 ? -0.055 : 0.055;
        put(
          bodyMesh, b + C_EAR_L + e,
          cat.x + rotX(ex, 0.27, cy, sy),
          headY + 0.1,
          z + rotZ(ex, 0.27, cy, sy),
          0.045, 0.085, 0.045,
          0, yaw, 0,
        );
      }

      // three-segment tail
      let tx = cat.x;
      let tz = z;
      let ty = bodyY + 0.06;
      let txOff = 0;
      let tzOff = -0.3;
      for (let sgm = 0; sgm < 3; sgm++) {
        const segLen = 0.16;
        txOff += Math.sin(yaw) * -0.001;
        tzOff -= 0.01;
        const bendX = Math.sin(yaw + Math.PI / 2) * (0.035 + sgm * 0.045) * tailSway;
        const bendZ = Math.cos(yaw + Math.PI / 2) * (0.035 + sgm * 0.045) * tailSway;
        tx = cat.x + rotX(txOff + bendX, tzOff, cy, sy);
        tz = z + rotZ(txOff + bendX, tzOff, cy, sy);
        ty = bodyY + 0.06 + sgm * segLen * tailUp;
        put(
          bodyMesh, b + C_TAIL1 + sgm,
          tx, ty, tz,
          0.05 - sgm * 0.006, 0.16, 0.05 - sgm * 0.006,
          0.5 + sgm * 0.22, yaw + tailSway * (0.3 + sgm * 0.16), 0,
        );
        tzOff += bendZ * 0.4;
        txOff += bendX * 0.4;
      }

      // legs: diagonal pairs while walking, tucked while sitting
      for (let l = 0; l < 4; l++) {
        const lx = l % 2 === 0 ? -0.085 : 0.085;
        const lz = l < 2 ? 0.17 : -0.15;
        const off = l === 0 || l === 3 ? 0 : Math.PI;
        let swing = walking ? Math.sin(walkC + off) * 0.5 : 0;
        let legY = SW_Y + 0.075;
        let legLen = 0.14;
        let rot = swing;
        if (spec.sit) {
          if (l < 2) {
            legY = SW_Y + 0.1;
            legLen = 0.18;
            rot = 0.1;
          } else {
            legY = SW_Y + 0.07;
            legLen = 0.1;
            rot = -1.15;
          }
        } else if (groom > 0.6 && l === 1) {
          legY += 0.14 + 0.03 * Math.sin(time * 5 + cat.phase);
          legLen = 0.2;
          rot = -0.85;
        }
        put(
          bodyMesh, b + C_LEG_FL + l,
          cat.x + rotX(lx, lz, cy, sy),
          legY, z + rotZ(lx, lz, cy, sy),
          0.05, legLen, 0.055,
          rot, yaw, 0,
        );
      }

      put(
        glowMesh, cat.glowIdx,
        cat.x + rotX(0, 0.355, cy, sy),
        headY + 0.035,
        z + rotZ(0, 0.355, cy, sy),
        0.12, 0.028, 0.012,
        0, yaw + groom * 0.35, 0,
      );
    }

    // ---- puddle ripples ----------------------------------------------------
    for (let p = 0; p < PUDDLES.length; p++) {
      const pu = PUDDLES[p];
      const y = (pu.road ? 0 : SW_Y) + 0.012;
      for (let j = 0; j < 2; j++) {
        const ph = (time * (0.55 + j * 0.13) + p * 0.27 + j * 0.5) % 1;
        const rs = 0.7 + ph * (2.6 + pu.r * 2.4);
        put(
          ringMesh, puddleRingBase + p * 2 + j,
          pu.x, y, pu.z,
          rs, 1, rs,
          0, 0, 0,
        );
      }
    }

    // ---- drones ------------------------------------------------------------
    for (let i = 0; i < drones.length; i++) {
      const d = drones[i];
      const spec = d.spec;
      const x = spec.x + Math.sin(time * 0.25 + spec.phase) * spec.ax;
      const y = spec.y + Math.sin(time * 0.7 + spec.phase * 1.7) * spec.ay;
      const z = spec.z + Math.cos(time * 0.21 + spec.phase) * spec.az;
      const yaw = time * 0.35 + spec.phase;
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const flick = 0.5 + 0.5 * Math.sin(time * 2.6 + spec.phase);
      const blinkL = Math.sin(time * 3.1 + spec.phase) > 0.2 ? 1 : 0.15;
      const blinkR = Math.sin(time * 3.1 + spec.phase + Math.PI) > 0.2 ? 1 : 0.15;

      put(glowMesh, d.hullIdx, x, y, z, 0.3, 0.09, 0.3, 0.08, yaw, 0.05);
      const lightScale = 0.025 + 0.06 * flick;
      put(glowMesh, d.underIdx, x, y - 0.14, z, lightScale, lightScale, lightScale, 0, 0, 0);
      put(
        glowMesh, d.navLIdx,
        x + rotX(-0.2, 0.1, cy, sy), y + 0.03, z + rotZ(-0.2, 0.1, cy, sy),
        0.035 * blinkL, 0.022, 0.035 * blinkL, 0, yaw, 0,
      );
      put(
        glowMesh, d.navRIdx,
        x + rotX(0.2, 0.1, cy, sy), y + 0.03, z + rotZ(0.2, 0.1, cy, sy),
        0.035 * blinkR, 0.022, 0.035 * blinkR, 0, yaw, 0,
      );

      // rotors: four mounts, two crossed blades each
      for (let r = 0; r < 4; r++) {
        const rx = r === 0 || r === 1 ? -0.22 : 0.22;
        const rz = r < 2 ? -0.2 : 0.2;
        const wx = x + rotX(rx, rz, cy, sy);
        const wz = z + rotZ(rx, rz, cy, sy);
        const spin = time * (26 + r * 0.7) + spec.phase + r * 0.8;
        for (let blade = 0; blade < 2; blade++) {
          put(
            rotorMesh, d.rotorIdx + r * 2 + blade,
            wx, y + 0.07, wz,
            0.38, 0.012, 0.04,
            0, yaw + spin + blade * Math.PI * 0.5, 0,
          );
        }
      }

      const sweep = time * (0.55 + spec.spin * 0.12) + spec.phase;
      put(beamMesh, d.beamIdx, x, y - 0.05, z, 0.7, 1, 0.7, 0.34, sweep, 0);

      d.sprite.position.set(x, y - 0.04, z);
      d.sprite.material.opacity = (0.22 + 0.55 * flick) * (0.7 + 0.3 * blinkL);
    }

    // phone screen glow (material uniform only)
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.8);
    phoneMat.color.setRGB(0.55 + 0.55 * pulse, 1.1 + 0.6 * pulse, 1.5 + 0.6 * pulse);

    bodyMesh.instanceMatrix.needsUpdate = true;
    glowMesh.instanceMatrix.needsUpdate = true;
    phoneMesh.instanceMatrix.needsUpdate = true;
    canopyMesh.instanceMatrix.needsUpdate = true;
    rimMesh.instanceMatrix.needsUpdate = true;
    fxMesh.instanceMatrix.needsUpdate = true;
    ringMesh.instanceMatrix.needsUpdate = true;
    rotorMesh.instanceMatrix.needsUpdate = true;
    beamMesh.instanceMatrix.needsUpdate = true;
  }

  update(0);

  return { group, update };
}
