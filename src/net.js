// Kết nối tới máy chủ trọng tài; rớt mạng thì tự nối lại và vào đúng ghế cũ.
export class Net {
  constructor(onMessage, onStatus, onVoice) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.onVoice = onVoice;
    this.room = null;
  }

  open(first) {
    this.closed = false;
    const url = new URL('ws', location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.hash = '';
    const ws = this.ws = new WebSocket(url);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => { this.onStatus(true); this.send(first); };
    ws.onmessage = (e) => {
      if (typeof e.data !== 'string') return this.onVoice(e.data);
      const m = JSON.parse(e.data);
      if (m.t === 'room') {
        this.room = m.room;
        this.save(m.room, m.token);
      }
      this.onMessage(m);
    };
    ws.onclose = (e) => {
      if (this.closed || this.ws !== ws) return;
      if (e.code === 4000) return this.onMessage({ t: 'error', text: 'Ván này đã được mở ở tab khác.' });
      this.onStatus(false);
      setTimeout(() => {
        if (!this.closed) this.open(this.room ? this.ticket(this.room) : first);
      }, 1500);
    };
  }

  ticket(room) {
    let token = null;
    try { token = sessionStorage.getItem(`covua-${room}`); } catch { /* trình duyệt chặn lưu trữ */ }
    return { t: 'join', room, token };
  }

  save(room, token) {
    try { sessionStorage.setItem(`covua-${room}`, token); } catch { /* vẫn chơi được, chỉ là tải lại trang sẽ chọn ghế trống */ }
  }

  send(m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }

  // Mạng mình đang nghẽn thì bỏ gói tiếng, nhường đường cho nước đi.
  voice(bytes) { if (this.ws?.readyState === 1 && this.ws.bufferedAmount < 32 * 1024) this.ws.send(bytes); }

  close() {
    this.closed = true;
    this.room = null;
    this.ws?.close();
  }
}
