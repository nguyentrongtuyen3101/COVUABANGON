// Bot dùng đúng các thao tác của người chơi để đi một đoạn ván cờ thật.
import { createSim } from '../src/sim.js';
import { Game, squarePos } from '../src/game.js';
import { CLOCK, HAND, PHYS, PIECES } from '../src/config.js';
import { FINGERS } from '../src/hand.js';

const GRIP = { p: 0.36, r: 0.5, n: 0.36, b: 0.55, q: 0.7, k: 0.75 };
const HIGH = 2.3;
let failed = false;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'OK  ' : 'FAIL'} ${name} ${extra}`); if (!cond) failed = true; };

const game = new Game();
const sim = await createSim(game, 'w');
const hand = sim.hand;
const wait = (s) => { for (let i = 0; i < s / PHYS.dt; i++) sim.step(); };
const grip = (on) => FINGERS.forEach((f) => hand.press(f, on));
function go(x, y, z, speed = 2.5) {
  for (let i = 0; i < 6000; i++) {
    const d = [x - hand.target.x, y - hand.target.y, z - hand.target.z];
    const l = Math.hypot(...d);
    if (l < 1e-3) break;
    const k = Math.min(1, (speed * PHYS.dt) / l);
    hand.move(...d.map((q) => q * k));
    sim.step();
  }
  wait(0.25);
}
const piece = (sq) => sim.pieces.find((p) => p.man.square === sq);
function pick(p) {
  go(hand.target.x, HIGH, hand.target.z);
  go(p.pos.x, HIGH, p.pos.z);
  go(p.pos.x, GRIP[p.type], p.pos.z, 1.2);
  grip(true);
  wait(0.8);
  go(hand.target.x, HIGH, hand.target.z, 1.5);
}
function put(p, x, z) {
  for (let i = 0; i < 3; i++) go(hand.target.x + x - p.pos.x, HIGH, hand.target.z + z - p.pos.z, 1.5);
  go(hand.target.x, hand.target.y - p.pos.y + 0.02, hand.target.z, 1);
  grip(false);
  wait(0.7);
  go(hand.target.x, HIGH, hand.target.z, 1.5);
}
function turn() { sim.live = true; sim.arrange(); wait(1); }

function play(from, to) {
  turn();
  const p = piece(from);
  const victim = piece(to);
  if (victim) { pick(victim); put(victim, 5.8, 4.6); }
  pick(p);
  const lifted = p.pos.y > 1;
  const { x, z } = squarePos(to);
  put(p, x, z);
  const ev = sim.events.splice(0);
  const good = ev.length === 1 && ev[0].type === 'move' && ev[0].to === to;
  ok(`${PIECES[p.type].name} ${from}-${to}${victim ? ' (ăn quân)' : ''}`, lifted && good, good ? '' : JSON.stringify({ lifted, ev, pos: p.pos }));
  game.play({ from, to });
}

turn();
ok('32 quân đứng yên khi bật vật lý', sim.physical && sim.pieces.every((p) => sim.upright(p) > 0.999));
{ // Đi sai luật
  const p = piece('e2');
  pick(p);
  const { x, z } = squarePos('e5');
  put(p, x, z);
  ok('đặt sai luật bị báo', sim.events.splice(0)[0]?.why?.includes('không đi được'));
  turn();
  ok('sau đó quân về chỗ cũ', Math.abs(p.pos.z - 2.5) < 0.02);
}
{ // Thả rơi từ trên cao
  const p = piece('b1');
  pick(p);
  hand.tilt(0.7, 0.3);
  go(0.5, 2.9, 0);
  grip(false);
  // Quân có thể lắc lư vài giây, nhưng kiểu gì cũng phải có kết luận, không được kẹt lượt.
  for (let t = 0; t < 6 && !sim.events.length; t += 0.1) wait(0.1);
  ok('thả rơi thì nước đi không được tính', sim.events.splice(0)[0]?.type === 'bad');
  hand.pitch = hand.roll = 0;
}
// Người thật hay chơi cẩu thả: nhấc thấp, kéo lê, hoặc chưa buông hết ngón. Lượt vẫn phải kết thúc.
for (const [name, lift, keep] of [['nhấc thấp', 0.08, null], ['kéo lê', 0, null], ['còn giữ một ngón', 1, 'thumb']]) {
  turn();
  const p = piece('e2');
  go(p.pos.x, HIGH, p.pos.z);
  go(p.pos.x, GRIP.p, p.pos.z, 1.2);
  grip(true);
  wait(0.8);
  go(hand.target.x, hand.target.y + lift, hand.target.z, 1);
  go(hand.target.x, hand.target.y, hand.target.z - 2, 1);
  go(hand.target.x, hand.target.y - p.pos.y + 0.02, hand.target.z, 1);
  FINGERS.forEach((f) => hand.press(f, f === keep));
  wait(2);
  const ev = sim.events.splice(0);
  ok(`${name} vẫn kết thúc lượt`, ev.length === 1 && ev[0].type === 'move' && ev[0].to === 'e4', JSON.stringify(ev));
  grip(false);
}
for (const m of ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5e5', 'f1e2', 'c8g4', 'g1f3', 'g4f3', 'e1g1']) play(m.slice(0, 2), m.slice(2));
ok('nhập thành thì xe tự về f1', game.at('f1')?.type === 'r');
ok('quân bị ăn nằm ngoài bàn', game.men.filter((m) => m.grave >= 0).length === 3);
console.log(`     số quân bị gạt đổ trên đường đi: ${sim.knocked}`);
{ // Bấm đồng hồ bằng tay thật: tự hạ ngón xuống nút, rồi để máy vươn tay bấm hộ
  const button = () => sim.events.splice(0).filter((e) => e.type === 'button').length;
  turn();
  sim.live = false;
  sim.freeze();
  go(CLOCK.x + 0.24, 2, CLOCK.button.z + 0.5);
  const before = button();
  go(CLOCK.x + 0.24, CLOCK.button.y - 0.3, CLOCK.button.z + 0.5, 1.5);
  ok('hạ ngón tay xuống nút là bấm đồng hồ, đúng một lần', before === 0 && button() === 1);
  const tip = hand.fingers[1].body.translation().y - HAND.bone2 / 2 - HAND.tipRadius;
  ok('nút cứng, ngón tay không xuyên qua', Math.abs(tip - CLOCK.button.y) < 0.05, tip.toFixed(3));
  go(CLOCK.x + 0.24, 2, CLOCK.button.z + 0.5);
  for (const [x, z] of [[-3.5, -3.5], [3.9, 5.3], [0, 0]]) {
    go(x, 2.1, z);
    hand.slap();
    let t = 0;
    let at = 0;
    for (; hand.auto && t < 5; t += PHYS.dt) { sim.step(); if (!at && sim.events.length) at = t; }
    ok(`tự vươn tay bấm từ (${x}, ${z})`, button() === 1 && at > 0 && t < 3, `chạm nút sau ${at.toFixed(2)} giây, rút về sau ${t.toFixed(2)} giây`);
  }
}
{
  const t = performance.now();
  turn();
  for (let i = 0; i < 480; i++) sim.step();
  console.log(`     ${((performance.now() - t) / 3).toFixed(0)} ms máy cho mỗi giây mô phỏng`);
}
process.exit(failed ? 1 : 0);
