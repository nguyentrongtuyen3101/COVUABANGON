// Đồng hồ cờ: nghĩ, cầm quân và chưa bấm nút đều bị trừ; chỉ mức "de" được cộng giây mỗi nước (kiểu Fischer).
// Phần này dùng chung cho máy chủ và chế độ tập một mình. Mọi mốc tính bằng mili giây.
export const TIMES = {
  chop: { name: '3 phút', base: 3 * 60e3, inc: 0 },
  nhanh: { name: '5 phút', base: 5 * 60e3, inc: 0 },
  vua: { name: '10 phút', base: 10 * 60e3, inc: 0 },
  de: { name: '10 phút', base: 10 * 60e3, inc: 10e3 },
  thong_tha: { name: 'Không giới hạn', base: 0, inc: 0 },
};
export const COUNTDOWN = 3000; // đếm 3, 2, 1 rồi mới tính giờ
const other = (c) => (c === 'w' ? 'b' : 'w');

export class Clock {
  constructor(key = 'vua') {
    this.key = Object.hasOwn(TIMES, key) ? key : 'vua';
    Object.assign(this, TIMES[this.key]);
    this.bank = { w: this.base, b: this.base };
    this.run = null;   // bên đang bị trừ giờ
    this.since = 0;
  }
  get free() { return this.base === 0; }

  left(c, now) {
    if (this.free) return Infinity;
    return Math.max(0, this.bank[c] - (this.run === c ? Math.max(0, now - this.since) : 0));
  }
  start(c, now, delay = 0) { this.run = c; this.since = now + delay; }
  stop(now) {
    if (this.run && !this.free) this.bank[this.run] = this.left(this.run, now);
    this.run = null;
  }
  // Bấm nút: cộng giờ cho mình, đồng hồ bên kia bắt đầu chạy.
  press(now) {
    const c = this.run;
    this.stop(now);
    this.bank[c] += this.inc;
    this.start(other(c), now);
  }
  state(now) {
    return { key: this.key, w: this.free ? 0 : this.left('w', now), b: this.free ? 0 : this.left('b', now), run: this.run, lead: Math.max(0, this.since - now) };
  }
  static from(s, now) {
    const k = new Clock(s.key);
    k.bank = { w: s.w, b: s.b };
    if (s.run) k.start(s.run, now, s.lead);
    return k;
  }
}

export function showTime(ms) {
  if (ms === Infinity) return '∞';
  if (ms < 20000) return (ms / 1000).toFixed(1).replace('.', ',');
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
