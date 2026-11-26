// The sky: a gradient dome, the sun disc, drifting cloud puffs and the
// scene lights, all retinted per time of day so dawn, noon and dusk each
// read as their own hour. The dome is a shader sphere that never moves
// with the camera, so the horizon stays put while the plane flies.
import * as THREE from 'three';
import { LIGHTING } from './config.js';
import { createRandom, degToRad } from './random.js';

function cloudTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const blobs = [
    [70, 80, 46], [120, 66, 56], [175, 80, 48], [100, 92, 40], [150, 94, 42],
  ];
  for (const [x, y, r] of blobs) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.4)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return new THREE.CanvasTexture(canvas);
}

export function createSky(scene, random, timeOfDay) {
  const light = LIGHTING[timeOfDay] ?? LIGHTING.noon;
  const group = new THREE.Group();
  group.name = 'sky';

  // Gradient dome (BackSide sphere with a three-stop vertical gradient).
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(light.sky.top) },
      mid: { value: new THREE.Color(light.sky.mid) },
      low: { value: new THREE.Color(light.sky.low) },
    },
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 top; uniform vec3 mid; uniform vec3 low;
      varying vec3 vPos;
      void main() {
        float h = normalize(vPos).y;
        vec3 c = h > 0.18 ? mix(mid, top, smoothstep(0.18, 0.75, h))
                          : mix(low, mid, smoothstep(-0.08, 0.18, h));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(4200, 24, 16), skyMat);
  dome.name = 'sky-dome';
  group.add(dome);

  // Sun: a bright disc plus a soft halo sprite, placed by elevation/azimuth.
  const sunDir = new THREE.Vector3(
    Math.sin(degToRad(light.sun.azimuth)) * Math.cos(degToRad(light.sun.elevation)),
    Math.sin(degToRad(light.sun.elevation)),
    -Math.cos(degToRad(light.sun.azimuth)) * Math.cos(degToRad(light.sun.elevation)),
  ).normalize();
  const sun = new THREE.Mesh(
    new THREE.CircleGeometry(90, 32),
    new THREE.MeshBasicMaterial({ color: light.sun.color, fog: false }),
  );
  sun.position.copy(sunDir).multiplyScalar(3900);
  sun.lookAt(0, 0, 0);
  sun.name = 'sun-disc';
  group.add(sun);
  const haloTex = (() => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,240,200,0.9)');
    g.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
  })();
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: haloTex, transparent: true, opacity: 0.85, fog: false, depthWrite: false,
  }));
  halo.position.copy(sunDir).multiplyScalar(3850);
  halo.scale.set(700, 700, 1);
  group.add(halo);

  // Lights: one warm sun directional light plus a hemisphere fill.
  const sunLight = new THREE.DirectionalLight(light.sun.color, light.sun.intensity);
  sunLight.position.copy(sunDir).multiplyScalar(1200);
  sunLight.name = 'sun-light';
  const hemi = new THREE.HemisphereLight(light.hemi.sky, light.hemi.ground, light.hemi.intensity);
  hemi.name = 'hemisphere-light';
  group.add(sunLight, hemi);

  // Fog matched to the horizon colour, so the island melts into the sky.
  scene.fog = new THREE.Fog(light.sky.fog, light.fogNear, light.fogFar);
  scene.background = new THREE.Color(light.sky.fog);

  // Clouds: soft billboards drifting slowly across the island.
  const tex = cloudTexture();
  const clouds = [];
  for (let i = 0; i < 26; i += 1) {
    const mat = new THREE.SpriteMaterial({
      map: tex, transparent: true, opacity: 0.75 + random() * 0.2, depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    const angle = random() * Math.PI * 2;
    const radius = 200 + random() * 1100;
    sprite.position.set(
      Math.cos(angle) * radius,
      260 + random() * 260,
      Math.sin(angle) * radius,
    );
    const s = 180 + random() * 260;
    sprite.scale.set(s, s * 0.45, 1);
    sprite.userData.drift = 2 + random() * 3;
    clouds.push(sprite);
    group.add(sprite);
  }

  scene.add(group);

  function update(dt, time, wind) {
    for (const cloud of clouds) {
      cloud.position.x += (wind.x * 0.6 + cloud.userData.drift) * dt;
      if (cloud.position.x > 1500) cloud.position.x = -1500;
    }
    dome.position.copy(cameraTarget());
    sun.position.copy(sunDir).multiplyScalar(3900).add(dome.position);
    halo.position.copy(sunDir).multiplyScalar(3850).add(dome.position);
  }

  // The dome follows the camera target so the pilot never flies out of it.
  let target = new THREE.Vector3();
  function cameraTarget() {
    return target;
  }
  function follow(position) {
    target.copy(position);
  }

  return { group, sunDir, light, update, follow };
}
