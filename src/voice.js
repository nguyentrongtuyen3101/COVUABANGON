// Nói chuyện trong ván: mic → gói 40 ms mu-law 16 kHz → máy chủ chuyển tiếp → phát bên kia.
// Đi chung đường với ván cờ nên chơi được là nói được, không cần mở cổng hay máy chủ phụ. Lúc im lặng thì không gửi gì.
export const RATE = 16000;
const MU = 255;
const HANG = 12;   // số gói còn gửi tiếp sau khi ngừng nói, cho khỏi cụt đuôi câu
const MAX_LAG = 0.6; // giây: tiếng dồn lại trễ hơn mức này thì bỏ bớt cho kịp

export function encode(x) {
  const out = new Uint8Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const v = Math.max(-1, Math.min(1, x[i]));
    const m = Math.log1p(MU * Math.abs(v)) / Math.log1p(MU);
    out[i] = Math.round(m * 127) | (v < 0 ? 128 : 0);
  }
  return out;
}
export function decode(b) {
  const out = new Float32Array(b.length);
  for (let i = 0; i < b.length; i++) {
    const m = ((1 + MU) ** ((b[i] & 127) / 127) - 1) / MU;
    out[i] = b[i] & 128 ? -m : m;
  }
  return out;
}
const loud = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

// Cổng tiếng: tự đo độ ồn của phòng, chỉ mở khi có tiếng nổi hẳn lên.
export class Gate {
  constructor() { this.floor = 0.01; this.hang = 0; this.prev = null; }
  // Trả về các gói cần gửi. Gói ngay trước lúc mở cổng cũng gửi để không mất âm đầu.
  push(x) {
    const r = loud(x);
    this.floor = r < this.floor ? r : Math.min(0.03, this.floor * 1.01 + 1e-6);
    const was = this.hang > 0;
    if (r > Math.max(0.005, this.floor * 2.5)) this.hang = HANG;
    else if (was) this.hang--;
    const list = this.hang > 0 ? (was || !this.prev ? [x] : [this.prev, x]) : [];
    this.prev = x;
    return list;
  }
}

const WHY = {
  NotAllowedError: 'Trình duyệt đang chặn mic. Bấm biểu tượng cạnh địa chỉ trang để cho phép.',
  NotFoundError: 'Không tìm thấy mic nào trên máy này.',
  NotReadableError: 'Mic đang bị ứng dụng khác chiếm.',
};

export class Voice {
  constructor(sound, send) {
    this.sound = sound;
    this.send = send;
    this.on = false;
    this.mine = 0; // độ to của mình, để vẽ vạch trên nút
    this.lead = 0.12;
    this.next = 0;
    this.heard = 0;
  }

  async start() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Trình duyệt chỉ cho dùng mic trên link https hoặc localhost. Mở game qua link cloudflared là nói được.');
    const turn = this.turn = {};
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    } catch (e) { throw new Error(WHY[e.name] ?? 'Không mở được mic.'); }
    const ctx = new AudioContext();
    try {
      await ctx.audioWorklet.addModule(new URL('mic.js', document.baseURI));
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      ctx.close();
      throw new Error('Trình duyệt này không hỗ trợ nói chuyện trong game.');
    }
    if (this.turn !== turn) { stream.getTracks().forEach((t) => t.stop()); ctx.close(); return; } // đã tắt trong lúc chờ cho phép
    const node = new AudioWorkletNode(ctx, 'mic', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
    const gate = new Gate();
    node.port.onmessage = ({ data }) => {
      const list = gate.push(data);
      this.mine = list.length ? Math.min(1, loud(data) * 6) : 0;
      for (const x of list) this.send(encode(x));
    };
    ctx.createMediaStreamSource(stream)
      .connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 90 }))
      .connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 7000 }))
      .connect(node);
    stream.getTracks()[0].onended = () => { this.stop(); this.onlost?.(); };
    ctx.resume();
    Object.assign(this, { stream, ctx, on: true });
  }

  stop() {
    this.turn = null;
    this.on = false;
    this.mine = 0;
    this.stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    this.ctx?.close();
    this.stream = this.ctx = null;
  }

  // Một gói tiếng của đối thủ: xếp nối đuôi nhau đúng từng mẫu.
  play(buffer) {
    const c = this.sound.ctx;
    if (c?.state !== 'running') return;
    if (!this.bus) {
      this.bus = new BiquadFilterNode(c, { type: 'lowpass', frequency: 7200 });
      this.ear = new AnalyserNode(c, { fftSize: 1024 });
      this.bus.connect(new GainNode(c, { gain: 1.5 })).connect(this.ear).connect(this.sound.bus.voice.dry);
      this.wave = new Float32Array(1024);
    }
    const now = c.currentTime;
    const x = decode(new Uint8Array(buffer));
    if (this.next < now + 0.01) {
      // Hụt tiếng giữa câu là do mạng giật, nên đệm dày thêm chút.
      if (now - this.heard < 0.25) this.lead = Math.min(0.35, this.lead + 0.04);
      this.next = now + this.lead;
      this.tail = 0;
    } else if (this.next > now + MAX_LAG) return;
    this.heard = now;
    const from = Math.round(this.next * c.sampleRate);
    const to = Math.round((this.next + x.length / RATE) * c.sampleRate);
    const buf = c.createBuffer(1, to - from, c.sampleRate);
    const y = buf.getChannelData(0);
    const k = x.length / y.length;
    for (let i = 0; i < y.length; i++) {
      const p = i * k;
      const j = Math.floor(p);
      const a = j ? x[j - 1] : this.tail;
      y[i] = a + (x[j] - a) * (p - j);
    }
    this.tail = x[x.length - 1];
    const s = new AudioBufferSourceNode(c, { buffer: buf });
    s.connect(this.bus);
    s.start(from / c.sampleRate);
    this.next = to / c.sampleRate;
  }

  // Đối thủ đang nói to cỡ nào, 0..1.
  level() {
    if (!this.ear || this.sound.ctx.currentTime > this.next + 0.1) return 0;
    this.ear.getFloatTimeDomainData(this.wave);
    return Math.min(1, loud(this.wave) * 5);
  }
}
