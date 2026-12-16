import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { PHYS, HAND, PIECES, CLOCK, DESK } from './config.js';
import { Hand } from './hand.js';
import { squareAt, squarePos } from './game.js';

const TABLE = (1 << 16) | 0xffff;
const PIECE = (2 << 16) | 0xffff;
const UP = new Vector3(0, 1, 0);
const TIDY = 0.45; // giây để các quân tự về đúng ô

export async function createSim(game, color) {
  await RAPIER.init();
  return new Sim(game, color);
}

// Chỉ máy của người đang tới lượt chạy vật lý quân cờ; máy kia nhận vị trí qua mạng.
class Sim {
  constructor(game, color) {
    this.world = new RAPIER.World({ x: 0, y: -PHYS.gravity, z: 0 });
    this.world.timestep = PHYS.dt;
    // Bước nhỏ + nhiều vòng lặp trong thì ma sát nghỉ mới "dính" thật (xem game_xep_vong).
    this.world.numSolverIterations = 1;
    this.world.numInternalPgsIterations = 8;
    for (const [x, z, top] of [[DESK.half, DESK.half, 0], [9, 8, DESK.y]]) {
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(x, 0.5, z)
        .setTranslation(0, top - 0.5, 0).setFriction(0.6).setCollisionGroups(TABLE));
    }
    // Đồng hồ cờ đóng chặt xuống bàn.
    const B = CLOCK.button;
    const fixed = (d) => this.world.createCollider(d.setFriction(0.5).setCollisionGroups(TABLE));
    fixed(RAPIER.ColliderDesc.cuboid(CLOCK.w, CLOCK.h / 2, CLOCK.d).setTranslation(CLOCK.x, DESK.y + CLOCK.h / 2, 0));
    for (const k of [-1, 1]) fixed(RAPIER.ColliderDesc.cylinder(0.09, B.r).setTranslation(CLOCK.x, B.y - 0.09, k * B.z));
    this.owners = new Map(); // collider -> quân cờ
    this.seat(color);
    this.events = [];
    this.hits = [];
    this.load(game);
  }

  seat(color) {
    this.color = color;
    const s = color === 'b' ? -1 : 1;
    if (this.hand) {
      this.hand.fingers.forEach((f) => this.world.removeRigidBody(f.body));
      this.world.removeRigidBody(this.hand.palm);
    }
    this.hand = new Hand(this.world, { x: s * 3.9, y: 2.3, z: s * 5.3 }, s < 0 ? Math.PI : 0);
  }

  load(game) {
    this.game = game;
    for (const p of this.pieces ?? []) this.drop(p);
    this.pieces = game.men.map((man) => this.build({ man }));
    this.live = false;
    this.fallen = null;
    this.physical = false;
    this.lifted = null;
    this.still = 0;
    this.knocked = 0;
    this.arrange(true);
  }

  drop(p) {
    for (let i = 0; i < p.body.numColliders(); i++) this.owners.delete(p.body.collider(i).handle);
    this.world.removeRigidBody(p.body);
  }

  build(p) {
    const C = RAPIER.ColliderDesc;
    p.type = p.man.type;
    p.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setAngularDamping(0.8).setLinearDamping(0.1).setEnabled(false));
    PIECES[p.type].solids.forEach(([kind, ...a], i) => {
      let d;
      if (kind === 'b') d = C.ball(a[0]).setTranslation(0, a[1], 0);
      else if (kind === 'c') d = C.cuboid(a[0], a[1], a[2]).setTranslation(0, a[3], a[4]);
      else {
        const pts = [];
        for (let k = 0; k < 16; k++) {
          const t = (k / 16) * Math.PI * 2;
          pts.push(Math.cos(t) * a[0], a[2], Math.sin(t) * a[0], Math.cos(t) * a[1], a[3], Math.sin(t) * a[1]);
        }
        d = C.convexHull(new Float32Array(pts));
      }
      const col = this.world.createCollider(d.setDensity(i === 0 ? 4 : 0.7).setFriction(0.5)
        .setRestitution(0.05).setCollisionGroups(PIECE), p.body);
      this.owners.set(col.handle, p);
    });
    p.pos ??= new Vector3();
    p.rot ??= new Quaternion();
    p.v = { x: 0, y: 0, z: 0 };
    return p;
  }

  home({ type, square, grave, color }) {
    // Mã đứng chếch một góc cho dễ nhận ra cái đầu ngựa.
    const rot = new Quaternion().setFromAxisAngle(UP, (color === 'w' ? Math.PI : 0) + (type === 'n' ? 0.9 : 0));
    if (square) {
      const { x, z } = squarePos(square);
      if (type === 'k' && this.fallen === color) { // vua thua nằm đổ ngang ô của mình
        return { pos: new Vector3(x - 0.5, 0.3, z), rot: new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -Math.PI / 2 - 0.08).multiply(rot) };
      }
      return { pos: new Vector3(x, 0, z), rot };
    }
    // Quân bị ăn xếp hàng bên tay phải của người ăn, chừa chỗ cho đồng hồ.
    const s = color === 'w' ? -1 : 1;
    return { pos: new Vector3(s * (5 + (grave % 3) * 0.78), DESK.y, s * (4.5 - Math.floor(grave / 3) * 0.74)), rot };
  }

  // Đưa mọi quân về đúng thế cờ trên giấy.
  arrange(instant = false) {
    this.freeze();
    for (const p of this.pieces) {
      if (p.type !== p.man.type) { this.drop(p); this.build(p); }
      p.from = { pos: p.pos.clone(), rot: p.rot.clone() };
      p.to = this.home(p.man);
      p.arc = p.man.square ? 0 : Math.min(2.6, p.from.pos.distanceTo(p.to.pos) * 0.32);
    }
    this.tidy = instant ? 1 : 0;
    this.slow = 1;
    if (instant) for (const p of this.pieces) { p.pos.copy(p.to.pos); p.rot.copy(p.to.rot); }
    this.lifted = null;
    this.still = 0;
    this.astray = 0;
    this.reminded = null;
  }

  topple(color) {
    this.fallen = color;
    this.arrange();
    this.slow = 2; // ngã chậm cho kịp nhìn
  }

  freeze() {
    this.physical = false;
    this.hand.floor = HAND.hover;
    for (const p of this.pieces) p.body.setEnabled(false);
  }

  // Chỉ bật va chạm khi tay đã ở trên cao, kẻo quân hiện ra đúng chỗ ngón tay rồi bắn tung.
  wake() {
    this.physical = true;
    this.hand.floor = 0.12;
    for (const p of this.pieces) {
      p.body.setTranslation(p.pos, true);
      p.body.setRotation(p.rot, true);
      p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      p.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      p.v = { x: 0, y: 0, z: 0 };
      p.body.setEnabled(p.man.square !== null);
    }
  }

  step() {
    const dt = PHYS.dt;
    this.hand.step(dt);
    this.world.step();
    this.button();
    if (this.tidy < 1) {
      this.tidy = Math.min(1, this.tidy + dt / (TIDY * this.slow));
      const k = this.tidy * this.tidy * (3 - 2 * this.tidy);
      for (const p of this.pieces) {
        p.pos.lerpVectors(p.from.pos, p.to.pos, k);
        p.pos.y += Math.sin(k * Math.PI) * p.arc; // quân bị ăn bay vòng cung ra ngoài
        p.rot.slerpQuaternions(p.from.rot, p.to.rot, k);
      }
    } else if (!this.physical) {
      if (this.live && (this.hand.overClock() || this.hand.palm.translation().y > HAND.hover + HAND.reach - 0.12)) this.wake();
    } else this.watch(dt);
  }

  // Đầu ngón nào đè lên nút của bên mình là bấm; phải nhấc ra rồi mới bấm lại được.
  button() {
    const B = CLOCK.button;
    let low = Infinity;
    let hit = null;
    for (const c of this.both ? ['w', 'b'] : [this.color]) {
      for (const f of this.hand.fingers) {
        const p = f.body.translation();
        const q = f.body.rotation();
        const t = new Vector3(0, -HAND.bone2 / 2, 0).applyQuaternion(new Quaternion(q.x, q.y, q.z, q.w)).add(p);
        if (Math.hypot(t.x - CLOCK.x, t.z - (c === 'w' ? 1 : -1) * B.z) > B.r + 0.06) continue;
        const y = t.y - HAND.tipRadius - B.y;
        if (y < low) { low = y; hit = c; }
      }
    }
    if (low < 0.05 && !this.down) { this.down = true; this.events.push({ type: 'button', color: hit }); }
    if (low > 0.2) this.down = false;
  }

  watch(dt) {
    // Chỉ tính ngón đang kẹp: ngón đã duỗi mà còn chạm nhẹ vào quân thì vẫn là đã buông.
    const touch = new Map();
    for (const f of this.hand.fingers) {
      if (!f.pressed) continue;
      this.world.contactPairsWith(f.collider, (c) => {
        const p = this.owners.get(c.handle);
        if (!p) return;
        let on = false;
        this.world.contactPair(f.collider, c, (m) => { on ||= m.numContacts() > 0; });
        if (on) touch.set(p, (touch.get(p) ?? new Set()).add(f.name));
      });
    }
    for (const p of this.pieces) {
      if (!p.body.isEnabled() || p.body.isSleeping()) continue;
      p.pos.copy(p.body.translation());
      p.rot.copy(p.body.rotation());
      const v = p.body.linvel();
      const jolt = Math.hypot(v.x - p.v.x, v.y - p.v.y + PHYS.gravity * dt, v.z - p.v.z);
      if (jolt > 0.6) this.hits.push({ power: Math.min(1, jolt / 4), tall: PIECES[p.type].solids.at(-1)[1], pos: p.pos, color: p.man.color });
      p.v = { x: v.x, y: v.y, z: v.z };
      // Nhấc thấp hay kéo lê cũng là đi quân, miễn là đang kẹp bằng ít nhất 2 ngón.
      if (p.man.color === this.game.turn && (touch.get(p)?.size ?? 0) >= 2
        && (p.pos.y > 0.03 || this.offset(p) > 0.25)) {
        if (this.lifted !== p) this.hits.push({ lift: true, pos: p.pos, color: p.man.color });
        this.lifted = p;
      }
    }
    const p = this.lifted;
    if (!p) return this.remind(touch, dt);
    const w = p.body.angvel();
    const speed = Math.hypot(p.v.x, p.v.y, p.v.z);
    const spin = Math.hypot(w.x, w.y, w.z);
    // Đứng thẳng sát mặt bàn rồi thì còn rung nhẹ cũng tính, đừng bắt người chơi chờ.
    const standing = this.upright(p) > 0.995 && Math.abs(p.pos.y) < 0.02 && speed < 0.4 && spin < 1.5;
    const calm = (touch.get(p)?.size ?? 0) < 2 && (standing || (speed < 0.1 && spin < 0.3));
    this.still = calm ? this.still + dt : 0;
    if (this.still > 0.3 || p.pos.y < -1) this.judge(p);
  }

  offset(p) {
    const { x, z } = squarePos(p.man.square);
    return Math.hypot(p.pos.x - x, p.pos.z - z);
  }

  // Quân bị đẩy sang ô khác mà không phải do cầm: không tính là nước đi, nhưng phải nói cho người chơi biết.
  remind(touch, dt) {
    const stray = touch.size ? null : this.pieces.find((p) => p.man.square && p.man.color === this.game.turn
      && squareAt(p.pos.x, p.pos.z) !== p.man.square);
    this.astray = stray ? this.astray + dt : 0;
    if (this.astray > 1.5 && this.reminded !== stray) {
      this.reminded = stray;
      this.events.push({ type: 'stray', square: stray.man.square });
    }
  }

  upright(p) { return UP.clone().applyQuaternion(p.rot).y; }

  // Quân vừa buông tay đã nằm yên: nó đang ở đâu, có tính là một nước đi không?
  judge(p) {
    this.lifted = null;
    this.still = 0;
    const from = p.man.square;
    const to = squareAt(p.pos.x, p.pos.z);
    const bad = (why) => this.events.push({ type: 'bad', why });
    if (this.upright(p) < 0.97) return bad('Quân bị đổ, phải đặt cho đứng.');
    if (!to) return bad('Đặt ra ngoài bàn cờ rồi.');
    if (p.pos.y > 0.05) return bad('Quân đang nằm đè lên quân khác.');
    if (to === from) return; // nhấc lên rồi đặt lại chỗ cũ: coi như chưa đi
    const move = this.game.targets(from).find((m) => m.to === to);
    if (!move) return bad(`Quân ${PIECES[p.type].name} không đi được tới ${to}.`);
    const victim = move.captured && this.pieces.find((q) => q.man.square === to);
    this.knocked += this.pieces.filter((q) => q !== p && q !== victim && q.man.square && this.upright(q) < 0.9).length;
    this.freeze(); // đã tính xong nước đi, chờ trọng tài xác nhận
    this.events.push({ type: 'move', from, to, promotion: Boolean(move.promotion) });
  }
}
