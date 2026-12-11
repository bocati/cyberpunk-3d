import * as THREE from 'three';
import { LAYOUT } from '../layout.js';
import {
  makeCanvas,
  canvasTexture,
  jpFont,
  drawVerticalText,
  glowSprite,
  mulberry32,
} from '../util/pixel.js';

// ---------------------------------------------------------------------------
// Billboard screens for the NEO-KABUKICHŌ street.
//
// Every ad is authored on a small logical canvas and rendered at 2x on a
// nearest-filtered CanvasTexture. The textures are redrawn on independent
// schedules and the update loop caps how many redraw/upload pairs can happen in
// a single frame (two), so the WebGL loop never stalls on a wall of Canvas2D.
// ---------------------------------------------------------------------------

const TAU = Math.PI * 2;
const BLACK_FONT = (size) => `900 ${size}px "Arial Black", "Impact", "Arial", sans-serif`;
const MONO_FONT = (size) => `${size}px "Consolas", "Courier New", monospace`;

const C = {
  cyan: '#22e6ff',
  magenta: '#ff2e88',
  violet: '#8d4bff',
  amber: '#ffb43d',
  lime: '#7dffb0',
  white: '#eaf6ff',
  red: '#ff3355',
  ink: '#05060d',
  paper: '#f4f0e4',
};

// ------------------------------ canvas helpers -----------------------------

function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

// Scrolling single-line ticker. offsetPx grows with time (moves left).
function ticker(ctx, x, y, w, h, text, offsetPx, fg, bg, fontScale = 0.62) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  if (bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, w, h);
  }
  ctx.font = jpFont(Math.max(8, Math.round(h * fontScale)), 'bold');
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = fg;
  const tw = Math.max(24, ctx.measureText(text).width + h * 0.7);
  let sx = -(offsetPx % tw);
  if (sx > 0) sx -= tw;
  for (let px = sx; px < w; px += tw) ctx.fillText(text, x + px, y + h * 0.54);
  ctx.restore();
}

function scanlines(ctx, w, h, step, alpha) {
  ctx.save();
  ctx.fillStyle = `rgba(0,0,0,${alpha})`;
  for (let y = 0; y < h; y += step) ctx.fillRect(0, y, w, Math.max(1, step - 2));
  ctx.restore();
}

// Tears a few horizontal slices of the already-drawn canvas sideways.
// The draw transform may be scaled; source coordinates stay in device pixels.
function glitchSlices(ctx, w, h, t, seed, amount, strength) {
  if (amount <= 0.01) return;
  const k = ctx.__scale || 1;
  const rand = mulberry32((seed ^ Math.floor(t * 11) * 2654435761) >>> 0);
  const n = Math.min(6, 1 + Math.ceil(amount * 5));
  ctx.save();
  for (let i = 0; i < n; i++) {
    const sh = Math.max(2, Math.floor((0.012 + rand() * 0.06) * h));
    const sy = Math.floor(rand() * (h - sh));
    const dx = Math.round((rand() - 0.5) * strength * w * (0.5 + amount));
    ctx.drawImage(
      ctx.canvas,
      0,
      Math.round(sy * k),
      Math.round(w * k),
      Math.max(1, Math.round(sh * k)),
      dx,
      sy,
      w,
      sh
    );
    if (rand() > 0.55) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(34,230,255,0.30)' : 'rgba(255,46,136,0.30)';
      ctx.fillRect(0, sy, w, Math.max(1, sh >> 2));
    }
  }
  ctx.restore();
}

// Coloured VHS tracking bands; used on cuts and glitch frames.
function vhsBands(ctx, w, h, t, seed, strength) {
  if (strength <= 0.01) return;
  const k = ctx.__scale || 1;
  const rand = mulberry32((seed ^ Math.floor(t * 23) * 2246822519) >>> 0);
  const n = 2 + ((rand() * 3) | 0);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < n; i++) {
    const y = rand() * h;
    const bh = 1 + rand() * Math.max(2, h * 0.025);
    ctx.globalAlpha = 0.10 * strength;
    ctx.fillStyle = rand() > 0.5 ? C.cyan : C.magenta;
    ctx.fillRect(0, y, w, bh);
    const dx = (rand() - 0.5) * 16 * strength;
    ctx.globalAlpha = 0.42 * strength;
    ctx.drawImage(
      ctx.canvas,
      0,
      Math.max(0, Math.round(y * k)),
      Math.round(w * k),
      Math.max(1, Math.round(bh * k)),
      dx,
      y,
      w,
      bh
    );
  }
  ctx.restore();
}

function starburst(ctx, x, y, radius, points, color, rot) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = rot + (i * Math.PI) / points;
    const r = i % 2 === 0 ? radius : radius * 0.58;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

// Burned-in broadcast HUD: channel bug, timecode, corner marks, ghost logo.
function hud(ctx, w, h, t, accent, label, ghost) {
  ctx.save();
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  const fs = Math.max(7, h * 0.03);
  ctx.font = MONO_FONT(fs);
  ctx.globalAlpha = 0.8;
  ctx.fillStyle = accent;
  ctx.fillText(label, w * 0.02, h * 0.035);
  ctx.textAlign = 'right';
  ctx.fillText(tc(t), w * 0.98, h * 0.035);

  const dotX = w * 0.02 + ctx.measureText(label).width + fs * 0.84;
  ctx.globalAlpha = Math.sin(t * 4.3) > -0.25 ? 1 : 0.25;
  ctx.fillStyle = C.red;
  ctx.beginPath();
  ctx.arc(dotX, h * 0.048, Math.max(1.5, fs * 0.28), 0, TAU);
  ctx.fill();

  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(1, h * 0.004);
  const m = Math.max(5, h * 0.035);
  const corners = [
    [0, 0, 1, 1],
    [w, 0, -1, 1],
    [0, h, 1, -1],
    [w, h, -1, -1],
  ];
  for (let i = 0; i < 4; i++) {
    const c = corners[i];
    ctx.beginPath();
    ctx.moveTo(c[0] + c[2] * m, c[1]);
    ctx.lineTo(c[0], c[1]);
    ctx.lineTo(c[0], c[1] + c[3] * m);
    ctx.stroke();
  }

  if (ghost) {
    ctx.globalAlpha = 0.035;
    ctx.font = BLACK_FONT(h * 0.34);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accent;
    ctx.fillText(ghost, w * 0.5, h * 0.55);
  }
  ctx.restore();
}

// Deterministic broadcast timecode (24 fps counter).
function tc(t, fps = 24) {
  const total = Math.floor(t * fps) + 23 * 3600 * fps + 51 * 60 * fps + 40 * fps;
  const f = total % fps;
  const s = Math.floor(total / fps) % 60;
  const m = Math.floor(total / (fps * 60)) % 60;
  const hh = Math.floor(total / (fps * 3600)) % 24;
  const p = (v) => (v < 10 ? `0${v}` : `${v}`);
  return `${p(hh)}:${p(m)}:${p(s)}:${p(f)}`;
}

// Trailer subtitle: heavy JP line with a smaller romanised line underneath.
function caption(ctx, w, h, jp, en, alpha, size, accent) {
  if (alpha <= 0.01) return;
  const s = size || h * 0.048;
  ctx.save();
  ctx.globalAlpha = alpha;
  const bw = w * 0.68;
  ctx.fillStyle = 'rgba(2,3,8,0.68)';
  ctx.fillRect((w - bw) / 2, h * 0.758, bw, s * 2.7);
  ctx.fillStyle = accent;
  ctx.fillRect((w - bw) / 2, h * 0.758, Math.max(2, s * 0.12), s * 2.7);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = jpFont(s, 'bold');
  ctx.fillStyle = '#ffffff';
  ctx.fillText(jp, w / 2, h * 0.758 + s * 0.82);
  ctx.font = MONO_FONT(Math.max(6, s * 0.68));
  ctx.fillStyle = accent;
  ctx.fillText(en, w / 2, h * 0.758 + s * 1.92);
  ctx.restore();
}

// Karaoke lyric with the sung portion filled in accent colour.
function lyric(ctx, w, h, text, progress, y, size, accent) {
  ctx.save();
  ctx.font = jpFont(size, 'bold');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const tw = ctx.measureText(text).width;
  ctx.fillStyle = 'rgba(234,246,255,0.84)';
  ctx.fillText(text, w / 2, y);
  ctx.save();
  ctx.beginPath();
  ctx.rect(w / 2 - tw / 2 - 1, y - size * 1.2, (tw + 2) * progress, size * 2.4);
  ctx.clip();
  ctx.fillStyle = accent;
  ctx.fillText(text, w / 2, y);
  ctx.restore();
  ctx.restore();
}

function drawSun(ctx, cx, cy, r, t) {
  const grad = ctx.createRadialGradient(cx, cy - r * 0.2, r * 0.2, cx, cy, r);
  grad.addColorStop(0, '#fff3c4');
  grad.addColorStop(0.45, '#ffb43d');
  grad.addColorStop(0.78, '#ff2e88');
  grad.addColorStop(1, 'rgba(255,46,136,0.35)');
  const slices = 11;
  for (let i = 0; i < slices; i++) {
    const top = cy - r + (i / slices) * r * 2;
    const gap = i >= 4 ? ((i - 3) / slices) * r * 0.42 : 0;
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - r, top, 2 * r, (r * 2) / slices - gap);
    ctx.clip();
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  // hot scanline sweeping down the disk
  const yy = cy - r + ((t * 0.35) % 1) * r * 2;
  ctx.fillStyle = 'rgba(255,240,190,0.35)';
  ctx.fillRect(cx - r, yy, r * 2, Math.max(1, r * 0.015));
}

function drawGrid(ctx, w, h, hz, t, color, lineColor) {
  ctx.save();
  ctx.lineWidth = Math.max(1, h * 0.0025);
  ctx.strokeStyle = color;
  for (let i = -9; i <= 9; i++) {
    ctx.globalAlpha = 0.22 + 0.25 * Math.abs(Math.cos(i));
    ctx.beginPath();
    ctx.moveTo(w / 2 + i * w * 0.012, hz);
    ctx.lineTo(w / 2 + i * w * 0.55, h);
    ctx.stroke();
  }
  for (let i = 0; i < 9; i++) {
    const p = (i / 9 + ((t * 0.4) % 1) / 9) % 1;
    const yy = hz + Math.pow(p, 2.3) * (h - hz);
    ctx.globalAlpha = 0.16 + p * 0.5;
    ctx.beginPath();
    ctx.moveTo(0, yy);
    ctx.lineTo(w, yy);
    ctx.stroke();
  }
  // a couple of magenta horizon lines for colour variety
  ctx.globalAlpha = 0.6;
  ctx.strokeStyle = lineColor;
  ctx.beginPath();
  ctx.moveTo(0, hz);
  ctx.lineTo(w, hz);
  ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Flat-vector illustrations
// ---------------------------------------------------------------------------

// Cold-drink bottle with real liquid, label, condensation and bubbles.
function drawBottle(ctx, cx, cy, s, t, liquidA, liquidB, accent, label = 'NEON') {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.rotate(Math.sin(t * 0.9) * 0.035);

  // halo
  const halo = ctx.createRadialGradient(0, -4, 8, 0, -4, 86);
  halo.addColorStop(0, 'rgba(34,230,255,0.5)');
  halo.addColorStop(0.42, 'rgba(255,46,136,0.22)');
  halo.addColorStop(1, 'rgba(255,46,136,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, -4, 86, 0, TAU);
  ctx.fill();

  // glass body
  ctx.fillStyle = 'rgba(6,18,30,0.82)';
  rr(ctx, -25, -46, 50, 108, 9);
  ctx.fill();

  // liquid with a live surface line
  const lvl = 8 + Math.sin(t * 1.7) * 2;
  ctx.save();
  ctx.beginPath();
  rr(ctx, -22.5, -20, 45, 79, 7);
  ctx.clip();
  const lq = ctx.createLinearGradient(0, lvl, 0, 62);
  lq.addColorStop(0, liquidA);
  lq.addColorStop(1, liquidB);
  ctx.fillStyle = lq;
  ctx.fillRect(-23, lvl, 46, 70);
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-23, lvl);
  for (let x = -23; x <= 23; x += 4) ctx.lineTo(x, lvl + Math.sin(x * 0.45 + t * 5) * 1.6);
  ctx.stroke();
  // rising bubbles inside the liquid
  for (let i = 0; i < 9; i++) {
    const bx = -18 + ((i * 13 + 5) % 36);
    const by = 58 - ((t * (22 + i * 4) + i * 19) % 62);
    ctx.fillStyle = 'rgba(234,246,255,0.55)';
    ctx.beginPath();
    ctx.arc(bx, by, 0.8 + (i % 3) * 0.55, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // glass edge + neck
  ctx.strokeStyle = 'rgba(180,240,255,0.85)';
  ctx.lineWidth = 2;
  rr(ctx, -25, -46, 50, 108, 9);
  ctx.stroke();
  ctx.fillStyle = 'rgba(6,18,30,0.86)';
  ctx.fillRect(-9, -58, 18, 14);
  ctx.strokeRect(-9, -58, 18, 14);
  ctx.fillStyle = accent;
  ctx.fillRect(-12, -68, 24, 10);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(-12, -68, 24, 2);
  for (let i = 0; i < 4; i++) ctx.fillRect(-10 + i * 6, -67, 1, 8);

  // paper label
  ctx.fillStyle = 'rgba(244,240,228,0.97)';
  rr(ctx, -25, -24, 50, 30, 3);
  ctx.fill();
  ctx.fillStyle = '#0a0b14';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = BLACK_FONT(11);
  ctx.fillText(label, 0, -16);
  ctx.font = jpFont(7, 'bold');
  ctx.fillText('ネオンコーラ', 0, -6);
  ctx.fillStyle = accent;
  ctx.fillRect(-16, -1, 32, 2);
  ctx.fillStyle = '#0a0b14';
  for (let i = 0; i < 8; i++) ctx.fillRect(-16 + i * 4, 3, i % 2 ? 1 : 2, 3);

  // vertical glass highlight + real condensation droplets
  ctx.fillStyle = 'rgba(234,246,255,0.24)';
  rr(ctx, -19, -41, 5, 98, 3);
  ctx.fill();
  ctx.fillStyle = 'rgba(234,246,255,0.07)';
  rr(ctx, 14, -38, 4, 90, 2);
  ctx.fill();
  for (let i = 0; i < 14; i++) {
    const dx = -22 + ((i * 29 + 3) % 44);
    const dy = -41 + ((i * 37 + 11) % 98);
    ctx.fillStyle = 'rgba(234,246,255,0.6)';
    ctx.beginPath();
    ctx.arc(dx, dy, 0.7 + (i % 3) * 0.6, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(dx - 0.4, dy + 0.8, 0.9, 2.2 + (i % 3));
  }
  ctx.restore();
}

// Vector koi fish, roughly 130 units long at s = 1.
function drawKoi(ctx, x, y, s, rot, fill, line) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(s, s);
  ctx.fillStyle = fill;
  ctx.strokeStyle = line;
  ctx.lineWidth = 2.5;

  // tail veil
  ctx.beginPath();
  ctx.moveTo(-30, 0);
  ctx.bezierCurveTo(-46, -30, -74, -34, -84, -12);
  ctx.bezierCurveTo(-64, 4, -54, 10, -30, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-34, 0);
  ctx.bezierCurveTo(-16, -30, 22, -24, 42, 0);
  ctx.bezierCurveTo(22, 24, -16, 30, -34, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-8, -17);
  ctx.quadraticCurveTo(4, -34, 18, -18);
  ctx.quadraticCurveTo(6, -12, -8, -14);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(-6, 16);
  ctx.quadraticCurveTo(2, 30, 14, 15);
  ctx.quadraticCurveTo(2, 11, -6, 13);
  ctx.closePath();
  ctx.fill();

  // holographic ribs
  ctx.save();
  ctx.globalAlpha = 0.4;
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-18 + i * 15, -10);
    ctx.quadraticCurveTo(-12 + i * 15, 0, -18 + i * 15, 10);
    ctx.stroke();
  }
  ctx.restore();

  ctx.fillStyle = line;
  ctx.beginPath();
  ctx.arc(24, -4, 3.2, 0, TAU);
  ctx.fill();

  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(40, -4);
  ctx.lineTo(58, -12);
  ctx.moveTo(40, 2);
  ctx.lineTo(58, 10);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(2, 4, 3.5, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

// Giant reptilian silhouette ~230 x 190 at s = 1.
function drawKaiju(ctx, x, y, s, t, rim, eye, light, beam) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const wph = t * 2.1;
  ctx.translate(0, Math.sin(wph) * 2);
  const stride = Math.sin(wph);

  ctx.fillStyle = '#03040a';
  ctx.strokeStyle = rim;
  ctx.lineWidth = 2.4;

  // tail
  ctx.beginPath();
  ctx.moveTo(-66, 16);
  ctx.bezierCurveTo(-98, 2 + stride * 9, -142, 30, -176, 4 + stride * 16);
  ctx.bezierCurveTo(-146, 50, -108, 52, -64, 34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // legs + claws (thick round strokes)
  ctx.strokeStyle = '#03040a';
  ctx.lineWidth = 21;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-40, 24);
  ctx.lineTo(-32 + stride * 11, 64);
  ctx.lineTo(-58 + stride * 15, 88);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(50, 22);
  ctx.lineTo(46 - stride * 11, 62);
  ctx.lineTo(74 - stride * 15, 86);
  ctx.stroke();
  ctx.strokeStyle = rim;
  ctx.lineWidth = 1.9;
  for (const f of [-1, 1]) {
    const bx = f < 0 ? -58 + stride * 15 : 74 - stride * 15;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(bx + (i - 1) * 7, 86);
      ctx.lineTo(bx + (i - 1) * 11, 97);
      ctx.stroke();
    }
  }

  // torso
  ctx.fillStyle = '#03040a';
  ctx.beginPath();
  ctx.moveTo(-82, 20);
  ctx.bezierCurveTo(-52, -44, 38, -54, 84, -18);
  ctx.bezierCurveTo(114, 4, 94, 48, 38, 46);
  ctx.lineTo(-52, 40);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // neck + head
  ctx.beginPath();
  ctx.moveTo(56, -22);
  ctx.lineTo(88, -78);
  ctx.lineTo(148, -98);
  ctx.lineTo(160, -66);
  ctx.lineTo(122, -44);
  ctx.lineTo(96, -4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // jaw
  ctx.beginPath();
  ctx.moveTo(128, -58);
  ctx.lineTo(166, -36);
  ctx.lineTo(140, -24);
  ctx.lineTo(116, -40);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,90,70,0.5)';
  for (let i = 0; i < 5; i++) ctx.fillRect(122 + i * 8, -38, 2, 6);

  // dorsal spines
  ctx.fillStyle = '#03040a';
  ctx.strokeStyle = rim;
  const spines = [
    [-42, -34, 12],
    [-12, -48, 20],
    [20, -50, 23],
    [52, -40, 17],
  ];
  for (const sp of spines) {
    ctx.beginPath();
    ctx.moveTo(sp[0] - 8, sp[1] + 5);
    ctx.lineTo(sp[0] + Math.sin(wph + sp[0]) * 3, sp[1] - sp[2]);
    ctx.lineTo(sp[0] + 8, sp[1] + 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // small forearms
  ctx.strokeStyle = '#03040a';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(50, 8);
  ctx.lineTo(84, 26 + stride * 8);
  ctx.lineTo(100, 22 + stride * 10);
  ctx.stroke();

  // glowing eye + rim light along the back
  const eg = ctx.createRadialGradient(112, -78, 1, 112, -78, 22);
  eg.addColorStop(0, eye);
  eg.addColorStop(1, 'rgba(255,60,40,0)');
  ctx.fillStyle = eg;
  ctx.beginPath();
  ctx.arc(112, -78, 22, 0, TAU);
  ctx.fill();
  ctx.fillStyle = eye;
  ctx.beginPath();
  ctx.arc(112, -78, 3.2, 0, TAU);
  ctx.fill();

  if (light) {
    ctx.save();
    ctx.globalAlpha = 0.45 + Math.sin(t * 9) * 0.25;
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(148, -64, 10 + Math.sin(t * 11) * 3, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  if (beam) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const pulse = 0.42 + 0.2 * Math.sin(t * 13.5);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.moveTo(150, -70);
    ctx.lineTo(330 + Math.sin(t * 7) * 16, -104);
    ctx.lineTo(330 + Math.sin(t * 7) * 16, -22);
    ctx.lineTo(150, -48);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = Math.min(1, pulse + 0.28);
    ctx.fillStyle = 'rgba(255,226,214,0.9)';
    ctx.beginPath();
    ctx.moveTo(150, -64);
    ctx.lineTo(326 + Math.sin(t * 7) * 16, -78);
    ctx.lineTo(326 + Math.sin(t * 7) * 16, -48);
    ctx.lineTo(150, -54);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

// Full-body idol dancer silhouette for the stage ad.
function drawDancer(ctx, x, y, s, t, accent, rim) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const sway = Math.sin(t * 2.2);
  ctx.rotate(sway * 0.07);
  ctx.translate(0, Math.sin(t * 4.4) * 2);

  ctx.fillStyle = 'rgba(10,8,22,0.94)';
  ctx.strokeStyle = rim;
  ctx.lineWidth = 2;

  // twin tails
  ctx.beginPath();
  ctx.moveTo(-14, -52);
  ctx.bezierCurveTo(-52, -48 + sway * 8, -82, -6, -74, 44);
  ctx.bezierCurveTo(-52, 26, -40, 6, -18, -24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(14, -52);
  ctx.bezierCurveTo(52, -48 - sway * 8, 82, -6, 74, 44);
  ctx.bezierCurveTo(52, 26, 40, 6, 18, -24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // head
  ctx.beginPath();
  ctx.arc(0, -58, 20, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // raised arms
  ctx.strokeStyle = 'rgba(10,8,22,0.96)';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-14, -20);
  ctx.lineTo(-44, -54 + sway * 6);
  ctx.lineTo(-60, -56 + sway * 10);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(14, -20);
  ctx.lineTo(40, -34 - sway * 6);
  ctx.lineTo(56, -50 - sway * 8);
  ctx.stroke();
  ctx.strokeStyle = rim;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(-64, -58 + sway * 10, 5, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(60, -54 - sway * 8, 4, 0, TAU);
  ctx.stroke();

  // torso + skirt
  ctx.fillStyle = 'rgba(10,8,22,0.96)';
  ctx.strokeStyle = rim;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-16, -40);
  ctx.lineTo(-11, -4);
  ctx.lineTo(11, -4);
  ctx.lineTo(16, -40);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-30, 0);
  ctx.lineTo(-12, -8);
  ctx.lineTo(12, -8);
  ctx.lineTo(30, 0);
  ctx.lineTo(24, 16);
  ctx.lineTo(-24, 16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // legs
  ctx.strokeStyle = 'rgba(10,8,22,0.96)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(-8, 14);
  ctx.lineTo(-12 + sway * 3, 34);
  ctx.lineTo(-20 + sway * 4, 46);
  ctx.moveTo(8, 14);
  ctx.lineTo(10 - sway * 3, 34);
  ctx.lineTo(18 - sway * 4, 46);
  ctx.stroke();

  // accents: obi + mic
  ctx.fillStyle = accent;
  ctx.fillRect(-16, -16, 32, 5);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(28, -30);
  ctx.lineTo(38, -16);
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(39, -14, 3, 0, TAU);
  ctx.fill();

  ctx.restore();
}

// -------------------------------- END mega ad -------------------------------

function makeEndAd(ctx, w, h) {
  const rand = mulberry32(0x20990421);

  const city = [[], []];
  for (let layer = 0; layer < 2; layer++) {
    let x = -26;
    while (x < w + 24) {
      const bw = 14 + rand() * 36;
      const bh = (layer === 0 ? 0.3 : 0.19) * h * (0.5 + rand() * 1.25);
      const win = [];
      const cols = Math.max(2, Math.floor(bw / 7));
      const rows = Math.max(2, Math.floor(bh / 9));
      for (let cy = 0; cy < rows; cy++) {
        for (let cx = 0; cx < cols; cx++) {
          if (rand() > 0.62) {
            win.push([4 + cx * 7, 8 + cy * 9, rand() > 0.82 ? 1 : 0]);
          }
        }
      }
      city[layer].push({ x, w: bw, h: bh, win });
      x += bw + 3 + rand() * 7;
    }
  }

  const embers = [];
  for (let i = 0; i < 58; i++) {
    embers.push([rand() * w, rand() * h, 0.25 + rand() * 0.9, 4 + rand() * 17]);
  }
  const crowd = [];
  for (let i = 0; i < 54; i++) {
    crowd.push([rand() * w, h * (0.8 + rand() * 0.14), 0.35 + rand() * 0.8, rand() > 0.45 ? C.cyan : C.amber]);
  }
  const confetti = [];
  for (let i = 0; i < 26; i++) confetti.push([rand() * w, rand() * h, 1 + rand() * 2, 0.4 + rand() * 0.8]);
  const rays = 11;

  const skyKaiju = ctx.createLinearGradient(0, 0, 0, h);
  skyKaiju.addColorStop(0, '#07040f');
  skyKaiju.addColorStop(0.34, '#22081f');
  skyKaiju.addColorStop(0.56, '#65161e');
  skyKaiju.addColorStop(0.66, '#ff5f2c');
  skyKaiju.addColorStop(0.75, '#300a12');
  skyKaiju.addColorStop(1, '#04030a');

  const skyWave = ctx.createLinearGradient(0, 0, 0, h);
  skyWave.addColorStop(0, '#0b0022');
  skyWave.addColorStop(0.34, '#25063d');
  skyWave.addColorStop(0.6, '#7e1464');
  skyWave.addColorStop(0.72, '#ff2e88');
  skyWave.addColorStop(0.76, '#1a0424');
  skyWave.addColorStop(1, '#05040d');

  const skyIdol = ctx.createLinearGradient(0, 0, 0, h);
  skyIdol.addColorStop(0, '#080414');
  skyIdol.addColorStop(0.4, '#160a2c');
  skyIdol.addColorStop(0.7, '#33123f');
  skyIdol.addColorStop(1, '#07040f');

  const chrome = ctx.createLinearGradient(0, h * 0.12, 0, h * 0.5);
  chrome.addColorStop(0, '#f4f8ff');
  chrome.addColorStop(0.35, '#8fe6ff');
  chrome.addColorStop(0.58, '#ff8ec4');
  chrome.addColorStop(1, '#e9d7ff');

  const flame = ctx.createLinearGradient(0, h * 0.6, 0, h);
  flame.addColorStop(0, 'rgba(255,110,50,0.55)');
  flame.addColorStop(0.45, 'rgba(255,46,70,0.18)');
  flame.addColorStop(1, 'rgba(255,46,70,0)');

  const captionAlpha = (lt, a, b) => Math.max(0, Math.min(1, (lt - a) / 0.32, (b - lt) / 0.32));

  function drawCity(layer, baseY) {
    for (let i = 0; i < city[layer].length; i++) {
      const b = city[layer][i];
      const top = baseY - b.h;
      ctx.fillStyle = layer === 0 ? '#090614' : '#04030a';
      ctx.fillRect(b.x, top, b.w, b.h + 32);
      for (let k = 0; k < b.win.length; k++) {
        const wd = b.win[k];
        ctx.fillStyle = wd[2] ? 'rgba(255,180,90,0.7)' : 'rgba(120,220,255,0.32)';
        ctx.fillRect(b.x + wd[0], top + wd[1], 2, 3);
      }
      // low neon shopfront smear
      if (layer === 1) {
        ctx.fillStyle = i % 2 ? 'rgba(255,46,136,0.24)' : 'rgba(34,230,255,0.2)';
        ctx.fillRect(b.x, baseY + 9, b.w, 2);
      }
    }
  }

  function drawKaijuSegment(lt) {
    const phase = lt < 2.5 ? 0 : lt < 6.1 ? 1 : 2;
    if (phase === 2) {
      // title card
      ctx.fillStyle = '#040309';
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = C.red;
      ctx.fillRect(w * 0.085, h * 0.14, 3, h * 0.5);
      ctx.restore();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = jpFont(h * 0.33, 'bold');
      ctx.fillStyle = 'rgba(34,230,255,0.35)';
      ctx.fillText('怪獣東京', w * 0.118 - 5, h * 0.16 + 5);
      ctx.fillStyle = 'rgba(255,46,136,0.55)';
      ctx.fillText('怪獣東京', w * 0.118 + 3, h * 0.16 - 3);
      ctx.fillStyle = C.white;
      ctx.fillText('怪獣東京', w * 0.118, h * 0.16);
      ctx.font = BLACK_FONT(h * 0.082);
      ctx.fillStyle = C.red;
      ctx.fillText('K A I J U', w * 0.118, h * 0.53);
      ctx.fillStyle = 'rgba(234,246,255,0.7)';
      ctx.font = MONO_FONT(h * 0.036);
      ctx.fillText('T O K Y O   Z E R O', w * 0.118, h * 0.635);

      ctx.fillStyle = C.amber;
      ctx.font = BLACK_FONT(h * 0.14);
      ctx.fillText('12.24', w * 0.72, h * 0.6);
      ctx.font = MONO_FONT(h * 0.027);
      ctx.fillStyle = 'rgba(234,246,255,0.65)';
      ctx.fillText('NEO-PICTURES', w * 0.72, h * 0.76);
      // rating box
      ctx.strokeStyle = 'rgba(234,246,255,0.5)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(w * 0.72, h * 0.18, w * 0.14, h * 0.13);
      ctx.fillStyle = C.white;
      ctx.font = BLACK_FONT(h * 0.05);
      ctx.fillText('PG-12', w * 0.735, h * 0.205);
      ctx.font = MONO_FONT(h * 0.024);
      ctx.fillStyle = 'rgba(234,246,255,0.55)';
      ctx.fillText('SOME SCENES', w * 0.735, h * 0.265);
      return;
    }

    ctx.fillStyle = skyKaiju;
    ctx.fillRect(0, 0, w, h);

    // blood moon
    const moonX = w * 0.7;
    const moonY = h * 0.36;
    const mg = ctx.createRadialGradient(moonX, moonY, 2, moonX, moonY, h * 0.2);
    mg.addColorStop(0, 'rgba(255,214,150,0.9)');
    mg.addColorStop(0.7, 'rgba(255,120,70,0.30)');
    mg.addColorStop(1, 'rgba(255,90,50,0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(moonX, moonY, h * 0.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,224,170,0.75)';
    ctx.beginPath();
    ctx.arc(moonX, moonY, h * 0.105, 0, TAU);
    ctx.fill();

    // horizon fire
    ctx.fillStyle = flame;
    ctx.fillRect(0, h * 0.56, w, h * 0.3);

    drawCity(0, h * 0.72);
    if (phase === 1) {
      // close-up: creature dominates the frame, city lights dim
      ctx.fillStyle = 'rgba(188,24,40,0.18)';
      ctx.fillRect(0, 0, w, h);
      drawKaiju(ctx, w * 0.44, h * 0.63 + Math.sin(lt * 2.4) * 3, 1.85, lt, 'rgba(255,120,70,0.75)', '#ff4a3a', 'rgba(255,70,40,0.82)', true);
      drawCity(1, h * 0.84);
      caption(ctx, w, h, '逃げろ。', 'R U N .', captionAlpha(lt, 2.9, 5.3), h * 0.05, C.red);
    } else {
      drawKaiju(ctx, w * 0.69 - lt * 5, h * 0.64, 0.98, lt, 'rgba(255,130,80,0.55)', '#ff5a3a', 'rgba(255,80,40,0.5)');
      drawCity(1, h * 0.8);
      caption(ctx, w, h, '雨は、止まない。', 'T H E   R A I N   N E V E R   S T O P S .', captionAlpha(lt, 0.7, 2.3), h * 0.045, C.cyan);
    }

    // searchlight beams
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 2; i++) {
      const sx = i ? w * 0.82 : w * 0.24;
      const a = (i ? 0.38 : -0.42) + Math.sin(lt * 0.45 + i * 2) * 0.22;
      ctx.globalAlpha = 0.13;
      ctx.fillStyle = 'rgba(180,240,255,0.7)';
      ctx.beginPath();
      ctx.moveTo(sx, h * 0.80);
      ctx.lineTo(sx + Math.cos(a) * w * 0.32, h * 0.16);
      ctx.lineTo(sx + Math.cos(a) * w * 0.32 + 14, h * 0.16);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // embers
    for (let i = 0; i < embers.length; i++) {
      const e = embers[i];
      const ey = h * 0.76 - ((lt * e[2] * 22 + e[1]) % (h * 0.72));
      const ex = e[0] + Math.sin(lt * 0.6 + i) * 5;
      ctx.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(i * 2.1 + lt));
      ctx.fillStyle = i % 4 ? C.amber : C.red;
      ctx.fillRect(ex, ey, e[3] * 0.5, e[3] * 0.5);
    }
    ctx.globalAlpha = 1;

    // rating + studio bugs
    ctx.strokeStyle = 'rgba(234,246,255,0.65)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(w * 0.85, h * 0.82, w * 0.105, h * 0.09);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = C.white;
    ctx.font = BLACK_FONT(h * 0.04);
    ctx.fillText('PG-12', w * 0.9, h * 0.855);
    ctx.font = MONO_FONT(h * 0.018);
    ctx.fillStyle = 'rgba(234,246,255,0.5)';
    ctx.fillText('NEO-PICTURES', w * 0.9, h * 0.895);
  }

  function drawWaveSegment(lt) {
    ctx.fillStyle = skyWave;
    ctx.fillRect(0, 0, w, h);

    const hz = h * 0.63;
    // mountains / skyline
    ctx.fillStyle = '#15052a';
    ctx.beginPath();
    ctx.moveTo(0, hz);
    for (let i = 0; i <= 10; i++) {
      const x = (i / 10) * w;
      const y = hz - h * (0.045 + Math.abs(Math.sin(i * 1.7)) * 0.055);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, hz);
    ctx.closePath();
    ctx.fill();

    // rising sun with scanline cuts
    drawSun(ctx, w * 0.62, h * 0.5 - Math.sin(lt * 0.22) * h * 0.03, h * 0.29, lt);

    // horizon + perspective grid
    drawGrid(ctx, w, h, hz, lt, 'rgba(34,230,255,0.36)', 'rgba(255,46,136,0.7)');

    // chrome type
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = BLACK_FONT(h * 0.135);
    ctx.fillStyle = C.white;
    ctx.fillText('SYNTHWAVE', w * 0.03, h * 0.09);
    ctx.fillStyle = 'rgba(34,230,255,0.35)';
    ctx.fillText('SYNTHWAVE', w * 0.03 - 3, h * 0.09 + 3);
    ctx.fillStyle = chrome;
    ctx.font = BLACK_FONT(h * 0.24);
    ctx.fillText('24H', w * 0.03, h * 0.21);
    ctx.fillStyle = C.magenta;
    ctx.fillRect(w * 0.03, h * 0.51, w * 0.26, 2);

    ctx.fillStyle = C.cyan;
    ctx.font = jpFont(h * 0.04, 'bold');
    ctx.fillText('FM 88.1 東京  •  ALL NIGHT  •  電脳都市', w * 0.033, h * 0.56);
    ctx.fillStyle = 'rgba(234,246,255,0.65)';
    ctx.font = MONO_FONT(h * 0.028);
    ctx.fillText('A SYNTHESIZER BROADCAST FROM THE NEO GRID', w * 0.033, h * 0.615);

    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(141,75,255,0.7)';
    drawVerticalText(ctx, '電脳未来', w * 0.955, h * 0.08, h * 0.075, 1.15);
    ctx.restore();

    // ON AIR badge + equalizer
    ctx.fillStyle = C.magenta;
    ctx.fillRect(w * 0.84, h * 0.09, w * 0.115, h * 0.065);
    ctx.fillStyle = '#14051f';
    ctx.font = BLACK_FONT(h * 0.04);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ON AIR', w * 0.8975, h * 0.125);
    const eqy = h * 0.84;
    for (let i = 0; i < 15; i++) {
      const a = 0.2 + 0.8 * Math.abs(Math.sin(lt * 4.3 + i * 0.83) * Math.cos(lt * 1.3 + i * 0.3));
      ctx.fillStyle = i % 2 ? 'rgba(34,230,255,0.8)' : 'rgba(255,46,136,0.8)';
      ctx.fillRect(w * 0.84 + i * 5, eqy - a * h * 0.12, 3, a * h * 0.12);
    }
  }

  function drawIdolSegment(lt) {
    ctx.fillStyle = skyIdol;
    ctx.fillRect(0, 0, w, h);

    // rotating backlight rays
    ctx.save();
    ctx.translate(w * 0.5, h * 0.42);
    ctx.rotate(lt * 0.22);
    for (let i = 0; i < rays; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,46,136,0.075)' : 'rgba(34,230,255,0.055)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos((i / rays) * TAU) * w * 0.8, Math.sin((i / rays) * TAU) * w * 0.8);
      ctx.lineTo(Math.cos((i / rays) * TAU + 0.16) * w * 0.8, Math.sin((i / rays) * TAU + 0.16) * w * 0.8);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // giant act name
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, h * 0.08, w, h * 0.25);
    ctx.clip();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = BLACK_FONT(h * 0.22);
    ctx.fillStyle = 'rgba(234,246,255,0.08)';
    ctx.fillText('NEO DIVA', w * 0.5, h * 0.2);
    ctx.fillStyle = 'rgba(255,46,136,0.18)';
    ctx.fillText('NEO DIVA', w * 0.5 + 2, h * 0.2 + 2);
    ctx.restore();

    // stage floor
    const fy = h * 0.79;
    const fg = ctx.createLinearGradient(0, fy, 0, h);
    fg.addColorStop(0, 'rgba(255,46,136,0.34)');
    fg.addColorStop(1, 'rgba(20,6,24,0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, fy + 10, w * 0.4, h * 0.1, 0, 0, TAU);
    ctx.fill();

    // spotlight cones
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 2; i++) {
      const a = i ? -0.16 : 0.16;
      ctx.globalAlpha = 0.12;
      ctx.fillStyle = i ? C.cyan : C.magenta;
      ctx.beginPath();
      ctx.moveTo(w * (0.5 + a), h * 0.07);
      ctx.lineTo(w * (0.5 + a) - w * 0.2, fy);
      ctx.lineTo(w * (0.5 + a) + w * 0.2, fy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    drawDancer(ctx, w * 0.5 + Math.sin(lt * 2.2) * 6, h * 0.56, 1.15, lt, C.magenta, 'rgba(34,230,255,0.55)');

    // crowd + lightsticks
    ctx.fillStyle = '#05040c';
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let i = 0; i <= 12; i++) {
      const x = (i / 12) * w;
      ctx.lineTo(x, h * 0.91 + Math.sin(i * 2.3) * 4);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    for (let i = 0; i < crowd.length; i++) {
      const c = crowd[i];
      const bob = Math.sin(lt * 3.7 + i) * 3;
      ctx.strokeStyle = c[3];
      ctx.globalAlpha = 0.55 + 0.35 * Math.abs(Math.sin(lt * 2 + i));
      ctx.lineWidth = Math.max(1, h * 0.0045);
      ctx.beginPath();
      ctx.moveTo(c[0], c[1] + bob);
      ctx.lineTo(c[0] + 5 * c[2], c[1] - 13 * c[2] + bob);
      ctx.stroke();
      ctx.fillStyle = 'rgba(5,4,10,0.9)';
      ctx.beginPath();
      ctx.arc(c[0], c[1] + 5, 3.4 * c[2], 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // confetti / hearts
    ctx.save();
    for (let i = 0; i < confetti.length; i++) {
      const c = confetti[i];
      const y = (c[1] + lt * (15 + i)) % h;
      const x = c[0] + Math.sin(lt + i) * 6;
      ctx.fillStyle = i % 3 ? 'rgba(34,230,255,0.7)' : 'rgba(255,46,136,0.75)';
      ctx.fillRect(x, y, c[2], c[2] * 2.4);
    }
    ctx.restore();

    // title lockup + live bug
    ctx.fillStyle = C.white;
    ctx.font = BLACK_FONT(h * 0.075);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('NEO DIVA', w * 0.03, h * 0.1);
    ctx.fillStyle = C.magenta;
    ctx.font = jpFont(h * 0.045, 'bold');
    ctx.fillText('歌姫ライブ  —  光の歌', w * 0.032, h * 0.185);
    ctx.fillStyle = C.red;
    ctx.fillRect(w * 0.84, h * 0.1, w * 0.12, h * 0.06);
    ctx.fillStyle = '#fff';
    ctx.font = BLACK_FONT(h * 0.032);
    ctx.fillText('● LIVE', w * 0.855, h * 0.112);

    ctx.fillStyle = 'rgba(2,2,8,0.46)';
    ctx.fillRect(0, h * 0.672, w, h * 0.088);
    lyric(ctx, w, h, '光の歌を、君に。', 0.25 + 0.7 * Math.abs(Math.sin(lt * 0.6)), h * 0.7, h * 0.052, C.cyan);
    lyric(ctx, w, h, 'NEON NO UTA  •  夜を越えて', 0.3 + 0.6 * Math.abs(Math.cos(lt * 0.48)), h * 0.745, h * 0.032, C.amber);
  }

  return function drawEnd(t) {
    const seg = 8;
    const index = Math.floor(t / seg) % 3;
    const lt = t % seg;
    ctx.save();
    ctx.globalAlpha = 1;

    if (index === 0) drawKaijuSegment(lt);
    else if (index === 1) drawWaveSegment(lt);
    else drawIdolSegment(lt);

    // broadcast chrome
    hud(ctx, w, h, t, index === 0 ? C.cyan : index === 1 ? C.magenta : C.amber, 'NEO-KABUKICHŌ // CH.04', 'NEO');

    // rolling glass reflection sheet
    const sx = ((t * 0.07) % 1) * (w + 240) - 120;
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx + 54, 0);
    ctx.lineTo(sx - 62, h);
    ctx.lineTo(sx - 134, h);
    ctx.closePath();
    ctx.fill();

    // bottom marquee
    ctx.fillStyle = 'rgba(3,3,9,0.9)';
    ctx.fillRect(0, h - 18, w, 18);
    ctx.fillStyle = index === 1 ? C.magenta : C.cyan;
    ctx.fillRect(0, h - 18, w, 2);
    ticker(
      ctx,
      0,
      h - 16,
      w,
      16,
      'NEO TOKYO 2099  •  電脳都市放送  •  KAIJU: TOKYO ZERO  12.24  •  NEO COLA  •  ',
      t * 44,
      '#ffd27a',
      null,
      0.7
    );

    // cut glitch + occasional tracking
    const edge = Math.min(lt, seg - lt);
    let glitch = edge < 0.32 ? 1 - edge / 0.32 : 0;
    if (Math.sin(t * 13.7) > 0.992) glitch = Math.max(glitch, 0.5);
    vhsBands(ctx, w, h, t, 733, glitch);
    glitchSlices(ctx, w, h, t, 733, glitch, 0.4);
    scanlines(ctx, w, h, 3, 0.13);

    // frame glass edge
    ctx.strokeStyle = 'rgba(34,230,255,0.5)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(3.5, 3.5, w - 7, h - 7);
    ctx.strokeStyle = 'rgba(255,46,136,0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(8.5, 8.5, w - 17, h - 17);
    ctx.restore();
  };
}

// Anime idol portrait used by the vertical karaoke screen.
function drawIdolPortrait(ctx, cx, cy, s, t, accent, hair) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.rotate(Math.sin(t * 1.9) * 0.045);
  ctx.translate(0, Math.sin(t * 4.6) * 1.6);

  const skin = '#f6e8da';
  const dark = '#0b0918';

  // twin tails
  ctx.fillStyle = hair;
  ctx.beginPath();
  ctx.moveTo(-24, -66);
  ctx.bezierCurveTo(-72, -112, -84, -36, -58, 40);
  ctx.bezierCurveTo(-52, 18, -44, -8, -16, -44);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(24, -66);
  ctx.bezierCurveTo(72, -112, 84, -36, 58, 40);
  ctx.bezierCurveTo(52, 18, 44, -8, 16, -44);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  ctx.moveTo(-30, -70);
  ctx.bezierCurveTo(-62, -104, -70, -46, -54, 20);
  ctx.bezierCurveTo(-50, 2, -44, -16, -24, -42);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  // shoulders + jacket
  ctx.fillStyle = '#121026';
  ctx.beginPath();
  ctx.moveTo(-28, 24);
  ctx.lineTo(-66, 58);
  ctx.lineTo(-58, 96);
  ctx.lineTo(58, 96);
  ctx.lineTo(66, 58);
  ctx.lineTo(28, 24);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.fillRect(-54, 64, 108, 5);
  ctx.fillStyle = '#eaf6ff';
  ctx.beginPath();
  ctx.moveTo(-13, 26);
  ctx.lineTo(0, 52);
  ctx.lineTo(13, 26);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = dark;
  ctx.fillRect(-3, 48, 6, 20);

  // neck
  ctx.fillStyle = skin;
  ctx.fillRect(-9, 6, 18, 22);

  // face
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.ellipse(0, -42, 26, 31, 0, 0, TAU);
  ctx.fill();

  // hair cap + fringe
  ctx.fillStyle = hair;
  ctx.beginPath();
  ctx.arc(0, -50, 30, Math.PI * 0.94, Math.PI * 2.08);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-29, -60);
  ctx.quadraticCurveTo(-16, -20, -4, -14);
  ctx.quadraticCurveTo(-18, -34, -8, -68);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(30, -62);
  ctx.quadraticCurveTo(22, -32, 8, -20);
  ctx.quadraticCurveTo(18, -38, 10, -70);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(-24, -74, 18, 3);

  // headphones
  ctx.strokeStyle = '#d9f6ff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, -50, 34, Math.PI * 1.08, Math.PI * 1.92);
  ctx.stroke();
  ctx.fillStyle = dark;
  rr(ctx, -40, -52, 9, 24, 4);
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.fillRect(-38, -46, 4, 10);
  ctx.fillStyle = dark;
  rr(ctx, 31, -52, 9, 24, 4);
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.fillRect(34, -46, 4, 10);

  // eyes (periodic blink)
  const blink = Math.sin(t * 1.27 + 0.4) > 0.965;
  ctx.fillStyle = dark;
  if (blink) {
    ctx.fillRect(-18, -46, 13, 2.4);
    ctx.fillRect(5, -46, 13, 2.4);
  } else {
    rr(ctx, -19, -52, 14, 12, 4);
    ctx.fill();
    rr(ctx, 5, -52, 14, 12, 4);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(-12, -46, 5.2, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(12, -46, 5.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.arc(-12, -46, 2.3, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(12, -46, 2.3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(-14, -49, 1.8, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(10, -49, 1.8, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,46,136,0.5)';
    ctx.fillRect(-20, -30, 10, 2);
    ctx.fillRect(10, -30, 10, 2);
  }

  // mouth singing
  const open = 1.5 + Math.abs(Math.sin(t * 2.9)) * 5;
  ctx.fillStyle = '#7a1a2c';
  ctx.beginPath();
  ctx.ellipse(0, -25, 5, open, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,150,160,0.6)';
  ctx.beginPath();
  ctx.ellipse(0, -24, 2, open * 0.5, 0, 0, TAU);
  ctx.fill();

  // arm + microphone
  ctx.strokeStyle = '#121026';
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(34, 46);
  ctx.lineTo(54, 30);
  ctx.lineTo(50, 4);
  ctx.stroke();
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(50, 2, 5.5, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#d9f6ff';
  ctx.lineWidth = 2.4;
  ctx.fillStyle = 'rgba(34,230,255,0.25)';
  rr(ctx, 42, -24, 16, 24, 6);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(50, -12, 13, -0.8, 0.8);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(50, 0);
  ctx.lineTo(50, 22);
  ctx.stroke();

  // rim light
  ctx.strokeStyle = 'rgba(34,230,255,0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, -42, 27, Math.PI * 1.1, Math.PI * 1.85);
  ctx.stroke();
  ctx.restore();
}

// -------------------------------- NEON COLA --------------------------------

function makeColaAd(ctx, w, h) {
  const rand = mulberry32(0xc01a77);
  const haze = [];
  for (let i = 0; i < 30; i++) haze.push([rand() * w, rand() * h, 0.5 + rand() * 1.4, 0.08 + rand() * 0.25]);
  const drops = [];
  for (let i = 0; i < 16; i++) drops.push([rand() * w, rand() * h, 0.8 + rand() * 2.1, 8 + rand() * 22]);
  const ice = [];
  for (let i = 0; i < 5; i++) ice.push([rand() * w * 0.34 + w * 0.5, rand() * h * 0.4 + h * 0.26, 8 + rand() * 12, rand() * 1.2]);

  const variants = [
    {
      name: 'NEON ICE',
      jp: 'ネオンアイス',
      liquid: ['#a7ffd9', '#22e6ff'],
      accent: C.cyan,
      tag: 'ZERO GRAVITY  /  電脳都市限定',
      note: 'ICE COLD  •  NEW FORMULA  •  200円',
    },
    {
      name: 'MANGO VOLT',
      jp: 'マンゴー・ヴォルト',
      liquid: ['#ffe9a3', '#ff9330'],
      accent: C.amber,
      tag: 'TROPICAL SURGE  /  超電導フレーバー',
      note: 'LIMITED DROP  •  発売中  •  200円',
    },
    {
      name: 'CYBER MINT',
      jp: 'サイバーミント',
      liquid: ['#ffc2ef', '#ff2e88'],
      accent: C.magenta,
      tag: 'ELECTRIC COOL  /  冷凍保存推奨',
      note: 'SUB-ZERO MINT  •  新発売  •  200円',
    },
  ];

  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#04252f');
  bg.addColorStop(0.45, '#071320');
  bg.addColorStop(1, '#180a24');

  const chrome = ctx.createLinearGradient(0, h * 0.18, 0, h * 0.46);
  chrome.addColorStop(0, '#f6fbff');
  chrome.addColorStop(0.4, '#9beaff');
  chrome.addColorStop(0.7, '#ffa9d2');
  chrome.addColorStop(1, '#f6fbff');

  const glowGrads = variants.map((v) => {
    const g = ctx.createRadialGradient(w * 0.66, h * 0.52, 10, w * 0.66, h * 0.52, h * 0.62);
    g.addColorStop(0, v.accent === C.cyan ? 'rgba(34,230,255,0.34)' : v.accent === C.amber ? 'rgba(255,180,61,0.30)' : 'rgba(255,46,136,0.32)');
    g.addColorStop(0.55, 'rgba(141,75,255,0.10)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    return g;
  });

  return function drawCola(t) {
    const cycle = 5.2;
    const vi = Math.floor(t / cycle) % variants.length;
    const lt = t % cycle;
    const v = variants[vi];
    const edge = Math.min(lt, cycle - lt);
    const glitch = edge < 0.26 ? 1 - edge / 0.26 : Math.sin(t * 9.3) > 0.988 ? 0.45 : 0;

    ctx.save();
    ctx.globalAlpha = 1;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = glowGrads[vi];
    ctx.fillRect(0, 0, w, h);

    // product halo rings
    const bx = w * 0.66 + Math.sin(t * 0.6) * 2;
    const by = h * 0.52;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(t * 0.18);
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = i === 0 ? 'rgba(34,230,255,0.28)' : i === 1 ? 'rgba(255,46,136,0.24)' : 'rgba(255,180,61,0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 46 + i * 20, 0.3 + i, 0.3 + i + Math.PI * 1.25);
      ctx.stroke();
    }
    ctx.restore();

    // ice cubes behind the product
    for (let i = 0; i < ice.length; i++) {
      const c = ice[i];
      ctx.save();
      ctx.translate(c[0], c[1] + Math.sin(t * 1.2 + i) * 2);
      ctx.rotate(c[3] + t * 0.08);
      ctx.fillStyle = 'rgba(180,240,255,0.16)';
      ctx.fillRect(-c[2] / 2, -c[2] / 2, c[2], c[2]);
      ctx.strokeStyle = 'rgba(220,250,255,0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(-c[2] / 2, -c[2] / 2, c[2], c[2]);
      ctx.restore();
    }

    // wet base reflection
    ctx.fillStyle = 'rgba(34,230,255,0.12)';
    ctx.beginPath();
    ctx.ellipse(bx, by + h * 0.235, h * 0.15, h * 0.035, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,46,136,0.10)';
    ctx.beginPath();
    ctx.ellipse(bx, by + h * 0.245, h * 0.21, h * 0.02, 0, 0, TAU);
    ctx.fill();

    // hero type
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = BLACK_FONT(h * 0.155);
    ctx.fillStyle = C.white;
    ctx.fillText('NEO', 16, h * 0.07);
    ctx.fillStyle = 'rgba(34,230,255,0.4)';
    ctx.fillText('NEO', 16 + 4, h * 0.07 + 4);
    ctx.fillStyle = chrome;
    ctx.font = BLACK_FONT(h * 0.245);
    ctx.fillText('COLA', 14, h * 0.2);
    ctx.strokeStyle = 'rgba(255,46,136,0.85)';
    ctx.lineWidth = 2;
    ctx.strokeText('COLA', 14, h * 0.2);

    ctx.fillStyle = v.accent;
    ctx.font = jpFont(h * 0.045, 'bold');
    ctx.fillText(v.name, 17, h * 0.5);
    ctx.fillStyle = 'rgba(234,246,255,0.85)';
    ctx.font = MONO_FONT(h * 0.03);
    ctx.fillText(v.tag, 17, h * 0.56);
    ctx.fillStyle = C.lime;
    ctx.font = jpFont(h * 0.04, 'bold');
    ctx.fillText(v.jp, 17, h * 0.62);
    ctx.fillStyle = 'rgba(234,246,255,0.5)';
    ctx.font = MONO_FONT(h * 0.026);
    ctx.fillText(v.note, 17, h * 0.68);

    // vertical kanji margin
    ctx.save();
    ctx.fillStyle = 'rgba(255,46,136,0.72)';
    drawVerticalText(ctx, '冷たい', w - 26, h * 0.12, h * 0.07, 1.15);
    ctx.restore();

    drawBottle(ctx, bx, by, 1.08 + Math.sin(t * 1.6) * 0.012, t, v.liquid[0], v.liquid[1], v.accent, 'NEO');

    // vapor puffs off the cap
    for (let i = 0; i < 7; i++) {
      const p = (t * 0.18 + i * 0.13) % 1;
      ctx.globalAlpha = (1 - p) * 0.18;
      ctx.fillStyle = '#dffaff';
      ctx.beginPath();
      ctx.arc(bx - 10 + Math.sin(i * 4 + t) * 14, by - h * 0.24 - p * h * 0.14, 8 + p * 22, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // price starburst
    starburst(ctx, w * 0.3, h * 0.79, h * 0.105, 13, C.amber, t * 0.35);
    ctx.fillStyle = '#1a0a02';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = BLACK_FONT(h * 0.07);
    ctx.fillText('200', w * 0.3, h * 0.775);
    ctx.font = jpFont(h * 0.032, 'bold');
    ctx.fillText('円', w * 0.3, h * 0.825);

    // "NEW" chip
    ctx.fillStyle = C.red;
    ctx.fillRect(w * 0.75, h * 0.07, w * 0.13, h * 0.045);
    ctx.fillStyle = '#fff';
    ctx.font = BLACK_FONT(h * 0.03);
    ctx.fillText('NEW', w * 0.815, h * 0.0825);

    // condensation on the outer glass pane
    for (let i = 0; i < haze.length; i++) {
      const d = haze[i];
      ctx.fillStyle = `rgba(234,246,255,${d[3]})`;
      ctx.beginPath();
      ctx.arc(d[0], (d[1] + t * 1.6) % h, d[2], 0, TAU);
      ctx.fill();
    }
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      const yy = (d[1] + t * d[3]) % (h + 30) - 10;
      ctx.fillStyle = 'rgba(234,246,255,0.4)';
      ctx.beginPath();
      ctx.arc(d[0], yy, d[2] * 0.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(234,246,255,0.16)';
      ctx.fillRect(d[0] - d[2] * 0.32, yy - 9, d[2] * 0.64, 9);
    }

    // moving glare sheet
    const gx = ((t * 0.12) % 1) * (w + 300) - 150;
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx + 70, 0);
    ctx.lineTo(gx - 90, h);
    ctx.lineTo(gx - 180, h);
    ctx.closePath();
    ctx.fill();

    // bottom strip
    ctx.fillStyle = 'rgba(4,8,14,0.9)';
    ctx.fillRect(0, h - 18, w, 18);
    ctx.fillStyle = v.accent;
    ctx.fillRect(0, h - 18, w, 2);
    ticker(
      ctx,
      0,
      h - 16,
      w,
      16,
      'ICE COLD  •  NEO COLA  •  ネオンコーラ  •  ' + v.name + '  •  200円  •  ',
      t * 30,
      v.accent,
      null,
      0.72
    );

    hud(ctx, w, h, t, v.accent, 'NEO COLA SPOT', 'COLA');

    vhsBands(ctx, w, h, t, 31, glitch * 0.8);
    glitchSlices(ctx, w, h, t, 31, glitch, 0.26);
    scanlines(ctx, w, h, 3, 0.14);
    ctx.restore();
  };
}

// --------------------------------- KARAOKE --------------------------------

function makeKaraokeAd(ctx, w, h) {
  const rand = mulberry32(0x6b0a12);
  const dots = [];
  for (let i = 0; i < 42; i++) dots.push([rand() * w, rand() * h, rand()]);
  const notes = [];
  for (let i = 0; i < 9; i++) notes.push([rand() * w, rand() * h, 0.5 + rand() * 0.9, rand() > 0.5 ? 0 : 1]);

  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#1a0630');
  bg.addColorStop(0.46, '#0b0a22');
  bg.addColorStop(1, '#1d0418');

  const lines = [
    ['光の歌を、君に。', 'NEON NO UTA'],
    ['夜を越えて、踊れ。', 'DANCE THROUGH THE NIGHT'],
    ['電脳の街で君を待つ。', 'WAITING IN THE GRID'],
  ];

  return function drawKaraoke(t) {
    ctx.save();
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // back bloom
    const bloom = ctx.createRadialGradient(w * 0.5, h * 0.4, 4, w * 0.5, h * 0.4, h * 0.1);
    bloom.addColorStop(0, 'rgba(141,75,255,0.36)');
    bloom.addColorStop(1, 'rgba(141,75,255,0)');
    ctx.fillStyle = bloom;
    ctx.beginPath();
    ctx.arc(w * 0.5 + Math.sin(t * 0.5) * 5, h * 0.4, h * 0.1, 0, TAU);
    ctx.fill();

    // halftone
    for (let i = 0; i < dots.length; i++) {
      const d = dots[i];
      ctx.fillStyle = `rgba(34,230,255,${0.035 + d[2] * 0.09})`;
      ctx.beginPath();
      ctx.arc(d[0], (d[1] + t * 2) % h, 0.8 + d[2] * 0.9, 0, TAU);
      ctx.fill();
    }

    // stage beams
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 3; i++) {
      ctx.globalAlpha = 0.09 + i * 0.02;
      ctx.fillStyle = i === 1 ? C.magenta : C.cyan;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h * 0.06);
      ctx.lineTo(w * (0.08 + i * 0.36), h * 0.66);
      ctx.lineTo(w * (0.2 + i * 0.36), h * 0.66);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // frame
    ctx.strokeStyle = 'rgba(34,230,255,0.5)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(3.5, 3.5, w - 7, h - 7);
    ctx.strokeStyle = 'rgba(255,46,136,0.5)';
    ctx.lineWidth = 1;
    ctx.strokeRect(7.5, 7.5, w - 15, h - 15);

    drawIdolPortrait(ctx, w * 0.5, h * 0.44, 0.92, t, C.magenta, C.cyan);

    // titles
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = BLACK_FONT(h * 0.052);
    ctx.fillStyle = C.white;
    ctx.fillText('NEO DIVA', 12, h * 0.086);
    ctx.fillStyle = C.red;
    ctx.font = jpFont(h * 0.02, 'bold');
    ctx.fillText('● REC', 12, h * 0.142);
    ctx.textAlign = 'right';
    ctx.fillStyle = C.lime;
    ctx.fillText('NO.1', w - 12, h * 0.086);
    ctx.fillStyle = 'rgba(234,246,255,0.5)';
    ctx.fillText('KARAOKE', w - 12, h * 0.13);

    ctx.save();
    ctx.fillStyle = 'rgba(34,230,255,0.62)';
    drawVerticalText(ctx, 'カラオケ', w - 18, h * 0.17, h * 0.05, 1.12);
    ctx.restore();

    // lyric card
    const li = Math.floor(t / 4.2) % lines.length;
    const lf = (t / 4.2) % 1;
    ctx.fillStyle = 'rgba(3,3,10,0.7)';
    ctx.fillRect(10, h * 0.725, w - 20, h * 0.11);
    ctx.fillStyle = C.cyan;
    ctx.fillRect(10, h * 0.725, 3, h * 0.11);
    lyric(ctx, w, h, lines[li][0], Math.min(1, 0.15 + lf * 1.1), h * 0.767, h * 0.043, C.amber);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = MONO_FONT(h * 0.018);
    ctx.fillStyle = 'rgba(234,246,255,0.55)';
    ctx.fillText(lines[li][1], w / 2, h * 0.806);

    // score / progress bar
    const prog = 0.3 + 0.68 * Math.abs(Math.sin(t * 0.37));
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(w * 0.16, h * 0.862, w * 0.68, 4);
    ctx.fillStyle = C.magenta;
    ctx.fillRect(w * 0.16, h * 0.862, w * 0.68 * prog, 4);

    // equalizer
    const eqy = h * 0.94;
    for (let i = 0; i < 12; i++) {
      const a = 0.15 + 0.85 * Math.abs(Math.sin(t * 4.2 + i * 0.9) * Math.cos(t * 1.7 + i * 0.35));
      ctx.fillStyle = i % 2 ? C.cyan : C.magenta;
      ctx.fillRect(12 + i * (w - 24) / 12, eqy - a * h * 0.035, (w - 24) / 12 - 2, a * h * 0.035);
    }

    // floating notes
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = jpFont(h * 0.03, 'bold');
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      const ny = ((n[1] + t * (8 + i * 2)) % (h + 25)) - 15;
      const nx = n[0] + Math.sin(t * 1.2 + i) * 6;
      ctx.fillStyle = n[3] ? 'rgba(255,46,136,0.65)' : 'rgba(34,230,255,0.6)';
      ctx.fillText(i % 2 ? '♪' : '♫', nx, ny);
    }

    hud(ctx, w, h, t, C.violet, 'KARAOKE // 08', '');

    const edge = Math.min(t % 8, 8 - (t % 8));
    const glitch = edge < 0.2 ? 1 - edge / 0.2 : Math.sin(t * 5.1) > 0.985 ? 0.5 : 0;
    vhsBands(ctx, w, h, t, 12, glitch);
    glitchSlices(ctx, w, h, t, 12, glitch, 0.18);
    scanlines(ctx, w, h, 3, 0.18);
    ctx.restore();
  };
}

// --------------------------------- KOI HOLOGRAM ---------------------------

function makeKoiAd(ctx, w, h) {
  const rand = mulberry32(0x4b0a99);
  const motes = [];
  for (let i = 0; i < 42; i++) motes.push([rand() * w, rand() * h, 0.4 + rand() * 1.4, 1 + rand() * 4]);

  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#031318');
  bg.addColorStop(0.5, '#04202b');
  bg.addColorStop(1, '#02060c');

  const beam = ctx.createLinearGradient(0, 0, 0, h);
  beam.addColorStop(0, 'rgba(34,230,255,0.20)');
  beam.addColorStop(0.55, 'rgba(34,230,255,0.06)');
  beam.addColorStop(1, 'rgba(34,230,255,0)');

  return function drawHolo(t) {
    const scheme = Math.floor(t / 7) % 3;
    const tint = scheme === 0 ? C.cyan : scheme === 1 ? C.magenta : C.lime;
    const partner = scheme === 0 ? C.magenta : scheme === 1 ? C.cyan : C.cyan;
    ctx.save();
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    if (scheme !== 0) {
      ctx.fillStyle = scheme === 1 ? 'rgba(255,46,136,0.05)' : 'rgba(125,255,208,0.045)';
      ctx.fillRect(0, 0, w, h);
    }

    // projector cone from above
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 0);
    ctx.lineTo(w * 0.9, h);
    ctx.lineTo(w * 0.1, h);
    ctx.closePath();
    ctx.fill();

    // water caustics
    ctx.strokeStyle = 'rgba(125,255,208,0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 7; i++) {
      const yy = h * 0.18 + i * h * 0.11;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const y = yy + Math.sin(x * 0.055 + t * 1.3 + i) * 4;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // ripple rings around the main koi
    ctx.save();
    ctx.translate(w * 0.5, h * 0.42);
    for (let i = 0; i < 3; i++) {
      const p = (t * 0.22 + i / 3) % 1;
      ctx.globalAlpha = (1 - p) * 0.34;
      ctx.strokeStyle = tint;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 18 + p * 82, 10 + p * 38, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    // main koi circles the hologram volume
    const kx = w * 0.5 + Math.sin(t * 0.55) * w * 0.2;
    const ky = h * 0.42 + Math.cos(t * 0.42) * h * 0.11;
    drawKoi(ctx, kx, ky, 1.25, -0.35 + Math.sin(t * 0.55) * 0.35, 'rgba(34,230,255,0.16)', tint);

    // companion koi, alternate hue, opposite phase
    const sx = w * 0.5 - Math.sin(t * 0.43 + 1.4) * w * 0.22;
    const sy = h * 0.53 - Math.cos(t * 0.36 + 1.4) * h * 0.08;
    drawKoi(ctx, sx, sy, 0.72, 0.25 + Math.cos(t * 0.43) * 0.4, 'rgba(255,46,136,0.14)', partner);

    // holographic scan sweep + fine scanlines
    const scanY = (t * 34) % h;
    ctx.fillStyle = 'rgba(34,230,255,0.12)';
    ctx.fillRect(0, scanY, w, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    ctx.fillRect(0, scanY + 2, w, 9);
    scanlines(ctx, w, h, 3, 0.16);

    // floor glow
    ctx.fillStyle = 'rgba(34,230,255,0.10)';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.83, w * 0.34, h * 0.05, 0, 0, TAU);
    ctx.fill();

    // motes
    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      ctx.globalAlpha = 0.2 + 0.5 * Math.abs(Math.sin(t + i));
      ctx.fillStyle = i % 3 ? C.cyan : C.lime;
      ctx.fillRect(m[0] + Math.sin(t * 0.7 + i) * 6, (m[1] + t * m[2] * 4) % h, m[3] * 0.5, m[3] * 0.5);
    }
    ctx.globalAlpha = 1;

    // typography
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = BLACK_FONT(h * 0.043);
    ctx.fillStyle = C.white;
    ctx.fillText('NEO AQUARIUM', 11, h * 0.09);
    ctx.fillStyle = 'rgba(34,230,255,0.7)';
    ctx.font = MONO_FONT(h * 0.019);
    ctx.fillText('LIVE HOLOGRAM  /  TANK 03', 11, h * 0.132);

    ctx.save();
    ctx.fillStyle = scheme === 0 ? 'rgba(234,246,255,0.9)' : tint;
    drawVerticalText(ctx, '錦鯉', w - 30, h * 0.13, h * 0.075, 1.14);
    ctx.restore();

    ctx.fillStyle = tint;
    ctx.font = BLACK_FONT(h * 0.055);
    ctx.fillText('KOI / 2099', 11, h * 0.885);
    ctx.fillStyle = 'rgba(234,246,255,0.55)';
    ctx.font = jpFont(h * 0.021, 'bold');
    ctx.fillText('電脳水族館  •  錦鯉ホログラム', 11, h * 0.935);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(125,255,208,0.8)';
    ctx.font = MONO_FONT(h * 0.021);
    ctx.fillText('○ ONLINE', w - 12, h * 0.935);

    hud(ctx, w, h, t, C.lime, 'HOLO // 03', '鯉');

    // light tube edges
    ctx.globalAlpha = 0.5 + 0.15 * Math.sin(t * 2.3);
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, 3, h);
    ctx.fillStyle = scheme === 1 ? C.violet : C.cyan;
    ctx.fillRect(w - 3, 0, 3, h);
    ctx.globalAlpha = 1;

    const edge = Math.min(t % 7, 7 - (t % 7));
    const glitch = edge < 0.24 ? 1 - edge / 0.24 : Math.sin(t * 7.7) > 0.99 ? 0.4 : 0;
    vhsBands(ctx, w, h, t, 404, glitch);
    glitchSlices(ctx, w, h, t, 404, glitch, 0.22);
    scanlines(ctx, w, h, 3, 0.12);
    ctx.restore();
  };
}

// ------------------------------ LIVE NEWS STRIP ---------------------------

function makeNewsAd(ctx, w, h) {
  const headlines = [
    ['KABUKICHŌ GRID SURGE +12%', '歌舞伎町の電力網が復旧  •  株価は急騰', C.lime],
    ['KAIJU SIGHTING: BAY 7', '東京湾に巨大生物  •  自衛隊が出動', C.red],
    ['NEO COLA RECALL LIFTED', 'ネオンコーラの回収命令が解除  •  200円', C.amber],
    ['SYNTHWAVE 24H TOPS CHARTS', 'FM 88.1 が全夜放送を延長  •  聴取率1位', C.cyan],
  ];
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#050b16');
  bg.addColorStop(1, '#0a0714');

  return function drawNews(t) {
    const period = 4.6;
    const hi = Math.floor(t / period) % headlines.length;
    const lt = t % period;
    const edge = Math.min(lt, period - lt);
    const glitch = edge < 0.28 ? 1 - edge / 0.28 : 0;
    const head = headlines[hi];

    ctx.save();
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // moving data glow
    const gx = ((t * 0.09) % 1) * (w + 200) - 100;
    ctx.fillStyle = 'rgba(34,230,255,0.045)';
    ctx.fillRect(gx, 0, 22, h);

    // left live block
    ctx.fillStyle = '#0b0f1c';
    ctx.fillRect(0, 0, 98, h);
    ctx.fillStyle = C.red;
    ctx.fillRect(0, 0, 98, 3);
    ctx.fillRect(0, h - 3, 98, 3);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = C.red;
    ctx.font = BLACK_FONT(h * 0.19);
    ctx.fillText('NEO', 49, h * 0.36);
    ctx.fillStyle = C.white;
    ctx.font = BLACK_FONT(h * 0.15);
    ctx.fillText('NEWS', 49, h * 0.56);
    ctx.globalAlpha = Math.sin(t * 4.6) > -0.2 ? 1 : 0.3;
    ctx.fillStyle = C.red;
    ctx.beginPath();
    ctx.arc(49, h * 0.76, h * 0.045, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = C.white;
    ctx.font = MONO_FONT(h * 0.065);
    ctx.fillText('LIVE', 49, h * 0.87);

    // headline
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = head[2];
    ctx.font = MONO_FONT(h * 0.085);
    ctx.fillText('● ' + head[1], 110, h * 0.11);
    ctx.save();
    ctx.beginPath();
    ctx.rect(108, h * 0.25, w - 240, h * 0.37);
    ctx.clip();
    ctx.fillStyle = C.white;
    ctx.font = BLACK_FONT(h * 0.16);
    ctx.fillText(head[0], 110 - glitch * 4, h * 0.28);
    ctx.fillStyle = glitch > 0.2 ? C.cyan : 'rgba(34,230,255,0.35)';
    ctx.font = BLACK_FONT(h * 0.16);
    ctx.fillText(head[0], 110 + 1.5, h * 0.28 + 1.5);
    ctx.restore();

    // right-hand info stack
    ctx.textAlign = 'right';
    ctx.fillStyle = C.amber;
    ctx.font = MONO_FONT(h * 0.105);
    ctx.fillText(tc(t, 30).slice(0, 8), w - 14, h * 0.12);
    ctx.fillStyle = 'rgba(234,246,255,0.66)';
    ctx.font = MONO_FONT(h * 0.07);
    const temp = (18 + Math.sin(t * 0.13) * 2).toFixed(1);
    ctx.fillText('TOKYO  ' + temp + '°C', w - 14, h * 0.27);
    ctx.fillStyle = C.lime;
    ctx.font = MONO_FONT(h * 0.075);
    const tick = Math.round(42180 + Math.sin(t * 0.85) * 48 + Math.sin(t * 2.1) * 11);
    ctx.fillText('N225 ' + tick, w - 14, h * 0.39);

    // stock sparkline
    const sx = w - 220;
    const sy = h * 0.52;
    ctx.strokeStyle = 'rgba(125,255,208,0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const yy = sy + Math.sin(i * 0.6 + t * 2.2) * 3 + Math.sin(i * 0.17 - t) * 4;
      if (i === 0) ctx.moveTo(sx + i * 4, yy);
      else ctx.lineTo(sx + i * 4, yy);
    }
    ctx.stroke();

    // yellow split marquee + ticker
    ctx.fillStyle = 'rgba(4,5,10,0.92)';
    ctx.fillRect(0, h - 22, w, 22);
    ctx.fillStyle = C.amber;
    ctx.fillRect(0, h - 22, w, 2);
    ticker(
      ctx,
      10,
      h - 20,
      w - 20,
      20,
      '日経225 ' + tick + '  ▲2.4%     NEO COLA ¥200     電脳都市 +8.9%     ¥/USD 158.2     錦鯉  •  ',
      t * 42,
      C.amber,
      null,
      0.7
    );

    // headline ticker above the marquee
    ctx.fillStyle = C.red;
    ctx.fillRect(98, h * 0.62, 3, 4);

    // cut artefacts
    if (glitch > 0.001) {
      ctx.globalAlpha = glitch * 0.55;
      ctx.fillStyle = C.cyan;
      ctx.fillRect(0, h * 0.3, w, 1.2);
      ctx.fillStyle = C.magenta;
      ctx.fillRect(0, h * 0.55, w, 1);
      ctx.globalAlpha = 1;
    }
    vhsBands(ctx, w, h, t, 812, glitch);
    glitchSlices(ctx, w, h, t, 812, glitch, 0.2);
    scanlines(ctx, w, h, 2, 0.14);

    ctx.strokeStyle = glitch > 0.3 ? 'rgba(255,51,85,0.9)' : 'rgba(34,230,255,0.3)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
    ctx.restore();
  };
}

// ------------------------------ LED DOT BOARD ------------------------------

function makeLedAd(text, color, scroll, phase, sub) {
  return function makeLed(ctx, w, h) {
    return function drawLed(t) {
      ctx.save();
      ctx.fillStyle = '#040506';
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.beginPath();
      ctx.rect(2, 2, w - 4, h - 4);
      ctx.clip();
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.font = jpFont(Math.round(h * 0.52), 'bold');
      ctx.fillStyle = color;
      if (scroll) {
        const tw = ctx.measureText(text).width + 24;
        let sx = -((t * 22) % tw);
        for (let px = sx; px < w + tw; px += tw) ctx.fillText(text, px + 3, h * 0.5);
      } else {
        ctx.textAlign = 'center';
        ctx.fillText(text, w / 2, h * 0.49 + Math.sin(t * 3.1 + phase) * 0.5);
      }
      if (sub) {
        ctx.textAlign = 'left';
        ctx.font = MONO_FONT(h * 0.15);
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.fillText(sub, 5, h * 0.88);
      }
      ctx.restore();

      // dot-matrix mask
      ctx.fillStyle = 'rgba(3,4,6,0.82)';
      for (let x = 1; x < w; x += 3) ctx.fillRect(x, 0, 1, h);
      for (let y = 1; y < h; y += 3) ctx.fillRect(0, y, w, 1);

      // a few individually flickering pixels
      const rand = mulberry32((Math.floor(t * 6 + phase * 3) ^ 0x9e37) >>> 0);
      ctx.fillStyle = color;
      for (let i = 0; i < 5; i++) {
        const px = 2 + Math.floor(rand() * (w - 4) / 3) * 3;
        const py = 2 + Math.floor(rand() * (h - 4) / 3) * 3;
        if (rand() > 0.35) ctx.fillRect(px, py, 1, 1);
      }

      const blink = Math.sin(t * 3.4 + phase) > 0.2;
      ctx.fillStyle = blink ? color : 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.arc(w - 7, 7, 2.4, 0, TAU);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
      ctx.restore();
    };
  };
}

// ---------------------------------------------------------------------------
// Three.js assembly
// ---------------------------------------------------------------------------

export function createBillboards() {
  const group = new THREE.Group();
  group.name = 'billboards';

  const UNIT_PLANE = new THREE.PlaneGeometry(1, 1);
  const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

  const bezelMat = new THREE.MeshStandardMaterial({
    color: 0x090b12,
    roughness: 0.4,
    metalness: 0.75,
    emissive: 0x04060a,
    emissiveIntensity: 0.7,
  });
  const armMat = new THREE.MeshStandardMaterial({
    color: 0x080a10,
    roughness: 0.5,
    metalness: 0.85,
  });

  // Glass pane glare. The texture is offset every frame so the reflection
  // slides over the screens without ever uploading new pixels.
  const glareTex = (() => {
    const { canvas, ctx } = makeCanvas(256, 256);
    const g = ctx.createLinearGradient(0, 256, 256, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.32, 'rgba(180,240,255,0.05)');
    g.addColorStop(0.46, 'rgba(255,255,255,0.20)');
    g.addColorStop(0.52, 'rgba(255,255,255,0.34)');
    g.addColorStop(0.58, 'rgba(180,240,255,0.12)');
    g.addColorStop(0.78, 'rgba(255,255,255,0.04)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    // hard specular streak + rain-bead highlights
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.moveTo(84, 256);
    ctx.lineTo(150, 0);
    ctx.lineTo(158, 0);
    ctx.lineTo(92, 256);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.20)';
    for (let i = 0; i < 18; i++) {
      ctx.beginPath();
      ctx.arc(40 + ((i * 53) % 180), 24 + ((i * 91) % 210), 1 + (i % 3) * 0.8, 0, TAU);
      ctx.fill();
    }
    const t = canvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    return t;
  })();

  const glassMat = new THREE.MeshBasicMaterial({
    map: glareTex,
    transparent: true,
    opacity: 0.52,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });

  const screens = [];
  const details = [];
  let order = 0;
  let cursor = 0;

  function meshBox(mat, sx, sy, sz, x, y, z, parent) {
    const m = new THREE.Mesh(UNIT_BOX, mat);
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  // Bezel greebles are collected and rendered as a single InstancedMesh.
  function detailBox(g, sx, sy, sz, x, y, z) {
    details.push({ g, sx, sy, sz, x, y, z });
  }

  function addMount(g, mount, sw, sh, wallX) {
    if (mount === 'end') {
      for (let sx = -1; sx <= 1; sx += 2) {
        for (let sy = -1; sy <= 1; sy += 2) {
          meshBox(armMat, 0.3, 0.3, 1.3, sx * sw * 0.4, sy * sh * 0.38, -0.7, g);
        }
      }
      meshBox(armMat, 0.36, 7.6, 0.36, -sw * 0.45, -sh * 0.5 - 3.6, -0.5, g);
      meshBox(armMat, 0.36, 7.6, 0.36, sw * 0.45, -sh * 0.5 - 3.6, -0.5, g);
      meshBox(armMat, sw * 0.9, 0.28, 0.28, 0, -sh * 0.5 - 1.1, -0.5, g);
    } else if (mount === 'blade') {
      const len = Math.max(1.4, (wallX || 1.7) + 0.6);
      meshBox(armMat, len, 0.16, 0.16, len * 0.5 - 0.2, sh * 0.3, -0.12, g);
      meshBox(armMat, len, 0.16, 0.16, len * 0.5 - 0.2, -sh * 0.3, -0.12, g);
    } else {
      meshBox(armMat, 0.22, 0.22, 0.9, -sw * 0.32, sh * 0.28, -0.55, g);
      meshBox(armMat, 0.22, 0.22, 0.9, sw * 0.32, sh * 0.28, -0.55, g);
      meshBox(armMat, 0.22, 0.22, 0.9, -sw * 0.32, -sh * 0.28, -0.55, g);
      meshBox(armMat, 0.22, 0.22, 0.9, sw * 0.32, -sh * 0.28, -0.55, g);
      meshBox(armMat, sw * 0.7, 0.16, 0.62, 0, -sh * 0.5 - 0.33, -0.1, g);
    }
  }

  function addScreen(def, pos, rotY, sw, sh, mount, wallX) {
    const g = new THREE.Group();
    g.position.set(pos[0], pos[1], pos[2]);
    g.rotation.y = rotY;
    group.add(g);

    const { canvas, ctx } = makeCanvas(def.w * def.scale, def.h * def.scale);
    const tex = canvasTexture(canvas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearFilter;

    const inner = def.make(ctx, def.w, def.h);
    const draw = (t) => {
      ctx.save();
      ctx.setTransform(def.scale, 0, 0, def.scale, 0, 0);
      ctx.__scale = def.scale;
      inner(t);
      ctx.restore();
    };
    draw(0);
    tex.needsUpdate = true;

    const screen = new THREE.Mesh(
      UNIT_PLANE,
      new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false })
    );
    screen.scale.set(sw, sh, 1);
    screen.position.z = 0.035;
    screen.renderOrder = 1;
    g.add(screen);

    const bezel = meshBox(bezelMat, sw + 0.55, sh + 0.55, 0.42, 0, 0, -0.22, g);
    bezel.renderOrder = 0;

    if (!def.noGlass) {
      const glass = new THREE.Mesh(UNIT_PLANE, glassMat);
      glass.scale.set(sw * 0.99, sh * 0.99, 1);
      glass.position.z = 0.1;
      glass.renderOrder = 4;
      g.add(glass);
    }

    if (def.trim) {
      const trimMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(def.accent).multiplyScalar(1.75),
        toneMapped: false,
        fog: false,
      });
      meshBox(trimMat, sw + 0.42, 0.1, 0.08, 0, sh / 2 + 0.2, 0.15, g);
      meshBox(trimMat, sw + 0.42, 0.1, 0.08, 0, -sh / 2 - 0.2, 0.15, g);
      if (def.sideTrim) {
        meshBox(trimMat, 0.1, sh + 0.42, 0.08, -sw / 2 - 0.2, 0, 0.15, g);
        meshBox(trimMat, 0.1, sh + 0.42, 0.08, sw / 2 + 0.2, 0, 0.15, g);
      }
    }

    addMount(g, mount, sw, sh, wallX);
    if (def.frame) def.frame(g, sw, sh);

    const glow = glowSprite(def.glowColor || def.accent, def.glowScale, def.glowOpacity);
    glow.position.set(0, 0, 1.2);
    glow.material.fog = false;
    glow.renderOrder = 5;
    g.add(glow);

    let spill = null;
    if (def.spill) {
      spill = glowSprite(def.glowColor || def.accent, def.glowScale * 2.3, def.spill);
      spill.position.set(0, 0, -0.12);
      spill.material.fog = false;
      spill.renderOrder = 3;
      g.add(spill);
    }

    const idx = order++;
    screens.push({
      draw,
      tex,
      interval: def.interval,
      next: def.interval * (0.15 + ((idx * 0.37) % 0.7)),
      glow,
      spill,
      glowBase: def.glowOpacity,
      glowScale: def.glowScale,
      spillBase: def.spill || 0,
      phase: idx * 1.9,
    });
  }

  // Screen definitions keyed by LAYOUT.billboards[].id.
  const defs = {
    end: {
      w: 512,
      h: 288,
      scale: 2,
      accent: C.magenta,
      glowColor: C.magenta,
      interval: 1 / 8.5,
      make: makeEndAd,
      trim: true,
      sideTrim: true,
      noGlass: false,
      glowScale: 38,
      glowOpacity: 0.16,
      spill: 0.07,
      frame: (g, sw, sh) => {
        for (let sx = -1; sx <= 1; sx += 2) {
          for (let sy = -1; sy <= 1; sy += 2) {
            detailBox(g, 0.62, 0.62, 0.5, sx * (sw / 2 + 0.22), sy * (sh / 2 + 0.22), 0.12);
          }
        }
        detailBox(g, sw + 0.1, 0.25, 0.3, 0, sh / 2 + 0.55, 0.06);
        for (let i = -3; i <= 3; i++) detailBox(g, 0.55, 0.06, 0.18, i * sw * 0.12, -sh / 2 - 0.52, 0.1);
      },
    },
    rBig: {
      w: 512,
      h: 288,
      scale: 2,
      accent: C.cyan,
      glowColor: C.cyan,
      interval: 1 / 9,
      make: makeColaAd,
      trim: true,
      sideTrim: false,
      noGlass: false,
      glowScale: 21,
      glowOpacity: 0.2,
      spill: 0.08,
      frame: (g, sw, sh) => {
        for (let s = -1; s <= 1; s += 2) {
          detailBox(g, 0.38, sh * 0.62, 0.24, s * (sw / 2 + 0.42), 0, -0.02);
          detailBox(g, 0.18, sh * 0.18, 0.18, s * (sw / 2 + 0.42), sh * 0.29, 0.16);
        }
        detailBox(g, sw + 0.7, 0.34, 0.34, 0, sh / 2 + 0.45, -0.02);
      },
    },
    lVert: {
      w: 192,
      h: 384,
      scale: 2,
      accent: C.violet,
      glowColor: C.cyan,
      interval: 1 / 10.5,
      make: makeKaraokeAd,
      trim: true,
      sideTrim: true,
      noGlass: false,
      glowScale: 14,
      glowOpacity: 0.22,
      spill: 0.06,
      frame: (g, sw, sh) => {
        detailBox(g, sw + 0.36, 0.3, 0.24, 0, sh / 2 + 0.32, 0.02);
        detailBox(g, sw + 0.36, 0.3, 0.24, 0, -sh / 2 - 0.32, 0.02);
        detailBox(g, 0.2, sh * 0.4, 0.22, sw / 2 + 0.34, 0, 0.06);
      },
    },
    rBlade: {
      w: 256,
      h: 384,
      scale: 2,
      accent: C.magenta,
      glowColor: C.cyan,
      interval: 1 / 9.5,
      make: makeKoiAd,
      trim: true,
      sideTrim: true,
      noGlass: false,
      glowScale: 13,
      glowOpacity: 0.22,
      spill: 0.06,
      frame: (g, sw, sh) => {
        detailBox(g, sw + 0.34, 0.26, 0.22, 0, sh / 2 + 0.3, 0);
        detailBox(g, sw + 0.34, 0.26, 0.22, 0, -sh / 2 - 0.3, 0);
        detailBox(g, 0.24, 0.7, 0.3, 0, -sh / 2 - 0.72, -0.12);
      },
    },
    lSmall: {
      w: 480,
      h: 96,
      scale: 2,
      accent: C.amber,
      glowColor: C.amber,
      interval: 1 / 11,
      make: makeNewsAd,
      trim: true,
      sideTrim: false,
      noGlass: true,
      glowScale: 10,
      glowOpacity: 0.2,
      frame: (g, sw, sh) => {
        for (let s = -1; s <= 1; s += 2) detailBox(g, 0.22, sh + 0.3, 0.2, s * (sw / 2 + 0.12), 0, 0.04);
        detailBox(g, sw, 0.18, 0.34, 0, sh / 2 + 0.3, -0.1);
      },
    },
  };

  for (const b of LAYOUT.billboards) {
    const def = defs[b.id];
    if (!def) continue;
    const mount = b.kind === 'megascreen' ? 'end' : b.kind === 'blade' ? 'blade' : 'wall';
    const wallX = mount === 'blade' ? LAYOUT.facadeX - b.pos[0] : 0;
    const pos = b.pos.slice();
    let rotY = b.rotY;
    let sw = b.w;
    let sh = b.h;
    // Facade screens canted ~22 deg toward the street so they read from the camera
    // instead of disappearing edge-on; pushed slightly off the wall to clear it.
    if (Math.abs(rotY) > 1.0) {
      rotY += rotY < 0 ? 0.38 : -0.38;
      pos[0] *= 0.94;
      sw *= 1.05;
      sh *= 1.05;
      // Canting pushes the outer half of the panel into the facade, where the
      // opaque building would hide it. Pull the big right-hand screen clear.
      if (b.id === 'rBig') pos[0] = 8.0;
    }
    addScreen(def, pos, rotY, sw, sh, mount, wallX);
  }

  // Cheap extra dot-matrix shop boards, tucked low on the facades.
  const ledOpen = {
    w: 192,
    h: 60,
    scale: 2,
    accent: C.amber,
    glowColor: C.amber,
    interval: 1 / 9,
    make: makeLedAd('OPEN 24H', C.amber, false, 0.7, '自動ドア  •  ENTER'),
    trim: false,
    noGlass: true,
    glowScale: 7,
    glowOpacity: 0.2,
  };
  const ledPachi = {
    w: 216,
    h: 54,
    scale: 2,
    accent: C.lime,
    glowColor: C.lime,
    interval: 1 / 10,
    make: makeLedAd('パチンコ 777  •  大当たり  •  ', C.lime, true, 2.1, ''),
    trim: false,
    noGlass: true,
    glowScale: 7,
    glowOpacity: 0.18,
  };
  addScreen(ledOpen, [11.2, 7.15, 12], -Math.PI / 2 + 0.3, 3.4, 1.05, 'wall', 0);
  addScreen(ledPachi, [-11.2, 6.55, -16], Math.PI / 2 - 0.3, 4.2, 1.05, 'wall', 0);

  // Merge all collected bezel greebles into one instanced draw.
  if (details.length) {
    const inst = new THREE.InstancedMesh(UNIT_BOX, bezelMat, details.length);
    const m = new THREE.Matrix4();
    const lm = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    for (let i = 0; i < details.length; i++) {
      const d = details[i];
      d.g.updateMatrix();
      lm.compose(p.set(d.x, d.y, d.z), q.identity(), sc.set(d.sx, d.sy, d.sz));
      m.multiplyMatrices(d.g.matrix, lm);
      inst.setMatrixAt(i, m);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    group.add(inst);
  }

  // Staggered redraws with a hard budget of two canvas uploads per frame.
  function update(t, ctx) {
    let budget = 2;
    const n = screens.length;
    for (let i = 0; i < n && budget > 0; i++) {
      const s = screens[cursor];
      cursor = cursor + 1 === n ? 0 : cursor + 1;
      if (t >= s.next) {
        s.draw(t);
        s.tex.needsUpdate = true;
        s.next = t + s.interval;
        budget--;
      }
    }

    // Sliding glare on the glass panes (texture matrix only, no upload).
    glareTex.offset.x = Math.sin(t * 0.055) * 0.14;
    glareTex.offset.y = Math.sin(t * 0.043 + 1.2) * 0.07;
    glassMat.opacity = 0.48 + 0.06 * Math.sin(t * 0.7);

    for (let i = 0; i < n; i++) {
      const s = screens[i];
      const pulse = 0.86 + 0.14 * Math.sin(t * 1.6 + s.phase);
      s.glow.material.opacity = s.glowBase * pulse;
      s.glow.scale.setScalar(s.glowScale * (0.97 + 0.03 * pulse));
      if (s.spill) {
        s.spill.material.opacity = s.spillBase * (0.8 + 0.2 * pulse);
      }
    }
  }

  return { group, update };
}
