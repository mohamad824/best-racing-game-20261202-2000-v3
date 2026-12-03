// race.js — the simulation: sixteen karts on a sampled racing line with
// arcade physics, personality AI, drift boosts, drafting, items, laps,
// sectors and positions. Rendering reads this state; it never writes back.
import * as THREE from 'three';
import { ROAD_HALF, frameAt, cornerSpeedLimit, makeRng } from './tracks.js';
import { rollItem, makePeelMesh, makeCoconutMesh } from './items.js';

export const CUP_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

const DRIFT_TIER_TIMES = [0.55, 1.3, 2.2];

export function driftTierFor(charge) {
  let tier = 0;
  for (const t of DRIFT_TIER_TIMES) if (charge >= t) tier++;
  return tier;
}

function topSpeedOf(kartDef) {
  return 31 + kartDef.stats.speed * 1.55;
}
function accelOf(kartDef) {
  return 7.5 + kartDef.stats.accel * 0.95;
}

export class Race {
  constructor({ track, frames, length, entries, seed, scene, crateData }) {
    this.track = track;
    this.frames = frames;
    this.length = length;
    this.laps = track.laps;
    this.scene = scene;
    this.crateData = crateData;
    this.rng = makeRng(seed);
    this.time = 0;
    this.phase = 'countdown';
    this.countdown = 3.4;
    this.events = [];
    this.peels = [];
    this.coconuts = [];
    this.autopilot = false;
    this.racers = entries.map((e, i) => {
      const row = Math.floor(i / 2);
      const col = i % 2 === 0 ? -2.7 : 2.7;
      return {
        idx: i,
        driver: e.driver,
        kartDef: e.kartDef,
        isPlayer: !!e.isPlayer,
        mesh: e.mesh,
        progress: -10 - row * 5.6,
        d: col,
        dVel: 0,
        speed: 0,
        steer: 0,
        lap: 1,
        lapStart: null,
        lastLap: null,
        bestLap: null,
        sector: 0,
        sectorStart: 0,
        bestSectors: [null, null, null, null],
        lastSplit: null,
        finished: false,
        finishTime: null,
        item: null,
        roulette: 0,
        shield: false,
        boostTimer: 0,
        boostTier: 0,
        spinTimer: 0,
        drifting: false,
        driftCharge: 0,
        draftCharge: 0,
        drafting: false,
        offroad: false,
        inShortcut: false,
        ai: {
          skill: e.isPlayer ? 0.78 : e.driver.skill,
          style: e.isPlayer ? 'drifter' : e.driver.style,
          lane: (this.rng() - 0.5) * 3,
          mistake: 0,
          mistakeTimer: 2 + this.rng() * 6,
          itemDelay: 0,
          driftWanted: false,
        },
        position: i + 1,
      };
    });
    this.player = this.racers.find((r) => r.isPlayer);
    // Precomputed corner-speed tables: one entry per frame, two lookaheads.
    // Keeps the fixed-step simulation fast enough for accelerated testing.
    this.limitShort = frames.map((f) => cornerSpeedLimit(frames, length, f.s, 18));
    this.limitLong = frames.map((f) => cornerSpeedLimit(frames, length, f.s, 40));
    this.updateOrder();
  }

  limitAt(s, long = false) {
    const table = long ? this.limitLong : this.limitShort;
    const n = table.length;
    const wrapped = ((s % this.length) + this.length) % this.length;
    return table[Math.floor((wrapped / this.length) * n) % n];
  }

  sOf(r) {
    return ((r.progress % this.length) + this.length) % this.length;
  }

  emit(type, data = {}) {
    this.events.push({ type, ...data });
  }

  drainEvents() {
    const ev = this.events;
    this.events = [];
    return ev;
  }

  updateOrder() {
    const sorted = [...this.racers].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    sorted.forEach((r, i) => { r.position = i + 1; });
    this.order = sorted;
  }

  gapSeconds(r) {
    const leader = this.order[0];
    if (r === leader) return 0;
    if (r.finished && leader.finished) return r.finishTime - leader.finishTime;
    const dist = leader.progress - r.progress;
    return dist / Math.max(12, r.speed || 20);
  }

  // Steering target for an AI kart: chase a lookahead point on the road,
  // shifted by personality lane bias and overtaking offsets.
  aiSteer(r, dt) {
    const s = this.sOf(r);
    const look = 14 + r.speed * 0.85;
    const fNow = frameAt(this.frames, this.length, s);
    const fAhead = frameAt(this.frames, this.length, s + look);
    const toAhead = fAhead.pos.clone().sub(fNow.pos);
    let desiredD = toAhead.dot(fNow.nor) * 0.55 + r.ai.lane;
    // Overtake: shift lane away from a kart directly ahead.
    for (const other of this.racers) {
      if (other === r) continue;
      const ds = other.progress - r.progress;
      if (ds > 2 && ds < 13 && Math.abs(other.d - r.d) < 2.2) {
        desiredD += (r.d <= other.d ? -3.4 : 3.4);
        break;
      }
    }
    // Shortcuts: AI sometimes takes them when the lane lines up.
    const sc = this.track.shortcut;
    if (sc) {
      const u = s / this.length;
      if (u > sc.from - 0.03 && u < sc.to && r.ai.skill > 0.55) desiredD = sc.side * (ROAD_HALF + 2.2);
    }
    desiredD = Math.max(-ROAD_HALF - 2.5, Math.min(ROAD_HALF + 2.5, desiredD));
    const steer = Math.max(-1, Math.min(1, (desiredD - r.d) * 0.22));
    return { steer, desiredD };
  }

  aiDrive(r, dt) {
    const s = this.sOf(r);
    const { steer } = this.aiSteer(r, dt);
    const limit = this.limitAt(s, r.speed > 24);
    let pace = 0.86 + r.ai.skill * 0.17;
    if (r.ai.style === 'aggressive') pace += 0.02;
    if (r.ai.style === 'smooth') pace -= 0.008;
    // Rubber-banding keeps the field close without deciding the race.
    const gapToPlayer = this.player.progress - r.progress;
    pace *= 1 + Math.max(-0.03, Math.min(0.045, gapToPlayer / 9000));
    r.ai.mistakeTimer -= dt;
    if (r.ai.mistakeTimer <= 0) {
      r.ai.mistake = this.rng() < 0.5 ? 0.35 + this.rng() * 0.5 : 0;
      r.ai.mistakeTimer = 4 + this.rng() * 7;
    }
    const cornerFactor = (0.9 + r.ai.skill * 0.16) * (r.ai.style === 'aggressive' ? 1.05 : 1);
    let target = Math.min(topSpeedOf(r.kartDef) * pace, limit * cornerFactor);
    if (r.ai.mistake > 0) { target *= 0.82; r.ai.mistake -= dt; }
    const throttle = r.speed < target ? 1 : 0;
    const brake = r.speed > target + 2.5 ? 1 : 0;
    // Drifters (and keen balanced drivers) charge drift through corners.
    const inCorner = limit < topSpeedOf(r.kartDef) * 0.82 && r.speed > 14;
    r.ai.driftWanted = inCorner && (r.ai.style === 'drifter' || (r.ai.style === 'balanced' && r.ai.skill > 0.6));
    if (r.ai.driftWanted && Math.abs(steer) < 0.2) {
      // Nudge steering so the drift actually engages.
      return { steer: steer + (steer >= 0 ? 0.25 : -0.25), throttle, brake, drift: true };
    }
    return { steer, throttle, brake, drift: r.ai.driftWanted };
  }

  aiUseItem(r, dt) {
    if (!r.item) return;
    r.ai.itemDelay -= dt;
    if (r.ai.itemDelay > 0) return;
    const s = this.sOf(r);
    const limit = this.limitAt(s, true);
    let use = false;
    if (r.item === 'shield') use = true;
    else if (r.item === 'mango') use = limit > 30 || r.speed < 18;
    else if (r.item === 'peel') {
      use = this.racers.some((o) => o !== r && r.progress - o.progress > 2 && r.progress - o.progress < 16);
    } else if (r.item === 'coconut') {
      use = this.racers.some((o) => o !== r && o.progress - r.progress > 4 && o.progress - r.progress < 70);
    }
    if (use) this.useItem(r);
    else r.ai.itemDelay = 0.4;
  }

  useItem(r) {
    if (!r.item || r.finished) return;
    const item = r.item;
    r.item = null;
    if (item === 'mango') {
      r.boostTimer = 2.6;
      r.boostTier = 3;
    } else if (item === 'shield') {
      r.shield = true;
    } else if (item === 'peel') {
      const mesh = makePeelMesh();
      this.scene.add(mesh);
      this.peels.push({ progress: r.progress - 3.2, d: r.d, owner: r, age: 0, mesh });
    } else if (item === 'coconut') {
      const ahead = this.order.filter((o) => o !== r && !o.finished && o.progress > r.progress)
        .sort((a, b) => a.progress - b.progress)[0];
      const mesh = makeCoconutMesh();
      this.scene.add(mesh);
      this.coconuts.push({ progress: r.progress + 2.5, d: r.d, speed: r.speed + 16, target: ahead || null, owner: r, mesh, life: 6 });
    }
    this.emit('itemUsed', { racer: r, item });
  }

  applyHit(r, cause) {
    if (r.finished || r.spinTimer > 0) return;
    if (r.shield) {
      r.shield = false;
      this.emit('shieldBlock', { racer: r });
      return;
    }
    r.spinTimer = 1.25;
    r.speed *= 0.32;
    r.driftCharge = 0;
    r.drifting = false;
    this.emit('spin', { racer: r, cause });
  }

  stepRacer(r, input, dt) {
    const kart = r.kartDef;
    const s = this.sOf(r);
    const handling = 0.75 + kart.stats.handling * 0.055;
    if (r.spinTimer > 0) {
      r.spinTimer -= dt;
      r.speed = Math.max(0, r.speed - 22 * dt);
      r.dVel *= Math.max(0, 1 - 3 * dt);
    } else {
      // Steering moves the kart across the road; faster at speed, capped.
      const latRate = (4.2 + Math.min(9, r.speed * 0.24)) * handling;
      const driftGrip = r.drifting ? 1.3 : 1;
      const targetDVel = input.steer * latRate * driftGrip;
      r.dVel += (targetDVel - r.dVel) * Math.min(1, dt * 7);
      // Too fast for the bend: the kart washes wide and scrubs speed.
      const limit = this.limitAt(s, r.speed > 24);
      const gripLimit = limit * (0.92 + kart.stats.handling * 0.02);
      if (r.speed > gripLimit && r.speed > 8) {
        const fAhead = frameAt(this.frames, this.length, s + 18);
        const fNow = frameAt(this.frames, this.length, s);
        const inside = Math.sign(fAhead.pos.clone().sub(fNow.pos).dot(fNow.nor)) || 1;
        const excess = r.speed - gripLimit;
        r.dVel += -inside * excess * 0.55 * dt * 8;
        r.speed -= excess * 0.5 * dt;
      }
      // Longitudinal.
      let top = topSpeedOf(kart);
      if (r.boostTimer > 0) top *= 1 + 0.15 * r.boostTier;
      if (r.drafting) top *= 1.06;
      r.offroad = Math.abs(r.d) > ROAD_HALF;
      const sc = this.track.shortcut;
      r.inShortcut = false;
      if (sc && r.offroad) {
        const u = s / this.length;
        if (u >= sc.from && u <= sc.to && Math.sign(r.d) === sc.side) r.inShortcut = true;
      }
      if (r.offroad && !r.inShortcut) top *= 0.52;
      if (input.throttle) {
        const accel = accelOf(kart) * (r.boostTimer > 0 ? 1.7 : 1) * (1 - Math.max(0, r.speed / (top * 1.25)));
        r.speed += Math.max(0, accel) * dt;
      }
      if (input.brake) r.speed -= 17 * dt;
      // Drag toward the effective top speed.
      if (r.speed > top) r.speed -= (r.speed - top) * Math.min(1, dt * 1.6);
      r.speed = Math.max(0, r.speed - 0.35 * dt);
      // Drift charge and release boost.
      const wantDrift = input.drift && Math.abs(input.steer) > 0.22 && r.speed > 13;
      if (wantDrift) {
        if (!r.drifting) { r.drifting = true; r.driftCharge = 0; }
        r.driftCharge += dt * (0.75 + kart.stats.drift * 0.07);
        r.speed -= 2.2 * dt;
      } else if (r.drifting) {
        const tier = driftTierFor(r.driftCharge);
        if (tier > 0) {
          r.boostTimer = Math.max(r.boostTimer, 0.55 + tier * 0.5);
          r.boostTier = tier;
          this.emit('driftBoost', { racer: r, tier });
        }
        r.drifting = false;
        r.driftCharge = 0;
      }
    }
    if (r.boostTimer > 0) r.boostTimer -= dt;
    // Advance.
    const bonus = r.inShortcut ? 1.16 : 1;
    r.progress += r.speed * dt * bonus;
    r.d += r.dVel * dt;
    const wall = ROAD_HALF + 5.6;
    if (Math.abs(r.d) > wall) {
      r.d = Math.sign(r.d) * wall;
      r.dVel = 0;
      r.speed *= 0.985;
      this.emit('scrape', { racer: r });
    }
    r.steer = input.steer;
    // Lap and sector bookkeeping on absolute progress.
    const lapFloat = r.progress / this.length;
    const sectorIdx = Math.floor(((lapFloat % 1) + 1) % 1 * 4);
    if (r.lapStart !== null && sectorIdx !== r.sector && !r.finished) {
      const sectorTime = this.time - r.sectorStart;
      const done = r.sector;
      if (r.bestSectors[done] === null || sectorTime < r.bestSectors[done]) {
        r.lastSplit = r.bestSectors[done] === null ? null : sectorTime - r.bestSectors[done];
        r.bestSectors[done] = sectorTime;
      } else {
        r.lastSplit = sectorTime - r.bestSectors[done];
      }
      r.sector = sectorIdx;
      r.sectorStart = this.time;
      if (r.isPlayer) this.emit('split', { racer: r, delta: r.lastSplit, sector: done + 1 });
    }
    const newLap = Math.floor(lapFloat) + 1;
    if (r.progress >= 0 && r.lapStart === null) {
      r.lapStart = this.time;
      r.sectorStart = this.time;
      r.sector = 0;
    }
    if (newLap !== r.lap && r.lapStart !== null && !r.finished) {
      const lapTime = this.time - r.lapStart;
      r.lastLap = lapTime;
      if (r.bestLap === null || lapTime < r.bestLap) r.bestLap = lapTime;
      r.lapStart = this.time;
      r.sectorStart = this.time;
      r.sector = 0;
      r.lap = newLap;
      this.emit('lap', { racer: r, lap: newLap, lapTime });
      if (newLap === this.laps) this.emit('finalLap', { racer: r });
    }
    if (!r.finished && r.progress >= this.laps * this.length) {
      r.finished = true;
      r.finishTime = this.time;
      this.emit('finish', { racer: r });
    }
  }

  stepCollisions(dt) {
    for (let i = 0; i < this.racers.length; i++) {
      for (let j = i + 1; j < this.racers.length; j++) {
        const a = this.racers[i];
        const b = this.racers[j];
        const ds = a.progress - b.progress;
        if (Math.abs(ds) > 2.7) continue;
        const dd = a.d - b.d;
        if (Math.abs(dd) > 1.35) continue;
        const push = (1.35 - Math.abs(dd)) * 0.5 * (dd >= 0 ? 1 : -1);
        a.d += push;
        b.d -= push;
        const rear = ds < 0 ? a : b;
        const front = ds < 0 ? b : a;
        if (rear.speed > front.speed) rear.speed = front.speed * 0.99;
        if (rear.ai.style === 'aggressive') front.dVel += (front.d >= rear.d ? 1.4 : -1.4) * dt * 6;
      }
    }
  }

  stepDrafting(dt) {
    for (const r of this.racers) {
      r.drafting = false;
      if (r.finished || r.spinTimer > 0) continue;
      for (const o of this.racers) {
        if (o === r) continue;
        const ds = o.progress - r.progress;
        if (ds > 3 && ds < 15 && Math.abs(o.d - r.d) < 1.7) {
          r.drafting = true;
          break;
        }
      }
      if (r.drafting) {
        r.draftCharge += dt / 1.15;
        if (r.draftCharge >= 1) {
          r.draftCharge = 0;
          r.boostTimer = Math.max(r.boostTimer, 0.85);
          r.boostTier = Math.max(r.boostTier, 1);
          this.emit('draftBoost', { racer: r });
        }
      } else {
        r.draftCharge = Math.max(0, r.draftCharge - dt * 0.5);
      }
    }
  }

  stepItems(dt) {
    // Crates.
    if (this.crateData) {
      for (const c of this.crateData.crates) {
        if (!c.active) {
          if (this.time >= c.respawnAt) { c.active = true; c.mesh.visible = true; }
          continue;
        }
        for (const r of this.racers) {
          if (r.finished || r.item || r.roulette > 0) continue;
          const s = this.sOf(r);
          let ds = Math.abs(s - c.s);
          ds = Math.min(ds, this.length - ds);
          if (ds < 1.8 && Math.abs(r.d - c.d) < 1.8) {
            c.active = false;
            c.mesh.visible = false;
            c.respawnAt = this.time + 6;
            r.roulette = 0.9;
            this.emit('crate', { racer: r });
            break;
          }
        }
      }
    }
    for (const r of this.racers) {
      if (r.roulette > 0) {
        r.roulette -= dt;
        if (r.roulette <= 0) {
          r.item = rollItem(r.position, this.racers.length, this.rng);
          r.ai.itemDelay = 0.5 + this.rng() * 1.2;
          this.emit('item', { racer: r, item: r.item });
        }
      }
    }
    // Peels.
    for (let i = this.peels.length - 1; i >= 0; i--) {
      const p = this.peels[i];
      p.age += dt;
      let consumed = false;
      for (const r of this.racers) {
        if (r.finished) continue;
        if (r === p.owner && p.age < 1.6) continue;
        if (Math.abs(r.progress - p.progress) < 1.3 && Math.abs(r.d - p.d) < 1.3) {
          this.applyHit(r, 'peel');
          consumed = true;
          break;
        }
      }
      if (consumed || p.age > 25) {
        this.scene.remove(p.mesh);
        this.peels.splice(i, 1);
      }
    }
    // Coconuts.
    for (let i = this.coconuts.length - 1; i >= 0; i--) {
      const c = this.coconuts[i];
      c.life -= dt;
      if (c.target && !c.target.finished) {
        c.d += Math.max(-6 * dt, Math.min(6 * dt, (c.target.d - c.d) * 2.2 * dt));
        c.speed = Math.max(c.speed, c.target.speed + 9);
        if (c.progress >= c.target.progress - 1.2) {
          this.applyHit(c.target, 'coconut');
          c.life = 0;
        }
      }
      c.progress += c.speed * dt;
      if (c.life <= 0) {
        this.scene.remove(c.mesh);
        this.coconuts.splice(i, 1);
      }
    }
  }

  update(dt, playerInput) {
    if (this.phase === 'countdown') {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      const after = Math.ceil(this.countdown);
      if (after !== before && after >= 0) this.emit('count', { n: after });
      if (this.countdown <= 0) {
        this.phase = 'racing';
        this.emit('go', {});
      }
      return;
    }
    this.time += dt;
    for (const r of this.racers) {
      let input;
      if (r.isPlayer && !this.autopilot) {
        input = playerInput;
        if (input.itemPressed) this.useItem(r);
      } else {
        input = this.aiDrive(r, dt);
        this.aiUseItem(r, dt);
      }
      this.stepRacer(r, input, dt);
    }
    this.stepCollisions(dt);
    this.stepDrafting(dt);
    this.stepItems(dt);
    this.updateOrder();
    if (this.player.finished) this.phase = 'finished';
  }

  // Results table rows in finishing order with gaps and cup points.
  results() {
    return this.order.map((r, i) => ({
      position: i + 1,
      racer: r,
      name: r.driver.name,
      kart: r.kartDef.name,
      time: r.finishTime,
      gap: i === 0 ? 0 : (r.finished && this.order[0].finished ? r.finishTime - this.order[0].finishTime : this.gapSeconds(r)),
      bestLap: r.bestLap,
      points: CUP_POINTS[i] ?? 0,
      isPlayer: r.isPlayer,
    }));
  }
}
