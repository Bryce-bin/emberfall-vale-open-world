// Emberfall Vale — boot, input, game loop and screenshot staging.
// An original open-world adventure: cross the vale on foot, by cart and by
// boat, following a six-quest chain from village to summit shrine.

import { buildObjects, SHARD_SPOTS, heightAt, groundAt, regionAt, clamp, dist2d } from './world.js';
import { drawWorld, daylightAt } from './render.js';
import { drawHud, drawTitle, drawHelp, drawVictory } from './hud.js';
import { makePlayer, makeVehicles, makeCamera, stepPlayer, stepCamera, toggleVehicle, turnToward } from './player.js';
import { makeNpcs, makeAnimals, nearestInteractable, useInteractable, questTarget, collectShard } from './quests.js';
import { startAudio, updateMusic, playChime, toggleMute } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let W = 1280, H = 720;
function resize() {
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = W; canvas.height = H;
}
window.addEventListener('resize', resize);
resize();

const state = {
  time: 0, elapsed: 0, dayT: 0.34, started: false, help: false, won: false,
  victoryShown: false, muted: false, dialogue: null, toast: null,
  quest: 0, shardsHeld: 0, millLit: false, bellRung: false, beaconLit: false,
  region: 'Emberfall Vale', regionUntil: 0,
  player: makePlayer(), vehicles: makeVehicles(), camera: makeCamera(),
  objects: buildObjects(), npcs: makeNpcs(), animals: makeAnimals(),
  shards: SHARD_SPOTS.map(([x, z]) => ({ x, z, y: heightAt(x, z), taken: false })),
  mouse: { x: -99, y: -99 },
};
state.player.y = groundAt(state.player.x, state.player.z);
for (const v of state.vehicles) if (v.id === 'cart') v.y = groundAt(v.x, v.z);
snapCamera();

function snapCamera() {
  const cam = state.camera, p = state.player;
  cam.x = p.x - Math.sin(cam.yaw) * Math.cos(cam.pitch) * cam.dist;
  cam.z = p.z + Math.cos(cam.yaw) * Math.cos(cam.pitch) * cam.dist;
  cam.y = p.y + 2.2 + Math.sin(cam.pitch) * cam.dist;
}
function toast(text, seconds = 4.5) {
  state.toast = { text, until: state.time + seconds };
}

// ---- input ------------------------------------------------------------------
const keys = new Set();
let dragging = false, lastMouse = { x: 0, y: 0 };
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (e.repeat) return;
  keys.add(k);
  startAudio();
  if (!state.started && (k === 'enter' || k === ' ')) return beginJourney();
  if (k === 'h' || k === 'escape') state.help = !state.help;
  if (k === 'm') { state.muted = toggleMute(); toast(state.muted ? 'Sound off' : 'Sound on', 2); }
  if (!state.started || state.help) return;
  if (k === 'e') pressInteract();
  if (k === 'f') {
    const msg = toggleVehicle(state);
    if (msg) { toast(msg, 4); playChime('ui'); }
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointerdown', (e) => {
  startAudio();
  dragging = true;
  lastMouse = { x: e.clientX, y: e.clientY };
  if (!state.started) return beginJourney();
  if (state.dialogue) return pressInteract();
  if (state.won && !state.victoryShown) return;
  if (state.won && state.victoryShown) { state.victoryShown = false; state.won = false; }
});
window.addEventListener('pointerup', () => { dragging = false; });
window.addEventListener('pointermove', (e) => {
  state.mouse = { x: e.clientX, y: e.clientY };
  if (!dragging || !state.started) return;
  const dx = e.clientX - lastMouse.x, dy = e.clientY - lastMouse.y;
  lastMouse = { x: e.clientX, y: e.clientY };
  state.camera.yaw += dx * 0.0052;
  state.camera.pitch = clamp(state.camera.pitch + dy * 0.0042, 0.1, 1.18);
});
window.addEventListener('wheel', (e) => {
  state.camera.dist = clamp(state.camera.dist + Math.sign(e.deltaY) * 2.4, 11, 44);
}, { passive: true });

function beginJourney() {
  state.started = true;
  toast('Speak with Elder Mara by the village well — follow the gold ◆', 5.5);
  state.regionUntil = state.time + 3.5;
}

function pressInteract() {
  if (state.dialogue) {
    state.dialogue.i++;
    if (state.dialogue.i >= state.dialogue.lines.length) state.dialogue = null;
    return;
  }
  const point = nearestInteractable(state);
  if (!point) return;
  const result = useInteractable(state, point);
  if (!result) return;
  if (result.dialogue) state.dialogue = result.dialogue;
  if (result.toast) toast(result.toast, 5);
  if (result.chime) playChime(result.chime);
  else if (result.dialogue) playChime('ui');
  if (result.won) { state.victoryShown = true; }
}

function readInput() {
  const f = (keys.has('w') || keys.has('arrowup') ? 1 : 0) -
            (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
  const s = (keys.has('d') || keys.has('arrowright') ? 1 : 0) -
            (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  return { forward: f, strafe: s, sprint: keys.has('shift'), jump: keys.has(' ') };
}

// ---- living world -------------------------------------------------------------
function wander(who, home, radius, speed, dt) {
  who.wait -= dt;
  const d = dist2d(who.x, who.z, who.tx, who.tz);
  if (d < 0.7 || who.wait < -14) {
    who.moving = false;
    if (who.wait <= 0) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * radius;
      who.tx = home[0] + Math.cos(a) * r;
      who.tz = home[1] + Math.sin(a) * r;
      who.wait = 2.5 + Math.random() * 5;
    }
    return;
  }
  who.moving = true;
  const want = Math.atan2(who.tx - who.x, -(who.tz - who.z));
  who.facing = turnToward(who.facing || 0, want, 3.2 * dt);
  who.x += Math.sin(who.facing) * speed * dt;
  who.z -= Math.cos(who.facing) * speed * dt;
  who.y = groundAt(who.x, who.z);
  if (who.walkPhase === undefined) who.walkPhase = 0;
  who.walkPhase += dt * speed * 1.7;
}

function update(dt) {
  state.time += dt;
  if (!state.started || state.help || state.victoryShown) return;
  state.elapsed += dt;
  state.dayT = (state.dayT + dt / 280) % 1; // a full day in under five minutes
  const input = state.dialogue ? { forward: 0, strafe: 0, sprint: false, jump: false } : readInput();
  stepPlayer(state, input, dt);
  stepCamera(state, dt);
  for (const npc of state.npcs) wander(npc, npc.home, npc.elder ? 3.5 : 7, 1.7, dt);
  for (const a of state.animals)
    wander(a, a.kind === 'sheep' ? [-46, 60] : [54, 56], a.kind === 'sheep' ? 13 : 19, 1.25, dt);
  // Ember shard pickup
  for (const shard of state.shards) {
    if (!shard.taken && dist2d(state.player.x, state.player.z, shard.x, shard.z) < 2.3) {
      toast(collectShard(state, shard), 4.5);
      playChime('shard');
    }
  }
  // Region banner on arrival somewhere new (locked while staging shots)
  const region = regionAt(state.player.x, state.player.z);
  if (!state.regionLocked && region !== state.region) {
    state.region = region;
    state.regionUntil = state.time + 3.6;
  }
  updateMusic(dt, daylightAt(state.dayT) > 0.5);
}

function currentPrompt() {
  if (!state.started || state.dialogue || state.help) return null;
  const p = state.player;
  if (p.riding) return '[F] Hop off the ' + p.riding.name.toLowerCase();
  for (const v of state.vehicles)
    if (dist2d(p.x, p.z, v.x, v.z) < 5) return '[F] Ride the ' + v.name.toLowerCase();
  const point = nearestInteractable(state);
  return point ? '[E] ' + point.label : null;
}

// ---- screenshot staging -------------------------------------------------------
// ?shot=1..4 freezes a composed scene (used for the entry screenshots);
// ?shot=start shows the title over the cover vista.
function stageShot(name) {
  const p = state.player, cam = state.camera;
  const place = (x, z, yaw, pitch, dist, dayT, quest) => {
    p.x = x; p.z = z; p.y = groundAt(x, z); p.facing = yaw;
    p.vx = p.vz = 0; p.speedShown = 0; p.health = 100; p.stamina = 86;
    cam.yaw = yaw; cam.pitch = pitch; cam.dist = dist;
    state.dayT = dayT; state.quest = quest; state.time = 42;
    state.started = true; snapCamera();
  };
  state.regionLocked = true;
  if (name === '1' || name === 'start') {
    place(-11, 46, -0.80, 0.34, 26, 0.355, 1);
    state.shardsHeld = 2;
    state.shards[0].taken = true; state.shards[11].taken = true;
    state.region = 'Emberfall Village'; state.regionUntil = 46;
    toast('Ember shards gathered: 2 / 5 — the wilds still glow', 99);
    if (name === 'start') state.started = false;
  } else if (name === '2') {
    place(28.5, 27, -0.28, 0.42, 26, 0.46, 3);
    state.shardsHeld = 5; state.millLit = true;
    const boat = state.vehicles.find((v) => v.id === 'boat');
    boat.x = 28.5; boat.z = 27; boat.facing = -0.28; boat.y = 0.25;
    p.riding = boat; p.y = 0.8; snapCamera();
    state.region = 'River Liss'; state.regionUntil = 46;
    toast('Sailing to Pinewatch Tower — ring the bell in the pines', 99);
  } else if (name === '3') {
    place(53, 72, 0.36, 0.33, 28, 0.615, 3);
    state.shardsHeld = 7; state.millLit = true;
    state.shards[6].x = 56.5; state.shards[6].z = 67;
    state.shards[6].y = heightAt(56.5, 67);
    state.region = 'Pinewatch Tower'; state.regionUntil = 46;
    toast('The bell waits above the pines — press E at the tower door', 99);
  } else if (name === '4') {
    place(48, -22, 0.87, 0.28, 28, 0.732, 6);
    state.shardsHeld = 12;
    state.shards.forEach((s) => { s.taken = true; });
    state.millLit = true; state.bellRung = true; state.beaconLit = true; state.won = true;
    state.region = 'Sunspire Lighthouse'; state.regionUntil = 46;
    toast('Quest complete: The Last Ember — the vale glows again!', 99);
  }
}
const shotParam = new URLSearchParams(location.search).get('shot');
if (shotParam) stageShot(shotParam);

// ---- loop ---------------------------------------------------------------------
let last = performance.now();
function frame(now) {
  const dt = shotParam ? 0 : Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  drawWorld(ctx, state, W, H);
  if (state.started) drawHud(ctx, state, W, H, questTarget(state), currentPrompt());
  if (!state.started) drawTitle(ctx, state, W, H);
  if (state.help) drawHelp(ctx, W, H);
  if (state.victoryShown) drawVictory(ctx, state, W, H);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
