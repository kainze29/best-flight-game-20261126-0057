// The island of Bromo: one heightfield mesh (volcano, valleys, lake, beach),
// the sea, the coastal airstrip, three villages, a lighthouse and the forest.
// heightAt(x, z) is the single source of truth for ground height: the mesh,
// the physics and the villages all read it, so nothing ever floats or sinks.
import * as THREE from 'three';
import { WORLD, RUNWAY, PALETTE } from './config.js';
import { makeFbm, clamp, lerp } from './random.js';

const VOLCANO = { x: -100, z: -80, radius: 560, height: 420, crater: 110, craterDepth: 70 };
const LAKE = { x: 330, z: 330, radius: 190, floor: 18, water: 26 };
const LIGHTHOUSE = { x: -780, z: 620 };

function smoothstep(a, b, t) {
  const x = clamp((t - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
}

export function createHeightfield(random) {
  const fbm = makeFbm(random, 4);
  const forestNoise = makeFbm(random, 3);
  const runwayDir = {
    x: Math.sin((RUNWAY.headingDeg * Math.PI) / 180),
    z: -Math.cos((RUNWAY.headingDeg * Math.PI) / 180),
  };

  function heightAt(x, z) {
    const half = WORLD.size / 2;
    const distCentre = Math.hypot(x, z) / half;
    const island = 1 - smoothstep(0.62, 1.05, distCentre);
    const hills = fbm(x / WORLD.size + 0.5, z / WORLD.size + 0.5);
    let h = island * (24 + hills * 150);

    // The volcano cone, with its crater scooped out.
    const dv = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
    if (dv < VOLCANO.radius) {
      const cone = VOLCANO.height * Math.pow(1 - dv / VOLCANO.radius, 1.35);
      h = Math.max(h, cone);
      if (dv < VOLCANO.crater) h -= VOLCANO.craterDepth * (1 - dv / VOLCANO.crater);
    }

    // The crater lake basin, east of the volcano.
    const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
    if (dl < LAKE.radius) {
      const dip = LAKE.floor + (1 - smoothstep(0, LAKE.radius, dl)) * 0;
      h = lerp(h, Math.min(h, LAKE.floor + 14), smoothstep(LAKE.radius, LAKE.radius * 0.4, dl));
      if (dl < LAKE.radius * 0.75) h = Math.min(h, LAKE.floor + 6);
      void dip;
    }

    // Beach: ease low ground down to the sand.
    if (h < 10 && island > 0.02) h = lerp(3.5, h, smoothstep(0, 10, h));
    // Under the sea the ground falls away.
    if (island <= 0.02) h = lerp(h, -14, smoothstep(0.02, -0.12, island));

    // Flatten the airstrip, plus a cleared approach corridor reaching out
    // past the south-east threshold, so the final approach is over flat
    // ground at the strip's own elevation.
    const rx = x - RUNWAY.centre.x;
    const rz = z - RUNWAY.centre.z;
    const along = rx * runwayDir.x + rz * runwayDir.z;
    const across = -rx * runwayDir.z + rz * runwayDir.x;
    const alongLimit = along >= 0 ? RUNWAY.length / 2 + 260 : RUNWAY.length / 2 + 60;
    const acrossAbs = Math.abs(across);
    // Fully flat for 60 m either side of the centreline (the strip plus its
    // shoulders), then a long blend out to 200 m: a plane a little wide of
    // the pavement must still be over ground it can land on, not a hill.
    const acrossEdge = acrossAbs < 60 ? 1 : smoothstep(0, 1, (200 - acrossAbs) / 140);
    const inStrip =
      along < alongLimit && along > -(RUNWAY.length / 2 + 60)
      && acrossAbs < 200;
    if (inStrip) {
      const edge = Math.min(
        smoothstep(0, 1, (alongLimit - along) / 60),
        smoothstep(0, 1, (RUNWAY.length / 2 + 60 + along) / 60),
        acrossEdge,
      );
      h = lerp(h, RUNWAY.elevation, edge);
    }
    return h;
  }

  function groundInfo(x, z) {
    const h = heightAt(x, z);
    const e = 2;
    const slope = Math.max(
      Math.abs(heightAt(x + e, z) - h),
      Math.abs(heightAt(x - e, z) - h),
      Math.abs(heightAt(x, z + e) - h),
      Math.abs(heightAt(x, z - e) - h),
    ) / e;
    const dv = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
    const forest = forestNoise(x / WORLD.size + 0.5, z / WORLD.size + 0.5);
    return { h, slope, volcanoDist: dv, forest };
  }

  return { heightAt, groundInfo };
}

function canvasTexture(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

function softDotTexture() {
  return canvasTexture(128, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
}

function runwayTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#4a5058';
  ctx.fillRect(0, 0, 512, 64);
  ctx.fillStyle = '#e8e8e8';
  // Centreline dashes.
  for (let x = 16; x < 512; x += 48) ctx.fillRect(x, 30, 26, 4);
  // Threshold bars.
  for (let i = 0; i < 4; i += 1) {
    ctx.fillRect(8, 6 + i * 14, 26, 8);
    ctx.fillRect(478, 6 + i * 14, 26, 8);
  }
  // Runway number 14.
  ctx.fillStyle = '#f2f2f2';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('14', 52, 40);
  ctx.save();
  ctx.translate(460, 40);
  ctx.rotate(Math.PI);
  ctx.fillText('32', 0, 0);
  ctx.restore();
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  return tex;
}

export function createTerrain(scene, random, timeOfDay) {
  const { heightAt, groundInfo } = createHeightfield(random);
  const group = new THREE.Group();
  group.name = 'terrain';
  const animated = { smoke: [], beam: null, windsock: null };

  // ---- Ground mesh: displaced plane with painted vertex colours. ----
  const segments = 180;
  const geo = new THREE.PlaneGeometry(WORLD.size, WORLD.size, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cGrass = new THREE.Color(PALETTE.grass);
  const cGrassDry = new THREE.Color(PALETTE.grassDry);
  const cForest = new THREE.Color(PALETTE.forest);
  const cRock = new THREE.Color(PALETTE.rock);
  const cAsh = new THREE.Color(PALETTE.ash);
  const cSand = new THREE.Color(PALETTE.sand);
  const cBeach = new THREE.Color(PALETTE.beach);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const info = groundInfo(x, z);
    pos.setY(i, info.h);
    if (info.h < 7) tmp.copy(cBeach).lerp(cSand, clamp(info.h / 7, 0, 1));
    else if (info.volcanoDist < 300) tmp.copy(cAsh).lerp(cRock, clamp((info.volcanoDist - 140) / 160, 0, 1));
    else if (info.h > 210 || info.slope > 0.55) tmp.copy(cRock);
    else if (info.forest > 0.58) tmp.copy(cForest);
    else tmp.copy(cGrass).lerp(cGrassDry, clamp((info.h - 60) / 140, 0, 1) * 0.7);
    // Sea-of-sand ring at the volcano foot.
    if (info.volcanoDist >= 300 && info.volcanoDist < 430 && info.h < 130) {
      tmp.lerp(cSand, 0.55 * (1 - (info.volcanoDist - 300) / 130));
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }),
  );
  ground.name = 'island-ground';
  group.add(ground);

  // ---- Sea and crater lake. ----
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(7000, 7000),
    new THREE.MeshStandardMaterial({ color: PALETTE.sea, roughness: 0.25, metalness: 0.15 }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = WORLD.seaLevel;
  sea.name = 'sea';
  group.add(sea);
  const lake = new THREE.Mesh(
    new THREE.CircleGeometry(LAKE.radius * 0.72, 40),
    new THREE.MeshStandardMaterial({ color: PALETTE.lake, roughness: 0.15, metalness: 0.2 }),
  );
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(LAKE.x, LAKE.water, LAKE.z);
  lake.name = 'crater-lake';
  group.add(lake);

  // ---- Forest: instanced trunks and canopies on the green slopes. ----
  const trunkGeo = new THREE.CylinderGeometry(0.5, 0.8, 5, 5);
  const canopyGeo = new THREE.ConeGeometry(3.2, 9, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a4028, roughness: 1 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: PALETTE.forest, roughness: 1 });
  const treeSpots = [];
  let guard = 0;
  while (treeSpots.length < 520 && guard < 6000) {
    guard += 1;
    const x = (random() - 0.5) * (WORLD.size - 120);
    const z = (random() - 0.5) * (WORLD.size - 120);
    const info = groundInfo(x, z);
    if (info.h < 12 || info.h > 190 || info.slope > 0.4) continue;
    if (info.volcanoDist < 430) continue;
    const rx = x - RUNWAY.centre.x;
    const rz = z - RUNWAY.centre.z;
    if (Math.abs(rx) < 260 && Math.abs(rz) < 260) continue;
    treeSpots.push({ x, z, h: info.h, s: 0.7 + random() * 0.9 });
  }
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpots.length);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeSpots.length);
  const dummy = new THREE.Object3D();
  treeSpots.forEach((t, i) => {
    dummy.position.set(t.x, t.h + 2.5 * t.s, t.z);
    dummy.scale.setScalar(t.s);
    dummy.rotation.y = random() * Math.PI * 2;
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.set(t.x, t.h + (5 + 4.5) * t.s, t.z);
    dummy.updateMatrix();
    canopies.setMatrixAt(i, dummy.matrix);
  });
  trunks.name = 'forest-trunks';
  canopies.name = 'forest-canopies';
  group.add(trunks, canopies);

  // ---- Villages: houses with lit windows, one tower each. ----
  const villages = [
    { x: -420, z: 420, name: 'Kaliandra' },
    { x: 240, z: -560, name: 'Senduro' },
    { x: -640, z: -320, name: 'Ranupani' },
  ];
  const houseWall = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.9 });
  const houseRoof = new THREE.MeshStandardMaterial({ color: 0xa03a24, roughness: 0.9 });
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0x2a2018, emissive: 0xffb84d, emissiveIntensity: 1.6,
  });
  for (const village of villages) {
    const vg = new THREE.Group();
    vg.name = `village-${village.name.toLowerCase()}`;
    const count = 9 + Math.floor(random() * 4);
    for (let i = 0; i < count; i += 1) {
      const hx = village.x + (random() - 0.5) * 90;
      const hz = village.z + (random() - 0.5) * 90;
      const hy = heightAt(hx, hz);
      const house = new THREE.Group();
      const w = 7 + random() * 4;
      const d = 6 + random() * 3;
      const walls = new THREE.Mesh(new THREE.BoxGeometry(w, 4.5, d), houseWall);
      walls.position.y = 2.25;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(w, d) * 0.62, 3, 4), houseRoof);
      roof.position.y = 6;
      roof.rotation.y = Math.PI / 4;
      const win = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.1), windowMat);
      win.position.set(0, 2.4, d / 2 + 0.05);
      house.add(walls, roof, win);
      house.position.set(hx, hy, hz);
      house.rotation.y = random() * Math.PI * 2;
      vg.add(house);
    }
    // Village tower, so each village reads from the air.
    const tower = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(5, 16, 5), houseWall);
    shaft.position.y = 8;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(4.4, 4, 4), houseRoof);
    cap.position.y = 18;
    cap.rotation.y = Math.PI / 4;
    tower.add(shaft, cap);
    tower.position.set(village.x, heightAt(village.x, village.z), village.z);
    vg.add(tower);
    group.add(vg);
  }

  // ---- The airstrip: textured asphalt, edge lights, windsock, hangar. ----
  const strip = new THREE.Group();
  strip.name = 'airstrip';
  const stripDir = {
    x: Math.sin((RUNWAY.headingDeg * Math.PI) / 180),
    z: -Math.cos((RUNWAY.headingDeg * Math.PI) / 180),
  };
  const stripAngle = Math.atan2(stripDir.x, -stripDir.z);
  const asphalt = new THREE.Mesh(
    new THREE.PlaneGeometry(RUNWAY.length, RUNWAY.width),
    new THREE.MeshStandardMaterial({ map: runwayTexture(), roughness: 0.9 }),
  );
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.rotation.z = stripAngle;
  asphalt.position.set(RUNWAY.centre.x, RUNWAY.elevation + 0.15, RUNWAY.centre.z);
  strip.add(asphalt);
  const lightGeo = new THREE.SphereGeometry(1.0, 8, 6);
  const lightMat = new THREE.MeshStandardMaterial({
    color: 0x332200, emissive: 0xffc93c, emissiveIntensity: 3.2,
  });
  for (let d = -RUNWAY.length / 2; d <= RUNWAY.length / 2; d += 26) {
    for (const side of [-1, 1]) {
      const lx = RUNWAY.centre.x + stripDir.x * d + -stripDir.z * side * (RUNWAY.width / 2 + 3);
      const lz = RUNWAY.centre.z + stripDir.z * d + stripDir.x * side * (RUNWAY.width / 2 + 3);
      const lamp = new THREE.Mesh(lightGeo, lightMat);
      lamp.position.set(lx, RUNWAY.elevation + 0.8, lz);
      strip.add(lamp);
    }
  }
  // Approach lights: a row of white lamps reaching out past the
  // south-east threshold, so the strip reads from the air at once.
  const approachGeo = new THREE.SphereGeometry(0.9, 8, 6);
  const approachMat = new THREE.MeshStandardMaterial({
    color: 0x222222, emissive: 0xffffff, emissiveIntensity: 3.5,
  });
  for (let d = RUNWAY.length / 2 + 30; d <= RUNWAY.length / 2 + 210; d += 45) {
    for (const side of [-1, 1]) {
      const lx = RUNWAY.centre.x + stripDir.x * d + -stripDir.z * side * 7;
      const lz = RUNWAY.centre.z + stripDir.z * d + stripDir.x * side * 7;
      const lamp = new THREE.Mesh(approachGeo, approachMat);
      lamp.position.set(lx, RUNWAY.elevation + 1.2, lz);
      strip.add(lamp);
    }
  }
  // Windsock on a pole beside the strip.
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25, 0.3, 9, 6),
    new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.6 }),
  );
  pole.position.set(RUNWAY.centre.x + 42, RUNWAY.elevation + 4.5, RUNWAY.centre.z - 18);
  const sock = new THREE.Mesh(
    new THREE.ConeGeometry(1.1, 4.2, 8),
    new THREE.MeshStandardMaterial({ color: 0xff7a2a, roughness: 0.8, side: THREE.DoubleSide }),
  );
  sock.rotation.z = Math.PI / 2;
  sock.position.set(RUNWAY.centre.x + 42, RUNWAY.elevation + 8.6, RUNWAY.centre.z - 18);
  animated.windsock = sock;
  strip.add(pole, sock);
  // Hangar and fuel drums.
  const hangar = new THREE.Group();
  const hbody = new THREE.Mesh(
    new THREE.BoxGeometry(26, 9, 18),
    new THREE.MeshStandardMaterial({ color: 0xb8c0c8, roughness: 0.8 }),
  );
  hbody.position.y = 4.5;
  const hroof = new THREE.Mesh(
    new THREE.CylinderGeometry(9, 9, 26, 12, 1, false, 0, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x8a949e, roughness: 0.8 }),
  );
  hroof.rotation.z = Math.PI / 2;
  hroof.rotation.y = Math.PI / 2;
  hroof.position.y = 9;
  hangar.add(hbody, hroof);
  hangar.position.set(
    RUNWAY.centre.x - stripDir.z * 46, RUNWAY.elevation, RUNWAY.centre.z + stripDir.x * 46,
  );
  hangar.rotation.y = stripAngle;
  strip.add(hangar);
  const drumMat = new THREE.MeshStandardMaterial({ color: 0xc23a1e, roughness: 0.7 });
  for (let i = 0; i < 4; i += 1) {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 2.2, 10), drumMat);
    drum.position.set(
      RUNWAY.centre.x - stripDir.z * 34 + (i % 2) * 2.4,
      RUNWAY.elevation + 1.1,
      RUNWAY.centre.z + stripDir.x * 34 + Math.floor(i / 2) * 2.4,
    );
    strip.add(drum);
  }
  group.add(strip);

  // ---- Lighthouse at the storm-rescue drop point. ----
  const light = new THREE.Group();
  light.name = 'lighthouse';
  const towerMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.8 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xc23a1e, roughness: 0.8 });
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(3, 4.4, 22, 12), towerMat);
  tower.position.y = 11;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.9, 4, 12), bandMat);
  band.position.y = 14;
  const lampRoom = new THREE.Mesh(
    new THREE.CylinderGeometry(2.4, 2.4, 3, 10),
    new THREE.MeshStandardMaterial({ color: 0x223344, emissive: 0xffe9a0, emissiveIntensity: 1.2 }),
  );
  lampRoom.position.y = 23.5;
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(4, 60, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffe9a0, transparent: true, opacity: 0.16, side: THREE.DoubleSide,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }),
  );
  beam.rotation.z = Math.PI / 2;
  beam.position.set(30, 23.5, 0);
  const beamPivot = new THREE.Group();
  beamPivot.position.y = 23.5;
  beamPivot.add(beam);
  beam.position.set(30, 0, 0);
  animated.beam = beamPivot;
  light.add(tower, band, lampRoom, beamPivot);
  const lh = heightAt(LIGHTHOUSE.x, LIGHTHOUSE.z);
  light.position.set(LIGHTHOUSE.x, Math.max(lh, 2), LIGHTHOUSE.z);
  group.add(light);

  // ---- Volcano smoke: soft sprites rising from the crater. ----
  const smokeTex = softDotTexture();
  for (let i = 0; i < 14; i += 1) {
    const mat = new THREE.SpriteMaterial({
      map: smokeTex, color: 0x9a9a9a, transparent: true,
      opacity: 0.35, depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    const phase = random();
    sprite.userData.phase = phase;
    sprite.position.set(
      VOLCANO.x + (random() - 0.5) * 60,
      VOLCANO.height - VOLCANO.craterDepth + 20 + phase * 120,
      VOLCANO.z + (random() - 0.5) * 60,
    );
    const s = 30 + phase * 50;
    sprite.scale.set(s, s, 1);
    animated.smoke.push(sprite);
    group.add(sprite);
  }

  scene.add(group);

  function update(dt, time, wind) {
    for (const sprite of animated.smoke) {
      const p = sprite.userData.phase;
      const cycle = (time * 0.02 + p) % 1;
      sprite.position.y = VOLCANO.height - VOLCANO.craterDepth + 20 + cycle * 130;
      const s = 30 + cycle * 60;
      sprite.scale.set(s, s, 1);
      sprite.material.opacity = 0.38 * (1 - cycle);
      sprite.position.x = VOLCANO.x + Math.sin(time * 0.1 + p * 9) * 8 + cycle * wind.x * 4;
    }
    if (animated.beam) animated.beam.rotation.y = time * 0.5;
    if (animated.windsock) {
      animated.windsock.rotation.y = Math.atan2(wind.x, wind.z) + Math.sin(time * 0.7) * 0.12;
    }
  }

  return { group, heightAt, groundInfo, update, volcano: VOLCANO, lake: LAKE, lighthouse: LIGHTHOUSE };
}
