# NEO-KABUKICHŌ 2099

> [!WARNING]
> **This is not a serious project, and it is not intended to be taken seriously.**
> It was built purely for fun in a very short amount of time, mostly by AI agents.
> Do not expect production quality, stability, security, maintenance, or support.
> Please do not deploy this to anything important. Use it, read it, or break it at
> your own risk — it exists to look cool for a moment.

A single-page, real-time cyberpunk street scene. Walk a rainy dead-end Kabukichō block
with WASD and look around with the middle mouse button. Everything (textures, signage,
people, weather) is generated procedurally at runtime — no assets, no network.

## Run

```bash
npm install
npm run dev
```

Open the printed URL (default `http://127.0.0.1:5173`). For a production bundle:

```bash
npm run build
npm run preview
```

## Controls

- **WASD / arrow keys** — walk the street. Movement is relative to the current view
  yaw; the eye height follows the curb and a subtle head bob fades in while moving.
  The street is walkable from z=48 (the dead-end block behind spawn) to z=-129.
- **Shift** — sprint (6.6 m/s instead of 4.0 m/s).
- **Hold middle mouse + drag** — look around (yaw / pitch). Dragging right looks right,
  dragging down looks down. Yaw is unbounded (full 360° and beyond, no seam) and pitch
  reaches ±88° so you can inspect the pavement, rooftops and sky.
- Left/right mouse buttons are ignored.

## Rendering

| Layer | Tech | Notes |
| --- | --- | --- |
| Backdrop | **Raw WebGPU / WGSL** | Full-screen raymarched SDF city skyline, volumetric neon haze, moon and stars. Follows camera yaw/pitch; falls back to a CSS gradient when WebGPU is unavailable. |
| 3D street | Three.js + WebGL | Render target at `CONFIG.render.scale` = 0.75 of the CSS viewport (1080 lines at 1440p), clamped to 540–1200 lines tall and 2400 px wide, upscaled with nearest sampling. Crisp enough to read signage while keeping a chunky pixel-art silhouette. Buildings, shopfronts, signs, voxel pedestrians, rain, drones. |
| Reflections | Custom planar pass | Reduced-res wet-asphalt reflection with a Fresnel falloff. The airborne atmosphere (`weather.atmosphere`) is excluded; ground puddles and impact splashes are mirrored. |
| Post | GLSL pixel shader | Nearest upscale, threshold bloom, film grain, scanlines, chromatic aberration, vignette, tone mapping and dithering. |

Heavy content lives in `src/scene/` (`backstreet`, `street`, `neon`, `billboards`,
`people`, `weather`, `landmarks`, `rooftops`, `detail`, `clutter`, `props`, `credit`,
`powerfx`, `skylife`, `whale`), all driven by the deterministic layout in
`src/layout.js` and seeded RNGs.

- `weather` spawns real 3D rain drops that collide with the ground and the 38 puddle
  basins, throwing instanced splash crowns, rings and droplets; the puddles are
  shallow animated basins with caustics and a raised lip.
- `backstreet` closes the street behind spawn at z=50 with a five-storey
  apartment/commercial wall (konbini, ramen counter, laundromat drums, clock, steam).
- `clutter` adds the dense ground layer: litter, cardboard, cones, menu boards, a
  shrine, a capsule-toy machine and a CRT pile.
- `credit` runs a scrolling LED marquee above a right-side shopfront plus a small
  vertical plaque; `powerfx` animates utility LEDs, CCTV beams, traffic signals,
  arcade spill and cable arcs.
- `whale` breaches out of a floating sky-pool at (0, 17, -33): a 21 m hologram
  visible for 3 s and dark for 3 s (first breach shortly after load), mirrored by
  the wet road.
- A giant holo-koi, an airship ad board and sky lanterns fill the sky.

`ARCH.md` documents the module contracts and coordinate system.
