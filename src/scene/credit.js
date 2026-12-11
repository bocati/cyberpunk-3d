// Self-credit signage: a projecting LED marquee above a right-side shopfront,
// plus a smaller vertical plaque further down the left facade. The marquee text
// is a single-period Canvas2D texture scrolled by texture.offset.x, so nothing is
// redrawn or uploaded per frame; only colours/offsets/opacity are touched.
import * as THREE from 'three';
import { PALETTE, makeCanvas, glowSprite, mulberry32 } from '../util/pixel.js';

const TAU = Math.PI * 2;
const MONO = (size, weight = 700) => `${weight} ${size}px "Consolas", "Courier New", monospace`;

// ------------------------------ marquee geometry ---------------------------

const SIGN = {
  x: 9.6,
  y: 4.7,
  z: 5.5,
  w: 5.0,
  h: 1.3,
  depth: 0.02,
};

const PLAQUE = {
  x: -11.84,
  y: 4.55,
  z: -18.5,
  w: 0.92,
  h: 2.7,
};

const SCROLL_SPEED = 0.72; // metres per second

// ------------------------------ canvas helpers ------------------------------

function css(hex) {
  return '#' + hex.toString(16).padStart(6, '0');
}

function ledTexture(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  return tex;
}

// Stylised diving whale. Normalised 0..1 box; the tail flicks up-left and the
// snout cuts toward the upper right, echoing the DeepSeek mark without copying
// it. Rendered at build time only.
function drawWhale(ctx, x, y, w, body, accent) {
  const h = w * 0.66;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w, h);
  ctx.shadowColor = body;
  ctx.shadowBlur = 16;
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0.02, 0.3);
  ctx.bezierCurveTo(0.16, 0.08, 0.42, 0.03, 0.62, 0.12);
  ctx.bezierCurveTo(0.8, 0.19, 0.92, 0.32, 0.99, 0.45);
  ctx.bezierCurveTo(0.9, 0.58, 0.74, 0.62, 0.58, 0.57);
  ctx.bezierCurveTo(0.44, 0.53, 0.35, 0.5, 0.27, 0.45);
  ctx.bezierCurveTo(0.18, 0.56, 0.08, 0.66, 0.01, 0.72);
  ctx.bezierCurveTo(0.02, 0.57, 0.02, 0.41, 0.02, 0.3);
  ctx.closePath();
  ctx.fill();

  // Belly highlight keeps the silhouette from reading as a plain blob.
  ctx.shadowBlur = 0;
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  ctx.moveTo(0.2, 0.4);
  ctx.bezierCurveTo(0.36, 0.5, 0.68, 0.54, 0.9, 0.43);
  ctx.bezierCurveTo(0.83, 0.54, 0.68, 0.58, 0.53, 0.52);
  ctx.bezierCurveTo(0.4, 0.47, 0.29, 0.45, 0.2, 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // Eye.
  ctx.fillStyle = '#04070d';
  ctx.beginPath();
  ctx.arc(0.79, 0.34, 0.035, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// ------------------------------ marquee frame -------------------------------

function buildFrameTexture() {
  const W = 1160;
  const H = 320;
  const { canvas, ctx } = makeCanvas(W, H);
  const rand = mulberry32(20261211);

  const bezel = ctx.createLinearGradient(0, 0, W * 0.25, H);
  bezel.addColorStop(0, '#131a2a');
  bezel.addColorStop(0.45, '#0a0f19');
  bezel.addColorStop(1, '#070a12');
  ctx.fillStyle = bezel;
  ctx.fillRect(0, 0, W, H);

  // Recessed black panel.
  const pad = 16;
  const recess = ctx.createLinearGradient(0, pad, 0, H - pad);
  recess.addColorStop(0, '#070b13');
  recess.addColorStop(0.5, '#04070d');
  recess.addColorStop(1, '#060a11');
  ctx.fillStyle = recess;
  ctx.fillRect(pad, pad, W - pad * 2, H - pad * 2);

  // Faint cyan wash from the top so the panel catches the street neon.
  const wash = ctx.createLinearGradient(0, pad, 0, H * 0.55);
  wash.addColorStop(0, 'rgba(34,230,255,0.09)');
  wash.addColorStop(1, 'rgba(34,230,255,0)');
  ctx.fillStyle = wash;
  ctx.fillRect(pad, pad, W - pad * 2, H * 0.55 - pad);

  // Continuously lit inner border.
  ctx.save();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(34,230,255,0.55)';
  ctx.shadowColor = '#22e6ff';
  ctx.shadowBlur = 14;
  ctx.strokeRect(10.5, 10.5, W - 21, H - 21);
  ctx.restore();

  // Dotted LED rail along all four edges.
  const dot = (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  for (let x = 30; x < W - 30; x += 18) {
    dot(x, 13, 8, 4, 'rgba(34,230,255,0.92)');
    dot(x, H - 17, 8, 4, 'rgba(34,230,255,0.92)');
  }
  for (let y = 24; y < H - 24; y += 18) {
    dot(13, y, 4, 8, 'rgba(34,230,255,0.92)');
    dot(W - 17, y, 4, 8, 'rgba(34,230,255,0.92)');
  }

  // Amber corner brackets + power pip.
  ctx.fillStyle = 'rgba(255,180,61,0.9)';
  const corners = [[pad + 8, pad + 8, 1, 1], [W - pad - 28, pad + 8, -1, 1], [pad + 8, H - pad - 24, 1, -1], [W - pad - 28, H - pad - 24, -1, -1]];
  for (let i = 0; i < corners.length; i++) {
    const c = corners[i];
    ctx.fillRect(c[0], c[1], 22, 4);
    ctx.fillRect(c[2] > 0 ? c[0] + 18 : c[0] - 18, c[1], 4, 18);
  }
  ctx.save();
  ctx.shadowColor = '#ffb43d';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#ffb43d';
  ctx.fillRect(W - 54, 34, 7, 7);
  ctx.restore();

  // Scanline texture over the lightbox.
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let y = pad + 3; y < H - pad; y += 4) ctx.fillRect(pad, y, W - pad * 2, 1);

  // A couple of drifting brighter scan bands.
  ctx.fillStyle = 'rgba(34,230,255,0.06)';
  ctx.fillRect(pad, H * 0.31, W - pad * 2, 2);
  ctx.fillRect(pad, H * 0.72, W - pad * 2, 1);

  // Weathering flecks.
  for (let i = 0; i < 46; i++) {
    const x = 10 + rand() * (W - 20);
    const y = 10 + rand() * (H - 20);
    ctx.fillStyle = rand() > 0.6 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.35)';
    ctx.fillRect(x, y, 1 + (rand() * 2) | 0, 1 + (rand() * 4) | 0);
  }

  // Etched shop-side maker mark, deliberately tiny.
  ctx.font = MONO(13, 600);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(255,180,61,0.6)';
  ctx.fillText('DEEPSEEK // LED-04', W - 30, H - 28);

  return ledTexture(canvas);
}

// ------------------------------ ticker text --------------------------------

function buildTickerTexture(panelH) {
  const H = 160;
  // One seamless period: whale, credit line, wordmark, divider.
  const segments = [
    { text: ' Generated by ', size: 96, color: css(PALETTE.amber), glow: '#ffb43d' },
    { text: 'Deepseek V4.1 Flash', size: 96, color: css(PALETTE.white), glow: '#8ef4ff' },
    { text: '   [deepseek] ◆  ', size: 60, color: css(PALETTE.cyan), glow: '#22e6ff' },
  ];

  const measure = makeCanvas(8, 8).ctx;
  for (let i = 0; i < segments.length; i++) {
    measure.font = MONO(segments[i].size, 800);
    segments[i].width = Math.ceil(measure.measureText(segments[i].text).width);
  }
  const glyphW = 118;
  const gap = 22;
  const padL = 96;
  const padR = 12;
  const cursorStart = padL + glyphW + gap;

  const W = cursorStart + segments.reduce((a, s) => a + s.width, 0) + padR;
  const { canvas, ctx } = makeCanvas(W, H);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  drawWhale(ctx, padL * 0.75, H * 0.16, glyphW, css(PALETTE.cyan), css(PALETTE.white));

  let cursor = cursorStart;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    ctx.font = MONO(seg.size, 800);
    ctx.save();
    ctx.shadowColor = seg.glow;
    ctx.shadowBlur = 20;
    ctx.fillStyle = seg.color;
    ctx.fillText(seg.text, cursor, H * 0.52);
    ctx.restore();
    ctx.fillStyle = seg.color;
    ctx.fillText(seg.text, cursor, H * 0.52);
    cursor += seg.width;
  }

  // Faint vertical pixel gaps so the type reads as LED arrays, not print.
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = 'rgba(0,0,0,0.24)';
  for (let y = 4; y < H; y += 5) ctx.fillRect(0, y, W, 1);
  ctx.globalCompositeOperation = 'source-over';

  const tex = ledTexture(canvas);
  // Texels are square when the period maps to this world width.
  const periodWorld = (W / H) * panelH;
  tex.repeat.x = SIGN.w / periodWorld;
  return { tex, periodWorld };
}

// ------------------------------ vertical plaque -----------------------------

function buildPlaqueTexture() {
  const W = 256;
  const H = 768;
  const { canvas, ctx } = makeCanvas(W, H);
  const rand = mulberry32(6120);

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0a101b');
  bg.addColorStop(0.5, '#05070d');
  bg.addColorStop(1, '#080d16');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Power border: cyan rail with amber ticks.
  ctx.strokeStyle = 'rgba(34,230,255,0.6)';
  ctx.lineWidth = 3;
  ctx.strokeRect(7.5, 7.5, W - 15, H - 15);
  ctx.fillStyle = 'rgba(34,230,255,0.9)';
  for (let y = 22; y < H - 22; y += 16) {
    ctx.fillRect(5, y, 3, 7);
    ctx.fillRect(W - 8, y, 3, 7);
  }
  ctx.fillStyle = 'rgba(255,180,61,0.85)';
  ctx.fillRect(16, 16, 18, 4);
  ctx.fillRect(W - 34, H - 20, 18, 4);

  drawWhale(ctx, 64, 46, 128, css(PALETTE.cyan), css(PALETTE.white));

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = MONO(20, 700);
  ctx.fillStyle = css(PALETTE.amber);
  ctx.fillText('GENERATED BY', W / 2, 214);

  // Stacked wordmark.
  const letters = 'DEEPSEEK';
  ctx.font = MONO(44, 800);
  ctx.fillStyle = css(PALETTE.cyan);
  ctx.save();
  ctx.shadowColor = '#22e6ff';
  ctx.shadowBlur = 14;
  for (let i = 0; i < letters.length; i++) {
    ctx.fillText(letters[i], W / 2, 282 + i * 48);
  }
  ctx.restore();

  ctx.font = MONO(24, 700);
  ctx.fillStyle = css(PALETTE.white);
  ctx.fillText('V4.1 FLASH', W / 2, 688);

  // Scanline texture and a little grime.
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  for (let y = 4; y < H; y += 4) ctx.fillRect(10, y, W - 20, 1);
  for (let i = 0; i < 30; i++) {
    ctx.fillStyle = rand() > 0.55 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.3)';
    ctx.fillRect(8 + rand() * (W - 16), 8 + rand() * (H - 16), 1 + ((rand() * 2) | 0), 1 + ((rand() * 4) | 0));
  }

  return ledTexture(canvas);
}

// ------------------------------ power behaviour -----------------------------

// Mostly steady with short stutters, so the sign feels powered without strobing.
function powerAt(t) {
  const hum = 0.94 + 0.06 * Math.sin(t * 2.1);
  const a = (t + 1.3) % 8.9;
  if (a < 0.05) return hum * 0.12;
  if (a < 0.09) return hum * 0.78;
  if (a < 0.12) return hum * 0.3;
  const b = (t + 5.6) % 13.7;
  if (b < 0.035) return hum * 0.05;
  if (b < 0.05) return hum * 0.86;
  return hum;
}

// ------------------------------ module --------------------------------------

export function createCredit() {
  const group = new THREE.Group();
  group.name = 'credit';

  // ---- projecting marquee ----
  const signGroup = new THREE.Group();
  signGroup.position.set(SIGN.x, SIGN.y, SIGN.z);
  group.add(signGroup);

  const frameTex = buildFrameTexture();
  const frameMat = new THREE.MeshBasicMaterial({
    map: frameTex,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const frameGeo = new THREE.PlaneGeometry(SIGN.w, SIGN.h);
  const frame = new THREE.Mesh(frameGeo, frameMat);
  frame.renderOrder = 1;
  signGroup.add(frame);

  const { tex: tickerTex, periodWorld } = buildTickerTexture(SIGN.h);
  const tickerMat = new THREE.MeshBasicMaterial({
    map: tickerTex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.FrontSide,
  });
  const tickerGeo = new THREE.PlaneGeometry(SIGN.w, SIGN.h);
  const tickerFront = new THREE.Mesh(tickerGeo, tickerMat);
  tickerFront.position.z = SIGN.depth;
  tickerFront.renderOrder = 3;
  signGroup.add(tickerFront);

  // Back face is a separate plane so the text is never mirrored.
  const tickerBack = new THREE.Mesh(tickerGeo, tickerMat);
  tickerBack.position.z = -SIGN.depth;
  tickerBack.rotation.y = Math.PI;
  tickerBack.renderOrder = 3;
  signGroup.add(tickerBack);

  // Moving CRT sweep bar.
  const sweepMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(PALETTE.cyan),
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const sweepGeo = new THREE.PlaneGeometry(SIGN.w * 0.94, 0.035);
  const sweep = new THREE.Mesh(sweepGeo, sweepMat);
  sweep.position.z = SIGN.depth + 0.004;
  sweep.renderOrder = 4;
  signGroup.add(sweep);

  // Ambient bloom: one cool halo, one small amber pip.
  const cyanGlow = glowSprite(css(PALETTE.cyan), 3.6, 0.32);
  cyanGlow.position.set(0, 0, SIGN.depth + 0.16);
  signGroup.add(cyanGlow);

  const amberGlow = glowSprite(css(PALETTE.amber), 1.15, 0.24);
  amberGlow.position.set(SIGN.w * 0.5 - 0.28, SIGN.h * 0.5 - 0.2, SIGN.depth + 0.14);
  signGroup.add(amberGlow);

  // Mounting arms back to the right facade.
  const armGeo = new THREE.BoxGeometry(1, 1, 1);
  const armMat = new THREE.MeshStandardMaterial({ color: 0x121722, roughness: 0.5, metalness: 0.72 });
  const arms = new THREE.InstancedMesh(armGeo, armMat, 3);
  const dummy = new THREE.Object3D();
  const armData = [
    [2.35, 0.48, -0.03, 0.3, 0.07, 0.07],
    [2.35, -0.48, -0.03, 0.3, 0.07, 0.07],
    [2.42, 0, -0.03, 0.06, 1.3, 0.2],
  ];
  for (let i = 0; i < armData.length; i++) {
    const a = armData[i];
    dummy.position.set(a[0], a[1], a[2]);
    dummy.scale.set(a[3], a[4], a[5]);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    arms.setMatrixAt(i, dummy.matrix);
  }
  arms.instanceMatrix.needsUpdate = true;
  signGroup.add(arms);

  // ---- vertical plaque on the left facade ----
  const plaqueTex = buildPlaqueTexture();
  const plaqueMat = new THREE.MeshBasicMaterial({ map: plaqueTex, toneMapped: false });
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(PLAQUE.w, PLAQUE.h), plaqueMat);
  plaque.position.set(PLAQUE.x, PLAQUE.y, PLAQUE.z);
  plaque.rotation.y = Math.PI / 2;
  group.add(plaque);

  const plaqueGlow = glowSprite(css(PALETTE.cyan), 3.2, 0.16);
  plaqueGlow.position.set(PLAQUE.x + 0.12, PLAQUE.y, PLAQUE.z);
  group.add(plaqueGlow);

  const plaqueAmber = glowSprite(css(PALETTE.amber), 0.95, 0.14);
  plaqueAmber.position.set(PLAQUE.x + 0.12, PLAQUE.y + PLAQUE.h * 0.4, PLAQUE.z);
  group.add(plaqueAmber);

  return {
    group,
    update(t) {
      const power = powerAt(t);
      const dim = 0.55 + power * 0.6;

      tickerTex.offset.x = ((t * SCROLL_SPEED) / periodWorld) % 1;
      const textLum = (0.85 + power * 0.55) * dim;
      tickerMat.color.setRGB(textLum, textLum, textLum);

      frameMat.color.setScalar(0.78 + power * 0.24);

      const half = SIGN.h * 0.44;
      sweep.position.y = half - ((t * 0.42) % 1) * half * 2;
      sweepMat.opacity = 0.05 + power * 0.13;

      cyanGlow.material.opacity = power * 0.34;
      amberGlow.material.opacity = (0.1 + power * 0.16) * (0.8 + 0.2 * Math.sin(t * 6.3));

      const pp = powerAt(t * 0.97 + 4.2);
      plaqueMat.color.setScalar(0.92 + pp * 0.26);
      plaqueGlow.material.opacity = pp * 0.2;
      plaqueAmber.material.opacity = pp * 0.18;
    },
  };
}
