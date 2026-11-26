// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps, and the renderer paints what is there. The game moves
// between five screens: title, flying, paused, mission complete and crashed.
// ?seed=N fixes the island. ?mission=0|1|2 picks the opening mission.
// ?shot=cover|cockpit|landing|complete stages that scene instead of running
// the loop, paints it and sets window.__SHOT_READY for a screenshot.
import * as THREE from 'three';
import { STEP, MISSIONS, RUNWAY, BEST_KEY } from './config.js';
import { createRandom, degToRad } from './random.js';
import { createTerrain } from './terrain.js';
import { createSky } from './sky.js';
import { buildPlaneMesh } from './aircraft.js';
import { createCourse } from './rings.js';
import { createFlight } from './physics.js';
import { createMissions } from './missions.js';
import { createInstruments } from './instruments.js';
import { createAudio } from './audio.js';
import {
  createInput, ACTION_CONFIRM, ACTION_PAUSE, ACTION_CAMERA,
  ACTION_RESTART, ACTION_MUTE, ACTION_DROP,
} from './input.js';
import { createHud } from './hud.js';
import { stageShot, playMission } from './shots.js';

const MAX_FRAME = 0.25;
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot') || '';
const test = params.get('test') || '';
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 7;
const missionParam = Number.parseInt(params.get('mission') ?? '', 10);
const openingMission = Number.isInteger(missionParam) && missionParam >= 0 && missionParam < 3
  ? missionParam
  : 0;

const canvas = document.getElementById('game');
const statusLine = document.getElementById('status');
const random = createRandom(seed);

// ---- Renderer, scene, camera. ----
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(shot ? 1 : Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 6000);
camera.rotation.order = 'YXZ';
scene.add(camera);

// ---- World: one island, one sky per mission, one course per mission. ----
const terrain = createTerrain(scene, random, 'dawn');
let sky = null;
let course = null;
function rebuildSky(timeOfDay) {
  if (sky) scene.remove(sky.group);
  sky = createSky(scene, random, timeOfDay);
}
function rebuildCourse(mission) {
  if (course) scene.remove(course.group);
  course = createCourse(scene, mission);
  missions.bindTargets(course.targets);
  course.setNext(0);
}

// ---- The aircraft and its parked twin by the hangar. ----
const plane = buildPlaneMesh();
scene.add(plane.group);
const parked = buildPlaneMesh();
parked.group.position.set(588, RUNWAY.elevation + 1.6, 736);
parked.group.rotation.y = degToRad(140);
scene.add(parked.group);

// ---- Cockpit panel: a canvas-textured board hung under the camera. ----
const instruments = createInstruments();
const panel = new THREE.Mesh(
  new THREE.PlaneGeometry(3.3, 0.96),
  new THREE.MeshBasicMaterial({ map: instruments.texture, transparent: true }),
);
panel.position.set(0, -0.48, -1.85);
panel.rotation.x = -0.08;
panel.visible = false;
camera.add(panel);

// ---- Simulation pieces. ----
const flight = createFlight(terrain.heightAt);
const audio = createAudio();
const input = createInput(canvas);
const hud = createHud(document);
let selectedMission = openingMission;
let screen = 'title';
let cameraMode = 'chase';
let simTime = 0;
let best = 0;
try { best = Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0; } catch { best = 0; }

const missions = createMissions((event, data) => {
  if (event === 'target') audio.chime();
  else if (event === 'scrape') audio.thud();
  else if (event === 'drop') audio.chime();
  else if (event === 'complete') {
    audio.fanfare();
    screen = 'complete';
    hud.showScreen('screen-complete', data);
    if (data.score > best) {
      best = data.score;
      try { window.localStorage.setItem(BEST_KEY, String(best)); } catch { /* private mode */ }
    }
    announce(`Mission complete. Score ${data.score}.`);
  } else if (event === 'crashed') {
    audio.thud();
    screen = 'crashed';
    hud.showScreen('screen-crashed', data);
    announce(`Crashed. ${data.reason}`);
  } else if (event === 'out-of-fuel') {
    screen = 'crashed';
    hud.showScreen('screen-crashed', { reason: 'Out of fuel — the engine quit over the island.', score: data.score });
    announce('Out of fuel.');
  }
});

function announce(message) {
  statusLine.textContent = message;
}

function buildMission(index) {
  selectedMission = index;
  const mission = missions.load(index);
  rebuildSky(mission.timeOfDay);
  rebuildCourse(mission);
  flight.reset(mission.start);
  syncPlaneMesh();
  document.querySelectorAll('[data-mission]').forEach((node) => {
    node.classList.toggle('selected', Number(node.dataset.mission) === index);
  });
  const bestNode = document.getElementById('best-score');
  if (bestNode) bestNode.textContent = best > 0 ? `Best score: ${best}` : '';
}

function startMission(index) {
  buildMission(index);
  missions.start();
  screen = 'flying';
  hud.showScreen('');
  audio.resume();
  announce(`${MISSIONS[index].name}. ${MISSIONS[index].brief}`);
}

function windNow() {
  const mission = missions.state().mission;
  const gust = mission.wind.gust * Math.sin(simTime * 0.9) * 0.6
    + mission.wind.gust * Math.sin(simTime * 0.37 + 2) * 0.4;
  return { x: mission.wind.x + gust, z: mission.wind.z + gust * 0.6 };
}

function syncPlaneMesh() {
  const f = flight.state;
  plane.group.position.copy(f.position);
  plane.group.rotation.order = 'YXZ';
  plane.group.rotation.y = Math.PI - f.heading;
  plane.group.rotation.x = -f.pitch;
  plane.group.rotation.z = -f.roll;
  plane.prop.rotation.z += (8 + f.throttle * 46) * STEP;
  const blink = Math.sin(simTime * 6) > 0 ? 3.2 : 0.4;
  plane.navLights.tail.material.emissiveIntensity = blink;
}

const camPos = new THREE.Vector3(0, 80, 200);
const camTarget = new THREE.Vector3();
const tmpVec = new THREE.Vector3();

function updateCamera(dt) {
  const f = flight.state;
  const fwd = flight.forward();
  if (screen === 'title') {
    const angle = simTime * 0.07;
    const px = RUNWAY.centre.x + Math.sin(angle) * 26;
    const pz = RUNWAY.centre.z + Math.cos(angle) * 26;
    camPos.set(px, RUNWAY.elevation + 9, pz);
    camera.position.copy(camPos);
    camera.lookAt(RUNWAY.centre.x, RUNWAY.elevation + 3, RUNWAY.centre.z);
    camera.rotateZ(0);
    return;
  }
  if (cameraMode === 'cockpit') {
    tmpVec.copy(f.position).addScaledVector(fwd, 1.6);
    tmpVec.y += 1.6;
    camera.position.copy(tmpVec);
    tmpVec.copy(f.position).addScaledVector(fwd, 40);
    camera.lookAt(tmpVec);
    camera.rotateZ(-f.roll * 0.12);
    return;
  }
  // Chase: behind and above, smoothed, looking ahead of the nose. A big
  // jump (a teleport, a staged shot) snaps instead of gliding for seconds.
  tmpVec.copy(f.position).addScaledVector(fwd, -10.5);
  tmpVec.y += 3.8;
  if (camPos.distanceTo(tmpVec) > 60) camPos.copy(tmpVec);
  else {
    const k = 1 - Math.exp(-5 * Math.max(dt, STEP));
    camPos.lerp(tmpVec, k);
  }
  camera.position.copy(camPos);
  camTarget.copy(f.position).addScaledVector(fwd, 20);
  camTarget.y += 1.2;
  camera.lookAt(camTarget);
  camera.rotateZ(-f.roll * 0.18);
}

function stepWorld(dt, stickInput) {
  simTime += dt;
  const wind = windNow();
  flight.step(stickInput, wind, dt);
  missions.update(dt, flight, course);
  syncPlaneMesh();
  terrain.update(dt, simTime, wind);
  sky.update(dt, simTime, wind);
  course.update(simTime);
  if (cameraMode === 'cockpit') instruments.draw(flight, missions, simTime);
  audio.update(flight.state.throttle, flight.state.speed, flight.state.stalled);
  hud.update(flight, missions, cameraMode, simTime);
}

function renderFrame(dt = STEP) {
  updateCamera(dt);
  sky.follow(camera.position);
  renderer.render(scene, camera);
}

function handleActions() {
  const actions = input.takeActions();
  if (actions & ACTION_MUTE) {
    const muted = audio.toggleMute();
    announce(muted ? 'Sound off.' : 'Sound on.');
  }
  if (actions & ACTION_CAMERA) {
    cameraMode = cameraMode === 'chase' ? 'cockpit' : 'chase';
    panel.visible = cameraMode === 'cockpit';
    plane.cabinParts.forEach((part) => { part.visible = cameraMode !== 'cockpit'; });
    announce(cameraMode === 'cockpit' ? 'Cockpit view.' : 'Chase view.');
  }
  if (actions & ACTION_DROP && screen === 'flying') {
    missions.dropCrate(flight);
  }
  if (actions & ACTION_PAUSE) {
    if (screen === 'flying') {
      screen = 'paused';
      announce('Paused.');
    } else if (screen === 'paused') {
      screen = 'flying';
      announce('Flying.');
    }
  }
  if (actions & ACTION_RESTART && screen !== 'title') {
    startMission(selectedMission);
  }
  if (actions & ACTION_CONFIRM) {
    audio.resume();
    if (screen === 'title') startMission(selectedMission);
    else if (screen === 'complete' || screen === 'crashed') startMission(selectedMission);
    else if (screen === 'paused') screen = 'flying';
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, MAX_FRAME);
  last = now;
  handleActions();
  if (screen === 'flying') {
    accumulator += dt;
    while (accumulator >= STEP) {
      stepWorld(STEP, input.stick());
      accumulator -= STEP;
    }
  } else if (screen === 'title') {
    // The island lives behind the title: smoke rises, clouds drift.
    simTime += dt;
    terrain.update(dt, simTime, windNow());
    sky.update(dt, simTime, windNow());
    course.update(simTime);
    plane.group.position.set(RUNWAY.centre.x, RUNWAY.elevation + 1.6, RUNWAY.centre.z);
    plane.group.rotation.set(0, Math.PI - degToRad(320), 0);
  }
  renderFrame(dt);
}

let last = performance.now();
let accumulator = 0;

// Title-screen mission cards and end-screen buttons.
document.querySelectorAll('[data-mission]').forEach((node) => {
  node.addEventListener('click', () => {
    audio.resume();
    startMission(Number(node.dataset.mission));
  });
});
document.querySelectorAll('[data-action]').forEach((node) => {
  node.addEventListener('click', () => {
    const action = node.dataset.action;
    if (action === 'restart') startMission(selectedMission);
    else if (action === 'title') {
      screen = 'title';
      buildMission(selectedMission);
      hud.showScreen('screen-title');
      announce('Bromo Sky Run. Pick a mission.');
    } else if (action === 'next-mission') {
      startMission((selectedMission + 1) % MISSIONS.length);
    }
  });
});
window.addEventListener('keydown', (event) => {
  if (screen !== 'title') return;
  if (event.code === 'Digit1') buildMission(0);
  if (event.code === 'Digit2') buildMission(1);
  if (event.code === 'Digit3') buildMission(2);
});
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === 'flying') {
    screen = 'paused';
    announce('Paused.');
  }
});

// Test hooks for the automated playtest (?test=1 and the shot driver).
window.__GAME = {
  state() {
    const f = flight.state;
    const m = missions.state();
    return {
      screen, cameraMode,
      x: f.position.x, y: f.position.y, z: f.position.z,
      heading: ((f.heading * 180 / Math.PI) % 360 + 360) % 360,
      pitch: f.pitch, roll: f.roll,
      speed: f.speed, speedKt: f.speed * 1.94384,
      throttle: f.throttle, verticalSpeed: f.verticalSpeed,
      fuel: m.fuel, damage: m.damage, score: m.score,
      status: m.status, mission: m.mission.id,
      targetIndex: m.targetIndex, targets: m.targets.length,
      next: m.next ? m.next.label : null,
      crashed: f.crashed, landed: f.landed, onGround: f.onGround,
      stalled: f.stalled, elapsed: m.elapsed,
    };
  },
  start(index) { startMission(index); },
  setCamera(mode) {
    cameraMode = mode;
    panel.visible = mode === 'cockpit';
    plane.cabinParts.forEach((part) => { part.visible = mode !== 'cockpit'; });
  },
};

// ---- Boot. ----
buildMission(openingMission);
if (test === 'mission') {
  // Automated end-to-end playtest (?test=mission&mission=N): the autopilot
  // flies the whole mission, rings and landing included, then reports.
  const missionIndex = Number.parseInt(params.get('mission') ?? '0', 10) || 0;
  if (missionIndex !== selectedMission) buildMission(missionIndex);
  screen = 'flying';
  hud.showScreen('');
  missions.start();
  const shotCtx = {
    flight, missions, course,
    setCameraMode(mode) {
      cameraMode = mode;
      panel.visible = mode === 'cockpit';
      plane.cabinParts.forEach((part) => { part.visible = mode !== 'cockpit'; });
    },
    stepWorld(dt, stickInput) { stepWorld(dt, stickInput); },
    renderFrame() { renderFrame(STEP); },
    groundHeight(x, z) { return terrain.heightAt(x, z); },
    wind() { return windNow(); },
    runwayThreshold() {
      const dir = {
        x: Math.sin(degToRad(RUNWAY.headingDeg)),
        z: -Math.cos(degToRad(RUNWAY.headingDeg)),
      };
      return {
        x: RUNWAY.centre.x + dir.x * (RUNWAY.length / 2),
        z: RUNWAY.centre.z + dir.z * (RUNWAY.length / 2),
        y: RUNWAY.elevation + 2,
      };
    },
    runwayApproachDir() {
      return { x: Math.sin(degToRad(320)), z: -Math.cos(degToRad(320)) };
    },
  };
  window.__TEST_RESULT = playMission(shotCtx, 900);
  for (let i = 0; i < 4; i += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    renderFrame(STEP);
  }
  window.__SHOT_READY = true;
} else if (shot) {
  // Screenshot mode: no loop, no audio. Stage the scene, paint, flag ready.
  const shotMission = { cockpit: 1, landing: 0, complete: 0, cover: 0 }[shot] ?? 0;
  if (shotMission !== selectedMission) buildMission(shotMission);
  screen = 'flying';
  hud.showScreen('');
  missions.start();
  stageShot(shot, {
    flight, missions, course,
    setCameraMode(mode) {
      cameraMode = mode;
      panel.visible = mode === 'cockpit';
      plane.cabinParts.forEach((part) => { part.visible = mode !== 'cockpit'; });
    },
    stepWorld(dt, stickInput) { stepWorld(dt, stickInput); },
    renderFrame() { renderFrame(STEP); },
    groundHeight(x, z) { return terrain.heightAt(x, z); },
    wind() { return windNow(); },
    runwayThreshold() {
      const dir = {
        x: Math.sin(degToRad(RUNWAY.headingDeg)),
        z: -Math.cos(degToRad(RUNWAY.headingDeg)),
      };
      return {
        x: RUNWAY.centre.x + dir.x * (RUNWAY.length / 2),
        z: RUNWAY.centre.z + dir.z * (RUNWAY.length / 2),
        y: RUNWAY.elevation + 2,
      };
    },
    runwayApproachDir() {
      return { x: Math.sin(degToRad(320)), z: -Math.cos(degToRad(320)) };
    },
  });
  // Paint through the compositor: a few animation frames so the canvas is
  // actually presented before the screenshot flag goes up (a synchronous
  // render during module evaluation never reaches the compositor).
  for (let i = 0; i < 4; i += 1) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    renderFrame(STEP);
  }
  // The mission-complete panel is shown by the complete event during staging.
  window.__SHOT_READY = true;
} else {
  hud.showScreen('screen-title');
  announce('Bromo Sky Run. Pick a mission.');
  requestAnimationFrame(frame);
}
