// The course furniture: gold rings to thread, green gates over the villages,
// and the drop marker for the storm rescue. The next target always burns
// brighter and throws a light pillar into the sky, so the pilot can find
// it from anywhere on the island.
import * as THREE from 'three';
import { PALETTE } from './config.js';

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

function numberTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(20,16,8,0.55)';
  ctx.beginPath();
  ctx.arc(64, 64, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffc93c';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = '#ffe9a0';
  ctx.font = 'bold 56px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 68);
  return new THREE.CanvasTexture(canvas);
}

export function createCourse(scene, mission) {
  const group = new THREE.Group();
  group.name = 'course';
  const glowTex = glowTexture();
  const targets = [];

  function makePillar(color) {
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 2.2, 260, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0.07, side: THREE.DoubleSide,
        depthWrite: false, blending: THREE.AdditiveBlending,
      }),
    );
    pillar.position.y = 130;
    return pillar;
  }

  mission.rings.forEach((ring, index) => {
    const holder = new THREE.Group();
    holder.position.set(ring.x, ring.y, ring.z);
    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(ring.r, 1.1, 12, 40),
      new THREE.MeshStandardMaterial({
        color: PALETTE.ringGold, emissive: PALETTE.ringGold, emissiveIntensity: 0.9,
        roughness: 0.3, metalness: 0.6,
      }),
    );
    // Face the ring across the course: toward the previous ring (or the start).
    const prev = index === 0 ? mission.start : mission.rings[index - 1];
    holder.lookAt(prev.x, prev.y, prev.z);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: PALETTE.ringGold, transparent: true, opacity: 0.55, depthWrite: false,
    }));
    glow.scale.set(ring.r * 3.4, ring.r * 3.4, 1);
    const badge = new THREE.Mesh(
      new THREE.PlaneGeometry(9, 9),
      new THREE.MeshBasicMaterial({ map: numberTexture(String(index + 1)), transparent: true, depthWrite: false }),
    );
    badge.position.y = ring.r + 8;
    const pillar = makePillar(PALETTE.ringGold);
    pillar.position.set(ring.x, ring.y, ring.z);
    pillar.visible = false;
    holder.add(torus, glow, badge);
    group.add(holder, pillar);
    targets.push({
      kind: 'ring', index, position: new THREE.Vector3(ring.x, ring.y, ring.z),
      radius: ring.r, mesh: holder, pillar, done: false, label: `Ring ${index + 1}`,
    });
  });

  mission.gates.forEach((gate, index) => {
    const holder = new THREE.Group();
    holder.position.set(gate.x, gate.y, gate.z);
    const frame = new THREE.Mesh(
      new THREE.TorusGeometry(gate.r, 1.2, 12, 40),
      new THREE.MeshStandardMaterial({
        color: PALETTE.gateGreen, emissive: PALETTE.gateGreen, emissiveIntensity: 0.9,
        roughness: 0.3, metalness: 0.5,
      }),
    );
    const prev = index === 0 ? mission.start : mission.gates[index - 1];
    holder.lookAt(prev.x, prev.y, prev.z);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: PALETTE.gateGreen, transparent: true, opacity: 0.5, depthWrite: false,
    }));
    glow.scale.set(gate.r * 3.2, gate.r * 3.2, 1);
    const badge = new THREE.Mesh(
      new THREE.PlaneGeometry(11, 11),
      new THREE.MeshBasicMaterial({ map: numberTexture(gate.village.slice(0, 2).toUpperCase()), transparent: true, depthWrite: false }),
    );
    badge.position.y = gate.r + 9;
    const pillar = makePillar(PALETTE.gateGreen);
    pillar.position.set(gate.x, gate.y, gate.z);
    pillar.visible = false;
    holder.add(frame, glow, badge);
    group.add(holder, pillar);
    targets.push({
      kind: 'gate', index, position: new THREE.Vector3(gate.x, gate.y, gate.z),
      radius: gate.r, mesh: holder, pillar, done: false, label: gate.village,
    });
  });

  let drop = null;
  if (mission.drop) {
    const d = mission.drop;
    const marker = new THREE.Group();
    marker.position.set(d.x, 40, d.z);
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(d.r, d.r, 1.2, 28),
      new THREE.MeshStandardMaterial({
        color: PALETTE.gateGreen, emissive: PALETTE.gateGreen, emissiveIntensity: 0.5,
        transparent: true, opacity: 0.75,
      }),
    );
    const pillar = makePillar(PALETTE.gateGreen);
    pillar.position.set(d.x, 40, d.z);
    marker.add(disc);
    group.add(marker, pillar);
    drop = {
      kind: 'drop', position: new THREE.Vector3(d.x, 0, d.z), radius: d.r,
      mesh: marker, pillar, done: false, label: d.name,
    };
    targets.push(drop);
  }

  scene.add(group);

  function setNext(activeIndex) {
    targets.forEach((t, i) => {
      const active = i === activeIndex && !t.done;
      t.pillar.visible = active;
      t.mesh.traverse((child) => {
        if (child.material && child.material.emissive) {
          child.material.emissiveIntensity = t.done ? 0.12 : active ? 1.6 : 0.9;
        }
      });
    });
  }

  function markDone(target) {
    target.done = true;
    target.pillar.visible = false;
    // A collected ring goes dim green: the pilot sees progress at a glance.
    target.mesh.traverse((child) => {
      if (child.material && child.material.emissive) {
        child.material.emissive.setHex(PALETTE.gateGreen);
        child.material.emissiveIntensity = 0.25;
        if (child.material.color) child.material.color.setHex(PALETTE.gateGreen);
      }
    });
  }

  function update(time) {
    for (const t of targets) {
      if (!t.done) {
        t.mesh.rotation.z += 0.0; // rings stay fixed; the glow pulses instead
        t.mesh.children.forEach((child) => {
          if (child.isSprite) child.material.opacity = 0.45 + Math.sin(time * 2.4) * 0.15;
        });
      }
    }
  }

  return { group, targets, drop, setNext, markDone, update };
}
