import * as THREE from 'three';
import { CONFIG } from './config.js';
import { createCameraRig } from './cameraRig.js';
import { createPost } from './post.js';
import { createReflection } from './reflection.js';
import { createLights } from './lights.js';
import { createStreet } from './scene/street.js';
import { createNeon } from './scene/neon.js';
import { createBillboards } from './scene/billboards.js';
import { createPeople } from './scene/people.js';
import { createWeather } from './scene/weather.js';
import { createLandmarks } from './scene/landmarks.js';
import { createRooftops } from './scene/rooftops.js';
import { createDetail } from './scene/detail.js';
import { createProps } from './scene/props.js';
import { createSkyLife } from './scene/skylife.js';
import { createBackstreet } from './scene/backstreet.js';
import { createWhale } from './scene/whale.js';
import { createClutter } from './scene/clutter.js';
import { createCredit } from './scene/credit.js';
import { createPowerFx } from './scene/powerfx.js';
import { createBackdrop } from './backdrop.js';

const sceneCanvas = document.getElementById('scene');
const backdropCanvas = document.getElementById('backdrop');
const bootEl = document.getElementById('boot');
const statusEl = document.getElementById('status');

const renderer = new THREE.WebGLRenderer({
  canvas: sceneCanvas,
  antialias: false,
  alpha: true,
  premultipliedAlpha: false,
  powerPreference: 'high-performance',
  stencil: false,
});
renderer.setPixelRatio(1);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = CONFIG.post.exposure;
renderer.autoClear = true;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(CONFIG.fx.fogColor, 0.0062);

const camera = new THREE.PerspectiveCamera(
  CONFIG.camera.fov,
  window.innerWidth / window.innerHeight,
  CONFIG.camera.near,
  CONFIG.camera.far
);
camera.position.set(...CONFIG.camera.position);
camera.rotation.order = 'YXZ';
// Layer 1 = atmosphere excluded from the planar reflection, still visible live.
camera.layers.enable(1);

const rig = createCameraRig(camera);

const post = createPost(renderer);
const world = new THREE.Group();
scene.add(world);

const lights = createLights();
world.add(lights.group);

let reflection, backstreet, street, neon, billboards, people, weather, landmarks, rooftops, detail, clutter, props, credit, powerFx, skylife, whale;
const reflectionSize = () => {
  const [w, h] = computeInternal();
  return { width: w, height: h };
};

function internalAspect() {
  return window.innerWidth / Math.max(1, window.innerHeight);
}

function computeInternal() {
  const R = CONFIG.render;
  const rawH = Math.round(window.innerHeight * R.scale);
  const h = Math.max(R.minHeight, Math.min(R.maxHeight, rawH));
  const w = Math.min(R.maxWidth, Math.round(h * internalAspect() / 2) * 2);
  return [Math.max(2, w), Math.max(2, h)];
}

function build() {
  reflection = createReflection(reflectionSize());
  world.add(reflection.group);

  backstreet = createBackstreet();
  street = createStreet();
  neon = createNeon();
  billboards = createBillboards();
  people = createPeople();
  weather = createWeather();
  landmarks = createLandmarks();
  rooftops = createRooftops();
  detail = createDetail();
  clutter = createClutter();
  props = createProps();
  credit = createCredit();
  powerFx = createPowerFx();
  skylife = createSkyLife();
  whale = createWhale();

  world.add(
    backstreet.group,
    street.group,
    neon.group,
    billboards.group,
    people.group,
    weather.group,
    landmarks.group,
    rooftops.group,
    detail.group,
    clutter.group,
    props.group,
    credit.group,
    powerFx.group,
    skylife.group,
    whale.group
  );
  // Exclude only the airborne atmosphere (rain/haze/shafts/steam/clouds) from the
  // planar pass; puddle basins and impact splashes are welcome in the mirror.
  reflection.excludeFromReflection(weather.atmosphere || weather.group);
}

function resize() {
  const [w, h] = computeInternal();
  post.setSize(w, h);
  camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera.updateProjectionMatrix();
  if (reflection) reflection.resize(w, h);
  if (backdrop && backdrop.ok) backdrop.resize();
}

let backdrop;
try {
  backdrop = createBackdrop(backdropCanvas);
} catch (err) {
  console.warn('[backdrop] disabled:', err);
  backdrop = { ok: false, update() {}, resize() {}, dispose() {} };
}
if (!backdrop || !backdrop.ok) {
  backdropCanvas.classList.add('no-gpu');
}

build();
resize();

window.addEventListener('resize', resize);

// Space between the 300px scene target and the browser for the pixel-art upscale comes
// from the post quad sampling a NearestFilter target, so all UI stays crisp.
const clock = new THREE.Clock();
let elapsed = 0;
let frames = 0;
let fpsAccum = 0;
let firstFrame = true;

// Reused every frame so the update path allocates nothing.
const frameCtx = { camera, dt: 0, elapsed: 0 };

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  frames++;
  fpsAccum += dt;

  rig.update(dt, elapsed);
  const ctx = frameCtx;
  ctx.dt = dt;
  ctx.elapsed = elapsed;

  backstreet.update(elapsed, ctx);
  lights.update(elapsed, ctx);
  street.update(elapsed, ctx);
  neon.update(elapsed, ctx);
  billboards.update(elapsed, ctx);
  people.update(elapsed, ctx);
  weather.update(elapsed, ctx);
  landmarks.update(elapsed, ctx);
  rooftops.update(elapsed, ctx);
  detail.update(elapsed, ctx);
  clutter.update(elapsed, ctx);
  props.update(elapsed, ctx);
  credit.update(elapsed, ctx);
  powerFx.update(elapsed, ctx);
  skylife.update(elapsed, ctx);
  whale.update(elapsed, ctx);
  if (backdrop && backdrop.ok) backdrop.update(elapsed, rig.getYaw(), rig.getPitch());

  post.render(scene, camera, elapsed);

  if (firstFrame) {
    firstFrame = false;
    requestAnimationFrame(() => bootEl.classList.add('done'));
  }

  if (fpsAccum > 0.62) {
    const fps = Math.round(frames / fpsAccum);
    if (statusEl) statusEl.textContent = `/// ${String(fps).padStart(2, ' ')} FPS · LIVE FEED ///`;
    frames = 0;
    fpsAccum = 0;
  }
}

renderer.setAnimationLoop(frame);

// Keep the first paint from exposing an empty frame.
requestAnimationFrame(() => bootEl.classList.add('done'));

// Opt-in inspection hook for QA (?debug); never allocated otherwise.
if (new URLSearchParams(window.location.search).has('debug')) {
  window.__cyber = { scene, camera, renderer, rig, post, reflection, lights, backstreet, street, neon, billboards, people, weather, landmarks, rooftops, detail, clutter, props, credit, powerFx, skylife, whale, backdrop };
}
