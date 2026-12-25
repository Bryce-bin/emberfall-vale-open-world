// Emberfall Vale — world definition: terrain heightfield, roads, river, lake,
// landmarks and every placed object (houses, trees, lamps, props).
// Coordinates: x east, z south (north is -z), y up. The vale spans about
// 240 x 240 units and can be crossed on foot, by cart, or by boat.

export const WORLD_RADIUS = 118;
export const WATER_Y = 0.25;

// Deterministic random source so the vale is the same every visit.
export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const dist2d = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

// The River Liss winds north-south through the middle of the vale.
export function riverCenterX(z) {
  return 18 + 10 * Math.sin(z / 30) + 4 * Math.sin(z / 11);
}
export const LAKE = { x: 60, z: -45, r: 20 };

export const LANDMARKS = [
  { id: 'village', name: 'Emberfall Village', x: -32, z: 28, icon: '⌂', color: '#ffd27a' },
  { id: 'windmill', name: 'Grainwind Mill', x: -62, z: -38, icon: '✦', color: '#ffe9a8' },
  { id: 'bridge', name: 'Stonebridge', x: 21, z: 8, icon: '═', color: '#cfe8ff' },
  { id: 'tower', name: 'Pinewatch Tower', x: 58, z: 60, icon: '♜', color: '#b8ffc9' },
  { id: 'lighthouse', name: 'Sunspire Lighthouse', x: 88, z: -58, icon: '☀', color: '#fff3b0' },
  { id: 'lake', name: 'Lake Mirren', x: 60, z: -45, icon: '~', color: '#9fd8ff' },
  { id: 'peak', name: 'Ember Peak Shrine', x: -80, z: -82, icon: '▲', color: '#ffb37a' },
  { id: 'dock', name: 'Liss Dock', x: 22, z: 20, icon: '⚓', color: '#cfe8ff' },
];
export const landmark = (id) => LANDMARKS.find((l) => l.id === id);

// Roads are polylines the player can follow between landmarks. The minimap
// draws the same lines, so the map always matches the world.
export const ROADS = [
  // Village -> Stonebridge -> fork to the lighthouse shore
  [[-32, 28], [-18, 20], [-4, 13], [8, 9], [21, 8], [34, 4], [46, -6], [54, -20], [66, -34], [78, -48], [88, -58]],
  // Village -> Grainwind Mill -> Ember Peak trail
  [[-32, 28], [-40, 12], [-48, -4], [-56, -22], [-62, -38], [-68, -54], [-75, -70], [-80, -82]],
  // Stonebridge -> Pinewatch Tower through the pines
  [[21, 8], [35, 21], [42, 35], [50, 48], [58, 60]],
  // Village south lane to the dock
  [[-32, 28], [-18, 30], [-2, 27], [12, 23], [22, 20]],
];

function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
export function distToRoads(x, z) {
  let best = 1e9;
  for (const road of ROADS)
    for (let i = 0; i < road.length - 1; i++)
      best = Math.min(best, distToSegment(x, z, road[i][0], road[i][1], road[i + 1][0], road[i + 1][1]));
  return best;
}

const gauss = (x, z, cx, cz, r, h) => h * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (2 * r * r));

// Terrain height at any point: rolling meadows, a carved river and lake,
// mountain walls to the north and west, the sea shore to the east.
export function heightAt(x, z) {
  let h = 3.6 + 1.5 * Math.sin(x * 0.045 + 1.3) + 1.3 * Math.cos(z * 0.05)
        + 0.9 * Math.sin((x + z) * 0.028) + 0.4 * Math.sin(x * 0.16) * Math.cos(z * 0.14);
  // Mountain rims and named hills
  if (z < -58) h += (( -z - 58) / 52) ** 2 * 40;
  if (x < -70) h += ((-x - 70) / 48) ** 2 * 30;
  if (z > 92) h += ((z - 92) / 30) ** 2 * 16;
  h += gauss(x, z, -80, -82, 19, 24);   // Ember Peak
  h += gauss(x, z, 88, -58, 15, 11);    // lighthouse headland
  h += gauss(x, z, -62, -38, 15, 7);    // mill hill
  h += gauss(x, z, 58, 60, 14, 5);      // tower hill
  h += gauss(x, z, -8, -52, 22, 6);     // north meadow rise
  // Flatten the village green and landmark pads so buildings sit level
  const pads = [[-32, 28, 27, 2.6], [-62, -38, 11, 8.6], [58, 60, 10, 7.4],
                [88, -58, 10, 13.2], [-80, -82, 9, 30.5]];
  for (const [px, pz, r, ph] of pads) {
    const d = dist2d(x, z, px, pz);
    if (d < r + 9) h = lerp(ph, h, smooth(r * 0.55, r + 9, d));
  }
  // Carve the river channel and the lake basin below water level
  const rd = Math.abs(x - riverCenterX(z));
  if (rd < 11) h = lerp(-1.5, h, smooth(4.5, 11, rd));
  const ld = dist2d(x, z, LAKE.x, LAKE.z);
  if (ld < LAKE.r + 8) h = lerp(-1.6, h, smooth(LAKE.r - 3, LAKE.r + 8, ld));
  // Eastern sea shore
  if (x > 98) h = lerp(h, -1.8, smooth(98, 112, x));
  return h;
}

// Ground the player stands on, including the arched Stonebridge deck.
export function groundAt(x, z) {
  let g = heightAt(x, z);
  if (Math.abs(z - 8) < 2.6 && x > 12 && x < 31) {
    const t = (x - 12) / 19;
    g = Math.max(g, 2.1 + Math.sin(t * Math.PI) * 1.7);
  }
  return g;
}
export function inWater(x, z) {
  const wet = Math.abs(x - riverCenterX(z)) < 6.5 ||
              dist2d(x, z, LAKE.x, LAKE.z) < LAKE.r + 1 || x > 101;
  return wet && heightAt(x, z) < WATER_Y - 0.1;
}

// ---- Placed objects -------------------------------------------------------
// Each object: {kind, x, z, y, rot, scale, tint, ...} drawn by render.js.
export function buildObjects() {
  const rng = makeRng(20261224);
  const objs = [];
  const add = (kind, x, z, extra = {}) =>
    objs.push({ kind, x, z, y: heightAt(x, z), rot: rng() * Math.PI * 2, scale: 1, tint: rng(), ...extra });

  // Village houses ring the green, doors facing the well
  const houseSpots = [[-44, 16], [-20, 15], [-46, 34], [-19, 38], [-38, 44],
                      [-26, 44], [-48, 25], [-16, 27], [-33, 12]];
  houseSpots.forEach(([x, z], i) => {
    const o = { kind: 'house', x, z, y: heightAt(x, z), scale: 0.9 + rng() * 0.45,
                tint: rng(), rot: Math.atan2(-32 - x, 28 - z), chimney: i % 2 === 0 };
    objs.push(o);
  });
  add('well', -32, 28, { rot: 0 });
  add('stall', -27, 23, { rot: 0.4 }); add('stall', -37, 24, { rot: -0.3 }); add('stall', -31, 34, { rot: 2.8 });
  add('cottage', -55, -31, { rot: 2.4 });            // mill keeper's cottage
  add('hut', 44, -30, { rot: 1.1 });                 // fisher hut on Lake Mirren
  add('windmill', -62, -38, { rot: 0.7, y: heightAt(-62, -38) });
  add('lighthouse', 88, -58, { rot: 0, y: heightAt(88, -58) });
  add('tower', 58, 60, { rot: 0.5, y: heightAt(58, 60) });
  add('shrine', -80, -82, { rot: 0.8, y: heightAt(-80, -82) });
  add('bridge', 21.5, 8, { rot: Math.PI / 2, y: 0 });
  add('dock', 22, 20, { rot: 1.2, y: 0 });
  add('campfire', -14, -46, {}); add('campfire', 44, 40, {}); add('campfire', 74, -34, {});

  // Signposts at road forks, naming where each route leads
  add('sign', -18, 20, { label: 'Stonebridge →' });
  add('sign', -40, 12, { label: 'Grainwind Mill ↑' });
  add('sign', 34, 4, { label: 'Pinewatch Tower ↓' });
  add('sign', 54, -20, { label: 'Sunspire Lighthouse →' });

  // Lamps light the roads after dusk
  for (const road of ROADS)
    for (let i = 0; i < road.length; i += 1) {
      const [x, z] = road[i];
      if (rng() < 0.75) add('lamp', x + (rng() - 0.5) * 5, z + (rng() - 0.5) * 5, {});
    }

  // Forest: dense pines in the south-east, broadleaf trees in the meadows.
  // Trees avoid roads, water, the village green and landmark pads.
  const clearOf = (x, z) =>
    distToRoads(x, z) > 4.2 && Math.abs(x - riverCenterX(z)) > 8 &&
    dist2d(x, z, LAKE.x, LAKE.z) > LAKE.r + 3 && dist2d(x, z, -32, 28) > 24 &&
    LANDMARKS.every((l) => dist2d(x, z, l.x, l.z) > 9) && heightAt(x, z) > 0.7;
  let planted = 0, guard = 0;
  while (planted < 330 && guard++ < 6000) {
    const inForest = rng() < 0.55;
    const x = inForest ? 26 + rng() * 62 : -105 + rng() * 205;
    const z = inForest ? 24 + rng() * 72 : -95 + rng() * 195;
    if (!clearOf(x, z)) continue;
    add(inForest || z < -30 ? 'pine' : 'tree', x, z, { scale: 0.8 + rng() * 0.9 });
    planted++;
  }
  for (let i = 0; i < 70; i++) {
    const x = -110 + rng() * 215, z = -100 + rng() * 200;
    if (heightAt(x, z) > 0.4 && distToRoads(x, z) > 3.4)
      add('rock', x, z, { scale: 0.5 + rng() * 1.6 });
  }
  // Meadow flowers and grass tufts (drawn only when near)
  for (let i = 0; i < 420; i++) {
    const x = -100 + rng() * 195, z = -90 + rng() * 185;
    if (heightAt(x, z) > 0.8 && distToRoads(x, z) > 2.4)
      add(rng() < 0.45 ? 'flowers' : 'grass', x, z, { scale: 0.7 + rng() * 0.8 });
  }
  // Fences, hay bales, barrels and crates dress the village and farms
  for (let i = 0; i < 16; i++) add('fence', -52 + i * 2.6, 48 + Math.sin(i) * 0.6, { rot: Math.PI / 2 });
  for (let i = 0; i < 9; i++) add('hay', -58 + rng() * 26, 52 + rng() * 14, {});
  for (let i = 0; i < 14; i++) add(rng() < 0.5 ? 'barrel' : 'crate', -44 + rng() * 24, 14 + rng() * 28, {});
  return objs;
}

// Ember shards: glowing collectibles scattered off the beaten path.
export const SHARD_SPOTS = [
  [-14, 40], [-46, 2], [-58, -16], [2, -18], [38, 16], [48, 44],
  [66, 72], [44, -34], [72, -24], [-24, -58], [-70, -62], [6, 58],
];

// Region names shown as a banner when the player arrives somewhere new.
export function regionAt(x, z) {
  for (const l of LANDMARKS) if (dist2d(x, z, l.x, l.z) < 17) return l.name;
  if (x > 30 && z > 26) return 'Pinewatch Forest';
  if (z < -58 || x < -72) return 'The Ember Highlands';
  if (Math.abs(x - riverCenterX(z)) < 12) return 'River Liss';
  if (x > 92) return 'Sunspire Shore';
  return 'Emberfall Vale';
}
