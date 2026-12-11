// A holographic whale breaches out of a floating sky-pool above the street.
// Cadence: 3s performance / 3s dark, offset so the first breach happens after load.
//
// Placement: the pool sits at (0, 24, -33), ~59 m down the street and above the
// mid-street gantry/billboards that crowd the y=14-20 band, so the breach reads
// against open sky rather than sign faces. From the spawn at (0, 1.9, 26) the water
// sits ~20.5 degrees up and the apex ~27, inside the default 31-degree half-FOV and
// clear of the canyon walls (x +/-12).
// The 21 m whale stays below the holo-koi (y=55) and 45+ m in front of the
// airship (z=-78). Layer 0, so the street's planar mirror catches the show.
// Layer 0 also keeps it in the reflector pass; no layers are reassigned.
import * as THREE from 'three';
import { PALETTE, mulberry32, makeCanvas, canvasTexture, glowSprite } from '../util/pixel.js';

const CYCLE = 6.0;
const ACTIVE = 3.0;
const START_OFFSET = 3.0;
const WATER_Y = 24.0;
const CENTER_Z = -33;
const WATER_R = 9;

const BODY_LEN = 21;
const BODY_GIRTH = 3.01;
const RINGS = 30;
const SEGS = 18;

// Radius profile sampled tail (0) to nose (1); roughly the silhouette of a
// humpback: slim tail stock, deep chest, blunt rostrum.
const PROFILE = [
  [0.0, 0.035],
  [0.04, 0.1],
  [0.1, 0.23],
  [0.2, 0.4],
  [0.32, 0.58],
  [0.45, 0.78],
  [0.58, 0.93],
  [0.7, 1.0],
  [0.8, 0.97],
  [0.88, 0.86],
  [0.94, 0.72],
  [0.98, 0.5],
  [1.0, 0.08],
];

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function profileAt(u) {
  const x = clamp01(u);
  for (let i = 1; i < PROFILE.length; i++) {
    if (x <= PROFILE[i][0]) {
      const t = (x - PROFILE[i - 1][0]) / (PROFILE[i][0] - PROFILE[i - 1][0] || 1);
      const s = t * t * (3 - 2 * t);
      return PROFILE[i - 1][1] + (PROFILE[i][1] - PROFILE[i - 1][1]) * s;
    }
  }
  return PROFILE[PROFILE.length - 1][1];
}

function bodyRadius(u) {
  return BODY_GIRTH * profileAt(u);
}

function bodyYOffset(u) {
  return -0.42 * u * u * u;
}

function surfacePoint(u, angle, out) {
  const r = bodyRadius(u);
  out[0] = (u - 0.5) * BODY_LEN;
  out[1] = Math.sin(angle) * r * 1.0 + bodyYOffset(u);
  out[2] = Math.cos(angle) * r * 0.8;
  return out;
}

function contourGeometry(angle, u0, u1, steps) {
  const pos = new Float32Array(steps * 3);
  const p = [0, 0, 0];
  for (let i = 0; i < steps; i++) {
    const u = u0 + ((u1 - u0) * i) / (steps - 1);
    surfacePoint(u, angle, p);
    pos[i * 3] = p[0];
    pos[i * 3 + 1] = p[1];
    pos[i * 3 + 2] = p[2];
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return geo;
}

function outlineGeometry(points) {
  const pos = new Float32Array(points.length * 3);
  for (let i = 0; i < points.length; i++) {
    pos[i * 3] = points[i][0];
    pos[i * 3 + 1] = points[i][1];
    pos[i * 3 + 2] = 0;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return geo;
}

function extrudePlate(points, depth) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 1 });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

export function createWhale() {
  const group = new THREE.Group();
  group.name = 'holo-whale';
  const rand = mulberry32(0x5ea1);

  // Static stage (water, projector hardware, splashes) and the moving performance.
  const stage = new THREE.Group();
  const root = new THREE.Group();
  group.add(stage, root);
  const rollGroup = new THREE.Group();
  const tiltGroup = new THREE.Group();
  root.add(rollGroup);
  rollGroup.add(tiltGroup);

  // -------------------------------------------------------------------------
  // Procedural low-poly body hull.
  // -------------------------------------------------------------------------
  const bodyPositions = [];
  const bodyIndices = [];
  for (let i = 0; i < RINGS; i++) {
    const u = i / (RINGS - 1);
    const r = bodyRadius(u);
    const x = (u - 0.5) * BODY_LEN;
    const yOff = bodyYOffset(u);
    for (let j = 0; j < SEGS; j++) {
      const a = (j / SEGS) * Math.PI * 2;
      bodyPositions.push(x, Math.sin(a) * r * 1.0 + yOff, Math.cos(a) * r * 0.8);
    }
  }
  for (let i = 0; i < RINGS - 1; i++) {
    for (let j = 0; j < SEGS; j++) {
      const a = i * SEGS + j;
      const b = a + SEGS;
      const c = i * SEGS + ((j + 1) % SEGS);
      const d = c + SEGS;
      bodyIndices.push(a, b, c, b, d, c);
    }
  }
  const bodyGeo = new THREE.BufferGeometry();
  bodyGeo.setAttribute('position', new THREE.Float32BufferAttribute(bodyPositions, 3));
  bodyGeo.setIndex(bodyIndices);
  bodyGeo.computeVertexNormals();

  // -------------------------------------------------------------------------
  // Holographic shader: additive ghost fill, Fresnel rim, moving scanlines.
  // -------------------------------------------------------------------------
  const bodyUniforms = {
    uTime: { value: 0 },
    uPulse: { value: 1 },
    uFade: { value: 1 },
    uCyan: { value: new THREE.Color(PALETTE.cyan).multiplyScalar(2.5) },
    uMagenta: { value: new THREE.Color(PALETTE.violet).multiplyScalar(1.6) },
    uWhite: { value: new THREE.Color(0xa8f6ff).multiplyScalar(1.35) },
  };
  const bodyMat = new THREE.ShaderMaterial({
    uniforms: bodyUniforms,
    vertexShader: `
      varying vec3 vWorld;
      varying vec3 vNrm;
      varying vec3 vLocal;
      void main() {
        vLocal = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vNrm = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uPulse;
      uniform float uFade;
      uniform vec3 uCyan;
      uniform vec3 uMagenta;
      uniform vec3 uWhite;
      varying vec3 vWorld;
      varying vec3 vNrm;
      varying vec3 vLocal;
      void main() {
        vec3 N = normalize(vNrm);
        vec3 V = normalize(cameraPosition - vWorld);
        float rim = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 2.0);
        float scan = smoothstep(0.05, 0.9, sin(vWorld.y * 8.0 - uTime * 4.6) * 0.5 + 0.5);
        float sweep = smoothstep(0.5, 1.0, sin(vWorld.x * 0.5 - uTime * 2.4 + vWorld.y * 0.25) * 0.5 + 0.5);
        float grain = 0.88 + 0.12 * sin(vWorld.z * 46.0 + uTime * 9.0);
        float t = clamp((vLocal.x + 10.5) / 21.0, 0.0, 1.0);
        float back = smoothstep(-0.55, 0.8, N.y);
        vec3 tint = mix(uMagenta, uCyan, smoothstep(0.06, 0.92, t));
        vec3 col = tint * (1.05 + back * 0.4);
        col += uWhite * rim * 0.34;
        col += uCyan * sweep * 0.38;
        float alpha = (0.25 + rim * 0.36 + scan * 0.1 + sweep * 0.12 + back * 0.04) * grain;
        gl_FragColor = vec4(col * (0.82 + rim * 0.9 + sweep * 0.42) * uPulse, alpha * uFade * uPulse);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.renderOrder = 12;
  tiltGroup.add(body);
  // Slight enlargement so the 21 m hull still reads across the street canyon.
  root.scale.setScalar(1.12);

  // Heavy lower jaw/throat so the rostrum does not read as a blimp nose.
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), bodyMat);
  jaw.position.set(8.0, -1.65, 0);
  jaw.scale.set(3.15, 1.0, 1.85);
  jaw.renderOrder = 12;
  tiltGroup.add(jaw);

  // Soft aura around the projection.
  const aura = glowSprite(PALETTE.cyan, 24, 0.055);
  aura.position.set(0, 0, 0);
  tiltGroup.add(aura);

  // -------------------------------------------------------------------------
  // Pectoral fins, dorsal fin, tail flukes: thin holographic plates with a
  // bright scan outline so the silhouette reads at street distance.
  // -------------------------------------------------------------------------
  const plateMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0x6ae8ff).multiplyScalar(1.35),
    transparent: true,
    opacity: 0.24,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const edgeMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(0xcaf9ff).multiplyScalar(2.0),
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const flukeMat = plateMat.clone();
  flukeMat.color.setHex(PALETTE.magenta).multiplyScalar(1.5);
  flukeMat.opacity = 0.28;
  const flukeEdgeMat = edgeMat.clone();
  flukeEdgeMat.color.setHex(PALETTE.violet).multiplyScalar(2.3);

  const finPoints = [
    [0, 0],
    [0.5, 1.8],
    [0.75, 4.3],
    [0.0, 6.35],
    [-1.45, 4.75],
    [-1.7, 2.1],
    [-0.85, 0.45],
  ];
  const finGeo = extrudePlate(finPoints, 0.2);
  const finOutline = outlineGeometry(finPoints);
  const fins = [];
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? 1 : -1;
    const pivot = new THREE.Group();
    pivot.position.set(4.7, -0.75, side * 1.75);
    pivot.rotation.x = Math.PI / 2 + 0.22;
    pivot.scale.z = side;
    const fin = new THREE.Mesh(finGeo, plateMat);
    fin.renderOrder = 12;
    const edge = new THREE.LineLoop(finOutline, edgeMat);
    edge.renderOrder = 13;
    pivot.add(fin, edge);
    tiltGroup.add(pivot);
    fins.push({ pivot, base: pivot.rotation.x });
  }

  const dorsalPoints = [
    [0, 0],
    [0.45, 1.8],
    [2.05, 2.5],
    [1.8, 0.9],
    [0.6, 0.1],
  ];
  const dorsalPivot = new THREE.Group();
  dorsalPivot.position.set(-2.2, 2.55, 0);
  const dorsal = new THREE.Mesh(extrudePlate(dorsalPoints, 0.18), plateMat);
  dorsal.renderOrder = 12;
  const dorsalEdge = new THREE.LineLoop(outlineGeometry(dorsalPoints), edgeMat);
  dorsalEdge.renderOrder = 13;
  dorsalPivot.add(dorsal, dorsalEdge);
  tiltGroup.add(dorsalPivot);

  const flukePoints = [
    [0.1, -0.1],
    [-0.8, 1.4],
    [-2.0, 4.3],
    [-4.0, 6.0],
    [-3.7, 3.5],
    [-2.2, 1.2],
    [-1.0, 0.05],
  ];
  const flukeGeo = extrudePlate(flukePoints, 0.22);
  const flukeOutline = outlineGeometry(flukePoints);
  const tailPivot = new THREE.Group();
  tailPivot.position.set(-10.0, 0, 0);
  tiltGroup.add(tailPivot);
  for (let i = 0; i < 2; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.x = Math.PI / 2 + (i === 0 ? 0.34 : -0.28);
    pivot.scale.z = i === 0 ? 1 : -1;
    pivot.rotation.y = (i === 0 ? 1 : -1) * 0.26;
    const fluke = new THREE.Mesh(flukeGeo, flukeMat);
    fluke.renderOrder = 12;
    const edge = new THREE.LineLoop(flukeOutline, flukeEdgeMat);
    edge.renderOrder = 13;
    pivot.add(fluke, edge);
    tailPivot.add(pivot);
  }

  // -------------------------------------------------------------------------
  // Belly grooves, flank contours, mouth line.
  // -------------------------------------------------------------------------
  const grooveMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(PALETTE.cyan).multiplyScalar(2.2),
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  for (let i = 0; i < 5; i++) {
    const line = new THREE.Line(contourGeometry(-Math.PI / 2 + (i - 2) * 0.15, 0.3, 0.96, 18), grooveMat);
    line.renderOrder = 13;
    tiltGroup.add(line);
  }
  const flankMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(0xb9fbff).multiplyScalar(1.5),
    transparent: true,
    opacity: 0.4,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  for (let i = 0; i < 2; i++) {
    const angle = i === 0 ? 0.92 : Math.PI - 0.92;
    const line = new THREE.Line(contourGeometry(angle, 0.12, 0.95, 22), flankMat);
    line.renderOrder = 13;
    tiltGroup.add(line);
  }
  const mouthMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(PALETTE.magenta).multiplyScalar(2.0),
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const mouthPositions = [];
  for (let side = 0; side < 2; side++) {
    const sign = side === 0 ? 1 : -1;
    for (let i = 0; i < 9; i++) {
      const u = 0.885 + (i / 8) * 0.105;
      const p = surfacePoint(u, -0.75, [0, 0, 0]);
      mouthPositions.push(p[0], p[1] - 0.1, sign * (p[2] + 0.1));
    }
  }
  const mouthGeo = new THREE.BufferGeometry();
  mouthGeo.setAttribute('position', new THREE.Float32BufferAttribute(mouthPositions, 3));
  const mouth = new THREE.Line(mouthGeo, mouthMat);
  mouth.renderOrder = 13;
  tiltGroup.add(mouth);

  // -------------------------------------------------------------------------
  // Eye + projection ribs that sweep down the body.
  // -------------------------------------------------------------------------
  const eyeRingGeo = new THREE.RingGeometry(0.2, 0.32, 18);
  const eyeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(PALETTE.magenta).multiplyScalar(2.3),
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const eyeP = surfacePoint(0.9, 0.1, [0, 0, 0]);
  const eyes = [];
  for (let i = 0; i < 2; i++) {
    const sign = i === 0 ? 1 : -1;
    const ring = new THREE.Mesh(eyeRingGeo, eyeMat);
    ring.position.set(eyeP[0], eyeP[1] + 0.05, sign * (eyeP[2] + 0.02));
    if (sign < 0) ring.rotation.y = Math.PI;
    ring.renderOrder = 14;
    tiltGroup.add(ring);
    const spark = glowSprite(0xd9fbff, 0.75, 0.7);
    spark.position.set(eyeP[0], eyeP[1] + 0.05, sign * (eyeP[2] + 0.1));
    tiltGroup.add(spark);
    eyes.push({ ring, spark });
  }

  const ribGeo = new THREE.TorusGeometry(1, 0.03, 5, 40);
  const ribMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(PALETTE.cyan).multiplyScalar(1.9),
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const ribs = [];
  for (let i = 0; i < 5; i++) {
    const rib = new THREE.Mesh(ribGeo, ribMat);
    rib.rotation.y = Math.PI / 2;
    rib.renderOrder = 13;
    tiltGroup.add(rib);
    ribs.push(rib);
  }

  // -------------------------------------------------------------------------
  // Floating transparent water pool.
  // -------------------------------------------------------------------------
  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPulse: { value: 1 },
      uColor: { value: new THREE.Color(PALETTE.cyan).multiplyScalar(1.5) },
      uAccent: { value: new THREE.Color(PALETTE.violet).multiplyScalar(1.2) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uPulse;
      uniform vec3 uColor;
      uniform vec3 uAccent;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float edge = smoothstep(1.0, 0.84, r);
        float ang = atan(p.y, p.x);
        float ripple = sin(r * 27.0 - uTime * 3.4 + sin(ang * 3.0) * 0.55);
        ripple = smoothstep(0.32, 0.95, ripple * 0.5 + 0.5);
        float caustic = smoothstep(0.5, 0.94, sin(p.x * 17.0 + uTime * 1.5) * sin(p.y * 23.0 - uTime * 1.2));
        float sweep = smoothstep(0.5, 1.0, sin(r * 9.0 - uTime * 2.2) * 0.5 + 0.5);
        float rim = smoothstep(0.93, 0.995, r) * (1.0 - smoothstep(0.995, 1.0, r));
        vec3 col = uColor * (0.25 + ripple * 0.55 + caustic * 0.4) + uAccent * (sweep * 0.5 + rim * 0.9);
        float alpha = edge * (0.1 + ripple * 0.2 + caustic * 0.15 + rim * 0.62) * uPulse;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const water = new THREE.Mesh(new THREE.CircleGeometry(WATER_R, 64), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, WATER_Y, CENTER_Z);
  water.renderOrder = 12;
  stage.add(water);

  const halo = glowSprite(PALETTE.cyan, 34, 0.045);
  halo.position.set(0, WATER_Y + 0.5, CENTER_Z);
  stage.add(halo);

  // Hologram staging rings around the pool.
  const stageRingGeo = new THREE.TorusGeometry(1, 0.012, 3, 64);
  const stageRings = [];
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: [PALETTE.cyan, PALETTE.violet, PALETTE.magenta, PALETTE.cyan][i],
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(stageRingGeo, mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, WATER_Y + 0.035, CENTER_Z);
    ring.scale.setScalar(WATER_R + 1.0 + i * 2.4);
    ring.renderOrder = 12;
    stage.add(ring);
    stageRings.push({ ring, mat, base: 0.3 - i * 0.05, phase: i * 1.37 });
  }

  // Faint vertical projector columns at the rim of the pool.
  const beamTex = (() => {
    const { canvas, ctx } = makeCanvas(16, 128);
    const g = ctx.createLinearGradient(0, 128, 0, 0);
    g.addColorStop(0, 'rgba(150,245,255,0.42)');
    g.addColorStop(0.35, 'rgba(90,170,255,0.14)');
    g.addColorStop(1, 'rgba(60,100,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 16, 128);
    const tex = canvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  })();
  const beamGeo = new THREE.CylinderGeometry(0.05, 0.3, 24, 6, 1, true);
  beamGeo.translate(0, 12, 0);
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTex,
    color: 0x9ffcff,
    transparent: true,
    opacity: 0.12,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  for (let i = 0; i < 6; i++) {
    const a = Math.PI * 0.2 + (i * Math.PI) / 3;
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(Math.cos(a) * 8.2, WATER_Y, CENTER_Z + Math.sin(a) * 8.2);
    beam.renderOrder = 11;
    stage.add(beam);
  }

  // -------------------------------------------------------------------------
  // Splashes: ballistic droplets, crowns/sheets, expanding rings, glow.
  // -------------------------------------------------------------------------
  const dropletTex = (() => {
    const { canvas, ctx } = makeCanvas(64, 64);
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    g.addColorStop(0, 'rgba(238,255,255,0.98)');
    g.addColorStop(0.35, 'rgba(120,238,255,0.75)');
    g.addColorStop(1, 'rgba(40,120,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return canvasTexture(canvas);
  })();

  const crownGeo = new THREE.CylinderGeometry(4.0, 5.6, 9, 24, 1, true);
  crownGeo.translate(0, 4.5, 0);
  const crownTex = (() => {
    const { canvas, ctx } = makeCanvas(32, 128);
    const g = ctx.createLinearGradient(0, 128, 0, 0);
    g.addColorStop(0, 'rgba(225,255,255,0.85)');
    g.addColorStop(0.25, 'rgba(120,235,255,0.5)');
    g.addColorStop(0.7, 'rgba(70,130,255,0.16)');
    g.addColorStop(1, 'rgba(40,80,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 128);
    const tex = canvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  })();
  const rippleGeo = new THREE.RingGeometry(0.97, 1.0, 64);
  const shockGeo = new THREE.TorusGeometry(1, 0.022, 4, 64);

  function makeSplash(seed, { big }) {
    const count = 96;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    const r = mulberry32(seed);
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2;
      const out = (big ? 5.5 : 2.8) + r() * (big ? 13 : 8);
      velocities[i * 3] = Math.cos(a) * out;
      velocities[i * 3 + 1] = (big ? 12 : 6.5) + r() * (big ? 17 : 11);
      velocities[i * 3 + 2] = Math.sin(a) * out;
    }
    const geo = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(positions, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', attr);
    const pointsMat = new THREE.PointsMaterial({
      map: dropletTex,
      color: 0xcaf7ff,
      size: big ? 2.6 : 1.8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      toneMapped: false,
    });
    const points = new THREE.Points(geo, pointsMat);
    points.position.set(0, 0, 0);
    points.frustumCulled = false;
    points.renderOrder = 14;
    stage.add(points);

    const crownMat = new THREE.MeshBasicMaterial({
      map: crownTex,
      color: 0xccf9ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const crown = new THREE.Mesh(crownGeo, crownMat);
    crown.position.set(0, WATER_Y, CENTER_Z);
    crown.renderOrder = 14;
    stage.add(crown);

    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(PALETTE.cyan).multiplyScalar(2.0),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const ripples = [];
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(rippleGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(0, WATER_Y + 0.05 + i * 0.01, CENTER_Z);
      ring.renderOrder = 14;
      stage.add(ring);
      ripples.push(ring);
    }

    const shockMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(PALETTE.magenta).multiplyScalar(1.9),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const shock = new THREE.Mesh(shockGeo, shockMat);
    shock.position.set(0, WATER_Y + 1.1, CENTER_Z);
    shock.renderOrder = 14;
    stage.add(shock);

    const glow = glowSprite(0xbff7ff, 1, 0.7);
    glow.position.set(0, WATER_Y + 0.4, CENTER_Z);
    stage.add(glow);

    return {
      points,
      attr,
      pointsMat,
      velocities,
      crown,
      crownMat,
      ripples,
      ringMat,
      shock,
      shockMat,
      glow,
      big,
      start: big ? 2.5 : 0,
      life: big ? 0.62 : 0.78,
    };
  }

  const splashes = [makeSplash(0x51a7, { big: false }), makeSplash(0x9e11, { big: true })];

  function updateSplash(ev, tp) {
    const age = tp - ev.start;
    if (age < 0 || age > ev.life) {
      ev.points.visible = false;
      ev.crown.visible = false;
      ev.shock.visible = false;
      ev.glow.visible = false;
      for (let i = 0; i < ev.ripples.length; i++) ev.ripples[i].visible = false;
      return;
    }
    const k = age / ev.life;
    const fade = Math.pow(1 - k, 1.3) * Math.min(1, age * 14);
    const scale = ev.big ? 1.5 : 1.0;

    const arr = ev.attr.array;
    for (let i = 0; i < arr.length / 3; i++) {
      const i3 = i * 3;
      const vy = ev.velocities[i3 + 1];
      arr[i3] = ev.velocities[i3] * age;
      arr[i3 + 1] = WATER_Y + 0.15 + vy * age - 16.0 * age * age;
      arr[i3 + 2] = CENTER_Z + ev.velocities[i3 + 2] * age;
    }
    ev.attr.needsUpdate = true;
    ev.points.visible = true;
    ev.pointsMat.opacity = 0.95 * fade;

    ev.crown.visible = true;
    const crownGrow = 0.18 + Math.min(1, age / 0.3) * (ev.big ? 1.35 : 0.75);
    ev.crown.scale.set(scale * (0.7 + age * 1.6), crownGrow, scale * (0.7 + age * 1.6));
    ev.crownMat.opacity = 0.58 * fade;

    ev.ringMat.opacity = 0.5 * Math.pow(1 - k, 2);
    for (let i = 0; i < ev.ripples.length; i++) {
      const ring = ev.ripples[i];
      const rr = (ev.big ? 1.6 : 1.24) + (age + i * 0.07) * (ev.big ? 9.5 : 6.2);
      ring.visible = true;
      ring.scale.setScalar(rr);
      ring.position.y = WATER_Y + 0.05 + i * 0.02;
    }

    ev.shock.visible = true;
    ev.shock.scale.setScalar((ev.big ? 2.4 : 1.7) + age * (ev.big ? 10 : 6.5));
    ev.shock.rotation.y = age * 0.5;
    ev.shockMat.opacity = 0.42 * fade;

    ev.glow.visible = true;
    ev.glow.scale.setScalar(2.4 + age * (ev.big ? 13 : 9));
    ev.glow.material.opacity = 0.44 * fade;
  }

  // -------------------------------------------------------------------------
  // Performance.
  // -------------------------------------------------------------------------
  function update(t) {
    const phase = (t + START_OFFSET) % CYCLE;
    if (phase >= ACTIVE) {
      group.visible = false;
      return;
    }
    group.visible = true;

    const tp = phase;
    const p = tp / ACTIVE;
    const q = Math.min(1, p / 0.86);
    const arc = Math.sin(Math.PI * q);
    const pulse = 0.94 + Math.sin(t * 3.2) * 0.06 + Math.sin(t * 17.0) * 0.022;
    const fadeIn = smoothstep(0.0, 0.05, p);
    const fadeOut = 1 - smoothstep(0.845, 0.885, p);

    // Breach path: up out of the pool, over the street, back into it.
    root.position.set(2.4 * arc, WATER_Y + 9.5 * arc, CENTER_Z + 1.6 * arc);
    root.rotation.y = -0.62 + 0.15 * arc;

    const roll = smoothstep(0.24, 0.74, p) * Math.PI * 2;
    rollGroup.rotation.x = roll;
    rollGroup.visible = p < 0.875;
    tiltGroup.rotation.z = 0.95 * Math.cos(Math.PI * q);
    tiltGroup.rotation.y = Math.sin(tp * 1.6) * 0.05;

    bodyUniforms.uTime.value = t;
    bodyUniforms.uPulse.value = pulse;
    bodyUniforms.uFade.value = fadeIn * fadeOut * 0.95;
    aura.material.opacity = 0.05 * pulse * fadeIn * fadeOut;

    tailPivot.rotation.z = Math.sin(t * 4.4) * 0.2 + Math.sin(t * 2.0) * 0.07;
    for (let i = 0; i < fins.length; i++) {
      fins[i].pivot.rotation.x = fins[i].base + Math.sin(t * 3.6 + i * 1.9) * 0.16;
    }

    const eyePulse = 0.7 + 0.3 * Math.sin(t * 8.5);
    eyeMat.opacity = 0.75 * eyePulse;
    for (let i = 0; i < eyes.length; i++) {
      eyes[i].ring.scale.setScalar(0.9 + 0.25 * eyePulse);
      eyes[i].spark.material.opacity = 0.35 + 0.5 * eyePulse;
    }

    // Ribs travel tail-to-nose like the raster pass of a projector.
    const scan = (t * 0.34) % 1;
    ribMat.opacity = (0.18 + 0.18 * pulse) * fadeIn * fadeOut;
    for (let i = 0; i < ribs.length; i++) {
      const u = (scan + i / ribs.length) % 1;
      const r = bodyRadius(u);
      const rib = ribs[i];
      rib.position.set((u - 0.5) * BODY_LEN, bodyYOffset(u), 0);
      rib.scale.set(r * 0.8, r * 1.0, 1);
    }
    grooveMat.opacity = 0.42 * pulse;
    flankMat.opacity = 0.26 + 0.14 * pulse;
    mouthMat.opacity = 0.6 * pulse;
    plateMat.opacity = (0.24 + 0.12 * pulse) * fadeIn * fadeOut;
    flukeMat.opacity = (0.34 + 0.16 * pulse) * fadeIn * fadeOut;
    edgeMat.opacity = 0.62 * pulse;
    flukeEdgeMat.opacity = 0.72 * pulse;

    waterMat.uniforms.uTime.value = t;
    waterMat.uniforms.uPulse.value = 0.82 + 0.28 * pulse;
    halo.material.opacity = 0.03 + 0.028 * pulse;

    for (let i = 0; i < stageRings.length; i++) {
      const s = stageRings[i];
      const pr = pulse + Math.sin(t * 1.7 + s.phase) * 0.18;
      s.mat.opacity = s.base * pr;
      s.ring.scale.setScalar(WATER_R + 1.0 + i * 2.4 + Math.sin(t * 1.1 + s.phase) * 0.24);
    }
    beamMat.opacity = 0.04 + 0.03 * pulse + Math.sin(t * 2.3) * 0.012;

    updateSplash(splashes[0], tp);
    updateSplash(splashes[1], tp);
  }

  return { group, update };
}
