// Điều khiển cảm ứng, chơi được bằng hai ngón cái.
const $ = (id) => document.getElementById(id);
const TAP = 250; // ms: chạm nhanh hơn mức này là khoá ngón, lâu hơn là chỉ giữ tạm

const coarse = matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('touch', coarse);
export const isTouch = () => document.body.classList.contains('touch');
// Máy vừa có chuột vừa có cảm ứng: dùng cái nào thì hiện giao diện của cái đó.
addEventListener('pointerdown', (e) => {
  const touch = e.pointerType === 'touch';
  if (e.pointerType === 'pen' || touch === isTouch()) return;
  document.body.classList.toggle('touch', touch);
  dispatchEvent(new Event('resize')); // để máy quay căn lại khung hình
}, true);

// Kéo chậm thì tay đi ít để căn cho chuẩn, vuốt nhanh thì đi xa.
function drag(el, onMove) {
  let id = null;
  let x = 0;
  let y = 0;
  let t = 0;
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || id !== null) return;
    id = e.pointerId;
    [x, y, t] = [e.clientX, e.clientY, e.timeStamp];
    el.setPointerCapture(id);
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x;
    const dy = e.clientY - y;
    const speed = Math.hypot(dx, dy) / Math.max(1, e.timeStamp - t); // px mỗi ms
    [x, y, t] = [e.clientX, e.clientY, e.timeStamp];
    onMove(dx, dy, 0.6 + Math.min(1.4, speed * 1.4));
  });
  const end = (e) => { if (e.pointerId === id) id = null; };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  // Chặn sự kiện chuột giả mà trình duyệt sinh ra sau mỗi lần chạm.
  el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
}

export function setupTouch({ canvas, hand, side, playing }) {
  let tilting = false;
  drag(canvas, (dx, dy, gain) => {
    if (!playing()) return;
    if (tilting) hand().tilt(dy * 0.006, -dx * 0.006);
    else hand().move(side() * dx * 0.011 * gain, 0, side() * dy * 0.011 * gain);
  });
  drag($('lift'), (dx, dy, gain) => { if (playing()) hand().move(0, -dy * 0.011 * gain, 0); });

  $('tilt').onclick = () => {
    tilting = !tilting;
    $('tilt').setAttribute('aria-pressed', tilting);
    if (!tilting) Object.assign(hand(), { pitch: 0, roll: 0 });
  };

  // Ba nút ngón tay, mỗi lần chạm có thể vuốt qua nhiều nút.
  const keys = $('keys');
  const touches = new Map();
  const under = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.key')?.dataset.f;
  const enter = (s, name) => {
    if (!name || s.names.has(name)) return;
    s.names.add(name);
    hand().press(name, s.close);
  };
  keys.addEventListener('pointerdown', (e) => {
    const name = under(e);
    if (!name || !playing()) return;
    const closed = hand().fingers.find((f) => f.name === name).pressed;
    const s = { close: !closed, names: new Set(), at: e.timeStamp };
    touches.set(e.pointerId, s);
    enter(s, name);
  });
  addEventListener('pointermove', (e) => {
    const s = touches.get(e.pointerId);
    if (s) enter(s, under(e));
  });
  const up = (e) => {
    const s = touches.get(e.pointerId);
    touches.delete(e.pointerId);
    if (s?.close && s.names.size === 1 && e.timeStamp - s.at > TAP) s.names.forEach((n) => hand().press(n, false));
  };
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
  keys.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });

  // iPhone không cho trang web phóng toàn màn hình nên ẩn nút đi.
  $('full').hidden = !document.fullscreenEnabled;
  $('full').onclick = async () => {
    try {
      if (document.fullscreenElement) return await document.exitFullscreen();
      await document.documentElement.requestFullscreen();
      await screen.orientation.lock('landscape');
    } catch { /* máy không hỗ trợ khoá chiều ngang thì thôi */ }
  };
}
