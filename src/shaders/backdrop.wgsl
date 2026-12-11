// Distant raymarched skyline / atmosphere for the backdrop canvas.
// Opaque sRGB-ish output. The camera sits inside three repeating building rings;
// a single arcology tower is the landmark. Everything is procedural and static
// except for slow cloud drift, ring pulses and beacon blink.

struct U {
  res: vec2f,
  time: f32,
  yaw: f32,
  pitch: f32,
};

@group(0) @binding(0) var<uniform> u: U;

const PI: f32 = 3.14159265;
const TAU: f32 = 6.28318531;

fn hash11(n: f32) -> f32 {
  return fract(sin(n * 12.9898 + 4.1414) * 43758.5453);
}

fn hash21(p: vec2f) -> f32 {
  return fract(sin(dot(p, vec2f(12.9898, 78.233))) * 43758.5453);
}

fn vnoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let w = f * f * (3.0 - 2.0 * f);
  let a = hash21(i);
  let b = hash21(i + vec2f(1.0, 0.0));
  let c = hash21(i + vec2f(0.0, 1.0));
  let d = hash21(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}

fn fbm(p: vec2f) -> f32 {
  var acc = 0.0;
  var amp = 0.55;
  var q = p;
  for (var i = 0; i < 4; i = i + 1) {
    acc = acc + amp * vnoise(q);
    q = q * 2.03 + vec2f(11.3, 7.7);
    amp = amp * 0.5;
  }
  return acc;
}

// Angular repetition: each sector gets a deterministic stepped tower height.
fn towerTop(a: f32, N: f32, base: f32, amp: f32, seed: f32) -> f32 {
  let cellF = (a + PI) * (N / TAU);
  let cell = floor(cellF);
  let r1 = hash11(cell * 1.913 + seed * 7.13);
  let r2 = hash11(cell * 5.377 + seed * 3.71 + 17.0);
  var top = base + amp * (0.12 + 0.88 * pow(r1, 1.7)) + amp * 0.12 * r2;
  let f = fract(cellF);
  if (f > 0.42 && f < 0.58) {
    top = top + 2.0 + 9.0 * r2;
  }
  // Narrow slots between towers so the horizon glow leaks through.
  let gap = smoothstep(0.0, 0.05, f) * (1.0 - smoothstep(0.95, 1.0, f));
  return top * gap;
}

fn ringDistAt(r: f32, a: f32, y: f32, R: f32, halfW: f32, N: f32, base: f32, amp: f32, seed: f32) -> f32 {
  let top = towerTop(a, N, base, amp, seed);
  let dRad = abs(r - R) - halfW;
  let dVert = max(-y - 60.0, y - top);
  return max(dRad, dVert);
}

fn towerDist(p: vec3f) -> f32 {
  let q = p - vec3f(22.0, 0.0, -270.0);
  let t = clamp(q.y / 150.0, 0.0, 1.0);
  let rad = mix(20.0, 7.0, t * t);
  let dRad = length(q.xz) - rad;
  let dVert = max(-q.y - 60.0, q.y - 150.0);
  return max(dRad, dVert);
}

fn sceneDist(p: vec3f) -> f32 {
  let r = length(p.xz);
  let a = atan2(p.x, p.z);
  let d1 = ringDistAt(r, a, p.y, 140.0, 15.0, 26.0, 8.0, 32.0, 1.0);
  let d2 = ringDistAt(r, a, p.y, 230.0, 20.0, 34.0, 10.0, 42.0, 3.7);
  let d3 = ringDistAt(r, a, p.y, 350.0, 28.0, 46.0, 16.0, 60.0, 8.3);
  let dt = towerDist(p);
  return min(min(d1, d2), min(d3, dt));
}

fn moonDir() -> vec3f {
  let az = 0.40;
  let el = 0.78;
  let ce = cos(el);
  return normalize(vec3f(sin(az) * ce, sin(el), -cos(az) * ce));
}

// Base sky without stars/moon/clouds; also used as the haze colour for buildings.
fn skyTint(d: vec3f) -> vec3f {
  let el = d.y;
  var sky = mix(vec3f(0.125, 0.085, 0.125), vec3f(0.036, 0.052, 0.104), smoothstep(-0.03, 0.30, el));
  sky = mix(sky, vec3f(0.020, 0.030, 0.075), smoothstep(0.24, 0.85, el));
  // Faint violet airglow ribbons so the zenith never reads as flat black.
  sky = sky + vec3f(0.032, 0.012, 0.058) * exp(-abs(el - 0.46) * 5.2) * 0.38;
  let band = exp(-abs(el - 0.012) * 10.0);
  sky = sky + vec3f(0.22, 0.085, 0.045) * band * 0.55;
  sky = sky + vec3f(0.095, 0.024, 0.115) * exp(-abs(el) * 4.6) * 0.8;
  let veil = (1.0 - smoothstep(0.0, 0.55, el)) * smoothstep(-0.12, 0.02, el);
  sky = sky + vec3f(0.028, 0.034, 0.062) * veil;
  return sky;
}

fn shadeSky(d: vec3f, t: f32) -> vec3f {
  let el = d.y;
  let az = atan2(d.x, -d.z);
  var col = skyTint(d);

  // Star field: dusty far layer plus bright near stars.
  if (el > 0.01) {
    let grid = vec2f(az * 520.0, el * 520.0);
    let cell = floor(grid);
    let f = fract(grid) - 0.5;
    let h = hash21(cell + vec2f(3.1, 8.7));
    let star = smoothstep(0.988, 1.0, h) * (1.0 - smoothstep(0.02, 0.30, length(f)));
    let twinkle = 0.55 + 0.45 * sin(t * (0.7 + h * 2.4) + h * 61.0);
    col = col + vec3f(0.50, 0.64, 0.95) * star * twinkle * smoothstep(0.01, 0.10, el) * 0.75;

    let grid2 = vec2f(az * 155.0, el * 155.0);
    let cell2 = floor(grid2);
    let f2 = fract(grid2) - 0.5;
    let h2 = hash21(cell2 + vec2f(17.7, 4.2));
    let big = smoothstep(0.990, 1.0, h2) * (1.0 - smoothstep(0.015, 0.22, length(f2)));
    let tw2 = 0.6 + 0.4 * sin(t * (0.4 + h2 * 1.3) + h2 * 43.0);
    let starTint = select(vec3f(1.0, 0.82, 0.62), vec3f(0.62, 0.80, 1.0), h2 > 0.5);
    col = col + starTint * big * tw2 * 1.5 * smoothstep(0.02, 0.28, el);

    // A soft galactic band with nebula dust.
    let bn = normalize(vec3f(0.30, 0.66, 0.70));
    let band = exp(-pow(abs(dot(d, bn)) * 5.2, 2.0));
    let neb = fbm(vec2f(az * 2.4, el * 2.9) + vec2f(4.1, 1.7));
    col = col + mix(vec3f(0.055, 0.022, 0.090), vec3f(0.020, 0.055, 0.100), neb)
              * band * (0.18 + 0.42 * neb) * smoothstep(0.02, 0.24, el);
  }

  // Backlit halo hugging each skyline layer (distance-attenuated city glow).
  let aw = atan2(d.x, d.z);
  let g1 = towerTop(aw, 26.0, 8.0, 32.0, 1.0);
  let g2 = towerTop(aw, 34.0, 10.0, 42.0, 3.7);
  let g3 = towerTop(aw, 46.0, 16.0, 60.0, 8.3);
  let e1 = atan((g1 - 1.9) / 140.0);
  let e2 = atan((g2 - 1.9) / 230.0);
  let e3 = atan((g3 - 1.9) / 350.0);
  let h1 = exp(-abs(el - e1 - 0.010) * 52.0);
  let h2 = exp(-abs(el - e2 - 0.008) * 68.0);
  let h3 = exp(-abs(el - e3 - 0.006) * 84.0);
  col = col + vec3f(0.17, 0.058, 0.036) * h1 * 0.55;
  col = col + vec3f(0.10, 0.028, 0.115) * h2 * 0.38;
  col = col + vec3f(0.030, 0.072, 0.125) * h3 * 0.30;

  let mdir = moonDir();
  let mc = clamp(dot(d, mdir), -1.0, 1.0);

  // Thin high clouds lit by the moon.
  let cp = vec2f(az * 1.9, el * 4.4);
  let drift = vec2f(t * 0.006, t * 0.0016);
  let n = fbm(cp + drift);
  let clouds = smoothstep(0.48, 0.72, n) * smoothstep(0.03, 0.15, el) * (1.0 - smoothstep(0.42, 0.82, el));
  var cloudCol = vec3f(0.034, 0.042, 0.068);
  cloudCol = cloudCol + vec3f(0.10, 0.12, 0.20) * exp(-(1.0 - mc) * 2.2) * 0.6;
  // Neon city glow underlighting the cloud bellies.
  let cityGlow = exp(-abs(el) * 3.4) + exp(-abs(el - 0.36) * 3.0) * 0.6;
  cloudCol = cloudCol + vec3f(0.16, 0.045, 0.115) * cityGlow * 0.42;
  cloudCol = cloudCol + vec3f(0.020, 0.085, 0.110) * smoothstep(0.35, 0.9, n) * 0.5;
  col = mix(col, cloudCol, clouds * 0.82);

  // High cirrus streak crossing the zenith, moving against the wind.
  let cp2 = vec2f(az * 3.2 + t * 0.010, el * 6.1);
  let n2 = fbm(cp2 + vec2f(2.0, 7.9));
  let cirrus = smoothstep(0.55, 0.78, n2) * smoothstep(0.14, 0.28, el) * (1.0 - smoothstep(0.88, 1.0, el));
  col = mix(col, vec3f(0.045, 0.032, 0.072) + vec3f(0.020, 0.045, 0.055) * n2, cirrus * 0.34);

  // Slow air-traffic lights crossing the upper sky.
  for (var ai = 0; ai < 3; ai = ai + 1) {
    let fi = f32(ai);
    let aa = t * (0.018 + fi * 0.009) + fi * 2.2;
    let ae = 0.42 + 0.30 * sin(t * 0.037 + fi * 2.0);
    let ad = normalize(vec3f(sin(aa) * cos(ae), sin(ae), -cos(aa) * cos(ae)));
    let dd = clamp(dot(d, ad), -1.0, 1.0);
    let blink = pow(0.5 + 0.5 * sin(t * (2.6 + fi * 1.7) + fi * 5.0), 10.0);
    col = col + vec3f(1.0, 0.26, 0.44) * exp(-(1.0 - dd) * 900.0) * (0.45 + blink * 1.6);
    col = col + vec3f(0.30, 0.62, 1.0) * exp(-(1.0 - dd) * 4200.0) * 1.1;
  }

  // Moon halo and disc.
  let wide = exp(-(1.0 - mc) * 3.2);
  let tight = exp(-(1.0 - mc) * 26.0);
  col = col + vec3f(0.18, 0.22, 0.38) * wide * 0.20;
  col = col + vec3f(0.42, 0.50, 0.74) * tight * 0.48;

  let disc = smoothstep(0.99934, 0.99966, mc);
  if (disc > 0.002) {
    let ang = acos(mc) / 0.03;
    let limb = 1.0 - 0.4 * smoothstep(0.72, 1.0, ang);
    let mq = vec2f(d.x - mdir.x, d.y - mdir.y) * 110.0;
    let mott = vnoise(mq * 2.6 + vec2f(3.7, 9.1));
    var surface = mix(vec3f(0.66, 0.72, 0.86), vec3f(0.95, 0.97, 1.0), mott);
    surface = surface * limb;
    col = mix(col, surface, disc);
    col = col + vec3f(0.28, 0.34, 0.50) * disc * (1.0 - smoothstep(0.0, 0.35, ang)) * 0.15;
  }

  // Animated fog banks hugging the horizon.
  let fogNoise = fbm(vec2f(az * 4.2 + t * 0.014, el * 25.0 - t * 0.02));
  let fogBand = smoothstep(0.50, 0.80, fogNoise) * exp(-abs(el - 0.02) * 9.0);
  col = col + vec3f(0.085, 0.038, 0.052) * fogBand * 0.6;

  // Deepen below the horizon (mostly hidden by the street) with a low city haze.
  let below = smoothstep(0.0, 0.2, -el);
  col = mix(col, vec3f(0.009, 0.010, 0.019), below);
  col = col + vec3f(0.05, 0.022, 0.02) * exp(-abs(el + 0.02) * 12.0) * below * 0.6;

  return col;
}

fn shadeTower(p: vec3f, rd: vec3f, t: f32) -> vec3f {
  let q = p - vec3f(26.0, 0.0, -296.0);
  let ang = atan2(q.x, q.z);
  var col = vec3f(0.012, 0.016, 0.030);

  // Vertical structural seams and sparse windows.
  let seam = pow(0.5 + 0.5 * sin(ang * 13.0 + 1.7), 16.0);
  col = col + vec3f(0.05, 0.09, 0.15) * seam * 0.16;
  let win = hash21(vec2f(floor((ang + PI) * 90.0), floor(q.y / 3.2)));
  let lit = smoothstep(0.90, 0.96, win);
  col = col + vec3f(0.30, 0.46, 0.68) * lit * 0.10;

  // Glowing horizontal rings (slow pulse around the tower).
  let ringW = pow(0.5 + 0.5 * sin(q.y * 0.17 - t * 0.22), 10.0);
  let ringTint = mix(vec3f(0.22, 0.82, 1.00), vec3f(0.94, 0.32, 0.68), 0.5 + 0.5 * sin(q.y * 0.045 + 1.4));
  col = col + ringTint * ringW * 0.75;

  // Crown rim light and antenna beacon at the top.
  let crown = smoothstep(143.0, 149.0, q.y) * (1.0 - smoothstep(149.0, 150.0, q.y));
  col = col + vec3f(0.30, 0.72, 0.92) * crown * 0.9;
  let beacon = pow(0.5 + 0.5 * sin(t * 2.6), 6.0);
  col = col + vec3f(0.95, 0.32, 0.36) * crown * beacon * 1.2;

  // Holo billboard band on the street-facing side.
  let hb = smoothstep(76.0, 80.0, q.y) * (1.0 - smoothstep(112.0, 116.0, q.y));
  if (abs(ang) < 0.40) {
    let flick = 0.66 + 0.34 * sin(t * 6.1) * sin(t * 2.3 + 1.7);
    col = mix(col, vec3f(0.14, 0.72, 0.82), hb * 0.45 * flick);
    let mid = 1.0 - smoothstep(0.0, 14.0, abs(q.y - 96.0));
    col = col + vec3f(0.60, 0.85, 1.00) * mid * hb * 0.22;
  }

  let fog = 1.0 - exp(-length(p - vec3f(0.0, 1.9, 26.0)) * 0.0016);
  col = mix(col, skyTint(rd), clamp(fog, 0.0, 0.72));
  return col;
}

fn shadeBuilding(p: vec3f, rd: vec3f, t: f32) -> vec3f {
  if (towerDist(p) < 0.9) {
    return shadeTower(p, rd, t);
  }
  if (p.y < -4.0) {
    return vec3f(0.009, 0.010, 0.019) + vec3f(0.05, 0.022, 0.02) * exp(-abs(p.y + 2.0) * 0.09) * 0.5;
  }

  let r = length(p.xz);
  let a = atan2(p.x, p.z);
  let d1 = abs(r - 140.0);
  let d2 = abs(r - 230.0);
  let d3 = abs(r - 350.0);
  var N = 26.0;
  var base = 8.0;
  var amp = 32.0;
  var seed = 1.0;
  var far = 0.0;
  if (d2 < d1 && d2 < d3) {
    N = 34.0;
    base = 10.0;
    amp = 42.0;
    seed = 3.7;
    far = 1.0;
  } else if (d3 < d1) {
    N = 46.0;
    base = 16.0;
    amp = 60.0;
    seed = 8.3;
    far = 2.0;
  }

  let top = towerTop(a, N, base, amp, seed);
  let uu = (a + PI) * (N / TAU);
  let cell = floor(uu);
  let fx = fract(uu);

  var col = vec3f(0.010, 0.013, 0.026) * (1.0 - far * 0.18);
  col = col + vec3f(0.010, 0.014, 0.030) * smoothstep(0.0, top * 0.95, p.y);

  // Window grid: per-cell hash, mostly dark glass with sparse neon.
  let colCount = 9.0;
  let colId = floor(fx * colCount);
  let cw = fract(fx * colCount);
  let rowId = floor(p.y * 0.30);
  let fy = fract(p.y * 0.30);
  let inside = smoothstep(0.10, 0.20, cw) * (1.0 - smoothstep(0.72, 0.82, cw))
             * smoothstep(0.16, 0.28, fy) * (1.0 - smoothstep(0.66, 0.78, fy));
  let wh = hash21(vec2f(cell * colCount + colId, rowId) + vec2f(seed * 13.0, seed * 7.0));
  let lit = smoothstep(0.86, 0.92, wh);
  let tintHash = hash11(cell * 2.73 + colId * 0.61 + rowId * 1.37 + seed);
  var wcol = vec3f(0.52, 0.64, 0.78);
  if (tintHash > 0.90) {
    wcol = vec3f(0.92, 0.58, 0.30);
  } else if (tintHash > 0.82) {
    wcol = vec3f(0.84, 0.42, 0.62);
  }
  var winScale = 0.55;
  if (far > 1.5) {
    winScale = 0.16;
  } else if (far > 0.5) {
    winScale = 0.30;
  }
  let wGlow = lit * inside * (0.35 + 0.65 * fract(wh * 17.3)) * winScale;
  col = col + wcol * wGlow;

  // Two hologram accents on the near ring only.
  if (far < 0.5) {
    let accentA = abs(cell - 7.0) < 0.5;
    let accentB = abs(cell - 18.0) < 0.5;
    if (accentA || accentB) {
      let bh = top * 0.64;
      let bandDist = abs(p.y - bh) / 5.4;
      let band = 1.0 - smoothstep(0.86, 1.0, bandDist);
      let edge = smoothstep(0.72, 0.96, bandDist);
      let flick = 0.62 + 0.38 * sin(t * 7.3 + cell * 2.1) * sin(t * 1.9 + cell);
      let holo = select(vec3f(0.16, 0.78, 0.92), vec3f(0.94, 0.26, 0.60), accentB);
      col = col + holo * band * (0.30 + 0.50 * edge) * max(flick, 0.0);
    }
  }

  // Blinking antenna beacons on some rooftops.
  let beaconSel = hash11(cell * 3.17 + seed * 5.0);
  if (beaconSel > 0.68) {
    let blink = pow(0.5 + 0.5 * sin(t * 2.1 + beaconSel * 31.0), 5.0);
    let prox = 1.0 - smoothstep(0.0, 1.7, abs(p.y - top));
    col = col + vec3f(1.0, 0.28, 0.36) * prox * blink * 1.5;
  }

  // Atmosphere: distance fog, city glow climbing the facade, moonlit rim.
  let fog = 1.0 - exp(-t * (0.0015 + far * 0.0008));
  col = mix(col, skyTint(rd), clamp(fog, 0.0, 0.85));
  col = col + vec3f(0.055, 0.024, 0.018) * exp(-max(p.y, 0.0) * 0.07) * 0.5;
  let rim = smoothstep(top - 1.0, top + 0.4, p.y);
  col = col + vec3f(0.15, 0.20, 0.34) * rim * 0.16 * (1.0 - fog);
  return col;
}

@fragment
fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let res = max(u.res, vec2f(1.0, 1.0));
  let uv = fc.xy / res;
  let aspect = res.x / res.y;
  let tanHalf = 0.6009;

  let base = normalize(vec3f(
    (uv.x * 2.0 - 1.0) * aspect * tanHalf,
    (1.0 - uv.y * 2.0) * tanHalf,
    -1.0
  ));

  let cy = cos(u.yaw);
  let sy = sin(u.yaw);
  let cp = cos(u.pitch);
  let sp = sin(u.pitch);
  let p1 = vec3f(base.x * cy + base.z * sy, base.y, -base.x * sy + base.z * cy);
  let rd = normalize(vec3f(p1.x, p1.y * cp - p1.z * sp, p1.y * sp + p1.z * cp));

  let ro = vec3f(0.0, 1.9, 26.0);
  var t = 6.0;
  var hit = false;
  for (var i = 0; i < 80; i = i + 1) {
    let ps = ro + rd * t;
    let d = sceneDist(ps);
    if (d < 0.5) {
      hit = true;
      break;
    }
    t = t + max(d * 0.7, 0.3);
    if (t > 440.0) {
      break;
    }
  }

  var col: vec3f;
  if (hit) {
    let ps = ro + rd * t;
    col = shadeBuilding(ps, rd, t);
  } else {
    col = shadeSky(rd, u.time);
  }

  // Ordered-ish dither to kill gradient banding at this low resolution.
  let dth = (hash21(fc.xy + vec2f(0.37, 0.11)) - 0.5) / 255.0;
  col = col + vec3f(dth);
  col = clamp(col, vec3f(0.0), vec3f(1.0));
  return vec4f(col, 1.0);
}
