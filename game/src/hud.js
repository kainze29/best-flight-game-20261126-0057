// The DOM HUD: the numbers a pilot reads at a glance (altitude, speed,
// heading, vertical speed), the mission checklist, fuel and damage bars,
// the throttle lever and the message banner. The 3D cockpit panel holds
// the same numbers as dials; this is the readable overlay on top.
import { clamp } from './random.js';

const MS_TO_KT = 1.94384;

export function createHud(document) {
  const el = {};
  for (const id of [
    'hud-alt', 'hud-spd', 'hud-hdg', 'hud-vs', 'hud-thr-fill', 'hud-thr-label',
    'hud-fuel-fill', 'hud-dmg-fill', 'hud-score', 'hud-mission', 'hud-objective',
    'hud-rings', 'hud-banner', 'hud-hint', 'hud-next', 'hud-clock', 'hud-warn',
  ]) {
    el[id] = document.getElementById(id);
  }

  function fmtHdg(rad) {
    return String(Math.round(((rad * 180 / Math.PI) % 360 + 360) % 360)).padStart(3, '0');
  }

  function update(flight, mission, cameraMode, time) {
    const f = flight.state;
    const m = mission.state();
    const kt = Math.round(f.speed * MS_TO_KT);
    const altFt = Math.max(0, Math.round(f.position.y * 3.28084));
    el['hud-alt'].textContent = `${altFt.toLocaleString('en-US')} FT`;
    el['hud-spd'].textContent = `${kt} KT`;
    el['hud-hdg'].textContent = `${fmtHdg(f.heading)}°`;
    const vs = f.verticalSpeed * 196.85;
    el['hud-vs'].textContent = `${vs >= 0 ? '+' : ''}${Math.round(vs)} FPM`;
    el['hud-vs'].style.color = vs < -800 ? '#ff5a4d' : '#e8f4ff';
    el['hud-thr-fill'].style.height = `${Math.round(f.throttle * 100)}%`;
    el['hud-thr-label'].textContent = `THR ${Math.round(f.throttle * 100)}%`;
    el['hud-fuel-fill'].style.width = `${clamp(m.fuel, 0, 100)}%`;
    el['hud-fuel-fill'].style.background = m.fuel < 20 ? '#ff5a4d' : '#37e08a';
    el['hud-dmg-fill'].style.width = `${clamp(m.damage, 0, 100)}%`;
    el['hud-score'].textContent = String(m.score).padStart(5, '0');
    el['hud-mission'].textContent = m.mission.name;
    const done = m.targetIndex;
    const total = m.targets.length;
    el['hud-rings'].textContent = total === 0 ? '—' : `${done}/${total}`;
    el['hud-clock'].textContent = `${String(Math.floor(m.elapsed / 60)).padStart(2, '0')}:${String(Math.floor(m.elapsed % 60)).padStart(2, '0')}`;
    el['hud-objective'].textContent = m.done
      ? 'All targets done — land on the strip!'
      : m.next
        ? `Next: ${m.next.label} · ${Math.round(Math.hypot(f.position.x - m.next.position.x, f.position.y - m.next.position.y, f.position.z - m.next.position.z))} m`
        : 'Take off and fly the course.';
    if (m.next) {
      const dx = m.next.position.x - f.position.x;
      const dz = m.next.position.z - f.position.z;
      const bearing = ((Math.atan2(dx, -dz) * 180 / Math.PI) % 360 + 360) % 360;
      let rel = ((bearing - (f.heading * 180 / Math.PI) + 540) % 360) - 180;
      const arrow = rel > 45 ? '↗' : rel < -45 ? '↖' : rel > 10 ? '→' : rel < -10 ? '←' : '↑';
      el['hud-next'].textContent = `${arrow} ${String(Math.round(bearing)).padStart(3, '0')}°`;
    } else {
      el['hud-next'].textContent = '✓';
    }
    const banner = m.message || (f.stalled ? 'STALL — nose down, throttle up!' : '');
    el['hud-banner'].textContent = banner;
    el['hud-banner'].style.opacity = banner ? '1' : '0';
    const warnings = [];
    if (m.fuel < 20) warnings.push('LOW FUEL');
    if (f.stalled) warnings.push('STALL');
    if (m.damage >= 60) warnings.push('DAMAGE');
    el['hud-warn'].textContent = warnings.join(' · ');
    el['hud-warn'].style.opacity = warnings.length ? '1' : '0';
    el['hud-hint'].textContent = cameraMode === 'cockpit'
      ? 'C camera · ↑↓ pitch · ←→ bank · Shift/Ctrl throttle · F flaps · X drop · P pause'
      : 'C cockpit view · ↑↓ pitch · ←→ bank · Shift/Ctrl throttle · F flaps · X drop · P pause';
    void time;
  }

  function showScreen(name, data) {
    for (const screen of ['screen-title', 'screen-complete', 'screen-crashed']) {
      const node = document.getElementById(screen);
      if (node) node.style.display = screen === name ? 'flex' : 'none';
    }
    if (name === 'screen-complete' && data) {
      document.getElementById('complete-score').textContent = String(data.score);
      document.getElementById('complete-detail').textContent =
        `Landing ${data.quality} · time bonus ${data.timeBonus} · damage −${data.damageCost} · ${Math.floor(data.time / 60)}:${String(Math.floor(data.time % 60)).padStart(2, '0')}`;
    }
    if (name === 'screen-crashed' && data) {
      document.getElementById('crashed-reason').textContent = data.reason || 'The Bromo Runner is down.';
      document.getElementById('crashed-score').textContent = `Score ${data.score}`;
    }
  }

  return { update, showScreen };
}
