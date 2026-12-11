// Aerial life above the street: a drifting holographic koi, an airship ad board,
// sweeping searchlights and rising sky lanterns. Layer 1 so the planar reflection
// pass can skip the overhead geometry while the live camera still sees it.
import * as THREE from 'three';
import { mulberry32, makeCanvas, canvasTexture, glowSprite, jpFont, PALETTE } from '../util/pixel.js';

export function createSkyLife() {
  const group = new THREE.Group();
  group.name = 'skylife';
  const rand = mulberry32(0x7ac0de);

  // -------------------------------------------------------------------------
  // Holographic koi projected onto the low clouds, almost at the zenith.
  // -------------------------------------------------------------------------
  function koiTexture() {
    const W = 1024;
    const H = 512;
    const { canvas, ctx } = makeCanvas(W, H);
    ctx.clearRect(0, 0, W, H);

    // Soft projector halo.
    const halo = ctx.createRadialGradient(W * 0.52, H * 0.5, 20, W * 0.52, H * 0.5, W * 0.46);
    halo.addColorStop(0, 'rgba(80,240,255,0.20)');
    halo.addColorStop(0.45, 'rgba(70,140,255,0.08)');
    halo.addColorStop(1, 'rgba(10,20,40,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(W * 0.5, H * 0.49);
    ctx.scale(0.92, 0.92);
    ctx.globalCompositeOperation = 'lighter';

    // Tail veil.
    const tail = ctx.createLinearGradient(-90, 0, -470, 0);
    tail.addColorStop(0, 'rgba(255,70,180,0.45)');
    tail.addColorStop(0.6, 'rgba(130,70,255,0.18)');
    tail.addColorStop(1, 'rgba(80,220,255,0)');
    ctx.fillStyle = tail;
    ctx.beginPath();
    ctx.moveTo(-70, -40);
    ctx.bezierCurveTo(-190, -190, -340, -170, -500, -110);
    ctx.bezierCurveTo(-400, -30, -330, 30, -470, 120);
    ctx.bezierCurveTo(-300, 170, -170, 150, -70, 50);
    ctx.closePath();
    ctx.fill();

    // Body silhouette (facing right).
    const body = ctx.createLinearGradient(-260, 0, 330, 0);
    body.addColorStop(0, 'rgba(255,60,160,0.62)');
    body.addColorStop(0.36, 'rgba(150,90,255,0.72)');
    body.addColorStop(0.72, 'rgba(90,230,255,0.82)');
    body.addColorStop(1, 'rgba(225,255,255,0.92)');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-210, 0);
    ctx.bezierCurveTo(-110, -118, 80, -138, 235, -84);
    ctx.bezierCurveTo(330, -52, 392, -18, 398, 6);
    ctx.bezierCurveTo(390, 36, 318, 66, 222, 88);
    ctx.bezierCurveTo(72, 132, -110, 112, -210, 0);
    ctx.closePath();
    ctx.fill();

    // Dorsal and pectoral fins.
    ctx.fillStyle = 'rgba(255,60,160,0.55)';
    ctx.beginPath();
    ctx.moveTo(-60, -92);
    ctx.bezierCurveTo(-20, -190, 110, -212, 168, -120);
    ctx.bezierCurveTo(60, -126, 10, -108, -60, -92);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(130, 70);
    ctx.bezierCurveTo(250, 156, 360, 158, 382, 92);
    ctx.bezierCurveTo(300, 96, 214, 82, 130, 70);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-30, 74);
    ctx.bezierCurveTo(-120, 170, -230, 172, -262, 128);
    ctx.bezierCurveTo(-170, 118, -90, 98, -30, 74);
    ctx.fill();

    // Outline + scales.
    ctx.strokeStyle = 'rgba(210,255,255,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-210, 0);
    ctx.bezierCurveTo(-110, -118, 80, -138, 235, -84);
    ctx.bezierCurveTo(330, -52, 392, -18, 398, 6);
    ctx.bezierCurveTo(390, 36, 318, 66, 222, 88);
    ctx.bezierCurveTo(72, 132, -110, 112, -210, 0);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(150,250,255,0.28)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 22; i++) {
      const x = -150 + i * 23;
      const h = 70 * Math.sin((i / 21) * Math.PI) + 18;
      ctx.beginPath();
      ctx.arc(x, -10 + Math.sin(i * 1.7) * 8, h * 0.48, -0.9, 0.9);
      ctx.stroke();
    }

    // Whiskers + eye.
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(360, 18);
    ctx.bezierCurveTo(430, 42, 452, 94, 470, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(350, -8);
    ctx.bezierCurveTo(422, -42, 456, -82, 476, -112);
    ctx.stroke();
    ctx.fillStyle = 'rgba(4,16,30,0.9)';
    ctx.beginPath();
    ctx.arc(318, -34, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(220,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Scanline / projection artefacts.
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(2,8,16,0.42)';
    for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 2);

    ctx.fillStyle = 'rgba(150,250,255,0.55)';
    ctx.font = jpFont(21, 'bold');
    ctx.fillText('光鯉 // HOLO-KOI No.04', 44, H - 54);
    ctx.font = jpFont(13, 'normal');
    ctx.fillText('PROJECTION STABLE · 98.4%', 44, H - 30);
    ctx.fillStyle = 'rgba(255,70,180,0.5)';
    ctx.fillRect(W - 250, H - 60, 200, 3);
    ctx.fillRect(W - 250, H - 50, 128, 2);
    ctx.restore();
    return canvasTexture(canvas);
  }

  const koiMat = new THREE.MeshBasicMaterial({
    map: koiTexture(),
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const koi = new THREE.Mesh(new THREE.PlaneGeometry(44, 22), koiMat);
  koi.position.set(0, 56, 14);
  koi.rotation.x = Math.PI / 2;
  koi.renderOrder = 12;
  group.add(koi);
  const koiGlow = glowSprite(0x54d8ff, 50, 0.12);
  koiGlow.position.set(0, 52, 14);
  group.add(koiGlow);

  // -------------------------------------------------------------------------
  // Neon airship over the far end of the street.
  // -------------------------------------------------------------------------
  const blimp = new THREE.Group();
  // Holographic hull: readable from below instead of a black saucer, and the ad
  // sits proud of the shell so it is never swallowed by the ellipsoid.
  const hullMat = new THREE.MeshBasicMaterial({
    color: 0x0b1b33,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const hull = new THREE.Mesh(new THREE.SphereGeometry(4.2, 18, 10), hullMat);
  hull.scale.set(7.4, 2.1, 2.1);
  blimp.add(hull);
  const finMat = new THREE.MeshStandardMaterial({ color: 0x120a1a, roughness: 0.6, metalness: 0.4 });
  for (let i = 0; i < 2; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.4, 0.16), finMat);
    fin.position.set(-24, i ? 3.2 : -3.2, 0);
    blimp.add(fin);
  }
  const gondola = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.5, 2.0), finMat);
  gondola.position.set(2, -4.0, 0);
  blimp.add(gondola);
  const gondolaLight = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 0.3, 1.7),
    new THREE.MeshBasicMaterial({ color: 0x7ef6ff, toneMapped: false })
  );
  gondolaLight.position.set(2, -4.8, 0);
  blimp.add(gondolaLight);

  const screenCanvas = makeCanvas(1024, 384);
  const sc = screenCanvas.ctx;
  const screenTex = canvasTexture(screenCanvas.canvas);
  const screenMat = new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false, side: THREE.DoubleSide });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(17, 6.4), screenMat);
  screen.position.set(-8.5, -0.2, 9.2);
  blimp.add(screen);
  const screenFrame = new THREE.Mesh(
    new THREE.BoxGeometry(18.2, 7.3, 0.22),
    new THREE.MeshBasicMaterial({ color: 0x02060c, toneMapped: false })
  );
  screenFrame.position.set(-8.5, -0.2, 9.05);
  blimp.add(screenFrame);
  const blimpGlow = glowSprite(0xff4f9e, 20, 0.16);
  blimpGlow.position.set(-5, 0, 9.6);
  blimp.add(blimpGlow);
  // Holographic wireframe so the airship silhouette reads against the night sky.
  const hullWire = new THREE.LineSegments(
    new THREE.EdgesGeometry(hull.geometry, 18),
    new THREE.LineBasicMaterial({ color: 0x1b6f88, transparent: true, opacity: 0.55, toneMapped: false })
  );
  hullWire.scale.copy(hull.scale);
  blimp.add(hullWire);

  blimp.position.set(-6, 42, -78);
  group.add(blimp);

  let lastScreen = -1;
  function drawAirshipAd(t) {
    const W = 1024;
    const H = 384;
    sc.clearRect(0, 0, W, H);
    const g = sc.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#071426');
    g.addColorStop(0.55, '#0b1d3a');
    g.addColorStop(1, '#210b2c');
    sc.fillStyle = g;
    sc.fillRect(0, 0, W, H);

    sc.save();
    sc.globalAlpha = 0.22;
    sc.strokeStyle = '#59f6ff';
    sc.lineWidth = 2;
    for (let y = 0; y < H; y += 24) {
      const o = Math.sin(y * 0.06 + t * 0.6) * 20;
      sc.beginPath();
      sc.moveTo(0, y + o * 0.2);
      sc.lineTo(W, y - o * 0.2);
      sc.stroke();
    }
    sc.restore();

    sc.fillStyle = 'rgba(89,246,255,0.85)';
    sc.font = jpFont(30, 'bold');
    sc.fillText('NEO AIRWAYS', 44, 64);
    sc.font = jpFont(22, 'bold');
    sc.fillText('未来航空 // 2099', 44, 104);
    sc.fillStyle = 'rgba(255,79,158,0.95)';
    sc.font = jpFont(90, 'bold');
    sc.fillText('飛べ', 48, 238);
    sc.fillStyle = 'rgba(235,252,255,0.9)';
    sc.font = jpFont(26, 'normal');
    sc.fillText('NEO-KABUKICHO  ⇄  ORBITAL RING 7', 44, 296);
    sc.fillStyle = 'rgba(0,0,0,0.6)';
    sc.fillRect(0, H - 52, W, 52);
    sc.fillStyle = 'rgba(255,180,61,0.9)';
    sc.font = jpFont(24, 'normal');
    const ticker = '  FLIGHT 707 · GATE 3 · 23:55 · 未来へ飛ぶ · SKYLINE DINER · ';
    sc.fillText(ticker, 30 - ((t * 60) % 600), H - 17);
    for (let i = 0; i < 7; i++) {
      sc.fillStyle = i % 2 ? 'rgba(89,246,255,0.75)' : 'rgba(255,79,158,0.75)';
      sc.fillRect(W - 250 + i * 30, 46 + (i % 2) * 12, 16, 54);
    }
    sc.strokeStyle = 'rgba(255,79,158,0.45)';
    sc.strokeRect(10, 10, W - 20, H - 20);
  }

  // -------------------------------------------------------------------------
  // Searchlight beams from two rooftops.
  // -------------------------------------------------------------------------
  const beamTexture = (() => {
    const { canvas, ctx } = makeCanvas(64, 256);
    const g = ctx.createLinearGradient(0, 256, 0, 0);
    g.addColorStop(0, 'rgba(160,240,255,0.55)');
    g.addColorStop(0.35, 'rgba(120,180,255,0.16)');
    g.addColorStop(1, 'rgba(80,140,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 256);
    const side = ctx.createLinearGradient(0, 0, 64, 0);
    side.addColorStop(0, 'rgba(0,0,0,0.55)');
    side.addColorStop(0.5, 'rgba(255,255,255,0)');
    side.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = side;
    ctx.fillRect(0, 0, 64, 256);
    return canvasTexture(canvas);
  })();
  const beams = [];
  for (let i = 0; i < 3; i++) {
    const mat = new THREE.MeshBasicMaterial({
      map: beamTexture,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      opacity: 0.2,
      toneMapped: false,
    });
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(16, 78), mat);
    beam.position.set(i === 0 ? 13.2 : i === 1 ? -13.4 : 2.2, 48, -6 - i * 18);
    beam.rotation.z = (i === 1 ? -1 : 1) * 0.18;
    beam.rotation.y = i * 1.2;
    beam.renderOrder = 11;
    group.add(beam);
    beams.push(beam);
  }

  // -------------------------------------------------------------------------
  // Rising sky lanterns, drifting above the roofs.
  // -------------------------------------------------------------------------
  const lanterns = [];
  for (let i = 0; i < 10; i++) {
    const sprite = glowSprite(i % 2 ? PALETTE.amber : PALETTE.magenta, 2.4 + rand() * 1.6, 0.7);
    const base = {
      x: (rand() * 2 - 1) * 10,
      z: -96 + rand() * 130,
      y: 20 + rand() * 28,
      phase: rand() * 6.28,
      speed: 0.4 + rand() * 0.8,
      sway: 1 + rand() * 3,
    };
    sprite.position.set(base.x, base.y, base.z);
    group.add(sprite);
    lanterns.push({ sprite, base });
  }

  // -------------------------------------------------------------------------
  // Sky traffic: small aircars crossing the canyon with neon underglow.
  // -------------------------------------------------------------------------
  const traffic = [];
  const carBodyMat = new THREE.MeshBasicMaterial({ color: 0x070d18, toneMapped: false });
  const carLineMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (let i = 0; i < 7; i++) {
    const car = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.3, 1.9), carBodyMat);
    car.add(body);
    const tint = [PALETTE.cyan, PALETTE.magenta, PALETTE.amber, PALETTE.lime][i % 4];
    const under = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.05, 1.45), carLineMat.clone());
    under.material.color.setHex(tint);
    under.position.y = -0.18;
    car.add(under);
    const trail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.035, 2.6), carLineMat.clone());
    trail.material.color.setHex(tint);
    trail.material.opacity = 0.32;
    trail.position.set(0, -0.12, -2.1);
    car.add(trail);
    const engine = glowSprite(tint, 1.15, 0.8);
    engine.position.set(0, -0.1, -0.9);
    car.add(engine);
    const head = glowSprite(0xeaf6ff, 0.7, 0.55);
    head.position.set(0, -0.05, 1.0);
    car.add(head);
    group.add(car);
    traffic.push({
      car,
      engine,
      radius: 22 + rand() * 38,
      zc: -42 + rand() * 40,
      y: 27 + rand() * 27,
      speed: (0.045 + rand() * 0.05) * (i % 2 ? -1 : 1),
      phase: rand() * Math.PI * 2,
      bank: 0.16 + rand() * 0.12,
    });
  }

  group.traverse((o) => o.layers.set(1));
  // The overhead holo-koi and airship also show up in the wet-road mirror.
  koi.layers.set(0);
  koiGlow.layers.set(0);
  blimp.traverse((o) => o.layers.set(0));

  function update(t) {
    // Koi banks and drifts through the projector volume.
    koi.position.x = Math.sin(t * 0.052) * 7.5;
    koi.position.z = 14 + Math.cos(t * 0.043) * 5.5;
    koi.position.y = 55 + Math.sin(t * 0.11) * 1.6;
    koi.rotation.z = Math.sin(t * 0.09) * 0.26;
    koi.rotation.y = Math.cos(t * 0.052) * 0.16;
    koiMat.opacity = 0.56 + Math.sin(t * 1.7) * 0.045 + Math.sin(t * 11.3) * 0.012;
    koiGlow.position.x = koi.position.x;
    koiGlow.position.z = koi.position.z;
    koiGlow.material.opacity = 0.09 + Math.sin(t * 0.7) * 0.025;

    // Blimp sails slowly against the wind.
    blimp.position.x = -6 + Math.sin(t * 0.021) * 3;
    blimp.position.z = -78 + Math.cos(t * 0.017) * 4;
    blimp.position.y = 42 + Math.sin(t * 0.12) * 0.7;
    blimp.rotation.y = Math.sin(t * 0.03) * 0.15;

    for (let i = 0; i < beams.length; i++) {
      const b = beams[i];
      const ph = t * (0.17 + i * 0.05) + i * 2.1;
      b.rotation.z = Math.sin(ph) * 0.55;
      b.rotation.x = Math.cos(ph * 0.73) * 0.13;
      b.material.opacity = 0.14 + Math.max(0, Math.sin(t * 0.9 + i * 1.6)) * 0.10;
    }

    if (t - lastScreen > 0.11) {
      lastScreen = t;
      drawAirshipAd(t);
      screenTex.needsUpdate = true;
    }

    for (let i = 0; i < traffic.length; i++) {
      const c = traffic[i];
      const a = t * c.speed + c.phase;
      const x = Math.sin(a) * c.radius;
      const z = c.zc + Math.cos(a) * c.radius;
      c.car.position.set(x, c.y + Math.sin(t * 0.8 + c.phase) * 0.8, z);
      c.car.rotation.set(0.03 * Math.sin(t * 1.4 + c.phase), a + Math.PI, -c.bank * Math.sign(c.speed));
      c.engine.material.opacity = 0.5 + Math.sin(t * 9 + c.phase * 5) * 0.25;
    }

    for (let i = 0; i < lanterns.length; i++) {
      const L = lanterns[i].base;
      const s = lanterns[i].sprite;
      s.position.y = L.y + Math.sin(t * 0.16 * L.speed + L.phase) * 2.2;
      s.position.x = L.x + Math.sin(t * 0.09 + L.phase) * L.sway;
      s.position.z = L.z + Math.cos(t * 0.07 + L.phase) * L.sway;
      s.material.opacity = 0.55 + Math.sin(t * 2.1 + L.phase) * 0.13;
    }
  }

  return { group, update };
}
