import { Quaternion, Vector3 } from 'three';
import { createSim } from './sim.js';
import { Game, flagged, outcome, squareAt } from './game.js';
import { View } from './view.js';
import { Sound } from './sound.js';
import { Net } from './net.js';
import { Clock, COUNTDOWN, TIMES, showTime } from './clock.js';
import { BOUNDS, PHYS, PIECES } from './config.js';
import { isTouch, setupTouch } from './touch.js';
import { Voice } from './voice.js';

const $ = (id) => document.getElementById(id);
const KEYS = { KeyD: 'middle', KeyF: 'index', Space: 'thumb' };
const LABEL = { middle: ['D', 'Ngón giữa'], index: ['F', 'Ngón trỏ'], thumb: ['Cách', 'Ngón cái'] };
const NAME = { w: 'Trắng', b: 'Đen' };
const MOVE = 0.0045; // độ nhạy chuột
const LIFT = 0.005;
const TILT = 0.004;
const HURRY = 30000; // còn ít hơn mức này thì báo động
const other = (c) => (c === 'w' ? 'b' : 'w');

const canvas = $('stage');
const sound = new Sound();
await Promise.all(['700 27px', '900 27px'].map((f) => document.fonts.load(`${f} "Big Shoulders Display"`, 'abcĐồ8')));
const view = new View(canvas);
let game = new Game();
const sim = await createSim(game, 'w');

let mode = null;        // null: ở sảnh, 'solo', 'online'
let color = 'w';
let over = null;
let pending = null;     // nước đi đang chờ trọng tài hoặc chờ chọn quân phong cấp
let clock = new Clock();
let hold = null;        // bên đã đi xong nhưng chưa bấm đồng hồ
let pressed = false;    // mình đã bấm, đang chờ trọng tài ghi nhận
let early = false;      // bấm sớm khi quân còn chưa đứng yên: nước đi tính xong là bấm luôn
let slapping = false;
let foe = { here: false, hand: null, goal: null };
let buttons = 0;
let noteUntil = 0;

const now = () => performance.now();
const met = () => mode === 'solo' || (mode === 'online' && foe.met);
const started = () => clock.run && now() >= clock.since;
const myTurn = () => Boolean(met() && !over && !pending && !hold && started() && (mode === 'solo' || game.turn === color));
const mustPress = () => Boolean(hold && !over && !pressed && (mode === 'solo' || hold === color));

$('keys').innerHTML = Object.entries(LABEL).map(([f, [k, n]]) =>
  `<div class="key" id="k-${f}" data-f="${f}"><b>${k}</b><small>${n.replace('Ngón ', '<span>Ngón </span>')}</small><u></u></div>`).join('');
$('choices').innerHTML = [['q', 'Hậu'], ['r', 'Xe'], ['b', 'Tượng'], ['n', 'Mã']]
  .map(([t, n]) => `<button data-t="${t}">${n}</button>`).join('');
$('times').insertAdjacentHTML('beforeend', Object.entries(TIMES).map(([k, t]) =>
  `<label><input type="radio" name="time" value="${k}" ${k === 'vua' ? 'checked' : ''}><span>${t.name}${t.inc ? ` <small>+${t.inc / 1000} giây mỗi nước</small>` : ''}</span></label>`).join(''));
const timeKey = () => document.querySelector('[name=time]:checked').value;

function show(id) {
  for (const p of ['lobby', 'wait', 'promo', 'end']) $(p).hidden = p !== id;
  const play = met();
  for (const p of ['hud', 'keys', 'tools', 'lift', 'resign']) $(p).hidden = !play;
  if (over || id === 'promo') $('resign').hidden = true;
  for (const p of ['talk', 'mic']) $(p).hidden = mode !== 'online' || !play;
  if (id && document.pointerLockElement) document.exitPointerLock();
}
const covered = () => ['lobby', 'wait', 'promo', 'end'].some((p) => !$(p).hidden);

function say(text, seconds = 3) {
  $('note').textContent = text;
  $('note').classList.add('on');
  noteUntil = now() + seconds * 1000;
}
function shout(text) {
  const el = $('big');
  el.textContent = text;
  el.classList.remove('go');
  void el.offsetWidth; // ép trình duyệt chạy lại hoạt ảnh từ đầu
  el.classList.add('go');
}
// Nét mặt của nhân vật, tự trở lại bình thường sau vài giây.
function feel(c, face, seconds = 2.5, kick = 0) {
  const p = view.people[c];
  if (!p) return;
  Object.assign(p.want, { smile: 0, frown: 0, shock: 0 }, face);
  p.kick = Math.max(p.kick, kick);
  clearTimeout(p.calm);
  if (seconds) p.calm = setTimeout(() => Object.assign(p.want, { smile: 0, frown: 0, shock: 0 }), seconds * 1000);
}

function grab() {
  sound.start();
  if (isTouch()) return;
  // Trình duyệt từ chối khoá chuột thì vẫn chơi được, chỉ là tay dừng ở mép màn hình.
  try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* như trên */ }
}

// Bắt đầu hoặc đồng bộ lại cả ván từ danh sách nước đã đi.
function load(history, seat) {
  game = new Game(history);
  sim.load(game);
  if (seat !== color || !mode) { sim.seat(seat); view.setSeat(seat, view.lobby); }
  color = seat;
  pending = null;
  hold = null;
  pressed = early = slapping = false;
  over = null;
  sound.tension(0);
  sent.clear();
  for (const c of ['w', 'b']) feel(c, {}, 0);
}

function solo() {
  load([], 'w');
  mode = 'solo';
  sim.both = true;
  clock = new Clock(timeKey());
  clock.start('w', now(), COUNTDOWN);
  view.lobby = false;
  show(null);
  grab();
}

function finish(result) {
  over = result;
  hold = null;
  sound.tension(0);
  clock.stop(now());
  sim.live = false;
  const { winner, reason } = result;
  const mine = winner === color;
  if (winner) {
    const loser = other(winner);
    const king = game.men.find((m) => m.type === 'k' && m.color === loser);
    sim.topple(loser);
    sound.topple();
    setTimeout(() => view.toppled(view.at(king.square)), 640);
    feel(winner, { smile: 1 }, 0);
    feel(loser, { frown: 0.8, shock: 0.4 }, 0, 1);
    setTimeout(() => view.celebrate(winner), 1100);
  } else sim.freeze();
  if (reason.startsWith('Hết giờ')) { sound.flag(); shout('Hết giờ'); } else if (reason === 'Chiếu hết') shout('Chiếu hết');
  const good = mode === 'solo' || mine || !winner;
  setTimeout(() => (good ? sound.win() : sound.lose()), 1300);
  $('result').textContent = !winner ? 'Hoà cờ' : mode === 'solo' ? `${NAME[winner]} thắng` : mine ? 'Bạn thắng' : 'Bạn thua';
  $('reason').textContent = reason === 'Đối thủ xin thua' && !mine ? 'Bạn đã xin thua.' : `${reason}.`;
  $('again').textContent = 'Đấu lại';
  $('again').disabled = false;
  setTimeout(() => { if (over === result) show('end'); }, 3000);
}

// Nước đi đã được chấp nhận: cập nhật thế cờ, các quân tự ngay ngắn lại. Người vừa đi còn phải bấm đồng hồ.
function apply(move, result) {
  const who = game.turn;
  const mv = game.play(move);
  pending = null;
  sim.arrange();
  sent.clear();
  foe.lifted = false;
  view.moved(mv.from, mv.to, who);
  view.placed(mv.to, who);
  sound.place();
  if (mv.captured) {
    view.captured(mv.to, other(who));
    sound.capture();
    feel(who, { smile: 0.7 });
    feel(other(who), { frown: 1 }, 2.5, 0.6);
  }
  if (mv.promotion) { view.crowned(mv.to, who); sound.crown(); }
  if (result) return finish(result);
  hold = who;
  pressed = false;
  if (game.chess.isCheck()) {
    shout('Chiếu');
    view.checked();
    sound.check();
    feel(other(who), { shock: 1 }, 2.2, 1);
  } else if (mode === 'online' && who !== color) say(mv.captured ? `Đối thủ ăn ${PIECES[mv.captured].name} ở ${mv.to}` : `Đối thủ đi ${mv.from} sang ${mv.to}`, 2.5);
  if (early) slap();
  early = false;
}

function submit(move) {
  pending = move;
  if (mode === 'online') {
    net.send({ t: 'move', ...move });
    if (net.ws?.readyState !== 1) say('Mất kết nối, đang nối lại. Nước vừa đi có thể phải đi lại.');
  } else {
    const r = new Game([...game.chess.history({ verbose: true }), move]);
    apply(move, outcome(r.chess));
  }
}

// --- Đồng hồ ---
function ring(c) {
  view.pressed(c);
  sound.press(mode === 'solo' || c === color);
}
function press() {
  if (!mustPress()) return;
  ring(hold);
  pressed = true;
  if (mode === 'online') return net.send({ t: 'press' });
  clock.press(now());
  passed();
}
// Đồng hồ đã sang bên kia.
function passed() {
  hold = null;
  pressed = false;
  if (mode === 'solo') say(`Tới lượt ${NAME[game.turn]}`, 1.8);
  else if (game.turn === color) say('Tới lượt bạn', 2);
}
// Phím Enter hoặc nút trên màn hình: bàn tay tự vươn ra bấm.
function slap() {
  if (mustPress()) { slapping = true; sim.hand.slap(); } else if (pending || sim.lifted) early = true;
  else if (myTurn()) { say('Chưa đi quân mà đã bấm đồng hồ.', 2); sound.bad(); }
}

// --- Mạng ---
function sync(m) {
  if (!m.clock) return;
  clock = Clock.from(m.clock, now());
  hold = m.hold;
}
// Đếm ngược tới lúc phòng chờ tự hủy.
let waitEnds = 0;
function waitTick() {
  const s = Math.max(0, Math.ceil((waitEnds - performance.now()) / 1000));
  $('waitLeft').textContent = `Phòng tự hủy sau ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} nếu ván chưa bắt đầu.`;
}
setInterval(() => { if (!$('wait').hidden) waitTick(); }, 500);
const net = new Net((m) => {
  if (m.t === 'error') { leave(); $('error').textContent = m.text; }
  if (m.t === 'room') {
    foe = { ...foe, here: m.ready, met: m.met, mic: m.mic };
    sim.both = false;
    load(m.history, m.color);
    mode = 'online';
    sync(m);
    view.lobby = !m.met;
    history.replaceState(null, '', `#${m.room}`);
    $('room').textContent = m.room;
    // "localhost" chỉ mở được trên máy này, nên đổi sang địa chỉ trong mạng.
    const local = ['localhost', '127.0.0.1'].includes(location.hostname);
    $('link').value = `${local && m.lan[0] ? m.lan[0] : location.origin}/#${m.room}`;
    $('lanNote').textContent = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|localhost)/.test(new URL($('link').value).hostname)
      ? 'Link này dùng được khi hai máy chung một mạng Wi-Fi hoặc LAN.' : '';
    waitEnds = performance.now() + (m.wait ?? 0);
    $('waitName').textContent = m.host ? 'Chờ đối thủ' : 'Chờ chủ phòng';
    $('waitHost').hidden = $('share').hidden = $('lanNote').hidden = !m.host;
    $('waitGuest').hidden = m.host;
    $('cancel').textContent = m.host ? 'Hủy phòng' : 'Rời phòng';
    waitTick();
    show(m.met ? null : 'wait');
    if (m.over) finish(m.over);
    if (voice.on) net.send({ t: 'mic', on: true }); // nối lại thì báo lại cho máy chủ
  }
  if (m.t === 'peer') {
    const first = m.on && !foe.met;
    foe.here = m.on;
    foe.met ||= m.on;
    if (!m.on) { foe.hand = foe.goal = null; foe.mic = false; }
    sync(m);
    if (first) { view.lobby = false; show(null); say(`Đối thủ đã vào. Bạn cầm quân ${NAME[color].toLowerCase()}.`, 3.5); }
  }
  if (m.t === 'state') {
    foe.goal = m.h;
    foe.hand ??= [...m.h];
    if (game.turn !== color && !hold && sim.tidy >= 1) {
      for (const [id, ...v] of m.p) {
        const p = sim.pieces[id];
        if (p) p.net = v;
        if (p && v[1] > 0.15 && !foe.lifted) { foe.lifted = true; sound.lift(); }
      }
    }
  }
  if (m.t === 'move') {
    for (const p of sim.pieces) p.net = null;
    clock = Clock.from(m.clock, now());
    apply(m.move, m.over);
  }
  if (m.t === 'press') {
    if (m.by !== color) ring(m.by);
    sync(m);
    passed();
  }
  if (m.t === 'over') { sync(m); finish(m.over); }
  if (m.t === 'again') say('Đối thủ muốn đấu lại', 6);
  if (m.t === 'chat') heard(m.text, m.by === color);
  if (m.t === 'unsent') { say(m.why, 4); if (!$('line').value) $('line').value = m.text; }
  if (m.t === 'mic') {
    foe.mic = m.on;
    if (m.on) say(sound.ctx?.state === 'running' ? 'Đối thủ đã bật mic' : 'Đối thủ đã bật mic. Chạm vào màn hình để nghe.', 3);
  }
}, (up) => { if (!up) { pressed = false; say('Mất kết nối, đang nối lại…', 4); } }, (bytes) => voice.play(bytes));

// --- Nói chuyện ---
const voice = new Voice(sound, (bytes) => { if (mode === 'online' && foe.here) net.voice(bytes); });
function showMic() {
  $('mic').setAttribute('aria-pressed', voice.on);
  $('mic').querySelector('span').textContent = voice.on ? 'Tắt mic' : 'Bật mic';
  net.send({ t: 'mic', on: voice.on });
}
voice.onlost = () => { showMic(); say('Mic vừa bị ngắt.', 3); };
async function flipMic() {
  sound.start();
  if ($('mic').disabled) return;
  if (voice.on) voice.stop();
  else {
    $('mic').disabled = true; // đang chờ trình duyệt hỏi quyền
    try { await voice.start(); } catch (e) { say(e.message, 7); }
    $('mic').disabled = false;
  }
  showMic();
}
$('mic').onclick = flipMic;

const fade = {};
function bubble(id, text) {
  const el = $(id);
  el.textContent = text;
  el.classList.toggle('b', color === 'b');
  el.classList.add('on');
  clearTimeout(fade[id]);
  fade[id] = setTimeout(() => el.classList.remove('on'), id === 'mine' ? 3000 : 4500 + text.length * 60);
}
function heard(text, mine) {
  const li = document.createElement('li');
  const who = document.createElement('b');
  who.textContent = mine ? 'Bạn' : 'Đối thủ';
  li.className = mine ? color : other(color);
  li.append(who, text);
  $('log').append(li);
  while ($('log').children.length > 100) $('log').firstChild.remove();
  $('log').scrollTop = 1e6;
  bubble(mine ? 'mine' : 'bubble', text);
  if (mine) return;
  sound.chat();
  $('talk').classList.toggle('new', $('chat').hidden);
}
function openChat(open, back = true) {
  if (open === !$('chat').hidden) return;
  $('chat').hidden = !open;
  $('talk').setAttribute('aria-expanded', open);
  if (open) {
    $('talk').classList.remove('new');
    for (const f of Object.values(KEYS)) if (!isTouch()) sim.hand.press(f, false);
    if (document.pointerLockElement) document.exitPointerLock();
    $('log').scrollTop = 1e6;
    $('line').focus();
  } else {
    $('line').blur();
    if (back && !covered()) grab(); // trả chuột về cho bàn tay
  }
}
$('talk').onclick = () => openChat($('chat').hidden);
$('chat').onsubmit = (e) => {
  e.preventDefault();
  const text = $('line').value.trim();
  $('line').value = '';
  if (text && net.ws?.readyState !== 1) { $('line').value = text; return say('Đang mất kết nối, tin chưa gửi được.', 3); }
  if (text) net.send({ t: 'chat', text });
  openChat(false);
};
$('line').onkeydown = (e) => { if (e.key === 'Escape') openChat(false, false); };
canvas.addEventListener('pointerdown', () => openChat(false, false));
// Bấm vào đâu cũng mở được tiếng, kể cả khi vào thẳng bằng link mời.
addEventListener('pointerup', () => sound.start(), true);

// Bong bóng bám theo đầu đối thủ, miệng nhép theo tiếng nói.
const spot = new Vector3();
function drawTalk() {
  const p = view.people[other(color)];
  const v = mode === 'online' ? voice.level() : 0;
  for (const c of ['w', 'b']) if (view.people[c]) view.people[c].voice = c === other(color) ? Math.min(0.38, v * 0.8) : 0;
  $('ear').hidden = mode !== 'online' || !foe.mic;
  $('ear').style.setProperty('--v', v.toFixed(2));
  if (voice.on) $('mic').style.setProperty('--v', voice.mine.toFixed(2)); else $('mic').style.removeProperty('--v');
  const el = $('bubble');
  if (!el.classList.contains('on') || !p?.headAt) return;
  if (isTouch() && innerHeight > innerWidth) { // màn hình dọc: bên trái đầu đối thủ, dưới hàng nút
    el.style.translate = `10px ${($('corner').getBoundingClientRect().bottom + 8).toFixed(0)}px`;
    return;
  }
  spot.copy(p.headAt).project(view.camera);
  const x = (spot.x + 1) / 2 * innerWidth + Math.min(90, innerWidth * 0.09);
  const y = (1 - spot.y) / 2 * innerHeight - 20;
  const top = $('corner').getBoundingClientRect().bottom + 10;
  el.style.translate = `${Math.max(10, Math.min(x, innerWidth - el.offsetWidth - (isTouch() ? 100 : 10))).toFixed(0)}px ${Math.max(top, Math.min(y, innerHeight * 0.6)).toFixed(0)}px`;
}

const sent = new Map();
let beat = 0;
const round = (v) => Math.round(v * 1000) / 1000;
setInterval(() => {
  if (mode !== 'online' || !foe.here) return;
  // Đang ngồi chờ thì tay gần như đứng yên, gửi thưa đi ba lần cho đỡ tốn mạng.
  const busy = !over && (hold ?? game.turn) === color;
  if (beat++ % 3 && !busy) return;
  const p = [];
  if (myTurn()) {
    for (const q of sim.pieces) {
      const v = [q.pos.x, q.pos.y, q.pos.z, q.rot.x, q.rot.y, q.rot.z, q.rot.w].map(round);
      const key = v.join();
      if (sent.get(q.man.id) !== key) { sent.set(q.man.id, key); p.push([q.man.id, ...v]); }
    }
  }
  net.send({ t: 'state', ply: game.ply, h: sim.hand.snapshot().map(round), p });
}, 33);

function leave() {
  net.close();
  if (voice.on) { voice.stop(); showMic(); }
  openChat(false, false);
  $('log').replaceChildren();
  for (const id of ['bubble', 'mine']) $(id).classList.remove('on');
  mode = null;
  sim.both = false;
  foe = { here: false, met: false, hand: null, goal: null };
  history.replaceState(null, '', location.pathname);
  load([], 'w');
  clock = new Clock();
  view.lobby = true;
  $('error').textContent = '';
  show('lobby');
}

// --- Nút bấm ---
const connect = (first) => { $('error').textContent = ''; net.open(first); };
addEventListener('click', (e) => { if (e.target.closest('button, label, summary')) { sound.start(); sound.ui(); } });
$('create').onclick = () => connect({ t: 'create', time: timeKey() });
$('join').onsubmit = (e) => {
  e.preventDefault();
  const code = $('code').value.trim().toUpperCase();
  if (code.length === 6) connect(net.ticket(code));
  else $('error').textContent = 'Mã phòng gồm 6 ký tự.';
};
$('solo').onclick = solo;
$('copy').onclick = async () => {
  $('link').select();
  // Trang http trong mạng LAN không có navigator.clipboard, nên cần đường dự phòng.
  try { await navigator.clipboard.writeText($('link').value); } catch { document.execCommand('copy'); }
  $('copy').textContent = 'Đã chép';
  setTimeout(() => { $('copy').textContent = 'Chép'; }, 1500);
};
$('choices').onclick = (e) => {
  const t = e.target.dataset.t;
  if (!t || !pending) return;
  show(null);
  submit({ ...pending, promotion: t });
  grab();
};
const quit = () => (mode === 'solo' ? 'Thoát' : 'Xin thua');
$('resign').onclick = () => {
  if (over) return;
  const b = $('resign');
  if (b.dataset.sure) {
    delete b.dataset.sure;
    if (mode === 'solo') leave();
    else net.send({ t: 'resign' });
    return;
  }
  b.dataset.sure = '1';
  b.textContent = 'Chắc chưa?';
  setTimeout(() => { delete b.dataset.sure; }, 2500);
};
$('again').onclick = () => {
  if (mode === 'solo') return solo();
  net.send({ t: 'again' });
  $('again').textContent = 'Đang chờ đối thủ…';
  $('again').disabled = true;
};
$('leave').onclick = leave;
$('cancel').onclick = () => { net.send({ t: 'leave' }); leave(); };
$('press').onclick = () => { slap(); if (!isTouch()) grab(); };

// --- Điều khiển tay ---
canvas.addEventListener('mousedown', () => { if (met() && document.pointerLockElement !== canvas) grab(); });
// --- Cài đặt âm thanh ---
const SOUNDS = { music: 'nhạc nền', fx: 'tiếng động', voice: 'giọng đối thủ' };
const switches = [...document.querySelectorAll('#sounds input')];
function flipSound(k) {
  const on = sound.flip(k);
  switches.forEach((i) => { i.checked = sound.on[i.dataset.k]; });
  return on;
}
switches.forEach((i) => { i.checked = sound.on[i.dataset.k]; i.onchange = () => { flipSound(i.dataset.k); if (met()) i.blur(); }; }); // nhả ra để phím lại điều khiển tay
function openSounds(open) {
  $('sounds').hidden = !open;
  $('audio').setAttribute('aria-expanded', open);
  if (!open) return;
  const r = $('corner').getBoundingClientRect();
  $('sounds').style.top = `${r.bottom + 8}px`;
  $('sounds').style.right = `${innerWidth - r.right}px`;
}
$('audio').onclick = () => openSounds($('sounds').hidden);
addEventListener('resize', () => openSounds(false));
addEventListener('pointerdown', (e) => { if (!e.target.closest('#sounds, #audio')) openSounds(false); }, true);

addEventListener('keydown', (e) => {
  if (e.code === 'Escape') openSounds(false);
  const k = { KeyN: 'music', KeyM: 'fx' }[e.code];
  if (k && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target.tagName === 'INPUT' && e.target.type === 'text')) say(`Đã ${flipSound(k) ? 'bật' : 'tắt'} ${SOUNDS[k]}`, 1.2);
  if (mode === 'online' && met() && e.target.tagName !== 'INPUT' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (e.code === 'KeyT') { e.preventDefault(); return openChat(true); } // chặn để chữ t không lọt vào ô nhập
    if (e.code === 'KeyV') return void flipMic();
  }
  if (!met() || covered() || e.target.tagName === 'INPUT') return;
  if (KEYS[e.code]) {
    if (e.target.tagName !== 'BUTTON' || document.pointerLockElement) e.preventDefault();
    sim.hand.press(KEYS[e.code], true);
  }
  if (e.code === 'Enter' || e.code === 'NumpadEnter') {
    if (e.target.tagName === 'BUTTON' && e.target.id !== 'press' && !document.pointerLockElement) return;
    e.preventDefault();
    if (!e.repeat) slap();
  }
  if (e.repeat) return;
  if (e.code === 'KeyZ') Object.assign(sim.hand, { pitch: 0, roll: 0 });
  if (e.code === 'KeyC') turnView();
  if (e.code === 'KeyR' && myTurn()) { sim.arrange(); sound.whoosh(); }
});
addEventListener('keyup', (e) => { if (KEYS[e.code]) sim.hand.press(KEYS[e.code], false); });
addEventListener('blur', () => Object.values(KEYS).forEach((f) => sim.hand.press(f, false)));
addEventListener('mousedown', (e) => { buttons = e.buttons; });
addEventListener('mouseup', (e) => { buttons = e.buttons; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousemove', (e) => {
  if (!mode || document.pointerLockElement !== canvas) return;
  const { movementX: x, movementY: y } = e;
  const s = color === 'b' ? -1 : 1;
  if (buttons & 2) sim.hand.tilt(y * TILT, -x * TILT);
  else if (buttons & 1) sim.hand.move(0, -y * LIFT, 0);
  else sim.hand.move(s * x * MOVE, 0, s * y * MOVE);
});
addEventListener('wheel', (e) => {
  if (mode) sim.hand.move(0, -Math.sign(e.deltaY) * Math.min(0.1, Math.abs(e.deltaY) * 0.001), 0);
}, { passive: true });

setupTouch({
  canvas,
  hand: () => sim.hand,
  side: () => (color === 'b' ? -1 : 1),
  playing: met,
});
const VIEWS = { auto: 'Góc nhìn tự đổi theo lượt', lean: 'Góc nhìn chồm lên bàn', sit: 'Góc nhìn đối mặt', top: 'Góc nhìn từ trên' };
function turnView() { say(VIEWS[view.nextView()], 1.4); }
$('turnView').onclick = turnView;
$('tidy').onclick = () => { if (myTurn()) { sim.arrange(); sound.whoosh(); } };

// --- Màn hình ---
const memo = {};
let lastSecond = null;
let count = null;
function drawHud(t) {
  const active = hold ?? game.turn;
  for (const [id, c] of [['me', color], ['rival', other(color)]]) {
    const el = $(id);
    const left = clock.left(c, t);
    const mine = id === 'me';
    const run = clock.run === c && !over;
    el.className = `side ${c}${run ? ' on' : ''}${left < HURRY && !over ? ' low' : ''}`;
    const does = over ? '' : !clock.run ? 'Đang chờ kết nối' : hold === c ? (isTouch() ? 'Chưa bấm giờ' : mine || mode === 'solo' ? 'Đã đi, chưa bấm đồng hồ' : 'Chưa bấm đồng hồ')
      : active === c ? (mine || mode === 'solo' ? 'Tới lượt' : 'Đang nghĩ') : 'Chờ';
    const gone = !mine && mode === 'online' && !foe.here;
    const text = [mode === 'solo' ? NAME[c] : mine ? 'Bạn' : 'Đối thủ', gone ? 'Mất kết nối, giờ vẫn chạy' : does, showTime(left)];
    ['.who', '.does', 'time'].forEach((q, i) => {
      if (memo[id + q] !== text[i]) { memo[id + q] = text[i]; el.querySelector(q).textContent = text[i]; }
    });
    el.style.setProperty('--k', clock.free ? 1 : Math.min(1, left / clock.base).toFixed(3));
  }
  if (!$('resign').dataset.sure) $('resign').textContent = quit();
  const call = mustPress() && !slapping && !covered();
  $('press').hidden = !call;
  if (call) $('press').classList.toggle('b', hold === 'b');
  $('lift').style.setProperty('--y', ((sim.hand.target.y - BOUNDS.yMin) / (BOUNDS.yMax - BOUNDS.yMin)).toFixed(3));
  $('hint').hidden = isTouch() || !met() || Boolean(over) || call || document.pointerLockElement === canvas || covered();
  for (const f of sim.hand.fingers) {
    const el = $(`k-${f.name}`);
    el.classList.toggle('down', f.pressed);
    el.style.setProperty('--f', Math.min(1, f.force).toFixed(2));
  }
  if (t > noteUntil) $('note').classList.remove('on');
}

// Đếm ngược đầu ván, tiếng tích tắc, báo động khi sắp hết giờ.
function tickClock(t) {
  if (!met() || over || !clock.run) return 0;
  const lead = clock.since - t;
  const n = lead > 100 ? Math.ceil(lead / 1000) : 0; // vừa bấm đồng hồ xong thì lead chỉ lệch vài phần nghìn giây
  if (n !== count) {
    if (n > 0) { shout(String(n)); sound.drum(false); } else if (count > 0) { shout('Đánh'); sound.drum(true); }
    count = n;
  }
  if (n || clock.free) return 0;
  const c = clock.run;
  const left = clock.left(c, t);
  if (mode === 'solo' && left <= 0) { finish(flagged(game.chess, c)); return 0; }
  const mine = mode === 'solo' || c === color;
  const second = Math.ceil(left / 1000);
  if (second !== lastSecond) {
    lastSecond = second;
    const rush = mine && left < 10500;
    sound.tick(second, rush);
    if (mine && left < HURRY && (rush || second % 2 === 0)) sound.heart();
    sound.tension(left < HURRY ? 1 - left / HURRY : 0);
    if (left < HURRY && second % 8 === 0) feel(c, { frown: 1 }, 4);
  }
  return mine && left < HURRY ? (1 - left / HURRY) * (0.45 + 0.35 * Math.sin(t / 160)) + 0.12 : 0;
}

// Ai nhìn đi đâu: theo bàn tay đang đi quân, thỉnh thoảng liếc lên mặt người kia.
const gaze = { w: new Vector3(), b: new Vector3() };
const idle = { w: { p: new Vector3(), t: 0 }, b: { p: new Vector3(), t: 0 } };
function stage(hands, dt, t) {
  const rest = { w: 0, b: 0 };
  const active = hold ?? game.turn;
  for (const c of ['w', 'b']) {
    const h = hands[c];
    const k = idle[c];
    if (h) {
      const p = new Vector3(h[0], h[1], h[2]);
      k.t = p.distanceTo(k.p) > 0.12 ? 0 : k.t + dt;
      if (k.t === 0) k.p.copy(p);
    } else k.t = 9;
    // Đối thủ nghĩ lâu thì cũng hạ tay xuống; tay mình thì đang tới lượt là phải thấy đúng chỗ thật của nó.
    const free = Boolean(over) || c !== active || !started() || (c !== color && k.t > 3.5);
    rest[c] = Number(k.t > 1 && free && (over || mode !== 'solo'));
  }
  for (const c of ['w', 'b']) {
    const g = gaze[c];
    const s = c === 'w' ? -1 : 1;
    const beat = (t / 1000 + (c === 'w' ? 2 : 5)) % 9;
    const doer = hands[active] && idle[active].t < 1.5 ? hands[active] : null;
    if (view.lobby) g.set(beat < 5 ? 0 : 1.2, beat < 5 ? 2.9 : 0, beat < 5 ? s * 6 : 0);
    else if (over || (beat < 1.8 && !doer)) g.set(0, 6.4, s * 10);
    else if (doer) g.set(doer[0], 0.6, doer[2]);
    else g.set(Math.sin(t / 2100) * 2.4, 0, Math.cos(t / 1700) * 2.2);
  }
  return rest;
}

let last = now();
let debt = 0;
function tick(t) {
  const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
  last = t;
  t = now();
  sim.live = myTurn();
  debt += dt;
  while (debt >= PHYS.dt) { sim.step(); debt -= PHYS.dt; }
  for (const h of sim.hits.splice(0)) {
    if (h.lift) sound.lift();
    else { sound.knock(h); view.dust(h.pos, h.power); }
  }
  for (const ev of sim.events.splice(0)) {
    if (ev.type === 'bad') { say(ev.why); sound.bad(); sim.arrange(); early = false; } else if (ev.type === 'stray') {
      say(`Quân ở ${ev.square} bị xô lệch, chưa tính là nước đi. Cầm nó lên đặt lại${isTouch() ? ', hoặc chạm Xếp lại' : ', hoặc bấm R'}.`, 5);
    } else if (ev.type === 'button') {
      if (!met() || over) continue;
      if (mustPress()) press();
      else slap();
    } else if (!pending) {
      sim.freeze();
      pending = { from: ev.from, to: ev.to };
      if (ev.promotion) show('promo');
      else submit(pending);
    }
  }
  // Tay đã vươn xong mà vì vướng gì đó chưa chạm nút thì vẫn tính là đã bấm.
  if (slapping && !sim.hand.auto) { slapping = false; press(); }
  // Làm mượt tay và quân cờ nhận từ đối thủ.
  const k = 1 - Math.exp(-dt * 18);
  if (foe.goal) foe.hand.forEach((v, i) => { foe.hand[i] = v + (foe.goal[i] - v) * k; });
  for (const p of sim.pieces) {
    if (!p.net || sim.physical || sim.tidy < 1) continue;
    const [x, y, z, ...q] = p.net;
    p.pos.lerp({ x, y, z }, k);
    p.rot.slerp(new Quaternion(...q).normalize(), k);
  }
  const danger = tickClock(t);
  if (met()) drawHud(t);
  drawTalk();
  const hands = { [color]: met() ? sim.hand.snapshot() : null, [other(color)]: foe.hand };
  view.drawMen(sim.pieces);
  view.drawMarks(game, Boolean(over), sim.lifted, sim.lifted && squareAt(sim.lifted.pos.x, sim.lifted.pos.z));
  view.drawTips(met() && !over ? hands[color] : null, dt);
  view.render({
    target: sim.hand.target, mine: mode === 'solo' || (hold ?? game.turn) === color, over, hands, danger,
    rest: stage(hands, dt, t), gaze,
    clock: { free: clock.free, full: clock.base, run: over ? null : clock.run, press: mustPress() ? hold : null, w: clock.left('w', t), b: clock.left('b', t) },
  }, dt);
  requestAnimationFrame(tick);
}

await view.ready;
requestAnimationFrame(tick);
$('curtain').classList.add('up');
const invited = location.hash.slice(1).toUpperCase();
if (/^[A-Z2-9]{6}$/.test(invited)) connect(net.ticket(invited));
window.game = { sim, view, sound, voice, get logic() { return game; }, get clock() { return clock; }, set clock(c) { clock = c; }, get hold() { return hold; } }; // cho test tự động
