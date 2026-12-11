import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LAYOUT, buildingCenterX } from '../layout.js';
import {
  PALETTE,
  mulberry32,
  makeCanvas,
  canvasTexture,
  jpFont,
  drawVerticalText,
  neonGlowTexture,
  glowSprite,
} from '../util/pixel.js';

// Everything above the shopfronts: roof hardware, a pedestrian skybridge, tangled
// high-tension cables with lanterns/flags, night birds, steam and floating kanji.
// Static kit is instanced; only beads, flags, laundry, birds and steam animate.
export function createRooftops() {
  const group = new THREE.Group();
  group.name = 'rooftops';

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rand = mulberry32(0x0d05eed);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const _e = new THREE.Euler();
  const _v = new THREE.Vector3();

  // ---------------------------------------------------------------- materials
  const matStruct = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.58,
    metalness: 0.52,
    emissive: 0x060c14,
    emissiveIntensity: 0.65,
  });
  const matDish = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.3,
    metalness: 0.85,
    emissive: 0x101822,
    emissiveIntensity: 0.4,
  });
  const matPanel = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const matTrim = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const matPlant = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const matUmbrella = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const matDoor = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const matFan = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const matBead = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const matFlag = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false });
  const matCloth = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false });
  const matLine = new THREE.LineBasicMaterial({ color: 0x05080d, transparent: true, opacity: 0.96 });
  const matCrow = new THREE.MeshBasicMaterial({ color: 0x05080e, side: THREE.DoubleSide });
  const matSteam = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.17,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const matBridge = new THREE.MeshStandardMaterial({
    color: 0x0a0e15,
    roughness: 0.48,
    metalness: 0.7,
    emissive: 0x05090f,
    emissiveIntensity: 0.7,
  });
  const matGlow = new THREE.MeshBasicMaterial({
    map: neonGlowTexture('#ffffff', 64),
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  // ---------------------------------------------------------------- geometries
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const mastGeo = new THREE.CylinderGeometry(0.45, 0.7, 1, 6);
  const tankGeo = new THREE.CylinderGeometry(1, 1, 1, 10);
  const dishGeo = new THREE.CylinderGeometry(0.95, 0.18, 0.32, 12, 1, true);
  const planeGeo = new THREE.PlaneGeometry(1, 1);
  const fanGeo = new THREE.CircleGeometry(1, 12);
  const beadGeo = new THREE.SphereGeometry(1, 6, 4);
  const plantGeo = new THREE.IcosahedronGeometry(1, 0);
  const umbrellaGeo = new THREE.ConeGeometry(1, 1, 8);
  const ventGeo = new THREE.CylinderGeometry(0.75, 1, 1, 8);

  // ---------------------------------------------------------------- specs
  const masts = [];
  const arms = [];
  const dishes = [];
  const tanks = [];
  const sheds = [];
  const doors = [];
  const trims = [];
  const acs = [];
  const fans = [];
  const panels = [];
  const plants = [];
  const umbrellas = [];
  const beads = [];
  const flagSpecs = [];
  const laundry = [];
  const perch = [];
  const ventSpecs = [];
  const puffSpecs = [];
  const beaconSpecs = [];
  const birds = [];
  const linePos = [];

  const laundryIds = new Set(['r03', 'l04', 'r06', 'r08', 'l06', 'l08']);

  // ---------------------------------------------------------------- buildings
  for (let i = 0; i < LAYOUT.buildings.length; i++) {
    const b = LAYOUT.buildings[i];
    const sx = b.side === 'R' ? 1 : -1;
    const cx = buildingCenterX(b);
    const bx = cx + sx * b.d * 0.13;
    const hx = b.d * 0.16;
    const hz = b.w * 0.25;
    const roofY = b.h;
    const rb = mulberry32(0x9e3779 + i * 7919);
    const px = (u) => bx + u * 2 * hx;
    const pz = (v) => b.z + v * 2 * hz;

    // ---- antenna mast with cross arms, optional dish and beacon
    let mastTop = null;
    if (rb() < 0.74) {
      const mx = px((rb() - 0.5) * 1.3);
      const mz = pz((rb() - 0.5) * 1.3);
      const mh = 2.8 + rb() * 7.2;
      const mr = 0.09 + rb() * 0.09;
      masts.push({ x: mx, z: mz, y: roofY, h: mh, r: mr, hex: 0x151c26 });
      const nArm = 1 + ((rb() * 2) | 0);
      for (let k = 0; k < nArm; k++) {
        arms.push({
          x: mx,
          y: roofY + mh * (0.48 + k * 0.17),
          z: mz,
          len: 0.9 + rb() * 1.1,
          ry: rb() * Math.PI,
        });
      }
      mastTop = { x: mx, y: roofY + mh, z: mz };
      if (rb() < 0.52) {
        beads.push({
          x: mx,
          y: roofY + mh + 0.13,
          z: mz,
          r: 0.1 + rb() * 0.05,
          hex: PALETTE.red,
          phase: rb() * TAU,
          sway: 0,
          blink: 0.7,
          speed: 1.6 + rb() * 2.2,
        });
      }
      if (rb() < 0.42) {
        const u = (rb() - 0.5) * 1.4;
        dishes.push({
          x: mx + Math.cos(u) * 0.7,
          y: roofY + mh * (0.58 + rb() * 0.24),
          z: mz + Math.sin(u) * 0.7,
          rx: -0.55 - rb() * 0.7,
          ry: rb() * TAU,
          s: 0.7 + rb() * 0.8,
        });
      }
      if (rb() < 0.3) {
        perch.push({ x: mx, y: roofY + mh + 0.02, z: mz, ry: rb() * TAU, s: 0.9 + rb() * 0.5 });
      }
    }

    // ---- free-standing dish on a short stand
    if (rb() < 0.24) {
      const dx = px((rb() - 0.5) * 1.2);
      const dz = pz((rb() - 0.5) * 1.2);
      const dh = 0.8 + rb() * 0.8;
      masts.push({ x: dx, z: dz, y: roofY, h: dh, r: 0.06, hex: 0x1a222d });
      dishes.push({
        x: dx,
        y: roofY + dh + 0.12,
        z: dz,
        rx: -0.7 - rb() * 0.5,
        ry: rb() * TAU,
        s: 0.6 + rb() * 0.6,
      });
    }

    // ---- water tank on a leg stand
    if (rb() < 0.28) {
      const tx = px((rb() - 0.5) * 0.9);
      const tz = pz((rb() - 0.5) * 0.9);
      const tr = 0.85 + rb() * 0.95;
      const th = 1.4 + rb() * 1.1;
      masts.push(
        { x: tx, z: tz, y: roofY, h: 0.45, r: 0.07, hex: 0x1c242e },
        { x: tx, z: tz, y: roofY + 0.35 + th + 0.05, h: 0.08, r: tr * 0.6, hex: 0x232c37 }
      );
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * TAU + 0.4;
        masts.push({
          x: tx + Math.cos(a) * tr * 0.7,
          z: tz + Math.sin(a) * tr * 0.7,
          y: roofY,
          h: 0.42,
          r: 0.05,
          hex: 0x1c242e,
        });
      }
      tanks.push({ x: tx, y: roofY + 0.4 + th * 0.5, z: tz, r: tr, h: th, hex: 0x1a232e });
      const rimY = roofY + 0.4 + th - 0.1;
      trims.push(
        { x: tx, y: rimY, z: tz, sx: tr * 2.02, sy: 0.028, sz: 0.035, hex: 0x5bc8e8, gain: 0.35 },
        { x: tx, y: rimY, z: tz, sx: 0.035, sy: 0.028, sz: tr * 2.02, hex: 0x5bc8e8, gain: 0.35 }
      );
    }

    // ---- elevator shed / stair bulkhead with a lit doorway
    if (rb() < 0.45) {
      const sw = 2.2 + rb() * 1.9;
      const sd = 2.2 + rb() * 1.6;
      const sh = 2.0 + rb() * 1.2;
      const sxp = px((rb() - 0.5) * 0.9);
      const szp = pz((rb() - 0.5) * 0.8);
      sheds.push({ x: sxp, y: roofY + sh * 0.5, z: szp, w: sw, h: sh, d: sd, hex: 0x121923 });
      doors.push({
        x: sxp,
        y: roofY + 0.9,
        z: szp + sd * 0.5 + 0.015,
        w: 0.8 + rb() * 0.28,
        h: 1.55,
        hex: rb() < 0.5 ? PALETTE.amber : PALETTE.cyan,
      });
      trims.push({
        x: sxp,
        y: roofY + sh + 0.03,
        z: szp,
        sx: sw + 0.16,
        sy: 0.05,
        sz: sd + 0.16,
        hex: b.shop.glow,
        gain: 0.7,
      });
    }

    // ---- rooftop AC arrays
    const nAC = 1 + ((rb() * 4) | 0);
    for (let k = 0; k < nAC; k++) {
      const aw = 0.85 + rb() * 0.7;
      const ah = 0.5 + rb() * 0.45;
      const ad = 0.65 + rb() * 0.5;
      const ax = px((rb() - 0.5) * 1.5);
      const az = pz((rb() - 0.5) * 1.51);
      acs.push({ x: ax, y: roofY + 0.16 + ah * 0.5, z: az, w: aw, h: ah, d: ad, hex: 0x28313b });
      fans.push({ x: ax, y: roofY + 0.16 + ah * 0.5, z: az + ad * 0.5 + 0.015, r: Math.min(aw, ah) * 0.33 });
      if (rb() < 0.55) {
        trims.push({
          x: ax,
          y: roofY + 0.16 + ah + 0.015,
          z: az,
          sx: aw * 0.55,
          sy: 0.028,
          sz: 0.045,
          hex: PALETTE.cyan,
          gain: 0.8,
        });
      }
      if (rb() < 0.12) {
        perch.push({ x: ax, y: roofY + 0.16 + ah + 0.06, z: az, ry: rb() * TAU, s: 0.75 + rb() * 0.4 });
      }
    }

    // ---- solar array
    if (rb() < 0.38) {
      const n = 2 + ((rb() * 3) | 0);
      const tilt = -0.2 - rb() * 0.16;
      for (let k = 0; k < n; k++) {
        const u = n === 1 ? 0 : -0.8 + (1.6 * k) / (n - 1);
        const w = 1.9 + rb() * 0.7;
        const d = 1.05 + rb() * 0.45;
        const p = {
          x: px(u * 0.85 + (rb() - 0.5) * 0.18),
          y: roofY + 0.5,
          z: pz((rb() - 0.5) * 0.7),
          w,
          d,
          rx: tilt,
          ry: sx * 0.12 + rb() * 0.3,
          hex: 0x08212e,
        };
        panels.push(p);
        masts.push(
          { x: p.x - w * 0.34, z: p.z, y: roofY, h: 0.5, r: 0.028, hex: 0x1c242e },
          { x: p.x + w * 0.34, z: p.z, y: roofY, h: 0.5, r: 0.028, hex: 0x1c242e }
        );
        _v.set(0, 0.05, d * 0.5).applyEuler(_e.set(p.rx, p.ry, 0));
        trims.push({
          x: p.x + _v.x,
          y: p.y + _v.y,
          z: p.z + _v.z,
          sx: w,
          sy: 0.025,
          sz: 0.035,
          hex: PALETTE.cyan,
          gain: 0.45,
          rx: p.rx,
          ry: p.ry,
        });
      }
    }

    // ---- pocket garden / patio on lower roofs
    if (rb() < 0.19 && b.h < 28) {
      const nPlant = 7 + ((rb() * 5) | 0);
      for (let k = 0; k < nPlant; k++) {
        const sc = 0.35 + rb() * 0.7;
        plants.push({
          x: px((rb() - 0.5) * 1.5),
          y: roofY + sc * 0.25,
          z: pz((rb() - 0.5) * 1.5),
          s: sc,
          hex: [0x0e3524, 0x14513a, 0x1c2f22, 0x26764a][(rb() * 4) | 0],
        });
      }
      const umb = {
        x: px((rb() - 0.5) * 0.7),
        z: pz((rb() - 0.5) * 0.7),
        y: roofY + 1.7,
        hex: 0x33251f,
      };
      umbrellas.push(umb);
      masts.push({ x: umb.x, z: umb.z, y: roofY, h: 1.62, r: 0.045, hex: 0x232b35 });
      const nLight = 12 + ((rb() * 7) | 0);
      for (let k = 0; k < nLight; k++) {
        const a = (k / nLight) * TAU;
        beads.push({
          x: umb.x + Math.cos(a) * (0.7 + rb() * 0.5),
          y: roofY + 0.32 + rb() * 0.25,
          z: umb.z + Math.sin(a) * (0.7 + rb() * 0.5),
          r: 0.055 + rb() * 0.03,
          hex: rb() < 0.7 ? PALETTE.amber : PALETTE.lime,
          phase: rb() * TAU,
          sway: 0.02,
          blink: 0.25,
          speed: 1.4 + rb() * 1.5,
        });
      }
      beads.push({
        x: umb.x,
        y: roofY + 1.95,
        z: umb.z,
        r: 0.08,
        hex: PALETTE.amber,
        phase: rb() * TAU,
        sway: 0,
        blink: 0.3,
        speed: 2.1,
      });
    }

    // ---- steam vent
    if (rb() < 0.2 && b.h > 23) {
      const vx = px((rb() - 0.5) * 1.1);
      const vz = pz((rb() - 0.5) * 1.1);
      const vh = 0.7 + rb() * 0.6;
      ventSpecs.push({ x: vx, y: roofY + vh * 0.5, z: vz, h: vh, hex: 0x2a3138 });
      for (let k = 0; k < 3; k++) {
        puffSpecs.push({
          x: vx,
          y: roofY + vh + 0.2,
          z: vz,
          phase: k / 3 + rb() * 0.22,
          dx: (rb() - 0.5) * 0.5,
          dz: (rb() - 0.5) * 0.5,
          s: 0.8 + rb() * 0.5,
        });
      }
    }

    // ---- laundry line stretched along the parapet
    if (laundryIds.has(b.id)) {
      const lx = sx * (LAYOUT.facadeX - 0.28);
      const ly = roofY + 1.9;
      const z0 = b.z - b.w * 0.36;
      const z1 = b.z + b.w * 0.36;
      masts.push(
        { x: lx, z: z0, y: roofY, h: 2.0, r: 0.038, hex: 0x1a222b },
        { x: lx, z: z1, y: roofY, h: 2.0, r: 0.038, hex: 0x1a222b }
      );
      const segs = 14;
      let prevX = lx;
      let prevY = ly;
      let prevZ = z0;
      for (let k = 1; k <= segs; k++) {
        const u = k / segs;
        const z = z0 + (z1 - z0) * u;
        const y = ly - Math.sin(u * Math.PI) * 0.32;
        linePos.push(prevX, prevY, prevZ, lx, y, z);
        prevX = lx;
        prevY = y;
        prevZ = z;
      }
      const ry = b.side === 'R' ? -Math.PI / 2 + 0.58 : Math.PI / 2 - 0.58;
      const nCloth = 6 + ((rb() * 4) | 0);
      for (let k = 0; k < nCloth; k++) {
        const u = 0.1 + (0.8 * (k + 0.5)) / nCloth;
        const z = z0 + (z1 - z0) * u;
        const ropeY = ly - Math.sin(u * Math.PI) * 0.32;
        const h = 0.65 + rb() * 0.55;
        const w = 0.42 + rb() * 0.32;
        laundry.push({
          x: lx + sx * 0.03,
          y: ropeY - h * 0.5 - 0.06,
          z,
          w,
          h,
          ry,
          phase: rb() * TAU,
          hex: [0x46586a, 0x7d8b98, 0x6b4a55, 0x8a7f68, 0x3d5a68][(rb() * 5) | 0],
        });
        linePos.push(lx, ropeY, z, lx, ropeY - 0.06, z);
      }
    }
  }

  // ---------------------------------------------------------------- end-wall skyline
  masts.push({ x: -26, z: -131.1, y: 58, h: 15, r: 0.17, hex: 0x151d28 });
  masts.push({ x: 22, z: -131.2, y: 58, h: 10, r: 0.12, hex: 0x151d28 });
  arms.push({ x: -26, y: 58 + 11.5, z: -131.1, len: 3.4, ry: 0.2 });
  arms.push({ x: 22, y: 58 + 8.2, z: -131.2, len: 2.4, ry: 1.3 });
  beads.push({
    x: -26,
    y: 73.1,
    z: -131.1,
    r: 0.18,
    hex: PALETTE.red,
    phase: 0.7,
    sway: 0,
    blink: 0.8,
    speed: 1.4,
  });
  beads.push({
    x: 22,
    y: 68.2,
    z: -131.2,
    r: 0.14,
    hex: PALETTE.cyan,
    phase: 2.1,
    sway: 0,
    blink: 0.5,
    speed: 1.1,
  });

  // ---------------------------------------------------------------- cable spans
  function nearestSide(side, z) {
    let best = null;
    let bd = Infinity;
    for (let i = 0; i < LAYOUT.buildings.length; i++) {
      const b = LAYOUT.buildings[i];
      if (b.side !== side) continue;
      const a = b.z - b.w * 0.5;
      const c = b.z + b.w * 0.5;
      const dd = z < a ? a - z : z > c ? z - c : 0;
      if (dd < bd) {
        bd = dd;
        best = b;
      }
    }
    return best;
  }

  const spanDefs = [
    { za: 8, zb: 5, style: 'lanterns' },
    { za: -6, zb: -3, style: 'mixed' },
    { za: -20, zb: -17, style: 'flags' },
    { za: -34, zb: -31, style: 'lanterns' },
    { za: -48, zb: -51, style: 'mixed' },
    { za: -63, zb: -60, style: 'flags' },
    { za: -80, zb: -77, style: 'lanterns' },
    { za: -96, zb: -93, style: 'mixed' },
    { za: -112, zb: -115, style: 'flags' },
    { za: -125, zb: -122, style: 'lanterns' },
  ];

  function catenaryY(y0, y1, sag, u) {
    return y0 + (y1 - y0) * u - sag * 4 * u * (1 - u);
  }

  for (let si = 0; si < spanDefs.length; si++) {
    const def = spanDefs[si];
    const zc = (def.za + def.zb) * 0.5;
    const bl = nearestSide('L', zc);
    const br = nearestSide('R', zc);
    const yL = clamp(bl.h * (0.4 + rand() * 0.28) + rand() * 2.5, 8.8, 31);
    const yR = clamp(br.h * (0.4 + rand() * 0.28) + rand() * 2.5, 8.8, 31);
    const xL = -11.3;
    const xR = 11.3;
    const sag = 0.9 + rand() * 0.9;
    const N = 16;
    let px0 = xR;
    let py0 = yR;
    let pz0 = def.za;
    for (let k = 1; k <= N; k++) {
      const u = k / N;
      const x = xR + (xL - xR) * u;
      const z = def.za + (def.zb - def.za) * u;
      const y = catenaryY(yR, yL, sag, u);
      linePos.push(px0, py0, pz0, x, y, z);
      px0 = x;
      py0 = y;
      pz0 = z;
    }

    const cableAt = (u) => ({
      x: xR + (xL - xR) * u,
      z: def.za + (def.zb - def.za) * u,
      y: catenaryY(yR, yL, sag, u),
    });

    const nBulb = 5 + ((rand() * 5) | 0);
    for (let k = 0; k < nBulb; k++) {
      const u = 0.14 + (0.72 * (k + 0.4)) / nBulb;
      const p = cableAt(u);
      const lantern = def.style === 'lanterns' || (def.style === 'mixed' && rand() < 0.35);
      const hex = lantern
        ? rand() < 0.55
          ? PALETTE.amber
          : PALETTE.red
        : rand() < 0.5
          ? PALETTE.cyan
          : PALETTE.magenta;
      const rr = lantern ? 0.16 + rand() * 0.07 : 0.075 + rand() * 0.05;
      beads.push({
        x: p.x,
        y: p.y - (lantern ? 0.34 : 0.18),
        z: p.z,
        r: rr,
        hex,
        phase: rand() * TAU,
        sway: 0.03 + rand() * 0.05,
        blink: lantern ? 0.18 : 0.1,
        speed: 1.1 + rand() * 1.6,
      });
      linePos.push(p.x, p.y, p.z, p.x, p.y - rr * 1.5, p.z);
    }

    if (def.style === 'flags' || (def.style === 'mixed' && rand() < 0.55)) {
      const nFlag = 4 + ((rand() * 4) | 0);
      for (let k = 0; k < nFlag; k++) {
        const u = 0.16 + (0.68 * (k + 0.5)) / nFlag;
        const p = cableAt(u);
        const h = 0.8 + rand() * 0.7;
        flagSpecs.push({
          x: p.x,
          topY: p.y - 0.04,
          z: p.z,
          w: 0.4 + rand() * 0.22,
          h,
          ry: (rand() - 0.5) * 0.5,
          phase: rand() * TAU,
          hex: [PALETTE.magenta, PALETTE.cyan, PALETTE.amber, PALETTE.paper][(rand() * 4) | 0],
        });
        linePos.push(p.x, p.y, p.z, p.x, p.y - 0.05, p.z);
      }
    }

    if (si % 3 === 1) {
      const p = cableAt(0.24 + rand() * 0.45);
      perch.push({ x: p.x, y: p.y + 0.08, z: p.z, ry: rand() * TAU, s: 0.8 + rand() * 0.5 });
    }
  }

  // ---------------------------------------------------------------- flying birds
  for (let i = 0; i < 10; i++) {
    birds.push({
      cx: -10 + rand() * 22,
      cy: 25 + rand() * 20,
      cz: -14 - rand() * 102,
      r: 3.5 + rand() * 7,
      speed: 0.16 + rand() * 0.28,
      phase: rand() * TAU,
      dir: rand() < 0.5 ? -1 : 1,
      s: 0.55 + rand() * 0.55,
    });
  }

  // ---------------------------------------------------------------- distant beacons
  const beaconIds = ['r02', 'l03', 'r05', 'l07', 'r09', 'l09', 'r07', 'l05'];
  for (let i = 0; i < beaconIds.length; i++) {
    const b = LAYOUT.buildings.find((v) => v.id === beaconIds[i]);
    if (!b) continue;
    const sx = b.side === 'R' ? 1 : -1;
    beaconSpecs.push({
      x: buildingCenterX(b) + sx * b.d * 0.22,
      y: b.h + 2 + rand() * 7,
      z: b.z + (rand() - 0.5) * b.w * 0.5,
      scale: 2.4 + rand() * 2.6,
      hex: i % 3 === 0 ? PALETTE.cyan : PALETTE.red,
      phase: rand() * TAU,
      speed: 0.7 + rand() * 1.5,
    });
  }
  beaconSpecs.push({ x: -34, y: 63, z: -131.1, scale: 4.2, hex: PALETTE.red, phase: 0.4, speed: 1.0 });
  beaconSpecs.push({ x: 12, y: 68, z: -131.1, scale: 3.6, hex: PALETTE.cyan, phase: 2.6, speed: 0.8 });
  beaconSpecs.push({ x: 34, y: 60, z: -131.1, scale: 3.2, hex: PALETTE.red, phase: 4.1, speed: 1.2 });

  // ---------------------------------------------------------------- skybridge
  const BRIDGE_Z = -28;
  const BRIDGE_Y = 14.2;
  const bridgeParts = [];
  const bridgeBox = (w, h, d, x, y, z, ry = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (ry) g.applyMatrix4(new THREE.Matrix4().makeRotationY(ry));
    g.translate(x, y, z);
    bridgeParts.push(g);
  };
  bridgeBox(23.9, 2.3, 3.2, 0, BRIDGE_Y, BRIDGE_Z);
  bridgeBox(24.5, 0.26, 3.85, 0, BRIDGE_Y + 1.28, BRIDGE_Z);
  bridgeBox(24.2, 0.22, 3.5, 0, BRIDGE_Y - 1.15, BRIDGE_Z);
  bridgeBox(1.2, 2.8, 3.4, -10.4, BRIDGE_Y - 1.7, BRIDGE_Z);
  bridgeBox(1.2, 2.8, 3.4, 10.4, BRIDGE_Y - 1.7, BRIDGE_Z);
  const bridgeMesh = new THREE.Mesh(mergeGeometries(bridgeParts, false), matBridge);
  for (let i = 0; i < bridgeParts.length; i++) bridgeParts[i].dispose();
  bridgeMesh.name = 'skybridge';
  group.add(bridgeMesh);

  trims.push(
    { x: 0, y: BRIDGE_Y - 1.24, z: BRIDGE_Z + 1.7, sx: 23.7, sy: 0.05, sz: 0.06, hex: PALETTE.cyan, gain: 1.5 },
    { x: 0, y: BRIDGE_Y + 1.44, z: BRIDGE_Z + 1.92, sx: 24.2, sy: 0.04, sz: 0.05, hex: PALETTE.magenta, gain: 1.1 },
    { x: 0, y: BRIDGE_Y, z: BRIDGE_Z + 1.61, sx: 24.0, sy: 0.03, sz: 0.04, hex: PALETTE.cyan, gain: 0.6 }
  );

  // suspension cables from the bridge roof up into the facades
  const susp = [
    [-9.5, BRIDGE_Y + 1.4, BRIDGE_Z, -11.45, 25.2, BRIDGE_Z + 4.2],
    [9.5, BRIDGE_Y + 1.4, BRIDGE_Z, 11.45, 25.2, BRIDGE_Z + 4.2],
  ];
  for (const s of susp) {
    const N = 8;
    let ax = s[0];
    let ay = s[1];
    let az = s[2];
    for (let k = 1; k <= N; k++) {
      const u = k / N;
      const x = s[0] + (s[3] - s[0]) * u;
      const y = s[1] + (s[4] - s[1]) * u - Math.sin(u * Math.PI) * 0.35;
      const z = s[2] + (s[5] - s[2]) * u;
      linePos.push(ax, ay, az, x, y, z);
      ax = x;
      ay = y;
      az = z;
    }
  }

  // skybridge window band texture
  function makeBridgeTexture(seed) {
    const W = 1024;
    const H = 64;
    const { canvas, ctx } = makeCanvas(W, H);
    const rnd = mulberry32(seed);
    ctx.fillStyle = '#05090f';
    ctx.fillRect(0, 0, W, H);
    const n = 36;
    for (let i = 0; i < n; i++) {
      const x = 6 + (i * (W - 12)) / n;
      const w = (W - 12) / n - 5;
      const lit = rnd() < 0.7;
      if (lit) {
        const warm = rnd() < 0.62;
        const g = ctx.createLinearGradient(0, 7, 0, H - 7);
        if (warm) {
          g.addColorStop(0, 'rgba(255,196,110,0.95)');
          g.addColorStop(0.55, 'rgba(255,150,70,0.62)');
          g.addColorStop(1, 'rgba(70,40,20,0.2)');
        } else {
          g.addColorStop(0, 'rgba(130,244,255,0.9)');
          g.addColorStop(0.5, 'rgba(46,190,225,0.5)');
          g.addColorStop(1, 'rgba(10,30,44,0.15)');
        }
        ctx.fillStyle = g;
        ctx.fillRect(x, 10, w, H - 20);
        ctx.fillStyle = 'rgba(6,12,18,0.7)';
        if (rnd() < 0.35) ctx.fillRect(x + w * 0.5, 10, 2, H - 20);
        if (rnd() < 0.3) ctx.fillRect(x, 10 + (H - 20) * 0.5, w, 2);
      } else {
        ctx.fillStyle = 'rgba(14,26,36,0.65)';
        ctx.fillRect(x, 10, w, H - 20);
      }
    }
    ctx.fillStyle = 'rgba(4,8,13,0.9)';
    ctx.fillRect(0, 0, W, 8);
    ctx.fillRect(0, H - 7, W, 7);
    ctx.font = jpFont(13, 'bold');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(220,250,255,0.9)';
    ctx.fillText('歩道橋  SKYWALK 2099', W * 0.5, H * 0.5);
    ctx.fillStyle = 'rgba(34,230,255,0.42)';
    for (let i = 0; i < 26; i++) ctx.fillRect(rnd() * W, 8 + rnd() * (H - 16), 1, 1);
    return canvasTexture(canvas);
  }
  const bridgeWinMat = new THREE.MeshBasicMaterial({
    map: makeBridgeTexture(0x51f7),
    color: new THREE.Color(0xffffff).multiplyScalar(1.5),
    toneMapped: false,
  });
  const bridgeWin = new THREE.Mesh(new THREE.PlaneGeometry(23.2, 1.28), bridgeWinMat);
  bridgeWin.position.set(0, BRIDGE_Y + 0.12, BRIDGE_Z + 1.62);
  group.add(bridgeWin);
  const bridgeSign = glowSprite(PALETTE.cyan, 7.5, 0.08);
  bridgeSign.position.set(0, BRIDGE_Y + 0.4, BRIDGE_Z + 1.35);
  group.add(bridgeSign);

  // ---------------------------------------------------------------- holo totems
  function makeTotemTexture(text, hex) {
    const W = 192;
    const H = 576;
    const { canvas, ctx } = makeCanvas(W, H);
    const css = `#${hex.toString(16).padStart(6, '0')}`;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(3,9,18,0.2)';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = css;
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 2;
    ctx.strokeRect(7, 7, W - 14, H - 14);
    ctx.globalAlpha = 0.25;
    ctx.strokeRect(14, 14, W - 28, H - 28);
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = css;
    for (let y = 30; y < H - 20; y += 42) {
      ctx.fillRect(18, y, 10, 2);
      ctx.fillRect(W - 28, y, 10, 2);
    }
    ctx.globalAlpha = 1;
    const size = 86;
    const gap = 1.16;
    const top = (H - text.length * size * gap) * 0.5;
    ctx.save();
    ctx.shadowColor = css;
    ctx.shadowBlur = 26;
    ctx.fillStyle = css;
    drawVerticalText(ctx, text, W * 0.5, top, size, gap);
    ctx.restore();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = '#f2ffff';
    drawVerticalText(ctx, text, W * 0.5, top, size, gap);
    ctx.globalAlpha = 1;
    ctx.font = jpFont(11, 'bold');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(220,250,255,0.7)';
    ctx.fillText('HOLOGRAM', W * 0.5, H - 40);
    ctx.fillStyle = 'rgba(34,230,255,0.5)';
    ctx.fillRect(W * 0.3, H - 28, W * 0.4, 1);
    for (let y = 0; y < H; y += 3) {
      ctx.fillStyle = 'rgba(2,6,12,0.16)';
      ctx.fillRect(0, y, W, 1);
    }
    return canvasTexture(canvas);
  }

  const totems = [];
  const totemDefs = [
    { text: '電脳街', hex: PALETTE.cyan, x: 10.1, y: 28.5, z: -44, ry: -0.2, w: 2.55, h: 7.7 },
    { text: '夜行', hex: PALETTE.magenta, x: -10.1, y: 32.0, z: -70, ry: 0.22, w: 2.4, h: 7.2 },
    { text: '龍神', hex: PALETTE.amber, x: 9.7, y: 23.5, z: -105, ry: -0.16, w: 2.2, h: 6.6 },
  ];
  for (const def of totemDefs) {
    const tex = makeTotemTexture(def.text, def.hex);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      color: new THREE.Color(0xffffff).multiplyScalar(1.35),
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(def.w, def.h), mat);
    mesh.position.set(def.x, def.y, def.z);
    mesh.rotation.y = def.ry;
    mesh.renderOrder = 5;
    group.add(mesh);
    const halo = glowSprite(def.hex, def.w * 2.6, 0.13);
    halo.position.set(def.x, def.y, def.z - 0.05);
    group.add(halo);
    totems.push({ mesh, mat, baseY: def.y, phase: totems.length * 2.1 });
  }

  // ---------------------------------------------------------------- instanced builders
  function buildInstanced(geo, mat, specs, place, dynamic) {
    if (!specs.length) return null;
    const mesh = new THREE.InstancedMesh(geo, mat, specs.length);
    mesh.frustumCulled = false;
    if (dynamic) mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < specs.length; i++) place(mesh, specs[i], i);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
    return mesh;
  }

  buildInstanced(mastGeo, matStruct, masts, (mesh, s, i) => {
    dummy.position.set(s.x, s.y + s.h * 0.5, s.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(s.r, s.h, s.r);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, col.setHex(s.hex).multiplyScalar(0.7));
  });
  buildInstanced(boxGeo, matStruct, arms, (mesh, s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, s.ry, 0);
    dummy.scale.set(s.len, 0.06, 0.06);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, col.setHex(0x1a222c));
  });
  buildInstanced(dishGeo, matDish, dishes, (mesh, s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(s.rx, s.ry, 0);
    dummy.scale.set(s.s, s.s, s.s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, col.setHex(0x8794a2).multiplyScalar(0.6));
  });
  buildInstanced(tankGeo, matStruct, tanks, (mesh, s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(s.r, s.h, s.r);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, col.setHex(s.hex));
  });
  buildInstanced(boxGeo, matStruct, sheds, (mesh, s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(s.w, s.h, s.d);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, col.setHex(s.hex));
  });
  buildInstanced(planeGeo, matDoor, doors, (mesh, s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(s.w, s.h, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, col.setHex(s.hex).multiplyScalar(1.9));
  });
  buildInstanced(boxGeo, matTrim, trims, (mesh, s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(s.rx || 0, s.ry || 0, 0);
    dummy.scale.set(s.sx, s.sy, s.sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, col.setHex(s.hex).multiplyScalar(s.gain));
  });
  buildInstanced(boxGeo, matStruct, acs, (mesh, s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(s.w, s.h, s.d);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, col.setHex(s.hex));
  });
  buildInstanced(fanGeo, matFan, fans, (mesh, s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(s.r, s.r, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, col.setHex(0x0a1016));
  });
  buildInstanced(boxGeo, matPanel, panels, (mesh, s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(s.rx, s.ry, 0);
    dummy.scale.set(s.w, 0.07, s.d);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, col.setHex(s.hex));
  });
  buildInstanced(plantGeo, matPlant, plants, (mesh, s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, s.x * 0.7, 0);
    dummy.scale.set(s.s, s.s * 0.82, s.s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, col.setHex(s.hex));
  });
  buildInstanced(umbrellaGeo, matUmbrella, umbrellas, (mesh, s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, 0.3, 0);
    dummy.scale.set(1.1, 0.65, 1.1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, col.setHex(s.hex));
  });
  buildInstanced(ventGeo, matStruct, ventSpecs, (mesh, s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(0.34, s.h, 0.34);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, col.setHex(s.hex));
  });

  // beads: canopy lights, cable lanterns, mast beacons — dynamic sway/blink
  let beadMesh = null;
  beadMesh = buildInstanced(
    beadGeo,
    matBead,
    beads,
    (mesh, s, i) => {
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(s.r, s.r, s.r);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, col.setHex(s.hex).multiplyScalar(2.1));
    },
    true
  );

  // big distant beacon halos
  let beaconMesh = buildInstanced(planeGeo, matGlow, beaconSpecs, (mesh, s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(s.scale, s.scale, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, col.setHex(s.hex).multiplyScalar(1.6));
  });
  if (beaconMesh) {
    beaconMesh.renderOrder = 3;
    beaconMesh.instanceMatrix.needsUpdate = true;
  }

  // flags
  let flagMesh = null;
  flagMesh = buildInstanced(
    planeGeo,
    matFlag,
    flagSpecs,
    (mesh, s, i) => {
      dummy.position.set(s.x, s.topY - s.h * 0.5, s.z);
      dummy.rotation.set(0, s.ry, 0);
      dummy.scale.set(s.w, s.h, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, col.setHex(s.hex).multiplyScalar(1.1));
    },
    true
  );

  // laundry
  let laundryMesh = null;
  laundryMesh = buildInstanced(
    planeGeo,
    matCloth,
    laundry,
    (mesh, s, i) => {
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.ry, 0);
      dummy.scale.set(s.w, s.h, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, col.setHex(s.hex).multiplyScalar(1.05));
    },
    true
  );

  // steam puffs
  let puffMesh = null;
  puffMesh = buildInstanced(
    beadGeo,
    matSteam,
    puffSpecs,
    (mesh, s, i) => {
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(s.s, s.s, s.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, col.setHex(0x2b4a5c).multiplyScalar(0.5));
    },
    true
  );

  // ---------------------------------------------------------------- cables
  const cableGeo = new THREE.BufferGeometry();
  cableGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(linePos), 3));
  const cableMesh = new THREE.LineSegments(cableGeo, matLine);
  cableMesh.frustumCulled = false;
  group.add(cableMesh);

  // ---------------------------------------------------------------- crows
  const crowParts = [];
  const crowBody = new THREE.SphereGeometry(0.17, 5, 4);
  crowBody.scale(1.45, 0.85, 0.9);
  crowParts.push(crowBody);
  const crowHead = new THREE.SphereGeometry(0.1, 5, 3);
  crowHead.translate(0.24, 0.05, 0);
  crowParts.push(crowHead);
  const crowTail = new THREE.ConeGeometry(0.075, 0.4, 3);
  crowTail.rotateZ(Math.PI * 0.5);
  crowTail.translate(-0.3, 0, 0);
  crowParts.push(crowTail);
  const crowGeo = mergeGeometries(crowParts, false);
  for (let i = 0; i < crowParts.length; i++) crowParts[i].dispose();
  buildInstanced(crowGeo, matCrow, perch, (mesh, s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, s.ry, 0);
    dummy.scale.set(s.s, s.s, s.s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });

  // wing silhouette for flying birds (two instances per bird)
  const wingGeo = new THREE.BufferGeometry();
  wingGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1.15, 0, 0.16, 0.14, 0, 0.4]), 3)
  );
  wingGeo.computeVertexNormals();
  let wingMesh = null;
  if (birds.length) {
    wingMesh = new THREE.InstancedMesh(wingGeo, matCrow, birds.length * 2);
    wingMesh.frustumCulled = false;
    wingMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < birds.length; i++) {
      const s = birds[i];
      const a = s.phase;
      const x = s.cx + Math.cos(a) * s.r;
      const z = s.cz + Math.sin(a) * s.r * 0.7;
      const y = s.cy + Math.sin(a * 2.1) * 0.8;
      const dx = -Math.sin(a) * s.dir;
      const dz = Math.cos(a) * s.dir;
      const yaw = Math.atan2(dx, dz);
      for (let side = 0; side < 2; side++) {
        const k = side * birds.length + i;
        const sign = side === 0 ? 1 : -1;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, yaw, Math.sin(a * 5 + s.phase) * 0.5 * sign);
        dummy.scale.set(s.s * sign, s.s, s.s);
        dummy.updateMatrix();
        wingMesh.setMatrixAt(k, dummy.matrix);
      }
    }
    wingMesh.instanceMatrix.needsUpdate = true;
    group.add(wingMesh);
  }

  // ---------------------------------------------------------------- update
  let nextDyn = 0;

  function update(t) {
    // floating kanji totems (cheap, every frame)
    for (let i = 0; i < totems.length; i++) {
      const o = totems[i];
      o.mesh.position.y = o.baseY + Math.sin(t * 0.55 + o.phase) * 0.35;
      o.mat.opacity = 0.72 + Math.sin(t * 1.7 + o.phase) * 0.08;
    }
    bridgeWinMat.color.setScalar(1.36 + Math.sin(t * 2.2) * 0.07);

    if (t < nextDyn) return;
    nextDyn = t + 1 / 15;

    // beads: sway + blink
    if (beadMesh) {
      for (let i = 0; i < beads.length; i++) {
        const s = beads[i];
        const sway = Math.sin(t * 9 + s.phase);
        dummy.position.set(s.x + sway * s.sway, s.y + sway * s.sway * 0.25, s.z + Math.cos(t * 7 + s.phase) * s.sway);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(s.r, s.r, s.r);
        dummy.updateMatrix();
        beadMesh.setMatrixAt(i, dummy.matrix);
        const gain = s.blink ? 1 + Math.sin(t * s.speed + s.phase) * s.blink : 1;
        beadMesh.setColorAt(i, col.setHex(s.hex).multiplyScalar(2.1 * gain));
      }
      beadMesh.instanceMatrix.needsUpdate = true;
      beadMesh.instanceColor.needsUpdate = true;
    }

    // distant beacon halos
    if (beaconMesh) {
      for (let i = 0; i < beaconSpecs.length; i++) {
        const s = beaconSpecs[i];
        const pulse = 0.55 + 0.45 * Math.sin(t * s.speed + s.phase);
        beaconMesh.setColorAt(i, col.setHex(s.hex).multiplyScalar(1.2 + pulse * 0.9));
      }
      beaconMesh.instanceColor.needsUpdate = true;
    }

    // flags
    if (flagMesh) {
      for (let i = 0; i < flagSpecs.length; i++) {
        const s = flagSpecs[i];
        dummy.position.set(
          s.x + Math.sin(t * 0.9 + s.phase) * 0.04,
          s.topY - s.h * 0.5,
          s.z + Math.cos(t * 0.7 + s.phase) * 0.04
        );
        dummy.rotation.set(0, s.ry + Math.sin(t * 0.8 + s.phase) * 0.32, Math.sin(t * 1.5 + s.phase) * 0.13);
        dummy.scale.set(s.w, s.h, 1);
        dummy.updateMatrix();
        flagMesh.setMatrixAt(i, dummy.matrix);
      }
      flagMesh.instanceMatrix.needsUpdate = true;
    }

    // laundry
    if (laundryMesh) {
      for (let i = 0; i < laundry.length; i++) {
        const s = laundry[i];
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(Math.sin(t * 0.9 + s.phase) * 0.05, s.ry, Math.sin(t * 1.25 + s.phase) * 0.16);
        dummy.scale.set(s.w, s.h, 1);
        dummy.updateMatrix();
        laundryMesh.setMatrixAt(i, dummy.matrix);
      }
      laundryMesh.instanceMatrix.needsUpdate = true;
    }

    // flying birds follow slow circles, wings flap
    if (wingMesh) {
      for (let i = 0; i < birds.length; i++) {
        const s = birds[i];
        const a = t * s.speed * s.dir + s.phase;
        const x = s.cx + Math.cos(a) * s.r;
        const z = s.cz + Math.sin(a) * s.r * 0.7;
        const y = s.cy + Math.sin(a * 2.1) * 0.8;
        const dx = -Math.sin(a) * s.dir;
        const dz = Math.cos(a) * s.dir;
        const yaw = Math.atan2(dx, dz);
        const flap = Math.sin(t * 5.2 + s.phase) * 0.55;
        for (let side = 0; side < 2; side++) {
          const k = side * birds.length + i;
          const sign = side === 0 ? 1 : -1;
          dummy.position.set(x, y, z);
          dummy.rotation.set(0, yaw, flap * sign);
          dummy.scale.set(s.s * sign, s.s, s.s);
          dummy.updateMatrix();
          wingMesh.setMatrixAt(k, dummy.matrix);
        }
      }
      wingMesh.instanceMatrix.needsUpdate = true;
    }

    // steam vent puffs
    if (puffMesh) {
      for (let i = 0; i < puffSpecs.length; i++) {
        const s = puffSpecs[i];
        const p = (t * 0.2 + s.phase) % 1;
        const sc = s.s * (0.45 + p * 2.5);
        dummy.position.set(s.x + s.dx * p + Math.sin(p * 5 + s.phase) * 0.25, s.y + p * 4.6, s.z + s.dz * p);
        dummy.rotation.set(0, p * 2.0, 0);
        dummy.scale.set(sc, sc * 0.8, sc);
        dummy.updateMatrix();
        puffMesh.setMatrixAt(i, dummy.matrix);
        puffMesh.setColorAt(i, col.setHex(0x38576b).multiplyScalar((1 - p) * 0.55));
      }
      puffMesh.instanceMatrix.needsUpdate = true;
      puffMesh.instanceColor.needsUpdate = true;
    }
  }

  return { group, update };
}
