// Neon signage layer: vertical kanji pillars, shop fascias, projecting blades,
// rooftop boxes, menu boards, pachinko/vending lightboxes, arrows, holo ads,
// window decals and alley/end-wall boards. Every panel is painted once with
// Canvas2D; per-sign life is driven by deterministic time functions that only
// touch material colours (chase strips move a shared texture offset).
import * as THREE from 'three';
import { LAYOUT, facadeRotY } from '../layout.js';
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
const WHITE = '#f8fcff';

// ---------------------------------------------------------------------------
// canvas helpers

function css(hex) {
  return '#' + hex.toString(16).padStart(6, '0');
}

function rgba(hex, a) {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  return `rgba(${r},${g},${b},${a})`;
}

function lighten(hex, amt) {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  const f = (v) => Math.round(v + (255 - v) * amt);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

function scanlines(ctx, w, h, alpha = 0.16, step = 3) {
  ctx.fillStyle = `rgba(0,0,0,${alpha})`;
  for (let y = 0; y < h; y += step) ctx.fillRect(0, y, w, 1);
}

function grime(ctx, w, h, rand, hex, count = 90) {
  for (let i = 0; i < count; i++) {
    const x = (rand() * w) | 0;
    const y = (rand() * h) | 0;
    if (rand() > 0.45) ctx.fillStyle = 'rgba(0,0,0,0.26)';
    else ctx.fillStyle = rgba(hex, 0.06 + rand() * 0.14);
    ctx.fillRect(x, y, 1 + ((rand() * 2) | 0), 1 + ((rand() * 5) | 0));
  }
}

function chips(ctx, w, h, rand, count) {
  // peeled paint / dead pixels along the panel edges
  for (let i = 0; i < count; i++) {
    const x = rand() < 0.5 ? (rand() * w * 0.12) | 0 : w - ((rand() * w * 0.12) | 0);
    const y = (rand() * h) | 0;
    ctx.fillStyle = `rgba(0,0,0,${0.4 + rand() * 0.4})`;
    ctx.fillRect(x, y, 2 + ((rand() * 4) | 0), 1 + ((rand() * 6) | 0));
  }
}

function bolts(ctx, w, h) {
  ctx.fillStyle = 'rgba(8,10,16,0.95)';
  const pts = [[6, 6], [w - 6, 6], [6, h - 6], [w - 6, h - 6]];
  for (let i = 0; i < pts.length; i++) {
    ctx.beginPath();
    ctx.arc(pts[i][0], pts[i][1], 2.6, 0, TAU);
    ctx.fill();
  }
}

function panelBg(ctx, w, h, hex) {
  const g = ctx.createLinearGradient(0, 0, w * 0.35, h);
  g.addColorStop(0, 'rgba(15,19,31,0.97)');
  g.addColorStop(0.52, 'rgba(5,8,16,0.96)');
  g.addColorStop(1, 'rgba(2,3,8,0.985)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // faint colour wash from the tubes
  const wash = ctx.createLinearGradient(0, 0, w, h);
  wash.addColorStop(0, rgba(hex, 0.1));
  wash.addColorStop(0.45, rgba(hex, 0.015));
  wash.addColorStop(1, rgba(hex, 0.05));
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, h);
  // vertical ribs
  const ribW = Math.max(1, Math.round(w * 0.006));
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  for (let i = 1; i < 5; i++) ctx.fillRect(Math.round((w * i) / 5) - (ribW >> 1), 0, ribW, h);
}

function fitFont(ctx, text, maxW, start, min, weight = 'bold') {
  let size = start;
  ctx.font = jpFont(size, weight);
  while (ctx.measureText(text).width > maxW && size > min) {
    size -= 2;
    ctx.font = jpFont(size, weight);
  }
  return size;
}

function glowText(ctx, text, x, y, size, hex, alpha = 0.62) {
  const col = css(hex);
  ctx.save();
  ctx.font = jpFont(size, 'bold');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = col;
  ctx.shadowBlur = Math.max(8, size * 0.36);
  ctx.fillStyle = lighten(hex, 0.55);
  ctx.fillText(text, x, y);
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = WHITE;
  ctx.font = jpFont(size, 'bold');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// sign textures

// Narrow vertical pillar: dark panel, glowing tube border, vertical copy.
function verticalTexture(def) {
  const W = def.hero ? 512 : def.big ? 384 : 256;
  const ratio = Math.max(1.1, Math.min(9, def.h / Math.max(0.4, def.w)));
  const H = Math.max(480, Math.min(1800, Math.round((W * ratio) / 8) * 8));
  const { canvas, ctx } = makeCanvas(W, H);
  const rand = mulberry32((def.seed * 2654435761) >>> 0);
  const hex = def.color;
  const col = css(hex);
  const chars = Array.from(def.text);
  const gap = 1.04;
  const age = 0.35 + ((def.seed * 7) % 10) * 0.06;

  if (!def.pure) {
    panelBg(ctx, W, H, hex);
    // header LED band
    const band = Math.max(20, Math.round(H * 0.042));
    ctx.fillStyle = rgba(hex, 0.22);
    ctx.fillRect(0, 0, W, band);
    ctx.fillStyle = rgba(hex, 0.85);
    for (let i = 0; i < 7; i++) ctx.fillRect(10 + i * 12, Math.round(band * 0.38), 5, 5);
    // outer tube frame
    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = Math.max(12, W * 0.07);
    ctx.strokeStyle = rgba(hex, 0.95);
    ctx.lineWidth = Math.max(3, Math.round(W * 0.032));
    ctx.strokeRect(4, 4, W - 8, H - 8);
    ctx.restore();
    ctx.strokeStyle = rgba(hex, 0.3);
    ctx.lineWidth = 2;
    ctx.strokeRect(Math.round(W * 0.1), Math.round(W * 0.1), Math.round(W * 0.8), H - Math.round(W * 0.2));
    // side mounting rails
    ctx.fillStyle = 'rgba(4,6,12,0.85)';
    ctx.fillRect(0, H * 0.15, Math.round(W * 0.035), H * 0.7);
    ctx.fillRect(W - Math.round(W * 0.035), H * 0.15, Math.round(W * 0.035), H * 0.7);
  } else {
    // pure neon tubes: only slim edge brackets
    ctx.strokeStyle = rgba(hex, 0.32);
    ctx.lineWidth = Math.max(2, W * 0.012);
    ctx.beginPath();
    ctx.moveTo(10, 6);
    ctx.lineTo(10, H - 6);
    ctx.moveTo(W - 10, 6);
    ctx.lineTo(W - 10, H - 6);
    ctx.stroke();
  }

  // vertical kanji: soft glow pass + crisp core pass
  const size = Math.max(24, Math.floor(Math.min(W * 0.66, (H * 0.66) / (chars.length * gap))));
  const total = size * (1 + gap * (chars.length - 1));
  const startY = (H - total) * 0.5 - size * 0.02;
  if (!def.pure) {
    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = Math.max(12, W * 0.16);
    ctx.fillStyle = lighten(hex, 0.5);
    drawVerticalText(ctx, def.text, W * 0.5, startY, size, gap);
    ctx.restore();
  }
  ctx.save();
  ctx.globalAlpha = def.pure ? 1 : 0.78;
  ctx.fillStyle = WHITE;
  drawVerticalText(ctx, def.text, W * 0.5, startY, size, gap);
  ctx.restore();

  // latin subtitle near the foot
  if (def.sub) {
    const subSize = Math.max(10, Math.round(W * 0.075));
    const fit = fitFont(ctx, def.sub, W * 0.82, subSize, 8);
    ctx.font = jpFont(fit, 'bold');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = rgba(hex, 0.78);
    ctx.fillText(def.sub, W * 0.5, H - Math.max(22, W * 0.12));
  }

  if (!def.pure) {
    grime(ctx, W, H, rand, hex, def.hero ? 200 : 110);
    chips(ctx, W, H, rand, 14);
    scanlines(ctx, W, H, 0.15 + age * 0.06, 3);
    bolts(ctx, W, H);
  } else {
    scanlines(ctx, W, H, 0.08, 4);
  }
  return canvas;
}

// Wide shop fascia: dark band, tube edges, horizontal painted copy.
function fasciaTexture(def) {
  const W = def.big ? 768 : 512;
  const H = Math.max(64, Math.min(256, Math.round((W * Math.max(0.16, def.h)) / Math.max(0.7, def.w))));
  const { canvas, ctx } = makeCanvas(W, H);
  const rand = mulberry32((def.seed * 40503 + 7) >>> 0);
  const hex = def.color;
  const col = css(hex);

  panelBg(ctx, W, H, hex);

  // tube lines rimming the band
  ctx.save();
  ctx.shadowColor = col;
  ctx.shadowBlur = Math.max(8, H * 0.12);
  ctx.strokeStyle = rgba(hex, 0.9);
  ctx.lineWidth = Math.max(2, H * 0.045);
  ctx.beginPath();
  ctx.moveTo(0, 3);
  ctx.lineTo(W, 3);
  ctx.moveTo(0, H - 3);
  ctx.lineTo(W, H - 3);
  ctx.stroke();
  ctx.restore();

  // colour end caps
  ctx.fillStyle = rgba(hex, 0.4);
  ctx.fillRect(0, 0, Math.round(W * 0.012), H);
  ctx.fillRect(W - Math.round(W * 0.012), 0, Math.round(W * 0.012), H);
  ctx.fillStyle = rgba(hex, 0.8);
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(Math.round(W * 0.035) + i * 9, Math.round(H * 0.22), 5, 5);
    ctx.fillRect(W - Math.round(W * 0.035) - i * 9, Math.round(H * 0.22), 5, 5);
  }

  const size = fitFont(ctx, def.text, W * 0.86, Math.round(H * 0.48), 12);
  glowText(ctx, def.text, W * 0.5, H * 0.4, size, hex, 0.66);

  if (def.sub) {
    const subSize = Math.max(9, Math.round(H * 0.15));
    const fit = fitFont(ctx, def.sub, W * 0.84, subSize, 7);
    ctx.font = jpFont(fit, 'bold');
    ctx.fillStyle = rgba(hex, 0.74);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(def.sub, W * 0.5, H * 0.78);
  }

  // little direction chevrons
  ctx.fillStyle = rgba(hex, 0.5);
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.moveTo(Math.round(W * 0.02) + i * 10, H * 0.6);
    ctx.lineTo(Math.round(W * 0.02) + 8 + i * 10, H * 0.5);
    ctx.lineTo(Math.round(W * 0.02) + 8 + i * 10, H * 0.7);
    ctx.closePath();
    ctx.fill();
  }

  grime(ctx, W, H, rand, hex, 90);
  chips(ctx, W, H, rand, 10);
  scanlines(ctx, W, H, 0.16, 3);
  bolts(ctx, W, H);
  return canvas;
}

// Projecting blade sign: tall narrow light box, read from both directions.
function bladeTexture(def) {
  const W = def.hero ? 384 : 320;
  const ratio = Math.max(1, Math.min(5, def.h / Math.max(0.5, def.w)));
  const H = Math.max(320, Math.min(900, Math.round((W * ratio) / 8) * 8));
  const { canvas, ctx } = makeCanvas(W, H);
  const rand = mulberry32((def.seed * 2246822519) >>> 0);
  const hex = def.color;
  const col = css(hex);
  const chars = Array.from(def.text);
  const gap = 1.04;

  panelBg(ctx, W, H, hex);

  ctx.save();
  ctx.shadowColor = col;
  ctx.shadowBlur = Math.max(10, W * 0.1);
  ctx.strokeStyle = rgba(hex, 0.95);
  ctx.lineWidth = Math.max(3, W * 0.02);
  ctx.strokeRect(5, 5, W - 10, H - 10);
  ctx.restore();
  ctx.strokeStyle = rgba(hex, 0.3);
  ctx.lineWidth = 2;
  ctx.strokeRect(13, 13, W - 26, H - 26);

  // mounting chevrons
  ctx.fillStyle = rgba(hex, 0.6);
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(20, 26 + i * 9, 10, 2);
    ctx.fillRect(W - 30, 26 + i * 9, 10, 2);
  }

  const size = Math.max(22, Math.floor(Math.min(W * 0.58, (H * 0.64) / (chars.length * gap))));
  const total = size * (1 + gap * (chars.length - 1));
  const startY = (H - total) * 0.48;
  ctx.save();
  ctx.shadowColor = col;
  ctx.shadowBlur = Math.max(10, W * 0.12);
  ctx.fillStyle = lighten(hex, 0.5);
  drawVerticalText(ctx, def.text, W * 0.5, startY, size, gap);
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = 0.78;
  ctx.fillStyle = WHITE;
  drawVerticalText(ctx, def.text, W * 0.5, startY, size, gap);
  ctx.restore();

  if (def.sub) {
    const subSize = Math.max(9, Math.round(W * 0.072));
    const fit = fitFont(ctx, def.sub, W * 0.84, subSize, 7);
    ctx.font = jpFont(fit, 'bold');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = rgba(hex, 0.72);
    ctx.fillText(def.sub, W * 0.5, H - 30);
  }

  grime(ctx, W, H, rand, hex, 100);
  chips(ctx, W, H, rand, 10);
  scanlines(ctx, W, H, 0.15, 3);
  return canvas;
}

// Tiny stacked window ad: header strip, two glyphs and a faux barcode.
function adTexture(text, sub, color, seed) {
  const W = 256;
  const H = 320;
  const { canvas, ctx } = makeCanvas(W, H);
  const rand = mulberry32(seed >>> 0);
  const hex = color;
  const col = css(hex);

  panelBg(ctx, W, H, hex);
  ctx.fillStyle = rgba(hex, 0.78);
  ctx.fillRect(0, 0, W, 40);
  const headSize = fitFont(ctx, sub, W - 20, 22, 10);
  ctx.font = jpFont(headSize, 'bold');
  ctx.fillStyle = '#04060d';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(sub, W / 2, 20);

  const chars = Array.from(text);
  const size = Math.max(18, Math.floor(Math.min(W * 0.86, (H * 0.64) / (chars.length * 1.05))));
  ctx.save();
  ctx.shadowColor = col;
  ctx.shadowBlur = 14;
  ctx.fillStyle = lighten(hex, 0.5);
  drawVerticalText(ctx, text, W / 2, 64, size, 1.05);
  ctx.restore();

  ctx.fillStyle = 'rgba(234,246,255,0.55)';
  for (let i = 0; i < 34; i++) {
    const bw = 1 + ((rand() * 3) | 0);
    ctx.fillRect(10 + i * 7, H - 34, bw, 16);
  }
  ctx.fillStyle = rgba(hex, 0.6);
  ctx.fillRect(20, 46, 5, H - 82);

  // rounded corner brackets + edge frame
  ctx.strokeStyle = rgba(hex, 0.75);
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, H - 2);
  ctx.strokeStyle = rgba(hex, 0.35);
  ctx.beginPath();
  ctx.moveTo(8, 52);
  ctx.lineTo(8, H - 8);
  ctx.lineTo(W - 8, H - 8);
  ctx.lineTo(W - 8, 52);
  ctx.stroke();

  grime(ctx, W, H, rand, hex, 40);
  scanlines(ctx, W, H, 0.18, 3);
  return canvas;
}

// Menu lightbox: header, ruled rows of dishes and prices.
function menuTexture(def) {
  const W = 320;
  const H = 480;
  const { canvas, ctx } = makeCanvas(W, H);
  const rand = mulberry32((def.seed * 7919 + 3) >>> 0);
  const hex = def.color;
  const col = css(hex);

  panelBg(ctx, W, H, hex);
  ctx.strokeStyle = rgba(hex, 0.55);
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 10, W - 20, H - 20);
  ctx.save();
  ctx.shadowColor = col;
  ctx.shadowBlur = 10;
  ctx.fillStyle = rgba(hex, 0.8);
  ctx.fillRect(18, 22, W - 36, 58);
  ctx.restore();
  ctx.font = jpFont(30, 'bold');
  ctx.fillStyle = '#04060d';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('MENU', W * 0.5, 50);
  const titleSize = fitFont(ctx, def.text, W - 40, 24, 12);
  glowText(ctx, def.text, W * 0.5, 104, titleSize, hex, 0.6);

  const items = MENU_ITEMS[def.seed % MENU_ITEMS.length];
  for (let i = 0; i < items.length; i++) {
    const y = 152 + i * 46;
    const size = 20;
    ctx.font = jpFont(size, 'bold');
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = rgba(hex, 0.18);
    ctx.fillRect(22, y - 17, W - 44, 34);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(240,248,255,0.92)' : 'rgba(196,214,228,0.82)';
    ctx.fillText(items[i][0], 30, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = rgba(hex, 0.92);
    ctx.fillText(items[i][1], W - 30, y);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(22, y + 22);
    ctx.lineTo(W - 22, y + 22);
    ctx.stroke();
  }
  ctx.font = jpFont(13, 'bold');
  ctx.textAlign = 'center';
  ctx.fillStyle = rgba(hex, 0.6);
  ctx.fillText('営業中 ・ OPEN LATE', W * 0.5, H - 30);

  grime(ctx, W, H, rand, hex, 60);
  scanlines(ctx, W, H, 0.14, 3);
  bolts(ctx, W, H);
  return canvas;
}

// Pachinko / arcade frontage: loud colour, giant type, bulb ring.
function pachinkoTexture(def) {
  const W = 512;
  const H = 448;
  const { canvas, ctx } = makeCanvas(W, H);
  const rand = mulberry32((def.seed * 6451 + 11) >>> 0);
  const hex = def.color;
  const col = css(hex);
  const extra = def.color2 ?? PALETTE.cyan;

  panelBg(ctx, W, H, hex);
  const glowGrad = ctx.createRadialGradient(W * 0.5, H * 0.46, 20, W * 0.5, H * 0.46, W * 0.7);
  glowGrad.addColorStop(0, rgba(hex, 0.4));
  glowGrad.addColorStop(0.6, rgba(hex, 0.12));
  glowGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glowGrad;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.shadowColor = col;
  ctx.shadowBlur = 26;
  ctx.strokeStyle = rgba(hex, 0.95);
  ctx.lineWidth = 5;
  ctx.strokeRect(8, 8, W - 16, H - 16);
  ctx.restore();

  // static corner bulbs (extra animated chase strips are added in the scene)
  const bulb = (x, y, radius, c) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.45, rgba(c, 0.9));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
  };
  for (let i = 0; i < 9; i++) {
    bulb(24 + i * 16, 22, 7, extra);
    bulb(W - 24 - i * 16, H - 22, 7, hex);
  }

  const title = 'パチンコ';
  const size = fitFont(ctx, title, W * 0.84, 150, 40);
  glowText(ctx, title, W * 0.5, H * 0.35, size, hex, 0.77);

  // 777 window
  ctx.fillStyle = 'rgba(5,8,16,0.9)';
  ctx.fillRect(W * 0.26, H * 0.55, W * 0.48, H * 0.18);
  ctx.strokeStyle = rgba(extra, 0.8);
  ctx.lineWidth = 3;
  ctx.strokeRect(W * 0.26, H * 0.55, W * 0.48, H * 0.18);
  ctx.font = jpFont(58, 'bold');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.shadowColor = css(extra);
  ctx.shadowBlur = 22;
  ctx.fillStyle = lighten(extra, 0.4);
  ctx.fillText('7 7 7', W * 0.5, H * 0.64);
  ctx.restore();

  const subSize = fitFont(ctx, def.sub ?? 'PACHINKO', W * 0.8, 34, 12);
  ctx.font = jpFont(subSize, 'bold');
  ctx.textAlign = 'center';
  ctx.fillStyle = rgba(hex, 0.82);
  ctx.fillText(def.sub ?? 'PACHINKO', W * 0.5, H * 0.86);

  grime(ctx, W, H, rand, hex, 90);
  scanlines(ctx, W, H, 0.1, 5);
  bolts(ctx, W, H);
  return canvas;
}

// Vending machine side panel.
function vendingTexture(def) {
  const W = 256;
  const H = 448;
  const { canvas, ctx } = makeCanvas(W, H);
  const rand = mulberry32((def.seed * 3571 + 5) >>> 0);
  const hex = def.color;
  const col = css(hex);

  panelBg(ctx, W, H, hex);
  ctx.save();
  ctx.shadowColor = col;
  ctx.shadowBlur = 16;
  ctx.fillStyle = rgba(hex, 0.85);
  ctx.fillRect(0, 0, W, 66);
  ctx.restore();
  ctx.font = jpFont(30, 'bold');
  ctx.fillStyle = '#04060d';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ドリンク', W * 0.5, 33);

  ctx.font = jpFont(13, 'bold');
  ctx.fillStyle = 'rgba(4,6,13,0.65)';
  ctx.fillRect(0, 66, W, 26);
  ctx.fillStyle = 'rgba(234,246,255,0.85)';
  ctx.textAlign = 'left';
  ctx.fillText('COLD', 14, 80);
  ctx.textAlign = 'right';
  ctx.fillText('HOT', W - 14, 80);

  // can grid
  const canCols = ['#ff3355', '#22e6ff', '#7dffb0', '#ffb43d', '#8d4bff', '#eaf6ff'];
  const prices = ['¥120', '¥130', '¥150', '¥110', '¥160', '¥140'];
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3; c++) {
      const idx = (r * 3 + c + def.seed) % canCols.length;
      const x = 18 + c * 76;
      const y = 108 + r * 112;
      ctx.fillStyle = 'rgba(8,11,19,0.9)';
      ctx.fillRect(x - 4, y - 6, 58, 98);
      ctx.fillStyle = canCols[idx];
      ctx.globalAlpha = 0.9;
      ctx.fillRect(x, y, 46, 72);
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(255,255,255,0.32)';
      ctx.fillRect(x + 6, y + 6, 6, 58);
      ctx.fillStyle = 'rgba(4,6,12,0.78)';
      ctx.fillRect(x + 8, y + 24, 30, 14);
      ctx.font = jpFont(10, 'bold');
      ctx.fillStyle = '#f4f0e4';
      ctx.textAlign = 'center';
      ctx.fillText(prices[idx], x + 23, y + 84);
    }
  }

  // payment panel + dispenser
  ctx.fillStyle = 'rgba(8,11,19,0.95)';
  ctx.fillRect(18, 330, W - 36, 46);
  ctx.strokeStyle = rgba(hex, 0.5);
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 330, W - 36, 46);
  ctx.fillStyle = 'rgba(234,246,255,0.35)';
  ctx.fillRect(30, 340, 96, 8);
  ctx.fillRect(30, 356, 52, 6);
  ctx.fillStyle = rgba(hex, 0.9);
  ctx.fillRect(W - 62, 340, 28, 26);
  ctx.fillStyle = 'rgba(2,3,8,0.95)';
  ctx.fillRect(20, H - 54, W - 40, 30);

  grime(ctx, W, H, rand, hex, 50);
  scanlines(ctx, W, H, 0.15, 3);
  bolts(ctx, W, H);
  return canvas;
}

// Directional arrow blade.
function arrowTexture(def) {
  const W = 256;
  const H = 160;
  const { canvas, ctx } = makeCanvas(W, H);
  const hex = def.color;
  const col = css(hex);
  const dir = def.dir ?? 'down';

  panelBg(ctx, W, H, hex);
  ctx.strokeStyle = rgba(hex, 0.6);
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, W - 8, H - 8);

  const labelSize = fitFont(ctx, def.text, W - 28, 30, 12);
  glowText(ctx, def.text, W * 0.5, 28, labelSize, hex, 0.6);

  ctx.save();
  ctx.shadowColor = col;
  ctx.shadowBlur = 18;
  ctx.fillStyle = rgba(hex, 0.92);
  if (dir === 'down') {
    ctx.beginPath();
    ctx.moveTo(W * 0.5, H - 14);
    ctx.lineTo(W * 0.22, H - 68);
    ctx.lineTo(W * 0.42, H - 68);
    ctx.lineTo(W * 0.42, 62);
    ctx.lineTo(W * 0.58, 62);
    ctx.lineTo(W * 0.58, H - 68);
    ctx.lineTo(W * 0.78, H - 68);
    ctx.closePath();
    ctx.fill();
  } else if (dir === 'left') {
    ctx.beginPath();
    ctx.moveTo(20, H * 0.62);
    ctx.lineTo(84, H * 0.38);
    ctx.lineTo(84, H * 0.52);
    ctx.lineTo(W - 26, H * 0.52);
    ctx.lineTo(W - 26, H * 0.74);
    ctx.lineTo(84, H * 0.74);
    ctx.lineTo(84, H * 0.88);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(W - 20, H * 0.62);
    ctx.lineTo(W - 84, H * 0.38);
    ctx.lineTo(W - 84, H * 0.52);
    ctx.lineTo(26, H * 0.52);
    ctx.lineTo(26, H * 0.74);
    ctx.lineTo(W - 84, H * 0.74);
    ctx.lineTo(W - 84, H * 0.88);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  scanlines(ctx, W, H, 0.12, 2);
  return canvas;
}

// Rooftop lightbox face.
function rooftopTexture(def) {
  const W = 512;
  const H = 160;
  const { canvas, ctx } = makeCanvas(W, H);
  const rand = mulberry32((def.seed * 811 + 9) >>> 0);
  const hex = def.color;
  const col = css(hex);

  panelBg(ctx, W, H, hex);
  ctx.save();
  ctx.shadowColor = col;
  ctx.shadowBlur = 16;
  ctx.strokeStyle = rgba(hex, 0.9);
  ctx.lineWidth = 4;
  ctx.strokeRect(9, 9, W - 18, H - 18);
  ctx.restore();
  ctx.strokeStyle = rgba(hex, 0.28);
  ctx.lineWidth = 1;
  ctx.strokeRect(20, 20, W - 40, H - 40);

  const size = fitFont(ctx, def.text, W - 70, 84, 30);
  glowText(ctx, def.text, W * 0.5, H * 0.45, size, hex, 0.74);
  if (def.sub) {
    const subSize = fitFont(ctx, def.sub, W - 80, 22, 10);
    ctx.font = jpFont(subSize, 'bold');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = rgba(hex, 0.65);
    ctx.fillText(def.sub, W * 0.5, H * 0.79);
  }
  ctx.fillStyle = rgba(hex, 0.7);
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(30 + i * 12, 30, 5, 5);
    ctx.fillRect(W - 30 - i * 12, H - 30, 5, 5);
  }
  grime(ctx, W, H, rand, hex, 60);
  scanlines(ctx, W, H, 0.13, 3);
  return canvas;
}

// Square rooftop side face: compact badge so the camera-facing plane isn't
// stretched by the wide street-side texture.
function rooftopBadgeTexture(def) {
  const W = 320;
  const H = 256;
  const { canvas, ctx } = makeCanvas(W, H);
  const rand = mulberry32((def.seed * 977 + 17) >>> 0);
  const hex = def.color;
  const col = css(hex);

  panelBg(ctx, W, H, hex);
  ctx.save();
  ctx.shadowColor = col;
  ctx.shadowBlur = 14;
  ctx.strokeStyle = rgba(hex, 0.9);
  ctx.lineWidth = 4;
  ctx.strokeRect(9, 9, W - 18, H - 18);
  ctx.restore();
  ctx.fillStyle = rgba(hex, 0.3);
  ctx.fillRect(0, 0, W, 8);

  const badge = def.badge ?? def.text;
  const chars = Array.from(badge);
  const size = Math.max(30, Math.floor(Math.min(W * 0.7, (H * 0.5) / (chars.length * 1.05))));
  const total = size * (1 + 1.05 * (chars.length - 1));
  const startY = (H - total) * 0.5 - 8;
  ctx.save();
  ctx.shadowColor = col;
  ctx.shadowBlur = 20;
  ctx.fillStyle = lighten(hex, 0.5);
  drawVerticalText(ctx, badge, W * 0.5, startY, size, 1.05);
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = 0.72;
  ctx.fillStyle = WHITE;
  drawVerticalText(ctx, badge, W * 0.5, startY, size, 1.05);
  ctx.restore();

  if (def.sub) {
    const subSize = fitFont(ctx, def.sub, W - 40, 20, 9);
    ctx.font = jpFont(subSize, 'bold');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = rgba(hex, 0.72);
    ctx.fillText(def.sub, W * 0.5, H - 26);
  }

  grime(ctx, W, H, rand, hex, 40);
  scanlines(ctx, W, H, 0.13, 3);
  bolts(ctx, W, H);
  return canvas;
}

// Floor-level holo ad: additive, transparent, corner-bracketed.
function holoTexture(def) {
  const W = 384;
  const H = 256;
  const { canvas, ctx } = makeCanvas(W, H);
  const rand = mulberry32((def.seed * 4271 + 13) >>> 0);
  const hex = def.color;
  const col = css(hex);

  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.shadowColor = col;
  ctx.shadowBlur = 16;
  ctx.strokeStyle = rgba(hex, 0.9);
  ctx.lineWidth = 2.5;
  // corner brackets only
  const m = 12;
  const l = 44;
  ctx.beginPath();
  ctx.moveTo(m, m + l); ctx.lineTo(m, m); ctx.lineTo(m + l, m);
  ctx.moveTo(W - m - l, m); ctx.lineTo(W - m, m); ctx.lineTo(W - m, m + l);
  ctx.moveTo(W - m, H - m - l); ctx.lineTo(W - m, H - m); ctx.lineTo(W - m - l, H - m);
  ctx.moveTo(m + l, H - m); ctx.lineTo(m, H - m); ctx.lineTo(m, H - m - l);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = rgba(hex, 0.16);
  ctx.fillRect(m, m, W - m * 2, H - m * 2);

  const chars = Array.from(def.text);
  const size = Math.max(32, Math.floor(Math.min(W * 0.42, (H * 0.52) / (chars.length * 1.02))));
  ctx.save();
  ctx.shadowColor = col;
  ctx.shadowBlur = 22;
  ctx.fillStyle = lighten(hex, 0.45);
  drawVerticalText(ctx, def.text, W * 0.5, H * 0.14, size, 1.02);
  ctx.restore();

  if (def.sub) {
    const subSize = fitFont(ctx, def.sub, W - 60, 22, 9);
    ctx.font = jpFont(subSize, 'bold');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = rgba(hex, 0.75);
    ctx.fillText(def.sub, W * 0.5, H - 34);
  }

  // scan gaps -> transparency for the additive projection
  ctx.globalCompositeOperation = 'destination-out';
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);
  ctx.globalCompositeOperation = 'source-over';
  scanlines(ctx, W, H, 0.05, 3);

  // floating dust noise
  ctx.fillStyle = rgba(hex, 0.45);
  for (let i = 0; i < 16; i++) ctx.fillRect((rand() * W) | 0, (rand() * H) | 0, 2, 2);
  return canvas;
}

// Tiny window decal.
function decalTexture(text, color, seed) {
  const W = 256;
  const H = 96;
  const { canvas, ctx } = makeCanvas(W, H);
  const hex = color;
  const col = css(hex);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = rgba(hex, 0.09);
  ctx.fillRect(6, 6, W - 12, H - 12);
  ctx.strokeStyle = rgba(hex, 0.72);
  ctx.lineWidth = 3;
  ctx.strokeRect(6, 6, W - 12, H - 12);
  ctx.save();
  ctx.shadowColor = col;
  ctx.shadowBlur = 12;
  ctx.fillStyle = lighten(hex, 0.4);
  const size = fitFont(ctx, text, W - 44, 44, 14);
  ctx.font = jpFont(size, 'bold');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, W * 0.5, H * 0.5);
  ctx.restore();
  ctx.fillStyle = rgba(hex, 0.4);
  for (let i = 0; i < 6; i++) ctx.fillRect(18 + i * 9, H - 14, 4, 2);
  return canvas;
}

function chaseCanvas(vertical) {
  const W = vertical ? 64 : 256;
  const H = vertical ? 256 : 64;
  const { canvas, ctx } = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  const count = 7;
  for (let i = 0; i < count; i++) {
    const x = vertical ? W * 0.5 : (W / count) * (i + 0.5);
    const y = vertical ? (H / count) * (i + 0.5) : H * 0.5;
    const r = vertical ? W * 0.27 : H * 0.27;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r + 4);
    g.addColorStop(0, 'rgba(255,255,255,0.98)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.65)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r + 4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(x, y, vertical ? 2.2 : 2.2, 0, TAU);
    ctx.fill();
  }
  return canvas;
}

// ---------------------------------------------------------------------------
// copy decks

const MENU_ITEMS = [
  [['醤油ラーメン', '¥900'], ['味噌ラーメン', '¥950'], ['餃子', '¥450'], ['唐揚げ', '¥550'], ['生ビール', '¥600']],
  [['焼鳥', '¥180'], ['おでん', '¥450'], ['刺身', '¥1,200'], ['天ぷら', '¥980'], ['ハイボール', '¥550']],
  [['うどん', '¥650'], ['そば', '¥700'], ['カレー', '¥850'], ['定食', '¥980'], ['味噌汁', '¥180']],
  [['コーヒー', '¥400'], ['抹茶', '¥450'], ['ケーキ', '¥550'], ['寿司', '¥1,500'], ['焼肉', '¥2,400']],
  [['冷奴', '¥350'], ['枝豆', '¥320'], ['漬物', '¥280'], ['巻物', '¥700'], ['生ビール', '¥600']],
];

// ---------------------------------------------------------------------------
// content: vertical kanji pillars

const VERTICAL_SIGNS = [
  { side: 'R', z: 37.5, y: 15.0, w: 1.6, h: 6.2, text: '焼肉', color: PALETTE.amber, sub: 'YAKINIKU', seed: 101, hero: true, mode: 1 },
  { side: 'R', z: 30.0, y: 10.0, w: 1.25, h: 4.4, text: 'ゲーム', color: PALETTE.cyan, sub: 'GAME', seed: 102, mode: 3 },
  { side: 'R', z: 20.5, y: 12.0, w: 1.15, h: 3.8, text: 'カラオケ', color: PALETTE.magenta, sub: 'KARAOKE', seed: 104, mode: 2, broken: true },
  { side: 'R', z: 11.5, y: 18.0, w: 1.9, h: 6.6, text: '電脳', color: PALETTE.cyan, sub: 'DENNO', seed: 105, hero: true, mode: 10 },
  { side: 'R', z: 2.0, y: 7.5, w: 1.15, h: 3.7, text: '薬局', color: PALETTE.lime, sub: 'PHARMACY', seed: 107, mode: 4 },
  { side: 'R', z: 5.0, y: 13.0, w: 1.0, h: 2.8, text: '占い', color: PALETTE.violet, sub: 'FORTUNE', seed: 108, mode: 8 },
  { side: 'R', z: -9.5, y: 12.5, w: 1.65, h: 5.6, text: '寿司', color: PALETTE.lime, sub: 'SUSHI', seed: 109, hero: true, mode: 1 },
  { side: 'R', z: -19.0, y: 7.0, w: 1.0, h: 3.0, text: '質屋', color: PALETTE.cyan, sub: 'PAWN', seed: 110, mode: 5 },
  { side: 'R', z: -31.0, y: 20.0, w: 2.0, h: 7.2, text: '電脳街', color: PALETTE.cyan, sub: 'DENNO CITY', seed: 112, hero: true, mode: 2 },
  { side: 'R', z: -42.0, y: 12.0, w: 1.3, h: 4.4, text: '24H', color: PALETTE.lime, sub: 'OPEN', seed: 113, mode: 3 },
  { side: 'R', z: -55.0, y: 10.0, w: 1.55, h: 5.2, text: 'パチンコ', color: PALETTE.amber, sub: 'PACHINKO', seed: 115, mode: 6 },
  { side: 'R', z: -63.0, y: 5.8, w: 1.0, h: 3.1, text: '焼鳥', color: PALETTE.red, sub: 'YAKITORI', seed: 116, mode: 1 },
  { side: 'R', z: -74.0, y: 17.0, w: 1.65, h: 5.4, text: 'ホテル', color: PALETTE.violet, sub: 'HOTEL', seed: 117, hero: true, mode: 1 },
  { side: 'R', z: -81.0, y: 8.0, w: 1.15, h: 3.5, text: '両替', color: PALETTE.lime, sub: 'EXCHANGE', seed: 118, mode: 0 },
  { side: 'R', z: -92.0, y: 6.0, w: 1.1, h: 3.2, text: '漫画', color: PALETTE.magenta, sub: 'MANGA', seed: 119, mode: 2 },
  { side: 'R', z: -99.0, y: 10.5, w: 1.25, h: 3.9, text: '喫茶', color: PALETTE.amber, sub: 'CAFE', seed: 120, mode: 5 },
  { side: 'R', z: -111.0, y: 15.0, w: 1.85, h: 6.4, text: 'ホテル', color: PALETTE.violet, sub: 'LOVE HOTEL', seed: 121, hero: true, mode: 4, broken: true },
  { side: 'R', z: -118.5, y: 7.5, w: 1.05, h: 3.01, text: '両替', color: PALETTE.lime, sub: 'EXCHANGE', seed: 122, mode: 8 },

  { side: 'L', z: 34.0, y: 13.0, w: 1.4, h: 4.8, text: 'ネオン', color: PALETTE.violet, sub: 'NEON', seed: 123, mode: 1 },
  { side: 'L', z: 44.0, y: 8.0, w: 1.15, h: 3.6, text: '居酒屋', color: PALETTE.magenta, sub: 'IZAKAYA', seed: 124, mode: 0 },
  { side: 'L', z: 14.0, y: 9.0, w: 1.1, h: 3.6, text: '牛丼', color: PALETTE.amber, sub: 'GYUDON', seed: 126, mode: 3 },
  { side: 'L', z: 1.0, y: 19.0, w: 1.45, h: 5.1, text: '美容室', color: PALETTE.magenta, sub: 'SALON', seed: 128, mode: 1 },
  { side: 'L', z: -15.0, y: 9.0, w: 1.7, h: 5.4, text: '居酒屋', color: PALETTE.magenta, sub: 'IZAKAYA', seed: 130, hero: true, mode: 2 },
  { side: 'L', z: -24.0, y: 5.4, w: 0.9, h: 2.7, text: '酒', color: PALETTE.amber, sub: 'SAKE', seed: 131, mode: 8 },
  { side: 'L', z: -39.0, y: 9.5, w: 1.2, h: 3.7, text: '質屋', color: PALETTE.cyan, sub: 'PAWN', seed: 132, mode: 0 },
  { side: 'L', z: -47.0, y: 15.0, w: 1.35, h: 4.4, text: '未来', color: PALETTE.cyan, sub: 'FUTURE', seed: 133, mode: 1, pure: true },
  { side: 'L', z: -66.0, y: 13.5, w: 1.6, h: 5.6, text: 'ラブホテル', color: PALETTE.red, sub: 'LOVE HOTEL', seed: 134, hero: true, mode: 6 },
  { side: 'L', z: -84.0, y: 23.0, w: 2.1, h: 7.4, text: 'サイバー', color: PALETTE.cyan, sub: 'CYBER', seed: 136, hero: true, mode: 1 },
  { side: 'L', z: -101.0, y: 10.5, w: 1.1, h: 3.4, text: '喫茶', color: PALETTE.amber, sub: 'CAFE', seed: 138, mode: 5 },
  { side: 'L', z: -118.0, y: 9.0, w: 1.05, h: 3.2, text: '両替', color: PALETTE.lime, sub: 'EXCHANGE', seed: 139, mode: 8, broken: true },
  { side: 'L', z: -121.0, y: 16.5, w: 1.25, h: 4.1, text: 'ホテル', color: PALETTE.violet, sub: 'HOTEL', seed: 140, mode: 3 },
];

// ---------------------------------------------------------------------------
// content: shop fascias

const FASCIA_SIGNS = [
  { side: 'R', z: 37.0, y: 4.1, w: 5.2, h: 1.05, text: '未来商店', color: PALETTE.cyan, sub: 'MIRAI SHOTEN', seed: 201, mode: 1, chase: true },
  { side: 'R', z: 29.5, y: 6.8, w: 4.2, h: 0.95, text: 'ゲームセンター電脳', color: PALETTE.violet, sub: 'DENNO ARCADE', seed: 202, mode: 4 },
  { side: 'R', z: 16.8, y: 4.3, w: 4.8, h: 1.0, text: 'CYBER RAMEN', color: PALETTE.red, sub: 'ラーメン横丁', seed: 203, mode: 2 },
  { side: 'R', z: 4.0, y: 3.8, w: 4.0, h: 0.9, text: '電気街', color: PALETTE.cyan, sub: 'ELECTRIC TOWN', seed: 204, mode: 1 },
  { side: 'R', z: -20.5, y: 3.9, w: 5.4, h: 1.05, text: '焼肉 炎', color: PALETTE.amber, sub: 'YAKINIKU HONOO', seed: 205, mode: 3 },
  { side: 'R', z: -40.0, y: 4.1, w: 4.6, h: 0.95, text: '大衆酒場 灯', color: PALETTE.lime, sub: 'SAKE BAR AKARI', seed: 206, mode: 5 },
  { side: 'R', z: -61.5, y: 6.6, w: 4.6, h: 1.0, text: 'ネオン街 三丁目', color: PALETTE.magenta, sub: 'NEON STREET 3', seed: 207, mode: 1, chase: true },
  { side: 'R', z: -80.0, y: 3.8, w: 4.2, h: 0.95, text: '二十四時間営業', color: PALETTE.lime, sub: '24H OPEN', seed: 208, mode: 4 },
  { side: 'R', z: -98.0, y: 3.7, w: 4.4, h: 0.95, text: '電気街 未来', color: PALETTE.cyan, sub: 'ELECTRIC MIRAI', seed: 209, mode: 1, chase: true },
  { side: 'L', z: 31.0, y: 3.9, w: 5.0, h: 1.05, text: '酒処 みなみ', color: PALETTE.amber, sub: 'SAKEDOKORO MINAMI', seed: 210, mode: 3 },
  { side: 'L', z: 22.0, y: 3.5, w: 4.6, h: 0.9, text: 'NEON NOODLE', color: PALETTE.lime, sub: '麺処 2099', seed: 211, mode: 2 },
  { side: 'L', z: -23.5, y: 6.5, w: 6.0, h: 1.1, text: '電脳街 二〇九九', color: PALETTE.violet, sub: 'DENNO GAI 2099', seed: 212, mode: 1 },
  { side: 'L', z: -67.5, y: 3.7, w: 4.8, h: 0.95, text: 'カラオケ 歌姫', color: PALETTE.magenta, sub: 'KARAOKE UTAHIME', seed: 213, mode: 6 },
  { side: 'L', z: -98.0, y: 3.8, w: 4.0, h: 0.9, text: '喫茶 月光', color: PALETTE.amber, sub: 'CAFE GEKKO', seed: 214, mode: 1 },
];

// ---------------------------------------------------------------------------
// content: projecting blade signs

const BLADE_SIGNS = [
  { side: 'R', z: -12.0, y: 6.6, w: 2.3, h: 3.0, text: '酒', color: PALETTE.amber, sub: 'SAKE BAR', seed: 301, mode: 0 },
  { side: 'L', z: 11.0, y: 7.4, w: 2.4, h: 3.1, text: '喫茶', color: PALETTE.lime, sub: 'KISSA', seed: 302, mode: 1 },
  { side: 'R', z: -66.0, y: 9.4, w: 2.4, h: 3.3, text: '質屋', color: PALETTE.cyan, sub: 'PAWN', seed: 303, mode: 2 },
  { side: 'L', z: -36.5, y: 8.2, w: 2.3, h: 3.0, text: '両替', color: PALETTE.magenta, sub: 'EXCHANGE', seed: 304, mode: 1 },
  { side: 'R', z: -88.0, y: 11.2, w: 2.5, h: 3.6, text: 'ネオン', color: PALETTE.violet, sub: 'NEON', seed: 305, mode: 0, hero: true },
  { side: 'R', z: 20.0, y: 12.2, w: 2.2, h: 2.8, text: '24H', color: PALETTE.cyan, sub: 'OPEN', seed: 306, mode: 4 },
  { side: 'L', z: -58.0, y: 6.8, w: 2.4, h: 3.2, text: 'ゲーム', color: PALETTE.red, sub: 'GAME', seed: 307, mode: 2 },
  { side: 'L', z: -100.0, y: 7.6, w: 2.3, h: 3.1, text: '漫画', color: PALETTE.magenta, sub: 'MANGA', seed: 308, mode: 1, broken: true },
];

// ---------------------------------------------------------------------------
// content: rooftop boxes

const ROOFTOP_SIGNS = [
  { side: 'R', z: -38.0, y: 42.85, w: 6.0, text: '電脳', sub: 'CYBER', badge: '電脳', color: PALETTE.cyan, seed: 401, mode: 1 },
  { side: 'L', z: -84.0, y: 46.85, w: 6.6, text: '未来 2099', sub: 'MIRAI', badge: '未来', color: PALETTE.magenta, seed: 402, mode: 4 },
  { side: 'R', z: -112.0, y: 48.85, w: 5.4, text: 'ホテル 霧雨', sub: 'HOTEL KIRISAME', badge: '霧雨', color: PALETTE.violet, seed: 403, mode: 1 },
  { side: 'L', z: 2.0, y: 40.85, w: 5.8, text: 'ネオン', sub: 'NEON', badge: 'ネオン', color: PALETTE.lime, seed: 404, mode: 3 },
];

// ---------------------------------------------------------------------------
// content: menu boards, pachinko, vending, arrows, holo ads

const MENU_BOARDS = [
  { side: 'R', z: 33.0, y: 1.45, text: 'ラーメン 電脳', color: PALETTE.amber, seed: 501 },
  { side: 'R', z: 17.0, y: 1.45, text: '喫茶 月光', color: PALETTE.lime, seed: 502 },
  { side: 'R', z: -11.0, y: 1.45, text: '寿司 銀河', color: PALETTE.cyan, seed: 503 },
  { side: 'L', z: 24.0, y: 1.45, text: '餃子 一番', color: PALETTE.magenta, seed: 504 },
  { side: 'L', z: -21.0, y: 1.45, text: '酒場 灯', color: PALETTE.amber, seed: 505 },
  { side: 'L', z: -96.0, y: 1.45, text: '焼鳥 鳥神', color: PALETTE.red, seed: 506 },
];

const PACHINKO_BOARDS = [
  { side: 'R', z: -56.5, y: 15.6, w: 3.2, h: 2.9, color: PALETTE.amber, color2: PALETTE.magenta, sub: 'PACHINKO', seed: 601 },
  { side: 'L', z: -90.0, y: 9.6, w: 3.0, h: 2.7, color: PALETTE.magenta, color2: PALETTE.cyan, sub: 'PACHINKO', seed: 602 },
  { side: 'R', z: 18.0, y: 6.2, w: 2.7, h: 2.4, color: PALETTE.violet, color2: PALETTE.amber, sub: 'SLOT', seed: 603 },
];

const VENDING_BOARDS = [
  { side: 'R', z: -38.0, y: 1.2, color: PALETTE.cyan, seed: 611 },
  { side: 'L', z: 12.0, y: 1.2, color: PALETTE.magenta, seed: 612 },
];

const ARROW_SIGNS = [
  { side: 'R', z: 39.5, y: 5.4, text: '駐車場', dir: 'down', color: PALETTE.amber, seed: 701 },
  { side: 'L', z: 29.5, y: 5.2, text: '入口', dir: 'right', color: PALETTE.lime, seed: 702 },
  { side: 'R', z: -82.0, y: 7.2, text: '駐車場', dir: 'down', color: PALETTE.magenta, seed: 703 },
  { side: 'L', z: -36.0, y: 7.4, text: '出口', dir: 'left', color: PALETTE.violet, seed: 704 },
];

const HOLO_ADS = [
  { side: 'R', z: 8.5, y: 1.35, text: '空室', sub: 'VACANCY', color: PALETTE.cyan, seed: 801, mode: 8 },
  { side: 'L', z: -6.0, y: 1.2, text: '営業中', sub: 'OPEN', color: PALETTE.lime, seed: 802, mode: 1 },
  { side: 'R', z: -29.0, y: 1.25, text: '求人', sub: 'STAFF WANTED', color: PALETTE.magenta, seed: 803, mode: 2 },
  { side: 'L', z: -49.0, y: 1.35, text: '割引', sub: 'SALE 30%', color: PALETTE.amber, seed: 804, mode: 0 },
  { side: 'R', z: -104.0, y: 1.2, text: '未来', sub: 'FUTURE 2099', color: PALETTE.violet, seed: 805, mode: 10 },
];

// ---------------------------------------------------------------------------
// content: end wall, alleys, shop fronts, window ads

const END_WALL_SIGNS = [
  { x: -21.0, y: 13.0, w: 2.5, h: 8.4, text: '未来', sub: 'FUTURE', color: PALETTE.cyan, seed: 901, hero: true, mode: 1 },
  { x: 21.0, y: 14.0, w: 2.7, h: 9.2, text: 'ネオン', sub: 'NEON', color: PALETTE.magenta, seed: 902, hero: true, mode: 2 },
  { x: -1.0, y: 7.4, w: 12.0, h: 1.5, big: true, text: '電脳街 二〇九九', sub: 'DENNO GAI 2099', color: PALETTE.violet, seed: 903, fascia: true, mode: 1 },
  { x: 23.0, y: 7.0, w: 5.4, h: 1.7, text: '駐車場', sub: 'PARKING', color: PALETTE.amber, seed: 904, fascia: true, mode: 3 },
];

const ALLEY_SIGNS = [
  { side: 'R', x: 10.7, z: 24.5, y: 6.0, w: 1.3, h: 3.6, text: '酒場', sub: 'SAKE', color: PALETTE.amber, seed: 921, mode: 0 },
  { side: 'L', x: -10.7, z: 28.0, y: 7.0, w: 1.2, h: 3.4, text: '麻雀', sub: 'MAHJONG', color: PALETTE.red, seed: 922, mode: 6 },
  { side: 'R', x: 10.6, z: -69.0, y: 8.0, w: 1.4, h: 4.0, text: '寿司', sub: 'SUSHI', color: PALETTE.lime, seed: 923, mode: 1 },
  { side: 'L', x: -10.6, z: -112.0, y: 6.0, w: 1.1, h: 3.2, text: '喫茶', sub: 'CAFE', color: PALETTE.amber, seed: 924, mode: 5 },
  { side: 'R', x: 10.8, z: -105.0, y: 10.0, w: 1.2, h: 3.4, text: 'ホテル', sub: 'HOTEL', color: PALETTE.violet, seed: 925, mode: 1 },
];

const SHOP_FRAMES = [
  { side: 'R', z0: 30.2, z1: 38.4, color: PALETTE.cyan },
  { side: 'R', z0: 10.0, z1: 20.0, color: PALETTE.magenta },
  { side: 'R', z0: -21.4, z1: -10.8, color: PALETTE.violet },
  { side: 'L', z0: 31.0, z1: 44.0, color: PALETTE.magenta },
  { side: 'L', z0: -28.0, z1: -13.0, color: PALETTE.cyan },
  { side: 'L', z0: -68.5, z1: -55.0, color: PALETTE.lime },
];

const AD_COLUMNS = [
  { side: 'R', z: 27.6, ys: [6.0, 7.4, 8.8, 10.2] },
  { side: 'R', z: -28.3, ys: [6.4, 7.8, 9.2] },
  { side: 'R', z: -73.2, ys: [5.8, 7.2, 8.6, 10.0] },
  { side: 'R', z: 4.6, ys: [4.9, 6.3] },
  { side: 'R', z: -116.5, ys: [5.2, 6.6, 8.0] },
  { side: 'L', z: 43.5, ys: [6.2, 7.6, 9.0] },
  { side: 'L', z: -4.4, ys: [6.5, 7.9, 9.3, 10.7] },
  { side: 'L', z: -89.4, ys: [6.8, 8.2, 9.6] },
  { side: 'L', z: -48.0, ys: [7.2, 8.6] },
  { side: 'L', z: 17.0, ys: [11.0, 12.4, 13.8] },
  { side: 'R', z: 12.0, ys: [10.8, 12.2] },
];

const ADS = [
  { text: '空室', sub: 'VACANCY', color: PALETTE.cyan },
  { text: '求人', sub: 'STAFF WANTED', color: PALETTE.magenta },
  { text: '割引', sub: 'DISCOUNT', color: PALETTE.amber },
];

const DECALS = [
  { text: 'OPEN', color: PALETTE.lime, seed: 951 },
  { text: '24H', color: PALETTE.cyan, seed: 952 },
  { text: '空室', color: PALETTE.magenta, seed: 953 },
];

// ---------------------------------------------------------------------------
// deterministic life: sin/hash mix, zero allocation

function hash1(n, seed) {
  const s = Math.sin(n * 12.9898 + seed * 0.7371) * 43758.5453;
  return s - Math.floor(s);
}

function behaviorValue(b, t) {
  if (b.onAt > 0) {
    if (t < b.onAt) return 0.02;
    const dt = t - b.onAt;
    if (dt < b.warm * 2.4) {
      const step = Math.floor(dt * 19);
      return hash1(step, b.seed) > 0.42 ? 1.35 : 0.04;
    }
  }
  const x = t * b.rate + b.phase;
  switch (b.mode) {
    case 0: // steady mains hum
      return 0.93 + 0.07 * Math.sin(x);
    case 1: // slow breathing
      return 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(x * 0.72));
    case 2: { // occasional dropout
      const h = hash1(Math.floor(t * (0.5 + b.rate) + b.phase * 9), b.seed);
      if (h > 0.94) return 0.06;
      if (h > 0.9) return 0.35;
      return 0.95 + 0.05 * Math.sin(x * 2.7);
    }
    case 3: // electrical buzz
      return hash1(Math.floor(t * 17 + b.phase * 6), b.seed) > 0.22
        ? 1.08 + 0.08 * Math.sin(t * 97)
        : 0.05;
    case 4: { // stepped stutter
      const step = Math.floor(t * 3.1 + b.phase * 2);
      return hash1(step, b.seed) > 0.4 ? 1.0 : 0.42;
    }
    case 5: // very slow dimmer
      return 0.78 + 0.22 * Math.sin(t * 0.3 + b.phase);
    case 6: // strobe
      return Math.floor(t * 8 + b.phase * 3) % 5 === 0 ? 1.3 : 0.09;
    case 7: // marquee-ish pulse train
      return 0.8 + 0.2 * Math.sin(t * 2.6 + b.phase) * Math.sin(t * 0.5 + b.seed);
    case 8: // subtle reflection shimmer
      return 0.9 + 0.08 * Math.sin(x) + 0.05 * hash1(Math.floor(t * 12), b.seed);
    case 9: { // heartbeat
      const p = (((t * 0.9 + b.phase / TAU) % 1) + 1) % 1;
      return p < 0.09 || (p > 0.18 && p < 0.23) ? 1.24 : 0.74 + 0.05 * Math.sin(x);
    }
    case 10: { // arc spikes
      const h = hash1(Math.floor(t * 2.5 + b.phase), b.seed);
      return h > 0.96 ? 1.6 : 0.9 + 0.06 * Math.sin(x * 2.1);
    }
    default: // aging fade cycle
      return 0.7 + 0.3 * (0.5 + 0.5 * Math.sin(t * 0.13 + b.phase));
  }
}

// ---------------------------------------------------------------------------

export function createNeon() {
  const group = new THREE.Group();
  group.name = 'neon-signage';

  const planeGeo = new THREE.PlaneGeometry(1, 1);
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const tubeSpecs = [];
  const behaviors = [];
  const chasers = [];
  const deadSegments = [];
  const holoBobs = [];
  const glowSpecs = [[], [], []];
  const scratch = new THREE.Color();
  const dummy = new THREE.Object3D();

  const wallX = (side, off) => (side === 'R' ? LAYOUT.facadeX - off : -(LAYOUT.facadeX - off));

  // ---- material / registration helpers ------------------------------------

  function signMat(tex, intensity, opts = {}) {
    return new THREE.MeshBasicMaterial({
      map: tex,
      color: new THREE.Color(intensity, intensity, intensity),
      transparent: true,
      depthWrite: opts.depthWrite !== false,
      side: opts.side ?? THREE.FrontSide,
      toneMapped: false,
      blending: opts.blending ?? THREE.NormalBlending,
    });
  }

  function addBehavior(mat, seed, mode, opts = {}) {
    behaviors.push({
      mat,
      seed,
      mode: mode === undefined ? seed % 11 : mode,
      gain: mat.color.r || 1,
      rate: opts.rate ?? 0.24 + (seed % 9) * 0.055,
      phase: (seed * 0.6180339887) % TAU,
      amp: opts.amp ?? 1,
      hue: opts.hue ?? (seed % 4 === 0 ? 0.035 + (seed % 3) * 0.015 : 0),
      hueRate: 0.3 + (seed % 6) * 0.11,
      huePhase: (seed * 1.7) % TAU,
      onAt: opts.onAt ?? (seed % 17 === 0 ? 0.8 + (seed % 23) * 0.17 : 0),
      warm: 0.55 + (seed % 4) * 0.2,
    });
    return mat;
  }

  function addGlowSpec(hex, x, y, z, scale, intensity, rotY, seed) {
    glowSpecs[seed % 3].push({ hex, x, y, z, scale, intensity, rotY });
  }

  function pushTube(x, y, z, sx, sy, sz, hex, gain = 1.6) {
    tubeSpecs.push({ x, y, z, sx, sy, sz, hex, gain });
  }

  function borderTubes(side, z, y, w, h, hex, off) {
    const x = wallX(side, off);
    const hz = w * 0.5;
    const hy = h * 0.5;
    pushTube(x, y, z - hz, 0.05, h + 0.05, 0.05, hex, 1.75);
    pushTube(x, y, z + hz, 0.05, h + 0.05, 0.05, hex, 1.75);
    pushTube(x, y + hy, z, 0.05, 0.05, w + 0.05, hex, 1.75);
    pushTube(x, y - hy, z, 0.05, 0.05, w + 0.05, hex, 1.75);
  }

  function addChase(side, z, y, len, hex, phase, off, vertical = false) {
    const base = vertical ? chaseV : chaseH;
    const tex = base.clone();
    tex.needsUpdate = true;
    const run = Math.max(2, Math.round(len / 0.55));
    if (vertical) tex.repeat.set(1, run);
    else tex.repeat.set(run, 1);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      color: scratch.setHex(hex).multiplyScalar(1.45).clone(),
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(planeGeo, mat);
    mesh.position.set(wallX(side, off + 0.05), y, z);
    if (vertical) mesh.scale.set(0.1, len, 1);
    else mesh.scale.set(len, 0.1, 1);
    mesh.rotation.y = facadeRotY(side);
    mesh.renderOrder = 2;
    group.add(mesh);
    chasers.push({ tex, speed: 0.35 + (phase % 5) * 0.05, phase, vertical });
  }

  function addDeadSegment(side, z, y, w, h, off, seed) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x04060b,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(planeGeo, mat);
    const segH = h * 0.15;
    mesh.position.set(wallX(side, off + 0.03), y + (((seed % 5) - 2) * h * 0.13), z);
    mesh.scale.set(w * 0.88, segH, 1);
    mesh.rotation.y = facadeRotY(side);
    mesh.renderOrder = 1;
    group.add(mesh);
    deadSegments.push({ mat, seed, phase: (seed * 0.37) % TAU });
  }

  // ---- chase strip source textures ---------------------------------------

  const chaseH = canvasTexture(chaseCanvas(false));
  const chaseV = canvasTexture(chaseCanvas(true));

  // ---- vertical pillars ---------------------------------------------------

  function addVertical(def) {
    const tex = canvasTexture(verticalTexture(def));
    const off = def.hero ? 0.12 : 0.1;
    const mat = addBehavior(
      signMat(tex, def.hero ? 2.05 : 1.6, { depthWrite: !def.pure }),
      def.seed,
      def.mode,
      { hue: def.hero ? 0.055 : 0.03 }
    );
    const mesh = new THREE.Mesh(planeGeo, mat);
    mesh.position.set(wallX(def.side, off), def.y, def.z);
    mesh.scale.set(def.w, def.h, 1);
    mesh.rotation.y = facadeRotY(def.side);
    group.add(mesh);

    if (def.hero) {
      addGlowSpec(def.color, wallX(def.side, off + 0.06), def.y, def.z, def.h * 1.9, 0.4, facadeRotY(def.side), def.seed);
      borderTubes(def.side, def.z, def.y, def.w, def.h, def.color, off + 0.04);
    } else {
      addGlowSpec(def.color, wallX(def.side, off + 0.07), def.y, def.z, def.h * 1.35, 0.22, facadeRotY(def.side), def.seed + 1);
    }
    if (def.broken) addDeadSegment(def.side, def.z, def.y, def.w, def.h, off, def.seed);
  }

  for (let i = 0; i < VERTICAL_SIGNS.length; i++) addVertical(VERTICAL_SIGNS[i]);

  // ---- shop fascias -------------------------------------------------------

  function addFascia(def) {
    const tex = canvasTexture(fasciaTexture(def));
    const off = 0.13;
    const mat = addBehavior(signMat(tex, 1.75), def.seed, def.mode, { hue: 0.028 });
    const mesh = new THREE.Mesh(planeGeo, mat);
    mesh.position.set(wallX(def.side, off), def.y, def.z);
    mesh.scale.set(def.w, def.h, 1);
    mesh.rotation.y = facadeRotY(def.side);
    group.add(mesh);

    addGlowSpec(def.color, wallX(def.side, off + 0.08), def.y, def.z, def.w * 0.9, 0.2, facadeRotY(def.side), def.seed + 2);
    if (def.chase) addChase(def.side, def.z, def.y + def.h * 0.56, def.w * 0.94, def.color, def.seed * 0.03, off);
  }

  for (let i = 0; i < FASCIA_SIGNS.length; i++) addFascia(FASCIA_SIGNS[i]);

  // ---- projecting blade signs --------------------------------------------

  function addBlade(def) {
    const tex = canvasTexture(bladeTexture(def));
    const mat = addBehavior(signMat(tex, 1.8), def.seed, def.mode, { hue: 0.03 });
    const x = def.side === 'R' ? 10.35 : -10.35;
    for (let i = 0; i < 2; i++) {
      const mesh = new THREE.Mesh(planeGeo, mat);
      mesh.position.set(x, def.y, def.z);
      mesh.scale.set(def.w, def.h, 1);
      mesh.rotation.y = i === 0 ? 0 : Math.PI;
      group.add(mesh);
    }
    addGlowSpec(def.color, x, def.y, def.z + 0.07, def.h * 1.35, 0.3, 0, def.seed + 1);

    // mounting arms back to the facade
    const wall = LAYOUT.facadeX - 0.2;
    const inner = 10.35 + def.w * 0.5;
    const len = Math.max(0.2, wall - inner);
    const cx = (wall + inner) * 0.5;
    const dir = def.side === 'R' ? 1 : -1;
    pushTube(dir * cx, def.y + def.h * 0.32, def.z, len, 0.05, 0.05, 0x0d1118, 0.8);
    pushTube(dir * cx, def.y - def.h * 0.32, def.z, len, 0.05, 0.05, 0x0d1118, 0.8);

    if (def.broken) {
      // black band painted on the same panel plane (two-sided via extra plane in front/back)
      const segMat = new THREE.MeshBasicMaterial({
        color: 0x04060b,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        toneMapped: false,
      });
      for (let i = 0; i < 2; i++) {
        const seg = new THREE.Mesh(planeGeo, segMat);
        seg.position.set(x, def.y - def.h * 0.05, def.z + (i === 0 ? 0.04 : -0.04));
        seg.scale.set(def.w * 0.82, def.h * 0.15, 1);
        seg.rotation.y = i === 0 ? 0 : Math.PI;
        seg.renderOrder = 1;
        group.add(seg);
      }
      deadSegments.push({ mat: segMat, seed: def.seed, phase: (def.seed * 0.37) % TAU });
    }
  }

  for (let i = 0; i < BLADE_SIGNS.length; i++) addBlade(BLADE_SIGNS[i]);

  // ---- rooftop lightboxes -------------------------------------------------

  const roofBaseMat = new THREE.MeshBasicMaterial({ color: 0x070a11, toneMapped: false });
  const roofBases = [];
  function addRooftop(def) {
    const tex = canvasTexture(rooftopTexture(def));
    const mat = addBehavior(signMat(tex, 1.8), def.seed, def.mode, { hue: 0.04, onAt: 0 });
    const dir = def.side === 'R' ? 1 : -1;
    const bx = dir * 11.0;
    const depth = 2.4;

    roofBases.push({ x: bx, y: def.y, z: def.z, sx: depth, sy: 2.0, sz: def.w });

    const front = new THREE.Mesh(planeGeo, mat);
    front.position.set(bx - dir * (depth * 0.5 + 0.02), def.y, def.z);
    front.scale.set(def.w, 1.8, 1);
    front.rotation.y = facadeRotY(def.side);
    group.add(front);

    const sideMat = addBehavior(signMat(canvasTexture(rooftopBadgeTexture(def)), 1.8), def.seed + 7, def.mode, {
      hue: 0.04,
      onAt: 0,
    });
    const sideFace = new THREE.Mesh(planeGeo, sideMat);
    sideFace.position.set(bx, def.y, def.z + def.w * 0.5 + 0.02);
    sideFace.scale.set(depth * 0.92, 1.8, 1);
    sideFace.rotation.y = 0;
    group.add(sideFace);

    addGlowSpec(def.color, bx, def.y, def.z + def.w * 0.5 + 0.12, def.w * 1.3, 0.25, 0, def.seed + 3);
  }

  for (let i = 0; i < ROOFTOP_SIGNS.length; i++) addRooftop(ROOFTOP_SIGNS[i]);
  {
    const inst = new THREE.InstancedMesh(boxGeo, roofBaseMat, roofBases.length);
    for (let i = 0; i < roofBases.length; i++) {
      const b = roofBases[i];
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(b.sx, b.sy, b.sz);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    group.add(inst);
  }

  // ---- menu boards --------------------------------------------------------

  function addMenu(def) {
    const tex = canvasTexture(menuTexture(def));
    const off = 0.36;
    const mat = addBehavior(signMat(tex, 1.55), def.seed, undefined, { hue: 0.02 });
    const mesh = new THREE.Mesh(planeGeo, mat);
    mesh.position.set(wallX(def.side, off), def.y, def.z);
    mesh.scale.set(0.95, 1.5, 1);
    mesh.rotation.y = facadeRotY(def.side);
    group.add(mesh);

    // legs down to the sidewalk
    const x = wallX(def.side, off + 0.03);
    pushTube(x, 0.47, def.z - 0.3, 0.06, 0.6, 0.06, 0x0d1118, 0.7);
    pushTube(x, 0.47, def.z + 0.3, 0.06, 0.6, 0.06, 0x0d1118, 0.7);
    addGlowSpec(def.color, wallX(def.side, off + 0.07), def.y, def.z, 1.6, 0.26, facadeRotY(def.side), def.seed + 1);
  }

  for (let i = 0; i < MENU_BOARDS.length; i++) addMenu(MENU_BOARDS[i]);

  // ---- pachinko / vending -------------------------------------------------

  function addPachinko(def) {
    const tex = canvasTexture(pachinkoTexture(def));
    const off = 0.14;
    const mat = addBehavior(signMat(tex, 2.1), def.seed, def.seed % 2 ? 1 : 4, { hue: 0.05 });
    const mesh = new THREE.Mesh(planeGeo, mat);
    mesh.position.set(wallX(def.side, off), def.y, def.z);
    mesh.scale.set(def.w, def.h, 1);
    mesh.rotation.y = facadeRotY(def.side);
    group.add(mesh);

    borderTubes(def.side, def.z, def.y, def.w, def.h, def.color, off + 0.04);
    addGlowSpec(def.color, wallX(def.side, off + 0.06), def.y, def.z, def.h * 2.2, 0.38, facadeRotY(def.side), def.seed);
    addChase(def.side, def.z, def.y - def.h * 0.44, def.w * 0.92, def.color2 ?? PALETTE.cyan, def.seed * 0.017 + 0.3, off);
  }

  for (let i = 0; i < PACHINKO_BOARDS.length; i++) addPachinko(PACHINKO_BOARDS[i]);

  function addVending(def) {
    const tex = canvasTexture(vendingTexture(def));
    const mat = addBehavior(signMat(tex, 1.3), def.seed, def.seed % 2 ? 0 : 8, { hue: 0.02 });
    const mesh = new THREE.Mesh(planeGeo, mat);
    mesh.position.set(wallX(def.side, 0.24), def.y, def.z);
    mesh.scale.set(0.95, 1.7, 1);
    mesh.rotation.y = facadeRotY(def.side);
    group.add(mesh);
    addGlowSpec(def.color, wallX(def.side, 0.3), def.y, def.z, 1.4, 0.15, facadeRotY(def.side), def.seed + 1);
  }

  for (let i = 0; i < VENDING_BOARDS.length; i++) addVending(VENDING_BOARDS[i]);

  // ---- arrows -------------------------------------------------------------

  for (let i = 0; i < ARROW_SIGNS.length; i++) {
    const def = ARROW_SIGNS[i];
    const tex = canvasTexture(arrowTexture(def));
    const mat = addBehavior(signMat(tex, 1.7), def.seed, def.mode ?? (def.seed % 2 ? 3 : 0), { hue: 0.02 });
    const mesh = new THREE.Mesh(planeGeo, mat);
    mesh.position.set(wallX(def.side, 0.2), def.y, def.z);
    mesh.scale.set(1.9, 1.2, 1);
    mesh.rotation.y = facadeRotY(def.side);
    group.add(mesh);
    addGlowSpec(def.color, wallX(def.side, 0.26), def.y, def.z, 1.3, 0.2, facadeRotY(def.side), def.seed);
  }

  // ---- floor-level holo ads ----------------------------------------------

  for (let i = 0; i < HOLO_ADS.length; i++) {
    const def = HOLO_ADS[i];
    const tex = canvasTexture(holoTexture(def));
    const mat = addBehavior(signMat(tex, 1.7, { blending: THREE.AdditiveBlending, depthWrite: false }), def.seed, def.mode, {
      hue: 0.07,
    });
    const mesh = new THREE.Mesh(planeGeo, mat);
    const off = 0.8;
    mesh.position.set(wallX(def.side, off), def.y, def.z);
    mesh.scale.set(1.5, 1.0, 1);
    mesh.rotation.y = facadeRotY(def.side);
    mesh.renderOrder = 4;
    group.add(mesh);
    holoBobs.push({ mesh, baseY: def.y, amp: 0.012 + (def.seed % 4) * 0.006, rate: 0.5 + (def.seed % 5) * 0.11, phase: def.seed * 0.31 });
  }

  // ---- end wall -----------------------------------------------------------

  function addEndSign(def) {
    const tex = canvasTexture(def.fascia ? fasciaTexture({ ...def, w: def.w, h: def.h }) : verticalTexture(def));
    const mat = addBehavior(signMat(tex, def.hero ? 2.0 : 1.7), def.seed, def.mode, { hue: 0.035 });
    const mesh = new THREE.Mesh(planeGeo, mat);
    mesh.position.set(def.x, def.y, -131.82);
    mesh.scale.set(def.w, def.h, 1);
    mesh.rotation.y = 0;
    group.add(mesh);
    addGlowSpec(def.color, def.x, def.y, -131.6, def.fascia ? def.w * 0.8 : def.h * 1.7, 0.32, 0, def.seed);
  }

  for (let i = 0; i < END_WALL_SIGNS.length; i++) addEndSign(END_WALL_SIGNS[i]);

  // ---- alley walls (perpendicular to the facades) --------------------------

  for (let i = 0; i < ALLEY_SIGNS.length; i++) {
    const def = ALLEY_SIGNS[i];
    const tex = canvasTexture(verticalTexture(def));
    const mat = addBehavior(signMat(tex, 1.8), def.seed, def.mode, { hue: 0.04 });
    const mesh = new THREE.Mesh(planeGeo, mat);
    mesh.position.set(def.x, def.y, def.z);
    mesh.scale.set(def.w, def.h, 1);
    mesh.rotation.y = 0;
    group.add(mesh);

    // slim side brackets so the panel reads as mounted on an alley wall
    const dir = def.side === 'R' ? 1 : -1;
    pushTube(def.x - (def.w * 0.5 + 0.12) * dir, def.y, def.z - 0.08, 0.26, def.h * 0.8, 0.05, 0x0d1118, 0.8);
    addGlowSpec(def.color, def.x, def.y, def.z + 0.12, def.h * 1.4, 0.25, 0, def.seed + 1);
  }

  // ---- shopfront tube frames ---------------------------------------------

  for (let i = 0; i < SHOP_FRAMES.length; i++) {
    const f = SHOP_FRAMES[i];
    const x = wallX(f.side, 0.14);
    const cz = (f.z0 + f.z1) * 0.5;
    const len = Math.abs(f.z0 - f.z1);
    const y0 = 0.42;
    const y1 = 3.1;
    const cy = (y0 + y1) * 0.5;
    pushTube(x, cy, f.z0, 0.08, y1 - y0, 0.08, f.color, 1.5);
    pushTube(x, cy, f.z1, 0.08, y1 - y0, 0.08, f.color, 1.5);
    pushTube(x, y1, cz, 0.08, 0.08, len, f.color, 1.5);
    pushTube(x, y0, cz, 0.08, 0.08, len, f.color, 1.5);
  }

  // ---- stacked window ads (instanced) ------------------------------------

  const adMats = ADS.map((ad, i) => {
    const tex = canvasTexture(adTexture(ad.text, ad.sub, ad.color, 900 + i * 17));
    return addBehavior(signMat(tex, 1.6), 400 + i, i === 1 ? 2 : 0, { hue: 0.03 });
  });
  const adBatches = adMats.map(() => []);
  let adIndex = 0;
  for (let c = 0; c < AD_COLUMNS.length; c++) {
    const col = AD_COLUMNS[c];
    for (let k = 0; k < col.ys.length; k++) {
      adBatches[adIndex % adMats.length].push({ side: col.side, z: col.z, y: col.ys[k] });
      adIndex++;
    }
  }
  for (let m = 0; m < adBatches.length; m++) {
    const list = adBatches[m];
    const inst = new THREE.InstancedMesh(planeGeo, adMats[m], list.length);
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      dummy.position.set(wallX(p.side, 0.135), p.y, p.z);
      dummy.rotation.set(0, facadeRotY(p.side), 0);
      dummy.scale.set(0.66, 0.9, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    group.add(inst);
  }

  // ---- tiny window decals (instanced) ------------------------------------

  const decalMats = DECALS.map((d, i) => {
    const tex = canvasTexture(decalTexture(d.text, d.color, d.seed));
    return addBehavior(signMat(tex, 1.45, { depthWrite: false }), 950 + i, i === 2 ? 2 : 0, { hue: 0.02 });
  });
  const decalBatches = decalMats.map(() => []);
  {
    const rand = mulberry32(4242);
    for (let i = 0; i < 54; i++) {
      const side = rand() < 0.5 ? 'R' : 'L';
      const z = -125 + rand() * 171;
      const y = 2.3 + rand() * 13.5;
      const w = 0.5 + rand() * 0.42;
      decalBatches[i % decalBatches.length].push({ side, z, y, w });
    }
  }
  for (let m = 0; m < decalBatches.length; m++) {
    const list = decalBatches[m];
    const inst = new THREE.InstancedMesh(planeGeo, decalMats[m], list.length);
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      dummy.position.set(wallX(p.side, 0.085), p.y, p.z);
      dummy.rotation.set(0, facadeRotY(p.side), 0);
      dummy.scale.set(p.w, p.w * 0.375, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    group.add(inst);
  }

  // ---- batched emissive tubes --------------------------------------------

  const tubeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const tubes = new THREE.InstancedMesh(boxGeo, tubeMat, tubeSpecs.length);
  for (let i = 0; i < tubeSpecs.length; i++) {
    const s = tubeSpecs[i];
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(s.sx, s.sy, s.sz);
    dummy.updateMatrix();
    tubes.setMatrixAt(i, dummy.matrix);
    scratch.setHex(s.hex).multiplyScalar(s.gain);
    tubes.setColorAt(i, scratch);
  }
  tubes.instanceMatrix.needsUpdate = true;
  if (tubes.instanceColor) tubes.instanceColor.needsUpdate = true;
  tubes.frustumCulled = false;
  tubes.name = 'neon-tubes';
  group.add(tubes);
  addBehavior(tubeMat, 999, 0, { rate: 0.22, amp: 0.9, onAt: 0 });

  // ---- instanced glow halos ----------------------------------------------

  const glowTex = neonGlowTexture('#ffffff', 128);
  const glowMats = [];
  for (let b = 0; b < glowSpecs.length; b++) {
    const specs = glowSpecs[b];
    if (!specs.length) continue;
    const mat = new THREE.MeshBasicMaterial({
      map: glowTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const inst = new THREE.InstancedMesh(planeGeo, mat, specs.length);
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.rotY, 0);
      dummy.scale.set(s.scale, s.scale, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      scratch.setHex(s.hex).multiplyScalar(s.intensity * 0.95);
      inst.setColorAt(i, scratch);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.frustumCulled = false;
    inst.renderOrder = 3;
    group.add(inst);
    glowMats.push({ mat, base: 0.5 + b * 0.04, rate: 0.34 + b * 0.11, phase: b * 2.1 });
  }

  // ---- per-frame life -----------------------------------------------------

  function update(t) {
    const time = t || 0;

    for (let i = 0; i < behaviors.length; i++) {
      const b = behaviors[i];
      let v = behaviorValue(b, time) * b.amp;
      if (!(v > 0.02)) v = 0.02;
      if (b.hue !== 0) {
        const dh = b.hue * Math.sin(time * b.hueRate + b.huePhase);
        scratch.setRGB(v * b.gain * (1 + dh), v * b.gain * (1 + dh * 0.4), v * b.gain * (1 - dh * 0.5));
      } else {
        const k = v * b.gain;
        scratch.setRGB(k, k, k);
      }
      b.mat.color.copy(scratch);
    }

    for (let i = 0; i < chasers.length; i++) {
      const c = chasers[i];
      const o = (time * c.speed + c.phase) % 1;
      if (c.vertical) c.tex.offset.y = o;
      else c.tex.offset.x = o;
    }

    for (let i = 0; i < deadSegments.length; i++) {
      const d = deadSegments[i];
      const sputter = hash1(Math.floor(time * 11 + d.phase * 7), d.seed) > 0.62;
      d.mat.opacity = sputter ? 0.06 : 0.92;
    }

    for (let i = 0; i < holoBobs.length; i++) {
      const h = holoBobs[i];
      h.mesh.position.y = h.baseY + Math.sin(time * h.rate + h.phase) * h.amp;
    }

    for (let i = 0; i < glowMats.length; i++) {
      const g = glowMats[i];
      g.mat.opacity = g.base * (0.84 + 0.16 * Math.sin(time * g.rate + g.phase));
    }
  }

  return { group, update };
}
