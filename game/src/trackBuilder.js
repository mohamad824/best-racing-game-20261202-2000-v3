// trackBuilder.js — turns a circuit definition into a dressed 3D scene: the
// road ribbon with kerbs and banking, dense trees and banners at the edges,
// crowd stands at corners, plus each theme's signature (bridge, tunnel,
// water, torches, canyon walls).
import * as THREE from 'three';
import { ROAD_HALF, frameAt, makeRng } from './tracks.js';
import { mergeParts } from './karts.js';

function std(color, rough = 0.9, metal = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
}

function canvasTexture(draw, w = 512, h = 128) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Gradient sky dome in the circuit's two sky colours.
function buildSky(track) {
  const geo = new THREE.SphereGeometry(900, 24, 14);
  const colors = [];
  const top = new THREE.Color(track.sky[0]);
  const low = new THREE.Color(track.sky[1]);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, pos.getY(i) / 900 * 0.5 + 0.5));
    const c = low.clone().lerp(top, Math.pow(t, 0.85));
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
  return sky;
}

// The road: one ribbon following the frames, vertex-coloured with a pale
// centre line, white edge lines and red-white kerbs that flip every segment.
function buildRoad(track, frames, length) {
  const n = frames.length;
  const across = [-ROAD_HALF - 1.1, -ROAD_HALF, -ROAD_HALF + 0.55, -0.35, 0.35, ROAD_HALF - 0.55, ROAD_HALF, ROAD_HALF + 1.1];
  const verts = [];
  const cols = [];
  const idx = [];
  const asphalt = new THREE.Color(track.road);
  const wet = track.theme === 'rain';
  const line = new THREE.Color(0xf5f5f0);
  const kerbA = new THREE.Color(0xe63946);
  const kerbB = new THREE.Color(0xf8f9fa);
  for (let i = 0; i <= n; i++) {
    const f = frames[i % n];
    const seg = Math.floor(i / 6) % 2 === 0;
    for (let j = 0; j < across.length; j++) {
      const d = across[j];
      const p = f.pos.clone().addScaledVector(f.nor, d);
      p.y += Math.sin(f.bank) * -d + 0.06;
      verts.push(p.x, p.y, p.z);
      let c;
      if (j === 0 || j === across.length - 1) c = seg ? kerbA : kerbB;
      else if (j === 1 || j === across.length - 2) c = line;
      else if (j === 3 || j === 4) c = seg ? line : asphalt;
      else c = asphalt;
      cols.push(c.r, c.g, c.b);
    }
    if (i < n) {
      const base = i * across.length;
      for (let j = 0; j < across.length - 1; j++) {
        idx.push(base + j, base + j + across.length, base + j + 1);
        idx.push(base + j + 1, base + j + across.length, base + j + across.length + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const road = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: wet ? 0.32 : 0.88, metalness: wet ? 0.35 : 0.02, side: THREE.DoubleSide,
  }));
  road.receiveShadow = true;
  return road;
}

// Dirt ribbon for a shortcut corridor beside the racing surface.
function buildShortcut(track, frames, length) {
  if (!track.shortcut) return null;
  const { from, to, side } = track.shortcut;
  const steps = 60;
  const verts = [];
  const idx = [];
  for (let i = 0; i <= steps; i++) {
    const u = from + ((to - from) * i) / steps;
    const f = frameAt(frames, length, u * length);
    for (const off of [ROAD_HALF - 0.4, ROAD_HALF + 5.2]) {
      const d = side * off;
      const p = f.pos.clone().addScaledVector(f.nor, d);
      p.y += Math.sin(f.bank) * -d + 0.045;
      verts.push(p.x, p.y, p.z);
    }
    if (i < steps) {
      const b = i * 2;
      idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xb08968, roughness: 1, side: THREE.DoubleSide }));
  mesh.receiveShadow = true;
  return mesh;
}

function buildStartLine(frames, length) {
  const tex = canvasTexture((ctx, w, h) => {
    const cells = 10;
    for (let x = 0; x < cells; x++) for (let y = 0; y < 2; y++) {
      ctx.fillStyle = (x + y) % 2 ? '#111' : '#fff';
      ctx.fillRect((x * w) / cells, (y * h) / 2, w / cells, h / 2);
    }
  }, 512, 96);
  const f = frameAt(frames, length, 0);
  const geo = new THREE.PlaneGeometry(ROAD_HALF * 2, 3.2);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }));
  mesh.position.copy(f.pos).y += 0.09;
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.z = Math.atan2(f.tan.x, f.tan.z);
  mesh.receiveShadow = true;
  return mesh;
}

// Start gantry: two posts, a truss and a banner carrying the circuit name.
function buildGantry(track, frames, length) {
  const g = new THREE.Group();
  const f = frameAt(frames, length, 6);
  const postMat = std(0x2b2d42, 0.6, 0.3);
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 7.4, 10), postMat);
    const p = f.pos.clone().addScaledVector(f.nor, side * (ROAD_HALF + 1.6));
    post.position.set(p.x, p.y + 3.7, p.z);
    post.castShadow = true;
    g.add(post);
  }
  const bannerTex = canvasTexture((ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#ff8c42'); grad.addColorStop(0.5, '#ffd166'); grad.addColorStop(1, '#06d6a0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#123';
    ctx.font = 'bold 62px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(track.name.toUpperCase(), w / 2, 72);
    ctx.font = 'bold 30px Trebuchet MS, sans-serif';
    ctx.fillText('TROPIC KART CLASH', w / 2, 112);
  }, 1024, 140);
  const banner = new THREE.Mesh(new THREE.BoxGeometry(ROAD_HALF * 2 + 3.4, 1.9, 0.3), new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.7 }));
  banner.position.copy(f.pos).y += 6.6;
  banner.lookAt(f.pos.clone().add(f.tan).setY(banner.position.y));
  banner.castShadow = true;
  g.add(banner);
  // Start lights: three lamps that the race lights up in sequence.
  const lights = [];
  for (let i = 0; i < 3; i++) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), new THREE.MeshStandardMaterial({ color: 0x331111, emissive: 0x000000 }));
    const p = f.pos.clone().addScaledVector(f.nor, (i - 1) * 1.1);
    lamp.position.set(p.x, p.y + 5.5, p.z);
    g.add(lamp);
    lights.push(lamp);
  }
  return { group: g, lights };
}

// Dense trees both road edges, thicker where the road bends. Instanced:
// one draw for trunks, one for canopies (palms get flattened canopies).
function buildTrees(track, frames, length, rng) {
  const spots = [];
  const step = 7;
  // Keep the podium clearing (main.js places the ceremony here) tree-free.
  const pf = frameAt(frames, length, 46);
  const podiumAnchor = pf.pos.clone().addScaledVector(pf.nor, ROAD_HALF + 11);
  for (let s = 0; s < length; s += step) {
    const f = frameAt(frames, length, s);
    const density = 0.55 + Math.min(0.45, Math.abs(f.curv) * 22);
    for (const side of [-1, 1]) {
      if (rng() > density) continue;
      const off = ROAD_HALF + 3.4 + rng() * 9;
      const p = f.pos.clone().addScaledVector(f.nor, side * off);
      if (p.distanceTo(podiumAnchor) < 11) continue;
      spots.push({ p, scale: 0.75 + rng() * 0.9, rot: rng() * Math.PI * 2 });
      if (rng() < 0.4) {
        const p2 = f.pos.clone().addScaledVector(f.nor, side * (off + 6 + rng() * 7));
        if (p2.distanceTo(podiumAnchor) < 11) continue;
        spots.push({ p: p2, scale: 0.9 + rng() * 1.1, rot: rng() * Math.PI * 2 });
      }
    }
  }
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 2.6, 7);
  const canopyGeo = track.theme === 'beach'
    ? new THREE.ConeGeometry(2.5, 1.1, 9)
    : new THREE.IcosahedronGeometry(1.9, 0);
  const trunkColor = track.theme === 'volcano' ? 0x4a3728 : 0x6d4c2f;
  const leafColor = track.theme === 'canyon' ? 0x7a9e43 : track.theme === 'volcano' ? 0x51603c : 0x2e9e4f;
  const trunks = new THREE.InstancedMesh(trunkGeo, std(trunkColor, 1), spots.length);
  const canopies = new THREE.InstancedMesh(canopyGeo, std(leafColor, 0.95), spots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  spots.forEach((sp, i) => {
    e.set(0, sp.rot, 0);
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(sp.p.x, sp.p.y + 1.3 * sp.scale, sp.p.z), q, new THREE.Vector3(sp.scale, sp.scale, sp.scale));
    trunks.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(sp.p.x, sp.p.y + (track.theme === 'beach' ? 3.1 : 3.6) * sp.scale, sp.p.z), q, new THREE.Vector3(sp.scale, sp.scale, sp.scale));
    canopies.setMatrixAt(i, m);
  });
  trunks.castShadow = true;
  canopies.castShadow = true;
  const g = new THREE.Group();
  g.add(trunks, canopies);
  return g;
}

// Vertical banners on poles and pennant strings strung across the road.
function buildBanners(track, frames, length, rng) {
  const g = new THREE.Group();
  const palette = [0xff8c42, 0xffd166, 0x06d6a0, 0x4cc9f0, 0xef476f, 0x9b5de5];
  const bannerTex = canvasTexture((ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ff8c42';
    ctx.beginPath(); ctx.arc(w / 2, h * 0.34, w * 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#123';
    ctx.font = 'bold 44px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('KART', w / 2, h * 0.66);
    ctx.fillText('CLASH', w / 2, h * 0.8);
  }, 192, 320);
  const poleGeo = new THREE.CylinderGeometry(0.09, 0.11, 5.2, 7);
  const poleMat = std(0x8d99ae, 0.5, 0.4);
  const bannerSpots = [];
  for (let s = 18; s < length; s += 46) {
    const f = frameAt(frames, length, s);
    for (const side of [-1, 1]) {
      const p = f.pos.clone().addScaledVector(f.nor, side * (ROAD_HALF + 2.1));
      bannerSpots.push({ p, yaw: Math.atan2(f.tan.x, f.tan.z) });
    }
  }
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, bannerSpots.length);
  const flags = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.15, 2.3), new THREE.MeshStandardMaterial({ map: bannerTex, side: THREE.DoubleSide, roughness: 0.85 }), bannerSpots.length);
  const bm = new THREE.Matrix4();
  const bq = new THREE.Quaternion();
  const be = new THREE.Euler();
  bannerSpots.forEach((sp, i) => {
    be.set(0, sp.yaw, 0);
    bq.setFromEuler(be);
    bm.compose(new THREE.Vector3(sp.p.x, sp.p.y + 2.6, sp.p.z), bq, new THREE.Vector3(1, 1, 1));
    poles.setMatrixAt(i, bm);
    bm.compose(new THREE.Vector3(sp.p.x, sp.p.y + 3.9, sp.p.z), bq, new THREE.Vector3(1, 1, 1));
    flags.setMatrixAt(i, bm);
  });
  g.add(poles, flags);
  // Pennant strings: catenary-ish rows of triangles across the road.
  const triGeo = new THREE.BufferGeometry();
  triGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.32, 0, 0, 0.32, 0, 0, 0, -0.55, 0], 3));
  triGeo.computeVertexNormals();
  const positions = [];
  for (let s = 40; s < length; s += 92) {
    const f = frameAt(frames, length, s);
    const count = 15;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const d = -ROAD_HALF - 1.4 + t * (ROAD_HALF * 2 + 2.8);
      const sag = Math.sin(t * Math.PI) * -0.7;
      const p = f.pos.clone().addScaledVector(f.nor, d);
      positions.push({ p: new THREE.Vector3(p.x, p.y + 5.6 + sag, p.z), color: palette[Math.floor(rng() * palette.length)], yaw: Math.atan2(f.tan.x, f.tan.z) });
    }
  }
  const pennants = new THREE.InstancedMesh(triGeo, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 }), positions.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  positions.forEach((pp, i) => {
    e.set(0, pp.yaw, 0);
    q.setFromEuler(e);
    m.compose(pp.p, q, new THREE.Vector3(1, 1, 1));
    pennants.setMatrixAt(i, m);
    pennants.setColorAt(i, new THREE.Color(pp.color));
  });
  g.add(pennants);
  return g;
}

// Animated crowd: instanced capsule people on stands at the busiest corners.
function buildCrowd(track, frames, length, rng) {
  const stands = [];
  const sorted = frames.map((f, i) => ({ i, c: Math.abs(f.curv) })).sort((a, b) => b.c - a.c);
  const chosen = [];
  for (const s of sorted) {
    if (chosen.every((c) => Math.abs(c - s.i) > 70)) chosen.push(s.i);
    if (chosen.length >= 5) break;
  }
  const people = [];
  const g = new THREE.Group();
  const benchParts = [];
  for (const ci of chosen) {
    const f = frames[ci];
    const side = f.curv >= 0 ? -1 : 1; // outside of the bend
    const base = f.pos.clone().addScaledVector(f.nor, side * (ROAD_HALF + 7.5));
    for (let row = 0; row < 3; row++) {
      const bp = base.clone().addScaledVector(f.nor, side * row * 1.15);
      benchParts.push({
        geo: new THREE.BoxGeometry(16, 0.5, 1.1), color: 0x8d99ae,
        x: bp.x, y: bp.y + 0.8 + row * 0.75, z: bp.z, ry: Math.atan2(f.tan.x, f.tan.z),
      });
      for (let k = 0; k < 14; k++) {
        const along = (k - 6.5) * 1.05 + (rng() - 0.5) * 0.4;
        const pp = bp.clone().addScaledVector(f.tan, along);
        people.push({ x: pp.x, y: pp.y + 1.35 + row * 0.75, z: pp.z, phase: rng() * Math.PI * 2, color: [0xff8c42, 0xffd166, 0x06d6a0, 0x4cc9f0, 0xef476f, 0xf8f9fa][Math.floor(rng() * 6)] });
      }
    }
    stands.push(base);
  }
  const benches = new THREE.Mesh(mergeParts(benchParts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
  g.add(benches);
  const bodyGeo = new THREE.CapsuleGeometry(0.21, 0.4, 3, 8);
  const crowd = new THREE.InstancedMesh(bodyGeo, std(0xffffff, 0.95), people.length);
  people.forEach((p, i) => crowd.setColorAt(i, new THREE.Color(p.color)));
  crowd.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  g.add(crowd);
  return { group: g, crowd, people };
}

function animateCrowd(crowdData, time) {
  if (!crowdData) return;
  const m = new THREE.Matrix4();
  crowdData.people.forEach((p, i) => {
    const bob = Math.abs(Math.sin(time * 3.2 + p.phase)) * 0.16;
    m.makeTranslation(p.x, p.y + bob, p.z);
    crowdData.crowd.setMatrixAt(i, m);
  });
  crowdData.crowd.instanceMatrix.needsUpdate = true;
}

// Theme signatures: river + bridge rails, rock tunnel, water, canyon walls,
// volcano rocks, night torches and string lights.
function buildThemeProps(track, frames, length, rng) {
  const g = new THREE.Group();
  const theme = track.theme;
  // Distant hills ring for every circuit.
  const hillGeo = new THREE.ConeGeometry(60, 42, 7);
  const hills = new THREE.InstancedMesh(hillGeo, std(theme === 'canyon' ? 0xc96f4a : theme === 'volcano' ? 0x6e5747 : 0x3d7a52, 1), 26);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rng() * 0.2;
    const r = 380 + rng() * 160;
    const sc = 0.8 + rng() * 1.3;
    m.makeScale(sc, sc * (0.7 + rng() * 0.7), sc);
    m.setPosition(Math.cos(a) * r, 4, Math.sin(a) * r);
    hills.setMatrixAt(i, m);
  }
  g.add(hills);
  if (theme === 'beach') {
    const water = new THREE.Mesh(new THREE.CircleGeometry(760, 40), new THREE.MeshStandardMaterial({ color: track.water, roughness: 0.22, metalness: 0.2, transparent: true, opacity: 0.95 }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = -0.4;
    g.add(water);
    g.userData.water = water;
  }
  if (theme === 'jungle' && track.bridge) {
    // A river strip flowing under the bridge span.
    const mid = frameAt(frames, length, ((track.bridge[0] + track.bridge[1]) / 2) * length);
    const river = new THREE.Mesh(new THREE.PlaneGeometry(340, 46), new THREE.MeshStandardMaterial({ color: track.water, roughness: 0.2, metalness: 0.2, transparent: true, opacity: 0.95 }));
    river.rotation.x = -Math.PI / 2;
    river.rotation.z = Math.atan2(mid.tan.x, mid.tan.z) + Math.PI / 2;
    river.position.set(mid.pos.x, -0.04, mid.pos.z);
    g.add(river);
    g.userData.water = river;
  }
  if (track.bridge) {
    const [b0, b1] = track.bridge;
    const railSpots = [];
    for (let u = b0; u <= b1; u += 0.008) {
      const f = frameAt(frames, length, u * length);
      for (const side of [-1, 1]) {
        const p = f.pos.clone().addScaledVector(f.nor, side * (ROAD_HALF + 0.9));
        railSpots.push({ p, yaw: Math.atan2(f.tan.x, f.tan.z) });
      }
    }
    const rails = new THREE.InstancedMesh(new THREE.BoxGeometry(0.25, 0.9, 2.4), std(0x8a5a33, 0.9), railSpots.length);
    railSpots.forEach((sp, i) => {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, sp.yaw, 0));
      m.compose(new THREE.Vector3(sp.p.x, sp.p.y + 0.55, sp.p.z), q, new THREE.Vector3(1, 1, 1));
      rails.setMatrixAt(i, m);
    });
    g.add(rails);
    const pillarSpots = [];
    for (let u = b0 + 0.02; u < b1; u += 0.035) {
      const f = frameAt(frames, length, u * length);
      pillarSpots.push(f.pos);
    }
    const pillars = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.1, 1.4, 1, 9), std(0x9a8c7a, 1), pillarSpots.length);
    pillarSpots.forEach((p, i) => {
      const h = Math.max(2, p.y + 2);
      m.compose(new THREE.Vector3(p.x, p.y / 2 - 0.5, p.z), new THREE.Quaternion(), new THREE.Vector3(1, h, 1));
      pillars.setMatrixAt(i, m);
    });
    g.add(pillars);
  }
  if (track.tunnel) {
    const [t0, t1] = track.tunnel;
    const archSpots = [];
    for (let u = t0; u <= t1; u += 0.006) {
      const f = frameAt(frames, length, u * length);
      archSpots.push({ p: f.pos, yaw: Math.atan2(f.tan.x, f.tan.z) });
    }
    const arches = new THREE.InstancedMesh(new THREE.TorusGeometry(ROAD_HALF + 2.2, 1.5, 7, 12, Math.PI), std(0x6e5747, 1), archSpots.length);
    archSpots.forEach((sp, i) => {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, sp.yaw, 0));
      m.compose(new THREE.Vector3(sp.p.x, sp.p.y + 0.2, sp.p.z), q, new THREE.Vector3(1, 1, 1));
      arches.setMatrixAt(i, m);
    });
    arches.castShadow = true;
    g.add(arches);
  }
  if (theme === 'volcano') {
    const lava = new THREE.Mesh(new THREE.CircleGeometry(120, 24), new THREE.MeshStandardMaterial({ color: 0xff6b35, emissive: 0xcc4400, emissiveIntensity: 0.9, roughness: 0.6 }));
    lava.rotation.x = -Math.PI / 2;
    lava.position.set(0, -0.4, 0);
    g.add(lava);
    const rockGeo = new THREE.IcosahedronGeometry(1.6, 0);
    const rocks = new THREE.InstancedMesh(rockGeo, std(0x4a3a30, 1), 90);
    for (let i = 0; i < 90; i++) {
      const s = rng() * length;
      const f = frameAt(frames, length, s);
      const side = rng() < 0.5 ? -1 : 1;
      const p = f.pos.clone().addScaledVector(f.nor, side * (ROAD_HALF + 3 + rng() * 14));
      const sc = 0.5 + rng() * 1.6;
      m.makeScale(sc, sc * 0.7, sc);
      m.setPosition(p.x, p.y + 0.4, p.z);
      rocks.setMatrixAt(i, m);
    }
    rocks.castShadow = true;
    g.add(rocks);
  }
  if (theme === 'canyon') {
    const wallGeo = new THREE.BoxGeometry(10, 14, 26);
    const walls = new THREE.InstancedMesh(wallGeo, std(0xc96f4a, 1), 120);
    let placed = 0;
    for (let s = 0; s < length && placed < 120; s += length / 90) {
      const f = frameAt(frames, length, s);
      for (const side of [-1, 1]) {
        if (rng() < 0.25) continue;
        const p = f.pos.clone().addScaledVector(f.nor, side * (ROAD_HALF + 11 + rng() * 8));
        const sc = 0.7 + rng() * 1.1;
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.atan2(f.tan.x, f.tan.z) + (rng() - 0.5) * 0.4, 0));
        m.compose(new THREE.Vector3(p.x, p.y + 5 * sc, p.z), q, new THREE.Vector3(sc, sc, sc));
        walls.setMatrixAt(placed++, m);
        if (placed >= 120) break;
      }
    }
    walls.count = placed;
    walls.castShadow = true;
    g.add(walls);
  }
  if (theme === 'night') {
    const torchSpots = [];
    for (let s = 12; s < length; s += 26) {
      const f = frameAt(frames, length, s);
      for (const side of [-1, 1]) {
        torchSpots.push(f.pos.clone().addScaledVector(f.nor, side * (ROAD_HALF + 1.8)));
      }
    }
    const torchPoles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.13, 3.4, 7), std(0x5a3d22, 0.95), torchSpots.length);
    const flameMat = new THREE.MeshStandardMaterial({ color: 0xffb703, emissive: 0xff8500, emissiveIntensity: 2.4 });
    const torchFlames = new THREE.InstancedMesh(new THREE.SphereGeometry(0.3, 9, 7), flameMat, torchSpots.length);
    torchSpots.forEach((p, i) => {
      m.makeTranslation(p.x, p.y + 1.7, p.z);
      torchPoles.setMatrixAt(i, m);
      m.makeTranslation(p.x, p.y + 3.55, p.z);
      torchFlames.setMatrixAt(i, m);
    });
    g.add(torchPoles, torchFlames);
    g.userData.torchMat = flameMat;
    // A few real point lights near the start so the night stays bright.
    for (let s = 0; s < length; s += length / 6) {
      const f = frameAt(frames, length, s);
      const light = new THREE.PointLight(0xffb703, 900, 95, 1.9);
      light.position.copy(f.pos).y += 7;
      g.add(light);
    }
  }
  if (theme === 'rain') {
    const puddleMat = new THREE.MeshStandardMaterial({ color: 0x9fd8ef, roughness: 0.1, metalness: 0.5, transparent: true, opacity: 0.55 });
    for (let i = 0; i < 40; i++) {
      const s = rng() * length;
      const f = frameAt(frames, length, s);
      const p = f.pos.clone().addScaledVector(f.nor, (rng() - 0.5) * ROAD_HALF * 1.4);
      const puddle = new THREE.Mesh(new THREE.CircleGeometry(1 + rng() * 2.2, 12), puddleMat);
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.set(p.x, p.y + 0.1, p.z);
      g.add(puddle);
    }
  }
  return g;
}

// Assemble the whole circuit scene and return handles the race animates.
export function buildTrackScene(track, frames, length, seed) {
  const rng = makeRng(seed * 7919 + 13);
  const scene = new THREE.Scene();
  scene.add(buildSky(track));
  const fogColor = new THREE.Color(track.sky[0]).lerp(new THREE.Color(track.sky[1]), 0.55);
  scene.fog = new THREE.Fog(fogColor, track.fog[0], track.fog[1]);
  const hemi = new THREE.HemisphereLight(track.sky[1], track.ground, track.theme === 'night' ? 0.85 : 0.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(track.sun, track.sunI);
  sun.position.set(120, 180, 60);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -260; sun.shadow.camera.right = 260;
  sun.shadow.camera.top = 260; sun.shadow.camera.bottom = -260;
  sun.shadow.camera.far = 600;
  scene.add(sun);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(track.theme === 'beach' ? 305 : 620, 48), std(track.ground, 1));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.12;
  ground.receiveShadow = true;
  scene.add(ground);
  scene.add(buildRoad(track, frames, length));
  const shortcut = buildShortcut(track, frames, length);
  if (shortcut) scene.add(shortcut);
  scene.add(buildStartLine(frames, length));
  const gantry = buildGantry(track, frames, length);
  scene.add(gantry.group);
  scene.add(buildTrees(track, frames, length, rng));
  scene.add(buildBanners(track, frames, length, rng));
  const crowd = buildCrowd(track, frames, length, rng);
  scene.add(crowd.group);
  const props = buildThemeProps(track, frames, length, rng);
  scene.add(props);
  return { scene, gantryLights: gantry.lights, crowd, props };
}

export { animateCrowd };
