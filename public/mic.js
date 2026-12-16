// Chạy trong luồng âm thanh: hạ tiếng mic xuống 16 kHz, gom thành gói 40 ms.
const OUT = 16000;
const SIZE = 640;

registerProcessor('mic', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.step = sampleRate / OUT;
    this.box = new Float32Array(SIZE);
    this.n = 0;
    this.sum = 0;
    this.count = 0;
    this.left = this.step;
  }
  process([input]) {
    const x = input[0];
    if (!x) return true;
    for (const v of x) {
      // Lấy trung bình các mẫu rơi vào mỗi ô; mẫu nằm vắt qua hai ô thì chia theo tỉ lệ.
      const part = Math.min(1, this.left);
      this.sum += v * part;
      this.count += part;
      this.left -= 1;
      if (this.left > 0) continue;
      this.box[this.n++] = this.sum / this.count;
      this.sum = v * (1 - part);
      this.count = 1 - part;
      this.left += this.step;
      if (this.n === SIZE) { this.port.postMessage(this.box.slice()); this.n = 0; }
    }
    return true;
  }
});
