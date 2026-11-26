// The flight model: arcade with discipline. Speed comes from the throttle
// against drag, lift needs speed, banking turns the heading, and a slow
// plane sinks and stalls. The ground is the heightfield: touching it gently
// on the runway is a landing, touching it anywhere else hard is a crash.
import * as THREE from 'three';
import { PLANE, RUNWAY } from './config.js';
import { clamp, degToRad, angleDelta } from './random.js';

const G = 9.81;
const MS_TO_KT = 1.94384;

export function createFlight(heightAt) {
  const state = {
    position: new THREE.Vector3(0, 60, 0),
    heading: 0, // radians; 0 = north (-Z), grows clockwise
    pitch: 0, // radians; positive = nose up
    roll: 0, // radians; positive = bank right
    speed: 0, // m/s along the nose
    verticalSpeed: 0,
    throttle: 0,
    flaps: false,
    onGround: false,
    rolling: false,
    stalled: false,
    crashed: false,
    crashReason: '',
    landed: false,
    gearDown: true,
  };

  const runwayDir = {
    x: Math.sin(degToRad(RUNWAY.headingDeg)),
    z: -Math.cos(degToRad(RUNWAY.headingDeg)),
  };

  function forward() {
    return new THREE.Vector3(
      Math.sin(state.heading) * Math.cos(state.pitch),
      Math.sin(state.pitch),
      -Math.cos(state.heading) * Math.cos(state.pitch),
    );
  }

  function reset(start) {
    state.position.set(start.x, start.altitude, start.z);
    state.heading = degToRad(start.headingDeg);
    state.pitch = 0;
    state.roll = 0;
    state.speed = 42;
    state.verticalSpeed = 0;
    state.throttle = 0.55;
    state.flaps = false;
    state.onGround = false;
    state.rolling = false;
    state.stalled = false;
    state.crashed = false;
    state.crashReason = '';
    state.landed = false;
    state.scrape = false;
    state.roughField = false;
  }

  // input: { pitch: -1..1 (stick back = +), roll: -1..1, throttle: -1..1 delta,
  //   brakes: bool }, wind: { x, z }, dt in seconds.
  function step(input, wind, dt) {
    if (state.crashed) return state;

    // Throttle: a lever that moves, not a button that jumps.
    state.throttle = clamp(state.throttle + input.throttle * dt * 0.9, 0, 1);
    state.flaps = !!input.flaps;

    // Rolling out: throttle up and pull back to lift off again.
    if (state.onGround && state.speed > 30 && input.pitch > 0.3) {
      state.onGround = false;
      state.rolling = false;
      state.landed = false;
      state.pitch = 0.12;
      state.verticalSpeed = 2;
    }

    const stallSpeed = PLANE.stallSpeed * (state.flaps ? 0.82 : 1);
    const flying = state.speed > stallSpeed * 0.55;
    state.stalled = flying && state.speed < stallSpeed;

    // Pitch and roll answer the stick; authority fades near the stall.
    const authority = clamp((state.speed - 8) / 30, 0.25, 1) * (state.stalled ? 0.45 : 1);
    const targetPitch = clamp(input.pitch, -1, 1) * 0.42;
    const targetRoll = clamp(input.roll, -1, 1) * 1.15;
    state.pitch += (targetPitch - state.pitch) * Math.min(1, dt * 2.2 * authority);
    state.roll += (targetRoll - state.roll) * Math.min(1, dt * 2.6 * authority);
    // A stalled wing drops the nose on its own.
    if (state.stalled) state.pitch += (-0.25 - state.pitch) * Math.min(1, dt * 1.4);

    // Banking turns the heading; the turn tightens with bank and speed.
    const turnRate = Math.tan(state.roll) * (G / Math.max(state.speed, 12)) * 0.9;
    state.heading += turnRate * dt;

    // Speed: thrust minus drag, plus a little help (or hurt) from the slope.
    // Drag is tuned so full throttle levels at about the max speed.
    const thrust = state.throttle * PLANE.throttleAccel;
    const drag = 0.0034 * state.speed * state.speed + 0.8;
    let accel = thrust - drag - Math.sin(state.pitch) * G * 0.55;
    if (state.onGround) {
      accel = thrust - 2.2 - (input.brakes ? 14 : 0);
      if (state.speed < 2 && state.throttle < 0.1) accel = 0;
    }
    state.speed = Math.max(0, state.speed + accel * dt);
    if (state.speed > PLANE.maxSpeed) state.speed = PLANE.maxSpeed;

    // Vertical speed follows the nose when the wing flies; gravity wins slow.
    const climb = Math.sin(state.pitch) * state.speed;
    const liftFactor = clamp(state.speed / PLANE.stallSpeed, 0, 1);
    const sink = (1 - liftFactor) * 7;
    state.verticalSpeed = climb * liftFactor - sink;
    if (state.onGround) state.verticalSpeed = 0;
    // A parked plane still rolls: keep the rollout moving while on the ground.
    if (state.onGround) {
      const fwd = forward();
      state.position.x += (fwd.x * state.speed + wind.x) * dt;
      state.position.z += (fwd.z * state.speed + wind.z) * dt;
      const ground = heightAt(state.position.x, state.position.z);
      state.position.y = ground + PLANE.gearHeight;
      return state;
    }

    const fwd = forward();
    state.position.x += (fwd.x * state.speed + wind.x) * dt;
    state.position.z += (fwd.z * state.speed + wind.z) * dt;
    state.position.y += state.verticalSpeed * dt;

    // Keep the island in reach: a soft wall far out at sea turns you back
    // toward the centre. The approach to the strip starts outside the
    // island's corner, so the wall sits well beyond it.
    const distCentre = Math.hypot(state.position.x, state.position.z);
    if (distCentre > 2800) {
      const back = Math.atan2(-state.position.x, state.position.z);
      state.heading += angleDelta(state.heading, back) * Math.min(1, dt * 0.3);
    }

    // Ground contact.
    const ground = heightAt(state.position.x, state.position.z);
    const clearance = state.position.y - ground;
    const onRunway = isOnRunway(state.position.x, state.position.z);
    if (clearance <= PLANE.gearHeight) {
      const vs = -state.verticalSpeed;
      // How steep is the ground here? A gentle field forgives; a slope does not.
      const slope = Math.max(
        Math.abs(heightAt(state.position.x + 4, state.position.z) - ground),
        Math.abs(heightAt(state.position.x - 4, state.position.z) - ground),
        Math.abs(heightAt(state.position.x, state.position.z + 4) - ground),
        Math.abs(heightAt(state.position.x, state.position.z - 4) - ground),
      ) / 4;
      if (state.onGround) {
        state.position.y = ground + PLANE.gearHeight;
      } else if (onRunway && vs < 4.5 && state.speed < 62 && Math.abs(state.roll) < 0.5) {
        // A landing: wheels kiss the asphalt, rollout begins.
        state.onGround = true;
        state.rolling = true;
        state.position.y = ground + PLANE.gearHeight;
        state.pitch = 0;
        state.roll = 0;
        state.verticalSpeed = 0;
        state.landed = true;
      } else if (vs < 3.5 && state.speed < 42 && slope < 0.35) {
        // A rough-field touchdown: down in one piece, but it is not the
        // runway, so the mission is not done — take off and finish it.
        state.onGround = true;
        state.rolling = true;
        state.position.y = ground + PLANE.gearHeight;
        state.pitch = 0;
        state.roll = 0;
        state.verticalSpeed = 0;
        state.landed = true;
        state.roughField = true;
      } else if (vs < 2.5 && state.speed < 30) {
        // A gentle scrape on flat ground: bounce, take damage, keep flying.
        state.position.y = ground + PLANE.gearHeight + 0.5;
        state.verticalSpeed = Math.abs(state.verticalSpeed) * 0.4 + 2;
        state.speed *= 0.92;
        state.scrape = true;
      } else {
        state.crashed = true;
        state.crashReason = state.position.y <= 1
          ? 'Ditched in the sea.'
          : `Hit the ground at ${Math.round(state.speed * MS_TO_KT)} kt, sinking ${vs.toFixed(1)} m/s.`;
        state.position.y = Math.max(ground + 0.5, state.position.y);
      }
    }
    if (state.position.y < 0.5) {
      state.crashed = true;
      state.crashReason = 'Ditched in the sea.';
      state.position.y = 0.5;
    }
    return state;
  }

  function isOnRunway(x, z) {
    const rx = x - RUNWAY.centre.x;
    const rz = z - RUNWAY.centre.z;
    const along = rx * runwayDir.x + rz * runwayDir.z;
    const across = -rx * runwayDir.z + rz * runwayDir.x;
    return Math.abs(along) < RUNWAY.length / 2 && Math.abs(across) < RUNWAY.width / 2;
  }

  function runwayAlignment() {
    // 0..1: how close the nose is to the runway heading, and how centred.
    const rx = state.position.x - RUNWAY.centre.x;
    const rz = state.position.z - RUNWAY.centre.z;
    const along = rx * runwayDir.x + rz * runwayDir.z;
    const across = -rx * runwayDir.z + rz * runwayDir.x;
    const headingDiff = Math.abs(angleDelta(state.heading, degToRad(RUNWAY.headingDeg + 180)));
    const headingScore = clamp(1 - headingDiff / 0.5, 0, 1);
    const centreScore = clamp(1 - Math.abs(across) / (RUNWAY.width / 2), 0, 1);
    return { along, across, headingScore, centreScore, onRunway: isOnRunway(state.position.x, state.position.z) };
  }

  return { state, reset, step, forward, isOnRunway, runwayAlignment, MS_TO_KT };
}
