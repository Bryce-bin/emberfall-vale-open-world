// Software 3D renderer on a 2D canvas: heightfield terrain mesh, road and
// river ribbons, boxy landmark buildings, billboard trees and characters,
// a full day cycle with sun, stars, lamps and the lighthouse beam.
// Everything is drawn from code — the game ships no image files at all.

import { heightAt, riverCenterX, ROADS, LAKE, WATER_Y, clamp, lerp, smooth, makeRng } from './world.js';

// ---- colour helpers -------------------------------------------------------
const rgb = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const scaleC = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
function hex(h) {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}

// Frame globals: projection basis, light level, fog colour.
let P = null, AMBIENT = 1, WARM = [1, 1, 1], FOG = [170, 205, 235], DAYLIGHT = 1;
function C(color, dist = 0) {
  let c = typeof color === 'string' ? hex(color) : color;
  c = [c[0] * AMBIENT * WARM[0], c[1] * AMBIENT * WARM[1], c[2] * AMBIENT * WARM[2]];
  if (dist > 48) c = mix(c, FOG, clamp((dist - 48) / 125, 0, 0.85));
  return rgb(c);
}

// ---- day cycle ------------------------------------------------------------
// dayT: 0.25 sunrise, 0.5 noon, 0.75 sunset. Returns sky + light for a time.
export function skyAt(dayT) {
  const elev = Math.sin((dayT - 0.25) * Math.PI * 2);
  const daylight = smooth(-0.12, 0.3, elev);
  const dusk = clamp(1 - Math.abs(elev) / 0.32, 0, 1) * (elev > -0.25 ? 1 : 0);
  const top = mix(mix([16, 22, 52], [64, 110, 190], dusk * 0.55), [62, 138, 224], daylight);
  const horizon = mix(mix([38, 42, 78], [255, 150, 84], dusk), [186, 224, 248], daylight);
  return { elev, daylight, dusk, top, horizon,
           ambient: 0.34 + 0.66 * daylight,
           warm: [1 + dusk * 0.14, 1 - dusk * 0.05, 1 - dusk * 0.22] };
}
export const daylightAt = (dayT) => skyAt(dayT).daylight;

// ---- terrain mesh (precomputed once) --------------------------------------
const STEP = 3.2, RANGE = 124, N = Math.floor((RANGE * 2) / STEP) + 1;
let terrainQuads = null;
function biomeColor(x, z, h, slope) {
  const n = Math.sin(x * 0.21 + z * 0.29) * 0.5 + Math.sin(x * 0.07 - z * 0.11) * 0.5;
  let c;
  if (h < 0.75) c = [196, 178, 128];                                   // shore sand
  else if (h > 24) c = [238, 242, 248];                                // snowcap
  else if (h > 16 || slope > 1.15) c = [128, 124, 130];                // bare rock
  else if (x > 28 && z > 24) c = [52, 104, 58];                        // pine forest floor
  else c = mix([92, 162, 74], [134, 190, 86], 0.5 + n * 0.5);         // meadow
  if (h >= 0.75 && h <= 16 && slope > 0.85) c = mix(c, [120, 112, 104], 0.5);
  return scaleC(c, 0.96 + n * 0.05);
}
function buildTerrain() {
  const verts = [];
  for (let j = 0; j < N; j++) {
    verts.push([]);
    for (let i = 0; i < N; i++) {
      const x = -RANGE + i * STEP, z = -RANGE + j * STEP;
      verts[j].push({ x, z, h: heightAt(x, z) });
    }
  }
  terrainQuads = [];
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const a = verts[j][i], b = verts[j][i + 1], c = verts[j + 1][i + 1], d = verts[j + 1][i];
    const hAvg = (a.h + b.h + c.h + d.h) / 4;
    const slope = Math.max(Math.abs(b.h - a.h), Math.abs(d.h - a.h)) / STEP;
    const shade = clamp(1 + ((a.h - c.h) / STEP) * 0.1, 0.84, 1.13); // sun-facing facets
    terrainQuads.push({ pts: [a, b, c, d], cx: (a.x + c.x) / 2, cz: (a.z + c.z) / 2,
                        color: scaleC(biomeColor((a.x + c.x) / 2, (a.z + c.z) / 2, hAvg, slope), shade) });
  }
}

// ---- projection -----------------------------------------------------------
function makeProjector(state, W, H) {
  const cam = state.camera;
  const look = { x: state.player.x + Math.sin(cam.yaw) * 5,
                 y: state.player.y + 2.4, z: state.player.z - Math.cos(cam.yaw) * 5 };
  let fx = look.x - cam.x, fy = look.y - cam.y, fz = look.z - cam.z;
  const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
  let rx = -fz, rz = fx;
  const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy; // up = right x forward, simplified below
  const up = { x: rz * 0 - 0 * fy, y: 0, z: 0 };
  // up = cross(right, forward)
  up.x = 0 * fz - rz * fy; up.y = rz * fx - rx * fz; up.z = rx * fy - 0 * fx;
  void ux; void uy; void uz;
  const focal = H * 1.02;
  return (x, y, z) => {
    const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
    const cz = dx * fx + dy * fy + dz * fz;
    if (cz < 0.6) return null;
    const cx = dx * rx + dz * rz;
    const cy = dx * up.x + dy * up.y + dz * up.z;
    return { x: W / 2 + (cx * focal) / cz, y: H / 2 - (cy * focal) / cz, z: cz, s: focal / cz };
  };
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}
function ellipse(ctx, x, y, rx, ry, fill) {
  ctx.beginPath(); ctx.ellipse(x, y, Math.max(rx, 0.1), Math.max(ry, 0.1), 0, 0, Math.PI * 2);
  ctx.fillStyle = fill; ctx.fill();
}
function shadow(ctx, p, r) {
  if (p) ellipse(ctx, p.x, p.y, r * p.s, r * 0.32 * p.s, 'rgba(20,40,25,0.30)');
}

// ---- sky, backdrop, terrain, water, roads ---------------------------------
function drawSky(ctx, state, W, H, sky) {
  const grad = ctx.createLinearGradient(0, 0, 0, H * 0.72);
  grad.addColorStop(0, rgb(sky.top));
  grad.addColorStop(1, rgb(sky.horizon));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // Stars fade in at night
  if (sky.daylight < 0.45) {
    const rng = makeRng(77);
    ctx.fillStyle = `rgba(255,255,255,${(0.45 - sky.daylight) * 1.6})`;
    for (let i = 0; i < 130; i++) ctx.fillRect(rng() * W, rng() * H * 0.5, 1.6, 1.6);
  }
  // Sun (or moon) travels east to west across the sky
  const az = (state.dayT - 0.25) * Math.PI; // 0 at sunrise in the east
  const sunDir = { x: Math.cos(az), y: Math.max(sky.elev, -0.4), z: -0.35 };
  const cam = state.camera;
  const sp = P(cam.x + sunDir.x * 300, cam.y + sunDir.y * 190 + 12, cam.z + sunDir.z * 300);
  if (sp && sky.elev > -0.18) {
    const glow = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, 130);
    glow.addColorStop(0, sky.dusk > 0.4 ? 'rgba(255,170,90,0.85)' : 'rgba(255,244,190,0.8)');
    glow.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sp.x - 130, sp.y - 130, 260, 260);
    ellipse(ctx, sp.x, sp.y, 26, 26, sky.dusk > 0.4 ? '#ffb066' : '#fff3c4');
  } else if (sp) {
    ellipse(ctx, sp.x, sp.y, 17, 17, '#e8ecf4');
    ellipse(ctx, sp.x - 7, sp.y - 4, 14, 14, rgb(sky.top));
  }
  // Drifting clouds as soft billboard puffs
  const rng = makeRng(1234);
  for (let i = 0; i < 16; i++) {
    const cx = -160 + rng() * 320 + ((state.time * 1.1 + i * 37) % 60);
    const cz = -170 + rng() * 300, cy = 58 + rng() * 26;
    const p = P(cx, cy, cz);
    if (!p || p.z > 320) continue;
    const w = (16 + rng() * 14) * p.s;
    ctx.fillStyle = `rgba(255,255,255,${0.5 * sky.daylight + 0.08})`;
    ellipse(ctx, p.x, p.y, w, w * 0.3, ctx.fillStyle);
    ellipse(ctx, p.x - w * 0.45, p.y + w * 0.08, w * 0.6, w * 0.22, ctx.fillStyle);
    ellipse(ctx, p.x + w * 0.5, p.y + w * 0.06, w * 0.65, w * 0.24, ctx.fillStyle);
  }
  // Far mountain silhouettes ring the vale (two hazy layers)
  for (const [radius, baseH, col, seed] of [[285, 46, mix(sky.horizon, [90, 110, 160], 0.55), 5],
                                             [235, 30, mix(sky.horizon, [70, 105, 120], 0.6), 9]]) {
    const ridge = [];
    for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.06) {
      const peak = baseH * (0.55 + 0.45 * Math.abs(Math.sin(a * 7 + seed)) + 0.3 * Math.sin(a * 13 + seed * 2));
      const seaSide = Math.sin(a) > 0.78; // open water to the east
      const p = P(Math.sin(a) * radius, seaSide ? 1 : peak, -Math.cos(a) * radius);
      if (p) ridge.push(p);
    }
    if (ridge.length < 2) continue;
    ridge.sort((p1, p2) => p1.x - p2.x);
    ctx.beginPath();
    ctx.moveTo(-40, H);
    for (const p of ridge) ctx.lineTo(p.x, p.y);
    ctx.lineTo(W + 40, H);
    ctx.closePath();
    ctx.fillStyle = rgb(mix(col, [30, 36, 66], 1 - sky.daylight));
    ctx.fill();
  }
}

function drawTerrain(ctx, W, H) {
  if (!terrainQuads) buildTerrain();
  const drawn = [];
  for (const q of terrainQuads) {
    const pts = [];
    let ok = true, zSum = 0;
    for (const v of q.pts) {
      const p = P(v.x, v.h, v.z);
      if (!p) { ok = false; break; }
      pts.push(p); zSum += p.z;
    }
    if (!ok) continue;
    const z = zSum / 4;
    if (z > 190) continue;
    if (pts.every((p) => p.x < -60 || p.x > W + 60 || p.y < -60 || p.y > H + 60)) continue;
    drawn.push({ pts, z, color: q.color });
  }
  drawn.sort((a, b) => b.z - a.z);
  for (const q of drawn) poly(ctx, q.pts, C(q.color, q.z));
}

function ribbon(ctx, points, width, yFn, color, W, H) {
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i], [bx, bz] = points[i + 1];
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1;
    const nx = (-dz / len) * width / 2, nz = (dx / len) * width / 2;
    const corners = [[ax + nx, az + nz], [ax - nx, az - nz], [bx - nx, bz - nz], [bx + nx, bz + nz]];
    const pts = corners.map(([x, z]) => P(x, yFn(x, z), z));
    if (pts.some((p) => !p)) continue;
    if (pts[0].z > 210) continue;
    poly(ctx, pts, typeof color === 'function' ? color(i) : C(color, pts[0].z));
  }
  void W; void H;
}

function drawRoadsAndWater(ctx, state, W, H) {
  // Dirt roads: dark edge ribbon under a sandy top ribbon
  for (const road of ROADS) {
    const pts = [];
    for (let i = 0; i < road.length - 1; i++) {
      const [ax, az] = road[i], [bx, bz] = road[i + 1];
      const steps = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 3.5));
      for (let sIdx = 0; sIdx < steps; sIdx++)
        pts.push([lerp(ax, bx, sIdx / steps), lerp(az, bz, sIdx / steps)]);
    }
    pts.push(road[road.length - 1]);
    ribbon(ctx, pts, 4.1, (x, z) => heightAt(x, z) + 0.07, [146, 118, 82], W, H);
    ribbon(ctx, pts, 3.3, (x, z) => heightAt(x, z) + 0.11, [204, 176, 124], W, H);
  }
  // River Liss, Lake Mirren and the eastern sea, with moving sparkle
  const t = state.time;
  const waterCol = (i) => {
    const shimmer = 0.5 + 0.5 * Math.sin(t * 1.7 + i * 1.3);
    const c = mix([38, 116, 178], [86, 172, 224], shimmer * 0.55);
    return C(c, 30);
  };
  const riverPts = [];
  for (let z = -126; z <= 126; z += 6) riverPts.push([riverCenterX(z), z]);
  ribbon(ctx, riverPts, 11.5, () => WATER_Y, waterCol, W, H);
  const lakePts = [];
  for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.22)
    lakePts.push([LAKE.x + Math.cos(a) * (LAKE.r + 1.5), LAKE.z + Math.sin(a) * (LAKE.r + 1.5)]);
  const center = P(LAKE.x, WATER_Y, LAKE.z);
  if (center) {
    for (let i = 0; i < lakePts.length - 1; i++) {
      const a = P(lakePts[i][0], WATER_Y, lakePts[i][1]);
      const b = P(lakePts[i + 1][0], WATER_Y, lakePts[i + 1][1]);
      if (a && b) poly(ctx, [center, a, b], waterCol(i));
    }
  }
  ribbon(ctx, [[104, -140], [104, 140]], 84, () => WATER_Y - 0.05, waterCol, W, H);
  // Foam lines along the river banks
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.6;
  for (const side of [-5.4, 5.4]) {
    ctx.beginPath();
    let started = false;
    for (let z = -120; z <= 120; z += 6) {
      const p = P(riverCenterX(z) + side, WATER_Y + 0.03, z);
      if (!p || p.z > 190) { started = false; continue; }
      if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }
}

// ---- 3D box helper for buildings ------------------------------------------
function localToWorld(o, a, b) { // a = right, b = forward from object centre
  const s = Math.sin(o.rot), c = Math.cos(o.rot);
  return [o.x + a * c + b * s, o.z + a * s - b * c];
}
function drawBox(ctx, o, w, d, y0, h, colors) {
  const corners = [];
  for (const [a, b] of [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]) {
    const [x, z] = localToWorld(o, a, b);
    corners.push({ x, z });
  }
  const cam = P.camPos;
  const faces = [
    { idx: [3, 2], col: colors.front, nx: Math.sin(o.rot), nz: -Math.cos(o.rot) },
    { idx: [1, 0], col: colors.back, nx: -Math.sin(o.rot), nz: Math.cos(o.rot) },
    { idx: [2, 1], col: colors.right, nx: Math.cos(o.rot), nz: Math.sin(o.rot) },
    { idx: [0, 3], col: colors.left, nx: -Math.cos(o.rot), nz: -Math.sin(o.rot) },
  ];
  for (const f of faces) {
    const midX = (corners[f.idx[0]].x + corners[f.idx[1]].x) / 2;
    const midZ = (corners[f.idx[0]].z + corners[f.idx[1]].z) / 2;
    if ((cam.x - midX) * f.nx + (cam.z - midZ) * f.nz <= 0) continue;
    const pts = f.idx.map((i) => P(corners[i].x, o.y + y0, corners[i].z))
      .concat(f.idx.slice().reverse().map((i) => P(corners[i].x, o.y + y0 + h, corners[i].z)));
    if (pts.some((p) => !p)) continue;
    poly(ctx, pts, C(f.col, pts[0].z));
  }
  const top = corners.map((c) => P(c.x, o.y + y0 + h, c.z));
  if (top.every(Boolean)) poly(ctx, top, C(colors.top || colors.front, top[0].z));
  return corners;
}
function drawRoof(ctx, o, w, d, y0, h, color) {
  const s = Math.sin(o.rot), c = Math.cos(o.rot);
  const pt = (a, b, y) => { const [x, z] = localToWorld(o, a, b); return P(x, o.y + y, z); };
  void s; void c;
  const eave = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
  const ridgeF = [0, d / 2], ridgeB = [0, -d / 2];
  const slopes = [
    { pts: [eave[3], eave[2], ridgeF, ridgeB], k: 1.0 },
    { pts: [eave[1], eave[0], ridgeB, ridgeF], k: 0.72 },
  ];
  for (const slope of slopes) {
    const pts = slope.pts.map(([a, b], i) => pt(a, b, i < 2 ? y0 : y0 + h));
    if (pts.every(Boolean)) poly(ctx, pts, C(scaleC(hex(color), slope.k), pts[0].z));
  }
  for (const [e1, e2, r] of [[eave[2], eave[3], ridgeF], [eave[0], eave[1], ridgeB]]) {
    const pts = [pt(e1[0], e1[1], y0), pt(e2[0], e2[1], y0), pt(r[0], r[1], y0 + h)];
    if (pts.every(Boolean)) poly(ctx, pts, C(scaleC(hex(color), 0.85), pts[0].z));
  }
}
function facePoint(o, a, y) { // point on the front face, a = right offset
  const [x, z] = localToWorld(o, a, o.frontD);
  return P(x, o.y + y, z);
}
function windowGlow(ctx, p, size) {
  if (!p) return;
  const lit = DAYLIGHT < 0.75;
  ctx.fillStyle = lit ? '#ffd873' : '#3d5a74';
  ctx.fillRect(p.x - size * p.s / 2, p.y - size * p.s / 2, size * p.s, size * p.s * 1.25);
  ctx.strokeStyle = 'rgba(70,45,25,0.8)';
  ctx.lineWidth = Math.max(1, 0.05 * p.s);
  ctx.strokeRect(p.x - size * p.s / 2, p.y - size * p.s / 2, size * p.s, size * p.s * 1.25);
  if (lit) ellipse(ctx, p.x, p.y, size * p.s * 1.5, size * p.s * 1.5, 'rgba(255,205,110,0.20)');
}

// ---- individual object painters -------------------------------------------
const HOUSE_WALLS = ['#f3e2c2', '#eed9b8', '#f6ead2', '#e8d3ae'];
const HOUSE_ROOFS = ['#b8542e', '#9c4a34', '#7a5a8a', '#a86438'];
function drawHouse(ctx, o, state) {
  const w = 6.4 * o.scale, d = 5.6 * o.scale, h = 3.6 * o.scale;
  o.frontD = d / 2 + 0.03;
  const wall = HOUSE_WALLS[Math.floor(o.tint * 4) % 4];
  const base = P(o.x, o.y, o.z); shadow(ctx, base, w * 0.75);
  drawBox(ctx, o, w, d, 0, h, { front: wall, back: scaleC(hex(wall), 0.8),
    left: scaleC(hex(wall), 0.88), right: scaleC(hex(wall), 0.94), top: wall });
  drawRoof(ctx, o, w + 0.9, d + 0.9, h, 2.3 * o.scale, HOUSE_ROOFS[Math.floor(o.tint * 7) % 4]);
  // Door, windows and timber beams on the front face
  const door = facePoint(o, 0, 1.05 * o.scale);
  if (door) { ctx.fillStyle = C('#6a4226', door.z);
    ctx.fillRect(door.x - 0.45 * o.scale * door.s, door.y - 1.05 * o.scale * door.s,
                 0.9 * o.scale * door.s, 2.1 * o.scale * door.s); }
  windowGlow(ctx, facePoint(o, -w * 0.3, 2.1 * o.scale), 0.85 * o.scale);
  windowGlow(ctx, facePoint(o, w * 0.3, 2.1 * o.scale), 0.85 * o.scale);
  if (o.chimney) {
    const [cx, cz] = localToWorld(o, w * 0.26, -d * 0.1);
    const top = P(cx, o.y + h + 2.5 * o.scale, cz);
    if (top) {
      ctx.fillStyle = C('#8a7a72', top.z);
      ctx.fillRect(top.x - 0.32 * top.s, top.y, 0.64 * top.s, 1.5 * top.s);
      for (let i = 0; i < 4; i++) { // chimney smoke puffs
        const t = (state.time * 0.14 + i * 0.25 + o.tint) % 1;
        const p = P(cx + t * 2.2, o.y + h + 2.6 * o.scale + t * 4.5, cz + t * 0.8);
        if (p) ellipse(ctx, p.x, p.y, (0.4 + t * 1.1) * p.s, (0.35 + t * 0.9) * p.s,
                       `rgba(240,240,245,${0.34 * (1 - t)})`);
      }
    }
  }
}

function drawTree(ctx, o, pine) {
  const base = P(o.x, o.y, o.z);
  if (!base) return;
  shadow(ctx, base, 1.7 * o.scale);
  const s = base.s * o.scale;
  ctx.fillStyle = C('#6a4a30', base.z);
  ctx.fillRect(base.x - 0.16 * s, base.y - 1.5 * s, 0.32 * s, 1.5 * s);
  if (pine) {
    const greens = ['#245c36', '#2c6b3e', '#35804a'];
    for (let i = 0; i < 3; i++) {
      const wdt = (2.5 - i * 0.62) * s, yBase = base.y - (1.2 + i * 1.55) * s, yTop = yBase - 2.3 * s;
      poly(ctx, [{ x: base.x - wdt / 2, y: yBase }, { x: base.x + wdt / 2, y: yBase },
                 { x: base.x, y: yTop }], C(greens[i], base.z));
    }
    if (o.y > 13) poly(ctx, [{ x: base.x - 0.34 * s, y: base.y - 5.5 * s },
      { x: base.x + 0.34 * s, y: base.y - 5.5 * s }, { x: base.x, y: base.y - 6.35 * s }], C('#eef3f8', base.z));
  } else {
    const greens = ['#3f8a44', '#4da354', '#63b85e'];
    const sway = Math.sin(performance.now() / 1400 + o.tint * 9) * 0.06 * s;
    ellipse(ctx, base.x + sway, base.y - 3.1 * s, 1.85 * s, 1.6 * s, C(greens[0], base.z));
    ellipse(ctx, base.x - 1.05 * s + sway, base.y - 2.4 * s, 1.25 * s, 1.05 * s, C(greens[1], base.z));
    ellipse(ctx, base.x + 1.05 * s + sway, base.y - 2.5 * s, 1.3 * s, 1.1 * s, C(greens[2], base.z));
    ellipse(ctx, base.x + sway, base.y - 4.05 * s, 1.25 * s, 1.0 * s, C(greens[2], base.z));
    if (o.tint > 0.72) { // apple dots
      ctx.fillStyle = C('#d8402e', base.z);
      for (let i = 0; i < 6; i++) {
        const a = i * 1.05 + o.tint * 8;
        ctx.beginPath();
        ctx.arc(base.x + Math.cos(a) * 1.35 * s, base.y - (2.9 + Math.sin(a) * 0.9) * s, 0.11 * s, 0, 7);
        ctx.fill();
      }
    }
  }
}

function drawWindmill(ctx, o, state) {
  const base = P(o.x, o.y, o.z); shadow(ctx, base, 4.6);
  drawBox(ctx, o, 5.2, 5.2, 0, 8.6, { front: '#e8dcc4', back: '#cbb894', left: '#d8c8a8', right: '#e0d0ae', top: '#e8dcc4' });
  o.frontD = 2.63;
  windowGlow(ctx, facePoint(o, 0, 5.6), 0.9);
  windowGlow(ctx, facePoint(o, 0, 2.8), 0.9);
  drawRoof(ctx, o, 6.0, 6.0, 8.6, 2.6, '#8a5a34');
  // Four lattice sails turning on the front face
  const hubLocal = [0, 2.9];
  const [hx, hz] = localToWorld(o, hubLocal[0], hubLocal[1]);
  const hub = P(hx, o.y + 9.4, hz);
  if (!hub) return;
  const spin = state.time * (state.millLit ? 0.85 : 0.22) + 0.6;
  const right = [Math.cos(o.rot), Math.sin(o.rot)];
  for (let i = 0; i < 4; i++) {
    const a = spin + i * Math.PI / 2;
    const tipX = hx + right[0] * Math.cos(a) * 6.4;
    const tipZ = hz + right[1] * Math.cos(a) * 6.4;
    const tip = P(tipX, o.y + 9.4 + Math.sin(a) * 6.4, tipZ);
    const side = P(tipX + right[0] * 1.15, o.y + 9.4 + Math.sin(a) * 6.4 - 0.4, tipZ + right[1] * 1.15);
    if (!tip || !side) continue;
    ctx.strokeStyle = C('#7a5636', hub.z);
    ctx.lineWidth = Math.max(2, 0.16 * hub.s);
    ctx.beginPath(); ctx.moveTo(hub.x, hub.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
    poly(ctx, [hub, tip, side], 'rgba(246,238,220,0.92)');
    ctx.strokeStyle = 'rgba(122,86,54,0.55)';
    ctx.lineWidth = 1;
    for (let k = 1; k < 4; k++) {
      ctx.beginPath();
      ctx.moveTo(lerp(hub.x, tip.x, k / 4), lerp(hub.y, tip.y, k / 4));
      ctx.lineTo(lerp(hub.x, side.x, k / 4), lerp(hub.y, side.y, k / 4));
      ctx.stroke();
    }
  }
  ellipse(ctx, hub.x, hub.y, 0.42 * hub.s, 0.42 * hub.s, C('#5a4028', hub.z));
}

function drawLighthouse(ctx, o, state) {
  const base = P(o.x, o.y, o.z); if (!base) return;
  shadow(ctx, base, 4.2);
  const H = 15, bands = 6;
  for (let i = 0; i < bands; i++) {
    const y0 = (H / bands) * i, w = lerp(4.6, 3.0, i / bands);
    drawBox(ctx, o, w, w, y0, H / bands + 0.02,
      i % 2 ? { front: '#f2ede2', back: '#d8d2c2', left: '#e2dccb', right: '#eae4d4', top: '#f2ede2' }
            : { front: '#c8402e', back: '#a03424', left: '#b03a2a', right: '#bc3c2c', top: '#c8402e' });
  }
  drawBox(ctx, o, 4.0, 4.0, H, 0.5, { front: '#4a4a55', back: '#3a3a44', left: '#42424e', right: '#464652', top: '#55555f' });
  const lamp = P(o.x, o.y + H + 1.7, o.z);
  if (lamp) {
    const lit = state.beaconLit || DAYLIGHT < 0.55;
    ctx.fillStyle = lit ? '#ffe98a' : '#9fc4d8';
    ctx.fillRect(lamp.x - 0.85 * lamp.s, lamp.y - 1.0 * lamp.s, 1.7 * lamp.s, 2.0 * lamp.s);
    ctx.strokeStyle = C('#33333d', lamp.z); ctx.lineWidth = Math.max(1.5, 0.09 * lamp.s);
    ctx.strokeRect(lamp.x - 0.85 * lamp.s, lamp.y - 1.0 * lamp.s, 1.7 * lamp.s, 2.0 * lamp.s);
    poly(ctx, [{ x: lamp.x - 1.35 * lamp.s, y: lamp.y - 1.0 * lamp.s },
               { x: lamp.x + 1.35 * lamp.s, y: lamp.y - 1.0 * lamp.s },
               { x: lamp.x, y: lamp.y - 2.5 * lamp.s }], C('#33333d', lamp.z));
    if (lit) { // rotating beam sweeping the shore and lake
      ellipse(ctx, lamp.x, lamp.y, 3.4 * lamp.s, 3.4 * lamp.s, 'rgba(255,233,138,0.30)');
      const a = state.time * 0.55;
      for (const dir of [a, a + Math.PI]) {
        const far = P(o.x + Math.sin(dir) * 85, o.y + H - 6, o.z - Math.cos(dir) * 85);
        if (far) poly(ctx, [{ x: lamp.x, y: lamp.y },
          { x: far.x, y: far.y - 26 }, { x: far.x, y: far.y + 26 }], 'rgba(255,240,170,0.16)');
      }
    }
  }
  o.frontD = 2.1;
  const door = facePoint(o, 0, 1.1);
  if (door) { ctx.fillStyle = C('#4a3220', door.z);
    ctx.fillRect(door.x - 0.5 * door.s, door.y - 1.1 * door.s, 1.0 * door.s, 2.2 * door.s); }
}

function drawTower(ctx, o, state) {
  const base = P(o.x, o.y, o.z); shadow(ctx, base, 4.4);
  drawBox(ctx, o, 5.6, 5.6, 0, 11, { front: '#9a948c', back: '#7c766e', left: '#8a847c', right: '#928c84', top: '#a8a29a' });
  // Stone courses
  o.frontD = 2.83;
  ctx.strokeStyle = 'rgba(60,56,50,0.35)'; ctx.lineWidth = 1.2;
  for (let i = 1; i < 6; i++) {
    const a = facePoint(o, -2.7, i * 1.85), b = facePoint(o, 2.7, i * 1.85);
    if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  }
  // Battlements and the bell arch
  for (let i = -2; i <= 2; i++) {
    const [x, z] = localToWorld(o, i * 1.25, 2.55);
    const p = P(x, o.y + 11.8, z);
    if (p) { ctx.fillStyle = C('#8a847c', p.z); ctx.fillRect(p.x - 0.45 * p.s, p.y, 0.9 * p.s, 1.1 * p.s); }
  }
  const arch = facePoint(o, 0, 9.2);
  if (arch) {
    ctx.fillStyle = C('#2e2a26', arch.z);
    ctx.beginPath();
    ctx.arc(arch.x, arch.y - 0.6 * arch.s, 0.95 * arch.s, Math.PI, 0);
    ctx.rect(arch.x - 0.95 * arch.s, arch.y - 0.6 * arch.s, 1.9 * arch.s, 1.9 * arch.s);
    ctx.fill();
    const swing = state.bellRung ? Math.sin(state.time * 2.4) * 0.3 : 0.05;
    ellipse(ctx, arch.x + swing * arch.s, arch.y + 0.35 * arch.s, 0.62 * arch.s, 0.72 * arch.s, '#e8b84a');
  }
  windowGlow(ctx, facePoint(o, 0, 5.4), 0.8);
  const door = facePoint(o, 0, 1.15);
  if (door) { ctx.fillStyle = C('#4a3220', door.z);
    ctx.fillRect(door.x - 0.55 * door.s, door.y - 1.15 * door.s, 1.1 * door.s, 2.3 * door.s); }
  // Pennant flag
  const pole = P(o.x, o.y + 14.6, o.z), poleBase = P(o.x, o.y + 11, o.z);
  if (pole && poleBase) {
    ctx.strokeStyle = C('#5a4632', pole.z); ctx.lineWidth = Math.max(2, 0.09 * pole.s);
    ctx.beginPath(); ctx.moveTo(poleBase.x, poleBase.y); ctx.lineTo(pole.x, pole.y); ctx.stroke();
    const wave = Math.sin(state.time * 5) * 0.25 * pole.s;
    poly(ctx, [{ x: pole.x, y: pole.y }, { x: pole.x + 2.5 * pole.s, y: pole.y + 0.45 * pole.s + wave },
               { x: pole.x, y: pole.y + 0.95 * pole.s }], C('#3f8a5a', pole.z));
  }
}

function drawShrine(ctx, o, state) {
  const base = P(o.x, o.y, o.z); shadow(ctx, base, 5);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const x = o.x + Math.cos(a) * 4.6, z = o.z + Math.sin(a) * 4.6;
    const p = P(x, heightAt(x, z), z);
    if (!p) continue;
    ctx.fillStyle = C(i % 2 ? '#8d8a96' : '#7c7a88', p.z);
    ctx.fillRect(p.x - 0.55 * p.s, p.y - 3.6 * p.s, 1.1 * p.s, 3.6 * p.s);
    ctx.fillStyle = C('#a5a2b0', p.z);
    ctx.fillRect(p.x - 0.75 * p.s, p.y - 3.95 * p.s, 1.5 * p.s, 0.4 * p.s);
  }
  drawBox(ctx, o, 3.2, 2.0, 0, 1.1, { front: '#96929e', back: '#7a7684', left: '#88848f', right: '#8f8b97', top: '#aaa6b2' });
  // The ember crystal floats above the altar, brighter once restored
  const bob = Math.sin(state.time * 1.6) * 0.35;
  const c = P(o.x, o.y + 3.1 + bob, o.z);
  if (c) {
    const glowR = (state.won ? 3.6 : 2.0) * c.s;
    ellipse(ctx, c.x, c.y, glowR, glowR, state.won ? 'rgba(255,170,70,0.34)' : 'rgba(255,170,70,0.16)');
    const wdt = 0.75 * c.s, hgt = 1.5 * c.s;
    poly(ctx, [{ x: c.x, y: c.y - hgt }, { x: c.x + wdt, y: c.y }, { x: c.x, y: c.y + hgt },
               { x: c.x - wdt, y: c.y }], state.won ? '#ffb84a' : '#c98a4a');
    poly(ctx, [{ x: c.x, y: c.y - hgt }, { x: c.x + wdt * 0.45, y: c.y }, { x: c.x, y: c.y + hgt }],
         'rgba(255,240,200,0.75)');
  }
}

function drawBridge(ctx, o) {
  // Arched plank deck over the River Liss with stone piers and rails
  const x0 = 12, x1 = 31, z = 8;
  for (const px of [16.5, 26.5]) {
    const p = P(px, WATER_Y, z);
    if (p) { ctx.fillStyle = C('#8d8a84', p.z);
      ctx.fillRect(p.x - 1.1 * p.s, p.y - 1.6 * p.s, 2.2 * p.s, 2.4 * p.s); }
  }
  const deckY = (x) => 2.1 + Math.sin(((x - x0) / (x1 - x0)) * Math.PI) * 1.7;
  for (let x = x0; x < x1; x += 1.35) {
    const a = P(x, deckY(x), z - 2.3), b = P(x + 1.35, deckY(x + 1.35), z - 2.3);
    const c = P(x + 1.35, deckY(x + 1.35), z + 2.3), d = P(x, deckY(x), z + 2.3);
    if (a && b && c && d) poly(ctx, [a, b, c, d], C(x % 2.7 < 1.35 ? '#a97c50' : '#9c7046', a.z));
  }
  for (const side of [-2.3, 2.3]) {
    ctx.strokeStyle = C('#7a5636', 40); ctx.lineWidth = 3;
    ctx.beginPath();
    let started = false;
    for (let x = x0; x <= x1; x += 1.9) {
      const top = P(x, deckY(x) + 1.15, z + side);
      const foot = P(x, deckY(x), z + side);
      if (!top || !foot) continue;
      ctx.moveTo(foot.x, foot.y); ctx.lineTo(top.x, top.y);
      if (!started) { ctx.moveTo(top.x, top.y); started = true; } else ctx.lineTo(top.x, top.y);
    }
    ctx.stroke();
  }
  void o;
}

function drawSmallProp(ctx, o, state) {
  const p = P(o.x, o.y, o.z);
  if (!p) return;
  const s = p.s * o.scale;
  switch (o.kind) {
    case 'rock':
      shadow(ctx, p, 1.1 * o.scale);
      poly(ctx, [{ x: p.x - 1.1 * s, y: p.y }, { x: p.x - 0.5 * s, y: p.y - 1.0 * s },
                 { x: p.x + 0.45 * s, y: p.y - 1.25 * s }, { x: p.x + 1.15 * s, y: p.y }],
           C(o.y > 16 ? '#c9ccd4' : '#8d8a84', p.z));
      poly(ctx, [{ x: p.x - 0.5 * s, y: p.y - 1.0 * s }, { x: p.x + 0.45 * s, y: p.y - 1.25 * s },
                 { x: p.x + 0.2 * s, y: p.y - 0.3 * s }], C('#a5a29c', p.z));
      break;
    case 'grass':
      ctx.strokeStyle = C('#4d9a4a', p.z); ctx.lineWidth = Math.max(1, 0.07 * s);
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath(); ctx.moveTo(p.x + i * 0.14 * s, p.y);
        ctx.quadraticCurveTo(p.x + i * 0.2 * s, p.y - 0.5 * s, p.x + i * 0.34 * s, p.y - 0.85 * s);
        ctx.stroke();
      }
      break;
    case 'flowers': {
      ctx.strokeStyle = C('#4d9a4a', p.z); ctx.lineWidth = Math.max(1, 0.06 * s);
      const cols = ['#ff7a9a', '#ffd24a', '#ffffff', '#b48ae8'];
      for (let i = 0; i < 5; i++) {
        const fx = p.x + (i - 2) * 0.3 * s, fy = p.y - (0.55 + (i % 3) * 0.16) * s;
        ctx.beginPath(); ctx.moveTo(fx, p.y); ctx.lineTo(fx, fy); ctx.stroke();
        ellipse(ctx, fx, fy, 0.14 * s, 0.14 * s, C(cols[(i + Math.floor(o.tint * 4)) % 4], p.z));
      }
      break;
    }
    case 'lamp': {
      ctx.strokeStyle = C('#4a3a2a', p.z); ctx.lineWidth = Math.max(2, 0.11 * s);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 3.1 * s); ctx.stroke();
      const lit = DAYLIGHT < 0.8;
      if (lit) ellipse(ctx, p.x, p.y - 3.35 * s, 1.5 * s, 1.5 * s, 'rgba(255,205,110,0.30)');
      ctx.fillStyle = lit ? '#ffd873' : '#c8d4dc';
      ctx.fillRect(p.x - 0.3 * s, p.y - 3.65 * s, 0.6 * s, 0.72 * s);
      poly(ctx, [{ x: p.x - 0.48 * s, y: p.y - 3.65 * s }, { x: p.x + 0.48 * s, y: p.y - 3.65 * s },
                 { x: p.x, y: p.y - 4.15 * s }], C('#3d3428', p.z));
      break;
    }
    case 'sign': {
      ctx.strokeStyle = C('#6a4a2e', p.z); ctx.lineWidth = Math.max(2, 0.13 * s);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 2.2 * s); ctx.stroke();
      ctx.fillStyle = C('#a97c50', p.z);
      const bw = 3.4 * s;
      ctx.fillRect(p.x - bw / 2, p.y - 2.75 * s, bw, 0.72 * s);
      if (p.z < 52) {
        ctx.fillStyle = '#fff6e0';
        ctx.font = `bold ${Math.max(9, Math.min(15, 0.34 * s))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(o.label, p.x, p.y - 2.75 * s + Math.max(12, 0.5 * s));
      }
      break;
    }
    case 'fence':
      ctx.fillStyle = C('#8a6a44', p.z);
      ctx.fillRect(p.x - 0.12 * s, p.y - 1.15 * s, 0.24 * s, 1.15 * s);
      ctx.fillRect(p.x - 1.3 * s, p.y - 1.0 * s, 2.6 * s, 0.16 * s);
      ctx.fillRect(p.x - 1.3 * s, p.y - 0.55 * s, 2.6 * s, 0.16 * s);
      break;
    case 'hay':
      shadow(ctx, p, 1.1);
      ellipse(ctx, p.x, p.y - 0.75 * s, 1.05 * s, 0.78 * s, C('#e0bc62', p.z));
      ellipse(ctx, p.x, p.y - 0.75 * s, 0.62 * s, 0.46 * s, C('#cfa84e', p.z));
      ellipse(ctx, p.x, p.y - 0.75 * s, 0.26 * s, 0.2 * s, C('#e8cc7c', p.z));
      break;
    case 'barrel':
      ctx.fillStyle = C('#8a5f38', p.z);
      ctx.fillRect(p.x - 0.42 * s, p.y - 1.05 * s, 0.84 * s, 1.05 * s);
      ctx.fillStyle = C('#5f4023', p.z);
      ctx.fillRect(p.x - 0.44 * s, p.y - 0.82 * s, 0.88 * s, 0.1 * s);
      ctx.fillRect(p.x - 0.44 * s, p.y - 0.28 * s, 0.88 * s, 0.1 * s);
      break;
    case 'crate':
      ctx.fillStyle = C('#b08a58', p.z);
      ctx.fillRect(p.x - 0.55 * s, p.y - 1.1 * s, 1.1 * s, 1.1 * s);
      ctx.strokeStyle = C('#7a5a36', p.z); ctx.lineWidth = Math.max(1, 0.07 * s);
      ctx.strokeRect(p.x - 0.55 * s, p.y - 1.1 * s, 1.1 * s, 1.1 * s);
      ctx.beginPath(); ctx.moveTo(p.x - 0.55 * s, p.y - 1.1 * s);
      ctx.lineTo(p.x + 0.55 * s, p.y); ctx.stroke();
      break;
    case 'well': {
      shadow(ctx, p, 1.8);
      ellipse(ctx, p.x, p.y - 0.55 * s, 1.35 * s, 0.5 * s, C('#8d8a84', p.z));
      ctx.fillStyle = C('#7c7a74', p.z);
      ctx.fillRect(p.x - 1.35 * s, p.y - 0.95 * s, 2.7 * s, 0.55 * s);
      ellipse(ctx, p.x, p.y - 0.95 * s, 1.35 * s, 0.42 * s, C('#3d6a8a', p.z));
      ctx.strokeStyle = C('#6a4a2e', p.z); ctx.lineWidth = Math.max(2, 0.13 * s);
      ctx.beginPath();
      ctx.moveTo(p.x - 1.2 * s, p.y - 0.6 * s); ctx.lineTo(p.x - 1.2 * s, p.y - 2.9 * s);
      ctx.moveTo(p.x + 1.2 * s, p.y - 0.6 * s); ctx.lineTo(p.x + 1.2 * s, p.y - 2.9 * s);
      ctx.stroke();
      poly(ctx, [{ x: p.x - 1.7 * s, y: p.y - 2.85 * s }, { x: p.x + 1.7 * s, y: p.y - 2.85 * s },
                 { x: p.x, y: p.y - 3.9 * s }], C('#b8542e', p.z));
      break;
    }
    case 'stall': {
      drawBox(ctx, o, 3.4, 2.0, 0, 1.15, { front: '#a97c50', back: '#8a653e', left: '#96703f', right: '#a1794a', top: '#b58a58' });
      const top = P(o.x, o.y + 3.0, o.z);
      if (top) {
        for (let i = 0; i < 6; i++) {
          const x0 = top.x + (i - 3) * 0.72 * top.s;
          poly(ctx, [{ x: x0, y: top.y }, { x: x0 + 0.72 * top.s, y: top.y },
                     { x: x0 + 0.95 * top.s, y: top.y + 1.15 * top.s },
                     { x: x0 - 0.23 * top.s, y: top.y + 1.15 * top.s }],
               C(i % 2 ? '#f2e6d0' : '#c8503c', top.z));
        }
      }
      const goods = ['#e84a3c', '#f0a03c', '#7ab84a', '#e8d44a'];
      for (let i = 0; i < 8; i++)
        ellipse(ctx, p.x + (i - 3.5) * 0.4 * s, p.y - 1.32 * s, 0.19 * s, 0.19 * s, C(goods[i % 4], p.z));
      break;
    }
    case 'campfire': {
      ellipse(ctx, p.x, p.y, 1.15 * s, 0.4 * s, C('#6a625a', p.z));
      const flick = 1 + Math.sin(state.time * 11 + o.tint * 20) * 0.16;
      ellipse(ctx, p.x, p.y - 0.7 * s, 1.7 * s, 1.2 * s, 'rgba(255,150,60,0.28)');
      poly(ctx, [{ x: p.x - 0.55 * s, y: p.y - 0.15 * s }, { x: p.x + 0.55 * s, y: p.y - 0.15 * s },
                 { x: p.x, y: p.y - 1.75 * s * flick }], '#f07a2e');
      poly(ctx, [{ x: p.x - 0.32 * s, y: p.y - 0.15 * s }, { x: p.x + 0.32 * s, y: p.y - 0.15 * s },
                 { x: p.x, y: p.y - 1.2 * s * flick }], '#ffc84a');
      ctx.strokeStyle = C('#5a4028', p.z); ctx.lineWidth = Math.max(2, 0.13 * s);
      ctx.beginPath();
      ctx.moveTo(p.x - 0.8 * s, p.y); ctx.lineTo(p.x + 0.8 * s, p.y - 0.25 * s);
      ctx.moveTo(p.x + 0.8 * s, p.y); ctx.lineTo(p.x - 0.8 * s, p.y - 0.25 * s);
      ctx.stroke();
      break;
    }
    case 'dock': {
      for (let i = 0; i < 5; i++) {
        const a = P(o.x + i * 1.15, WATER_Y + 0.55, o.z - 1.5);
        const b = P(o.x + i * 1.15, WATER_Y + 0.55, o.z + 1.5);
        const c = P(o.x + (i + 1) * 1.15, WATER_Y + 0.55, o.z + 1.5);
        const d = P(o.x + (i + 1) * 1.15, WATER_Y + 0.55, o.z - 1.5);
        if (a && b && c && d) poly(ctx, [a, b, c, d], C(i % 2 ? '#a97c50' : '#96703f', a.z));
      }
      break;
    }
    default: break;
  }
}

// ---- characters, animals, vehicles, shards --------------------------------
function drawPerson(ctx, who, state, opts = {}) {
  const p = P(who.x, who.y, who.z);
  if (!p || p.z > 150) return;
  const s = p.s;
  const moving = opts.moving || 0;
  const phase = who.walkPhase !== undefined ? who.walkPhase : state.time * 2 + (who.phase || 0);
  const swing = Math.sin(phase) * 0.5 * moving;
  const bob = Math.abs(Math.sin(phase)) * 0.09 * moving + (opts.idleBob ? Math.sin(state.time * 2 + (who.phase || 0)) * 0.03 : 0);
  const baseY = p.y - bob * s;
  shadow(ctx, P(who.x, heightAt(who.x, who.z), who.z), 0.85);
  const coat = opts.coat || who.coat || '#3a7a8a';
  const side = Math.sin((who.facing || 0) - state.camera.yaw);
  // Legs and boots
  ctx.strokeStyle = C('#4a3b30', p.z);
  ctx.lineWidth = Math.max(2, 0.21 * s);
  ctx.lineCap = 'round';
  for (const dir of [-1, 1]) {
    const footX = p.x + dir * 0.2 * s + swing * dir * 0.55 * s;
    const footY = baseY - Math.max(0, -swing * dir) * 0.3 * s;
    ctx.beginPath();
    ctx.moveTo(p.x + dir * 0.17 * s, baseY - 0.95 * s);
    ctx.lineTo(footX, footY);
    ctx.stroke();
  }
  // Cloak / tunic body, wider at the hem, flaring with speed
  const flare = 0.62 + moving * 0.16;
  poly(ctx, [{ x: p.x - flare * s, y: baseY - 0.55 * s }, { x: p.x + flare * s, y: baseY - 0.55 * s },
             { x: p.x + 0.42 * s, y: baseY - 1.72 * s }, { x: p.x - 0.42 * s, y: baseY - 1.72 * s }],
       C(coat, p.z));
  ctx.fillStyle = C('#5a4028', p.z); // belt
  ctx.fillRect(p.x - 0.47 * s, baseY - 1.12 * s, 0.94 * s, 0.14 * s);
  // Arms swinging opposite the legs
  ctx.strokeStyle = C(scaleC(hex(coat), 0.85), p.z);
  ctx.lineWidth = Math.max(2, 0.18 * s);
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(p.x + dir * 0.42 * s, baseY - 1.62 * s);
    ctx.lineTo(p.x + dir * 0.62 * s - swing * dir * 0.5 * s, baseY - 0.92 * s);
    ctx.stroke();
  }
  // Head, hair and face turned toward travel direction
  const headY = baseY - 2.02 * s;
  ellipse(ctx, p.x, headY, 0.34 * s, 0.38 * s, C('#f0c49a', p.z));
  ctx.beginPath();
  ctx.arc(p.x, headY - 0.05 * s, 0.37 * s, Math.PI * 0.95, Math.PI * 2.05);
  ctx.fillStyle = C(opts.hair || who.hair || '#5a3a22', p.z);
  ctx.fill();
  ctx.fillRect(p.x - 0.37 * s, headY - 0.12 * s, 0.14 * s, 0.55 * s);
  ctx.fillRect(p.x + 0.23 * s, headY - 0.12 * s, 0.14 * s, 0.55 * s);
  if (Math.abs(side) < 0.85) { // eyes when facing the camera-ish
    ctx.fillStyle = '#2e2620';
    const ex = side * 0.14 * s;
    ctx.beginPath(); ctx.arc(p.x - 0.13 * s + ex, headY + 0.03 * s, Math.max(1, 0.045 * s), 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(p.x + 0.13 * s + ex, headY + 0.03 * s, Math.max(1, 0.045 * s), 0, 7); ctx.fill();
  }
  if (opts.scarf) { // the traveller's amber scarf streams behind
    const flow = Math.sin(state.time * 6) * 0.14 * s;
    poly(ctx, [{ x: p.x - 0.3 * s, y: baseY - 1.78 * s }, { x: p.x + 0.3 * s, y: baseY - 1.78 * s },
               { x: p.x - side * 1.15 * s, y: baseY - 1.35 * s + flow },
               { x: p.x - side * 0.9 * s, y: baseY - 1.62 * s + flow }], C('#e88a2e', p.z));
    ctx.fillStyle = C('#d87a24', p.z);
    ctx.fillRect(p.x - 0.34 * s, baseY - 1.84 * s, 0.68 * s, 0.18 * s);
  }
  if (opts.label && p.z < 62) {
    ctx.font = `bold ${Math.max(10, Math.min(15, 0.42 * s))}px sans-serif`;
    ctx.textAlign = 'center';
    const wdt = ctx.measureText(opts.label).width + 14;
    ctx.fillStyle = 'rgba(24,30,40,0.62)';
    ctx.beginPath(); ctx.roundRect(p.x - wdt / 2, headY - 1.05 * s, wdt, 20, 9); ctx.fill();
    ctx.fillStyle = '#fff6e0';
    ctx.fillText(opts.label, p.x, headY - 1.05 * s + 14.5);
  }
  if (opts.marker) { // golden quest marker bobbing overhead
    const my = headY - 1.35 * s + Math.sin(state.time * 3.2) * 0.12 * s;
    ctx.font = `bold ${Math.max(18, 0.85 * s)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd24a';
    ctx.strokeStyle = 'rgba(90,55,0,0.9)'; ctx.lineWidth = 3;
    ctx.strokeText('!', p.x, my);
    ctx.fillText('!', p.x, my);
  }
}

function drawAnimal(ctx, a, state) {
  const p = P(a.x, a.y, a.z);
  if (!p || p.z > 130) return;
  const s = p.s;
  shadow(ctx, p, 0.95);
  const graze = Math.sin(state.time * 0.9 + a.phase) > 0.35;
  ctx.strokeStyle = C('#5a4a3c', p.z); ctx.lineWidth = Math.max(1.5, 0.11 * s); ctx.lineCap = 'round';
  for (const dx of [-0.5, -0.32, 0.36, 0.55]) {
    ctx.beginPath(); ctx.moveTo(p.x + dx * s, p.y - 0.55 * s); ctx.lineTo(p.x + dx * s, p.y); ctx.stroke();
  }
  if (a.kind === 'sheep') {
    ellipse(ctx, p.x, p.y - 0.85 * s, 0.85 * s, 0.58 * s, C('#f2ede0', p.z));
    ellipse(ctx, p.x - 0.4 * s, p.y - 1.15 * s, 0.5 * s, 0.42 * s, C('#faf6ea', p.z));
    ellipse(ctx, p.x + 0.42 * s, p.y - 1.12 * s, 0.52 * s, 0.44 * s, C('#efe8d6', p.z));
    const headY = p.y - (graze ? 0.42 : 0.95) * s;
    ellipse(ctx, p.x + 0.95 * s, headY, 0.3 * s, 0.26 * s, C('#4a4038', p.z));
    ellipse(ctx, p.x + 0.82 * s, headY - 0.24 * s, 0.2 * s, 0.16 * s, C('#faf6ea', p.z));
  } else { // deer
    ellipse(ctx, p.x, p.y - 1.0 * s, 0.92 * s, 0.52 * s, C('#a5713f', p.z));
    ellipse(ctx, p.x - 0.15 * s, p.y - 1.12 * s, 0.6 * s, 0.36 * s, C('#b9834f', p.z));
    const headY = p.y - (graze ? 0.7 : 1.85) * s;
    ctx.strokeStyle = C('#a5713f', p.z); ctx.lineWidth = Math.max(2, 0.24 * s);
    ctx.beginPath(); ctx.moveTo(p.x + 0.72 * s, p.y - 1.2 * s); ctx.lineTo(p.x + 1.05 * s, headY); ctx.stroke();
    ellipse(ctx, p.x + 1.18 * s, headY, 0.3 * s, 0.24 * s, C('#b9834f', p.z));
    ctx.strokeStyle = C('#7a5a38', p.z); ctx.lineWidth = Math.max(1.2, 0.07 * s);
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(p.x + 1.08 * s, headY - 0.18 * s);
      ctx.lineTo(p.x + (1.08 + dir * 0.3) * s, headY - 0.75 * s);
      ctx.moveTo(p.x + (1.08 + dir * 0.18) * s, headY - 0.5 * s);
      ctx.lineTo(p.x + (1.08 + dir * 0.48) * s, headY - 0.62 * s);
      ctx.stroke();
    }
    ellipse(ctx, p.x - 0.95 * s, p.y - 1.18 * s, 0.16 * s, 0.24 * s, C('#f2e6d2', p.z));
  }
}

function drawVehicle(ctx, v, state) {
  const p = P(v.x, v.y, v.z);
  if (!p) return;
  const s = p.s;
  const side = Math.sin(v.facing - state.camera.yaw);
  if (v.id === 'cart') {
    shadow(ctx, P(v.x, heightAt(v.x, v.z), v.z), 2.0);
    for (const dir of [-1, 1]) { // big spoked wheels
      const wx = p.x + dir * (1.05 + Math.abs(side) * 0.4) * s, wy = p.y - 0.95 * s;
      ctx.strokeStyle = C('#6a4a2e', p.z); ctx.lineWidth = Math.max(2, 0.14 * s);
      ctx.beginPath(); ctx.arc(wx, wy, 0.95 * s, 0, 7); ctx.stroke();
      ctx.lineWidth = Math.max(1, 0.07 * s);
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 4 + v.x * 0.4;
        ctx.beginPath(); ctx.moveTo(wx, wy);
        ctx.lineTo(wx + Math.cos(a) * 0.92 * s, wy + Math.sin(a) * 0.92 * s); ctx.stroke();
      }
    }
    ctx.fillStyle = C('#a97c50', p.z);
    ctx.fillRect(p.x - 1.45 * s, p.y - 1.85 * s, 2.9 * s, 0.85 * s);
    ctx.fillStyle = C('#8a653e', p.z);
    ctx.fillRect(p.x - 1.45 * s, p.y - 1.85 * s, 2.9 * s, 0.18 * s);
    ellipse(ctx, p.x - 0.5 * s, p.y - 2.0 * s, 0.85 * s, 0.5 * s, C('#e0bc62', p.z));
    ellipse(ctx, p.x + 0.55 * s, p.y - 1.95 * s, 0.7 * s, 0.44 * s, C('#cfa84e', p.z));
    ctx.strokeStyle = C('#7a5636', p.z); ctx.lineWidth = Math.max(2, 0.1 * s);
    ctx.beginPath();
    ctx.moveTo(p.x + side * 1.4 * s, p.y - 1.5 * s);
    ctx.lineTo(p.x + side * 3.1 * s, p.y - 0.75 * s);
    ctx.stroke();
  } else { // river boat with a cream sail
    ellipse(ctx, p.x, p.y + 0.12 * s, 2.5 * s, 0.42 * s, 'rgba(255,255,255,0.35)');
    poly(ctx, [{ x: p.x - 2.3 * s, y: p.y - 0.75 * s }, { x: p.x + 2.3 * s, y: p.y - 0.75 * s },
               { x: p.x + 1.65 * s, y: p.y + 0.15 * s }, { x: p.x - 1.65 * s, y: p.y + 0.15 * s }],
         C('#7a4a30', p.z));
    ctx.fillStyle = C('#96603c', p.z);
    ctx.fillRect(p.x - 2.3 * s, p.y - 0.95 * s, 4.6 * s, 0.24 * s);
    ctx.strokeStyle = C('#5a4028', p.z); ctx.lineWidth = Math.max(2, 0.12 * s);
    ctx.beginPath(); ctx.moveTo(p.x, p.y - 0.8 * s); ctx.lineTo(p.x, p.y - 5.1 * s); ctx.stroke();
    const billow = Math.sin(state.time * 1.8) * 0.22 * s;
    poly(ctx, [{ x: p.x, y: p.y - 5.0 * s }, { x: p.x, y: p.y - 1.3 * s },
               { x: p.x + (2.15 + side * 0.5) * s + billow, y: p.y - 1.55 * s }], 'rgba(250,244,228,0.96)');
    poly(ctx, [{ x: p.x, y: p.y - 5.0 * s }, { x: p.x + 1.5 * s, y: p.y - 4.6 * s },
               { x: p.x, y: p.y - 4.15 * s }], C('#c8503c', p.z));
    const lamp = { x: p.x - 2.05 * s, y: p.y - 1.5 * s };
    if (DAYLIGHT < 0.8) ellipse(ctx, lamp.x, lamp.y, 0.85 * s, 0.85 * s, 'rgba(255,205,110,0.35)');
    ctx.fillStyle = DAYLIGHT < 0.8 ? '#ffd873' : '#c8d4dc';
    ctx.fillRect(lamp.x - 0.16 * s, lamp.y - 0.2 * s, 0.32 * s, 0.4 * s);
  }
}

function drawShard(ctx, shard, state) {
  if (shard.taken) return;
  const bob = Math.sin(state.time * 2.2 + shard.x) * 0.3;
  const p = P(shard.x, shard.y + 1.5 + bob, shard.z);
  if (!p || p.z > 165) return;
  const pulse = 1 + Math.sin(state.time * 3.4 + shard.z) * 0.14;
  ellipse(ctx, p.x, p.y, 1.25 * p.s * pulse, 1.25 * p.s * pulse, 'rgba(255,170,70,0.30)');
  const w = 0.42 * p.s * pulse, h = 0.85 * p.s * pulse;
  poly(ctx, [{ x: p.x, y: p.y - h }, { x: p.x + w, y: p.y }, { x: p.x, y: p.y + h },
             { x: p.x - w, y: p.y }], '#ffb84a');
  poly(ctx, [{ x: p.x, y: p.y - h }, { x: p.x + w * 0.45, y: p.y }, { x: p.x, y: p.y + h }],
       'rgba(255,242,205,0.9)');
  ctx.strokeStyle = 'rgba(255,214,140,0.85)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 3; i++) {
    const a = state.time * 2 + i * 2.1 + shard.x;
    const sx = p.x + Math.cos(a) * 0.95 * p.s, sy = p.y + Math.sin(a) * 0.8 * p.s;
    ctx.beginPath();
    ctx.moveTo(sx - 4, sy); ctx.lineTo(sx + 4, sy);
    ctx.moveTo(sx, sy - 4); ctx.lineTo(sx, sy + 4);
    ctx.stroke();
  }
}

// Drifting pollen by day, fireflies by night; birds circle the vale.
function drawAtmosphere(ctx, state) {
  const p = state.player;
  const night = DAYLIGHT < 0.5;
  for (let i = 0; i < 70; i++) {
    const seed = i * 37.7;
    const x = p.x + Math.sin(seed + state.time * 0.11) * 34;
    const z = p.z + Math.cos(seed * 1.3 + state.time * 0.09) * 34;
    const y = heightAt(x, z) + 1.2 + Math.sin(state.time * 0.9 + seed) * 0.8;
    const pt = P(x, y, z);
    if (!pt || pt.z > 80) continue;
    const glow = night ? 0.55 + 0.45 * Math.sin(state.time * 3 + seed * 4) : 0.35;
    ellipse(ctx, pt.x, pt.y, night ? 2.6 : 1.7, night ? 2.6 : 1.7,
            night ? `rgba(190,255,150,${glow})` : `rgba(255,250,220,${glow})`);
  }
  ctx.strokeStyle = 'rgba(40,50,70,0.75)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 9; i++) {
    const a = state.time * 0.07 + i * 0.8;
    const cx = Math.cos(a) * (46 + i * 4), cz = -18 + Math.sin(a) * (40 + i * 3);
    const pt = P(cx, 44 + Math.sin(state.time + i) * 2.5, cz);
    if (!pt) continue;
    const flap = Math.sin(state.time * 7 + i * 2) * 4;
    const w = clamp(0.55 * pt.s, 3, 13);
    ctx.beginPath();
    ctx.moveTo(pt.x - w, pt.y - flap);
    ctx.quadraticCurveTo(pt.x - w * 0.4, pt.y + 2, pt.x, pt.y);
    ctx.quadraticCurveTo(pt.x + w * 0.4, pt.y + 2, pt.x + w, pt.y - flap);
    ctx.stroke();
  }
}

// ---- main entry -------------------------------------------------------------
export function drawWorld(ctx, state, W, H) {
  const sky = skyAt(state.dayT);
  AMBIENT = sky.ambient; WARM = sky.warm; DAYLIGHT = sky.daylight;
  FOG = mix(sky.horizon, [120, 140, 170], 0.35);
  P = makeProjector(state, W, H);
  P.camPos = state.camera;

  drawSky(ctx, state, W, H, sky);
  drawTerrain(ctx, W, H);
  drawRoadsAndWater(ctx, state, W, H);

  // Every solid thing sorted far-to-near so nearer ones overlap correctly
  const drawables = [];
  const push = (x, y, z, fn, maxDist = 200) => {
    const p = P(x, y, z);
    if (p && p.z < maxDist && p.x > -260 && p.x < W + 260 && p.y > -320 && p.y < H + 160)
      drawables.push({ z: p.z, fn });
  };
  for (const o of state.objects) {
    const maxD = (o.kind === 'grass' || o.kind === 'flowers') ? 62 : 205;
    push(o.x, o.y + 3, o.z, () => {
      if (o.kind === 'house' || o.kind === 'cottage' || o.kind === 'hut') drawHouse(ctx, o, state);
      else if (o.kind === 'tree') drawTree(ctx, o, false);
      else if (o.kind === 'pine') drawTree(ctx, o, true);
      else if (o.kind === 'windmill') drawWindmill(ctx, o, state);
      else if (o.kind === 'lighthouse') drawLighthouse(ctx, o, state);
      else if (o.kind === 'tower') drawTower(ctx, o, state);
      else if (o.kind === 'shrine') drawShrine(ctx, o, state);
      else if (o.kind === 'bridge') drawBridge(ctx, o);
      else drawSmallProp(ctx, o, state);
    }, maxD);
  }
  for (const shard of state.shards) push(shard.x, shard.y + 1.5, shard.z, () => drawShard(ctx, shard, state));
  for (const v of state.vehicles) push(v.x, v.y + 1, v.z, () => drawVehicle(ctx, v, state));
  for (const a of state.animals) push(a.x, a.y + 1, a.z, () => drawAnimal(ctx, a, state));
  for (const npc of state.npcs)
    push(npc.x, npc.y + 1, npc.z, () => drawPerson(ctx, npc, state,
      { label: npc.name, marker: npc.elder && state.quest === 0, idleBob: true,
        moving: npc.moving ? 0.55 : 0 }));
  const pl = state.player;
  push(pl.x, pl.y + 1, pl.z, () => drawPerson(ctx, pl, state,
    { coat: '#2e7a8a', hair: '#3a2a1c', scarf: true,
      moving: clamp(pl.speedShown / 8, 0, 1.4) }));
  drawables.sort((a, b) => b.z - a.z);
  for (const d of drawables) d.fn();

  drawAtmosphere(ctx, state);
  // Vignette to seat the scene
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.52, W / 2, H / 2, H * 1.05);
  vg.addColorStop(0, 'rgba(10,16,30,0)');
  vg.addColorStop(1, 'rgba(10,16,30,0.26)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
}

