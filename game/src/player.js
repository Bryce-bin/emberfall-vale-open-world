// Player movement with weight: acceleration, sprint stamina, jumping,
// swimming, slope handling — plus the rideable cart and boat, and the
// orbit camera (drag to look, wheel to zoom).

import { groundAt, heightAt, inWater, clamp, lerp, dist2d, WATER_Y, WORLD_RADIUS } from './world.js';

export function makePlayer() {
  return { x: -26, z: 36, y: 0, vx: 0, vz: 0, vy: 0, facing: -0.4,
           health: 100, stamina: 100, grounded: true, swimming: false,
           riding: null, walkPhase: 0, speedShown: 0 };
}

export function makeVehicles() {
  return [
    { id: 'cart', name: 'Village cart', x: -24, z: 31, y: 0, facing: 1.2, speed: 0 },
    { id: 'boat', name: 'River boat', x: 27.4, z: 17, y: WATER_Y, facing: 0.2, speed: 0 },
  ];
}

export function makeCamera() {
  return { yaw: -0.4, pitch: 0.52, dist: 23, x: 0, y: 10, z: 0 };
}

// One physics step. `input` = {forward, strafe, sprint, jump} in -1..1,
// movement is relative to the camera so W always runs away from the viewer.
export function stepPlayer(state, input, dt) {
  const p = state.player, cam = state.camera;
  if (p.riding) return stepVehicle(state, input, dt);

  const sin = Math.sin(cam.yaw), cos = Math.cos(cam.yaw);
  // Camera forward on the ground plane (yaw 0 = north)
  let mx = sin * input.forward + cos * input.strafe;
  let mz = -cos * input.forward + sin * input.strafe;
  const mag = Math.hypot(mx, mz);
  if (mag > 0) { mx /= mag; mz /= mag; }

  const ground = groundAt(p.x, p.z);
  p.swimming = inWater(p.x, p.z) && p.y < WATER_Y + 0.4;
  const sprinting = input.sprint && p.stamina > 1 && mag > 0 && !p.swimming;
  const topSpeed = p.swimming ? 3.2 : sprinting ? 13.5 : 7.6;
  if (sprinting) p.stamina = Math.max(0, p.stamina - 26 * dt);
  else p.stamina = Math.min(100, p.stamina + (mag > 0 ? 9 : 18) * dt);

  // Accelerate toward the wanted velocity; ground grip gives the weight
  const grip = p.grounded ? 7.5 : 2.2;
  p.vx = lerp(p.vx, mx * topSpeed, clamp(grip * dt, 0, 1));
  p.vz = lerp(p.vz, mz * topSpeed, clamp(grip * dt, 0, 1));

  // Steep slopes push back: you can climb hills, not cliffs
  const ahead = groundAt(p.x + p.vx * dt * 2, p.z + p.vz * dt * 2);
  if (p.grounded && ahead - ground > 1.15) { p.vx *= 0.35; p.vz *= 0.35; }

  p.x = clamp(p.x + p.vx * dt, -WORLD_RADIUS, WORLD_RADIUS);
  p.z = clamp(p.z + p.vz * dt, -WORLD_RADIUS, WORLD_RADIUS);

  // Vertical: jump, gravity, landing (hard falls cost health)
  const floor = p.swimming ? WATER_Y - 0.55 : groundAt(p.x, p.z);
  if (input.jump && p.grounded && !p.swimming) { p.vy = 8.6; p.grounded = false; }
  if (!p.grounded || p.y > floor + 0.02) {
    p.vy -= 24 * dt;
    p.y += p.vy * dt;
    if (p.y <= floor) {
      if (p.vy < -15) p.health = Math.max(0, p.health - (-p.vy - 15) * 2.2);
      p.y = floor; p.vy = 0; p.grounded = true;
    }
  } else { p.y = floor; p.grounded = true; }
  if (p.swimming) p.y = lerp(p.y, WATER_Y - 0.55, clamp(6 * dt, 0, 1));

  const speed = Math.hypot(p.vx, p.vz);
  p.speedShown = speed;
  if (speed > 0.6) {
    const want = Math.atan2(p.vx, -p.vz);
    p.facing = turnToward(p.facing, want, 11 * dt);
    p.walkPhase += dt * speed * 1.55;
  }
  if (p.health <= 0) { // wake up back at the village well
    p.x = -29; p.z = 30; p.y = groundAt(p.x, p.z); p.health = 70; p.vx = p.vz = 0;
    state.toast = { text: 'You wake by the village well, bruised but breathing.', until: state.time + 4 };
  } else if (p.health < 100) p.health = Math.min(100, p.health + 1.6 * dt);
}

function stepVehicle(state, input, dt) {
  const p = state.player, v = p.riding, cam = state.camera;
  const isBoat = v.id === 'boat';
  const top = isBoat ? 15 : 19;
  // Steer toward where the camera looks while W is held; S brakes/reverses
  if (input.forward !== 0) {
    v.facing = turnToward(v.facing, cam.yaw + (input.forward < 0 ? Math.PI : 0), 1.7 * dt);
    v.speed = lerp(v.speed, top * Math.abs(input.forward), clamp(0.9 * dt, 0, 1));
  } else v.speed = lerp(v.speed, 0, clamp(0.7 * dt, 0, 1));
  if (input.strafe) v.facing += input.strafe * 1.15 * dt * (v.speed > 0.5 ? 1 : 0.4);

  const nx = clamp(v.x + Math.sin(v.facing) * v.speed * dt, -WORLD_RADIUS, WORLD_RADIUS);
  const nz = clamp(v.z - Math.cos(v.facing) * v.speed * dt, -WORLD_RADIUS, WORLD_RADIUS);
  const blocked = isBoat ? heightAt(nx, nz) > WATER_Y + 0.25 : inWater(nx, nz);
  if (blocked && v.speed > 1) { v.speed *= 0.25; }
  else { v.x = nx; v.z = nz; }
  v.y = isBoat ? WATER_Y + Math.sin(state.time * 1.6) * 0.07 : groundAt(v.x, v.z);
  p.x = v.x; p.z = v.z; p.y = v.y + (isBoat ? 0.55 : 1.05);
  p.facing = v.facing; p.speedShown = v.speed;
  p.stamina = Math.min(100, p.stamina + 14 * dt);
}

// F mounts the nearest vehicle, or hops off beside it.
export function toggleVehicle(state) {
  const p = state.player;
  if (p.riding) {
    const v = p.riding;
    p.riding = null;
    p.x = v.x + Math.cos(v.facing) * 2.4;
    p.z = v.z + Math.sin(v.facing) * 2.4;
    if (v.id === 'boat' && inWater(p.x, p.z)) { p.x = v.x; p.z = v.z; }
    p.y = groundAt(p.x, p.z); p.vx = p.vz = 0;
    return 'You hop off the ' + v.name.toLowerCase() + '.';
  }
  for (const v of state.vehicles) {
    if (dist2d(p.x, p.z, v.x, v.z) < 5) {
      p.riding = v; v.speed = 0;
      return v.id === 'boat'
        ? 'Aboard the river boat — W to sail, drag mouse to steer your view, F to dock'
        : 'On the village cart — W to roll, Shift does nothing, F to hop off';
    }
  }
  return null;
}

export function turnToward(angle, target, maxStep) {
  let d = (target - angle) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return angle + clamp(d, -maxStep, maxStep);
}

// Smooth follow camera: stays behind/above the player, never under terrain.
export function stepCamera(state, dt) {
  const cam = state.camera, p = state.player;
  const tx = p.x - Math.sin(cam.yaw) * Math.cos(cam.pitch) * cam.dist;
  const tz = p.z + Math.cos(cam.yaw) * Math.cos(cam.pitch) * cam.dist;
  const ty = p.y + 2.2 + Math.sin(cam.pitch) * cam.dist;
  const k = clamp(7 * dt, 0, 1);
  cam.x = lerp(cam.x, tx, k); cam.z = lerp(cam.z, tz, k); cam.y = lerp(cam.y, ty, k);
  cam.y = Math.max(cam.y, groundAt(cam.x, cam.z) + 1.6);
}
