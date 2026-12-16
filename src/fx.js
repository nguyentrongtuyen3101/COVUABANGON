// Hiệu ứng 2D vẽ tay đặt trong cảnh 3D, chạy 12 hình mỗi giây như phim vẽ.
import * as THREE from 'three';

const V = THREE.Vector3;
const FPS = 12;
const N = 8;      // số khung mỗi hiệu ứng
const S = 160;    // cỡ mỗi khung
const rnd = (a, b) => a + Math.random() * (b - a);

const KINDS = {
  // Vòng bụi loang trên mặt bàn
  ring(g, k) {
    const r = 14 + 56 * (1 - (1 - k) ** 2);
    const w = 17 * (1 - k) + 1.5;
    for (let i = 0; i < 22; i++) {
      if (Math.random() < k * 0.6) continue;
      const a = (i / 22) * Math.PI * 2 + rnd(-0.1, 0.1);
      const l = rnd(0.1, 0.34) * (1 - k * 0.5);
      g.lineWidth = w * rnd(0.4, 1.1);
      g.beginPath(); g.arc(0, 0, r + rnd(-5, 5), a, a + l); g.stroke();
    }
  },
  // Chùm gai nhọn khi ăn quân
  burst(g, k) {
    const n = 15;
    const R0 = 6 + 46 * k;
    const R1 = 26 + 50 * Math.sqrt(k);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd(-0.13, 0.13);
      const r1 = R1 * rnd(0.6, 1.05);
      const r0 = Math.min(R0, r1 - 4);
      const w = rnd(0.07, 0.2) * (1 - k * 0.8);
      g.beginPath();
      g.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
      g.lineTo(Math.cos(a - w) * r0, Math.sin(a - w) * r0);
      g.lineTo(Math.cos(a + w) * r0, Math.sin(a + w) * r0);
      g.fill();
    }
    if (k < 0.3) { g.beginPath(); for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; const r = 30 * (1 - k * 2) * rnd(0.6, 1.1); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); }
  },
  // Cuộn khói tan dần
  smoke(g, k) {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.283 + i;
      const d = 12 + 30 * k + (i % 3) * 6;
      const r = (17 - (i % 3) * 3) * (1 - k) + 4;
      const x = Math.cos(a) * d;
      const y = Math.sin(a) * d * 0.7 - 20 * k;
      g.lineWidth = 6 * (1 - k) + 1.5;
      g.beginPath(); g.arc(x, y, r, a + k * 2, a + k * 2 + 4.6 * (1 - k * 0.6)); g.stroke();
      if (k < 0.5) { g.globalAlpha = 0.4; g.beginPath(); g.arc(x, y, r * 0.8, 0, 7); g.fill(); g.globalAlpha = 1; }
    }
  },
  // Tia sét nguệch ngoạc quanh vua bị chiếu
  bolt(g) {
    for (let j = 0; j < 3; j++) {
      g.lineWidth = rnd(2, 5);
      g.beginPath();
      const a0 = rnd(0, 6.28);
      for (let i = 0; i < 9; i++) {
        const a = a0 + i * 0.26;
        const r = 50 + (i % 2 ? 11 : -9) + rnd(-7, 7);
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.9);
      }
      g.stroke();
    }
  },
  // Chớp hình thoi lúc bấm đồng hồ
  flash(g, k) {
    const r = 70 * Math.sin(Math.PI * Math.min(1, k * 0.8 + 0.2));
    for (const [w, h] of [[r, r * 0.1], [r * 0.08, r], [r * 0.3, r * 0.3]]) {
      g.beginPath(); g.moveTo(-w, 0); g.lineTo(0, -h); g.lineTo(w, 0); g.lineTo(0, h); g.fill();
    }
  },
};

function atlas() {
  const names = Object.keys(KINDS);
  const c = document.createElement('canvas');
  c.width = S * N;
  c.height = S * names.length;
  const g = c.getContext('2d');
  g.lineCap = 'round';
  g.lineJoin = 'round';
  names.forEach((n, row) => {
    for (let f = 0; f < N; f++) {
      g.save();
      g.beginPath(); g.rect(f * S, row * S, S, S); g.clip();
      g.translate((f + 0.5) * S, (row + 0.5) * S);
      g.strokeStyle = g.fillStyle = '#fff';
      KINDS[n](g, f / (N - 1));
      g.restore();
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return { t, rows: Object.fromEntries(names.map((n, i) => [n, i])), count: names.length };
}

export class Fx {
  constructor(scene) {
    this.scene = scene;
    this.sheet = atlas();
    this.live = [];
    this.plane = new THREE.PlaneGeometry(1, 1);
    // Tia lửa: mảnh thoi bay theo quỹ đạo, vẽ chung một lượt.
    this.max = 140;
    this.bits = [];
    this.shards = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.06, 0), new THREE.MeshBasicMaterial(), this.max);
    this.shards.count = 0;
    this.shards.frustumCulled = false;
    scene.add(this.shards);
  }

  // Một hình phẳng chạy hết các khung rồi biến mất. flat: nằm trên mặt bàn.
  play(kind, pos, { color = 0xffffff, size = 2, flat = false, time = 0.6, add = true, loop = false } = {}) {
    const m = new THREE.Mesh(this.plane, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: !loop, side: THREE.DoubleSide, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { t: { value: this.sheet.t }, f: { value: 0 }, row: { value: this.sheet.rows[kind] }, color: { value: new THREE.Color(color) }, a: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform float f, row, a; uniform vec3 color;
        void main(){ vec2 u = vec2((vUv.x + f) / ${N}., 1. - (row + 1. - vUv.y) / ${this.sheet.count}.);
          float m = texture2D(t, u).a; float core = smoothstep(.55, 1., m);
          gl_FragColor = vec4(mix(color, vec3(1.), core * .35) * ${add ? 'm * a * 1.5' : '1.'}, m * a); }`,
    }));
    m.position.copy(pos);
    m.scale.setScalar(size);
    if (flat) m.rotation.set(-Math.PI / 2, 0, rnd(0, 6));
    m.renderOrder = 5;
    this.scene.add(m);
    const fx = { m, age: 0, time, flat, loop, spin: rnd(0, 6) };
    this.live.push(fx);
    return fx;
  }
  stop(fx) { if (fx) fx.loop = fx.dead = true; }

  spray(pos, n, colors, power = 3) {
    for (let i = 0; i < n && this.bits.length < this.max; i++) {
      const a = rnd(0, 6.283);
      const s = power * rnd(0.3, 1);
      this.bits.push({
        p: pos.clone(), v: new V(Math.cos(a) * s, power * rnd(0.5, 1.3), Math.sin(a) * s), age: 0, life: rnd(0.4, 0.95),
        c: new THREE.Color(colors[i % colors.length]), k: rnd(0.5, 1.5),
      });
    }
  }

  // Vệt cọ quét từ ô đi tới ô đến.
  sweep(from, to, color) {
    const d = to.clone().sub(from);
    const len = d.length();
    const g = new THREE.PlaneGeometry(len + 0.7, 0.62).rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { k: { value: 0 }, a: { value: 1 }, color: { value: new THREE.Color(color) }, len: { value: len } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vUv; uniform float k, a, len; uniform vec3 color;
        float h(float n){ return fract(sin(n * 91.7) * 4375.5); }
        void main(){ float b = floor(vUv.y * 22.); float e = h(b + 3.) * .16;
          float y = abs(vUv.y - .5) * 2.; float body = smoothstep(1., .75, y + .22 * sin(vUv.x * 9. + b) * .5);
          float on = step(vUv.x, k * 1.25 - e) * step(h(b) * .12, vUv.x);
          float dry = step(.22 + .5 * vUv.x * vUv.x, h(b * 7. + floor(vUv.x * len * 5.)) + .42);
          gl_FragColor = vec4(color, body * on * dry * a * .55); }`,
    }));
    m.position.copy(from).lerp(to, 0.5).setY(0.012);
    m.rotation.y = -Math.atan2(d.z, d.x);
    this.scene.add(m);
    this.live.push({ m, age: 0, time: 1.5, sweep: true });
  }

  tick(dt, camera) {
    for (const fx of this.live) {
      fx.age += dt;
      const u = fx.m.material.uniforms;
      if (fx.sweep) {
        u.k.value = Math.min(1, fx.age / 0.22);
        u.a.value = 1 - Math.max(0, (fx.age - 0.5) / (fx.time - 0.5));
      } else {
        const k = fx.age / fx.time;
        u.f.value = fx.loop ? Math.floor(fx.age * FPS) % N : Math.min(N - 1, Math.floor(k * N));
        if (!fx.flat) { fx.m.quaternion.copy(camera.quaternion); fx.m.rotateZ(fx.loop ? Math.floor(fx.age * FPS) * 1.7 : fx.spin); }
      }
      if (fx.dead || (!fx.loop && fx.age > fx.time)) { fx.gone = true; this.scene.remove(fx.m); fx.m.material.dispose(); if (fx.sweep) fx.m.geometry.dispose(); }
    }
    this.live = this.live.filter((f) => !f.gone);

    const M = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    this.bits = this.bits.filter((b) => (b.age += dt) < b.life);
    this.bits.forEach((b, i) => {
      b.v.y -= 9 * dt;
      b.p.addScaledVector(b.v, dt);
      if (b.p.y < 0.04) { b.p.y = 0.04; b.v.y *= -0.4; b.v.x *= 0.6; b.v.z *= 0.6; }
      const l = b.v.length();
      q.setFromUnitVectors(new V(0, 1, 0), b.v.clone().normalize());
      const s = b.k * (1 - b.age / b.life);
      M.compose(b.p, q, new V(s, s * (1 + l * 0.35), s));
      this.shards.setMatrixAt(i, M);
      this.shards.setColorAt(i, b.c);
    });
    this.shards.count = this.bits.length;
    this.shards.instanceMatrix.needsUpdate = true;
    if (this.shards.instanceColor) this.shards.instanceColor.needsUpdate = true;
  }
}
