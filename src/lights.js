import * as THREE from 'three';

// A handful of physically-plausible neon sources so the wet street, people and walls
// catch coloured spill. Shadows are intentionally off (real-time planar reflection is
// already a second scene pass); contrast comes from emissive signage.
//
// Every practical is alive: mains hum rides on all of them, neon tubes sputter on their
// own deterministic gates, and the broad ambient rig breathes slowly. The gain is tuned
// to keep the original exposure — the extra camera-side lamps are low-power fills.

const _col = new THREE.Color();

// 50 Hz-ish mains ripple plus its first harmonic. Tiny amplitude, always present.
function mainsHum(t, phase) {
  return 1 + 0.024 * Math.sin(t * 47.0 + phase * 13.0) + 0.012 * Math.sin(t * 83.0 + phase * 7.0);
}

// Layered sines with occasional dropouts. Deterministic, no RNG in the hot path.
function neonFlicker(t, phase, seed) {
  const fast = Math.sin(t * (18.0 + seed * 4.3) + phase * 11.0) * Math.sin(t * 7.3 + phase * 2.0);
  const slow = 0.5 + 0.5 * Math.sin(t * 0.83 + phase * 3.3);
  let v = 0.84 + 0.14 * fast + 0.06 * slow;
  const gate = Math.sin(t * (1.2 + seed * 0.37) + phase * 4.7) * Math.sin(t * 0.211 + phase * 1.4);
  if (gate > 0.66) v *= 0.32;
  if (fast < -0.93) v *= 0.2;
  return Math.max(0.08, Math.min(1.25, v));
}

export function createLights() {
  const group = new THREE.Group();

  const hemi = new THREE.HemisphereLight(0x3a2a63, 0x05070c, 2.6);
  group.add(hemi);

  const ambient = new THREE.AmbientLight(0x1b2740, 2.4);
  group.add(ambient);

  const moon = new THREE.DirectionalLight(0x9ab8ff, 1.3);
  moon.position.set(-40, 80, -70);
  group.add(moon);

  // Camera-side fill: lifts facades and pedestrian silhouettes out of the black.
  const fill = new THREE.DirectionalLight(0x6d86b4, 0.75);
  fill.position.set(6, 14, 40);
  group.add(fill);

  // Existing street lighting. Gains are a touch under the old 2.2 so the new
  // behind-spawn fills do not blow the exposure out.
  const lamps = [
    { p: [9.0, 5.2, 18], c: 0x22e6ff, i: 55, d: 26 },
    { p: [-9.2, 5.6, 12], c: 0xff2e88, i: 48, d: 25 },
    { p: [9.4, 4.4, -12], c: 0xffb43d, i: 42, d: 22 },
    { p: [-9.0, 6.0, -30], c: 0x8d4bff, i: 70, d: 34 },
    { p: [9.2, 5.0, -52], c: 0xff2e88, i: 60, d: 30 },
    { p: [-9.4, 4.6, -68], c: 0x7dffb0, i: 38, d: 24 },
    { p: [8.6, 6.4, -92], c: 0x22e6ff, i: 70, d: 36 },
    { p: [-9.2, 4.2, -110], c: 0xffb43d, i: 52, d: 30 },
    { p: [0, 3.0, -70], c: 0xff2e88, i: 38, d: 26 },
    { p: [0, 4.0, -24], c: 0x22e6ff, i: 30, d: 22 },
    { p: [8.8, 2.4, 9], c: 0xffb43d, i: 24, d: 16 },
    { p: [-8.8, 2.2, -6], c: 0xff2e88, i: 26, d: 16 },
    // Behind the spawn (camera z=26, looking -Z) and up the facades: the +Z half of
    // the street and its upper storeys are new content that needs local spill.
    { p: [9.4, 13.5, 43], c: 0x22e6ff, i: 40, d: 26, gain: 1.5, mode: 1 },
    { p: [-9.6, 9.2, 37], c: 0xff2e88, i: 36, d: 24, gain: 1.5, mode: 2 },
    { p: [9.8, 19.5, 50], c: 0xffb43d, i: 32, d: 28, gain: 1.4, mode: 0 },
    { p: [-9.3, 22.0, 46], c: 0x8d4bff, i: 38, d: 30, gain: 1.3, mode: 1 },
  ];

  const rig = [];
  for (let i = 0; i < lamps.length; i++) {
    const L = lamps[i];
    const gain = L.gain ?? 2.0;
    const light = new THREE.PointLight(L.c, L.i * gain, L.d, 2.0);
    light.position.set(L.p[0], L.p[1], L.p[2]);
    group.add(light);

    const base = new THREE.Color(L.c);
    rig.push({
      light,
      baseI: L.i * gain,
      phase: i * 2.399963 + 0.37,
      seed: 1 + (i % 5),
      // Mix hum-only, neon sputter and slow breathing so no two lamps share a rhythm.
      mode: L.mode ?? (i % 5 === 1 ? 1 : i % 7 === 3 ? 2 : 0),
      r: base.r,
      g: base.g,
      b: base.b,
    });
  }

  function update(t) {
    const time = t || 0;

    for (let i = 0; i < rig.length; i++) {
      const l = rig[i];
      const hum = mainsHum(time, l.phase);
      let k;
      if (l.mode === 1) {
        k = neonFlicker(time, l.phase, l.seed);
      } else if (l.mode === 2) {
        k = 0.78 + 0.22 * Math.sin(time * 0.31 + l.phase * 2.7);
      } else {
        k = 0.9 + 0.1 * Math.sin(time * 0.23 + l.phase * 1.3);
      }
      l.light.intensity = l.baseI * k * hum;

      const wob = Math.sin(time * 0.57 + l.phase * 2.1);
      const hot = Math.sin(time * 3.3 + l.phase * 7.0);
      _col.setRGB(
        l.r * (1 + 0.06 * wob + 0.03 * hot),
        l.g * (1 + 0.04 * wob - 0.02 * hot),
        l.b * (1 - 0.05 * wob + 0.04 * hot)
      );
      l.light.color.copy(_col);
    }

    // Broad rig: barely-there breathing keeps the black level from being dead static.
    hemi.intensity = 2.6 + 0.1 * Math.sin(time * 0.17);
    ambient.intensity = 2.4 + 0.08 * Math.sin(time * 0.29 + 1.7);
    moon.intensity = 1.3 + 0.06 * Math.sin(time * 0.11 + 0.6);
    fill.intensity = 0.75 + 0.05 * Math.sin(time * 0.21 + 2.2);
  }

  return { group, update };
}
