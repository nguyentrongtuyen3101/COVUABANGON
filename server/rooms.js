import { randomBytes, randomInt } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { Chess } from 'chess.js';
import { outcome, flagged } from '../src/game.js';
import { Clock, COUNTDOWN } from '../src/clock.js';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // bỏ I, O, 0, 1 cho khỏi đọc nhầm
const IDLE = 60 * 60 * 1000; // phòng không còn ai sau 1 giờ thì xoá
const WAIT = 10 * 60 * 1000; // tạo phòng mà chừng này chưa đủ hai người thì tự hủy
const MAX_ROOMS = 500;
const CHAT_MAX = 200; // ký tự mỗi tin
const VOICE_MAX = 1024; // byte mỗi gói tiếng
const VOICE_RATE = 60; // gói mỗi giây, bình thường là 25
const other = (c) => (c === 'w' ? 'b' : 'w');

// Máy chủ là trọng tài: giữ thế cờ, kiểm tra lượt và luật, chuyển tiếp hình ảnh bàn tay.
export function attachRooms(server, lan = [], wait = WAIT) {
  const rooms = new Map();
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

  const send = (ws, msg) => { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); };
  const both = (room, msg) => ['w', 'b'].forEach((c) => send(room.seats[c].ws, msg));

  function sync(room, color) {
    const seat = room.seats[color];
    send(seat.ws, {
      t: 'room', room: room.code, color, token: seat.token, history: room.history,
      over: room.over, ready: Boolean(room.seats[other(color)].ws), met: room.met, mic: room.seats[other(color)].mic, lan,
      host: seat === room.host, wait: room.met ? null : Math.max(0, room.ends - Date.now()), ...face(room),
    });
  }

  // Đồng hồ và việc còn chờ ai bấm nút, gửi kèm mọi tin có thể làm đổi giờ.
  const face = (room) => ({ clock: room.clock.state(Date.now()), hold: room.hold });

  // Đặt hẹn đúng lúc hết giờ, kể cả khi người chơi đã rớt mạng.
  function arm(room) {
    clearTimeout(room.timer);
    const { clock } = room;
    if (room.over || !clock.run || clock.free) return;
    const now = Date.now();
    const ms = clock.left(clock.run, now) + Math.max(0, clock.since - now);
    room.timer = setTimeout(() => flag(room), ms + 5);
    room.timer.unref?.();
  }
  function flag(room) {
    const c = room.clock.run;
    if (room.over || !c || room.clock.left(c, Date.now()) > 0) return arm(room);
    end(room, flagged(room.chess, c));
    both(room, { t: 'over', over: room.over, ...face(room) });
  }
  function end(room, over) {
    room.over = over;
    room.hold = null;
    room.clock.stop(Date.now());
    clearTimeout(room.timer);
  }
  function go(room, delay) {
    if (room.over || !room.met || room.clock.run) return;
    room.clock.start(room.hold ?? room.chess.turn(), Date.now(), delay);
    arm(room);
  }

  function sit(ws, room, color) {
    const seat = room.seats[color];
    if (seat.ws && seat.ws !== ws) { seat.ws.me = null; seat.ws.close(4000, 'replaced'); }
    seat.ws = ws;
    seat.used = true;
    ws.me = { room, color };
    room.seen = Date.now();
    const first = !room.met;
    if (room.seats.w.ws && room.seats.b.ws) { room.met = true; clearTimeout(room.expire); }
    go(room, first ? COUNTDOWN : 0);
    sync(room, color);
    send(room.seats[other(color)].ws, { t: 'peer', on: true, ...face(room) });
  }

  // Hủy phòng chưa vào trận, báo cho ai còn ngồi trong đó.
  function drop(room, text) {
    clearTimeout(room.expire);
    rooms.delete(room.code);
    for (const c of ['w', 'b']) {
      const { ws } = room.seats[c];
      if (!ws) continue;
      ws.me = null;
      send(ws, { t: 'error', text });
    }
  }

  // hold: bên đã đi xong nhưng chưa bấm đồng hồ.
  const fresh = (key) => ({ chess: new Chess(), history: [], over: null, again: new Set(), hold: null, clock: new Clock(key) });

  const on = {
    create(ws, m) {
      if (ws.me) return;
      if (rooms.size >= MAX_ROOMS) return send(ws, { t: 'error', text: 'Máy chủ đang quá đông, thử lại sau.' });
      let code;
      do code = Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); while (rooms.has(code));
      const seat = () => ({ ws: null, token: randomBytes(12).toString('hex'), used: false, mic: false });
      const room = { code, seats: { w: seat(), b: seat() }, met: false, seen: Date.now(), ends: Date.now() + wait, ...fresh(String(m.time)) };
      rooms.set(code, room);
      room.expire = setTimeout(() => drop(room, 'Chờ lâu không ai vào nên phòng đã tự hủy. Tạo phòng mới rồi gửi lại link nhé.'), wait);
      room.expire.unref?.();
      const color = randomInt(2) ? 'w' : 'b';
      room.host = room.seats[color];
      sit(ws, room, color);
    },
    join(ws, m) {
      if (ws.me) return;
      const room = rooms.get(String(m.room).toUpperCase());
      if (!room) return send(ws, { t: 'error', text: 'Không có phòng này, hoặc phòng đã đóng.' });
      // Có thẻ cũ thì về đúng ghế cũ; không thì ngồi vào ghế chưa ai nhận. Chủ phòng hay rời máy
      // để gửi link nên ghế của họ chỉ nhường sau cùng, kẻo họ quay lại là đá người mới vào ra.
      const empty = ['w', 'b'].filter((c) => !room.seats[c].ws);
      const color = ['w', 'b'].find((c) => room.seats[c].token === m.token)
        ?? empty.find((c) => !room.seats[c].used) ?? empty.find((c) => room.seats[c] !== room.host) ?? empty[0];
      if (!color) return send(ws, { t: 'error', text: 'Phòng đã đủ 2 người.' });
      sit(ws, room, color);
    },
    // Thoát khi chưa vào trận: chủ phòng thì hủy luôn phòng, khách thì trả lại ghế.
    leave(ws) {
      const { room, color } = ws.me ?? {};
      if (!room || room.met) return;
      const seat = room.seats[color];
      ws.me = null;
      seat.ws = null;
      if (seat === room.host) return drop(room, 'Chủ phòng đã hủy phòng.');
      seat.used = false;
      send(room.host.ws, { t: 'peer', on: false, ...face(room) });
    },
    ping(ws) { send(ws, { t: 'pong' }); },
    move(ws, m) {
      const { room, color } = ws.me ?? {};
      if (!room) return;
      const mv = { from: String(m.from), to: String(m.to), promotion: m.promotion ? String(m.promotion) : undefined };
      if (room.over || room.hold || !room.met || room.chess.turn() !== color) return sync(room, color);
      try { room.chess.move(mv); } catch { return sync(room, color); }
      room.history.push(mv);
      const over = outcome(room.chess);
      if (over) end(room, over);
      else room.hold = color; // giờ của người vừa đi vẫn chạy cho tới khi bấm nút
      both(room, { t: 'move', move: mv, over: room.over, ...face(room) });
    },
    press(ws) {
      const { room, color } = ws.me ?? {};
      if (!room || room.over || room.hold !== color) return;
      if (room.clock.left(color, Date.now()) <= 0) return flag(room);
      room.hold = null;
      room.clock.press(Date.now());
      arm(room);
      both(room, { t: 'press', by: color, ...face(room) });
    },
    state(ws, m) {
      const { room, color } = ws.me ?? {};
      if (!room) return;
      const nums = (a, n) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
      if (!nums(m.h, 31) || !Array.isArray(m.p) || m.p.length > 32 || !m.p.every((p) => nums(p, 8))) return;
      const p = !room.hold && room.chess.turn() === color && m.ply === room.history.length ? m.p : [];
      send(room.seats[other(color)].ws, { t: 'state', h: m.h, p });
    },
    // Gửi lại cho cả người viết, để ai cũng thấy đúng cái đã tới nơi.
    chat(ws, m) {
      const { room, color } = ws.me ?? {};
      const text = [...String(m.text ?? '').replace(/\s+/g, ' ').trim()].slice(0, CHAT_MAX).join('');
      if (!room?.met || !text) return;
      if (!allow(ws, 'chat', 6, 5000)) return send(ws, { t: 'unsent', text, why: 'Nhắn chậm lại chút.' });
      if (!room.seats[other(color)].ws) return send(ws, { t: 'unsent', text, why: 'Đối thủ đang mất kết nối, tin chưa gửi được.' });
      both(room, { t: 'chat', by: color, text });
    },
    mic(ws, m) {
      const { room, color } = ws.me ?? {};
      if (!room) return;
      room.seats[color].mic = Boolean(m.on);
      send(room.seats[other(color)].ws, { t: 'mic', on: room.seats[color].mic });
    },
    resign(ws) {
      const { room, color } = ws.me ?? {};
      if (!room || room.over || !room.met) return;
      end(room, { winner: other(color), reason: 'Đối thủ xin thua' });
      both(room, { t: 'over', over: room.over, ...face(room) });
    },
    again(ws) {
      const { room, color } = ws.me ?? {};
      if (!room?.over) return;
      room.again.add(color);
      if (room.again.size < 2) return send(room.seats[other(color)].ws, { t: 'again' });
      Object.assign(room, fresh(room.clock.key));
      room.seats = { w: room.seats.b, b: room.seats.w }; // ván mới đổi màu quân
      go(room, COUNTDOWN);
      for (const c of ['w', 'b']) {
        if (room.seats[c].ws) room.seats[c].ws.me.color = c;
        sync(room, c);
      }
    },
  };

  // Đếm số lần trong một khoảng thời gian, quá thì chặn.
  function allow(ws, what, max, ms) {
    const now = Date.now();
    const c = ws.used[what] ??= { at: now, n: 0 };
    if (now - c.at > ms) Object.assign(c, { at: now, n: 0 });
    return ++c.n <= max;
  }
  // Tiếng nói chỉ chuyển tiếp, không lưu. Mạng bên nghe đang nghẽn thì bỏ gói chứ không để dồn lại thành trễ.
  function voice(ws, raw) {
    const { room, color } = ws.me ?? {};
    if (!room?.met || !room.seats[color].mic || raw.length > VOICE_MAX || !allow(ws, 'voice', VOICE_RATE, 1000)) return;
    const to = room.seats[other(color)].ws;
    if (to?.readyState === 1 && to.bufferedAmount < 32 * 1024) to.send(raw, { binary: true });
  }

  wss.on('connection', (ws) => {
    ws.alive = true;
    ws.used = {};
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('message', (raw, binary) => {
      if (binary) return voice(ws, raw);
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      if (m && Object.hasOwn(on, m.t)) on[m.t](ws, m);
    });
    ws.on('close', () => {
      if (!ws.me) return;
      const { room, color } = ws.me;
      if (room.seats[color].ws !== ws) return;
      room.seats[color].ws = null;
      room.seats[color].mic = false;
      room.seen = Date.now();
      send(room.seats[other(color)].ws, { t: 'peer', on: false, ...face(room) });
      // Cả hai cùng mất kết nối thì thường là lỗi mạng, dừng giờ chờ người quay lại.
      if (!room.seats.w.ws && !room.seats.b.ws) { room.clock.stop(Date.now()); clearTimeout(room.timer); }
    });
  });

  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
    for (const [code, r] of rooms) {
      if (!r.seats.w.ws && !r.seats.b.ws && Date.now() - r.seen > IDLE) rooms.delete(code);
    }
  }, 15000);
  server.on('close', () => clearInterval(beat));
  return { rooms, wss };
}
