import * as THREE from 'three';
import { CLOCK, HAND } from './config.js';
import { squarePos } from './game.js';
import { paint } from './paint.js';
import { Person } from './people.js';
import { Room } from './room.js';
import { Post } from './post.js';
import { Fx } from './fx.js';

const V = THREE.Vector3;
export const TEAM = { w: 0xffb547, b: 0x2fe3cf };
const BODY = { w: 0xf7e6c6, b: 0x3a2b58 };
const TRIM = { w: 0xe0a043, b: 0x1fa99b };

// Góc máy, tính cho người cầm trắng. 'lean': chồm lên bàn để đi quân; 'sit': ngả ra nhìn đối thủ.
const SHOTS = {
  lean: { pos: [0, 9, 9.8], look: [0, 0.25, -2.6], fov: 52 },
  sit: { pos: [0, 7.5, 10.4], look: [0, 1.25, -1.6], fov: 51 },
  top: { pos: [0, 13.6, 1.4], look: [0, 0, 0], fov: 40 },
};
// Điện thoại: góc cúi (độ) cho phép ở mỗi kiểu nhìn; khoảng cách tự tính để bàn cờ lấp kín chỗ trống giữa các nút.
const TILT = { lean: [36, 56], sit: [28, 36], top: [78, 82] };
const LEAN_TALL = [50, 62]; // cầm dọc: nhìn từ cao xuống để hai hàng quân không che nhau
const EDGE = [-4.75, 4.75].flatMap((x) => [[x, -0.4, 4.75], [x, 0, 4.75], [x, 0, -4.75], [x * 0.85, 1.2, -3.5]]).map((p) => new THREE.Vector3(...p));
const CYCLE = ['auto', 'lean', 'sit', 'top'];

// Biên dạng tiện gỗ [bán kính, cao]; khớp với khối va chạm trong config.js.
const TURNED = {
  p: [[0.29, 0], [0.29, 0.07], [0.25, 0.13], [0.17, 0.18], [0.13, 0.4], [0.12, 0.5], [0.17, 0.52], [0.16, 0.56]],
  r: [[0.32, 0], [0.32, 0.08], [0.28, 0.15], [0.21, 0.2], [0.18, 0.6], [0.18, 0.7], [0.25, 0.74], [0.25, 0.97], [0.17, 0.97], [0.17, 0.88], [0, 0.88]],
  n: [[0.32, 0], [0.32, 0.08], [0.28, 0.15], [0.2, 0.2], [0.17, 0.44], [0.2, 0.48], [0.17, 0.53], [0, 0.53]],
  b: [[0.32, 0], [0.32, 0.08], [0.28, 0.15], [0.19, 0.21], [0.13, 0.6], [0.13, 0.74], [0.2, 0.77], [0.15, 0.82], [0.19, 0.95], [0.15, 1.07], [0.06, 1.16], [0, 1.17]],
  q: [[0.34, 0], [0.34, 0.09], [0.29, 0.16], [0.21, 0.23], [0.14, 0.75], [0.14, 0.94], [0.22, 0.98], [0.16, 1.03], [0.27, 1.32], [0.18, 1.29], [0, 1.33]],
  k: [[0.35, 0], [0.35, 0.09], [0.3, 0.16], [0.22, 0.23], [0.15, 0.8], [0.15, 1.02], [0.24, 1.06], [0.17, 1.11], [0.26, 1.33], [0.2, 1.37], [0, 1.39]],
};
// Vành kim loại: [bán kính, cao, độ dày]
const RINGS = {
  p: [[0.285, 0.045, 0.022], [0.155, 0.52, 0.028]],
  r: [[0.315, 0.05, 0.024], [0.245, 0.8, 0.022]],
  n: [[0.315, 0.05, 0.024], [0.185, 0.48, 0.026]],
  b: [[0.315, 0.05, 0.024], [0.18, 0.77, 0.028]],
  q: [[0.335, 0.055, 0.026], [0.2, 0.98, 0.028], [0.255, 1.3, 0.024]],
  k: [[0.345, 0.055, 0.026], [0.22, 1.06, 0.03], [0.25, 1.33, 0.024]],
};

export class View {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.phone = matchMedia('(pointer: coarse)').matches;
    this.quality = 1;
    this.floor = this.phone ? 0.7 : 0.5; // thấp hơn nữa thì quân cờ vỡ hạt
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0913);
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.5, 70);
    this.post = new Post(this.renderer, this.phone);
    this.fx = new Fx(this.scene);
    this.time = 0;
    this.view = 'auto';
    this.side = 1;
    this.shake = 0;
    this.hit = 0;
    this.alarm = 0;
    this.warm = 0;
    this.lead = new V();
    this.eye = { pos: new V(13, 6, 9), look: new V(0, 2.4, 0), fov: 46 };
    this.lobby = true;

    this.lights();
    this.room = new Room(this.scene, (...a) => this.add(...a));
    this.buildMarks();
    this.mats = Object.fromEntries(['w', 'b'].map((c) => [c, {
      body: paint({ color: BODY[c], gloss: 0.35, brush: 0.3, scale: 0.9, rim: c === 'b' ? 1.25 : 0.55, emissive: c === 'b' ? 0x1a1030 : 0x000000 }),
      trim: paint({ color: TRIM[c], gloss: 1.2, brush: 0.3, rim: 0.4, emissive: c === 'b' ? 0x0c4f49 : 0x3a2206 }),
    }]));
    this.geos = this.buildGeos();
    this.men = [];
    this.people = {};
    addEventListener('resize', () => this.resize());
    this.resize();
    this.ready = Promise.all(['w', 'b'].map(async (c) => { this.people[c] = await Person.load(c, this.scene); }));
  }

  lights() {
    this.scene.add(new THREE.HemisphereLight(0x9f92dc, 0x7a3f4a, 1.15));
    // Đèn treo gần như thẳng đứng để bóng quân cờ chỉ đúng ô sắp đặt xuống.
    const lamp = this.lamp = new THREE.DirectionalLight(0xffe2b8, 1.75);
    lamp.position.set(0.9, 14, 0.4);
    lamp.castShadow = true;
    const detail = this.phone ? 1024 : 2048;
    lamp.shadow.mapSize.set(detail, detail);
    Object.assign(lamp.shadow.camera, { left: -8, right: 8, top: 8.5, bottom: -8.5, near: 1, far: 22 });
    lamp.shadow.normalBias = 0.03;
    lamp.shadow.radius = 3;
    this.scene.add(lamp);
    // Đèn màu hắt từ hai thành phố, cộng ánh đèn phản từ mặt bàn lên mặt người.
    const cool = new THREE.DirectionalLight(0x39d8d0, 0.9);
    cool.position.set(-9, 6, -11);
    const warm = new THREE.DirectionalLight(0xff9a55, 0.9);
    warm.position.set(9, 6, 11);
    this.scene.add(cool, warm);
    this.bounce = ['w', 'b'].map((c) => {
      const p = new THREE.PointLight(0xffc296, 9, 14, 1.6);
      p.position.set(c === 'w' ? -2.4 : 2.4, 2.6, c === 'w' ? 1.6 : -1.6);
      this.scene.add(p);
      return p;
    });
  }

  add(geo, mat, parent = this.scene, shadow = true) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = shadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  buildMarks() {
    const flat = (geo, color, opacity, add = true) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.008;
      m.visible = false;
      this.scene.add(m);
      return m;
    };
    // Khung ô vẽ tay: bốn góc ngoặc, không che mặt gỗ.
    const s = new THREE.Shape();
    const h = 0.47;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.holes.push(new THREE.Path([[a * 0.3, b * 0.38], [a * 0.38, b * 0.3], [a * 0.38, b * 0.38]].map(([x, y]) => new THREE.Vector2(x, y))));
    s.moveTo(-h, -h); s.lineTo(h, -h); s.lineTo(h, h); s.lineTo(-h, h);
    const inner = new THREE.Path();
    inner.moveTo(-0.4, -0.385); inner.lineTo(-0.385, 0.4); inner.lineTo(0.4, 0.39); inner.lineTo(0.39, -0.4);
    s.holes = [inner];
    const box = new THREE.ShapeGeometry(s);
    this.lastMarks = [flat(box, 0xffb547, 0.35), flat(new THREE.PlaneGeometry(0.94, 0.94), 0xffb547, 0.28)];
    this.checkMark = flat(new THREE.PlaneGeometry(1, 1), 0xff1f5a, 0.7);
    this.aim = flat(new THREE.RingGeometry(0.38, 0.46, 6), 0xffffff, 0.95);
    // Ba chấm sáng ở đầu ngón tay, luôn nhìn thấy: trắng là chưa chạm, đỏ dần theo lực kẹp.
    this.tips = [0, 1, 2].map(() => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), new THREE.MeshBasicMaterial({ depthTest: false, transparent: true }));
      m.renderOrder = 9;
      m.visible = false;
      this.scene.add(m);
      return m;
    });
    this.dots = Array.from({ length: 28 }, () => flat(new THREE.CircleGeometry(0.15, 4), 0x35ffe4, 0.95));
  }

  buildGeos() {
    const out = {};
    for (const [t, pts] of Object.entries(TURNED)) {
      out[t] = {
        body: [new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 32)],
        trim: RINGS[t].map(([r, y, w]) => new THREE.TorusGeometry(r, w, 6, 32).rotateX(Math.PI / 2).translate(0, y, 0)),
      };
    }
    const ball = (r, y) => new THREE.SphereGeometry(r, 24, 16).translate(0, y, 0);
    out.p.body.push(ball(0.185, 0.67));
    out.b.trim.push(ball(0.065, 1.2));
    out.q.trim.push(ball(0.095, 1.38));
    for (let i = 0; i < 8; i++) out.q.trim.push(new THREE.ConeGeometry(0.04, 0.13, 5).translate(Math.cos(i * 0.785) * 0.235, 1.36, Math.sin(i * 0.785) * 0.235));
    out.k.trim.push(new THREE.BoxGeometry(0.08, 0.26, 0.08).translate(0, 1.49, 0), new THREE.BoxGeometry(0.2, 0.08, 0.08).translate(0, 1.52, 0));
    for (let i = 0; i < 6; i++) out.r.body.push(new THREE.BoxGeometry(0.1, 0.1, 0.09).rotateY(-i * 1.047).translate(Math.cos(i * 1.047) * 0.205, 1, Math.sin(i * 1.047) * 0.205));
    // Đầu ngựa nhìn ngang: mõm hướng +x rồi xoay về +z.
    const s = new THREE.Shape();
    s.moveTo(-0.17, 0.5);
    s.quadraticCurveTo(-0.26, 0.85, -0.06, 1.04);
    s.lineTo(-0.03, 1.15);
    s.lineTo(0.05, 1.03);
    s.quadraticCurveTo(0.16, 0.98, 0.25, 0.83);
    s.quadraticCurveTo(0.27, 0.74, 0.19, 0.72);
    s.quadraticCurveTo(0.1, 0.76, 0.05, 0.74);
    s.quadraticCurveTo(0.14, 0.62, 0.15, 0.5);
    out.n.body.push(new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.04, bevelSegments: 4, curveSegments: 12 })
      .translate(0, 0, -0.07).rotateY(-Math.PI / 2));
    // Bờm: dải gai chạy dọc gáy
    for (let i = 0; i < 6; i++) {
      const a = i / 5;
      out.n.trim.push(new THREE.ConeGeometry(0.05, 0.15, 4).rotateX(-0.9 - a * 0.2).translate(0, 0.58 + a * 0.44, -0.235 + a * a * 0.16));
    }
    return out;
  }

  drawMen(pieces) {
    pieces.forEach((p, i) => {
      let g = this.men[i];
      const kind = p.type + p.man.color;
      if (!g || g.userData.kind !== kind) {
        if (g) this.scene.remove(g);
        g = this.men[i] = new THREE.Group();
        g.userData.kind = kind;
        const m = this.mats[p.man.color];
        this.geos[p.type].body.forEach((geo) => this.add(geo, m.body, g));
        this.geos[p.type].trim.forEach((geo) => this.add(geo, m.trim, g, false));
        this.scene.add(g);
      }
      g.position.copy(p.pos);
      g.quaternion.copy(p.rot);
    });
  }

  drawMarks(game, over, lifted, aim) {
    const put = (m, sq) => {
      m.visible = Boolean(sq);
      if (sq) { const { x, z } = squarePos(sq); m.position.x = x; m.position.z = z; }
    };
    put(this.lastMarks[0], game.last?.from);
    put(this.lastMarks[1], game.last?.to);
    const king = game.chess.isCheck() && !over ? game.men.find((m) => m.type === 'k' && m.color === game.turn) : null;
    put(this.checkMark, king?.square);
    this.checkMark.material.opacity = 0.45 + 0.35 * Math.sin(this.time * 8);
    if (king && !this.bolt) this.bolt = this.fx.play('bolt', this.at(king.square, 0.7), { color: 0xff3d78, size: 2.3, loop: true });
    if (!king && this.bolt) { this.fx.stop(this.bolt); this.bolt = null; }
    const to = lifted ? [...new Set(game.targets(lifted.man.square).map((m) => m.to))] : [];
    this.dots.forEach((d, i) => { put(d, to[i]); d.scale.setScalar(1 + 0.18 * Math.sin(this.time * 6 + i)); d.rotation.z = this.time * 0.8; });
    put(this.aim, lifted ? aim : null);
    this.aim.rotation.z = -this.time * 1.2;
    this.aim.material.color.set(to.includes(aim) ? 0x35ffe4 : 0xff5a7a);
  }

  drawTips(s, dt) {
    const me = this.people[this.mine];
    const low = s ? THREE.MathUtils.clamp((HAND.hover + HAND.reach - 0.1 - s[1]) / 0.7, 0, 1) : 0; // tay càng hạ càng trong
    this.clear = (this.clear ?? 0) + (low - (this.clear ?? 0)) * (1 - Math.exp(-dt * 9));
    if (me?.own) me.fade(1 - this.clear * 0.52);
    this.tips.forEach((m, i) => {
      m.visible = this.clear > 0.05;
      if (!s || !m.visible) return;
      const o = 7 + i * 8;
      const q = new THREE.Quaternion(s[o + 3], s[o + 4], s[o + 5], s[o + 6]).normalize();
      m.position.set(0, -HAND.bone2 / 2, 0).applyQuaternion(q).add(new V(s[o], s[o + 1], s[o + 2]));
      m.material.color.set(0xffffff).lerp(new THREE.Color(0xff2f5e), Math.min(1, s[o + 7] * 1.4));
      m.material.opacity = this.clear;
    });
  }

  at(sq, y = 0) { const { x, z } = squarePos(sq); return new V(x, y, z); }

  // --- Các khoảnh khắc ---
  placed(sq, color) {
    this.fx.play('ring', this.at(sq, 0.03), { color: TEAM[color], size: 2.5, flat: true, time: 0.55 });
    this.fx.play('smoke', this.at(sq, 0.25), { color: 0xd8c2b0, size: 1.5, time: 0.6, add: false });
    this.shake = Math.max(this.shake, 0.12);
  }
  dust(p, power) {
    if (power > 0.35) this.fx.play('ring', new V(p.x, Math.max(0.03, p.y), p.z), { color: 0xcaa98a, size: 0.8 + power, flat: true, time: 0.4 });
  }
  captured(sq, victim) {
    const p = this.at(sq, 0.6);
    this.fx.play('burst', p, { color: TEAM[victim], size: 3.4, time: 0.5 });
    this.fx.play('burst', p, { color: 0xff4fa0, size: 2.2, time: 0.42 });
    this.fx.spray(p, 34, [TEAM[victim], 0xffffff, BODY[victim]], 4.2);
    this.shake = 0.5;
    this.hit = 1;
  }
  moved(from, to, color) { this.fx.sweep(this.at(from), this.at(to), TEAM[color]); }
  checked() { this.alarm = 1; this.hit = 0.7; this.shake = 0.3; }
  pressed(color) {
    const p = new V(CLOCK.x, CLOCK.button.y + 0.15, (color === 'w' ? 1 : -1) * CLOCK.button.z);
    this.fx.play('flash', p, { color: TEAM[color], size: 2.1, time: 0.42 });
    this.fx.play('ring', p, { color: TEAM[color], size: 1.6, flat: true, time: 0.4 });
    this.shake = Math.max(this.shake, 0.16);
  }
  crowned(sq, color) {
    for (const y of [0.3, 0.9, 1.5]) this.fx.play('ring', this.at(sq, y), { color: TEAM[color], size: 2.6 - y * 0.6, flat: true, time: 0.5 + y * 0.35 });
    this.fx.play('flash', this.at(sq, 1), { color: TEAM[color], size: 4, time: 0.8 });
    this.fx.spray(this.at(sq, 0.4), 30, [TEAM[color], 0xffffff], 3.6);
    this.warm = 0.14;
  }
  toppled(p) {
    this.dust({ x: p.x, y: 0.03, z: p.z }, 1);
    this.fx.play('smoke', new V(p.x, 0.3, p.z), { color: 0xcbb3a5, size: 2.6, time: 0.9, add: false });
    this.shake = 0.55;
  }
  // Pháo giấy phía người thắng
  celebrate(color) {
    const z = color === 'w' ? 5 : -5;
    for (const x of [-4, 0, 4]) this.fx.spray(new V(x, 0.5, z), 34, [TEAM[color], 0xff4fa0, 0xffffff, 0x7a5cff], 7);
    this.warm = 0.25;
  }

  setSeat(color, glide = false) {
    this.side = color === 'b' ? -1 : 1;
    this.mine = color;
    this.cut = !glide;
  }
  nextView() { this.view = CYCLE[(CYCLE.indexOf(this.view) + 1) % CYCLE.length]; return this.view; }

  resize() {
    const ratio = Math.min(devicePixelRatio, 2) * this.quality;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.post.setSize(Math.max(2, Math.floor(innerWidth * ratio)), Math.max(2, Math.floor(innerHeight * ratio)));
    this.camera.aspect = innerWidth / innerHeight;
    // Màn hình hẹp thì lùi máy quay ra để luôn thấy trọn bàn cờ.
    this.far = Math.max(1, 1.36 / this.camera.aspect);
    // Điện thoại nằm ngang: dịch bàn cờ sang phải để nút ngón tay không che quân ở góc.
    this.fits = null;
    if (document.body.classList.contains('touch')) {
      this.far = 1;
      this.fits = Object.fromEntries(Object.keys(TILT).map((k) => [k, this.fit(...(k === 'lean' && this.camera.aspect < 1 ? LEAN_TALL : TILT[k]), k === 'sit')]));
    }
  }

  // Chỗ trống trên màn hình cảm ứng, tính bằng px: [trái, trên, phải, dưới]; face: chừa chỗ cho mặt đối thủ. Khớp với vị trí nút trong style.css.
  room4board(face) {
    const [w, h] = [innerWidth, innerHeight];
    return w > h ? [242, 128, w - 92, h - 4] : [4, face ? 244 : 178, w - 4, h - Math.min(240, h * 0.27) - 22];
  }
  // Tìm góc cúi và khoảng cách cho bàn cờ to nhất mà vẫn nằm trọn trong chỗ trống.
  fit(low, high, face) {
    const [x0, y0, x1, y1] = this.room4board(face);
    const cam = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 200);
    let best = null;
    const see = (deg, d) => {
      const a = THREE.MathUtils.degToRad(deg);
      cam.position.set(0, Math.sin(a) * d, Math.cos(a) * d);
      cam.lookAt(0, 0, 0);
      cam.updateMatrixWorld();
      const p = EDGE.map((v) => v.clone().project(cam));
      const xs = p.map((v) => (v.x + 1) / 2 * innerWidth);
      const ys = p.map((v) => (1 - v.y) / 2 * innerHeight);
      return { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) };
    };
    for (let deg = low; deg <= high; deg += 2) {
      let [near, away] = [9, 80];
      for (let i = 0; i < 24; i++) {
        const d = (near + away) / 2;
        const q = see(deg, d);
        if (q.r - q.l > x1 - x0 || q.b - q.t > y1 - y0) near = d; else away = d;
      }
      const q = see(deg, away);
      const area = (q.r - q.l) * (q.b - q.t);
      if (!best || area > best.area) best = { area, pos: cam.position.toArray(), look: [0, 0, 0], fov: cam.fov, off: [(x0 + x1 - q.l - q.r) / 2, y1 - q.b] }; // sát đáy, chừa phía trên cho mặt đối thủ
    }
    return best;
  }

  // Máy yếu thì tự giảm độ nét cho mượt, máy rảnh thì tăng lại một phần.
  adapt(dt) {
    this.slow = (this.slow ?? 0.016) * 0.97 + Math.min(dt, 0.1) * 0.03;
    this.since = (this.since ?? 0) + dt;
    if (this.since < 2.5 || document.hidden) return;
    const q = this.quality;
    if (this.drop) {
      // Hạ nét rồi mà không nhanh lên thì không phải tại độ nét (máy khoá 30 hình/giây chẳng hạn): trả lại, thôi không hạ nữa.
      if (this.slow > this.drop.slow * 0.93) { this.quality = this.drop.q; this.floor = this.quality; }
      this.drop = null;
    } else if (this.slow > 0.0205 && q > this.floor) {
      this.drop = { q, slow: this.slow };
      this.quality = Math.max(this.floor, q * 0.85);
    } else if (this.slow < 0.0175 && q < 1) this.quality = Math.min(1, q * 1.08);
    if (q !== this.quality) this.resize();
    this.since = 0;
  }

  camera3(target, mine, over, dt) {
    const e = this.eye;
    let pos;
    let look;
    let fov;
    let k = 3.2;
    let off = [0, 0];
    if (this.lobby) {
      const a = 0.95 + Math.sin(this.time * 0.07) * 0.5;
      pos = new V(Math.sin(a) * 17, 5.4 + Math.sin(this.time * 0.11) * 0.8, Math.cos(a) * 15);
      look = new V(0, 2.6, 0);
      fov = 44;
      // Trên màn hình rộng, bảng sảnh nằm bên trái nên đẩy cảnh sang phải.
      if (this.camera.aspect > 1.3) look.addScaledVector(new V(Math.cos(a), 0, -Math.sin(a)), -2.2);
      k = 1.6;
    } else {
      const name = over ? 'sit' : this.view === 'auto' ? (mine || (!this.fits && this.camera.aspect < 1) ? 'lean' : 'sit') : this.view;
      const s = this.fits?.[name] ?? SHOTS[name];
      // Bàn cờ đã kín màn hình thì máy quay đứng gần yên, chỉ lia theo khi tay với ra đồng hồ bên cạnh.
      const dx = this.fits ? target.x * 0.04 + Math.sign(target.x) * Math.max(0, Math.abs(target.x) - 4.6) * 0.9 : target.x * 0.1;
      const dz = this.fits ? 0 : target.z * 0.1;
      off = s.off ?? off;
      pos = new V(s.pos[0] * this.side + dx, s.pos[1], s.pos[2] * this.side + dz);
      look = new V(s.look[0] + dx, s.look[1], s.look[2] * this.side + dz);
      if (over) { pos.x += Math.sin(this.time * 0.35) * 2.2; pos.y -= 0.6; }
      fov = s.fov;
      k = over ? 1.4 : 3.2;
    }
    const a = this.cut ? 1 : 1 - Math.exp(-dt * k);
    this.cut = false;
    e.pos.lerp(pos, a);
    e.look.lerp(look, a);
    e.fov += (fov - e.fov) * a;
    e.off = (e.off ?? off).map((v, i) => v + (off[i] - v) * a);
    this.camera.setViewOffset(innerWidth, innerHeight, -e.off[0], -e.off[1], innerWidth, innerHeight);
    this.shake *= Math.exp(-dt * 6);
    const q = Math.floor(this.time * 24) * 12.9; // rung theo nhịp khung phim
    const sh = (n) => Math.sin(q * n) * this.shake * 0.16;
    const far = this.lobby ? Math.max(1, 1.1 / this.camera.aspect) : this.far;
    this.camera.position.copy(e.pos).sub(e.look).multiplyScalar(far).add(e.look).add(new V(sh(1.3), sh(2.1), sh(1.7)));
    this.camera.fov = e.fov;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(e.look);
  }

  // s: { target, mine, over, hands: {w, b}, gaze, clock }
  render(s, dt) {
    this.time += dt;
    this.adapt(dt);
    this.camera3(s.target, s.mine, s.over, dt);
    for (const c of ['w', 'b']) {
      const p = this.people[c];
      if (!p) continue;
      const own = !this.lobby && c === this.mine;
      if (p.own !== own) p.setOwn(own);
      p.group.visible = !own || Boolean(s.hands[c]);
      p.pose(s.hands[c], s.gaze[c], dt, s.rest?.[c] ?? 0);
    }
    this.room.drawClock(s.clock, this.time, dt);
    const wait = s.clock.press;
    // Nút cần bấm toả vòng sáng đều đều cho dễ thấy.
    if (wait && this.time > (this.nextPing ?? 0)) {
      this.nextPing = this.time + 0.7;
      this.fx.play('ring', new V(CLOCK.x, CLOCK.button.y + 0.12, (wait === 'w' ? 1 : -1) * CLOCK.button.z), { color: TEAM[wait], size: 2.2, flat: true, time: 0.65 });
    }
    this.room.beams.forEach((b) => { b.visible = this.lobby || Math.sign(b.position.z) !== this.side; }); // luồng sáng sát ống kính thì bỏ
    this.room.tick(this.time, this.renderer.domElement.height);
    this.lamp.intensity = 1.75 + Math.sin(this.time * 2.3) * 0.05 + Math.sin(this.time * 17) * 0.03;
    this.fx.tick(dt, this.camera);
    this.hit *= Math.exp(-dt * 7);
    this.warm *= Math.exp(-dt * 1.6);
    this.alarm *= Math.exp(-dt * 1.5);
    const u = this.post.u;
    u.hit.value = this.hit;
    u.warm.value = this.warm;
    u.alarm.value = Math.max(this.alarm, s.danger ?? 0);
    this.post.render(this.scene, this.camera, this.time);
  }
}
