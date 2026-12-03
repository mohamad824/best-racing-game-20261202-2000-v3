// main.js — boots Tropic Kart Clash: renderer, menu backdrop, race setup,
// chase camera with drift swing, particle emission, the championship cup
// flow, the podium ceremony, screenshot staging and the headless autotest.
import * as THREE from 'three';
import { TRACKS, buildFrames, frameAt, trackPoint, makeRng, ROAD_HALF } from './tracks.js';
import { buildTrackScene, animateCrowd } from './trackBuilder.js';
import { KARTS, DRIVERS, buildKart, animateDriver } from './karts.js';
import { buildCrates, animateCrates } from './items.js';
import { Race, driftTierFor } from './race.js';
import { ParticlePool, RainField, SkidMarks, burstConfetti } from './particles.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { GameAudio } from './audio.js';
import { showScreen, buildGarage, buildTrackSelect, fillResults, fillStandings } from './screens.js';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 2000);
function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

window.__errors = [];
window.addEventListener('error', (e) => window.__errors.push(String(e.message || e.error)));

const trackMetas = TRACKS.map((track) => {
  const { frames, length, corners } = buildFrames(track);
  return { track, frames, length, corners };
});

const state = {
  mode: 'title', // title | garage | tracks | race | results | standings
  kartIndex: 0,
  paint: KARTS[0].color,
  trackIndex: 0,
  cup: null,
  race: null,
  world: null,
  paused: false,
  freezeSim: false,
  podiumMode: false,
  podiumTimer: 0,
  finishDelay: -1,
  simSpeed: 1,
  camPos: new THREE.Vector3(0, 6, -14),
  time: 0,
  seed: Number(params.get('seed') || 7),
};

const hud = new Hud();
const input = new Input();
window.__game = state; // debug/testing handle (autotest and staging read it)
window.__input = input;
const audio = new GameAudio();
window.addEventListener('pointerdown', () => audio.ensure(), { once: true });
window.addEventListener('keydown', () => audio.ensure(), { once: true });

// ---------- menu backdrop: sunset circuit, full grid, slow orbit ----------
let menuWorld = null;
function buildMenuWorld() {
  const meta = trackMetas[1];
  const built = buildTrackScene(meta.track, meta.frames, meta.length, 3);
  const grid = new THREE.Group();
  built.scene.add(grid);
  const karts = [];
  for (let i = 0; i < 16; i++) {
    const row = Math.floor(i / 2);
    const col = i % 2 === 0 ? -2.7 : 2.7;
    const isPlayerSlot = i === 8;
    const kartDef = isPlayerSlot ? KARTS[state.kartIndex] : KARTS[i % KARTS.length];
    const driver = isPlayerSlot ? DRIVERS[0] : DRIVERS[(i + 1) % DRIVERS.length];
    const builtKart = buildKart(kartDef, driver, isPlayerSlot ? state.paint : kartDef.color);
    const s = meta.length - 10 - row * 5.6;
    const { point, frame } = trackPoint(meta.frames, meta.length, s, col, 0.02);
    builtKart.group.position.copy(point);
    builtKart.group.rotation.y = Math.atan2(frame.tan.x, frame.tan.z);
    grid.add(builtKart.group);
    karts.push({ built: builtKart, isPlayerSlot, s, d: col });
  }
  return { ...built, meta, karts, grid };
}

function refreshMenuPlayerKart() {
  if (!menuWorld) return;
  const slot = menuWorld.karts.find((k) => k.isPlayerSlot);
  const fresh = buildKart(KARTS[state.kartIndex], DRIVERS[0], state.paint);
  fresh.group.position.copy(slot.built.group.position);
  fresh.group.rotation.copy(slot.built.group.rotation);
  menuWorld.grid.remove(slot.built.group);
  menuWorld.grid.add(fresh.group);
  slot.built = fresh;
}

// ---------- race world ----------
function buildRaceWorld(trackIndex, seed) {
  const meta = trackMetas[trackIndex];
  const built = buildTrackScene(meta.track, meta.frames, meta.length, seed);
  const crateData = buildCrates(meta.frames, meta.length);
  built.scene.add(crateData.group);
  const smoke = new ParticlePool(built.scene, 900, { opacity: 0.38, size: 1.25 });
  const flames = new ParticlePool(built.scene, 900, { additive: true, opacity: 0.68, size: 0.62 });
  const confetti = new ParticlePool(built.scene, 700, { opacity: 0.95, size: 0.65 });
  const skids = new SkidMarks(built.scene, 260);
  const rain = meta.track.theme === 'rain' ? new RainField(built.scene, 850) : null;
  return { ...built, meta, crateData, smoke, flames, confetti, skids, rain, skidTimer: 0 };
}

function makeEntries(seed) {
  const rng = makeRng(seed * 31 + 5);
  const rivals = DRIVERS.slice(1).map((driver) => ({ driver, kartDef: KARTS[Math.floor(rng() * KARTS.length)] }));
  rivals.sort((a, b) => (b.driver.skill + rng() * 0.22) - (a.driver.skill + rng() * 0.22));
  const entries = rivals.map((r) => ({ driver: r.driver, kartDef: r.kartDef, isPlayer: false }));
  entries.splice(8, 0, { driver: DRIVERS[0], kartDef: KARTS[state.kartIndex], isPlayer: true });
  return entries;
}

function startRace(trackIndex, { autopilot = false } = {}) {
  const seed = state.seed + trackIndex * 101 + (state.cup ? state.cup.raceIndex * 17 : 0);
  state.world = buildRaceWorld(trackIndex, seed);
  const entries = makeEntries(seed);
  const kartMeshes = new Map();
  for (const e of entries) {
    const built = buildKart(e.kartDef, e.driver, e.isPlayer ? state.paint : e.kartDef.color);
    if (state.world.meta.track.theme === 'night') built.cone.visible = true;
    state.world.scene.add(built.group);
    e.mesh = built;
    kartMeshes.set(e.driver.name, built);
  }
  state.world.kartMeshes = kartMeshes;
  state.race = new Race({
    track: state.world.meta.track,
    frames: state.world.meta.frames,
    length: state.world.meta.length,
    entries,
    seed,
    scene: state.world.scene,
    crateData: state.world.crateData,
  });
  state.race.autopilot = autopilot;
  state.mode = 'race';
  state.paused = false;
  state.podiumMode = false;
  state.finishDelay = -1;
  hud.prepareMinimap(state.world.meta.frames);
  hud.show(state.world.meta.track.name);
  showScreen(null);
  hud.setBanner(state.world.meta.track.name.toUpperCase(), `${state.world.meta.corners} corners · ${(state.world.meta.length / 1000).toFixed(2)} km · 16 racers`, 2.6);
  syncMeshes(0);
  snapCamera();
  document.getElementById('statusline').textContent = `Tropic Kart Clash · ${state.world.meta.track.name} · 16 racers`;
}

const worldPositions = new Map();

function syncMeshes(dt) {
  const { race, world } = state;
  if (!race || !world) return;
  const { frames, length } = world.meta;
  for (const r of race.racers) {
    const s = race.sOf(r);
    const { point, frame } = trackPoint(frames, length, s, r.d, 0.02);
    const g = r.mesh.group;
    g.position.copy(point);
    worldPositions.set(r, point);
    const yaw = Math.atan2(frame.tan.x, frame.tan.z);
    const steerYaw = -r.dVel * 0.045 - (r.drifting ? r.steer * 0.5 : 0);
    const spinYaw = r.spinTimer > 0 ? (1.25 - r.spinTimer) * 9 : 0;
    g.rotation.order = 'YXZ';
    g.rotation.y = yaw + steerYaw + spinYaw;
    g.rotation.x = -Math.asin(Math.max(-0.5, Math.min(0.5, frame.tan.y))) * 0.8;
    g.rotation.z = frame.bank * 0.8 + r.steer * 0.05;
    for (const w of r.mesh.wheels) w.rotation.x += (r.speed * dt) / 0.34;
    r.mesh.bubble.visible = r.shield;
    animateDriver(r.mesh, r.steer, r.speed, state.time + r.idx, r.drifting);
    // Hazard meshes follow their sim positions.
  }
  for (const p of race.peels) {
    const s = ((p.progress % length) + length) % length;
    const { point } = trackPoint(frames, length, s, p.d, 0.05);
    p.mesh.position.copy(point);
  }
  for (const c of race.coconuts) {
    const s = ((c.progress % length) + length) % length;
    const { point } = trackPoint(frames, length, s, c.d, 0.55);
    c.mesh.position.copy(point);
    c.mesh.rotation.x += dt * 9;
  }
  animateCrates(world.crateData, state.time);
}

const TIER_COLORS = [0x4cc9f0, 0x4cc9f0, 0xffb703, 0xc77dff];

function emitKartParticles(dt) {
  const { race, world } = state;
  if (!race || !world) return;
  world.skidTimer -= dt;
  for (const r of race.racers) {
    const g = r.mesh.group;
    const back = new THREE.Vector3(0, 0, -1.2).applyEuler(g.rotation).add(g.position);
    if (r.drifting && r.speed > 10) {
      for (const side of [-0.6, 0.6]) {
        const wheelPos = new THREE.Vector3(side, 0.15, -0.8).applyEuler(g.rotation).add(g.position);
        world.smoke.emit(wheelPos.x, wheelPos.y, wheelPos.z, (Math.random() - 0.5), 1.1, (Math.random() - 0.5), 0.85, 0xcfd8dc);
        if (world.skidTimer <= 0) world.skids.drop(wheelPos, g.rotation.y);
      }
    }
    if (r.boostTimer > 0) {
      const color = r.boostTier >= 3 && r.item === null && r.draftCharge === 0 ? 0xff6b35 : TIER_COLORS[Math.min(3, r.boostTier)];
      for (let i = 0; i < 2; i++) {
        world.flames.emit(back.x, back.y + 0.35, back.z, (Math.random() - 0.5) * 2, 0.6, (Math.random() - 0.5) * 2, 0.32, color);
      }
    }
    if (r.spinTimer > 0 && Math.random() < 0.5) {
      world.smoke.emit(g.position.x, g.position.y + 0.8, g.position.z, (Math.random() - 0.5) * 3, 2, (Math.random() - 0.5) * 3, 0.6, 0xffe29a);
    }
    if (r.offroad && !r.inShortcut && r.speed > 8 && Math.random() < 0.6) {
      world.smoke.emit(back.x, back.y + 0.2, back.z, (Math.random() - 0.5) * 2, 1.6, (Math.random() - 0.5) * 2, 0.7, 0xb08968);
    }
  }
  if (world.skidTimer <= 0) world.skidTimer = 0.035;
}

function snapCamera() {
  const p = state.race?.player;
  if (!p) return;
  const pos = worldPositions.get(p);
  if (!pos) return;
  const f = frameAt(state.world.meta.frames, state.world.meta.length, state.race.sOf(p));
  state.camPos.copy(pos).addScaledVector(f.tan, -8.4).add(new THREE.Vector3(0, 3.3, 0));
  camera.position.copy(state.camPos);
  camera.lookAt(pos.clone().addScaledVector(f.tan, 8));
}

let stagedCamera = null;

function updateCamera(dt) {
  if (stagedCamera) {
    camera.position.copy(stagedCamera.pos);
    camera.lookAt(stagedCamera.look);
    return;
  }
  const { race, world } = state;
  if (!race || !world) return;
  const p = race.player;
  const pos = worldPositions.get(p);
  if (!pos) return;
  const f = frameAt(world.meta.frames, world.meta.length, race.sOf(p));
  if (state.podiumMode) {
    const c = state.podiumCenter;
    const a = state.time * 0.22;
    camera.position.set(c.x + Math.cos(a) * 11, c.y + 4.4, c.z + Math.sin(a) * 11);
    const look = state.podiumLook || c;
    camera.lookAt(look.x, look.y + 1.4, look.z);
    return;
  }
  const swing = -p.dVel * 0.32 - (p.drifting ? p.steer * 1.6 : 0);
  const desired = pos.clone()
    .addScaledVector(f.tan, -8.4 - Math.min(2.2, p.speed * 0.03))
    .addScaledVector(f.nor, swing)
    .add(new THREE.Vector3(0, 3.3, 0));
  const k = 1 - Math.exp(-dt * 5.5);
  state.camPos.lerp(desired, k);
  camera.position.copy(state.camPos);
  camera.lookAt(pos.clone().addScaledVector(f.tan, 9).add(new THREE.Vector3(0, 1.1, 0)));
  const targetFov = 62 + Math.min(10, p.speed * 0.16) + (p.boostTimer > 0 ? 5 : 0);
  if (Math.abs(camera.fov - targetFov) > 0.15) {
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 4);
    camera.updateProjectionMatrix();
  }
}

function handleEvents() {
  const { race, world } = state;
  if (!race) return;
  for (const ev of race.drainEvents()) {
    if (ev.type === 'count') {
      hud.setBanner(ev.n > 0 ? String(ev.n) : 'GO!', '', 0.95);
      audio.countBeep(ev.n === 0);
      world.gantryLights.forEach((lamp, i) => {
        const on = ev.n > 0 && i < 4 - ev.n;
        lamp.material.emissive.setHex(on ? 0xff2200 : 0x000000);
        lamp.material.color.setHex(on ? 0xff5544 : 0x331111);
      });
    } else if (ev.type === 'go') {
      hud.setBanner('GO!', '16 racers · 3 laps', 1.1);
      world.gantryLights.forEach((lamp) => {
        lamp.material.emissive.setHex(0x22ff66);
        lamp.material.color.setHex(0x66ff99);
      });
    } else if (ev.type === 'lap' && ev.racer.isPlayer && !ev.racer.finished) {
      hud.setBanner(`LAP ${Math.min(ev.lap, race.laps)}`, `last lap ${ev.lapTime.toFixed(1)}s`, 1.6);
    } else if (ev.type === 'finalLap' && ev.racer.isPlayer) {
      hud.setBanner('FINAL LAP!', '', 1.8);
    } else if (ev.type === 'split') {
      hud.showSplit(ev.delta);
    } else if (ev.type === 'item' && ev.racer.isPlayer) {
      audio.itemJingle();
    } else if (ev.type === 'driftBoost' && ev.racer.isPlayer) {
      audio.boostWhoosh();
    } else if (ev.type === 'spin' && ev.racer.isPlayer) {
      audio.thud();
      hud.setBanner('SPUN OUT!', ev.cause === 'peel' ? 'that peel came from nowhere' : 'coconut to the helmet', 1.4);
    } else if (ev.type === 'shieldBlock' && ev.racer.isPlayer) {
      hud.setBanner('SHIELD BLOCKED IT!', '', 1.2);
    } else if (ev.type === 'finish' && ev.racer.isPlayer) {
      hud.setBanner(`FINISH P${ev.racer.position}!`, '', 2.4);
      state.finishDelay = 2.6;
    }
  }
}

// ---------- podium + results ----------
function setupPodium() {
  const { race, world } = state;
  const { frames, length } = world.meta;
  const top3 = race.order.slice(0, 3);
  const f = frameAt(frames, length, 46);
  const center = f.pos.clone().addScaledVector(f.nor, ROAD_HALF + 11);
  center.y += 0.1;
  state.podiumCenter = center;
  // Aim slightly past the podium so it sits left of the results table.
  state.podiumLook = center.clone().addScaledVector(f.nor, 2.6).addScaledVector(f.tan, 1.2);
  const heights = [1.5, 1.0, 0.65];
  const offsets = [0, -3.4, 3.4];
  const orderIdx = [0, 1, 2];
  top3.forEach((r, i) => {
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.6, heights[i], 2.6), new THREE.MeshStandardMaterial({ color: [0xffd166, 0xdfe6ee, 0xe09f6b][i], roughness: 0.6 }));
    const p = center.clone().addScaledVector(f.tan, offsets[i]);
    step.position.set(p.x, p.y + heights[i] / 2, p.z);
    step.castShadow = true;
    step.receiveShadow = true;
    world.scene.add(step);
    r.mesh.group.position.set(p.x, p.y + heights[i] + 0.02, p.z);
    r.mesh.group.rotation.set(0, Math.atan2(f.nor.x, f.nor.z) + Math.PI, 0);
    void orderIdx;
  });
  // The rest of the field parks in a semicircle behind the podium.
  race.order.slice(3).forEach((r, i) => {
    const p = center.clone().addScaledVector(f.tan, -9 + i * 1.6).addScaledVector(f.nor, 4.5 + (i % 3));
    r.mesh.group.position.set(p.x, p.y + 0.02, p.z);
    r.mesh.group.rotation.set(0, Math.atan2(f.nor.x, f.nor.z) + Math.PI, 0);
  });
  state.podiumMode = true;
  state.podiumTimer = 0;
  burstConfetti(world.confetti, center.clone().add(new THREE.Vector3(0, 2, 0)), 200);
}

function showResults() {
  const { race } = state;
  const cupMode = !!state.cup;
  const rows = race.results();
  if (cupMode) {
    for (const row of rows) {
      const s = state.cup.standings.get(row.name);
      s.points += row.points;
      if (row.position === 1) s.wins++;
    }
  }
  fillResults(rows, cupMode);
  setupPodium();
  state.mode = 'results';
  hud.hide();
  audio.stopEngine();
  showScreen('resultsScreen');
  document.getElementById('btnNext').textContent = cupMode ? 'STANDINGS' : 'RACE AGAIN';
}

function showStandings() {
  const cup = state.cup;
  const sorted = [...cup.standings.values()].sort((a, b) => b.points - a.points || b.wins - a.wins);
  const champion = cup.raceIndex >= TRACKS.length - 1;
  fillStandings(sorted, cup.raceIndex + 1, TRACKS.length, champion);
  if (champion) {
    document.getElementById('podiumlabel').textContent = `${sorted[0].name.toUpperCase()} IS CHAMPION!`;
  }
  state.mode = 'standings';
  showScreen('standingsScreen');
}

function startCup() {
  state.cup = {
    raceIndex: 0,
    standings: new Map(DRIVERS.map((d) => [d.name, { name: d.name, points: 0, wins: 0, isPlayer: d === DRIVERS[0] }])),
  };
  state.trackIndex = 0;
  startRace(0);
}

function toTitle() {
  state.mode = 'title';
  state.race = null;
  state.world = null;
  state.cup = null;
  state.podiumMode = false;
  hud.hide();
  audio.stopEngine();
  showScreen('titleScreen');
  document.getElementById('statusline').textContent = 'Tropic Kart Clash · 16 racers · 6 circuits · items · drift boost · cup';
}

// ---------- screenshot staging ----------
function fastForward(seconds) {
  const steps = Math.floor(seconds * 60);
  for (let i = 0; i < steps; i++) {
    state.race.update(1 / 60, { steer: 0, throttle: 1, brake: 0, drift: false, itemPressed: false });
    state.race.drainEvents();
  }
  syncMeshes(1 / 60);
}

function stageCover() {
  state.trackIndex = 1; // Sunset Shores
  state.kartIndex = 5; // Reef Runner
  state.paint = KARTS[5].color;
  startRace(1, { autopilot: true });
  fastForward(50);
  const race = state.race;
  const { frames, length } = state.world.meta;
  // Hero just past the gantry on lap 2, mid-pack with the field behind.
  const base = length + 34;
  const p = race.player;
  p.progress = base;
  p.d = -1.2;
  p.speed = 33;
  p.lap = 2;
  p.lapStart = race.time - 38;
  p.bestLap = 61.4;
  p.drifting = true;
  p.driftCharge = 1.5;
  p.boostTimer = 1.4;
  p.boostTier = 2;
  p.drafting = true;
  p.draftCharge = 0.72;
  p.item = 'coconut';
  p.steer = 0.7;
  const behind = [5, 9, 13, 18, 23, 29, 36, 44];
  const ahead = [9, 17];
  const others = race.racers.filter((r) => r !== p);
  others.forEach((r, i) => {
    if (i < ahead.length) {
      r.progress = base + ahead[i];
      r.d = i === 0 ? 3.6 : -4.2;
    } else if (i - ahead.length < behind.length) {
      r.progress = base - behind[i - ahead.length];
      r.d = [-3.8, 2.9, -0.6, 4.4, -4.6, 1.4, -2.2, 3.4][i - ahead.length];
    } else {
      r.progress = base - 60 - i * 7;
      r.d = (i % 5) - 2;
    }
    r.speed = 31 + (i % 4);
    r.lap = 2;
    r.lapStart = race.time - 40;
  });
  race.updateOrder();
  syncMeshes(1 / 60);
  const heroPos = worldPositions.get(p).clone();
  const f = frameAt(frames, length, race.sOf(p));
  stagedCamera = {
    pos: heroPos.clone().addScaledVector(f.tan, 6.6).addScaledVector(f.nor, 2.5).add(new THREE.Vector3(0, 2.1, 0)),
    look: heroPos.clone().add(new THREE.Vector3(0, 0.7, 0)),
  };
  hud.setBanner('', '', 0);
  // Pre-emit drift smoke and boost flames so the still frame shows speed.
  for (let i = 0; i < 26; i++) emitKartParticles(1 / 60);
  state.freezeSim = true;
  window.__staged = true;
}

function stageNight() {
  state.trackIndex = 2; // Tiki Torch Night
  state.kartIndex = 6; // Torchlight GT
  state.paint = KARTS[6].color;
  startRace(2, { autopilot: true });
  fastForward(46);
  const race = state.race;
  const p = race.player;
  const base = state.world.meta.length + 120;
  p.progress = base;
  p.d = 1.8;
  p.speed = 36;
  p.lap = 2;
  p.lapStart = race.time - 30;
  p.bestLap = 58.2;
  p.boostTimer = 1.6;
  p.boostTier = 3;
  p.item = 'mango';
  const others = race.racers.filter((r) => r !== p);
  others.forEach((r, i) => {
    const offsets = [6, 11, 17, 25, -15, -22, -30, -39];
    r.progress = base + (offsets[i] ?? -48 - i * 6);
    r.d = [-2.5, 3.4, -0.8, 4.1, -3.9, 0.6, 2.4, -1.7][i % 8];
    r.speed = 32 + (i % 3);
    r.lap = 2;
    r.lapStart = race.time - 32;
  });
  race.updateOrder();
  syncMeshes(1 / 60);
  const heroPos = worldPositions.get(p).clone();
  const f = frameAt(state.world.meta.frames, state.world.meta.length, race.sOf(p));
  stagedCamera = {
    pos: heroPos.clone().addScaledVector(f.tan, -6.8).addScaledVector(f.nor, -1.6).add(new THREE.Vector3(0, 2.4, 0)),
    look: heroPos.clone().addScaledVector(f.tan, 7).add(new THREE.Vector3(0, 0.9, 0)),
  };
  hud.setBanner('', '', 0);
  for (let i = 0; i < 22; i++) emitKartParticles(1 / 60);
  state.freezeSim = true;
  window.__staged = true;
}

function stageGarage() {
  state.kartIndex = 5;
  state.paint = 0xef476f;
  refreshMenuPlayerKart();
  buildGarage(state, trackMetas, refreshMenuPlayerKart);
  state.mode = 'garage';
  showScreen('garageScreen');
  window.__staged = true;
}

function stagePodium() {
  state.cup = {
    raceIndex: 2,
    standings: new Map(DRIVERS.map((d, i) => [d.name, {
      name: d.name,
      points: [52, 61, 48, 22, 44, 18, 39, 31, 47, 26, 58, 12, 35, 15, 29, 24][i],
      wins: i === 1 || i === 10 ? 1 : 0,
      isPlayer: d === DRIVERS[0],
    }])),
  };
  startRace(0, { autopilot: true });
  // Run the whole race at fixed steps until the player finishes.
  let guard = 0;
  while (!state.race.player.finished && guard < 60 * 420) {
    state.race.update(1 / 60, { steer: 0, throttle: 1, brake: 0, drift: false, itemPressed: false });
    state.race.drainEvents();
    guard++;
  }
  syncMeshes(1 / 60);
  showResults();
  // The podium shot pairs the ceremony with the standings table.
  const sorted = [...state.cup.standings.values()].sort((a, b) => b.points - a.points || b.wins - a.wins);
  fillStandings(sorted, 3, TRACKS.length, false);
  showScreen('standingsScreen');
  document.getElementById('podiumlabel').textContent = '';
  const { frames, length } = state.world.meta;
  const f = frameAt(frames, length, 46);
  const c = state.podiumCenter;
  stagedCamera = {
    pos: c.clone().addScaledVector(f.nor, -10.5).addScaledVector(f.tan, 3.6).add(new THREE.Vector3(0, 3.4, 0)),
    look: c.clone().addScaledVector(f.nor, 1.6).add(new THREE.Vector3(0, 1.3, 0)),
  };
  burstConfetti(state.world.confetti, c.clone().add(new THREE.Vector3(0, 2, 0)), 260);
  window.__staged = true;
}

// ---------- main loop ----------
let lastNow = performance.now();
let accumulator = 0;
const STEP = 1 / 60;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.25, (now - lastNow) / 1000);
  lastNow = now;
  state.time += dt;
  if (state.mode === 'race' || state.mode === 'results' || state.mode === 'standings') {
    if (state.world) {
      if (!state.freezeSim && state.mode === 'race' && !state.paused) {
        accumulator += dt * state.simSpeed;
        let steps = 0;
        const maxSteps = state.simSpeed > 1 ? 320 : 14;
        while (accumulator >= STEP && steps < maxSteps) {
          const inp = input.read();
          if (inp.pausePressed && !state.race.autopilot) {
            state.paused = true;
            hud.setBanner('PAUSED', 'ESC to resume · Q for title', 9999);
            break;
          }
          state.race.update(STEP, inp);
          accumulator -= STEP;
          steps++;
        }
        if (state.simSpeed > 1 && steps >= maxSteps) accumulator = 0;
        handleEvents();
        if (state.finishDelay > 0) {
          state.finishDelay -= dt;
          if (state.finishDelay <= 0 && state.mode === 'race') showResults();
        }
        if (params.has('autotest') && state.race.player.finished && !window.__autotestResult) {
          const p = state.race.player;
          window.__autotestResult = {
            position: p.position,
            time: p.finishTime,
            bestLap: p.bestLap,
            finishedCount: state.race.racers.filter((r) => r.finished).length,
            errors: window.__errors,
          };
        }
      } else if (state.paused) {
        const inp = input.read();
        if (inp.pausePressed) {
          state.paused = false;
          hud.setBanner('', '', 0);
        }
        if (input.keys.has('KeyQ')) toTitle();
      }
      if (!state.podiumMode) {
        syncMeshes(dt);
        emitKartParticles(dt);
      } else {
        // Podium ceremony: karts hold their podium spots, drivers wave.
        for (const r of state.race.order.slice(0, 3)) {
          animateDriver(r.mesh, Math.sin(state.time * 2.2 + r.idx) * 0.5, 4, state.time + r.idx, false);
        }
        animateCrates(state.world.crateData, state.time);
      }
      state.world.smoke.update(dt, 0.6, 0.8);
      state.world.flames.update(dt, 0, 1.5);
      state.world.confetti.update(dt, -3.2, 0.4);
      if (state.podiumMode) {
        state.podiumTimer -= dt;
        if (state.podiumTimer <= 0) {
          burstConfetti(state.world.confetti, state.podiumCenter.clone().add(new THREE.Vector3(0, 2, 0)), 120);
          state.podiumTimer = 1.6;
        }
      }
      if (state.world.rain) state.world.rain.update(dt, worldPositions.get(state.race.player) || camera.position);
      animateCrowd(state.world.crowd, state.time);
      const torchMat = state.world.props.userData.torchMat;
      if (torchMat) torchMat.emissiveIntensity = 2.4 + Math.sin(state.time * 11) * 0.45;
      const water = state.world.props.userData.water;
      if (water) water.position.y += Math.sin(state.time * 0.8) * 0.0006;
      updateCamera(dt);
      if (state.mode === 'race') {
        hud.update(state.race, dt, worldPositions);
        audio.setEngine(state.race.player.speed, state.race.player.boostTimer > 0);
      }
      renderer.render(state.world.scene, camera);
    }
    return;
  }
  // Menu modes: orbit the grid on the sunset backdrop.
  if (!menuWorld) menuWorld = buildMenuWorld();
  const meta = menuWorld.meta;
  const f = frameAt(meta.frames, meta.length, meta.length - 30);
  const center = f.pos.clone();
  if (state.mode === 'garage') {
    const slot = menuWorld.karts.find((k) => k.isPlayerSlot);
    const p = slot.built.group.position;
    const a = state.time * 0.35;
    camera.position.set(p.x + Math.cos(a) * 6.5, p.y + 2.6, p.z + Math.sin(a) * 6.5);
    camera.lookAt(p.x, p.y + 0.9, p.z);
    animateDriver(slot.built, Math.sin(state.time * 0.8) * 0.4, 8, state.time, false);
  } else {
    const a = state.time * 0.07;
    camera.position.set(center.x + Math.cos(a) * 34, center.y + 11, center.z + Math.sin(a) * 34);
    camera.lookAt(center.x, center.y + 1, center.z);
  }
  menuWorld.karts.forEach((k, i) => animateDriver(k.built, Math.sin(state.time * 0.6 + i) * 0.3, 6, state.time + i, false));
  animateCrowd(menuWorld.crowd, state.time);
  renderer.render(menuWorld.scene, camera);
}

// ---------- wiring ----------
// Buttons must not keep keyboard focus: SPACE is the item button in a race,
// and a focused menu button would swallow it as a click and restart.
document.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => b.blur()));

function goGarage() {
  buildGarage(state, trackMetas, refreshMenuPlayerKart);
  state.mode = 'garage';
  showScreen('garageScreen');
}
function goTracks() {
  buildTrackSelect(state, trackMetas, () => {});
  state.mode = 'tracks';
  showScreen('trackScreen');
}
document.getElementById('btnQuick').addEventListener('click', () => { audio.ensure(); state.cup = null; startRace(state.trackIndex); });
document.getElementById('btnCup').addEventListener('click', () => { audio.ensure(); startCup(); });
document.getElementById('btnGarage').addEventListener('click', goGarage);
document.getElementById('btnTracks').addEventListener('click', goTracks);
document.getElementById('btnGarageBack').addEventListener('click', toTitle);
document.getElementById('btnTrackBack').addEventListener('click', toTitle);
document.getElementById('btnGarageRace').addEventListener('click', () => { state.cup = null; startRace(state.trackIndex); });
document.getElementById('btnTrackRace').addEventListener('click', () => { state.cup = null; startRace(state.trackIndex); });
document.getElementById('btnNext').addEventListener('click', () => {
  if (state.cup) showStandings();
  else startRace(state.trackIndex);
});
document.getElementById('btnResultsTitle').addEventListener('click', toTitle);
document.getElementById('btnStandingsTitle').addEventListener('click', toTitle);
document.getElementById('btnStandingsNext').addEventListener('click', () => {
  const cup = state.cup;
  if (!cup || cup.raceIndex >= TRACKS.length - 1) { toTitle(); return; }
  cup.raceIndex++;
  state.trackIndex = cup.raceIndex;
  startRace(cup.raceIndex);
});

document.getElementById('statusline').textContent = 'Tropic Kart Clash · 16 racers · 6 circuits · items · drift boost · cup';
menuWorld = buildMenuWorld();
showScreen('titleScreen');

if (params.has('autotest')) {
  state.simSpeed = 30;
  state.trackIndex = Number(params.get('track') || 0);
  startRace(state.trackIndex, { autopilot: true });
} else if (params.get('shot') === 'cover') {
  stageCover();
} else if (params.get('shot') === 'night') {
  stageNight();
} else if (params.get('shot') === 'garage') {
  stageGarage();
} else if (params.get('shot') === 'podium') {
  stagePodium();
}

requestAnimationFrame(frame);
