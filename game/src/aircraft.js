// The aircraft: a high-wing STOL bush plane built from primitives, cream
// with a volcano-red cheatline, spinning prop, nav lights and a PK-BSR
// registration. One builder makes the player's plane and the parked plane
// by the hangar; the player's copy also carries the prop disc and lights
// the animation loop spins and blinks.
import * as THREE from 'three';
import { PALETTE } from './config.js';

function registrationTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 64);
  ctx.fillStyle = '#2a2f36';
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PK-BSR', 128, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

export function buildPlaneMesh() {
  const cream = new THREE.MeshStandardMaterial({ color: PALETTE.planeCream, roughness: 0.55, metalness: 0.15 });
  const red = new THREE.MeshStandardMaterial({ color: PALETTE.planeRed, roughness: 0.55, metalness: 0.15 });
  const dark = new THREE.MeshStandardMaterial({ color: PALETTE.planeDark, roughness: 0.7, metalness: 0.2 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fd4e8, roughness: 0.15, metalness: 0.4 });
  const group = new THREE.Group();
  group.name = 'bromo-runner';

  // Fuselage: a tapered cylinder nose-to-tail, plus a rounded nose.
  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.55, 6.4, 12), cream);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.position.set(0, 0, 0);
  group.add(fuselage);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 10), red);
  nose.scale.set(1, 1, 0.7);
  nose.position.set(0, 0, 3.1);
  group.add(nose);
  // Red cheatline along the fuselage.
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.28, 5.6), red);
  stripe.position.set(0, -0.12, 0.2);
  group.add(stripe);

  // Cabin: glasshouse with a roof, over the wing roots.
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.85, 2.2), glass);
  cabin.position.set(0, 0.72, 0.4);
  group.add(cabin);
  const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.12, 2.3), red);
  cabinRoof.position.set(0, 1.18, 0.4);
  group.add(cabinRoof);

  // High wing: one long slab with a slight dihedral, red tips.
  const wing = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.22, 1.9), cream);
  wing.position.set(0, 1.28, 0.3);
  wing.rotation.z = 0.03;
  group.add(wing);
  for (const side of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.24, 1.92), red);
    tip.position.set(side * 5.05, 1.36, 0.3);
    group.add(tip);
    // Wing struts down to the fuselage.
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.1, 6), dark);
    strut.position.set(side * 1.9, 0.35, 0.35);
    strut.rotation.z = side * 0.5;
    group.add(strut);
  }

  // Tail: horizontal stabiliser, fin, red rudder.
  const tailplane = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.16, 1.1), cream);
  tailplane.position.set(0, 0.35, -3.0);
  group.add(tailplane);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.5, 1.2), red);
  fin.position.set(0, 0.95, -3.0);
  group.add(fin);

  // Propeller: spinner cone, two blades, and a translucent disc.
  const prop = new THREE.Group();
  prop.name = 'propeller';
  prop.position.set(0, 0, 3.55);
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.7, 10), red);
  spinner.rotation.x = Math.PI / 2;
  prop.add(spinner);
  for (const angle of [0, Math.PI]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.6, 0.08), dark);
    blade.position.set(0, 0, 0.1);
    const holder = new THREE.Group();
    holder.rotation.z = angle;
    holder.add(blade);
    prop.add(holder);
  }
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(1.45, 24),
    new THREE.MeshBasicMaterial({
      color: 0xcccccc, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false,
    }),
  );
  disc.position.set(0, 0, 0.15);
  disc.name = 'prop-disc';
  prop.add(disc);
  group.add(prop);

  // Fixed tundra gear: two big wheels and a tail wheel.
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 6), dark);
    leg.position.set(side * 0.9, -0.95, 0.9);
    leg.rotation.z = side * 0.25;
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.24, 8, 14), dark);
    wheel.position.set(side * 1.05, -1.45, 0.9);
    group.add(leg, wheel);
  }
  const tailWheel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.1, 8, 12), dark);
  tailWheel.position.set(0, -0.85, -2.9);
  group.add(tailWheel);

  // Registration decals on both flanks.
  const regTex = registrationTexture();
  for (const side of [-1, 1]) {
    const decal = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 0.55),
      new THREE.MeshBasicMaterial({ map: regTex, transparent: true, opacity: 0.95 }),
    );
    decal.position.set(side * 0.87, 0.05, -0.6);
    decal.rotation.y = side * Math.PI / 2;
    group.add(decal);
  }

  // Nav lights: red left, green right, white tail. Blinking strobe.
  const navLights = {};
  const lightDefs = [
    ['left', 0xff2a1e, -5.3, 1.36, 0.3],
    ['right', 0x2aff66, 5.3, 1.36, 0.3],
    ['tail', 0xffffff, 0, 0.5, -3.3],
  ];
  for (const [name, color, x, y, z] of lightDefs) {
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: 3 }),
    );
    lamp.position.set(x, y, z);
    group.add(lamp);
    navLights[name] = lamp;
  }

  return { group, prop, navLights, cabinParts: [cabin, cabinRoof] };
}
