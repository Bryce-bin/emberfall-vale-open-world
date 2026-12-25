// Heads-up display: quest tracker, health and stamina, shard count, region
// banner, toasts, dialogue, and the title / help / victory overlays.
// All drawn on the game canvas so screenshots show the full interface.

import { QUESTS } from './quests.js';
import { drawMinimap, drawCompass } from './minimap.js';
import { clamp } from './world.js';

function panel(ctx, x, y, w, h, r = 14) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = 'rgba(20,27,38,0.66)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(200,164,92,0.75)';
  ctx.lineWidth = 1.8;
  ctx.stroke();
}
function bar(ctx, x, y, w, h, frac, color, label) {
  ctx.fillStyle = 'rgba(10,14,20,0.72)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
  ctx.fillStyle = color;
  const fw = Math.max(0, (w - 4) * clamp(frac, 0, 1));
  if (fw > 2) { ctx.beginPath(); ctx.roundRect(x + 2, y + 2, fw, h - 4, (h - 4) / 2); ctx.fill(); }
  ctx.fillStyle = '#fff6e0';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 9, y + h - 4.5);
}

export function drawHud(ctx, state, W, H, target, prompt) {
  const p = state.player;
  drawCompass(ctx, state, W, target);
  drawMinimap(ctx, state, W - 118, 128, 96, target);

  // Quest tracker, top-left
  const quest = QUESTS[Math.min(state.quest, QUESTS.length - 1)];
  panel(ctx, 18, 18, 330, 108);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd24a';
  ctx.font = 'bold 13px sans-serif';
  ctx.fillText('◆ QUEST ' + Math.min(state.quest + 1, 6) + ' / 6', 36, 44);
  ctx.fillStyle = '#fff6e0';
  ctx.font = 'bold 21px sans-serif';
  ctx.fillText(quest.title, 36, 70);
  ctx.fillStyle = 'rgba(255,246,224,0.88)';
  ctx.font = '15px sans-serif';
  wrapText(ctx, quest.goal, 36, 93, 298, 19, 2);
  if (target) {
    const d = Math.round(Math.hypot(target.x - p.x, target.z - p.z));
    ctx.fillStyle = '#ffd24a';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('◆ ' + d + 'm', 332, 44);
    ctx.textAlign = 'left';
  }

  // Vitals and inventory, bottom-left
  panel(ctx, 18, H - 118, 268, 100);
  bar(ctx, 34, H - 100, 236, 19, p.health / 100, '#e84a5a', '♥ Health');
  bar(ctx, 34, H - 73, 236, 19, p.stamina / 100, '#5ac86a', '⚡ Stamina');
  ctx.fillStyle = '#ffb84a';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText('◆ Shards: ' + state.shardsHeld + ' / 12', 34, H - 30);
  if (p.riding) {
    ctx.fillStyle = '#9fd8ff';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(p.riding.id === 'boat' ? '⛵ Sailing the Liss' : '🛒 On the cart', 168, H - 30);
  }

  // Controls reminder, bottom-right
  ctx.fillStyle = 'rgba(255,246,224,0.82)';
  ctx.font = '13.5px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('WASD move · Shift sprint · Space jump · E talk/use · F ride', W - 20, H - 42);
  ctx.fillText('Drag mouse to look · Wheel zoom · H help · M sound ' + (state.muted ? 'off' : 'on'), W - 20, H - 20);
  ctx.textAlign = 'left';

  // Region banner when arriving somewhere new
  if (state.regionUntil > state.time) {
    const fade = clamp((state.regionUntil - state.time) / 0.8, 0, 1);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff6e0';
    ctx.font = 'bold 40px Georgia, serif';
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 10;
    ctx.fillText(state.region, W / 2, 118);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffd24a';
    ctx.fillRect(W / 2 - 90, 132, 180, 3);
    ctx.restore();
    ctx.textAlign = 'left';
  }

  // Interact prompt, centre-bottom
  if (prompt && !state.dialogue) {
    ctx.font = 'bold 17px sans-serif';
    const wdt = ctx.measureText(prompt).width + 44;
    panel(ctx, W / 2 - wdt / 2, H - 168, wdt, 42, 21);
    ctx.fillStyle = '#fff6e0';
    ctx.textAlign = 'center';
    ctx.fillText(prompt, W / 2, H - 141);
    ctx.textAlign = 'left';
  }

  // Toast message
  if (state.toast && state.toast.until > state.time && !state.dialogue) {
    ctx.font = 'bold 17px sans-serif';
    const wdt = Math.min(W - 120, ctx.measureText(state.toast.text).width + 48);
    panel(ctx, W / 2 - wdt / 2, H - 226, wdt, 44, 12);
    ctx.fillStyle = '#ffe9b0';
    ctx.textAlign = 'center';
    ctx.fillText(state.toast.text, W / 2, H - 198);
    ctx.textAlign = 'left';
  }

  // Dialogue box
  if (state.dialogue) {
    const d = state.dialogue;
    panel(ctx, W / 2 - 360, H - 190, 720, 128, 16);
    ctx.fillStyle = '#ffd24a';
    ctx.font = 'bold 19px sans-serif';
    ctx.fillText(d.name, W / 2 - 330, H - 152);
    ctx.fillStyle = '#fff6e0';
    ctx.font = '18px sans-serif';
    wrapText(ctx, d.lines[d.i], W / 2 - 330, H - 120, 660, 24, 2);
    ctx.fillStyle = 'rgba(255,246,224,0.7)';
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(d.i < d.lines.length - 1 ? 'E / Click ▸' : 'E / Click to close', W / 2 + 330, H - 78);
    ctx.textAlign = 'left';
  }
}

function wrapText(ctx, text, x, y, maxW, lineH, maxLines) {
  const words = text.split(' ');
  let line = '', lines = 0;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y + lines * lineH);
      lines++;
      if (lines >= maxLines) return;
      line = word;
    } else line = test;
  }
  if (line && lines < maxLines) ctx.fillText(line, x, y + lines * lineH);
}

// ---- overlays ---------------------------------------------------------------
export function drawTitle(ctx, state, W, H) {
  ctx.fillStyle = 'rgba(14,20,34,0.42)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd24a';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText('◆  A N   O P E N - W O R L D   A D V E N T U R E  ◆', W / 2, H * 0.20);
  ctx.fillStyle = '#fff6e0';
  ctx.font = 'bold 84px Georgia, serif';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 16;
  ctx.fillText('Emberfall Vale', W / 2, H * 0.20 + 88);
  ctx.shadowBlur = 0;
  ctx.font = '21px Georgia, serif';
  ctx.fillStyle = 'rgba(255,246,224,0.94)';
  ctx.fillText('The hearth-crystal has gone cold. Cross the vale — village, mill,', W / 2, H * 0.20 + 132);
  ctx.fillText('river, pine tower, lighthouse and peak — and bring back the fire.', W / 2, H * 0.20 + 160);
  // Play button
  const bw = 300, bh = 62, bx = W / 2 - bw / 2, by = H * 0.62;
  const hover = state.mouse.x > bx && state.mouse.x < bx + bw &&
                state.mouse.y > by && state.mouse.y < by + bh;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 31);
  ctx.fillStyle = hover ? '#f0a03c' : '#e88a2e';
  ctx.fill();
  ctx.strokeStyle = '#fff0d0'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#2a1a08';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('▶  Begin the journey', W / 2, by + 40);
  ctx.fillStyle = 'rgba(255,246,224,0.9)';
  ctx.font = '16px sans-serif';
  ctx.fillText('WASD / arrows move · drag mouse to look · wheel zoom · Shift sprint · Space jump', W / 2, by + 102);
  ctx.fillText('E talk & use · F ride the cart or boat · follow the gold ◆ on your map', W / 2, by + 128);
  ctx.textAlign = 'left';
}

export function drawHelp(ctx, W, H) {
  ctx.fillStyle = 'rgba(12,18,30,0.62)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 330, H / 2 - 252, 660, 504, 18);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd24a';
  ctx.font = 'bold 32px Georgia, serif';
  ctx.fillText('How to roam Emberfall Vale', W / 2, H / 2 - 196);
  const rows = [
    ['W A S D / Arrows', 'Move (relative to the camera)'],
    ['Drag mouse', 'Orbit the camera around you'],
    ['Mouse wheel', 'Zoom in and out'],
    ['Shift', 'Sprint (drains stamina)'],
    ['Space', 'Jump'],
    ['E', 'Talk, ring, light, read — use nearby things'],
    ['F', 'Ride the village cart or the river boat'],
    ['M', 'Toggle ambient sound and music'],
    ['H / Esc', 'This help / pause'],
  ];
  ctx.font = '18px sans-serif';
  rows.forEach(([key, what], i) => {
    const y = H / 2 - 146 + i * 37;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd24a';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(key, W / 2 - 24, y);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff6e0';
    ctx.font = '18px sans-serif';
    ctx.fillText(what, W / 2 + 8, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,246,224,0.85)';
  ctx.font = '16px sans-serif';
  ctx.fillText('Follow the gold ◆ and the dashed route on your map. Roads, the river', W / 2, H / 2 + 208);
  ctx.fillText('and the boat all lead somewhere — 12 ember shards hide off the path.', W / 2, H / 2 + 232);
  ctx.textAlign = 'left';
}

export function drawVictory(ctx, state, W, H) {
  ctx.fillStyle = 'rgba(20,16,30,0.45)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 350, H / 2 - 190, 700, 380, 20);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd24a';
  ctx.font = 'bold 52px Georgia, serif';
  ctx.fillText('✦ The Vale Glows Again ✦', W / 2, H / 2 - 104);
  ctx.fillStyle = '#fff6e0';
  ctx.font = '20px Georgia, serif';
  ctx.fillText('Mill turning, bell ringing, beacon lit, shrine warm —', W / 2, H / 2 - 56);
  ctx.fillText('Emberfall Vale is whole because you crossed it.', W / 2, H / 2 - 26);
  ctx.font = 'bold 21px sans-serif';
  ctx.fillStyle = '#ffb84a';
  ctx.fillText('◆ Ember shards found: ' + state.shardsHeld + ' / 12', W / 2, H / 2 + 30);
  const mins = Math.floor(state.elapsed / 60), secs = Math.floor(state.elapsed % 60);
  ctx.fillStyle = '#9fd8ff';
  ctx.fillText('Journey time: ' + mins + ':' + String(secs).padStart(2, '0'), W / 2, H / 2 + 66);
  const bw = 320, bh = 58, bx = W / 2 - bw / 2, by = H / 2 + 96;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 29);
  ctx.fillStyle = '#e88a2e'; ctx.fill();
  ctx.strokeStyle = '#fff0d0'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = '#2a1a08';
  ctx.font = 'bold 23px sans-serif';
  ctx.fillText('Keep roaming freely', W / 2, by + 37);
  ctx.textAlign = 'left';
}
