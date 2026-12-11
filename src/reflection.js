import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { LAYOUT } from './layout.js';
import { makeCanvas, canvasTexture, mulberry32 } from './util/pixel.js';

// Real-time planar reflection. Wet asphalt is mostly a diffuse scatterer, so the
// mirrored pass is rendered at half resolution, tinted down, and then mostly
// covered by a near-opaque asphalt layer. Mirror-like reading is confined to
// irregular puddles, curb gutters and thin wheel-rut streaks.
const RT_SCALE = 0.5;

// Reflector shader with a cheap Fresnel-style grazing attenuation: reflections are
// faint right under the camera and strengthen with distance down the street. A
// gentle highlight shoulder keeps neon from blowing out in the mirror.
const WetAsphaltReflectorShader = {
  name: 'WetAsphaltReflector',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
  },
  vertexShader: /* glsl */`
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorld;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    varying vec4 vUv;
    varying vec3 vWorld;
    #include <logdepthbuf_pars_fragment>
    void main() {
      #include <logdepthbuf_fragment>
      vec4 base = texture2DProj(tDiffuse, vUv);
      float dist = distance(cameraPosition, vWorld);
      float grazing = smoothstep(3.0, 70.0, dist);
      float fresnel = mix(0.72, 1.0, grazing);
      vec3 refl = base.rgb * color * fresnel;
      // soft shoulder: tame blown-out neon in the reflection without crushing it
      refl = refl / (1.0 + refl * 0.18);
      gl_FragColor = vec4(refl, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export function createReflection({ width = 512, height = 288 }) {
  const group = new THREE.Group();

  const minX = LAYOUT.road.minX;
  const maxX = LAYOUT.road.maxX;
  const zStart = LAYOUT.road.zStart;
  const zEnd = LAYOUT.road.zEnd;
  const roadW = maxX - minX;
  const roadL = zStart - zEnd;
  const zCenter = (zStart + zEnd) / 2;

  const rtWidth = Math.max(2, Math.round(width * RT_SCALE));
  const rtHeight = Math.max(2, Math.round(height * RT_SCALE));

  const reflector = new Reflector(new THREE.PlaneGeometry(roadW, roadL), {
    textureWidth: rtWidth,
    textureHeight: rtHeight,
    clipBias: 0.004,
    color: 0xc9d6e6,
    multisample: 0,
    shader: WetAsphaltReflectorShader,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.set((minX + maxX) / 2, 0.0, zCenter);
  reflector.renderOrder = 0;
  // The reflection RT is already tone-mapped by its scene pass; skip a second ACES.
  reflector.material.toneMapped = false;
  // Layer 1 holds atmosphere (rain, dust, steam) that would read wrong mirrored.
  reflector.camera.layers.disable(1);
  group.add(reflector);

  // --- wet asphalt overlay -------------------------------------------------
  const W = 256;
  const H = 2048;
  const { canvas, ctx } = makeCanvas(W, H);
  const rand = mulberry32(20990);
  const pxPerMeterX = W / roadW;
  const pxPerMeterZ = H / roadL;
  const xToPx = (x) => (x - minX) * pxPerMeterX;
  const zToPx = (z) => (zStart - z) * pxPerMeterZ;

  // Dark, rough aggregate base. Alpha ~0.70-0.77 leaves a soft sheen of the mirror on
  // ordinary pavement; puddles erase it below. A trace emissive keeps the near road
  // reading as wet asphalt under skyglow instead of a black void.
  const img = ctx.createImageData(W, H);
  const px = img.data;
  for (let y = 0; y < H; y++) {
    const course = Math.sin(y * 0.03) * 2.4 + Math.sin(y * 0.0071 + 1.3) * 1.6;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const grain = rand();
      const patch = Math.sin(x * 0.055 + Math.sin(y * 0.0075) * 2.8) * 3.2 + course;
      const v = Math.max(1, 7 + grain * grain * 17 + patch);
      px[i] = v * 0.62;
      px[i + 1] = v * 0.75;
      px[i + 2] = v + 5;
      px[i + 3] = 179 + grain * 18;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Soft irregular blob carved out of the asphalt alpha: overlapping lobes make the
  // puddle edge ragged instead of a clean ellipse.
  const wetBlob = (cx, cy, rx, ry, strength) => {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    const lobes = 3 + Math.floor(rand() * 3);
    for (let l = 0; l < lobes; l++) {
      const ox = (rand() - 0.5) * rx * 0.85;
      const oy = (rand() - 0.5) * ry * 0.55;
      ctx.save();
      ctx.translate(cx + ox, cy + oy);
      ctx.scale(rx * (0.55 + rand() * 0.5), ry * (0.5 + rand() * 0.45));
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      grad.addColorStop(0, `rgba(0,0,0,${strength})`);
      grad.addColorStop(0.6, `rgba(0,0,0,${strength * 0.75})`);
      grad.addColorStop(0.88, `rgba(0,0,0,${strength * 0.24})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  };

  // Localized puddles along the view (world x, world z, radius x, radius z, strength).
  const puddles = [
    [-2.6, 20, 1.6, 4.2, 0.86],
    [3.0, 10, 1.9, 5.0, 0.9],
    [-4.7, -2, 1.3, 3.6, 0.84],
    [0.8, -13, 2.1, 6.2, 0.9],
    [-3.4, -27, 1.5, 4.0, 0.86],
    [4.8, -39, 1.7, 5.4, 0.88],
    [-1.0, -54, 2.2, 7.0, 0.9],
    [+3.6, -70, 1.5, 4.2, 0.86],
    [-4.9, -86, 1.3, 6.0, 0.86],
    [1.2, -101, 2.0, 5.6, 0.9],
    [-2.2, -117, 1.6, 4.6, 0.88],
    [4.2, -128, 1.2, 3.2, 0.84],
  ];
  for (const [x, z, rx, rz, s] of puddles) {
    wetBlob(xToPx(x), zToPx(z), rx * pxPerMeterX, rz * pxPerMeterZ, s);
  }

  // Curb gutters: long, thin water channels hugging both edges of the road.
  for (let i = 0; i < 10; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const z = 48 - i * 18 - rand() * 6;
    const edgeX = side < 0 ? minX + 0.55 : maxX - 0.55;
    wetBlob(
      xToPx(edgeX + (rand() - 0.5) * 0.3),
      zToPx(z),
      (0.34 + rand() * 0.34) * pxPerMeterX,
      (5 + rand() * 8) * pxPerMeterZ,
      0.82
    );
  }

  // Thin wet streaks in the wheel ruts: narrow, broken mirror lines.
  const ruts = [-4.6, -3.1, 2.9, 4.5];
  for (const rut of ruts) {
    for (let i = 0; i < 5; i++) {
      const z = 34 - i * 33 - rand() * 12;
      wetBlob(
        xToPx(rut + (rand() - 0.5) * 0.3),
        zToPx(z),
        (0.16 + rand() * 0.23) * pxPerMeterX,
        (1.6 + rand() * 4.2) * pxPerMeterZ,
        0.3 + rand() * 0.22
      );
    }
  }

  // Broad damp sheen: barely erodes the alpha, just breaks up the flat tar.
  for (let i = 0; i < 14; i++) {
    const x = minX + 1 + rand() * (roadW - 2);
    const z = zStart - rand() * roadL;
    wetBlob(
      xToPx(x),
      zToPx(z),
      (1.2 + rand() * 2.0) * pxPerMeterX,
      (3 + rand() * 6) * pxPerMeterZ,
      0.1 + rand() * 0.09
    );
  }

  // Wet rims around the manholes.
  const manholes = [[2.4, 8], [-3.6, -16], [1.0, -52], [-2.8, -76], [3.2, -104]];
  for (const [mx, mz] of manholes) {
    wetBlob(xToPx(mx), zToPx(mz), 0.5 * pxPerMeterX, 0.55 * pxPerMeterZ, 0.38);
  }

  // Oily rainbow streaks, kept faint and cool so they read as grime, not paint.
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 22; i++) {
    ctx.globalAlpha = 0.035 + rand() * 0.05;
    ctx.fillStyle = ['#172f40', '#3a1533', '#0d2f2a', '#1d1b3a'][Math.floor(rand() * 4)];
    ctx.fillRect(rand() * W, rand() * H, 2 + rand() * 10, 20 + rand() * 80);
  }
  ctx.restore();

  // Lane markings and a crosswalk, muted and slightly reflective (wet paint).
  // Plane local Y maps to world Z (flipped by rotation).
  ctx.fillStyle = 'rgba(180,172,142,0.36)';
  for (let z = zStart - 4; z > zEnd; z -= 16) {
    ctx.fillRect(W / 2 - 2, zToPx(z), 4, pxPerMeterZ * 7);
  }
  ctx.fillStyle = 'rgba(186,198,212,0.24)';
  ctx.fillRect(W * 0.26, 0, 2, H);
  ctx.fillRect(W * 0.74, 0, 2, H);
  const cwY = zToPx(-87);
  ctx.fillStyle = 'rgba(205,215,228,0.3)';
  for (let i = 0; i < 9; i++) {
    ctx.fillRect(18 + i * 27, cwY, 18, pxPerMeterZ * 5.6);
  }

  // Manholes / grates.
  ctx.fillStyle = 'rgba(3,5,8,0.72)';
  for (const [mx, mz] of manholes) {
    ctx.beginPath();
    ctx.ellipse(xToPx(mx), zToPx(mz), 0.58 * pxPerMeterX, 0.58 * pxPerMeterZ, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const asphaltTex = canvasTexture(canvas, { repeatX: 1, repeatY: 1 });
  asphaltTex.wrapS = THREE.ClampToEdgeWrapping;
  asphaltTex.wrapT = THREE.ClampToEdgeWrapping;

  const overlay = new THREE.Mesh(
    new THREE.PlaneGeometry(roadW, roadL),
    new THREE.MeshStandardMaterial({
      map: asphaltTex,
      color: 0x9aa6ba,
      roughness: 0.8,
      metalness: 0.06,
      emissive: 0x0c1523,
      emissiveIntensity: 1.0,
      transparent: true,
      depthWrite: false,
    })
  );
  overlay.rotation.x = -Math.PI / 2;
  // Sits just above the mirror but below street paint (y = 0.013) and manholes.
  overlay.position.set((minX + maxX) / 2, 0.01, zCenter);
  overlay.renderOrder = 1;
  group.add(overlay);

  return {
    group,
    // Excludes an object tree from the planar reflection only (main camera still sees it).
    excludeFromReflection(root) {
      root.traverse((o) => o.layers.set(1));
    },
    resize(w, h) {
      const rt = reflector.getRenderTarget();
      if (rt) {
        rt.setSize(
          Math.max(2, Math.round(w * RT_SCALE)),
          Math.max(2, Math.round(h * RT_SCALE))
        );
      }
    },
    dispose() {
      reflector.dispose();
      asphaltTex.dispose();
      overlay.geometry.dispose();
      overlay.material.dispose();
    },
  };
}
