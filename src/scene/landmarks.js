import * as THREE from 'three';
import { LAYOUT } from '../layout.js';
import { makeCanvas, canvasTexture, jpFont, mulberry32, PALETTE, glowSprite } from '../util/pixel.js';

// Foreground composition layer: overhead neon gantries, lantern strings and the
// holographic koi advert floating over the street. Everything here is additive
// light, so it stacks over the swarm's architecture without hiding signage.
export function createLandmarks() {
  const group = new THREE.Group();
  group.name = 'landmarks';

  const rand = mulberry32(0x7e57a1);

  // ---------------------------------------------------------------------------
  // Building edge tubes: one instanced mesh of thin neon bars outlining the
  // facades and roofs. Cheap silhouette read at 300px.
  const tubeGeo = new THREE.BoxGeometry(1, 1, 1);
  const tubeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const edgeSpecs = [];
  for (const b of LAYOUT.buildings) {
    if (rand() < 0.44) continue;
    const x = b.side === 'R' ? LAYOUT.facadeX - 0.075 : -(LAYOUT.facadeX - 0.075);
    const z0 = b.z - b.w / 2 + 0.12;
    const z1 = b.z + b.w / 2 - 0.12;
    const y0 = 3.9;
    edgeSpecs.push({ x, y: (y0 + b.h) / 2, z: z0, sx: 0.055, sy: b.h - y0, sz: 0.055, hex: b.shop.glow, gain: 1.0 });
    edgeSpecs.push({ x, y: (y0 + b.h) / 2, z: z1, sx: 0.055, sy: b.h - y0, sz: 0.055, hex: b.shop.glow, gain: 0.62 });
    // Roof edge: only some buildings, alternating lengths for a broken skyline.
    if (rand() < 0.20) {
      const inset = 0.4 + rand() * 1.2;
      edgeSpecs.push({ x, y: b.h - 0.16, z: b.z, sx: 0.05, sy: 0.05, sz: b.w - inset * 2, hex: b.shop.glow, gain: 0.5 });
    }
    // Mid-floor accent on a few towers.
    if (rand() < 0.10) {
      edgeSpecs.push({ x, y: y0 + (b.h - y0) * (0.35 + rand() * 0.4), z: b.z, sx: 0.05, sy: 0.05, sz: b.w - 1.0, hex: PALETTE.cyan, gain: 0.38 });
    }
  }
  const edges = new THREE.InstancedMesh(tubeGeo, tubeMat, edgeSpecs.length);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  for (let i = 0; i < edgeSpecs.length; i++) {
    const s = edgeSpecs[i];
    dummy.position.set(s.x, s.y, s.z);
    dummy.scale.set(s.sx, s.sy, s.sz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    edges.setMatrixAt(i, dummy.matrix);
    col.setHex(s.hex).multiplyScalar(s.gain);
    edges.setColorAt(i, col);
  }
  edges.instanceMatrix.needsUpdate = true;
  if (edges.instanceColor) edges.instanceColor.needsUpdate = true;
  edges.frustumCulled = false;
  group.add(edges);

  // ---------------------------------------------------------------------------
  // Overhead gantries with wide neon signs.
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x0b0f16, roughness: 0.55, metalness: 0.75 });
  const postGeo = new THREE.BoxGeometry(1, 1, 1);

  function gantrySign(text, sub, hex, w, h) {
    const W = 512;
    const H = Math.max(64, Math.round((W * h) / w / 4) * 4);
    const { canvas, ctx } = makeCanvas(W, H);
    const c = new THREE.Color(hex);
    const css = `#${hex.toString(16).padStart(6, '0')}`;

    ctx.fillStyle = 'rgba(3,5,10,0.94)';
    ctx.fillRect(0, 0, W, H);

    // tube border
    ctx.save();
    ctx.shadowColor = css;
    ctx.shadowBlur = 22;
    ctx.strokeStyle = css;
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, W - 6, H - 6);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 1;
    ctx.strokeRect(13, 13, W - 26, H - 26);

    let size = Math.round(H * 0.55);
    ctx.font = jpFont(size, 'bold');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    while (ctx.measureText(text).width > W * 0.86 && size > 12) {
      size -= 2;
      ctx.font = jpFont(size, 'bold');
    }
    ctx.save();
    ctx.shadowColor = css;
    ctx.shadowBlur = size * 0.5;
    ctx.fillStyle = css;
    ctx.fillText(text, W / 2, H * 0.45);
    ctx.restore();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#f2fbff';
    ctx.fillText(text, W / 2, H * 0.45);
    ctx.globalAlpha = 1;

    if (sub) {
      ctx.font = jpFont(Math.max(10, Math.round(H * 0.14)), 'bold');
      ctx.fillStyle = 'rgba(235,250,255,0.65)';
      ctx.fillText(sub, W / 2, H - H * 0.16);
    }
    // grime + scanlines
    for (let i = 0; i < 170; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.22)' : `rgba(${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0},0.05)`;
      ctx.fillRect(rand() * W, rand() * H, 1 + rand() * 3, 1 + rand() * 3);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);

    const tex = canvasTexture(canvas);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      color: new THREE.Color(0xffffff).multiplyScalar(1.4),
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: true,
      toneMapped: false,
    });
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  }

  function buildGantry(z, text, sub, hex, beamY, signW, signH) {
    const g = new THREE.Group();
    g.position.z = z;

    const beam = new THREE.Mesh(postGeo, steelMat);
    beam.scale.set(23.4, 0.34, 0.34);
    beam.position.y = beamY;
    g.add(beam);

    const lower = new THREE.Mesh(postGeo, steelMat);
    lower.scale.set(21.0, 0.1, 0.14);
    lower.position.y = beamY - signH * 0.5 - 0.55;
    g.add(lower);

    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, steelMat);
      post.scale.set(0.34, beamY + 0.4, 0.34);
      post.position.set(sx * 11.55, (beamY + 0.4) / 2, 0);
      g.add(post);
      // lashing + small boxes on the posts
      const box = new THREE.Mesh(postGeo, steelMat);
      box.scale.set(0.66, 0.5, 0.5);
      box.position.set(sx * 11.55, beamY - 1.4, 0.0);
      g.add(box);
    }

    const sign = gantrySign(text, sub, hex, signW, signH);
    sign.position.y = beamY - signH * 0.5 - 0.28;
    g.add(sign);

    // two under-glow strips so the beam spills light on the rain
    const stripMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(hex).multiplyScalar(1.8),
      toneMapped: false,
    });
    for (const sy of [beamY - 0.18, beamY + 0.2]) {
      const strip = new THREE.Mesh(postGeo, stripMat);
      strip.scale.set(22.0, 0.045, 0.045);
      strip.position.set(0, sy, 0.2);
      g.add(strip);
    }

    group.add(g);
    return { group: g, sign };
  }

  const gantryA = buildGantry(1.5, 'ネオ歌舞伎町', 'NEO-KABUKICHO // SECTOR 7', PALETTE.cyan, 14.2, 11.0, 2.2);
  gantryA.sign.position.x = -4.4;
  const gantryB = buildGantry(-61.0, '未来都市', 'DENNO CITY', PALETTE.magenta, 9.2, 13.0, 1.9);

  // Support arms for the large right-facade screen (billboards rBig).
  const armDarkMat = new THREE.MeshStandardMaterial({ color: 0x06080d, roughness: 0.6, metalness: 0.7 });
  const rBigArms = new THREE.Group();
  for (const sy of [-3.4, 3.4]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.24, 0.24), armDarkMat);
    arm.position.set(9.8, 15 + sy, -10.3);
    rBigArms.add(arm);
  }
  const armBrace = new THREE.Mesh(new THREE.BoxGeometry(0.24, 7.0, 0.24), armDarkMat);
  armBrace.position.set(11.7, 15, -10.3);
  rBigArms.add(armBrace);
  group.add(rBigArms);

  // ---------------------------------------------------------------------------
  // Big face-on synthwave billboard mounted perpendicular to the left facade.
  const AD_W = 384;
  const AD_H = 216;
  const adCanvas = makeCanvas(AD_W, AD_H);
  const adTex = canvasTexture(adCanvas.canvas);
  const adMat = new THREE.MeshBasicMaterial({
    map: adTex,
    color: new THREE.Color(0xffffff).multiplyScalar(1.28),
    toneMapped: false,
    fog: false,
  });
  const adGeo = new THREE.PlaneGeometry(16.6, 9.3);
  const ad = new THREE.Mesh(adGeo, adMat);
  ad.position.set(0.6, 24.8, -40);
  ad.rotation.y = 0.04;
  group.add(ad);

  const adBezel = new THREE.Mesh(
    new THREE.BoxGeometry(17.2, 9.9, 0.42),
    new THREE.MeshStandardMaterial({ color: 0x070a10, roughness: 0.5, metalness: 0.7 })
  );
  adBezel.position.copy(ad.position).add(new THREE.Vector3(0, 0, -0.26));
  adBezel.rotation.y = ad.rotation.y;
  group.add(adBezel);

  // struts into the left facade
  const strutMat = new THREE.MeshStandardMaterial({ color: 0x06080d, roughness: 0.6, metalness: 0.7 });
  for (const sy of [-3.2, 0, 3.2]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.26, 0.26), strutMat);
    strut.position.set(-9.9, 24.8 + sy, -40.4);
    group.add(strut);
  }

  const adGlow = glowSprite(0xff2e88, 22, 0.22);
  adGlow.position.set(0.6, 24.8, -39.4);
  group.add(adGlow);

  const rand2 = mulberry32(0x51b00d);

  function drawSynthwaveAd(t) {
    const { ctx } = adCanvas;
    const W = AD_W;
    const H = AD_H;
    ctx.clearRect(0, 0, W, H);

    const horizon = H * 0.62;

    // Sky gradient.
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#05061a');
    sky.addColorStop(0.55, '#26104a');
    sky.addColorStop(1, '#6a1450');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, horizon);

    // Stars.
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(180,240,255,${0.2 + rand2() * 0.6})`;
      ctx.fillRect(rand2() * W, rand2() * horizon * 0.8, 1, 1);
    }

    // Synth sun with slats.
    const sunX = W * 0.68;
    const sunY = horizon - 26;
    const sunR = 54;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const sun = ctx.createLinearGradient(0, sunY - sunR, 0, sunY + sunR);
    sun.addColorStop(0, '#ffd36e');
    sun.addColorStop(0.5, '#ff4f9e');
    sun.addColorStop(1, '#8d4bff');
    ctx.fillStyle = sun;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(10,6,26,0.85)';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(sunX - sunR, sunY + 8 + i * 8, sunR * 2, 2 + i * 1.1);
    }

    // Perspective grid.
    ctx.strokeStyle = 'rgba(34,230,255,0.6)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 10; i++) {
      const x = (i / 10) * W;
      ctx.beginPath();
      ctx.moveTo(W / 2 + (x - W / 2) * 0.22, horizon);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,46,136,0.55)';
    for (let i = 1; i <= 7; i++) {
      const y = horizon + Math.pow(i / 7, 1.7) * (H - horizon);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Big copy.
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = jpFont(46, 'bold');
    ctx.save();
    ctx.shadowColor = '#22e6ff';
    ctx.shadowBlur = 20;
    ctx.fillStyle = '#eafcff';
    ctx.fillText('永遠の夜', W * 0.27, horizon - 74);
    ctx.restore();
    ctx.font = 'bold 30px Consolas, monospace';
    ctx.fillStyle = '#ff4f9e';
    ctx.fillText('SYNTHWAVE', W * 0.27, horizon - 40);
    ctx.font = 'bold 12px Consolas, monospace';
    ctx.fillStyle = 'rgba(230,250,255,0.65)';
    ctx.fillText('24H STREAM // ネオン放送局', W * 0.27, horizon - 22);

    // Ticker.
    ctx.fillStyle = 'rgba(3,5,12,0.78)';
    ctx.fillRect(0, H - 26, W, 26);
    ctx.textAlign = 'left';
    ctx.font = 'bold 13px Consolas, monospace';
    const tick = '大東京 SYNDICATE // 2099 // DREAM PROTOCOL ACTIVE // ';
    const shift = (t * 42) % (W * 0.8);
    ctx.fillStyle = 'rgba(255,180,61,0.9)';
    ctx.fillText(tick + tick, -shift, H - 9);

    // scanlines + glitch
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);
    const g = Math.floor(t * 3.1) % 31;
    if (g < 3) {
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = g % 2 ? '#22e6ff' : '#ff2e88';
      ctx.fillRect(0, 30 + g * 60, W, 3);
      ctx.globalAlpha = 1;
    }
    adTex.needsUpdate = true;
  }
  drawSynthwaveAd(0);
  let nextAd = 0;

  // ---------------------------------------------------------------------------
  // Paper lantern strings across the street (warm dots against the cold).
  const lanternGeo = new THREE.SphereGeometry(0.21, 6, 4);
  lanternGeo.scale(1, 1.22, 1);
  const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const strings = [
    { z: -6.0, y: 6.7, sag: 1.0, n: 12, hex: PALETTE.amber },
    { z: -30.0, y: 6.28, sag: 0.9, n: 11, hex: PALETTE.amber },
    { z: -52.0, y: 6.5, sag: 1.0, n: 12, hex: PALETTE.red },
    { z: -78.0, y: 6.35, sag: 0.95, n: 11, hex: PALETTE.amber },
  ];
  const lanterns = [];
  for (const s of strings) {
    for (let i = 0; i < s.n; i++) {
      const u = (i + 0.5) / s.n;
      const x = (u - 0.5) * 2 * 10.9;
      const sag = s.sag * Math.cos((u - 0.5) * Math.PI * 0.92);
      lanterns.push({ x, y: s.y - sag - 0.35, z: s.z, phase: rand() * Math.PI * 2, hex: s.hex, swing: 0.035 + rand() * 0.05 });
    }
    // wire
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const u = i / 24;
      const x = (u - 0.5) * 2 * 10.95;
      const sag = s.sag * Math.cos((u - 0.5) * Math.PI * 0.92);
      pts.push(new THREE.Vector3(x, s.y - sag, s.z));
    }
    const wire = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: 0x05070b, transparent: true, opacity: 0.9 })
    );
    group.add(wire);
  }
  const lanternMesh = new THREE.InstancedMesh(lanternGeo, lanternMat, lanterns.length);
  for (let i = 0; i < lanterns.length; i++) {
    const l = lanterns[i];
    col.setHex(l.hex).multiplyScalar(2.4);
    lanternMesh.setColorAt(i, col);
    dummy.position.set(l.x, l.y, l.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lanternMesh.setMatrixAt(i, dummy.matrix);
  }
  lanternMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  lanternMesh.instanceColor.needsUpdate = true;
  lanternMesh.frustumCulled = false;
  group.add(lanternMesh);

  // ---------------------------------------------------------------------------
  // Holographic koi projection above the street.
  const HOLO_W = 384;
  const HOLO_H = 224;
  const holoCanvas = makeCanvas(HOLO_W, HOLO_H);
  const holoTex = canvasTexture(holoCanvas.canvas);
  const holoMat = new THREE.MeshBasicMaterial({
    map: holoTex,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const holo = new THREE.Mesh(new THREE.PlaneGeometry(19.0, 12.0), holoMat);
  holo.position.set(0, 10.0, -24);
  holo.renderOrder = 6;
  group.add(holo);

  // Projector beams from the street to the hologram.
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x3fd6ff,
    transparent: true,
    opacity: 0.06,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const beamGeo = new THREE.CylinderGeometry(0.12, 2.6, 12, 8, 1, true);
  for (const [x, z, hex] of [[-6.2, -20, 0x22e6ff], [5.9, -35, 0xff2e88]]) {
    const mat = beamMat.clone();
    mat.color.setHex(hex);
    const beam = new THREE.Mesh(beamGeo, mat);
    beam.position.set(x, 5.0, z);
    beam.rotation.z = x * 0.004;
    beam.renderOrder = 4;
    group.add(beam);
  }

  function drawHolo(time) {
    const { ctx } = holoCanvas;
    const W = HOLO_W;
    const H = HOLO_H;
    ctx.clearRect(0, 0, W, H);

    // Translucent holo-glass so the koi reads over the city instead of dissolving
    // additively into the neon behind it.
    ctx.fillStyle = 'rgba(3,9,18,0.30)';
    ctx.fillRect(0, 0, W, H);
    const edge = ctx.createLinearGradient(0, 0, W, 0);
    edge.addColorStop(0, 'rgba(34,230,255,0.18)');
    edge.addColorStop(0.5, 'rgba(3,9,18,0)');
    edge.addColorStop(1, 'rgba(255,46,136,0.16)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, W, 3);
    ctx.fillRect(0, H - 3, W, 3);

    const wave = time * 1.6;
    const bob = Math.sin(time * 0.8) * 6;
    const fishX = W * 0.5 + Math.sin(time * 0.5) * 18;
    const fishY = H * 0.44 + bob;
    const sway = Math.sin(wave) * 0.22;

    ctx.save();
    ctx.translate(fishX, fishY);
    ctx.rotate(-0.12 + Math.sin(time * 0.7) * 0.05);
    ctx.scale(1.7, 1.7);

    // scanline field behind the fish
    ctx.fillStyle = 'rgba(34,230,255,0.07)';
    for (let y = -H / 2; y < H / 2; y += 4) {
      ctx.fillRect(-W / 2, y, W, 1);
    }

    // glow aura
    const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, 74);
    aura.addColorStop(0, 'rgba(34,230,255,0.35)');
    aura.addColorStop(0.5, 'rgba(141,75,255,0.14)');
    aura.addColorStop(1, 'rgba(255,46,136,0)');
    ctx.fillStyle = aura;
    ctx.fillRect(-W / 2, -H / 2, W, H);

    // body
    ctx.shadowColor = '#22e6ff';
    ctx.shadowBlur = 22;
    ctx.fillStyle = 'rgba(50,215,255,0.62)';
    ctx.beginPath();
    ctx.moveTo(-62, 0);
    ctx.bezierCurveTo(-34, -30 - Math.sin(wave) * 6, 24, -26, 54, -3);
    ctx.bezierCurveTo(30, 22 + Math.cos(wave) * 5, -24, 26, -62, 0);
    ctx.fill();

    // outline scales
    ctx.strokeStyle = 'rgba(180,250,255,0.9)';
    ctx.lineWidth = 2;
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.arc(-10 + i * 12, -2, 8 + (i % 2) * 4, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // tail
    ctx.fillStyle = 'rgba(255,80,170,0.72)';
    ctx.shadowColor = '#ff2e88';
    ctx.beginPath();
    ctx.moveTo(-60, 0);
    ctx.quadraticCurveTo(-92, -30 + sway * 60, -118, -8 + sway * 26);
    ctx.quadraticCurveTo(-96, 6, -118, 22 + sway * 22);
    ctx.quadraticCurveTo(-90, 22, -60, 4);
    ctx.fill();

    // fins
    ctx.fillStyle = 'rgba(34,230,255,0.5)';
    ctx.beginPath();
    ctx.moveTo(10, -16);
    ctx.quadraticCurveTo(26, -44 - sway * 30, 44, -30);
    ctx.quadraticCurveTo(32, -8, 20, -4);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(6, 18);
    ctx.quadraticCurveTo(28, 46 + sway * 20, 40, 26);
    ctx.quadraticCurveTo(28, 8, 16, 6);
    ctx.fill();

    // eye
    ctx.fillStyle = '#eaffff';
    ctx.beginPath();
    ctx.arc(38, -3, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#071219';
    ctx.beginPath();
    ctx.arc(39, -3, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // bubbles / data particles
    for (let i = 0; i < 12; i++) {
      const bx = W * 0.5 + Math.sin(time * 0.6 + i * 1.7) * (40 + i * 4);
      const by = H * 0.5 - ((time * 12 + i * 21) % (H * 0.7));
      ctx.fillStyle = `rgba(120,240,255,${0.10 + (i % 3) * 0.05})`;
      ctx.fillRect(bx, by, 2, 2);
    }

    // type lockup + holo frame corners
    ctx.font = jpFont(30, 'bold');
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(220,255,255,0.92)';
    ctx.shadowColor = '#22e6ff';
    ctx.shadowBlur = 12;
    ctx.fillText('鯉', 12, 8);
    ctx.shadowBlur = 0;
    ctx.font = 'bold 9px Consolas, monospace';
    ctx.fillStyle = 'rgba(34,230,255,0.8)';
    ctx.fillText('KOI-DATA / LIVE FEED', 12, 42);
    ctx.fillStyle = 'rgba(255,46,136,0.9)';
    ctx.fillRect(11, 57, 70, 2);
    ctx.font = jpFont(12, 'bold');
    ctx.fillStyle = 'rgba(255,120,190,0.7)';
    ctx.fillText('公共放送', 12, 68);

    // frame brackets
    ctx.strokeStyle = 'rgba(120,245,255,0.55)';
    ctx.lineWidth = 1.5;
    const m = 5;
    const b = 24;
    for (const [cx, cy, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + sy * b);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + sx * b, cy);
      ctx.stroke();
    }
    ctx.font = 'bold 8px Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(180,250,255,0.6)';
    ctx.fillText('NEO-KABUKI // TRANSMISSION 09', W - 12, H - 10);
    ctx.textAlign = 'left';
    ctx.fillText('SIGNAL 98%', 12, H - 10);
    ctx.textBaseline = 'top';

    // glitch slices
    const gs = Math.floor(time * 2.2) % 23;
    if (gs < 4) {
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#ff2e88';
      ctx.fillRect(0, 116 + gs * 3, W, 2);
      ctx.globalAlpha = 1;
    }

    // hologram scanlines
    ctx.fillStyle = 'rgba(6,14,22,0.20)';
    for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);

    holoTex.needsUpdate = true;
  }
  drawHolo(0);

  // ---------------------------------------------------------------------------
  let nextHolo = 0;
  let lastNow = 0;

  function update(t) {
    if (t >= nextHolo) {
      drawHolo(t);
      nextHolo = t + 1 / 12;
    }
    if (t >= nextAd) {
      drawSynthwaveAd(t);
      nextAd = t + 1 / 10;
    }
    // billboard toward the fixed camera, breathing
    holo.position.y = 10.0 + Math.sin(t * 0.45) * 0.2;
    holoMat.opacity = 0.8 + Math.sin(t * 3.1) * 0.06;
    gantryA.sign.material.color.setScalar(1.62 + Math.sin(t * 0.8) * 0.16);
    gantryB.sign.material.color.setScalar(1.55 + Math.sin(t * 1.1 + 2.0) * 0.20);

    // lantern sway
    if (t - lastNow > 0.032) {
      lastNow = t;
      for (let i = 0; i < lanterns.length; i++) {
        const l = lanterns[i];
        dummy.position.set(
          l.x + Math.sin(t * 0.9 + l.phase) * l.swing,
          l.y + Math.sin(t * 1.3 + l.phase * 1.7) * 0.035,
          l.z
        );
        dummy.rotation.set(Math.sin(t * 1.1 + l.phase) * 0.16, 0, Math.cos(t * 0.8 + l.phase) * 0.12);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lanternMesh.setMatrixAt(i, dummy.matrix);
      }
      lanternMesh.instanceMatrix.needsUpdate = true;
    }
  }

  return { group, update };
}
