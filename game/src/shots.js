// The screenshot scenes behind ?shot=cover|cockpit|landing|complete. Each
// one plays the real game forward from a fresh world for a fixed number of
// steps, steered by a small autopilot (bank toward the next target, pitch
// for its height, throttle for cruise), so the frame is what real play
// looks like and the same seed always gives the same frame.
import { STEP, RUNWAY } from './config.js';
import { clamp, degToRad, angleDelta } from './random.js';

const SAMPLE = STEP;
const RUNWAY_CENTRE = RUNWAY.centre;
const RUNWAY_DIR = {
  x: Math.sin(degToRad(RUNWAY.headingDeg)),
  z: -Math.cos(degToRad(RUNWAY.headingDeg)),
};

// Steer the plane toward a point: bank into the turn, pitch for the height,
// and keep the speed up — a climbing plane that trades speed for height
// stalls, so the nose stays down until the wing is flying fast enough.
// Far from the target the autopilot also stays above the ground between
// here and there: a straight line over the volcano's flank is a crash.
function autopilotTo(flight, target, cruiseThrottle = 0.72, groundAt = null) {
  const f = flight.state;
  const dx = target.x - f.position.x;
  const dy = target.y - f.position.y;
  const dz = target.z - f.position.z;
  const wantHeading = Math.atan2(dx, -dz);
  const headingErr = angleDelta(f.heading, wantHeading);
  const distToTarget = Math.hypot(dx, dy, dz);
  // Slow down close in: a slower plane turns tighter and threads the ring.
  // Slow down harder still when the target is behind: a wide fast turn
  // bows the path off the direct line, and off the line is the mountain.
  // Close in, bank steep and go slow: that is how a ring gets threaded.
  const turningHard = Math.abs(headingErr) > 0.6;
  const closeIn = distToTarget < 200;
  const rollCap = closeIn ? 0.9 : turningHard ? 0.85 : 0.7;
  const roll = clamp(headingErr * 1.1, -rollCap, rollCap);
  // Terrain floor: the highest ground on the direct line, plus margin.
  // It only binds far out; close in, the ring's own height is the target.
  let floor = -Infinity;
  if (groundAt && distToTarget > 200) {
    for (let i = 1; i <= 5; i += 1) {
      const t = i / 5;
      const gx = f.position.x + dx * t;
      const gz = f.position.z + dz * t;
      floor = Math.max(floor, groundAt(gx, gz));
    }
    floor += 45;
  }
  // Look-ahead: the ground the nose is actually pointed at, 100-300 m out.
  // The turn bows the path off the direct line, so the line's floor is not
  // enough: if the ridge ahead is higher than the wing, climb now. Only
  // far out: close in, the ring itself is the target.
  let aheadFloor = -Infinity;
  if (groundAt && distToTarget > 200) {
    for (const ahead of [100, 200, 300]) {
      const ax = f.position.x + Math.sin(f.heading) * ahead;
      const az = f.position.z - Math.cos(f.heading) * ahead;
      aheadFloor = Math.max(aheadFloor, groundAt(ax, az));
    }
    aheadFloor += 45;
  }
  const wantAlt = Math.max(target.y, floor, aheadFloor);
  const altErr = wantAlt - f.position.y;
  const maxPitchUp = f.speed > 34 ? 0.35 : 0.14;
  let wantPitch = clamp(altErr * 0.012, -0.35, maxPitchUp);
  if (f.speed < 28) wantPitch = Math.min(wantPitch, -0.05);
  const pitch = clamp((wantPitch - f.pitch) * 2.2, -1, 1);
  // Close in, bank steep and go slow, but only once level with the ring:
  // a plane far below it cannot climb at slow speed, so it keeps its
  // speed until the height is right, then slows to thread the ring.
  const wantThrottle = turningHard ? 0.45
    : closeIn ? (Math.abs(altErr) > 30 ? 0.7 : 0.4)
    : altErr > 15 ? 0.92 : cruiseThrottle;
  const throttle = clamp((wantThrottle - f.throttle) * 3, -1, 1);
  return { pitch, roll, throttle, brakes: false, flaps: false };
}

function autopilotLand(flight, runwayPoint, groundAt, windAt = null) {
  const f = flight.state;
  // Aim at a carrot on the centreline 100 m ahead of the plane's own
  // along-track position: a fixed far aim point converges too slowly
  // (the angle shrinks as the plane gets closer), while a carrot keeps
  // the convergence angle wide until the plane is on the line. A short
  // carrot also fights the crosswind: the steady offset is the carrot
  // distance times the wind over the speed. And the carrot is shifted
  // upwind by the drift over the time to reach it, so the wind pushes
  // the plane onto the line instead of off it. Along grows toward the
  // threshold, and the plane flies the other way, so ahead is along
  // minus 100.
  const rx0 = f.position.x - RUNWAY_CENTRE.x;
  const rz0 = f.position.z - RUNWAY_CENTRE.z;
  const along = rx0 * RUNWAY_DIR.x + rz0 * RUNWAY_DIR.z;
  const lead = 100;
  const wind = windAt ? windAt() : { x: 0, z: 0 };
  const windAcross = -wind.x * RUNWAY_DIR.z + wind.z * RUNWAY_DIR.x;
  const aimAcross = -windAcross * (lead / Math.max(f.speed, 20));
  const aim = {
    x: RUNWAY_CENTRE.x + RUNWAY_DIR.x * (along - lead) - RUNWAY_DIR.z * aimAcross,
    z: RUNWAY_CENTRE.z + RUNWAY_DIR.z * (along - lead) + RUNWAY_DIR.x * aimAcross,
  };
  const dx = aim.x - f.position.x;
  const dz = aim.z - f.position.z;
  const wantHeading = Math.atan2(dx, -dz);
  const headingErr = angleDelta(f.heading, wantHeading);
  const roll = clamp(headingErr * 1.2, -0.8, 0.8);
  // Distance along the runway from the threshold, not the straight-line
  // distance to it: past the threshold the straight-line distance grows
  // again, which would raise the glidepath and climb the plane off the
  // runway instead of letting it touch down on it.
  const dist = Math.max(0, along - RUNWAY.length / 2);
  // A glidepath down to the threshold, never below a safety floor above
  // the ground ahead: the approach corridor is flat, so the path is
  // clean. The floor only binds on the approach: once over the strip the
  // ground is flat and the glidepath is safe, and a floor that looks
  // past the far end at the hills beyond it would climb the plane right
  // off the runway instead of letting it touch down.
  const aheadX = f.position.x + Math.sin(f.heading) * 90;
  const aheadZ = f.position.z - Math.cos(f.heading) * 90;
  const groundAhead = groundAt ? groundAt(aheadX, aheadZ) : 0;
  const glidepath = 6.5 + Math.max(0, dist - 60) * 0.10;
  let wantAlt = dist > 200 ? Math.max(glidepath, groundAhead + 15) : glidepath;
  // Off the centreline, hold altitude until lined up, but only while the
  // ground ahead is actually high: holding over the flat corridor is how
  // a landing becomes a flyover past the threshold.
  const rx = f.position.x - RUNWAY_CENTRE.x;
  const rz = f.position.z - RUNWAY_CENTRE.z;
  const across = Math.abs(-rx * RUNWAY_DIR.z + rz * RUNWAY_DIR.x);
  if (across > 40 && dist > 120 && groundAhead > 25) wantAlt = Math.max(wantAlt, f.position.y);
  const wantPitch = clamp((wantAlt - f.position.y) * 0.03, -0.3, 0.25);
  const pitch = clamp((wantPitch - f.pitch) * 2.4, -1, 1);
  const wantSpeed = dist < 200 ? 34 : 40;
  const throttle = clamp((wantSpeed - f.speed) * 0.08, -1, 1);
  return { pitch, roll, throttle, brakes: false, flaps: true };
}

// ctx: { flight, missions, course, setCameraMode, stepWorld, renderFrame,
//   wind, runwayThreshold }
export function stageShot(name, ctx) {
  const { flight, missions, course } = ctx;
  const mission = missions.state().mission;
  const start = mission.start;

  if (name === 'cockpit') {
    ctx.setCameraMode('cockpit');
    flight.reset(start);
    const gate = course.targets[0];
    const seconds = 34;
    for (let i = 0; i < seconds / SAMPLE; i += 1) {
      ctx.stepWorld(SAMPLE, autopilotTo(flight, gate.position, 0.72, ctx.groundHeight));
    }
  } else if (name === 'landing') {
    ctx.setCameraMode('chase');
    // Short final: on the extended centreline, 420 m out, descending.
    const threshold = ctx.runwayThreshold();
    const dir = ctx.runwayApproachDir();
    flight.reset({
      x: threshold.x - dir.x * 420,
      z: threshold.z - dir.z * 420,
      headingDeg: 320,
      altitude: 45,
    });
    flight.state.speed = 40;
    flight.state.throttle = 0.35;
    for (let i = 0; i < 11 / SAMPLE; i += 1) {
      ctx.stepWorld(SAMPLE, autopilotLand(flight, threshold, ctx.groundHeight, ctx.wind));
      if (flight.state.landed || flight.state.crashed) break;
    }
  } else if (name === 'complete') {
    ctx.setCameraMode('chase');
    // All targets done, rolling out on the strip after a good landing.
    missions.completeAllTargets(course);
    flight.reset({
      x: 620, z: 780, headingDeg: 320, altitude: 8,
    });
    const f = flight.state;
    f.onGround = true;
    f.rolling = true;
    f.landed = true;
    f.speed = 16;
    f.throttle = 0.05;
    f.position.y = 8;
    for (let i = 0; i < 3 / SAMPLE; i += 1) {
      ctx.stepWorld(SAMPLE, { pitch: 0, roll: 0, throttle: -0.4, brakes: true, flaps: false });
    }
  } else {
    // cover: dawn ring run, chasing the rings toward the caldera so the
    // volcano sits behind the plane and the next ring burns ahead. The
    // frame is taken the first moment the plane is level with a ring
    // ahead, not at a fixed second: a fixed second lands mid-turn, banked
    // hard, with the horizon tilted and the volcano a black wall.
    ctx.setCameraMode('chase');
    flight.reset(start);
    const ring = course.targets[1] ?? course.targets[0];
    const maxSeconds = 120;
    for (let i = 0; i < maxSeconds / SAMPLE; i += 1) {
      const target = missions.state().next ?? ring;
      ctx.stepWorld(SAMPLE, autopilotTo(flight, target.position, 0.78, ctx.groundHeight));
      if (missions.state().done) break;
      const f = flight.state;
      const seconds = i * SAMPLE;
      if (seconds < 15) continue;
      const dx = target.position.x - f.position.x;
      const dz = target.position.z - f.position.z;
      const dist = Math.hypot(dx, dz);
      const headingErr = Math.abs(angleDelta(f.heading, Math.atan2(dx, -dz)));
      if (Math.abs(f.roll) < 0.15 && dist < 400 && dist > 120 && headingErr < 0.3) break;
    }
  }

  // Paint a few frames so the shot is fully settled before the flag.
  for (let i = 0; i < 6; i += 1) ctx.renderFrame();
  return true;
}

// ---- End-to-end playtest: the autopilot flies a whole mission, rings and
// landing included, as fast as the fixed step allows. Returns a summary
// the test driver reads from window.__TEST_RESULT. ----
export function playMission(ctx, maxSeconds = 600) {
  const { flight, missions, course } = ctx;
  const mission = missions.state().mission;
  const threshold = ctx.runwayThreshold();
  const approachDir = ctx.runwayApproachDir();
  // The landing pattern is a procedure turn. The plane flies out to a
  // turn point far down the extended centreline, reverses there, and
  // then flies the final straight in. The final aims at the threshold
  // (a line, not a point): aiming at a point makes the plane orbit it
  // forever, because a circling plane never crosses the centreline
  // pointed down the runway.
  const turnPoint = {
    x: threshold.x - approachDir.x * 1600,
    y: 120,
    z: threshold.z - approachDir.z * 1600,
  };
  let landPhase = 0; // 0 = turn point, 1 = glidepath
  let goArounds = 0;
  let seconds = 0;
  const trace = [];
  for (; seconds < maxSeconds; seconds += SAMPLE) {
    const m = missions.state();
    if (m.status === 'complete' || m.status === 'crashed' || m.status === 'out-of-fuel') break;
    let input;
    if (m.done) {
      const f = flight.state;
      // Landing-pattern trace, every 2 s: position, height, heading, and
      // distance across the runway centreline, so a missed final can be
      // read instead of guessed.
      if (Math.round(seconds / SAMPLE) % 120 === 0) {
        const rx = f.position.x - RUNWAY_CENTRE.x;
        const rz = f.position.z - RUNWAY_CENTRE.z;
        trace.push({
          t: Math.round(seconds),
          phase: landPhase,
          x: Math.round(f.position.x), y: Math.round(f.position.y), z: Math.round(f.position.z),
          hdg: Math.round(((f.heading * 180) / Math.PI % 360 + 360) % 360),
          across: Math.round(-rx * RUNWAY_DIR.z + rz * RUNWAY_DIR.x),
          spd: Math.round(f.speed),
        });
      }
      // On the ground, brake to a stop: the landing autopilot would
      // otherwise keep the throttle up and roll the plane off the end
      // of the world.
      if (f.onGround) {
        input = { pitch: 0, roll: 0, throttle: -0.4, brakes: true, flaps: false };
      } else if (landPhase === 0) {
        input = autopilotTo(flight, turnPoint, 0.72, ctx.groundHeight);
        if (Math.hypot(f.position.x - turnPoint.x, f.position.z - turnPoint.z) < 250) landPhase = 1;
      } else {
        // Go around: close to the threshold but not lined up is a missed
        // approach, not a landing. Climb out to the turn point and fly
        // the procedure again; after two tries, commit to the best line.
        const trx = f.position.x - RUNWAY_CENTRE.x;
        const trz = f.position.z - RUNWAY_CENTRE.z;
        const tacross = Math.abs(-trx * RUNWAY_DIR.z + trz * RUNWAY_DIR.x);
        const tdist = Math.hypot(f.position.x - threshold.x, f.position.z - threshold.z);
        if (tdist < 250 && tacross > 40 && goArounds < 2) {
          goArounds += 1;
          landPhase = 0;
          input = autopilotTo(flight, turnPoint, 0.72, ctx.groundHeight);
        } else {
          input = autopilotLand(flight, threshold, ctx.groundHeight, ctx.wind);
        }
      }
      if (flight.state.onGround && flight.state.speed < 3) break;
    } else {
      const target = m.next;
      if (target && target.kind === 'drop' && target.armed) {
        missions.dropCrate(flight);
      }
      input = autopilotTo(flight, target.position, 0.78, ctx.groundHeight);
    }
    ctx.stepWorld(SAMPLE, input);
  }
  const m = missions.state();
  const f = flight.state;
  return {
    mission: mission.id, status: m.status, score: m.score,
    elapsed: Math.round(m.elapsed), targets: `${m.targetIndex}/${m.targets.length}`,
    fuel: Math.round(m.fuel), damage: Math.round(m.damage),
    crashed: f.crashed, crashReason: f.crashReason,
    landed: f.landed, onGround: f.onGround,
    x: Math.round(f.position.x), y: Math.round(f.position.y), z: Math.round(f.position.z),
    trace,
  };
}

export { degToRad };
