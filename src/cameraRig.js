import { CONFIG } from './config.js';

// First-person walk rig. Middle mouse (or any middle-button drag) grabs the view:
// horizontal drag yaws, vertical drag pitches. WASD/arrows walk the street relative to
// the current yaw, Shift sprints. Velocity is damped so starts/stops are smooth, eye
// height follows the curb, and a subtle speed-scaled head bob only shows while moving.
export function createCameraRig(camera, opts = CONFIG.look) {
  const l = CONFIG.look;
  const startYaw = CONFIG.camera.startYaw;
  const startPitch = CONFIG.camera.startPitch;

  // Walk tuning. Everything below is scalar so update() allocates nothing.
  const EYE = 1.9;
  const WALK = 4.0;               // metres per second
  const SPRINT = 6.6;
  const ACCEL = 13.0;             // velocity response, 1/s
  const MIN_X = -11.2;
  const MAX_X = 11.2;
  const MIN_Z = -129;
  const MAX_Z = 48;
  const CURB_BAND = 0.35;         // smoothstep width just past x = 7.5
  const BOB_VERT = 0.018;         // metres at walking pace
  const BOB_VERT_SPRINT = 0.012;
  const BOB_SIDE = 0.0045;
  const BOB_ROLL = 0.006;

  let yaw = startYaw;
  let pitch = startPitch;
  let targetYaw = startYaw;
  let targetPitch = startPitch;
  let dragging = false;
  let pointerId = null;
  let idleTime = Math.random() * 100;
  let idleBlend = 1;

  // Player state lives under the camera so backdrop/getYaw stay in sync.
  let posX = camera.position.x;
  let posZ = camera.position.z;
  let vx = 0;
  let vz = 0;
  let eyeBase = Math.max(0, camera.position.y - EYE);
  let bobPhase = 0;
  let bobBlend = 0;
  let idleYaw = 0;

  let focused = true;
  const pressed = new Set();
  const MOVE_CODES = new Set([
    'KeyW', 'KeyA', 'KeyS', 'KeyD',
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  ]);

  camera.rotation.order = 'YXZ';

  const clampPitch = (v) => Math.max(-l.pitchClamp, Math.min(l.pitchClamp, v));

  function isTypingTarget(el) {
    if (!el || typeof el.tagName !== 'string') return false;
    const tag = el.tagName.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
  }

  function begin(ev) {
    if (ev.button !== 1) return;
    ev.preventDefault();
    dragging = true;
    pointerId = ev.pointerId;
    document.body.classList.add('dragging');
    const hint = document.getElementById('hint');
    if (hint) hint.classList.add('used');
    if (ev.pointerId !== undefined && ev.target.setPointerCapture) {
      try { ev.target.setPointerCapture(ev.pointerId); } catch { /* synthetic event */ }
    }
  }

  function move(ev) {
    if (!dragging || (pointerId !== null && ev.pointerId !== pointerId)) return;
    ev.preventDefault();
    // Drag right => look right (camera yaw decreases in three.js YXZ order).
    // Unbounded yaw: the view can spin past +/-180 degrees forever, all 360 directions.
    targetYaw -= ev.movementX * l.sensitivity;
    targetPitch = clampPitch(targetPitch - ev.movementY * l.sensitivity);
  }

  function end(ev) {
    if (ev && ev.button !== undefined && ev.button !== 1 && !dragging) return;
    dragging = false;
    pointerId = null;
    document.body.classList.remove('dragging');
    if (ev && ev.target && ev.target.releasePointerCapture && ev.pointerId !== undefined) {
      try { ev.target.releasePointerCapture(ev.pointerId); } catch { /* not captured */ }
    }
  }

  function onWheel(ev) { if (dragging) ev.preventDefault(); }

  function onKeyDown(ev) {
    // Never steal browser shortcuts or keystrokes meant for a form field.
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if (isTypingTarget(ev.target)) return;
    if (MOVE_CODES.has(ev.code)) {
      ev.preventDefault();
      pressed.add(ev.code);
      const hint = document.getElementById('hint');
      if (hint) hint.classList.add('used');
    } else if (ev.code === 'ShiftLeft' || ev.code === 'ShiftRight') {
      pressed.add(ev.code);
    }
  }

  function onKeyUp(ev) {
    pressed.delete(ev.code);
  }

  function onBlur() {
    end();
    focused = false;
    pressed.clear();
    vx = 0;
    vz = 0;
  }

  function onFocus() {
    focused = true;
  }

  function onVisibility() {
    if (document.hidden) {
      focused = false;
      pressed.clear();
      end();
      vx = 0;
      vz = 0;
    }
  }

  function onAuxClick(ev) { if (ev.button === 1) ev.preventDefault(); }
  function onContextMenu(ev) { ev.preventDefault(); }
  function onTargetDown(ev) { if (ev.button === 1) ev.preventDefault(); }

  const target = document.getElementById('scene') || window;
  window.addEventListener('mousedown', begin, { capture: true });
  window.addEventListener('mousemove', move, { capture: true });
  window.addEventListener('mouseup', end, { capture: true });
  window.addEventListener('pointerdown', begin, { capture: true });
  window.addEventListener('pointermove', move, { capture: true });
  window.addEventListener('pointerup', end, { capture: true });
  window.addEventListener('pointercancel', end, { capture: true });
  window.addEventListener('blur', onBlur);
  window.addEventListener('focus', onFocus);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('auxclick', onAuxClick);
  window.addEventListener('wheel', onWheel, { passive: false });
  document.addEventListener('visibilitychange', onVisibility);
  target.addEventListener('contextmenu', onContextMenu);

  // Prevent middle-click autoscroll on Windows.
  target.addEventListener('mousedown', onTargetDown);

  function update(dt, t) {
    // Look damping (unchanged behaviour).
    const k = 1 - Math.exp(-l.damping * dt);
    yaw += (targetYaw - yaw) * k;
    pitch += (targetPitch - pitch) * k;

    // --- Walking -------------------------------------------------------------
    let inputF = 0;
    let inputR = 0;
    if (focused) {
      if (pressed.has('KeyW') || pressed.has('ArrowUp')) inputF += 1;
      if (pressed.has('KeyS') || pressed.has('ArrowDown')) inputF -= 1;
      if (pressed.has('KeyD') || pressed.has('ArrowRight')) inputR += 1;
      if (pressed.has('KeyA') || pressed.has('ArrowLeft')) inputR -= 1;
    }
    const moving = inputF !== 0 || inputR !== 0;

    let dirX = 0;
    let dirZ = 0;
    if (moving) {
      // Normalize diagonals, then project onto the camera's horizontal basis.
      const inv = 1 / Math.sqrt(inputF * inputF + inputR * inputR);
      inputF *= inv;
      inputR *= inv;
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const rx = Math.cos(yaw);
      const rz = -Math.sin(yaw);
      dirX = fx * inputF + rx * inputR;
      dirZ = fz * inputF + rz * inputR;
    }

    const sprint = pressed.has('ShiftLeft') || pressed.has('ShiftRight');
    const maxSpeed = sprint ? SPRINT : WALK;
    const vk = 1 - Math.exp(-ACCEL * dt);
    vx += (dirX * maxSpeed - vx) * vk;
    vz += (dirZ * maxSpeed - vz) * vk;
    // Snapping the tail avoids a perpetual slow glide after release.
    if (!moving && vx * vx + vz * vz < 0.0009) { vx = 0; vz = 0; }

    posX += vx * dt;
    posZ += vz * dt;

    // Facades sit at x = +/-12; keep a body's width of clearance. z=48 stops at the
    // dead-end wall behind spawn, z=-129 before the far cross-street wall.
    if (posX < MIN_X) { posX = MIN_X; if (vx < 0) vx = 0; }
    else if (posX > MAX_X) { posX = MAX_X; if (vx > 0) vx = 0; }
    if (posZ < MIN_Z) { posZ = MIN_Z; if (vz < 0) vz = 0; }
    else if (posZ > MAX_Z) { posZ = MAX_Z; if (vz > 0) vz = 0; }

    // --- Eye height and head bob --------------------------------------------
    const hSpeed = Math.sqrt(vx * vx + vz * vz);
    const ground = curbHeight(posX);

    // Fades the tiny bob in/out instead of toggling it; stopped players are still.
    const bobTarget = hSpeed > 0.06 ? 1 : 0;
    bobBlend += (bobTarget - bobBlend) * (1 - Math.exp(-7 * dt));
    if (hSpeed > 0.06) bobPhase += hSpeed * dt * 1.55;

    const speedFactor = Math.min(1, hSpeed / SPRINT);
    const bobAmp = (BOB_VERT + BOB_VERT_SPRINT * speedFactor) * bobBlend;
    const bobY = Math.sin(bobPhase * 2) * bobAmp;
    const sway = Math.sin(bobPhase) * BOB_SIDE * bobBlend;
    const roll = Math.sin(bobPhase) * BOB_ROLL * bobBlend;

    eyeBase += (ground - eyeBase) * (1 - Math.exp(-15 * dt));
    camera.position.set(
      posX + Math.cos(yaw) * sway,
      EYE + eyeBase + bobY,
      posZ - Math.sin(yaw) * sway
    );

    // --- Idle drift ----------------------------------------------------------
    // Aims stay steady while walking or dragging; the drift eases back in at rest.
    const idleTarget = (!dragging && !moving) ? 1 : 0;
    idleBlend += (idleTarget - idleBlend) * (1 - Math.exp(-6 * dt));
    if (!dragging && !moving) idleTime += dt;
    idleYaw = (Math.sin(idleTime * l.idleSpeed) * l.idleAmplitude +
      Math.sin(idleTime * 0.037 + 1.7) * l.idleAmplitude * 0.55) * idleBlend;
    const idlePitch = Math.sin(idleTime * 0.11) * 0.004 * idleBlend;

    camera.rotation.set(pitch + idlePitch, yaw + idleYaw, roll);
  }

  function curbHeight(x) {
    const ax = Math.abs(x);
    if (ax <= 7.5) return 0;
    const u = Math.min(1, (ax - 7.5) / CURB_BAND);
    return 0.18 * u * u * (3 - 2 * u);
  }

  return {
    update,
    isDragging: () => dragging,
    getYaw: () => yaw + idleYaw,
    getPitch: () => pitch,
    getPosition: () => [camera.position.x, camera.position.y, camera.position.z],
    dispose() {
      window.removeEventListener('mousedown', begin, { capture: true });
      window.removeEventListener('mousemove', move, { capture: true });
      window.removeEventListener('mouseup', end, { capture: true });
      window.removeEventListener('pointerdown', begin, { capture: true });
      window.removeEventListener('pointermove', move, { capture: true });
      window.removeEventListener('pointerup', end, { capture: true });
      window.removeEventListener('pointercancel', end, { capture: true });
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('auxclick', onAuxClick);
      window.removeEventListener('wheel', onWheel);
      document.removeEventListener('visibilitychange', onVisibility);
      target.removeEventListener('contextmenu', onContextMenu);
      target.removeEventListener('mousedown', onTargetDown);
      pressed.clear();
    },
  };
}
