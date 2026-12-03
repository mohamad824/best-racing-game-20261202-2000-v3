// tracks.js — the six circuits of Tropic Kart Clash and the math that turns
// their control points into a sampled racing line every other system uses.
import * as THREE from 'three';

// Each circuit: closed loop of control points [x, y, z]. y carries elevation,
// so bridges and ridges are just high control points. Themes drive colours,
// lighting and props in trackBuilder.js.
export const TRACKS = [
  {
    id: 'canopy', name: 'Canopy Rush', laps: 3, theme: 'jungle',
    tagline: 'Temple gates, a river bridge and banked canopy sweepers.',
    tags: ['BRIDGE', 'BANKED CORNERS'],
    sky: [0x2e7fc2, 0xbfe8ff], fog: [90, 420], sun: 0xfff2cf, sunI: 2.6,
    ground: 0x3f8f3a, road: 0x3d3d46, water: 0x1f9bb5,
    shortcut: null, bridge: [0.30, 0.42], tunnel: null,
    points: [
      [0, 0, -150], [70, 0, -140], [130, 1, -95], [150, 2, -30], [120, 2, 30],
      [140, 6, 95], [95, 7, 150], [30, 6, 140], [-25, 3, 165], [-95, 2, 150],
      [-140, 1, 95], [-115, 0, 30], [-145, 0, -35], [-105, 0, -105], [-50, 0, -135],
    ],
  },
  {
    id: 'sunset', name: 'Sunset Shores', laps: 3, theme: 'beach',
    tagline: 'Golden-hour beach run with the sea on your left and palms everywhere.',
    tags: ['SUNSET', 'SEA VIEW'],
    sky: [0x2c3e70, 0xffb26b], fog: [90, 460], sun: 0xffc98a, sunI: 2.4,
    ground: 0xe8cf8f, road: 0x42404b, water: 0x2fb3c9,
    shortcut: null, bridge: null, tunnel: null,
    points: [
      [0, 0, -160], [85, 0, -150], [155, 0, -100], [170, 1, -25], [130, 1, 45],
      [150, 0, 115], [90, 0, 160], [10, 0, 145], [-60, 0, 165], [-130, 0, 130],
      [-165, 0, 55], [-130, 0, -15], [-160, 0, -85], [-100, 0, -140], [-45, 0, -150],
    ],
  },
  {
    id: 'tiki', name: 'Tiki Torch Night', laps: 3, theme: 'night',
    tagline: 'A bright festival night: torches, string lights and headlights on.',
    tags: ['NIGHT', 'HEADLIGHTS'],
    sky: [0x0a1440, 0x27407c], fog: [70, 380], sun: 0x8fb4ff, sunI: 0.7,
    ground: 0x24543a, road: 0x33333f, water: 0x14486b,
    shortcut: null, bridge: null, tunnel: null,
    points: [
      [0, 0, -140], [75, 0, -125], [120, 1, -70], [105, 1, -5], [140, 2, 55],
      [110, 2, 120], [45, 1, 105], [-5, 0, 145], [-70, 0, 120], [-125, 0, 70],
      [-100, 0, 5], [-135, 0, -55], [-95, 0, -115], [-40, 0, -125],
    ],
  },
  {
    id: 'monsoon', name: 'Monsoon Mangrove', laps: 3, theme: 'rain',
    tagline: 'Warm rain, slick tarmac and a mangrove shortcut through the hairpin.',
    tags: ['RAIN', 'SHORTCUT'],
    sky: [0x39506b, 0x9db8c9], fog: [55, 300], sun: 0xdfeaf2, sunI: 1.5,
    ground: 0x2f6e46, road: 0x31363d, water: 0x2a7d94,
    shortcut: { from: 0.44, to: 0.56, side: 1 }, bridge: null, tunnel: null,
    points: [
      [0, 0, -145], [65, 0, -135], [125, 0, -90], [95, 0, -35], [135, 0, 20],
      [120, 0, 90], [55, 0, 120], [15, 0, 80], [-35, 0, 125], [-105, 0, 105],
      [-140, 0, 40], [-105, 0, -20], [-135, 0, -80], [-80, 0, -130], [-35, 0, -125],
    ],
  },
  {
    id: 'volcano', name: 'Volcano Ridge', laps: 3, theme: 'volcano',
    tagline: 'Climb the ridge, dive through the rock tunnel, mind the lava glow.',
    tags: ['TUNNEL', 'ELEVATION'],
    sky: [0x4a2c50, 0xff9d6b], fog: [80, 420], sun: 0xffd9a8, sunI: 2.2,
    ground: 0x5c4a3d, road: 0x3a353e, water: 0xff6b35,
    shortcut: null, bridge: null, tunnel: [0.55, 0.66],
    points: [
      [0, 0, -150], [80, 2, -140], [140, 5, -90], [150, 9, -20], [115, 12, 45],
      [135, 10, 110], [80, 7, 150], [15, 5, 130], [-40, 8, 155], [-110, 6, 120],
      [-145, 3, 55], [-115, 1, -10], [-140, 0, -75], [-90, 0, -130], [-40, 0, -140],
    ],
  },
  {
    id: 'canyon', name: 'Coral Canyon GP', laps: 3, theme: 'canyon',
    tagline: 'Red-rock walls, a long back straight and a canyon-floor shortcut.',
    tags: ['CANYON', 'SHORTCUT'],
    sky: [0x2f6fb8, 0xffd9a0], fog: [95, 470], sun: 0xffe3b3, sunI: 2.6,
    ground: 0xd98d5f, road: 0x423b40, water: 0x3fb8c9,
    shortcut: { from: 0.60, to: 0.72, side: -1 }, bridge: null, tunnel: null,
    points: [
      [0, 0, -170], [95, 0, -160], [165, 1, -110], [175, 1, -30], [140, 2, 40],
      [165, 1, 120], [105, 0, 170], [25, 0, 150], [-45, 0, 175], [-120, 0, 140],
      [-170, 0, 70], [-140, 0, -5], [-170, 0, -80], [-110, 0, -150], [-50, 0, -160],
    ],
  },
];

export const ROAD_HALF = 7.2; // half the drivable width, metres

// Sample a circuit into evenly spaced frames. Each frame: position, unit
// tangent, unit left-normal, signed curvature, bank angle, arc position s.
export function buildFrames(track, count = 720) {
  const pts = track.points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.6);
  const frames = [];
  let prev = curve.getPointAt(0);
  let length = 0;
  const raw = [];
  for (let i = 0; i < count; i++) {
    const u = i / count;
    const pos = curve.getPointAt(u);
    if (i > 0) length += pos.distanceTo(prev);
    raw.push({ pos, u });
    prev = pos;
  }
  length += raw[0].pos.distanceTo(prev);
  for (let i = 0; i < count; i++) {
    const a = raw[(i - 1 + count) % count].pos;
    const b = raw[i].pos;
    const c = raw[(i + 1) % count].pos;
    const tan = c.clone().sub(a).normalize();
    const nor = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
    const t1 = b.clone().sub(a).normalize();
    const t2 = c.clone().sub(b).normalize();
    const crossY = t1.z * t2.x - t1.x * t2.z;
    const dot = Math.max(-1, Math.min(1, t1.dot(t2)));
    const angle = Math.acos(dot) * Math.sign(crossY || 1);
    const segLen = Math.max(0.001, b.distanceTo(a));
    const curv = angle / segLen; // signed, rad per metre
    frames.push({ pos: b, tan, nor, curv, s: (i / count) * length, bank: 0 });
  }
  // Smooth curvature, derive banking (lean into corners), count corners.
  const smooth = frames.map((f, i) => {
    let sum = 0;
    for (let k = -4; k <= 4; k++) sum += frames[(i + k + count) % count].curv;
    return sum / 9;
  });
  let corners = 0;
  let inCorner = false;
  for (let i = 0; i < count; i++) {
    frames[i].curv = smooth[i];
    frames[i].bank = Math.max(-0.30, Math.min(0.30, -smooth[i] * 14));
    const hot = Math.abs(smooth[i]) > 0.016;
    if (hot && !inCorner) corners++;
    inCorner = hot;
  }
  return { frames, length, corners, curve };
}

// Interpolate a frame at arc position s (wraps around the loop).
export function frameAt(frames, length, s) {
  const n = frames.length;
  const wrapped = ((s % length) + length) % length;
  const f = (wrapped / length) * n;
  const i0 = Math.floor(f) % n;
  const i1 = (i0 + 1) % n;
  const t = f - Math.floor(f);
  const a = frames[i0];
  const b = frames[i1];
  return {
    pos: a.pos.clone().lerp(b.pos, t),
    tan: a.tan.clone().lerp(b.tan, t).normalize(),
    nor: a.nor.clone().lerp(b.nor, t).normalize(),
    curv: a.curv + (b.curv - a.curv) * t,
    bank: a.bank + (b.bank - a.bank) * t,
  };
}

// World position of a kart at (s, lateral d), lifted by the road banking.
export function trackPoint(frames, length, s, d, lift = 0) {
  const f = frameAt(frames, length, s);
  const p = f.pos.clone().addScaledVector(f.nor, d);
  p.y += Math.sin(f.bank) * -d + lift;
  return { point: p, frame: f };
}

// The cornering speed limit a stretch of road allows: sharp bends demand
// braking early, fast sweepers barely lift. Used by player and AI alike.
export function cornerSpeedLimit(frames, length, s, lookahead = 26) {
  let worst = 0;
  for (let k = 0; k <= 4; k++) {
    const f = frameAt(frames, length, s + (lookahead * k) / 4);
    worst = Math.max(worst, Math.abs(f.curv));
  }
  if (worst < 0.004) return 60;
  return Math.max(13, Math.min(60, 2.55 / Math.sqrt(worst)));
}

// Deterministic seeded random so races, staging and tests repeat exactly.
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}
