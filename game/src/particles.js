// particles.js — drift smoke, boost flames, rain streaks, podium confetti
// and the skid-mark pool. All pooled so a 16-kart race stays cheap.
import * as THREE from 'three';

function softCircleTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// A generic point pool: emit(position, velocity, life, size, colour).
export class ParticlePool {
  constructor(scene, capacity, { additive = false, opacity = 0.85, size = 1.3 } = {}) {
    this.capacity = capacity;
    this.positions = new Float32Array(capacity * 3);
    this.colors = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.head = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    const mat = new THREE.PointsMaterial({
      size, map: softCircleTexture(), transparent: true, opacity,
      vertexColors: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      sizeAttenuation: true,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    for (let i = 0; i < capacity; i++) this.positions[i * 3 + 1] = -50;
  }

  emit(x, y, z, vx, vy, vz, life, color) {
    const i = this.head;
    this.head = (this.head + 1) % this.capacity;
    this.positions[i * 3] = x; this.positions[i * 3 + 1] = y; this.positions[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life;
    const c = new THREE.Color(color);
    this.colors[i * 3] = c.r; this.colors[i * 3 + 1] = c.g; this.colors[i * 3 + 2] = c.b;
  }

  update(dt, gravity = 0, drag = 0) {
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.positions[i * 3 + 1] = -50; continue; }
      this.vel[i * 3 + 1] += gravity * dt;
      if (drag) {
        const k = Math.max(0, 1 - drag * dt);
        this.vel[i * 3] *= k; this.vel[i * 3 + 1] *= k; this.vel[i * 3 + 2] *= k;
      }
      this.positions[i * 3] += this.vel[i * 3] * dt;
      this.positions[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.positions[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

// Rain: streaks falling in a box around the camera, recycled endlessly.
export class RainField {
  constructor(scene, count = 900) {
    this.count = count;
    this.positions = new Float32Array(count * 6);
    this.drops = [];
    for (let i = 0; i < count; i++) {
      this.drops.push({ x: (Math.random() - 0.5) * 90, y: Math.random() * 40, z: (Math.random() - 0.5) * 90, v: 26 + Math.random() * 14 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xbfe3ff, transparent: true, opacity: 0.55 }));
    this.lines.frustumCulled = false;
    scene.add(this.lines);
  }

  update(dt, focus) {
    for (let i = 0; i < this.count; i++) {
      const d = this.drops[i];
      d.y -= d.v * dt;
      if (d.y < 0) { d.y = 34 + Math.random() * 8; d.x = (Math.random() - 0.5) * 90; d.z = (Math.random() - 0.5) * 90; }
      const x = focus.x + d.x;
      const y = focus.y + d.y;
      const z = focus.z + d.z;
      this.positions[i * 6] = x; this.positions[i * 6 + 1] = y; this.positions[i * 6 + 2] = z;
      this.positions[i * 6 + 3] = x + 0.12; this.positions[i * 6 + 4] = y - 0.85; this.positions[i * 6 + 5] = z;
    }
    this.lines.geometry.attributes.position.needsUpdate = true;
  }
}

// Skid marks: a ring of dark quads dropped behind drifting rear wheels.
export class SkidMarks {
  constructor(scene, capacity = 240) {
    this.capacity = capacity;
    this.head = 0;
    const geo = new THREE.PlaneGeometry(0.34, 1.5);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0x14141a, transparent: true, opacity: 0.5, depthWrite: false }), capacity);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const m = new THREE.Matrix4();
    m.makeTranslation(0, -50, 0);
    for (let i = 0; i < capacity; i++) this.mesh.setMatrixAt(i, m);
    scene.add(this.mesh);
  }

  drop(position, yaw) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
    m.compose(new THREE.Vector3(position.x, position.y + 0.1, position.z), q, new THREE.Vector3(1, 1, 1));
    this.mesh.setMatrixAt(this.head, m);
    this.head = (this.head + 1) % this.capacity;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// Confetti burst for the podium ceremony.
export function burstConfetti(pool, origin, count = 160) {
  const palette = [0xff8c42, 0xffd166, 0x06d6a0, 0x4cc9f0, 0xef476f, 0x9b5de5];
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 2 + Math.random() * 7;
    pool.emit(
      origin.x, origin.y + 6 + Math.random() * 3, origin.z,
      Math.cos(a) * r, 3 + Math.random() * 6, Math.sin(a) * r,
      2.4 + Math.random() * 1.6, palette[i % palette.length],
    );
  }
}
