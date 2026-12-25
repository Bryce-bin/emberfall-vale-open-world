// Quest chain, NPCs, animals and interactable points of interest.
// The chain sends the player across the whole vale: village -> mill ->
// bridge and tower -> lighthouse -> the summit shrine.

import { heightAt, dist2d, landmark } from './world.js';

export const QUESTS = [
  { title: 'A Cold Hearth', goal: 'Speak with Elder Mara in Emberfall Village',
    target: { x: -30, z: 26, label: 'Elder Mara' } },
  { title: 'Gather the Embers', goal: 'Collect 5 ember shards glowing in the wilds',
    target: null }, // nearest shard, filled in live
  { title: 'Wake the Mill', goal: 'Carry the embers to Keeper Bram at Grainwind Mill',
    target: { x: -59, z: -35, label: 'Grainwind Mill' } },
  { title: 'The Bell in the Pines', goal: 'Cross Stonebridge and ring the Pinewatch Tower bell',
    target: { x: 58, z: 60, label: 'Pinewatch Tower' } },
  { title: 'Light for the Shore', goal: 'Light the Sunspire Lighthouse beacon',
    target: { x: 88, z: -58, label: 'Sunspire Lighthouse' } },
  { title: 'The Last Ember', goal: 'Climb Ember Peak and place the ember in the shrine',
    target: { x: -80, z: -82, label: 'Ember Peak Shrine' } },
  { title: 'Vale Restored', goal: 'The vale glows again — roam freely, traveller',
    target: null },
];

export function makeNpcs() {
  const folk = [
    { name: 'Elder Mara', x: -30, z: 26, home: [-32, 28], coat: '#7a3b69', hair: '#e8e4da', elder: true,
      lines: ['The hearth-crystal went cold in the night, traveller.',
              'Ember shards still glow out in the wilds — gather five for me.',
              'Follow the road, watch the map, and mind the river. The boat at the dock is yours.'] },
    { name: 'Keeper Bram', x: -59, z: -35, home: [-59, -35], coat: '#8a5a2b', hair: '#4a3220',
      lines: ['You brought embers! The mill sails will turn again by supper.',
              'Next, ring the bell at Pinewatch Tower so the forest folk know.',
              'Cross Stonebridge, then take the pine road south-east.'] },
    { name: 'Fisher Wren', x: 45, z: -31, home: [45, -31], coat: '#2b6a8a', hair: '#20303a',
      lines: ['Lake Mirren is calm today. The lighthouse keeper is long gone, though.',
              'If you reach Sunspire, light the beacon — ships still look for it.'] },
    { name: 'Baker Pip', x: -36, z: 31, home: [-36, 31], coat: '#b8542e', hair: '#d8a03c',
      lines: ['Fresh ember-bread! Well… once the hearth is lit again.',
              'The cart by the green is fast on roads. Press F to hitch a ride.'] },
    { name: 'Herder June', x: -48, z: 52, home: [-48, 52], coat: '#4a7a3a', hair: '#6a4a2a',
      lines: ['My sheep wander if the bell stays silent. Ring it, would you?',
              'Shards glow brightest at dusk. Lovely, if you ask me.'] },
    { name: 'Scout Ash', x: 24, z: 12, home: [24, 12], coat: '#3a5a4a', hair: '#222222',
      lines: ['Stonebridge holds, but the current under it is quick.',
              'Swimming slows you down. The boat, though — the boat flies.'] },
  ];
  return folk.map((f, i) => ({ ...f, y: heightAt(f.x, f.z), phase: i * 1.7,
                               tx: f.x, tz: f.z, wait: i * 2, facing: i }));
}

export function makeAnimals() {
  const sheep = [];
  for (let i = 0; i < 9; i++)
    sheep.push({ kind: 'sheep', x: -52 + (i % 3) * 7, z: 56 + Math.floor(i / 3) * 6,
                 phase: i * 2.3, tx: 0, tz: 0, wait: i });
  const deer = [];
  for (let i = 0; i < 6; i++)
    deer.push({ kind: 'deer', x: 38 + i * 7, z: 46 + (i % 3) * 13,
                phase: i * 1.9, tx: 0, tz: 0, wait: i * 1.5 });
  return [...sheep, ...deer].map((a) => ({ ...a, y: heightAt(a.x, a.z), tx: a.x, tz: a.z, facing: 0 }));
}

// Points the player can use with E (vehicles use F, handled in player.js).
export function interactables(state) {
  const pts = [];
  for (const npc of state.npcs)
    pts.push({ id: 'npc:' + npc.name, x: npc.x, z: npc.z, r: 3.4, label: 'Talk to ' + npc.name, npc });
  pts.push({ id: 'bell', x: 58, z: 60, r: 5, label: 'Ring the Pinewatch bell' });
  pts.push({ id: 'beacon', x: 88, z: -58, r: 6, label: 'Light the Sunspire beacon' });
  pts.push({ id: 'shrine', x: -80, z: -82, r: 5.5, label: 'Place the ember in the shrine' });
  pts.push({ id: 'well', x: -32, z: 28, r: 3.4, label: 'Draw water from the well' });
  for (const o of state.objects)
    if (o.kind === 'sign') pts.push({ id: 'sign', x: o.x, z: o.z, r: 3.2, label: 'Read sign: ' + o.label, sign: o });
  return pts;
}

export function nearestInteractable(state) {
  let best = null, bestD = 1e9;
  for (const p of interactables(state)) {
    const d = dist2d(state.player.x, state.player.z, p.x, p.z);
    if (d < p.r && d < bestD) { best = p; bestD = d; }
  }
  return best;
}

// Where the quest marker (and the minimap route line) points right now.
export function questTarget(state) {
  const q = QUESTS[state.quest];
  if (!q) return null;
  if (state.quest === 1) {
    let best = null, bestD = 1e9;
    for (const s of state.shards) {
      if (s.taken) continue;
      const d = dist2d(state.player.x, state.player.z, s.x, s.z);
      if (d < bestD) { bestD = d; best = s; }
    }
    return best ? { x: best.x, z: best.z, label: 'Ember shard' } : null;
  }
  return q.target;
}

// Advance the chain when the player uses the right point. Returns a
// {toast, dialogue, won} result for main.js to present, or null.
export function useInteractable(state, point) {
  const q = state.quest;
  const say = (npc) => ({ dialogue: { name: npc.name, lines: npc.lines, i: 0 } });
  if (point.npc) {
    if (point.npc.elder && q === 0) {
      state.quest = 1;
      return { ...say(point.npc), toast: 'Quest updated: Gather the Embers (0/5)' };
    }
    if (point.npc.name === 'Keeper Bram' && q === 2) {
      state.quest = 3; state.millLit = true;
      return { ...say(point.npc), toast: 'The mill sails turn again! Quest: The Bell in the Pines' };
    }
    return say(point.npc);
  }
  if (point.id === 'bell') {
    if (q === 3) { state.quest = 4; state.bellRung = true;
      return { toast: 'The Pinewatch bell rolls over the forest! Quest: Light for the Shore', chime: 'bell' }; }
    return { toast: 'The bell hums softly in the pine wind.', chime: 'bell' };
  }
  if (point.id === 'beacon') {
    if (q === 4) { state.quest = 5; state.beaconLit = true;
      return { toast: 'Sunspire blazes over the shore! Quest: The Last Ember', chime: 'fanfare' }; }
    if (q < 4) return { toast: 'The beacon is cold. Something must come first…' };
    return { toast: 'The beacon sweeps the dark water, steady and bright.' };
  }
  if (point.id === 'shrine') {
    if (q === 5) { state.quest = 6; state.won = true;
      return { toast: 'The last ember takes its place. The vale glows again!', chime: 'fanfare', won: true }; }
    if (q < 5) return { toast: 'An empty socket waits in the shrine stone.' };
    return { toast: 'Warm light spills from the shrine crystal.' };
  }
  if (point.id === 'well') {
    state.player.health = 100;
    return { toast: 'Cool well water. You feel restored. (Health full)' };
  }
  if (point.id === 'sign') return { toast: 'Signpost: ' + point.sign.label };
  return null;
}

// Picking up shards can complete the gathering quest.
export function collectShard(state, shard) {
  shard.taken = true;
  state.shardsHeld++;
  if (state.quest === 1 && state.shardsHeld >= 5) {
    state.quest = 2;
    return 'Five embers gathered! Quest: Wake the Mill — head north-west';
  }
  return `Ember shard collected (${state.shardsHeld} held)`;
}

export function landmarkNameNear(x, z) {
  for (const l of ['village', 'windmill', 'bridge', 'tower', 'lighthouse', 'peak']) {
    const lm = landmark(l);
    if (dist2d(x, z, lm.x, lm.z) < 16) return lm.name;
  }
  return null;
}
