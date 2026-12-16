// Toàn bộ âm thanh tổng hợp tại chỗ bằng WebAudio, không có file nào phải tải.
const rnd = (a, b) => a + Math.random() * (b - a);
const note = (n) => 440 * 2 ** ((n - 69) / 12);

export class Sound {
  constructor() {
    this.last = 0;
    this.on = { music: true, fx: true, voice: true };
    try { Object.assign(this.on, JSON.parse(localStorage.getItem('covua-sound'))); } catch { /* trình duyệt chặn lưu trữ */ }
  }

  // Trình duyệt chỉ cho phát tiếng sau khi người chơi bấm gì đó.
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const c = this.ctx = new AudioContext();
    this.master = new GainNode(c, { gain: 0.9 });
    const glue = new DynamicsCompressorNode(c, { threshold: -14, ratio: 4, attack: 0.004, release: 0.2 });
    this.master.connect(glue).connect(c.destination);
    // Tiếng vang của căn phòng
    const len = Math.floor(c.sampleRate * 2.4);
    const ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2;
    }
    this.hall = new ConvolverNode(c, { buffer: ir });
    this.hall.connect(new GainNode(c, { gain: 0.5 })).connect(this.master);
    // Mỗi loại tiếng một đường riêng để tắt riêng được, cả phần vang của nó.
    this.bus = {};
    for (const k of Object.keys(this.on)) {
      const b = this.bus[k] = { dry: new GainNode(c, { gain: Number(this.on[k]) }), wet: new GainNode(c, { gain: Number(this.on[k]) }) };
      b.dry.connect(this.master);
      b.wet.connect(this.hall);
    }
    this.white = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const w = this.white.getChannelData(0);
    for (let i = 0; i < w.length; i++) w[i] = Math.random() * 2 - 1;
    this.ambience();
  }
  // kind: music (nhạc nền), fx (tiếng động), voice (giọng đối thủ). Nhớ lựa chọn cho lần sau.
  flip(kind) {
    const on = this.on[kind] = !this.on[kind];
    const b = this.bus?.[kind];
    if (b) for (const g of [b.dry, b.wet]) g.gain.setTargetAtTime(Number(on), this.ctx.currentTime, 0.05);
    try { localStorage.setItem('covua-sound', JSON.stringify(this.on)); } catch { /* như trên */ }
    return on;
  }

  out(g, wet, bus = this.bus.fx) {
    g.connect(bus.dry);
    if (wet) g.connect(new GainNode(this.ctx, { gain: wet })).connect(bus.wet);
  }
  tone(freq, dur, vol, { type = 'sine', at = 0, to = 1, attack = 0.002, wet = 0.15, cut = 0, bus } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at;
    const o = new OscillatorNode(this.ctx, { type, frequency: freq });
    if (to !== 1) o.frequency.exponentialRampToValueAtTime(freq * to, t + dur);
    const g = new GainNode(this.ctx, { gain: 0 });
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (cut) o.connect(new BiquadFilterNode(this.ctx, { type: 'lowpass', frequency: cut })).connect(g);
    else o.connect(g);
    this.out(g, wet, bus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  noise(dur, vol, freq, { q = 1, at = 0, to = 1, type = 'bandpass', attack = 0.002, wet = 0.15 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + at;
    const s = new AudioBufferSourceNode(this.ctx, { buffer: this.white, loop: true });
    const f = new BiquadFilterNode(this.ctx, { type, frequency: freq, Q: q });
    if (to !== 1) f.frequency.exponentialRampToValueAtTime(freq * to, t + dur);
    const g = new GainNode(this.ctx, { gain: 0 });
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g);
    this.out(g, wet);
    s.start(t, rnd(0, 1.5));
    s.stop(t + dur + 0.02);
  }

  // --- Quân cờ ---
  knock({ power, tall = 0.8 }) {
    if (performance.now() - this.last < 45) return;
    this.last = performance.now();
    const f = 520 - tall * 170 + rnd(-20, 20);
    this.tone(f, 0.08, 0.4 * power, { type: 'triangle', to: 0.6 });
    this.noise(0.035, 0.3 * power, 2400, { q: 0.8 });
  }
  lift() { this.noise(0.14, 0.12, 900, { to: 2.6, attack: 0.03 }); this.tone(300, 0.07, 0.1, { type: 'triangle', to: 1.5 }); }
  place() {
    this.tone(190, 0.16, 0.5, { type: 'triangle', to: 0.5, wet: 0.3 });
    this.tone(520, 0.06, 0.3, { type: 'square', to: 0.7, cut: 1500 });
    this.noise(0.05, 0.4, 1700, { wet: 0.3 });
  }
  whoosh(at = 0) { this.noise(0.38, 0.22, 500, { to: 4, q: 1.6, attack: 0.16, at }); }
  capture() {
    this.tone(95, 0.7, 0.85, { to: 0.4, wet: 0.5 });
    this.noise(0.22, 0.6, 900, { to: 0.3, q: 0.5, wet: 0.5 });
    for (let i = 0; i < 6; i++) this.noise(0.05, rnd(0.1, 0.35), rnd(1500, 5200), { at: rnd(0.01, 0.2), q: 4 });
    for (const n of [86, 91, 98]) this.tone(note(n) * rnd(0.99, 1.01), 0.9, 0.05, { at: rnd(0.02, 0.12), wet: 0.7 });
    this.whoosh(0.12);
  }
  check() {
    this.tone(55, 1.3, 0.8, { to: 0.75, wet: 0.5 });
    for (const n of [50, 51, 57, 62]) this.tone(note(n), 0.9, 0.12, { type: 'sawtooth', cut: 1500, wet: 0.6, attack: 0.01 });
    this.noise(0.5, 0.2, 3500, { to: 0.4, wet: 0.6, q: 2 });
  }
  crown() { [62, 69, 74, 78, 81, 86].forEach((n, i) => this.tone(note(n), 0.9, 0.14, { at: i * 0.065, wet: 0.7, type: 'triangle' })); this.whoosh(); }
  bad() { this.tone(170, 0.16, 0.28, { type: 'square', cut: 700 }); this.tone(127, 0.24, 0.3, { type: 'square', cut: 600, at: 0.12 }); }
  topple() {
    this.noise(0.5, 0.12, 400, { to: 2, attack: 0.3 });
    for (const [t, v] of [[0.62, 0.9], [0.78, 0.4], [0.87, 0.2]]) { this.tone(150, 0.2, v, { type: 'triangle', to: 0.5, at: t, wet: 0.6 }); this.noise(0.06, v * 0.6, 1400, { at: t, wet: 0.5 }); }
  }

  // --- Đồng hồ ---
  press(mine) {
    this.noise(0.03, 0.7, 2600, { q: 1.5, wet: 0.25 });
    this.tone(330, 0.07, 0.5, { type: 'square', to: 0.5, cut: 1800 });
    this.noise(0.025, 0.4, 4200, { at: 0.05, q: 3 });
    this.tone(note(mine ? 93 : 86), 1.1, 0.12, { at: 0.02, wet: 0.5 });
    this.tone(note(mine ? 93 : 86) * 2.76, 0.5, 0.04, { at: 0.02, wet: 0.5 });
  }
  tick(second, loud) {
    const v = loud ? 0.3 : 0.055;
    this.noise(0.018, v, second % 2 ? 3400 : 2600, { q: 6, wet: 0.1 });
    if (loud) this.tone(second % 2 ? 880 : 740, 0.05, 0.1, { type: 'square', cut: 2500 });
  }
  heart() { this.tone(58, 0.16, 0.55, { to: 0.6 }); this.tone(52, 0.2, 0.4, { to: 0.6, at: 0.2 }); }
  drum(last) {
    this.tone(last ? 98 : 70, 0.5, 0.9, { to: 0.5, wet: 0.5 });
    this.noise(0.08, 0.4, 600, { wet: 0.4 });
    if (last) for (const n of [50, 57, 62, 69]) this.tone(note(n), 1.6, 0.12, { type: 'sawtooth', cut: 1800, wet: 0.7, attack: 0.02 });
  }
  flag() { for (let i = 0; i < 12; i++) this.tone(i % 2 ? 1900 : 2250, 0.09, 0.22, { at: i * 0.065, type: 'triangle', wet: 0.3 }); }

  // --- Kết thúc ---
  win() {
    [[50, 57, 62, 66], [55, 62, 67, 71], [57, 64, 69, 73], [62, 69, 74, 78]].forEach((ch, i) =>
      ch.forEach((n) => this.tone(note(n), i === 3 ? 2.8 : 0.7, 0.13, { type: 'sawtooth', cut: 2200, at: i * 0.32, wet: 0.6, attack: 0.02 })));
    [74, 78, 81, 86, 90].forEach((n, i) => this.tone(note(n), 1.4, 0.1, { at: 1 + i * 0.09, wet: 0.8, type: 'triangle' }));
  }
  lose() {
    [[50, 57, 62, 65], [48, 55, 60, 63], [46, 53, 58, 62], [45, 52, 57, 61]].forEach((ch, i) =>
      ch.forEach((n) => this.tone(note(n - 12), i === 3 ? 3 : 0.9, 0.15, { type: 'sawtooth', cut: 900, at: i * 0.5, wet: 0.6, attack: 0.05 })));
  }
  chat() { this.tone(740, 0.09, 0.2, { type: 'triangle', wet: 0.2 }); this.tone(1110, 0.16, 0.18, { type: 'triangle', at: 0.08, wet: 0.35 }); }
  ui() { this.noise(0.02, 0.2, 3000, { q: 3, wet: 0.05 }); this.tone(620, 0.05, 0.12, { type: 'triangle', to: 1.3, wet: 0.1 }); }

  // Nền: hợp âm trầm, êm, lâu lâu một nốt đàn rơi vào khoảng lặng.
  ambience() {
    const c = this.ctx;
    const f = this.bed = new BiquadFilterNode(c, { type: 'lowpass', frequency: 420, Q: 0.5 });
    const bed = new GainNode(c, { gain: 0.04 });
    const lfo = new OscillatorNode(c, { frequency: 0.06 });
    lfo.connect(new GainNode(c, { gain: 70 })).connect(f.frequency);
    lfo.start();
    // Nốt trầm nhất để nhỏ: loa laptop và điện thoại không kham nổi, dễ bị rung rè.
    for (const [n, d, v] of [[38, 0, 0.22], [50, -4, 0.45], [50, 4, 0.45], [57, 2, 0.8], [65, -3, 0.6]]) {
      const o = new OscillatorNode(c, { type: 'triangle', frequency: note(n), detune: d });
      o.connect(new GainNode(c, { gain: v })).connect(f);
      o.start();
    }
    f.connect(bed);
    this.out(bed, 0.8, this.bus.music);
    const scale = [62, 65, 67, 69, 72, 74, 77];
    const bus = this.bus.music;
    let k = 3;
    const pluck = () => {
      if (c.state === 'running') {
        k = Math.max(0, Math.min(scale.length - 1, k + Math.round(rnd(-2, 2))));
        const n = scale[k];
        this.tone(note(n), 2.6, 0.05, { type: 'triangle', wet: 1, attack: 0.008, bus });
        if (Math.random() < 0.35) this.tone(note(n - 12), 3, 0.05, { wet: 1, attack: 0.02, at: 0.4, bus });
      }
      setTimeout(pluck, rnd(1800, 5200));
    };
    setTimeout(pluck, 1500);
  }
  // 0..1: càng gấp thì tiếng nền càng sáng lên một chút. Hết ván nhớ gọi lại với 0.
  tension(x) { this.bed?.frequency.setTargetAtTime(420 + x * 200, this.ctx.currentTime, 0.6); }
}
