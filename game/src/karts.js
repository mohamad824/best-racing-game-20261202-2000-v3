// karts.js — the eight selectable karts, the sixteen animal drivers, and the
// code that builds a kart mesh with a visible, animated driver in an open
// seat. Static parts are merged into single geometries so a 16-kart field
// stays cheap to draw.
import * as THREE from 'three';

// stats: speed / accel / handling / drift, each 1..10. shape changes the
// silhouette: nose length, spoiler height, wheel radius, seat height.
export const KARTS = [
  { id: 'cub', name: 'Canopy Cub', color: 0xff8c42, stats: { speed: 6, accel: 7, handling: 7, drift: 6 }, shape: { nose: 1.0, spoiler: 0.35, wheel: 0.34, seat: 0.55 } },
  { id: 'rocket', name: 'Mango Rocket', color: 0xffd23f, stats: { speed: 9, accel: 6, handling: 5, drift: 5 }, shape: { nose: 1.5, spoiler: 0.52, wheel: 0.36, seat: 0.45 } },
  { id: 'driftwood', name: 'Driftwood', color: 0x06d6a0, stats: { speed: 6, accel: 6, handling: 6, drift: 10 }, shape: { nose: 0.9, spoiler: 0.25, wheel: 0.38, seat: 0.5 } },
  { id: 'boulder', name: 'Boulder Buggy', color: 0x8d6e63, stats: { speed: 5, accel: 6, handling: 9, drift: 4 }, shape: { nose: 0.8, spoiler: 0.2, wheel: 0.44, seat: 0.65 } },
  { id: 'sprinter', name: 'Palm Sprinter', color: 0x4cc9f0, stats: { speed: 7, accel: 10, handling: 6, drift: 6 }, shape: { nose: 1.2, spoiler: 0.5, wheel: 0.32, seat: 0.5 } },
  { id: 'reef', name: 'Reef Runner', color: 0xef476f, stats: { speed: 7, accel: 7, handling: 8, drift: 7 }, shape: { nose: 1.1, spoiler: 0.45, wheel: 0.35, seat: 0.52 } },
  { id: 'torch', name: 'Torchlight GT', color: 0x9b5de5, stats: { speed: 9, accel: 5, handling: 5, drift: 9 }, shape: { nose: 1.4, spoiler: 0.58, wheel: 0.34, seat: 0.42 } },
  { id: 'mule', name: 'Monsoon Mule', color: 0x00b4d8, stats: { speed: 5, accel: 8, handling: 10, drift: 5 }, shape: { nose: 0.85, spoiler: 0.3, wheel: 0.42, seat: 0.6 } },
];

export const PAINTS = [0xff8c42, 0xffd23f, 0x06d6a0, 0x4cc9f0, 0xef476f, 0x9b5de5, 0xf15bb5, 0xfee440, 0x00f5d4, 0xf8f9fa];

// Sixteen original animal drivers. style drives the AI: aggressive drivers
// brake late and bump, smooth drivers hold the racing line, drifters charge
// drift boosts through every bend. skill 0..1 sets base pace.
export const DRIVERS = [
  { name: 'Kiko', species: 'quokka', fur: 0xb07d4f, style: 'balanced', skill: 0.62 },
  { name: 'Rhea', species: 'red panda', fur: 0xc7512c, style: 'smooth', skill: 0.9 },
  { name: 'Tiko', species: 'toucan', fur: 0x2b2d42, style: 'aggressive', skill: 0.86 },
  { name: 'Bara', species: 'capybara', fur: 0x9a7b4f, style: 'smooth', skill: 0.55 },
  { name: 'Lemi', species: 'lemur', fur: 0xb8b8c8, style: 'drifter', skill: 0.8 },
  { name: 'Axel', species: 'axolotl', fur: 0xf4a7b9, style: 'balanced', skill: 0.48 },
  { name: 'Fen', species: 'fennec', fur: 0xe8c98a, style: 'aggressive', skill: 0.76 },
  { name: 'Pan', species: 'pangolin', fur: 0x8a6d4b, style: 'smooth', skill: 0.66 },
  { name: 'Oka', species: 'okapi', fur: 0x6b4226, style: 'drifter', skill: 0.83 },
  { name: 'Tapi', species: 'tapir', fur: 0x5a5a6e, style: 'balanced', skill: 0.58 },
  { name: 'Horn', species: 'hornbill', fur: 0xd9a441, style: 'aggressive', skill: 0.92 },
  { name: 'Slo', species: 'sloth', fur: 0xa08b6d, style: 'smooth', skill: 0.4 },
  { name: 'Oce', species: 'ocelot', fur: 0xd9a05b, style: 'drifter', skill: 0.71 },
  { name: 'Manu', species: 'manatee', fur: 0x8fa3ad, style: 'balanced', skill: 0.44 },
  { name: 'Kink', species: 'kinkajou', fur: 0xc98d4b, style: 'aggressive', skill: 0.68 },
  { name: 'Tari', species: 'tarsier', fur: 0xb08968, style: 'drifter', skill: 0.6 },
];

// Merge transformed, coloured primitives into one geometry with vertex
// colours. parts: {geo, color, x,y,z, rx,ry,rz, sx,sy,sz}.
export function mergeParts(parts) {
  const positions = [];
  const normals = [];
  const colors = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const nm = new THREE.Matrix3();
  const v = new THREE.Vector3();
  for (const part of parts) {
    const geo = part.geo.index ? part.geo.toNonIndexed() : part.geo;
    e.set(part.rx || 0, part.ry || 0, part.rz || 0);
    q.setFromEuler(e);
    m.compose(
      new THREE.Vector3(part.x || 0, part.y || 0, part.z || 0),
      q,
      new THREE.Vector3(part.sx ?? 1, part.sy ?? 1, part.sz ?? 1),
    );
    nm.getNormalMatrix(m);
    const c = new THREE.Color(part.color);
    const pos = geo.attributes.position;
    const nor = geo.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      positions.push(v.x, v.y, v.z);
      v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      normals.push(v.x, v.y, v.z);
      colors.push(c.r, c.g, c.b);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return out;
}

const mergedMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0.08 });
const furMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });

function part(geo, color, x = 0, y = 0, z = 0, extra = {}) {
  return { geo, color, x, y, z, ...extra };
}

// Species head dressing as mergeable parts: ears, snouts, beaks and crests so
// every driver reads as a different animal at screenshot distance.
function headParts(driver) {
  const parts = [
    part(new THREE.SphereGeometry(0.21, 14, 12), driver.fur),
    part(new THREE.SphereGeometry(0.11, 10, 8), 0xfff3d6, 0, -0.05, 0.16, { sy: 0.75 }),
    part(new THREE.SphereGeometry(0.045, 8, 6), 0x2b2d42, 0, -0.02, 0.26),
    part(new THREE.SphereGeometry(0.035, 8, 6), 0x14141f, -0.09, 0.05, 0.18),
    part(new THREE.SphereGeometry(0.035, 8, 6), 0x14141f, 0.09, 0.05, 0.18),
  ];
  const sp = driver.species;
  if (sp === 'toucan' || sp === 'hornbill') {
    parts.push(part(new THREE.ConeGeometry(0.07, 0.34, 8), sp === 'toucan' ? 0xff9f1c : 0xffd23f, 0, -0.02, 0.3, { rx: Math.PI / 2.15 }));
  } else if (sp === 'fennec' || sp === 'ocelot' || sp === 'lemur' || sp === 'tarsier') {
    const big = sp === 'fennec' ? 1.7 : 1.05;
    for (const side of [-1, 1]) {
      parts.push(part(new THREE.ConeGeometry(0.07, 0.16, 8), driver.fur, side * 0.13, 0.2, 0, { rz: side * -0.25, sx: big, sy: big, sz: big }));
    }
  } else if (sp === 'axolotl') {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        parts.push(part(new THREE.ConeGeometry(0.03, 0.14, 6), 0xef476f, side * 0.2, 0.02 - i * 0.05, -0.02, { rz: side * 1.2 }));
      }
    }
  } else if (sp === 'tapir' || sp === 'manatee') {
    parts.push(part(new THREE.CylinderGeometry(0.05, 0.075, 0.2, 8), driver.fur, 0, -0.06, 0.24, { rx: 1.1 }));
  } else {
    for (const side of [-1, 1]) {
      parts.push(part(new THREE.SphereGeometry(0.065, 8, 6), driver.fur, side * 0.14, 0.16, 0));
    }
  }
  return parts;
}

// Build one kart: a merged hull shaped by the kart definition, four spinning
// wheels, a driver whose head, arms and scarf animate, and a name tag.
export function buildKart(kartDef, driver, paint) {
  const g = new THREE.Group();
  const s = kartDef.shape;
  const body = paint ?? kartDef.color;
  const hullParts = [
    part(new THREE.BoxGeometry(1.15, 0.3, 2.1 * s.nose), body, 0, 0.34, 0),
    part(new THREE.BoxGeometry(0.7, 0.2, 0.7 * s.nose), body, 0, 0.3, 1.15 * s.nose),
    part(new THREE.BoxGeometry(0.34, 0.06, 1.7 * s.nose), 0xffffff, 0, 0.52, 0.15),
    part(new THREE.BoxGeometry(0.62, s.seat, 0.5), 0x2b2d42, 0, 0.45 + s.seat / 2, -0.55),
    part(new THREE.CylinderGeometry(0.06, 0.07, 0.3, 8), 0x9aa5b1, 0.3, 0.34, -1.15, { rx: Math.PI / 2 }),
  ];
  if (s.spoiler > 0.22) {
    hullParts.push(part(new THREE.BoxGeometry(1.25, 0.07, 0.4), body, 0, 0.55 + s.spoiler, -1.05));
    for (const side of [-1, 1]) {
      hullParts.push(part(new THREE.BoxGeometry(0.07, s.spoiler, 0.07), 0x2b2d42, side * 0.45, 0.55 + s.spoiler / 2, -1.05));
    }
  }
  const hull = new THREE.Mesh(mergeParts(hullParts), mergedMat);
  hull.castShadow = true;
  g.add(hull);
  const wheels = [];
  const wheelGeo = mergeParts([
    part(new THREE.CylinderGeometry(s.wheel, s.wheel, 0.24, 14), 0x1c1c22, 0, 0, 0, { rz: Math.PI / 2 }),
    part(new THREE.CylinderGeometry(s.wheel * 0.45, s.wheel * 0.45, 0.26, 10), 0xf1fa8c, 0, 0, 0, { rz: Math.PI / 2 }),
  ]);
  for (const [wx, wz] of [[-0.62, 0.78], [0.62, 0.78], [-0.62, -0.78], [0.62, -0.78]]) {
    const w = new THREE.Mesh(wheelGeo, mergedMat);
    w.castShadow = true;
    w.position.set(wx, s.wheel, wz);
    g.add(w);
    wheels.push(w);
  }
  // Driver: torso, merged head, arms to the wheel — always visible.
  const driverGroup = new THREE.Group();
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 0.42, 10), new THREE.MeshStandardMaterial({ color: body, roughness: 0.85 }));
  torso.position.y = 0.24;
  torso.castShadow = true;
  driverGroup.add(torso);
  const head = new THREE.Group();
  const headMesh = new THREE.Mesh(mergeParts(headParts(driver)), furMat);
  headMesh.castShadow = true;
  head.add(headMesh);
  const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.3), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }));
  scarf.position.set(0, -0.14, -0.16);
  head.add(scarf);
  head.position.y = 0.62;
  driverGroup.add(head);
  const arms = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.42, 8), new THREE.MeshStandardMaterial({ color: driver.fur, roughness: 0.9 }));
    arm.position.set(side * 0.2, 0.3, 0.18);
    arm.rotation.x = 1.0;
    arm.rotation.z = side * 0.35;
    driverGroup.add(arm);
    arms.push(arm);
  }
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 8, 18), new THREE.MeshStandardMaterial({ color: 0x2b2d42, roughness: 0.6 }));
  wheel.position.set(0, 0.38, 0.34);
  wheel.rotation.x = -0.5;
  driverGroup.add(wheel);
  driverGroup.position.set(0, 0.62, -0.42);
  g.add(driverGroup);
  // Name tag sprite so the whole field reads as sixteen named rivals.
  const tagCanvas = document.createElement('canvas');
  tagCanvas.width = 256; tagCanvas.height = 64;
  const ctx = tagCanvas.getContext('2d');
  ctx.fillStyle = 'rgba(8,24,38,0.72)';
  ctx.beginPath();
  ctx.roundRect(28, 8, 200, 48, 14);
  ctx.fill();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(driver.name.toUpperCase(), 128, 43);
  const tagTex = new THREE.CanvasTexture(tagCanvas);
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTex, transparent: true, depthWrite: false }));
  tag.scale.set(1.7, 0.42, 1);
  tag.position.y = 2.05;
  g.add(tag);
  // Shield bubble, hidden until the shield item is active.
  const bubble = new THREE.Mesh(
    new THREE.SphereGeometry(1.35, 18, 14),
    new THREE.MeshStandardMaterial({ color: 0x4cc9f0, transparent: true, opacity: 0.3, roughness: 0.15, metalness: 0.1, emissive: 0x1a5f7a }),
  );
  bubble.position.y = 0.7;
  bubble.visible = false;
  g.add(bubble);
  // Headlight cone for the night circuit, toggled by the track theme.
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(1.6, 9, 14, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  );
  cone.rotation.x = -Math.PI / 2;
  cone.position.set(0, 0.45, 5.6);
  cone.visible = false;
  g.add(cone);
  return { group: g, wheels, driverGroup, head, arms, scarf, bubble, cone, wheelMesh: wheel };
}

// Per-frame driver animation: lean with steering, bob with speed, scarf flutter.
export function animateDriver(kart, steer, speed, time, drifting) {
  kart.driverGroup.rotation.z = -steer * 0.28;
  kart.driverGroup.rotation.y = steer * 0.22;
  kart.head.position.y = 0.62 + Math.sin(time * 9 + speed) * 0.012 * Math.min(1, speed / 20);
  kart.head.rotation.y = steer * 0.35;
  kart.wheelMesh.rotation.z = -steer * 1.1;
  for (const arm of kart.arms) arm.rotation.x = 1.0 + Math.sin(time * 7) * 0.03;
  if (kart.scarf) {
    kart.scarf.rotation.x = -0.4 - Math.min(0.5, speed / 90) + Math.sin(time * 13) * 0.12;
    kart.scarf.scale.z = 1 + Math.min(0.7, speed / 60);
  }
  if (drifting) kart.driverGroup.rotation.z -= 0.18;
}
