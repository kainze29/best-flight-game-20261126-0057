// Deterministic randomness: one seeded generator drives the terrain, the
// villages, the trees and the clouds, so the same seed always builds the
// same island. No Math.random anywhere in world building.
export function createRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth value noise on a 2D grid: cheap, seedable, good enough for hills.
export function makeNoise2D(random, grid = 64) {
  const values = new Float32Array((grid + 1) * (grid + 1));
  for (let i = 0; i < values.length; i += 1) values[i] = random();
  const fade = (t) => t * t * (3 - 2 * t);
  return function noise(x, y) {
    // Clamp to the grid: the island's falloff handles the sea, but the
    // plane (and the autopilot's look-ahead) can ask past the edge.
    const gx = clamp(x, 0, 1) * grid;
    const gy = clamp(y, 0, 1) * grid;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const fx = fade(gx - x0);
    const fy = fade(gy - y0);
    const x1 = Math.min(x0 + 1, grid);
    const y1 = Math.min(y0 + 1, grid);
    const v00 = values[y0 * (grid + 1) + x0];
    const v10 = values[y0 * (grid + 1) + x1];
    const v01 = values[y1 * (grid + 1) + x0];
    const v11 = values[y1 * (grid + 1) + x1];
    const a = v00 + (v10 - v00) * fx;
    const b = v01 + (v11 - v01) * fx;
    return a + (b - a) * fy;
  };
}

// Fractal brownian motion: several octaves of value noise, 0..1.
export function makeFbm(random, octaves = 4) {
  const layers = [];
  for (let i = 0; i < octaves; i += 1) {
    layers.push({ noise: makeNoise2D(random, 8 * (1 << i)), amp: 1 / (1 << i) });
  }
  let total = 0;
  for (const layer of layers) total += layer.amp;
  return function fbm(x, y) {
    let sum = 0;
    for (const layer of layers) sum += layer.amp * layer.noise(x, y);
    return sum / total;
  };
}

export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function degToRad(deg) {
  return (deg * Math.PI) / 180;
}

// Shortest signed turn from `from` to `to`, in radians, in (-PI, PI].
export function angleDelta(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}
