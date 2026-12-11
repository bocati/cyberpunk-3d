# AGENTS.md — operating brief for coding agents

> [!WARNING]
> **This is not a serious project.** It was built for fun in a very short amount of
> time, mostly by a swarm of DeepSeek V4.1 Flash agents. It is not production software:
> expect shortcuts, hard-coded set dressing, no test suite, no compatibility matrix and
> no maintenance. Keep the warning in the README and repo description.

Read this before changing anything. Then read the file(s) you are touching plus
`src/main.js`, `src/config.js` and `src/layout.js`. `ARCH.md` documents the original
module contract and visual direction; **the code is the source of truth** when docs drift.
This project favours a convincing night scene over physical or architectural correctness.

## What this is

A single-page, real-time cyberpunk street toy built with **Three.js 0.180 / Vite / vanilla
ES modules**. Everything — textures, fonts (system CJK), signs, people, rain, holograms —
is generated procedurally at runtime. There are no image, font, model or network assets.

- Scene: a rainy, neon-drenched Kabukichō dead-end street.
- View: first-person walk with WASD, mouse-look by holding the middle mouse button.
- Render: WebGL street rendered to a 0.75× nearest-filtered target, then a GLSL post
  upscale/grade; a separate raw WebGPU/WGSL raymarched SDF skyline behind it.
- Camera: head at (0, 1.9, 26) looking down −Z; the street is walkable from z≈48 (dead
  end behind spawn) to z≈−129.
- Public repo: https://github.com/bocati/cyberpunk-3d

## Quick start

```bash
npm install
npm run dev        # Vite dev, http://127.0.0.1:5173
npm run build      # production bundle in dist/
npm run preview    # preview (uses port 5173; stop dev first)
```

There is **no test, lint or typecheck script**. `npm run build` is the cheapest whole-repo
validation. For visual work, open the actual page in a WebGL-capable browser. During the
original swarm work, QA used Playwright-core with headless Chrome
(`--enable-unsafe-swiftshader --disable-gpu-sandbox`); Playwright is not a project
dependency and is not required by the app.

## Golden rules

1. **Do not turn this into a serious project.** Keep the warning. This is a visual toy.
2. **All content must be procedural.** No downloaded textures, fonts, models, network
   calls or runtime asset fetches. Use Canvas2D and `src/util/pixel.js`.
3. **Keep it deterministic.** Use the seeded `mulberry32()` RNG and fixed seeds. Do not
   use `Math.random()` for geometry or placement. Time-driven animation is fine.
4. **No per-frame allocations or texture uploads** in `update()`. Preallocate pools,
   reuse vectors/matrices/colors, cache materials and textures. This scene already has a
   large frame cost.
5. **Layers are a rendering contract:** layer 0 is visible and included in the wet-road
   planar reflection. Layer 1 is visible to the main camera but excluded from the mirror
   (use it only for airborne atmosphere that would look wrong reflected). Do not move
   solid/electrical content to layer 1 just to hide it.
6. **The road at y=0 belongs to `src/reflection.js`.** Never add a full opaque street
   plane at y≈0; it hides the real-time reflection. Sidewalk props sit at y≥0.18.
7. **One writer per file.** In a multi-agent session, give every file one owner and do
   not edit another agent's files. Integration owns `src/main.js` and `index.html`;
   shared contracts are `config.js`, `layout.js`, `util/pixel.js`, `reflection.js`,
   `post.js`, `cameraRig.js`, `lights.js`.
8. **No new dependencies unless unavoidable.** Keep `three` + `vite`. Do not commit
   `node_modules`, `dist/`, `shots/`, `.pi/`, `sourcelens.db*`, temporary `*.mjs` test
   harnesses or logs — they are gitignored.
9. **Everything electrical must visibly run.** Any new electronic device needs an
   emissive/basic material plus animation (pulse, flicker, scanline, blink, moving
   screen, cycling signal, etc.). The world is supposed to feel powered and alive.
10. **Verify the real surface.** A shader/visual change is not done until you load the
    page, look at it, and check the console. Do not assume a successful build means the
    scene looks right.

## Frame / rendering pipeline

`index.html` stacks three layers:

| Element | Role |
| --- | --- |
| `#backdrop` | WebGPU canvas running `src/shaders/backdrop.wgsl`; raymarched SDF skyline, haze, moon, stars. Falls back to CSS when WebGPU is unavailable. |
| `#scene` | WebGL canvas, transparent clear. Renders the Three.js world. |
| `#grade`, `#ui` | CSS vignette/scanlines and HUD. |

`src/main.js`:

1. Creates the WebGLRenderer (`alpha`, no antialias, pixel ratio 1, ACES tone mapping,
   sRGB output) and a perspective camera. `camera.layers.enable(1)`.
2. Builds `createCameraRig(camera)`, `createPost(renderer)` and `createLights()`.
3. Computes the internal target:
   `height = clamp(innerHeight * CONFIG.render.scale, 540, 1200)`,
   `width = min(2400, round(height * aspect / 2) * 2)`.
   At 2560×1440 this is **1920×1080**; at 1280×720 it is **960×540**.
4. Builds modules in this order: `reflection, backstreet, street, neon, billboards,
   people, weather, landmarks, rooftops, detail, clutter, props, credit, powerFx, skylife,
   whale`; adds each group to `world`.
5. Calls `reflection.excludeFromReflection(weather.atmosphere || weather.group)` — this
   is a layer-1 move. Rain/haze/steam/shafts do **not** mirror; puddle basins, impact
   splashes and droplets do.
6. Per frame: `rig.update`, then every module's `update(elapsed, ctx)`, then the backdrop,
   then `post.render(scene, camera, elapsed)`.
7. With `?debug`, exposes `window.__cyber` (`scene`, `camera`, `renderer`, `rig`, `post`,
   `reflection`, `lights`, and every scene module). No hook is allocated otherwise.

`createPost()` renders the world into a **NearestFilter** render target (HalfFloat when
the driver supports it, otherwise UInt8), then draws a fullscreen quad with custom bloom,
grain, scanlines, chromatic aberration, vignette, dithering, a light 5-tap sharpen and
nearest upscale. `setSize(w,h)` also resizes the output canvas; the HUD is DOM, so it
stays crisp. The reflection target is `RT_SCALE = 0.5` of the internal target with linear
filtering and a custom Fresnel/highlight-shoulder shader.

## World model

| Fact | Value |
| --- | --- |
| Up | +Y, ground at y=0, sidewalk top y=0.18 |
| Street axis | Z; spawn (0, 1.9, 26) looking toward −Z |
| Road | x ∈ [−7.5, 7.5]; sidewalks to x = ±12; facades at x = ±12 |
| Walkable bounds | x ∈ [−11.2, 11.2], z ∈ [−129, 48] |
| Far end | cross/end wall at z = −132 |
| Behind spawn | dead-end apartment block at z = 50, barricade/stop at z = 48 |
| Player eye | 1.9 m above local ground; curb height eased over x=7.5 |
| Collision | **bounds only** — no per-prop collision; do not imply solid props are blockers |
| Layout data | `src/layout.js` (buildings, billboards, sidewalk, anchors) |

Positions and rotations in modules must derive from `LAYOUT` or existing constants rather
than new magic numbers where possible. A default `PlaneGeometry` faces +Z; facades on the
right (`side:'R'`) use `rotation.y = −π/2`, left side `+π/2`.

## File map

| File | Responsibility |
| --- | --- |
| `src/main.js` | Entry point, renderer, target sizing, module wiring, frame loop, `?debug` hook. |
| `index.html` | Layout, canvases, boot screen, HUD, control hint, DeepSeek credit. |
| `src/config.js` | `CONFIG`: render target, camera spawn/FOV, look sensitivity/pitch, post defaults, fog. |
| `src/layout.js` | Deterministic street/building/billboard layout + facade helpers. |
| `src/cameraRig.js` | First-person walk rig, WASD/arrows, Shift sprint, damped velocity, curb eye height, head bob, middle-mouse look, bounds. |
| `src/post.js` | Low-res render target + GLSL grade/upscale/bloom/grain/scanline pass. |
| `src/reflection.js` | Real-time planar `Reflector` at 0.5×, custom wet-asphalt Fresnel shader, asphalt overlay, puddle/gutter mask, layer API. |
| `src/lights.js` | 16 animated point lamps, hemi/ambient/moon/fill; mains hum and neon sputter; `update(t,ctx)`. |
| `src/backdrop.js` | Raw WebGPU host, resize/pipeline/dispose; graceful `ok:false` fallback. |
| `src/shaders/backdrop.wgsl` | 409-line raymarched SDF skyline, sky, stars, moon, fog, beacons. |
| `src/util/pixel.js` | Palette, seeded RNG, Canvas helpers, CJK font, neon materials, glow sprites, value noise. |
| `src/scene/street.js` | Architecture, interiors, shopfronts, signals, facade textures, street props. |
| `src/scene/neon.js` | Layered signboards, kanji/Japanese signage, neon tubes, flicker, glow. |
| `src/scene/billboards.js` | Animated ad screens / boards, staggered Canvas redraws. |
| `src/scene/people.js` | Instanced voxel pedestrians, umbrellas, crossers, cats, drones. |
| `src/scene/weather.js` | Physically driven 3D rain, real ground/puddle impacts, splash pools, puddle basins, mist/steam/lightning/shafts. |
| `src/scene/landmarks.js` | Large hero gantry/neon sign and end-street landmarks. |
| `src/scene/rooftops.js` | Roof machinery, dishes, solar arrays, skybridge, cable spans, birds, holo totems. |
| `src/scene/detail.js` | Ground decals, graffiti, drains, static puddles, posters, road clutter. |
| `src/scene/clutter.js` | Dense instanced litter + one-off props (menus, gachapon, CRT pile, shrine, purikura, food counter). |
| `src/scene/props.js` | Bicycles, carts, vending machines, barriers, arcade cabinet, cleaning robot. |
| `src/scene/credit.js` | Scrolling LED DeepSeek marquee + vertical plaque. |
| `src/scene/powerfx.js` | Animated utility cabinets, CCTV beams, signals, fuse boxes, vending/arcade spill, neon strips, cable arcs + 3 local lights. |
| `src/scene/skylife.js` | Holo-koi overhead, airship ad board, searchlight beams, sky lanterns, air traffic. |
| `src/scene/whale.js` | Timed holographic whale breach, water disc, splash crowns/droplets. |
| `src/scene/backstreet.js` | Dead-end apartment block behind spawn + konbini/ramen/shutter/props. |

## Module contract

Every scene module exports `createX()` returning:

```js
{
  group,                                // THREE.Group added to world by main.js
  update(t, ctx) {},                    // seconds, { camera, dt, elapsed }
  ...extra                              // weather: atmosphere/getStats; backdrop: resize/ok
}
```

`update()` must be time-driven, deterministic and allocation-free. Do not schedule your
own rAF loops; main owns the loop. Use shared materials/geometries, instancing or merged
geometry for repeated props. Dispose anything you create if a module gains a dispose API.

Special APIs/exports:

- `createCameraRig(camera)` → `{ update(dt,t), isDragging(), getYaw(), getPitch(), getPosition(), dispose() }`.
  Walk 4.0 m/s, sprint 6.6 m/s, acceleration response 13/s. Head bob amplitude scales
  with speed (roughly 2.5 cm vertical at walk, up to 3 cm at sprint, with 4.5 mm lateral
  sway and 0.006 rad roll) and fades at rest. Bounds and eye-height logic live here; keep
  them consistent with `layout.js`.
- `createPost(renderer)` → `{ target, uniforms, setSize(w,h), render(scene,camera,time), getSize(), dispose }`.
- `createReflection({width,height})` → `{ group, excludeFromReflection(root), resize(w,h), dispose }`.
- `createWeather()` → `{ group, atmosphere, update, getStats }`; also imports/exports
  `PUDDLE_BASINS` (38 deterministic shallow basins). `atmosphere` holds airborne effects.
- `createBackdrop(canvas)` → `{ ok, update(time,yaw,pitch), resize(), dispose() }`.
  `ok` can be false; main then adds `.no-gpu` and relies on CSS.
- `createLights()` → `{ group, update(t,ctx) }`.

## Feature facts and invariants

**Movement / camera.** Middle-button drag yaws/pitches; yaw is unbounded (360°+), pitch is
clamped to ±1.53 rad (~88°). Left/right mouse buttons are ignored. Eye height follows
road/sidewalk and the head bob only fades in while moving. Movement is camera-yaw-relative;
pitch does not tilt the walk direction. Keys clear on blur; WASD/arrows only.

**Resolution / look.** `CONFIG.render.scale = 0.75`, min 540, max 1200 lines, max 2400 wide.
The internal image is intentionally chunky/pixel-art; do not remove the NearestFilter
upscale. Post defaults are `bloom .9, radius 7.6, threshold .46, grain .024, scanline .018,
aberration .00055, vignette .38, exposure 1.5, sharpen .08`. Tune these in `config.js`.
`post.js` normalises `bloomRadius` by target height and uses output-space scanlines to
avoid moiré at 1.333× non-integer upscale.

**Reflections.** `reflection.js` intentionally does **not** mirror the whole road. It
renders at 0.5×, uses a custom Fresnel/grazing tint with a highlight shoulder, a dark
rough asphalt overlay and mirror holes only for 12 irregular puddles, gutter channels,
wheel ruts, manholes and damp patches. Keep it restrained but visible. Airborne
`weather.atmosphere` is excluded via layer 1. Most of `skylife` is layer 1, except the
holo-koi, airship and whale which stay layer 0 to mirror.

**Rain.** `weather.js` simulates **1500** drops with real x/y/z and per-drop speed/wind.
A drop recycles only in its local ground-contact branch: road y=0, sidewalk y=0.18, or
the exact puddle water level. Each contact writes a splash event into a **360**-slot
instanced pool and up to **1800** ballistic droplets. Splash POOL recycling is capped.
Puddles are 38 deterministic shallow 3D basins with caustic/ripple shaders and raised
lips, not random flat splash decals. Do not reintroduce independent random splash timers.
`getStats()` reports drops, splash pool, droplets, puddles and active counts for QA.

**Dead end behind spawn.** `backstreet.js` owns z≈26–50: a 30 m-wide five-storey block at
z=50, konbini, ramen counter, tiled entrance, shuttered shop, lit window atlas, laundry,
fire escape, roof hardware, washers, shrine, vending, barriers. The player stops at z=48.
Its side facades and objects are layer 0 and should mirror on wet pavement.

**Whale.** `whale.js`: `CYCLE=6.0`, `ACTIVE=3.0`, `START_OFFSET=3.0`; phase is
`(t + START_OFFSET) % CYCLE`, so the first breach begins ~3 s after load, then 3 s on /
3 s off. While inactive, `group.visible=false` and nothing (including splash) renders.
Water pool center **`(0, 24, -33)`**, radius 9; body 21 m; breach apex above the gantry.
Both emergence and dive splash use 3D droplets/crowns/rings. Keep it out of the holo-koi
and airship airspace.

**Electricity.** Every electronic fixture must animate. `lights.js` animates the practicals
and broad rig. `powerfx.js` adds animated utility boxes, CCTV, signals, fuse boxes,
vending/arcade glow and cable arcs; `street.js`, `detail.js`, `props.js` also animate
their signals, vending, LEDs and robot. When adding an electronic prop: make it visibly
lit, give it a deterministic animation phase, and watch the extra draw calls.

**Credit.** `credit.js` places a double-sided scrolling LED marquee at
`(9.6, 4.7, 5.5)` (5.0×1.3 m) with a procedural DeepSeek mark and
`Generated by Deepseek V4.1 Flash`, plus a vertical plaque at `(-11.84, 4.55, -18.5)`.
The scroll is a single Canvas texture moved by `texture.offset.x`; do not redraw/upload it
per frame. The HUD also has a small `BUILT BY DEEPSEEK V4.1 FLASH` credit.

**World density.** The scene is deliberately cluttered. `detail`, `clutter`, `props`,
`street`, `neon`, `rooftops`, `backstreet` and `powerfx` overlap in responsibility. Before
adding more, read them and complement rather than duplicating. Do not block the centre
walk lane with new props unless intentionally traversable decoration.

## How to add a module safely

1. Create `src/scene/<name>.js`; import only `three` and `../util/pixel.js` / `../layout.js`.
2. Export `createX()` using the contract above; build all geometry/textures once.
3. Put solid/electronic content on layer **0**. If something is purely airborne and must
   not reflect, set layer 1 deliberately and document it.
4. Wire it in `main.js`: import, declare state, instantiate in `build()`, add `.group` to
   `world.add`, call `.update(elapsed, ctx)`, and include it in `window.__cyber`.
5. Do **not** add a full road plane. Keep props on sidewalks or use reflection-compatible
   meshes. Use `LAYOUT` coordinates.
6. Verify build + live page, then add a one-line entry to this file / README module lists.

## Verification checklist

- `npm run build` succeeds (32 modules; only the large-chunk warning is expected).
- Load `http://127.0.0.1:5173/?debug` at 1440p: boot fades, no console/page errors,
  `post.getSize()` returns `[1920, 1080]` (or `[960,540]` at 720p), all modules exist in
  `window.__cyber`.
- Controls: WASD moves relative to view; A/D strafe; Shift sprints; head bob fades at
  rest; middle drag looks; pitch clamps; mousewheel/middle autoscroll does not break.
- Bounds: cannot pass x ±11.2, z −129, or the dead-end z=48.
- Reflections: dark diffuse wet asphalt with local puddle reflections and mirrored signs;
  no whole-road mirror, no occlusion/z-fighting from `weather.atmosphere`.
- Whale: sample `window.__cyber.whale.group.visible` for 12 s → roughly 3 s hidden,
  3 s visible, repeat. Invisible frames must contain no water/splash.
- Rain: `window.__cyber.weather.getStats()` reports the configured pools; low-angle
  screenshots show impact-triggered crowns/ripples near y=0/0.18 and inside basins.
- Electronics and billboards animate; credit ticker scrolls. Compare two screenshots
  ~1 s apart if in doubt.
- Full 360° turn and the dead-end view, not just spawn. HUD hint and credit must be visible.
- No persistent console errors. WebGPU may legitimately be unavailable in a headless
  browser (`backdrop.ok === false`); the CSS fallback must still look intentional.

## Known constraints / risks

- **No test suite.** Browser inspection is manual. Keep your test harnesses out of git.
- **Heavy frame:** the integrated scene was measured at ~447k triangles and ~997 draw
  calls (including the planar pass), with no shadows. The reflection pass renders layer 0
  twice. A software rasteriser is ~1–20 fps depending on resolution; hardware 60 fps was
  not verified in this environment. Do not add hundreds of draw calls or point lights
  casually. Avoid silently lowering fidelity to make a bad machine pass; the brief is
  high fidelity first.
- **22 point lights** total (16 animated street lamps in `lights.js`, 3 backstreet
  shopfront fills, 3 arcade-screen spill lights in `powerfx.js`), no shadow maps.
- **No per-prop collision.** Movement is clamped to street bounds; the player can walk
  through bikes/barriers/crowds. This is intentional scope, not a regression.
- **WebGPU is optional** only for the raymarched backdrop; the core scene is WebGL2.
  WebGPU canvas text/compositing remains an area of browser variance.
- **Doc drift:** README/ARCH historically list the whale pool at y=17 and comments may say
  1400 rain drops. The code currently uses **y=24** and **1500** drops;
  `CONFIG.fx.rainCount` (950) is unused. Trust code and update docs when you touch them.
- `shots/` contains local QA evidence and is gitignored; a fresh clone has no screenshots.
- `package.json` is intentionally `private: true` to prevent accidental npm publishing.
- There is no license file. Do not add or imply one without the owner's decision.

## Provenance

Built and iterated by a swarm of agents (DeepSeek V4.1 Flash) in one session: initial
street build, first-person rig and head bob, render-resolution lift, dead-end backstreet,
clutter, electrical pass, realistic wet reflection, physical 3D rain/puddles, timed whale
hologram, DeepSeek credit ticker, integration and QA. Published as a just-for-fun public
GitHub project. Keep the jokes, the neon and the warning intact.
