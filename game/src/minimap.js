// Minimap and compass. The map is painted from the same heightfield, roads
// and river the 3D view uses, so it always matches the world: village,
// mill, bridge, tower, lighthouse, lake and peak all sit where they should.

import { heightAt, riverCenterX, ROADS, LANDMARKS, LAKE, clamp } from './world.js';

let mapCanvas = null;
const MAP_R = 122; // world units from centre to map edge

function paintBaseMap() {
  mapCanvas = document.createElement('canvas');
  mapCanvas.width = mapCanvas.height = 360;
  const g = mapCanvas.getContext('2d');
  const cell = 6;
  for (let py = 0; py < 360; py += cell) {
    for (let px = 0; px < 360; px += cell) {
      const x = (px / 360 - 0.5) * MAP_R * 2;
      const z = (py / 360 - 0.5) * MAP_R * 2;
      const h = heightAt(x, z);
      let col;
      if (h < 0.35) col = '#3d84b8';                   // river, lake, sea
      else if (h > 22) col = '#e8ecf2';                // snowcap
      else if (h > 13) col = '#8d8a90';                // high rock
      else if (x > 28 && z > 24) col = '#2f6b3e';      // pine forest
      else if (h < 0.8) col = '#d8c491';               // shore
      else col = h > 7 ? '#6fae5c' : '#7fbc66';        // meadows
      g.fillStyle = col;
      g.fillRect(px, py, cell, cell);
    }
  }
  const toMap = (x, z) => [(x / (MAP_R * 2) + 0.5) * 360, (z / (MAP_R * 2) + 0.5) * 360];
  // River ribbon
  g.strokeStyle = '#4d97cc';
  g.lineWidth = 7;
  g.beginPath();
  for (let z = -122; z <= 122; z += 6) {
    const [mx, my] = toMap(riverCenterX(z), z);
    if (z === -122) g.moveTo(mx, my); else g.lineTo(mx, my);
  }
  g.stroke();
  // Lake
  const [lx, ly] = toMap(LAKE.x, LAKE.z);
  g.fillStyle = '#4d97cc';
  g.beginPath(); g.arc(lx, ly, (LAKE.r / (MAP_R * 2)) * 360, 0, 7); g.fill();
  // Roads
  g.strokeStyle = '#e6cf9e';
  g.lineWidth = 3.4;
  g.lineCap = 'round';
  for (const road of ROADS) {
    g.beginPath();
    road.forEach(([x, z], i) => {
      const [mx, my] = toMap(x, z);
      if (i === 0) g.moveTo(mx, my); else g.lineTo(mx, my);
    });
    g.stroke();
  }
}

export function drawMinimap(ctx, state, cx, cy, radius, target) {
  if (!mapCanvas) paintBaseMap();
  const p = state.player;
  ctx.save();
  // Circular map window with a brass rim
  ctx.beginPath(); ctx.arc(cx, cy, radius + 5, 0, 7);
  ctx.fillStyle = 'rgba(24,30,40,0.72)'; ctx.fill();
  ctx.strokeStyle = '#c8a45c'; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, radius, 0, 7); ctx.clip();
  // North-up map, centred on the player, zoomed to the nearby vale
  const view = 150; // world units across the map window
  const scale = (radius * 2) / view;
  const srcScale = 360 / (MAP_R * 2);
  const srcX = (p.x / (MAP_R * 2) + 0.5) * 360 - (view / 2) * srcScale;
  const srcY = (p.z / (MAP_R * 2) + 0.5) * 360 - (view / 2) * srcScale;
  ctx.fillStyle = '#7fbc66';
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  // Clamp the source window to the painted map, shifting the destination
  // by the same amount so the vale never stretches at its edges.
  const srcW = view * srcScale;
  const cx0 = Math.max(0, srcX), cy0 = Math.max(0, srcY);
  const cx1 = Math.min(360, srcX + srcW), cy1 = Math.min(360, srcY + srcW);
  if (cx1 > cx0 && cy1 > cy0) {
    const k = (radius * 2) / srcW;
    ctx.drawImage(mapCanvas, cx0, cy0, cx1 - cx0, cy1 - cy0,
                  cx - radius + (cx0 - srcX) * k, cy - radius + (cy0 - srcY) * k,
                  (cx1 - cx0) * k, (cy1 - cy0) * k);
  }
  const toScreen = (x, z) => [cx + (x - p.x) * scale, cy + (z - p.z) * scale];

  // Dashed route line from the player to the quest target
  if (target) {
    const [tx, ty] = toScreen(target.x, target.z);
    ctx.strokeStyle = 'rgba(255,210,74,0.95)';
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -state.time * 26;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.setLineDash([]);
  }
  // Landmark icons
  ctx.textAlign = 'center';
  for (const lm of LANDMARKS) {
    const [mx, my] = toScreen(lm.x, lm.z);
    if (Math.hypot(mx - cx, my - cy) > radius - 8) continue;
    ctx.beginPath(); ctx.arc(mx, my, 10, 0, 7);
    ctx.fillStyle = 'rgba(24,30,40,0.66)'; ctx.fill();
    ctx.strokeStyle = lm.color; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = lm.color;
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(lm.icon, mx, my + 4.5);
  }
  // Ember shards as amber dots
  for (const s of state.shards) {
    if (s.taken) continue;
    const [mx, my] = toScreen(s.x, s.z);
    if (Math.hypot(mx - cx, my - cy) > radius - 4) continue;
    ctx.beginPath(); ctx.arc(mx, my, 3.4, 0, 7);
    ctx.fillStyle = '#ffb84a'; ctx.fill();
    ctx.strokeStyle = 'rgba(120,60,0,0.8)'; ctx.lineWidth = 1; ctx.stroke();
  }
  // Quest marker: pulsing gold diamond (clamped to the rim when far)
  if (target) {
    let [tx, ty] = toScreen(target.x, target.z);
    const d = Math.hypot(tx - cx, ty - cy);
    if (d > radius - 14) {
      tx = cx + ((tx - cx) / d) * (radius - 14);
      ty = cy + ((ty - cy) / d) * (radius - 14);
    }
    const pulse = 1 + Math.sin(state.time * 4) * 0.18;
    ctx.save();
    ctx.translate(tx, ty); ctx.rotate(Math.PI / 4); ctx.scale(pulse, pulse);
    ctx.fillStyle = '#ffd24a';
    ctx.strokeStyle = '#8a5a00'; ctx.lineWidth = 1.6;
    ctx.fillRect(-7, -7, 14, 14); ctx.strokeRect(-7, -7, 14, 14);
    ctx.restore();
  }
  // Player arrow, pointing the way the traveller faces
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.atan2(Math.sin(p.facing), -Math.cos(p.facing)) * 0 + p.facing);
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#2e7a8a'; ctx.lineWidth = 2.4;
  ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  // North marker
  ctx.fillStyle = '#fff6e0';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', cx, cy - radius - 12);
  void clamp;
}

// Compass strip across the top: cardinal points slide as you turn, with a
// gold tick toward the quest target.
export function drawCompass(ctx, state, W, target) {
  const cx = W / 2, cy = 30, half = 190;
  ctx.fillStyle = 'rgba(24,30,40,0.55)';
  ctx.beginPath(); ctx.roundRect(cx - half, cy - 17, half * 2, 34, 17); ctx.fill();
  ctx.strokeStyle = 'rgba(200,164,92,0.7)'; ctx.lineWidth = 1.6; ctx.stroke();
  const yaw = state.camera.yaw;
  const points = [[0, 'N'], [Math.PI / 4, 'NE'], [Math.PI / 2, 'E'], [3 * Math.PI / 4, 'SE'],
                  [Math.PI, 'S'], [-3 * Math.PI / 4, 'SW'], [-Math.PI / 2, 'W'], [-Math.PI / 4, 'NW']];
  ctx.textAlign = 'center';
  for (const [angle, label] of points) {
    let d = (angle - yaw) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    const x = cx + (d / (Math.PI / 2)) * half * 0.92;
    if (Math.abs(x - cx) > half - 16) continue;
    ctx.fillStyle = label.length === 1 ? '#fff6e0' : 'rgba(255,246,224,0.65)';
    ctx.font = label.length === 1 ? 'bold 17px sans-serif' : 'bold 12px sans-serif';
    ctx.fillText(label, x, cy + 6);
  }
  if (target) {
    const p = state.player;
    const bearing = Math.atan2(target.x - p.x, -(target.z - p.z));
    let d = (bearing - yaw) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    const x = cx + clamp((d / (Math.PI / 2)) * half * 0.92, -half + 14, half - 14);
    ctx.fillStyle = '#ffd24a';
    ctx.beginPath();
    ctx.moveTo(x, cy + 12); ctx.lineTo(x - 6, cy + 3); ctx.lineTo(x + 6, cy + 3);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#ffd24a';
  ctx.fillRect(cx - 1.5, cy - 17, 3, 8);
}
