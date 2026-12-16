// Căn phòng: hai thành phố hai bên cửa sổ, bàn, bàn cờ, đồng hồ. Phông nền được vẽ bằng nét cọ ngay lúc tải.
import * as THREE from 'three';
import { CLOCK, DESK } from './config.js';
import { paint } from './paint.js';

const W = 1600;
const H = 1000;
const rnd = (a, b) => a + Math.random() * (b - a);

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })];
}
function halo(g, x, y, r, color, a = 1) {
  const k = g.createRadialGradient(x, y, 0, x, y, r);
  k.addColorStop(0, color);
  k.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalAlpha = a;
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = k;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
}
function fade(g, stops, x0, y0, x1, y1) {
  const k = g.createLinearGradient(x0, y0, x1, y1);
  stops.forEach((s, i) => k.addColorStop(i / (stops.length - 1), s));
  return k;
}

// Thành phố nhìn qua cửa sổ: nhiều lớp tháp, càng xa càng nhạt.
function city(g, x, y, w, h, sky, layers, light, spire) {
  g.fillStyle = fade(g, sky, 0, y, 0, y + h);
  g.fillRect(x, y, w, h);
  layers.forEach((col, i) => {
    g.fillStyle = col;
    const base = y + h;
    for (let cx = x - 40; cx < x + w;) {
      const bw = rnd(26, 74);
      const bh = h * rnd(0.2, 0.46) * (1.35 - i * 0.28);
      g.fillRect(cx, base - bh, bw, bh);
      if (spire && Math.random() < 0.6) {
        g.beginPath();
        g.moveTo(cx + bw * 0.12, base - bh);
        g.quadraticCurveTo(cx + bw * 0.45, base - bh - bw * 0.7, cx + bw / 2, base - bh - rnd(50, 130));
        g.quadraticCurveTo(cx + bw * 0.55, base - bh - bw * 0.7, cx + bw * 0.88, base - bh);
        g.fill();
      } else if (!spire && Math.random() < 0.5) {
        g.fillRect(cx + bw * 0.3, base - bh - rnd(30, 90), 8, 90);
        g.fillRect(cx + bw * 0.6, base - bh - rnd(20, 60), 12, 60);
      }
      g.fillStyle = light;
      for (let k = 0; k < 5 + i * 5; k++) {
        g.globalAlpha = rnd(0.25, 0.95);
        g.fillRect(cx + rnd(4, bw - 8), base - rnd(10, bh), rnd(3, 6), rnd(4, 10));
      }
      g.globalAlpha = 1;
      g.fillStyle = col;
      cx += bw + rnd(-10, 14);
    }
  });
}

function frameArch(g, x, y, w, h, color, edge) {
  g.lineJoin = 'round';
  for (const [lw, c] of [[34, color], [8, edge]]) {
    g.strokeStyle = c;
    g.lineWidth = lw;
    g.beginPath();
    g.moveTo(x, y + h);
    g.lineTo(x, y + w / 2);
    g.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0);
    g.lineTo(x + w, y + h);
    g.stroke();
  }
  g.strokeStyle = color;
  g.lineWidth = 12;
  for (const k of [1 / 3, 2 / 3]) { g.beginPath(); g.moveTo(x + w * k, y + 20); g.lineTo(x + w * k, y + h); g.stroke(); }
  for (let yy = y + w / 2; yy < y + h; yy += 130) { g.beginPath(); g.moveTo(x, yy); g.lineTo(x + w, yy); g.stroke(); }
}
function clipArch(g, x, y, w, h, draw) {
  g.save();
  g.beginPath();
  g.moveTo(x, y + h);
  g.lineTo(x, y + w / 2);
  g.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0);
  g.lineTo(x + w, y + h);
  g.clip();
  draw();
  g.restore();
}

function upper(g) { // sau lưng bên trắng: thành phố trên cao lúc hoàng hôn
  g.fillStyle = fade(g, ['#241733', '#3b2238', '#57302f', '#2b1826'], 0, 0, 0, H);
  g.fillRect(0, 0, W, H);
  for (const [x, w] of [[70, 340], [560, 480], [1190, 340]]) {
    const y = w > 400 ? 90 : 190;
    clipArch(g, x, y, w, 860 - y, () => {
      city(g, x, y, w, 700 - y, ['#3f5f96', '#c77a6a', '#ffb45e', '#ffe0a0'], ['#b5705f', '#7c4660', '#432a4f'], '#ffe9b0', true);
      halo(g, x + w * 0.6, y + (700 - y) * 0.55, 260, 'rgba(255,190,100,.8)');
      g.fillStyle = '#2a1930';
      g.fillRect(x, 700, w, 200);
    });
    frameArch(g, x, y, w, 620 - (y - 90), '#23142a', '#c8954a');
  }
  g.fillStyle = fade(g, ['#7c1f3c', '#4a1230', '#2a0d22'], 0, 0, 0, H);
  for (const x of [430, 1070]) {
    for (let i = 0; i < 6; i++) {
      g.globalAlpha = 0.75 + (i % 2) * 0.25;
      g.beginPath();
      g.moveTo(x + i * 18, 0);
      g.bezierCurveTo(x + i * 18 + 20, 300, x + i * 18 - 24, 600, x + i * 16, 820);
      g.lineTo(x + i * 16 + 30, 820);
      g.bezierCurveTo(x + i * 18 + 10, 600, x + i * 18 + 50, 300, x + i * 18 + 28, 0);
      g.fill();
    }
    g.globalAlpha = 1;
  }
  for (const x of [250, 800, 1350]) {
    g.strokeStyle = '#1a0f20';
    g.lineWidth = 6;
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 190); g.stroke();
    halo(g, x, 215, 190, 'rgba(255,180,90,.95)');
    g.fillStyle = '#fff0c4';
    g.beginPath(); g.ellipse(x, 212, 24, 32, 0, 0, 7); g.fill();
  }
  g.fillStyle = fade(g, ['#2a1726', '#120b18'], 0, 800, 0, H);
  g.fillRect(0, 800, W, 200);
}

function lower(g) { // sau lưng bên đen: thành phố ngầm, khói và đèn hoá chất
  g.fillStyle = fade(g, ['#0d1024', '#16203a', '#1b2440', '#0c0d1c'], 0, 0, 0, H);
  g.fillRect(0, 0, W, H);
  const cx = W / 2;
  const cy = 400;
  const R = 310;
  g.save();
  g.beginPath(); g.arc(cx, cy, R, 0, 7); g.clip();
  city(g, cx - R, cy - R, R * 2, R * 2, ['#0f3550', '#12706f', '#37b79a', '#b8f0b0'], ['#1c6a70', '#12415a', '#0c1f3a'], '#b6ffd8', false);
  halo(g, cx + 70, cy + 60, 300, 'rgba(90,255,200,.6)');
  g.restore();
  g.lineWidth = 46; g.strokeStyle = '#10101f';
  g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
  g.lineWidth = 8; g.strokeStyle = '#4e7d7d';
  g.beginPath(); g.arc(cx, cy, R + 16, 0, 7); g.stroke();
  g.lineWidth = 14; g.strokeStyle = '#10101f';
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 4 + 0.2;
    g.beginPath(); g.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.lineTo(cx - Math.cos(a) * R, cy - Math.sin(a) * R); g.stroke();
  }
  g.beginPath(); g.arc(cx, cy, 90, 0, 7); g.stroke();
  // Ống dẫn chạy dọc tường
  for (const [x, w] of [[60, 46], [130, 26], [300, 34], [1260, 34], [1440, 50], [1530, 24]]) {
    g.fillStyle = fade(g, ['#0c0e1c', '#39455f', '#151a30'], x, 0, x + w, 0);
    g.fillRect(x, 0, w, 820);
    g.fillStyle = '#5a6b80';
    for (let y = 90; y < 800; y += 210) g.fillRect(x - 7, y, w + 14, 22);
  }
  for (const [x, y, c, r] of [[220, 300, 'rgba(255,60,160,.95)', 210], [1370, 250, 'rgba(60,255,220,.95)', 220], [420, 610, 'rgba(160,90,255,.8)', 170], [1180, 620, 'rgba(255,80,150,.8)', 180]]) {
    halo(g, x, y, r, c);
    g.fillStyle = '#fff';
    g.globalAlpha = 0.9;
    g.beginPath(); g.ellipse(x, y, 13, 30, 0, 0, 7); g.fill();
    g.globalAlpha = 1;
  }
  g.strokeStyle = '#080914';
  for (let i = 0; i < 9; i++) {
    g.lineWidth = rnd(4, 9);
    g.beginPath();
    const x = rnd(0, W);
    g.moveTo(x, 0);
    g.quadraticCurveTo(x + rnd(100, 260), rnd(160, 380), x + rnd(300, 600), 0);
    g.stroke();
  }
  g.fillStyle = fade(g, ['#131528', '#080812'], 0, 800, 0, H);
  g.fillRect(0, 800, W, 200);
}

// Vẽ lại ảnh bằng hàng nghìn nét cọ, nét to trước nét nhỏ sau.
function oil(draw) {
  const [a, g] = canvas(W, H);
  draw(g);
  const src = g.getImageData(0, 0, W, H).data;
  const [b, o] = canvas(W, H);
  o.drawImage(a, 0, 0);
  o.lineCap = 'round';
  const lum = (x, y) => { const i = ((y | 0) * W + (x | 0)) * 4; return src[i] + src[i + 1] + src[i + 2]; };
  for (const [size, len] of [[26, 60], [13, 34], [6, 18]]) {
    for (let y = 4; y < H - 4; y += size * 0.85) {
      for (let x = 4; x < W - 4; x += size * 1.15) {
        const px = Math.min(W - 5, Math.max(4, x + rnd(-size, size) * 0.5));
        const py = Math.min(H - 5, Math.max(4, y + rnd(-size, size) * 0.5));
        const gx = lum(px + 3, py) - lum(px - 3, py);
        const gy = lum(px, py + 3) - lum(px, py - 3);
        const edge = Math.hypot(gx, gy);
        if (size < 10 && edge < 24) continue; // nét nhỏ chỉ dành cho chỗ có chi tiết
        const t = edge > 14 ? Math.atan2(gy, gx) + Math.PI / 2 : -0.5 + Math.sin(px * 0.006) * 0.7 + Math.cos(py * 0.008) * 0.6;
        const l = (edge > 60 ? 0.45 : 1) * len * rnd(0.5, 1);
        const i = ((py | 0) * W + (px | 0)) * 4;
        const j = rnd(0.86, 1.16);
        o.strokeStyle = `rgba(${src[i] * j},${src[i + 1] * j},${src[i + 2] * j},.85)`;
        o.lineWidth = size * rnd(0.35, 0.8);
        o.beginPath();
        o.moveTo(px - Math.cos(t) * l * 0.5, py - Math.sin(t) * l * 0.5);
        o.lineTo(px + Math.cos(t) * l * 0.5, py + Math.sin(t) * l * 0.5);
        o.stroke();
      }
    }
  }
  const t = new THREE.CanvasTexture(b);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function boardMap() {
  const N = 1024;
  const [c, g] = canvas(N, N);
  const cell = N / 8;
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const dark = (r + f) % 2 === 1;
      g.save();
      g.beginPath(); g.rect(f * cell, r * cell, cell, cell); g.clip();
      g.fillStyle = dark ? '#7d3f4a' : '#e0bd8a';
      g.fillRect(f * cell, r * cell, cell, cell);
      g.lineCap = 'round';
      const tone = dark ? ['#6a3040', '#94505a', '#8a4148', '#5c2b40'] : ['#eacb9a', '#d2a973', '#f0d8ac', '#cf9f78'];
      for (let i = 0; i < 26; i++) {
        g.strokeStyle = tone[i % 4];
        g.globalAlpha = 0.5;
        g.lineWidth = rnd(4, 15);
        const x = f * cell + rnd(0, cell);
        const y = r * cell + rnd(0, cell);
        const a = (dark ? 0.5 : -0.5) + rnd(-0.3, 0.3);
        const l = rnd(16, 50);
        g.beginPath(); g.moveTo(x - Math.cos(a) * l, y - Math.sin(a) * l); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
      g.globalAlpha = 0.55;
      g.strokeStyle = dark ? '#c08a56' : '#8a5040';
      g.lineWidth = 3;
      g.strokeRect(f * cell, r * cell, cell, cell);
      g.globalAlpha = 1;
      g.fillStyle = dark ? '#f2cf98' : '#7d3f4a';
      g.font = '800 27px "Big Shoulders Display", sans-serif';
      if (f === 0) g.fillText(8 - r, 9, r * cell + 29);
      if (r === 7) g.fillText('abcdefgh'[f], (f + 1) * cell - 23, N - 11);
      g.restore();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export class Room {
  constructor(scene, add) {
    this.scene = scene;
    this.add = add;
    // Hai nửa trụ làm phông.
    [[lower, Math.PI / 2], [upper, -Math.PI / 2]].forEach(([draw, start]) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 27, 40, 1, true, start, Math.PI),
        new THREE.MeshBasicMaterial({ map: oil(draw), side: THREE.BackSide, fog: false }));
      m.material.map.wrapS = THREE.RepeatWrapping;
      m.material.map.repeat.x = -1;
      m.material.color.setScalar(1.15);
      m.position.y = 4.6;
      scene.add(m);
    });
    const floor = add(new THREE.CircleGeometry(22, 40), paint({ color: 0x1a1226, rim: 0 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -8.4;

    const top = add(new THREE.PlaneGeometry(8, 8), paint({ map: boardMap(), brush: 0.12, rim: 0 }));
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.003;
    top.castShadow = false;
    const brass = this.brass = paint({ color: 0xd79a45, gloss: 1.1, brush: 0.4 });
    // Khối gỗ hai bậc, bốn góc bọc đồng
    const block = paint({ color: 0x4a2638, brush: 0.5, gloss: 0.12, rim: 0.35 });
    const side = DESK.half * 2;
    add(new THREE.BoxGeometry(side, 0.3, side), block).position.y = -0.1505;
    add(new THREE.BoxGeometry(side + 0.36, 0.17, side + 0.36), paint({ color: 0x2c1526, brush: 0.6, rim: 0.35 })).position.y = DESK.y + 0.085;
    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) add(new THREE.BoxGeometry(0.46, 0.31, 0.46), brass).position.set(x * (DESK.half - 0.2), -0.149, z * (DESK.half - 0.2));
    }
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(side - 0.5, 0.045, 0.03), brass).position.set(0, -0.2, s * (DESK.half + 0.01));
      add(new THREE.BoxGeometry(0.03, 0.045, side - 0.5), brass).position.set(s * (DESK.half + 0.01), -0.2, 0);
    }
    // Viền đồng quanh bàn cờ và bốn góc
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(8.16, 0.012, 0.07), brass).position.set(0, 0.001, s * 4.05);
      add(new THREE.BoxGeometry(0.07, 0.012, 8.16), brass).position.set(s * 4.05, 0.001, 0);
    }
    const wood = paint({ color: 0x6b3a35, brush: 0.8, scale: 0.16, rim: 0 });
    add(new THREE.BoxGeometry(15.4, 0.6, 15), wood).position.y = DESK.y - 0.302;
    const rail = paint({ color: 0x8a5a34, gloss: 0.7, brush: 0.5 });
    for (const s of [-1, 1]) {
      const a = add(new THREE.CylinderGeometry(0.2, 0.2, 15.6, 10), rail);
      a.rotation.z = Math.PI / 2;
      a.position.set(0, DESK.y - 0.2, s * 7.5);
      const b = add(new THREE.CylinderGeometry(0.2, 0.2, 15.2, 10), rail);
      b.rotation.x = Math.PI / 2;
      b.position.set(s * 7.7, DESK.y - 0.2, 0);
    }
    add(new THREE.CylinderGeometry(1.1, 2.4, 8, 12), paint({ color: 0x2a1728 })).position.y = -4.6;
    this.buildClock();
    this.buildAir();
  }

  buildClock() {
    const { x, w, h, d, button: B } = CLOCK;
    const g = this.clock = new THREE.Group();
    g.position.set(x, DESK.y, 0);
    this.scene.add(g);
    const shell = paint({ color: 0x4a2436, gloss: 0.5, brush: 0.5 });
    const s = new THREE.Shape();
    s.moveTo(-d, 0.06); s.lineTo(-d, h * 0.55);
    s.quadraticCurveTo(-d, h, -d * 0.62, h); s.lineTo(d * 0.62, h);
    s.quadraticCurveTo(d, h, d, h * 0.55); s.lineTo(d, 0.06);
    const body = this.add(new THREE.ExtrudeGeometry(s, { depth: w * 2 - 0.1, bevelSize: 0.04, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 8 })
      .translate(0, 0, -w + 0.05).rotateY(Math.PI / 2), shell, g);
    body.position.y = -0.03;
    for (const k of [-1, 1]) this.add(new THREE.BoxGeometry(w * 2 + 0.14, 0.1, 0.18), this.brass, g).position.set(0, 0.05, k * (d - 0.18));
    this.rocker = new THREE.Group();
    this.rocker.position.y = h + 0.07;
    g.add(this.rocker);
    this.add(new THREE.BoxGeometry(0.16, 0.06, B.z * 2), this.brass, this.rocker);
    this.keys = {};
    this.dials = {};
    for (const [c, k] of [['w', 1], ['b', -1]]) {
      const mat = paint({ color: c === 'w' ? 0xf0d9a8 : 0x3f2f63, gloss: 0.9, brush: 0.3, glow: 0 });
      const key = this.add(new THREE.CylinderGeometry(B.r * 0.92, B.r, 0.14, 24), mat, this.rocker);
      key.position.set(0, 0.06, k * B.z);
      this.keys[c] = key;
      // Mặt đồng hồ quay về phía bàn cờ.
      const face = new THREE.Group();
      face.position.set(-w - 0.015, h * 0.52, k * 0.55);
      face.rotation.y = -Math.PI / 2;
      g.add(face);
      this.add(new THREE.TorusGeometry(0.33, 0.04, 8, 32), this.brass, face);
      const dial = new THREE.Mesh(new THREE.CircleGeometry(0.33, 32), new THREE.MeshBasicMaterial({ color: 0xf3e2bd }));
      face.add(dial);
      const arc = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.3, 40, 1, 0, 0.01), new THREE.MeshBasicMaterial({ color: 0x27c6b8 }));
      arc.position.z = 0.006;
      face.add(arc);
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.28, 0.012).translate(0, 0.1, 0), new THREE.MeshBasicMaterial({ color: 0x2a1420 }));
      hand.position.z = 0.014;
      face.add(hand);
      this.dials[c] = { arc, hand, dial, last: -1 };
    }
    this.tiltNow = 0;
  }

  // left: phần thời gian còn lại 0..1; run: đồng hồ bên nào đang chạy.
  drawClock(clock, t, dt) {
    const to = clock.run === 'w' ? -1 : clock.run === 'b' ? 1 : 0; // bên vừa bấm thì nút chìm
    this.tiltNow += (to * 0.13 - this.tiltNow) * (1 - Math.exp(-dt * 26));
    this.rocker.rotation.x = -this.tiltNow;
    for (const c of ['w', 'b']) {
      const d = this.dials[c];
      const k = clock.free ? 1 : THREE.MathUtils.clamp(clock[c] / clock.full, 0, 1);
      const step = Math.round(k * 120);
      const low = !clock.free && clock[c] < 30000;
      if (step !== d.last) {
        d.last = step;
        d.arc.geometry.dispose();
        d.arc.geometry = new THREE.RingGeometry(0.19, 0.3, 40, 1, Math.PI / 2, Math.max(0.01, (step / 120) * Math.PI * 2));
      }
      d.arc.material.color.set(low ? 0xff3d78 : c === 'w' ? 0xe39a2e : 0x1fb7aa);
      if (!clock.free) d.hand.rotation.z = ((clock[c] / 1000) % 60) / 60 * Math.PI * 2;
      d.dial.material.color.setScalar(clock.run === c ? 1.25 : 0.5);
      const wait = clock.press === c ? 0.5 + 0.5 * Math.sin(t * 9) : 0;
      this.keys[c].material.userData.u.uGlow.value.setRGB(wait * 1.2, wait * 0.8, wait * 0.25);
    }
  }

  // Bụi bay trong luồng sáng và khói mỏng.
  buildAir() {
    const n = 220;
    const p = new Float32Array(n * 3);
    const s = new Float32Array(n);
    for (let i = 0; i < n; i++) { p.set([rnd(-11, 11), rnd(0, 12), rnd(-11, 11)], i * 3); s[i] = Math.random(); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(s, 1));
    this.dust = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time: { value: 0 }, size: { value: 1 } },
      vertexShader: `attribute float seed; uniform float time, size; varying float a; varying float s;
        void main(){ vec3 p = position; float t = time * (.15 + seed * .2);
          p.y = mod(p.y - t, 12.); p.x += sin(t * 2. + seed * 40.) * .8; p.z += cos(t * 1.6 + seed * 90.) * .8;
          vec4 v = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v;
          a = (.25 + .75 * abs(sin(time * .8 + seed * 60.))) * smoothstep(0., 1.5, p.y); s = seed;
          gl_PointSize = min(size * (10. + 26. * seed * seed) / -v.z, size * 2.); a *= smoothstep(4., 7., -v.z); }`,
      fragmentShader: `varying float a; varying float s; void main(){ vec2 p = gl_PointCoord - .5; float d = abs(p.x) + abs(p.y) * (1. + s);
        gl_FragColor = vec4(mix(vec3(1., .75, .4), vec3(.4, 1., .9), step(.6, s)) * a * smoothstep(.5, .1, d) * .9, 1.); }`,
    }));
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);
    this.shafts = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { time: { value: 0 }, color: { value: new THREE.Color(0xffb468) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vUv; uniform float time; uniform vec3 color;
        void main(){ float b = sin(vUv.x * 23. + time * .12) * .5 + sin(vUv.x * 51. - time * .2) * .3 + sin(vUv.x * 9. + 2.) * .5;
          float a = smoothstep(0., .9, b) * smoothstep(0., .25, vUv.y) * smoothstep(0., .2, vUv.x) * smoothstep(1., .8, vUv.x) * (1. - vUv.y * .4);
          gl_FragColor = vec4(color * a * .05, 1.); }`,
    });
    for (const [z, r, c] of [[-10, 0.35, 0x5fffd8], [10, -0.35, 0xffb468]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(26, 20), this.shafts.clone());
      m.material.uniforms.color.value.set(c);
      m.position.set(0, 6, z);
      m.rotation.set(r, 0, 0.35 * Math.sign(z));
      this.scene.add(m);
      (this.beams ??= []).push(m);
    }
  }

  tick(t, px) {
    this.dust.material.uniforms.time.value = t;
    this.dust.material.uniforms.size.value = px / 120;
    for (const b of this.beams) b.material.uniforms.time.value = t;
  }
}
