// Hai người chơi: thân thể dựng từ public/people (xem tools/people.mjs), cử động hoàn toàn bằng công thức.
import * as THREE from 'three';
import { DESK, HAND } from './config.js';
import { DIRS, FINGERS } from './hand.js';
import { paint } from './paint.js';

const V = THREE.Vector3;
const Q = THREE.Quaternion;
const X = new V(1, 0, 0);
const Y = new V(0, 1, 0);
const clamp = THREE.MathUtils.clamp;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-dt * k));

// Nhân vật nhìn về +z trong hệ riêng; tay phải nằm phía -x.
const LOOK = {
  w: {
    scale: 1.52, hand: 1.2, seat: [0, -5.4, -11.1],
    tint: { body: 0xffe4d2, cloth: 0xf3dcae, hair: 0x8c3a4e, brow: 0x3a1c26, lash: 0x1a0d14 },
  },
  b: {
    scale: 1.42, hand: 1.08, seat: [0, -6.0, -11.0],
    tint: { body: 0xf2e4e0, cloth: 0x7a5a9c, hair: 0xb4c6d8, brow: 0x6f7884, lash: 0x1a1220 },
  },
};

const frame = (a, h) => { // hệ trục từ hướng xương và trục gập
  const z = new V().crossVectors(a, h).normalize();
  const y = new V().crossVectors(z, a).normalize();
  return new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(a.clone().normalize(), y, z));
};

async function read(id) {
  const base = `people/${id}`;
  const [info, bin] = await Promise.all([fetch(`${base}.json`).then((r) => r.json()), fetch(`${base}.bin`).then((r) => r.arrayBuffer())]);
  const loader = new THREE.TextureLoader();
  const tex = Object.fromEntries(await Promise.all(Object.keys(info.meshes).map(async (k) => {
    const t = await loader.loadAsync(`${base}-${k}.webp`);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return [k, t];
  })));
  return { ...info, bin, tex };
}

export class Person {
  static async load(id, scene) { return new Person(id, scene, await read(id)); }

  constructor(id, scene, { names, bones, meshes, bin, tex }) {
    this.id = id;
    this.look = LOOK[id];
    this.yaw = new Q().setFromAxisAngle(Y, id === 'w' ? Math.PI : 0);
    this.rest = Object.fromEntries(names.map((n) => [n, { head: new V(...bones[n].head), tail: new V(...bones[n].tail) }]));
    this.M = Object.fromEntries(names.map((n) => [n, new THREE.Matrix4()]));
    const list = names.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; });
    names.forEach((n, i) => { list[i].matrixWorld = this.M[n]; });
    this.skeleton = new THREE.Skeleton(list, names.map(() => new THREE.Matrix4()));
    this.group = new THREE.Group();
    scene.add(this.group);
    this.meshes = {};
    for (const [k, m] of Object.entries(meshes)) this.meshes[k] = this.build(k, m, bin, tex[k], names);
    this.restFrames();
    this.mood = { blink: 0, smile: 0, frown: 0, shock: 0, talk: 0 };
    this.voice = 0; // đang nói to cỡ nào, 0..1
    this.want = { smile: 0, frown: 0, shock: 0 };
    this.lean = 0;
    this.twist = 0;
    this.rise = 0;
    this.gaze = new V(0, 0, 0);
    this.nextBlink = 1 + Math.random() * 3;
    this.time = Math.random() * 10;
    this.chin = 0;
    this.kick = 0;
  }

  build(name, m, bin, map, names) {
    const g = new THREE.BufferGeometry();
    const at = (T, [o, n]) => new T(bin, o, n);
    g.setAttribute('position', new THREE.BufferAttribute(at(Float32Array, m.position), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(at(Int8Array, m.normal), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(at(Float32Array, m.uv), 2));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(at(Uint8Array, m.skinIndex), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(at(Float32Array, m.skinWeight), 4));
    g.setIndex(new THREE.BufferAttribute(at(Uint16Array, m.index), 1));
    const keys = Object.keys(m.morph);
    if (keys.length) {
      g.morphTargetsRelative = true;
      g.morphAttributes.position = keys.map((k) => {
        const [max, o, n] = m.morph[k];
        return new THREE.BufferAttribute(Float32Array.from(new Int16Array(bin, o, n), (v) => (v / 32767) * max), 3);
      });
    }
    // Tách riêng cánh tay phải: máy quay ở góc nhìn thứ nhất chỉ được thấy tay, không thấy mặt mình.
    const si = g.attributes.skinIndex;
    const sw = g.attributes.skinWeight;
    const isArm = names.map((n) => /^(arm|fore|hand|f\d).*\.R$/.test(n));
    const arm = new Float32Array(si.count);
    for (let i = 0; i < si.count; i++) for (let k = 0; k < 4; k++) if (isArm[si.getComponent(i, k)]) arm[i] += sw.getComponent(i, k);
    const idx = g.index.array;
    const A = [];
    const B = [];
    for (let i = 0; i < idx.length; i += 3) {
      const t = [idx[i], idx[i + 1], idx[i + 2]];
      (t.every((v) => arm[v] > 0.5) ? A : B).push(...t);
    }
    g.setIndex([...A, ...B]);
    const soft = name === 'hair' || name === 'brow' || name === 'lash';
    const mat = paint({
      map, color: this.look.tint[name] ?? 0xffffff, side: name === 'body' || name === 'eyes' ? THREE.FrontSide : THREE.DoubleSide,
      alphaTest: soft ? (name === 'hair' ? 0.35 : 0.25) : name === 'eyes' ? 0.5 : 0, // mắt có lớp giác mạc trong suốt bọc ngoài
      brush: { body: 0.34, cloth: 0.7, hair: 0.6, eyes: 0.05 }[name] ?? 0, scale: name === 'cloth' ? 0.5 : 0.8,
      emissive: name === 'body' ? 0x2a1512 : 0, rim: { eyes: 0, brow: 0, lash: 0, hair: 0.9 }[name] ?? 1, gloss: { eyes: 0.8, hair: 0.25 }[name] ?? 0.06,
    });
    const mesh = new THREE.SkinnedMesh(g, mat);
    mesh.frustumCulled = false;
    mesh.castShadow = name === 'body' || name === 'cloth' || name === 'hair';
    mesh.receiveShadow = name !== 'lash' && name !== 'eyes';
    mesh.bind(this.skeleton, new THREE.Matrix4());
    mesh.userData = { arm: A.length, all: A.length + B.length, keys };
    this.group.add(mesh);
    return mesh;
  }

  // own: đây là chính mình, chỉ vẽ cánh tay phải.
  setOwn(own) {
    for (const m of Object.values(this.meshes)) {
      m.geometry.setDrawRange(0, own ? m.userData.arm : Infinity);
      m.visible = !own || m.userData.arm > 0;
      // Tay mình phải nhìn xuyên được, kẻo che mất quân đang cầm.
      m.material.alphaToCoverage = own;
      m.material.opacity = 1;
      m.material.needsUpdate = true;
    }
    this.own = own;
  }

  fade(a) { for (const m of Object.values(this.meshes)) m.material.opacity = a; }

  restFrames() {
    const r = this.rest;
    this.fr = {};
    for (const s of ['.L', '.R']) {
      const u = r[`fore1${s}`].head.clone().sub(r[`arm${s}`].head);
      const f = r[`hand${s}`].head.clone().sub(r[`fore1${s}`].head);
      const hinge = new V().crossVectors(u, f).normalize();
      const F = r[`f31${s}`].head.clone().sub(r[`hand${s}`].head).normalize();
      const row = r[`f51${s}`].head.clone().sub(r[`f21${s}`].head);
      const N = new V().crossVectors(F, row).normalize();
      if (N.dot(r[`f33${s}`].tail.clone().sub(r[`f31${s}`].head)) < 0) N.negate(); // hướng lòng bàn tay
      this.fr[s] = {
        upper: u.length(), lower: f.length(), armQ: frame(u, hinge).invert(), foreQ: frame(f, hinge).invert(),
        u: u.normalize(), f: f.normalize(), handQ: frame(F, N).invert(),
        fingers: [1, 2, 3, 4, 5].map((n) => {
          const b = [1, 2, 3].map((k) => r[`f${n}${k}${s}`]);
          const d = b.map((x) => x.tail.clone().sub(x.head));
          // Trục gập của ngón: vuông góc với mặt phẳng chứa cả ba đốt.
          const ax = n === 1 ? new V().crossVectors(d[0], d[2]) : new V().crossVectors(N, d[1]).negate();
          return { len: d.map((x) => x.length()), q: d.map((x) => frame(x.clone().normalize(), ax.clone().normalize()).invert()), d };
        }),
      };
    }
  }

  set(name, pos, rot, scale = this.look.scale, dir = null, k = 1) {
    const r = this.rest[name].head;
    const m = new THREE.Matrix4().compose(pos, rot, new V(scale, scale, scale));
    if (dir && Math.abs(k - 1) > 1e-3) { // kéo giãn dọc xương khi với xa
      const e = k - 1;
      m.multiply(new THREE.Matrix4().set(
        1 + e * dir.x * dir.x, e * dir.x * dir.y, e * dir.x * dir.z, 0,
        e * dir.y * dir.x, 1 + e * dir.y * dir.y, e * dir.y * dir.z, 0,
        e * dir.z * dir.x, e * dir.z * dir.y, 1 + e * dir.z * dir.z, 0, 0, 0, 0, 1));
    }
    this.M[name].copy(m).multiply(new THREE.Matrix4().makeTranslation(-r.x, -r.y, -r.z));
  }
  from(parent, name) { return this.rest[name].head.clone().applyMatrix4(this.M[parent]); }
  local(x, y, z) { return new V(x, y, z).applyQuaternion(this.yaw); }

  // s: tư thế tay vật lý (Hand.snapshot) hoặc null khi tay nghỉ.
  // rest 0..1: chưa tới lượt và không động tay thì bàn tay hạ xuống nghỉ cạnh bàn cờ.
  pose(s, gaze, dt, rest = 0) {
    this.time += dt;
    this.easy = damp(this.easy ?? 0, rest, 4.5, dt);
    if (s && this.easy > 0.001) {
      const to = this.local(-2.9, HAND.reach + 0.16 + DESK.y, -6.35);
      const d = [0, 1, 2].map((i) => (to.getComponent(i) - s[i]) * this.easy);
      s = [...s];
      for (const o of [0, 7, 15, 23]) for (let i = 0; i < 3; i++) s[o + i] += d[i];
    }
    const t = this.time;
    const L = this.look;
    const inv = this.yaw.clone().invert();
    const reach = s ? new V(s[0], 0, s[2]).applyQuaternion(inv) : new V(-1.5, 0, -6);

    // --- Thân: rướn theo tay, thở nhẹ, giật lại khi có chuyện ---
    // Với xa thì nhổm người dậy chứ không gục mặt xuống bàn cờ; tay của mình thì thân bị khuất, cứ rướn hết.
    const far = clamp((reach.z + 5) / 9, 0, 1);
    this.lean = damp(this.lean, 0.1 + far * (this.own ? 0.62 : 0.36), 5, dt);
    this.rise = damp(this.rise, this.own ? 0 : far, 5, dt);
    this.twist = damp(this.twist, clamp(-reach.x * 0.03, -0.25, 0.25) + far * 0.22, 5, dt);
    this.kick = damp(this.kick, 0, 3.5, dt);
    const breath = Math.sin(t * 1.3) * 0.012;
    const rot = (p, y, r = 0) => new Q().setFromEuler(new THREE.Euler(p, y, r, 'YXZ'));
    const lean = this.lean - this.kick * 0.18;
    const qH = this.yaw.clone().multiply(rot(lean * 0.4, this.twist * 0.2));
    // Tay của chính mình vươn ra từ mép dưới màn hình, lùi vai lại cho đỡ che bàn cờ.
    const [sx, sy, sz] = L.seat;
    this.set('hips', this.own ? this.local(sx - 2.4, sy - 1.2, sz - 3.2) : this.local(sx, sy + this.rise * 2.1, sz + this.rise * 0.4), qH);
    const qB = qH.clone().multiply(rot(lean * 0.4, this.twist * 0.3));
    this.set('belly', this.from('hips', 'belly'), qB);
    const qC = qB.clone().multiply(rot(lean * 0.45 + breath, this.twist * 0.5, Math.sin(t * 0.6) * 0.01));
    this.set('chest', this.from('belly', 'chest'), qC, L.scale * (1 + breath * 0.5));

    // --- Đầu và mắt nhìn theo chỗ đáng nhìn ---
    this.gaze.lerp(gaze, 1 - Math.exp(-dt * 7));
    const neck = this.from('chest', 'neck');
    const eyeAt = neck.clone().add(this.local(0, 2.2 * L.scale * 0.5, 1));
    const aim = this.gaze.clone().sub(eyeAt).applyQuaternion(inv).normalize();
    const yaw = clamp(Math.atan2(aim.x, aim.z), -0.7, 0.7);
    const pitch = clamp(-Math.asin(aim.y), -0.4, 0.95);
    const sway = Math.sin(t * 0.7) * 0.02;
    const qHead = this.yaw.clone().multiply(rot(pitch * 0.42 - this.kick * 0.12, yaw * 0.65, sway + yaw * 0.08));
    const qN = qC.clone().slerp(qHead, 0.5);
    this.set('neck', neck, qN);
    this.set('head', this.from('neck', 'head'), qHead);
    this.headAt = this.from('neck', 'head').add(new V(0, 1.2, 0).applyQuaternion(qHead));
    for (const e of ['.L', '.R']) {
      const p = this.from('head', `eye${e}`);
      const d = this.gaze.clone().sub(p).applyQuaternion(qHead.clone().invert()).normalize();
      this.set(`eye${e}`, p, qHead.clone().multiply(rot(clamp(-Math.asin(d.y), -0.35, 0.4), clamp(Math.atan2(d.x, d.z), -0.5, 0.5))));
    }

    // --- Tay ---
    const raise = clamp(far * 0.16, 0, 0.2);
    const tilt = (side) => qC.clone().multiply(rot(0, side === '.R' ? raise : -0.04, 0));
    this.set('clav.R', this.from('chest', 'clav.R'), tilt('.R'));
    this.set('clav.L', this.from('chest', 'clav.L'), tilt('.L'));
    if (s) this.grip(s);
    else this.idle('.R', this.local(-2.5, DESK.y + 0.42, -6.9), 0.75);
    this.restLeft(dt, qHead);

    // --- Mặt ---
    this.nextBlink -= dt;
    if (this.nextBlink < -0.16) this.nextBlink = 1.4 + Math.random() * 4;
    const down = clamp((pitch - 0.5) * 0.4, 0, 0.18); // nhìn xuống thì mi mắt sụp theo
    this.mood.blink = Math.max(down, this.nextBlink < 0 ? Math.sin((-this.nextBlink / 0.16) * Math.PI) : 0);
    for (const k of ['smile', 'frown', 'shock']) this.mood[k] = damp(this.mood[k], this.want[k], 6, dt);
    this.mood.talk = damp(this.mood.talk, this.voice, 22, dt);
    for (const m of Object.values(this.meshes)) m.userData.keys.forEach((k, i) => { m.morphTargetInfluences[i] = this.mood[k]; });
  }

  // Đặt cẳng tay và bắp tay cho cổ tay tới đúng chỗ.
  arm(s, W, qHand, pole) {
    const f = this.fr[s];
    const U = this.look.scale;
    const S = this.from(`clav${s}`, `arm${s}`);
    const d = W.clone().sub(S);
    const full = (f.upper + f.lower) * U * 0.985;
    const k = Math.max(1, d.length() / full);
    const a = f.upper * U * k;
    const b = f.lower * U * k;
    const l = Math.max(d.length(), Math.abs(a - b) + 0.01);
    const e = d.normalize();
    const p = pole.clone().addScaledVector(e, -pole.dot(e)).normalize();
    const ca = clamp((a * a + l * l - b * b) / (2 * a * l), -1, 1);
    const E = S.clone().addScaledVector(e, a * ca).addScaledVector(p, a * Math.sqrt(1 - ca * ca));
    const u = E.clone().sub(S).normalize();
    const v = W.clone().sub(E).normalize();
    const h = new V().crossVectors(u, v).normalize();
    const qA = frame(u, h).multiply(f.armQ);
    const qF = frame(v, h).multiply(f.foreQ);
    // Cẳng tay xoay dần theo cổ tay để da không bị vặn.
    const dq = qHand.clone().multiply(qF.clone().invert());
    let tw = 2 * Math.atan2(new V(dq.x, dq.y, dq.z).dot(v), dq.w);
    if (tw > Math.PI) tw -= 2 * Math.PI;
    if (tw < -Math.PI) tw += 2 * Math.PI;
    tw = clamp(tw, -2.4, 2.4);
    const spin = (x) => new Q().setFromAxisAngle(v, tw * x);
    this.set(`arm${s}`, S, qA, U, f.u, k);
    this.set(`fore1${s}`, E, spin(0.2).multiply(qF), U, f.f, k);
    this.set(`fore2${s}`, this.from(`fore1${s}`, `fore2${s}`), spin(0.65).multiply(qF), U, f.f, k);
  }

  // Gập ngón n sao cho đầu ngón chạm đúng T, mu ngón hướng về phía bulge.
  finger(s, n, T, bulge, hs) {
    const f = this.fr[s].fingers[n - 1];
    const O = this.from(`hand${s}`, `f${n}1${s}`);
    const e = T.clone().sub(O);
    const want = e.length();
    e.normalize();
    let [a, b, c] = f.len.map((x) => x * hs);
    const k = Math.max(1, want / ((a + b + c) * 0.995));
    [a, b, c] = [a * k, b * k, c * k];
    let lo = 0;
    let hi = 2;
    const tip = (th) => {
      const x = a + b * Math.cos(th) + c * Math.cos(th * 1.6);
      const y = -b * Math.sin(th) - c * Math.sin(th * 1.6);
      return [x, y];
    };
    for (let i = 0; i < 18; i++) { const th = (lo + hi) / 2; if (Math.hypot(...tip(th)) > want) lo = th; else hi = th; }
    const [x, y] = tip(lo);
    const base = -Math.atan2(y, x);
    const out = bulge.clone().addScaledVector(e, -bulge.dot(e)).normalize();
    this.chain(s, n, e, out, [base, base - lo, base - lo * 1.6], hs, k);
  }

  chain(s, n, e, out, angles, hs, k = 1) {
    const f = this.fr[s].fingers[n - 1];
    const hinge = new V().crossVectors(e, out).negate().normalize();
    let p = this.from(`hand${s}`, `f${n}1${s}`);
    angles.forEach((a, i) => {
      const d = e.clone().multiplyScalar(Math.cos(a)).addScaledVector(out, Math.sin(a));
      this.set(`f${n}${i + 1}${s}`, p, frame(d, hinge).multiply(f.q[i]), hs, f.d[i].clone().normalize(), k);
      p = p.clone().addScaledVector(d, f.len[i] * hs * k);
    });
  }

  grip(s) {
    const hs = this.look.scale * this.look.hand;
    const pp = new V(s[0], s[1], s[2]);
    const pq = new Q(s[3], s[4], s[5], s[6]).normalize();
    const tips = FINGERS.map((name, i) => {
      const o = 7 + i * 8;
      const q = new Q(s[o + 3], s[o + 4], s[o + 5], s[o + 6]).normalize();
      return new V(s[o], s[o + 1], s[o + 2]).addScaledVector(Y.clone().applyQuaternion(q), -HAND.bone2 / 2 - 0.05);
    });
    // Bàn tay úp, các khớp ngón cao hơn vật cầm, cổ tay ở phía người chơi.
    const F = new V(-0.3, -0.36, -0.88).normalize().applyQuaternion(pq);
    const N = new V(0.12, -0.92, 0.36).normalize().applyQuaternion(pq);
    N.addScaledVector(F, -N.dot(F)).normalize();
    const qHand = frame(F, N).multiply(this.fr['.R'].handQ);
    const r = this.rest;
    const mid = r['f21.R'].head.clone().lerp(r['f31.R'].head, 0.6).sub(r['hand.R'].head).multiplyScalar(hs).applyQuaternion(qHand);
    const knuckles = new V(0.2, -HAND.reach + 1.18, -0.02).applyQuaternion(pq).add(pp);
    const W = knuckles.sub(mid);
    this.set('hand.R', W, qHand, hs);
    this.arm('.R', W, qHand, this.own ? this.local(-0.35, -0.8, -0.5) : this.local(-0.75, -0.7 + this.rise * 1.1, -0.25));
    const back = N.clone().negate();
    const way = (i) => DIRS[i].clone().applyQuaternion(pq);
    this.finger('.R', 1, tips[0], way(0).add(F.clone().multiplyScalar(-0.2)), hs);
    this.finger('.R', 2, tips[1], way(1).multiplyScalar(0.8).add(back), hs);
    this.finger('.R', 3, tips[2], way(2).multiplyScalar(0.8).add(back), hs);
    const curl = clamp(1 - (s[7 + 16 + 7] ?? 0) * 0.15, 0, 1);
    for (const [n, a] of [[4, 0.62], [5, 0.5]]) {
      const side = new V().crossVectors(F, N).normalize();
      const e = F.clone().addScaledVector(side, n === 5 ? 0.22 : 0.08).normalize();
      this.chain('.R', n, e, back, [-a * curl, -a - 1.05, -a - 1.75], hs);
    }
  }

  // Bàn tay để yên trên mặt bàn.
  idle(s, W, yaw, pitch = 0.1) {
    const hs = this.look.scale * this.look.hand;
    const m = s === '.L' ? 1 : -1;
    const F = this.local(-m * Math.sin(yaw), -pitch, Math.cos(yaw)).normalize();
    const N = this.local(0, -1, 0.1);
    N.addScaledVector(F, -N.dot(F)).normalize();
    const q = frame(F, N).multiply(this.fr[s].handQ);
    this.set(`hand${s}`, W, q, hs);
    this.arm(s, W, q, this.local(m * 0.9, -0.55, -0.5));
    this.relax(s, F, N, hs);
  }

  relax(s, F, N, hs) {
    const back = N.clone().negate();
    const side = new V().crossVectors(F, N).normalize().multiplyScalar(s === '.R' ? 1 : -1);
    const tap = Math.max(0, Math.sin(this.time * 2.2)) * 0.06;
    for (let n = 2; n <= 5; n++) {
      const e = F.clone().addScaledVector(side, (n - 3) * 0.12).normalize();
      this.chain(s, n, e, back, [-0.12 + (n === 2 ? tap : 0), -0.5 - n * 0.04, -0.85 - n * 0.04], hs);
    }
    const e = F.clone().multiplyScalar(0.8).addScaledVector(side, -0.62).addScaledVector(N, 0.2).normalize();
    this.chain(s, 1, e, side.clone().multiplyScalar(-1).addScaledVector(back, 0.6).addScaledVector(e, 0).normalize(), [0.1, -0.12, -0.35], hs);
  }

  restLeft() {
    this.idle('.L', this.local(2.3, DESK.y + 0.36, -6.9), 1.0);
  }
}
