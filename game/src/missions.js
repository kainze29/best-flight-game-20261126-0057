// The mission director: which target is next, what the pilot has done,
// fuel and damage as decisions, and the score. One mission at a time;
// finishing means every target done AND wheels on the runway.
import { MISSIONS, SCORE, PLANE } from './config.js';
import { clamp } from './random.js';

export function createMissions(onEvent) {
  let mission = MISSIONS[0];
  let targetIndex = 0;
  let targets = [];
  let score = 0;
  let fuel = PLANE.fuelCapacity;
  let damage = 0;
  let elapsed = 0;
  let status = 'ready'; // ready | flying | complete | crashed | out-of-fuel
  let message = '';
  let messageUntil = 0;
  let dropDone = false;
  let landedAt = 0;

  function load(index) {
    mission = MISSIONS[index];
    targetIndex = 0;
    score = 0;
    fuel = mission.fuel;
    damage = 0;
    elapsed = 0;
    status = 'ready';
    dropDone = false;
    landedAt = 0;
    targets = [];
    return mission;
  }

  function bindTargets(courseTargets) {
    targets = courseTargets;
  }

  function start() {
    status = 'flying';
    showMessage(`${mission.name} — ${mission.brief}`, 6);
    onEvent?.('start', { mission: mission.id });
  }

  function showMessage(text, seconds = 4) {
    message = text;
    messageUntil = elapsed + seconds;
  }

  function nextTarget() {
    return targets[targetIndex] ?? null;
  }

  function targetsDone() {
    return targetIndex >= targets.length;
  }

  // Called every fixed step while flying: fuel, damage, target checks.
  function update(dt, flight, course) {
    if (status !== 'flying') return;
    elapsed += dt;
    const f = flight.state;

    // Fuel: the throttle is the budget. Empty tanks end the sortie.
    const burn = PLANE.fuelBurnIdle + (PLANE.fuelBurn - PLANE.fuelBurnIdle) * f.throttle;
    fuel -= burn * dt;
    if (fuel <= 0) {
      fuel = 0;
      if (!f.onGround) {
        status = 'out-of-fuel';
        onEvent?.('out-of-fuel', { score });
        return;
      }
    }
    if (fuel < 20 && Math.floor(elapsed * 2) % 2 === 0) {
      showMessage('LOW FUEL — bring her home.', 1);
    }

    // A scrape against the ground costs the airframe.
    if (f.scrape) {
      f.scrape = false;
      damage = clamp(damage + 18, 0, 100);
      showMessage(`Ground scrape — damage ${Math.round(damage)}%.`, 3);
      onEvent?.('scrape', { damage });
      if (damage >= 100) {
        status = 'crashed';
        onEvent?.('crashed', { reason: 'Airframe gave out after too many scrapes.', score });
        return;
      }
    }
    if (f.stalled && Math.floor(elapsed * 2) % 2 === 0) {
      showMessage('STALL — nose down, throttle up!', 1);
    }

    // Target check: close enough to the next ring, gate or drop point.
    const target = nextTarget();
    if (target) {
      const dx = f.position.x - target.position.x;
      const dy = f.position.y - target.position.y;
      const dz = f.position.z - target.position.z;
      const dist = Math.hypot(dx, dy, dz);
      const hit = target.kind === 'drop'
        ? Math.hypot(dx, dz) < target.radius && f.position.y < 160
        : dist < target.radius + 12; // a generous thread: the ring reads as flown
      if (hit) {
        if (target.kind === 'drop') {
          // The crate only counts when the pilot drops it (see dropCrate).
          // Flying over the point just arms the drop.
          if (!target.armed) {
            target.armed = true;
            showMessage('Over the drop point — press X to drop the crate.', 4);
          }
        } else {
          targetIndex += 1;
          const points = target.kind === 'ring' ? SCORE.ring : SCORE.gate;
          score += points;
          course.markDone(target);
          course.setNext(targetIndex);
          showMessage(
            target.kind === 'ring'
              ? `Ring ${target.index + 1} — +${points}`
              : `${target.label} served — +${points}`,
            3,
          );
          onEvent?.('target', { kind: target.kind, index: target.index, score });
          if (targetsDone()) {
            showMessage('All targets done — land on the coastal strip!', 6);
            onEvent?.('targets-done', { score });
          }
        }
      }
    }

    // A rough-field touchdown costs the airframe a little.
    if (f.roughField) {
      f.roughField = false;
      damage = clamp(damage + 10, 0, 100);
      showMessage('Down in a field — the strip is what counts. Take off again!', 4);
    }

    // Landing completes the mission only when the work is done AND the
    // wheels are on the runway.
    if (f.landed && !landedAt) {
      landedAt = elapsed;
      const onStrip = flight.isOnRunway(f.position.x, f.position.z);
      if (targetsDone() && onStrip) {
        const align = flight.runwayAlignment();
        const quality = Math.round(
          SCORE.landingBase * align.headingScore * 0.6
          + SCORE.landingBase * align.centreScore * 0.4,
        );
        const timeBonus = Math.max(0, Math.round((mission.parSeconds - elapsed) * SCORE.timeBonusPerSecond));
        const damageCost = Math.round(damage * SCORE.damagePenalty);
        score += quality + timeBonus - damageCost;
        status = 'complete';
        onEvent?.('complete', {
          score, quality, timeBonus, damageCost,
          time: elapsed, damage, fuel,
        });
      } else if (!onStrip) {
        showMessage('That is a field, not the strip — take off and land on the runway!', 6);
        onEvent?.('landed-early', { score });
      } else {
        showMessage('You landed early — the mission is not done. Take off and finish it!', 6);
        onEvent?.('landed-early', { score });
      }
    }

    if (f.crashed) {
      status = 'crashed';
      onEvent?.('crashed', { reason: f.crashReason, score });
    }
  }

  function dropCrate(flight) {
    const target = nextTarget();
    if (status !== 'flying' || !target || target.kind !== 'drop') return false;
    const f = flight.state;
    const dx = f.position.x - target.position.x;
    const dz = f.position.z - target.position.z;
    if (Math.hypot(dx, dz) < target.radius && f.position.y < 200) {
      targetIndex += 1;
      dropDone = true;
      score += SCORE.drop;
      onEvent?.('drop', { score });
      showMessage(`Crate away over ${target.label} — +${SCORE.drop}`, 4);
      return true;
    }
    showMessage('Not over the drop point yet.', 2);
    return false;
  }

  // Shot staging only: mark every target done, as if the pilot flew them all.
  function completeAllTargets(course) {
    for (const target of targets) {
      if (!target.done) {
        score += target.kind === 'ring' ? SCORE.ring : target.kind === 'gate' ? SCORE.gate : SCORE.drop;
        course.markDone(target);
      }
    }
    targetIndex = targets.length;
  }
  function takeoffAgain(flight) {
    // After an early landing the pilot can take off and finish the job.
    if (status !== 'flying') return;
    const f = flight.state;
    f.landed = false;
    f.onGround = false;
    f.rolling = false;
    f.throttle = 0.7;
    landedAt = 0;
    showMessage('Rolling again — finish the mission.', 3);
  }

  function state() {
    return {
      mission, targetIndex, targets, score, fuel, damage, elapsed,
      status, message: elapsed < messageUntil ? message : '',
      next: nextTarget(), done: targetsDone(), dropDone,
    };
  }

  load(0);
  return {
    load, bindTargets, start, update, dropCrate, takeoffAgain, state,
    showMessage, completeAllTargets, MISSIONS,
  };
}
