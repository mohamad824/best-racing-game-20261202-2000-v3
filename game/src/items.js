// items.js — crates, the item roulette, and the four items: mango boost,
// shield bubble, peel trap and the homing coconut. Race.js owns the effects
// on karts; this module owns placement, odds and travelling hazards.
import * as THREE from 'three';
import { ROAD_HALF, frameAt } from './tracks.js';

export const ITEMS = {
  mango: { id: 'mango', name: 'MANGO BOOST', color: '#ffb703', hint: 'SPACE — burst of speed' },
  shield: { id: 'shield', name: 'SHIELD', color: '#4cc9f0', hint: 'SPACE — block one hit' },
  peel: { id: 'peel', name: 'PEEL TRAP', color: '#fee440', hint: 'SPACE — drop it behind you' },
  coconut: { id: 'coconut', name: 'COCONUT', color: '#b08968', hint: 'SPACE — homes on the kart ahead' },
};

// Trailing racers draw stronger items, leaders mostly mangoes: the field
// stays close and every position can change.
export function rollItem(position, fieldSize, rng) {
  const t = position / Math.max(1, fieldSize - 1); // 0 leader, 1 last
  const weights = [
    ['mango', 5 - t * 2.4],
    ['shield', 2.2 + t * 0.6],
    ['peel', 1.4 + (1 - t) * 1.6],
    ['coconut', 0.7 + t * 3.4],
  ];
  let total = 0;
  for (const [, w] of weights) total += w;
  let pick = rng() * total;
  for (const [id, w] of weights) {
    pick -= w;
    if (pick <= 0) return id;
  }
  return 'mango';
}

// Crate rows across the road at regular intervals; each crate respawns a
// few seconds after a kart takes it.
export function buildCrates(frames, length) {
  const crates = [];
  const group = new THREE.Group();
  const texCanvas = document.createElement('canvas');
  texCanvas.width = 128; texCanvas.height = 128;
  const ctx = texCanvas.getContext('2d');
  ctx.fillStyle = '#ffb703';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#b25f00';
  ctx.lineWidth = 10;
  ctx.strokeRect(6, 6, 116, 116);
  ctx.fillStyle = '#123';
  ctx.font = 'bold 74px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('?', 64, 92);
  const tex = new THREE.CanvasTexture(texCanvas);
  const geo = new THREE.BoxGeometry(1.15, 1.15, 1.15);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissive: 0x664400, emissiveIntensity: 0.35 });
  const rows = Math.max(5, Math.floor(length / 210));
  for (let r = 0; r < rows; r++) {
    const s = ((r + 0.55) / rows) * length;
    for (const d of [-4.2, 0, 4.2]) {
      const f = frameAt(frames, length, s);
      const p = f.pos.clone().addScaledVector(f.nor, d);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(p.x, p.y + 1.0, p.z);
      mesh.castShadow = true;
      group.add(mesh);
      crates.push({ s, d, mesh, active: true, respawnAt: 0, baseY: p.y + 1.0 });
    }
  }
  return { group, crates };
}

export function animateCrates(crateData, time) {
  for (const c of crateData.crates) {
    if (!c.active) continue;
    c.mesh.rotation.y = time * 1.6;
    c.mesh.position.y = c.baseY + Math.sin(time * 2.4 + c.s) * 0.16;
  }
}

// A dropped peel: sits on the road until someone crosses it.
export function makePeelMesh() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xfee440, roughness: 0.8 });
  for (let i = 0; i < 4; i++) {
    const strip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.55, 6), mat);
    const a = (i / 4) * Math.PI * 2;
    strip.position.set(Math.cos(a) * 0.14, 0.14, Math.sin(a) * 0.14);
    strip.rotation.z = Math.cos(a) * 0.8;
    strip.rotation.x = -Math.sin(a) * 0.8;
    g.add(strip);
  }
  return g;
}

// The homing coconut: a brown sphere with a face, flown by race.js.
export function makeCoconutMesh() {
  const g = new THREE.Group();
  const nut = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), new THREE.MeshStandardMaterial({ color: 0x7f5539, roughness: 0.85 }));
  nut.castShadow = true;
  g.add(nut);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 6), new THREE.MeshStandardMaterial({ color: 0xffffff }));
    eye.position.set(side * 0.11, 0.06, 0.29);
    g.add(eye);
  }
  return g;
}

export { ROAD_HALF };
