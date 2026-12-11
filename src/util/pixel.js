import * as THREE from 'three';

// Palette shared by the whole scene. Keep the night deep and the neon saturated.
export const PALETTE = {
  night: 0x04060d,
  asphalt: 0x0b0e17,
  concrete: 0x1a1f2c,
  cyan: 0x22e6ff,
  magenta: 0xff2e88,
  violet: 0x8d4bff,
  amber: 0xffb43d,
  lime: 0x7dffb0,
  red: 0xff3355,
  white: 0xeaf6ff,
  paper: 0xf4f0e4,
};

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

export function canvasTexture(canvas, opts = {}) {
  const { repeatX = 1, repeatY = 1, nearest = true } = opts;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (nearest) {
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
  }
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  return tex;
}

// Canvas font stack that has plausible CJK coverage on every desktop.
export function jpFont(size, weight = 'bold') {
  return `${weight} ${size}px "Yu Gothic UI", "Yu Gothic", "Meiryo", "MS Gothic", "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif`;
}

// Writes Japanese text vertically, top to bottom. Returns the bottom y.
export function drawVerticalText(ctx, text, x, y, size, gap = 1.06, align = 'center') {
  ctx.font = jpFont(size);
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  let cursor = y;
  for (const ch of text) {
    if (ch === 'ー' || ch === '〜') {
      // rotate prolonged-sound marks so they read vertically
      ctx.save();
      ctx.translate(x, cursor + size * 0.5);
      ctx.rotate(Math.PI / 2);
      ctx.fillText(ch, 0, -size * 0.5);
      ctx.restore();
    } else {
      ctx.fillText(ch, x, cursor);
    }
    cursor += size * gap;
  }
  return cursor;
}

// Soft radial sprite used for neon bloom halos.
export function neonGlowTexture(color = '#22e6ff', size = 128) {
  const { canvas, ctx } = makeCanvas(size, size);
  const c = new THREE.Color(color);
  const rgb = `${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)}`;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, `rgba(${rgb},0.95)`);
  g.addColorStop(0.25, `rgba(${rgb},0.4)`);
  g.addColorStop(0.6, `rgba(${rgb},0.1)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvasTexture(canvas);
}

export function glowSprite(color, scale = 6, opacity = 0.8) {
  const mat = new THREE.SpriteMaterial({
    map: neonGlowTexture(color),
    color: new THREE.Color(color),
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale, scale, 1);
  return sprite;
}

// Unlit emissive-looking material (texture or flat colour). Values > 1 are allowed
// so the post-process bloom picks them up.
export function neonMaterial(mapOrColor, intensity = 2.2) {
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(mapOrColor instanceof THREE.Texture ? 0xffffff : mapOrColor)
      .multiplyScalar(mapOrColor instanceof THREE.Texture ? 1 : intensity),
    map: mapOrColor instanceof THREE.Texture ? mapOrColor : null,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  return mat;
}

export function emissiveStandard(color, intensity = 1.6) {
  return new THREE.MeshStandardMaterial({
    color: 0x05070b,
    emissive: new THREE.Color(color),
    emissiveIntensity: intensity,
    roughness: 0.35,
    metalness: 0.6,
  });
}

// Deterministic value noise for canvas textures.
export function valueNoise2D(seed = 1) {
  const rand = mulberry32(seed);
  const size = 256;
  const grid = new Float32Array(size * size);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();
  const at = (x, y) => grid[((y & 255) << 8) + (x & 255)];
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = at(xi, yi), b = at(xi + 1, yi);
    const c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  };
}
