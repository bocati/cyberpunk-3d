# NEO-KABUKICHŌ 2099 — module contracts

Read this before writing code. The project is a single-page Three.js scene: a first-person
walk rig on a rainy, neon-drenched cyberpunk dead-end street. The 3D scene is rendered at
`CONFIG.render.scale` (0.75 of the viewport, clamped to 540–1200 lines) and upscaled with
nearest-neighbour sampling, so build for **silhouette, contrast and glowing colour**,
not micro-detail.

## Stack / rules

- `three@0.180.0`, Vite, plain ES modules. Import with `import * as THREE from 'three'`.
- No network assets, no external fonts, no image files. All textures are drawn with
  Canvas2D at runtime.
- Japanese text is allowed and desired; use `jpFont()` from `src/util/pixel.js`
  (system CJK fonts such as Yu Gothic / MS Gothic).
- Target 60fps: no allocation or texture uploads inside `update()`. Share geometries and
  materials. Keep each module under roughly 150 draw calls.
- All animation is time-driven and deterministic (seeded); looks good from the walkable street.
- Ground plane at y=0 is owned by `src/reflection.js`. Do not add a full-street plane at
  y≈0 — it would hide the real-time reflection. Sidewalks (y≥0.12), curbs, kerbs, grates,
  puddle detail sprites are yours to add.
- Never modify files you do not own. `index.html` and `src/main.js` are the entry points
  owned by the integrator; `config.js`, `layout.js`, `util/pixel.js`, `reflection.js`,
  `post.js` and `cameraRig.js` are shared contracts. Scene modules only own their own file.

## Shared files

`src/layout.js`
```js
LAYOUT = {
  road: { minX:-7.5, maxX:7.5, zStart:56, zEnd:-132 },
  sidewalk: { inner:7.5, outer:12, height:0.18 },
  facadeX: 12,
  endWall: { z:-132, height:58, width:90 },
  buildings: [{ id, side:'L'|'R', z, w, d, h, tint, shop:{glow} }],
  billboards: [{ id, pos:[x,y,z], rotY, w, h, kind }],
}
facadeX(side), buildingCenterX(b), facadeRotY(side)
```
A facade plane facing the street on the right side (side 'R') is at x=+12 with
`rotation.y = -PI/2`; left at x=-12 with `+PI/2`. A default `PlaneGeometry` faces +Z.
Buildings on a side are ordered by decreasing z. Street runs from z=+56 down to z=-132.

`src/config.js`: `CONFIG.render` (internal render scale: 0.75, minHeight 540, maxHeight
1200, maxWidth 2400), camera spawn, look and post values. `look.pitchClamp` limits
vertical look; yaw is intentionally unbounded for full 360° rotation. The camera starts at
(0, 1.9, 26) looking down the street (-z).

`src/cameraRig.js`: first-person rig. WASD/arrows walk relative to yaw with damped
acceleration, Shift sprints, eye height follows the curb and a speed-scaled head bob fades
in while moving. Middle-mouse drag looks around. Walk limits: x ±11.2, z ∈ [-129, 48].
Exports `update(dt, t)`, `isDragging()`, `getYaw()`, `getPitch()`, `getPosition()`.

`src/util/pixel.js` exports:
`PALETTE` (night, asphalt, concrete, cyan, magenta, violet, amber, lime, red, white, paper),
`mulberry32(seed)`, `makeCanvas(w,h) -> {canvas, ctx}`, `canvasTexture(canvas, {repeatX, repeatY})`,
`jpFont(size, weight)`, `drawVerticalText(ctx, text, x, y, size, gap)`,
`neonGlowTexture(color, size)`, `glowSprite(color, scale, opacity)`,
`neonMaterial(mapOrColor, intensity)`, `emissiveStandard(color, intensity)`, `valueNoise2D(seed)`.

Colour style: deep blue-black night, cyan #22e6ff, magenta #ff2e88, violet #8d4bff,
amber #ffb43d, lime #7dffb0. Wet asphalt reflects everything. High contrast, grain, haze.

## Module signatures (must match exactly)

Each `src/scene/<name>.js`:
```js
export function createX() {
  const group = new THREE.Group();
  // build
  return {
    group,
    update(t /* seconds */, ctx /* optional { camera, dt } */) {},
  };
}
```

- `createBackstreet()` — `src/scene/backstreet.js`. Dead-end wall behind spawn (z=50, walk
  limit z=48): konbini, tiled entrance, ramen counter, apartments, laundry, steam.
- `createStreet()` — `src/scene/street.js`. Architecture, shopfront interiors, props.
- `createNeon()` — `src/scene/neon.js`. Neon signboards, kanji signage, glow, flicker.
- `createBillboards()` — `src/scene/billboards.js`. Animated ad screens.
- `createPeople()` — `src/scene/people.js`. Pedestrians + umbrellas + drones.
- `createWeather()` — `src/scene/weather.js`. Real 3D rain with ground/puddle impacts:
  38 shallow 3D puddle basins with caustics, instanced splash crowns/rings/droplets,
  mist, steam, lightning, neon shafts. Exposes `group`, `atmosphere` (airborne-only
  subgroup), `update`, `getStats()` and exports `PUDDLE_BASINS`.
- `createRooftops()` — `src/scene/rooftops.js`. Roof hardware, skybridge, cable spans, aerial birds, holo totems.
- `createDetail()` — `src/scene/detail.js`. Ground litter, decals, graffiti, puddles, road marks, drains.
- `createClutter()` — `src/scene/clutter.js`. Dense instanced litter and one-off props
  (menu boards, capsule-toy machine, CRT pile, shrine, crate stack), merged by material.
- `createCredit()` — `src/scene/credit.js`. Scrolling LED marquee on a right-side
  shopfront plus a small vertical plaque (single-period texture offset scroll).
- `createPowerFx()` — `src/scene/powerfx.js`. Animated utility LEDs, CCTV sweeps,
  traffic signals, fuse boxes, arcade spill, neon edge strips, cable arcs; adds three
  cyan point lights for shop spill. Layer 0.
- `createWhale()` — `src/scene/whale.js`. Holographic whale breaching from a floating
  sky-pool at (0, 17, -33), 21 m long, 3 s on / 3 s off (`CYCLE` 6, `START_OFFSET` 3).
  Layer 0 so the planar mirror catches it.
- `createProps()` — `src/scene/props.js`. Bicycles, yatai carts, crates, trees, barriers, arcade cabinet, cleaning robot.
- `createSkyLife()` — `src/scene/skylife.js`. Overhead holo-koi, airship ad board, searchlights, sky lanterns.
- `createLights()` — `src/lights.js`. Returns `{ group, update(t, ctx) }`; the rig,
  hemi/ambient/moon/fill intensities and mains hum/flicker are animated in `update`.
- `createBackdrop(canvas)` — `src/backdrop.js` + `src/shaders/backdrop.wgsl`. Raw WebGPU
  raymarched SDF skyline/atmosphere on its own canvas behind the WebGL canvas.
  Returns `{ update(time, yaw, pitch), resize(), dispose(), ok }`; must no-op gracefully
  when WebGPU is unavailable.

`src/main.js` builds every module in a fixed z-order (reflection, backstreet, street,
neon, billboards, people, weather, landmarks, rooftops, detail, clutter, props, credit,
powerFx, skylife, whale), calls `update(elapsed, { camera, dt, elapsed })` on each every
frame, and excludes only `weather.atmosphere` from the planar reflection (layer 1) so
ground puddles and impact splashes still mirror. `?debug` exposes `window.__cyber` with
every module instance.

## Visual direction

Tokyo-at-night, Blade-Runner-by-way-of-8-bit: towering narrow buildings, layered
signage at every height, crowded shopfronts (ramen, karaoke, pachinko, konbini, host
clubs, electronics, love hotels), wet street with real reflections, raised crossing
signals, tangled cables, AC units, vending machines, steam, rain, umbrellas, giant
screens, kanji + katakana + latin type. Everything glows but the night stays deep.
