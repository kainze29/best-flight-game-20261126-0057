// The cockpit panel: a canvas texture painted every frame, so the gauges
// are alive, not drawn once. Artificial horizon, airspeed, altimeter,
// compass, fuel, RPM and warning lamps, backlit green like a flown panel.
import * as THREE from 'three';
import { clamp } from './random.js';

const PANEL_W = 1024;
const PANEL_H = 300;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createInstruments() {
  const canvas = document.createElement('canvas');
  canvas.width = PANEL_W;
  canvas.height = PANEL_H;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  texture.colorSpace = THREE.SRGBColorSpace;

  function drawGauge(cx, cy, r, label) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#0d1a12';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#3a4a3a';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r - 7, 0, Math.PI * 2);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#5a6a55';
    ctx.stroke();
    ctx.fillStyle = '#cfe8c0';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy + r - 14);
    ctx.restore();
  }

  function needle(cx, cy, r, angle, color = '#ffe9a0') {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(0, -r + 12);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawHorizon(cx, cy, r, pitch, roll) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-roll);
    const pitchPx = clamp(pitch, -0.6, 0.6) * r * 1.4;
    ctx.fillStyle = '#2a6fd0';
    ctx.fillRect(-r, -r - pitchPx, r * 2, r + pitchPx);
    ctx.fillStyle = '#7a5a34';
    ctx.fillRect(-r, -pitchPx, r * 2, r + pitchPx);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-r, -pitchPx);
    ctx.lineTo(r, -pitchPx);
    ctx.stroke();
    // Pitch ladder.
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    for (const deg of [-20, -10, 10, 20]) {
      const y = -pitchPx - (deg * Math.PI / 180) * r * 1.4;
      ctx.beginPath();
      ctx.moveTo(-16, y);
      ctx.lineTo(16, y);
      ctx.stroke();
    }
    ctx.restore();
    // Fixed wings marker.
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = '#ffc93c';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-r + 8, 0);
    ctx.lineTo(-14, 0);
    ctx.moveTo(14, 0);
    ctx.lineTo(r - 8, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#ffc93c';
    ctx.fill();
    ctx.restore();
    // Bezel + label.
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#3a4a3a';
    ctx.stroke();
    ctx.fillStyle = '#cfe8c0';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ATT', cx, cy + r - 14);
    ctx.restore();
  }

  // flight: the physics state; mission: the mission state (fuel, damage...).
  function draw(flight, mission, time) {
    const f = flight.state;
    const m = mission.state();
    ctx.clearRect(0, 0, PANEL_W, PANEL_H);
    // Panel body: dark leather with a green backlight wash.
    ctx.fillStyle = '#141a16';
    roundRect(ctx, 0, 0, PANEL_W, PANEL_H, 18);
    ctx.fill();
    const glow = ctx.createLinearGradient(0, 0, 0, PANEL_H);
    glow.addColorStop(0, 'rgba(120,255,170,0.10)');
    glow.addColorStop(1, 'rgba(120,255,170,0.02)');
    ctx.fillStyle = glow;
    roundRect(ctx, 0, 0, PANEL_W, PANEL_H, 18);
    ctx.fill();
    ctx.strokeStyle = '#2c3830';
    ctx.lineWidth = 3;
    roundRect(ctx, 2, 2, PANEL_W - 4, PANEL_H - 4, 16);
    ctx.stroke();

    const kt = f.speed * 1.94384;
    const altFt = Math.max(0, f.position.y * 3.28084);
    const hdg = ((f.heading * 180 / Math.PI) % 360 + 360) % 360;

    // Artificial horizon, centre-left.
    drawHorizon(150, 140, 92, f.pitch, f.roll);
    // Airspeed (left), altimeter (right).
    drawGauge(330, 140, 62, 'KNOTS');
    needle(330, 140, 62, -Math.PI * 0.75 + clamp(kt / 160, 0, 1) * Math.PI * 1.5);
    ctx.fillStyle = '#e8f4ff';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(Math.round(kt)), 330, 150);
    drawGauge(480, 140, 62, 'ALT FT');
    needle(480, 140, 62, -Math.PI * 0.75 + clamp(altFt / 5000, 0, 1) * Math.PI * 1.5);
    ctx.fillStyle = '#e8f4ff';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(String(Math.round(altFt / 10) * 10), 480, 150);

    // Compass strip across the middle-right.
    ctx.save();
    ctx.beginPath();
    ctx.rect(580, 60, 300, 60);
    ctx.clip();
    ctx.fillStyle = '#0d1a12';
    ctx.fillRect(580, 60, 300, 60);
    ctx.strokeStyle = '#3a4a3a';
    ctx.lineWidth = 3;
    ctx.strokeRect(580, 60, 300, 60);
    const points = ['N', '030', '060', 'E', '120', '150', 'S', '210', '240', 'W', '300', '330'];
    ctx.fillStyle = '#cfe8c0';
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (let i = 0; i < points.length; i += 1) {
      const deg = i * 30;
      let delta = ((deg - hdg + 540) % 360) - 180;
      const x = 730 + delta * 2.4;
      if (x < 560 || x > 900) continue;
      ctx.fillText(points[i], x, 88);
      ctx.fillRect(x - 1, 96, 2, 12);
    }
    // Lubber line.
    ctx.fillStyle = '#ffc93c';
    ctx.fillRect(728, 62, 4, 14);
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillStyle = '#e8f4ff';
    ctx.fillText(`${String(Math.round(hdg)).padStart(3, '0')}°`, 730, 140);
    ctx.restore();

    // Fuel and RPM bars, bottom-right.
    const bars = [
      { label: 'FUEL', value: m.fuel / 100, color: m.fuel < 20 ? '#ff5a4d' : '#37e08a' },
      { label: 'RPM', value: f.throttle, color: '#ffc93c' },
      { label: 'DMG', value: m.damage / 100, color: '#ff5a4d' },
    ];
    bars.forEach((bar, i) => {
      const y = 176 + i * 38;
      ctx.fillStyle = '#cfe8c0';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(bar.label, 580, y + 5);
      ctx.fillStyle = '#0d1a12';
      roundRect(ctx, 640, y - 8, 240, 16, 8);
      ctx.fill();
      ctx.fillStyle = bar.color;
      if (bar.value > 0.01) {
        roundRect(ctx, 640, y - 8, 240 * clamp(bar.value, 0, 1), 16, 8);
        ctx.fill();
      }
    });

    // Warning lamps.
    const lamps = [
      { label: 'STALL', on: f.stalled, color: '#ff5a4d' },
      { label: 'LOW FUEL', on: m.fuel < 20, color: '#ff9a2a' },
      { label: 'GEAR', on: f.onGround, color: '#37e08a' },
    ];
    lamps.forEach((lamp, i) => {
      const x = 920 + i * 0; // stacked vertically on the far right
      const y = 66 + i * 44;
      void x;
      ctx.beginPath();
      ctx.arc(940, y, 13, 0, Math.PI * 2);
      ctx.fillStyle = lamp.on ? lamp.color : '#1c2620';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#3a4a3a';
      ctx.stroke();
      if (lamp.on && (lamp.label === 'STALL' || lamp.label === 'LOW FUEL')) {
        ctx.globalAlpha = 0.5 + 0.5 * Math.sin(time * 8);
        ctx.beginPath();
        ctx.arc(940, y, 17, 0, Math.PI * 2);
        ctx.strokeStyle = lamp.color;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = '#cfe8c0';
      ctx.font = 'bold 12px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(lamp.label, 962, y + 4);
    });

    // Panel title, small, like a data plate.
    ctx.fillStyle = '#7a8a7a';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('BROMO RUNNER · PK-BSR', 24, 34);
    ctx.textAlign = 'right';
    ctx.fillText('BROMO SKY RUN', PANEL_W - 24, 34);

    texture.needsUpdate = true;
  }

  return { canvas, texture, draw };
}
