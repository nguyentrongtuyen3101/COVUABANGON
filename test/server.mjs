// Kiểm tra trọng tài: vào phòng, lượt đi, luật, đồng hồ, mất mạng rồi vào lại, đấu lại.
import { createServer } from 'node:http';
import { WebSocket } from 'ws';
import { Chess } from 'chess.js';
import { attachRooms } from '../server/rooms.js';
import { Clock } from '../src/clock.js';
import { flagged } from '../src/game.js';
import { decode, encode, Gate } from '../src/voice.js';

let failed = false;
const ok = (name, cond) => { console.log(`${cond ? 'OK  ' : 'FAIL'} ${name}`); if (!cond) failed = true; };
const server = createServer();
const { rooms } = attachRooms(server);
await new Promise((r) => server.listen(0, r));

async function client() {
  const ws = new WebSocket(`ws://localhost:${server.address().port}/ws`);
  const box = [];
  ws.on('message', (m, binary) => box.push(binary ? { t: 'voice', bytes: m } : JSON.parse(m)));
  await new Promise((r) => ws.on('open', r));
  return {
    ws, box,
    send: (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)),
    async get(t) {
      for (let i = 0; i < 450; i++) {
        const k = box.findIndex((m) => m.t === t);
        if (k >= 0) return box.splice(k, 1)[0];
        await new Promise((r) => setTimeout(r, 10));
      }
      return null;
    },
  };
}

const a = await client();
a.send({ t: 'create', time: 'nhanh' });
const ra = await a.get('room');
ok('tạo phòng', /^[A-Z2-9]{6}$/.test(ra.room) && !ra.ready);
let b = await client();
b.send({ t: 'join', room: ra.room.toLowerCase() });
const rb = await b.get('room');
ok('người thứ hai vào, khác màu', rb.ready && rb.color !== ra.color && (await a.get('peer')).on);
const c = await client();
c.send({ t: 'join', room: ra.room });
ok('người thứ ba bị từ chối', (await c.get('error')).text.includes('đủ 2'));
c.send({ t: 'join', room: 'XXXXXX' });
ok('mã phòng sai bị từ chối', (await c.get('error')).text.includes('Không có'));

// Chủ phòng chuyển sang ứng dụng khác để gửi link: điện thoại ngắt kết nối, bạn vào đúng lúc đó.
let stolen = 0;
for (let i = 0; i < 12; i++) {
  const h = await client();
  h.send({ t: 'create', time: 'nhanh' });
  const rh = await h.get('room');
  h.ws.close();
  while (rooms.get(rh.room).seats[rh.color].ws) await new Promise((r) => setTimeout(r, 2));
  const g = await client();
  g.send({ t: 'join', room: rh.room });
  const rg = await g.get('room');
  const h2 = await client();
  h2.send({ t: 'join', room: rh.room, token: rh.token });
  const back = await h2.get('room');
  if (rg.color === rh.color || rg.token === rh.token || !back.ready || !rooms.get(rh.room).met) stolen++;
  g.ws.close(); h2.ws.close();
}
ok(`chủ phòng tạm rời máy thì ghế vẫn được giữ (${stolen}/12 lần bị chiếm)`, stolen === 0);

{
  const h = await client();
  h.send({ t: 'create', time: 'nhanh' });
  const rh = await h.get('room');
  ok('phòng chờ báo còn bao lâu thì tự hủy', rh.host && rh.wait > 590e3 && rh.wait <= 600e3);
  h.ws.close();
  while (rooms.get(rh.room).seats[rh.color].ws) await new Promise((r) => setTimeout(r, 2));
  const g = await client();
  g.send({ t: 'join', room: rh.room });
  const rg = await g.get('room');
  ok('khách vào lúc chủ phòng vắng thì ngồi chờ', !rg.host && !rg.met && !rg.ready);
  g.send({ t: 'leave' });
  g.send({ t: 'join', room: rh.room });
  ok('khách rời phòng chờ rồi vào lại được', (await g.get('room')).color === rg.color);
  const h2 = await client();
  h2.send({ t: 'join', room: rh.room, token: rh.token });
  await h2.get('room');
  h2.send({ t: 'leave' });
  await new Promise((r) => setTimeout(r, 40));
  ok('đã vào trận thì không hủy phòng được', rooms.has(rh.room));
  h2.ws.close(); g.ws.close();

  const h3 = await client();
  h3.send({ t: 'create', time: 'nhanh' });
  const r3 = await h3.get('room');
  h3.send({ t: 'leave' });
  h3.send({ t: 'create', time: 'nhanh' });
  const r4 = await h3.get('room');
  ok('chủ phòng hủy được và tạo phòng khác ngay', !rooms.has(r3.room) && rooms.has(r4.room));
  h3.ws.close();

  const s2 = createServer();
  const quick = attachRooms(s2, [], 150);
  await new Promise((r) => s2.listen(0, r));
  const open = async (msg) => {
    const ws = new WebSocket(`ws://localhost:${s2.address().port}/ws`), got = [];
    ws.on('message', (m) => got.push(JSON.parse(m)));
    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify(msg));
    while (!got.length) await new Promise((r) => setTimeout(r, 5));
    return { ws, got };
  };
  const lone = await open({ t: 'create' });
  const pair = await open({ t: 'create' });
  const mate = await open({ t: 'join', room: pair.got[0].room });
  await new Promise((r) => setTimeout(r, 300));
  ok('không ai vào thì phòng tự hủy và báo cho chủ phòng', !quick.rooms.has(lone.got[0].room) && lone.got.at(-1).text?.includes('tự hủy'));
  ok('đủ hai người thì phòng không tự hủy', quick.rooms.has(pair.got[0].room));
  [lone, pair, mate].forEach((x) => x.ws.terminate());
  s2.close();
}

let [w, k] = ra.color === 'w' ? [a, b] : [b, a];
k.send({ t: 'move', from: 'e7', to: 'e5' });
ok('chưa tới lượt thì không đi được', (await k.get('room')).history.length === 0);
w.send({ t: 'move', from: 'e2', to: 'e5' });
ok('nước sai luật bị chặn', (await w.get('room')).history.length === 0);
w.send('{hỏng'); w.send({ t: 'constructor' }); w.send({ t: 'state', h: ['x'], p: [] });
w.send({ t: 'state', h: Array(31).fill(1), p: [[0, 1, 1, 1, 0, 0, 0, 1]], ply: 0 });
ok('tư thế tay và quân được chuyển sang đối thủ', (await k.get('state')).p.length === 1);
k.send({ t: 'state', h: Array(31).fill(1), p: [[0, 1, 1, 1, 0, 0, 0, 1]], ply: 0 });
ok('không phải lượt thì không dời được quân', (await w.get('state')).p.length === 0);

const room = rooms.get(ra.room);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
ok('đếm ngược xong mới tính giờ trắng', room.clock.run === 'w' && room.clock.left('w', Date.now()) === 300e3 && room.clock.since > Date.now());
room.clock.since = Date.now(); // bỏ qua phần đếm ngược cho test nhanh
w.send({ t: 'press' });
await wait(40);
ok('chưa đi quân thì bấm đồng hồ không có tác dụng', room.clock.run === 'w' && !room.hold);
w.send({ t: 'move', from: 'f2', to: 'f3' });
const m1 = await k.get('move');
ok('đi xong chưa bấm thì giờ mình vẫn chạy', m1.hold === 'w' && m1.clock.run === 'w');
k.box.length = 0;
k.send({ t: 'move', from: 'e7', to: 'e5' });
ok('đối thủ chưa bấm đồng hồ thì chưa được đi', (await k.get('room')).history.length === 1);
k.send({ t: 'press' });
await wait(40);
ok('không bấm hộ đồng hồ được', room.hold === 'w');
w.send({ t: 'press' });
const p1 = await k.get('press');
ok('bấm xong thì đổi giờ, thời gian đã dùng mất luôn', p1.clock.run === 'b' && p1.hold === null && p1.clock.w > 299e3 && p1.clock.w < 300e3);
w.box.length = 0;
for (const [who, from, to] of [[k, 'e7', 'e5'], [w, 'g2', 'g4']]) {
  who.send({ t: 'move', from, to });
  await w.get('move'); await k.get('move');
  who.send({ t: 'press' });
  await w.get('press'); await k.get('press');
}
const bColor = rb.color;
b.ws.close();
ok('báo khi đối thủ rớt mạng', (await a.get('peer')).on === false);
b = await client();
b.send({ t: 'join', room: ra.room, token: rb.token });
const back = await b.get('room');
ok('vào lại đúng ghế, còn nguyên ván', back.color === bColor && back.history.length === 3 && back.clock.run === 'b');
[w, k] = ra.color === 'w' ? [a, b] : [b, a];
k.send({ t: 'move', from: 'd8', to: 'h4' });
const mate = await w.get('move');
ok('chiếu hết thì đen thắng ngay, khỏi bấm đồng hồ', mate.over?.winner === 'b' && mate.clock.run === null);
w.send({ t: 'again' });
ok('mời đấu lại', Boolean(await k.get('again')));
k.send({ t: 'again' });
const nw = await w.get('room');
ok('ván mới đổi màu quân', nw.color === 'b' && nw.history.length === 0 && nw.over === null && nw.clock.w === 300e3);
{ // Cả hai cùng rớt mạng thì dừng giờ, có người quay lại thì chạy tiếp
  room.clock.since = Date.now();
  const tokens = { w: room.seats.w.token, b: room.seats.b.token };
  a.ws.close(); b.ws.close();
  await wait(60);
  const left = room.clock.left('w', Date.now());
  await wait(120);
  ok('cả hai rớt mạng thì đồng hồ dừng', room.clock.run === null && room.clock.left('w', Date.now()) === left);
  const x = await client();
  x.send({ t: 'join', room: ra.room, token: tokens.w });
  ok('quay lại thì đồng hồ chạy tiếp', (await x.get('room')).clock.run === 'w');
  // Đi xong nhưng bấm muộn: giờ đã hết trong lúc chờ
  x.send({ t: 'move', from: 'e2', to: 'e4' });
  await x.get('move');
  room.clock.bank.w = Date.now() - room.clock.since;
  x.send({ t: 'press' });
  const late = await x.get('over');
  ok('hết giờ rồi mới bấm thì không cứu được', late?.over.reason === 'Hết giờ' && late.over.winner === 'b' && late.clock.w === 0);
  x.ws.terminate();
}
{ // Không đụng gì, đồng hồ tự chạy về 0
  const [x, y] = [await client(), await client()];
  x.send({ t: 'create', time: 'nhanh' });
  const r = rooms.get((await x.get('room')).room);
  r.clock.bank = { w: 80, b: 80 };
  const real = Date.now;
  y.send({ t: 'join', room: r.code });
  await y.get('room');
  ok('không ai đụng gì thì hết giờ tự xử thua', (await y.get('over'))?.over.winner === 'b' && Date.now === real);
  const z = new Clock('de');
  z.start('w', 0);
  ok('đồng hồ tính đúng từng mili giây', z.left('w', 1500) === 598500 && (z.press(2000), z.left('w', 9e9) === 608000 && z.left('b', 3000) === 599000));
  const lone = new Chess('8/8/4k3/8/8/4K2Q/8/8 w - - 0 1');
  ok('hết giờ mà bên kia trơ vua thì hoà', flagged(lone, 'w').winner === null && flagged(lone, 'b').winner === 'w');
  x.ws.terminate(); y.ws.terminate();
}
{ // Nhắn tin và nói chuyện
  const [x, y] = [await client(), await client()];
  const count = (who, t) => who.box.filter((m) => m.t === t).length;
  x.send({ t: 'create', time: 'nhanh' });
  const rx = await x.get('room');
  x.send({ t: 'chat', text: 'có ai không' });
  await wait(40);
  ok('chưa có đối thủ thì chưa nhắn được', count(x, 'chat') === 0);
  y.send({ t: 'join', room: rx.room });
  const ry = await y.get('room');
  x.send({ t: 'chat', text: '  chào\n <b>bạn</b> 🙂 ' });
  const [cx, cy] = [await x.get('chat'), await y.get('chat')];
  ok('tin nhắn tới cả hai bên, ghi đúng người gửi', cy.text === 'chào <b>bạn</b> 🙂' && cy.by === rx.color && cx.text === cy.text);
  x.send({ t: 'chat', text: '   ' }); x.send({ t: 'chat' }); x.send({ t: 'chat', text: '🙂'.repeat(500) });
  ok('tin trống bị bỏ, tin dài bị cắt', [...(await y.get('chat')).text].length === 200 && count(y, 'chat') === 0);
  for (let i = 0; i < 12; i++) x.send({ t: 'chat', text: `${i}` });
  ok('nhắn dồn dập thì bị chặn bớt và báo lại', Boolean(await x.get('unsent')) && count(y, 'chat') < 7);
  const bit = encode(new Float32Array(640).fill(0.3));
  x.ws.send(bit);
  await wait(40);
  ok('chưa bật mic thì tiếng không được chuyển', count(y, 'voice') === 0);
  x.send({ t: 'mic', on: true });
  ok('đối thủ biết mình bật mic', (await y.get('mic')).on === true);
  x.ws.send(bit); x.ws.send(new Uint8Array(5000));
  const got = await y.get('voice');
  await wait(40);
  ok('tiếng tới nguyên vẹn, gói quá cỡ bị bỏ', Buffer.compare(got.bytes, Buffer.from(bit)) === 0 && count(y, 'voice') === 0 && count(x, 'voice') === 0);
  for (let i = 0; i < 200; i++) x.ws.send(bit);
  await wait(80);
  ok('gửi tiếng dồn dập thì bị chặn bớt', count(y, 'voice') <= 60);
  y.ws.close();
  await x.get('peer'); // lúc vào phòng
  x.box.length = 0;
  await wait(5100);
  x.send({ t: 'chat', text: 'đâu rồi' });
  ok('đối thủ rớt mạng thì báo tin chưa gửi được', (await x.get('unsent')).text === 'đâu rồi');
  const z = await client();
  z.send({ t: 'join', room: rx.room, token: ry.token });
  ok('vào lại vẫn biết đối thủ đang bật mic', (await z.get('room')).mic === true);
  x.ws.terminate(); z.ws.terminate();
  const tone = Float32Array.from({ length: 640 }, (_, i) => 0.4 * Math.sin(i * 0.2));
  const back2 = decode(encode(tone));
  const noise = Math.hypot(...tone.map((v, i) => v - back2[i])) / Math.hypot(...tone);
  ok('nén rồi giải nén tiếng gần như không đổi', noise < 0.03);
  const gate = new Gate();
  const hush = () => Float32Array.from({ length: 640 }, () => (Math.random() - 0.5) * 0.004);
  let quiet = 0;
  for (let i = 0; i < 100; i++) quiet += gate.push(hush()).length;
  const first = gate.push(tone).length;
  let after = 0;
  for (let i = 0; i < 50; i++) after += gate.push(hush()).length;
  ok('im lặng không gửi, mở cổng kèm gói trước, nói xong thì ngừng', quiet === 0 && first === 2 && after > 5 && after < 15);
}
[a, b, c].forEach((x) => x.ws.terminate());
server.close();
if (failed) process.exit(1);
