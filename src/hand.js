import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3, Euler } from 'three';
import { HAND as H, BOUNDS, CLOCK, DESK } from './config.js';

const DOWN = new Vector3(0, -H.reach, 0);
const Y = new Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const v3 = (o) => new Vector3(o.x, o.y, o.z);

// Ba ngón cách đều 120 độ quanh trục Y.
const ANGLES = { thumb: 235, index: 115, middle: -5 };
export const FINGERS = Object.keys(ANGLES);
export const DIRS = FINGERS.map((n) => {
  const a = (ANGLES[n] * Math.PI) / 180;
  return new Vector3(Math.cos(a), 0, -Math.sin(a));
});

export class Hand {
  constructor(world, start, yaw) {
    this.start = start;
    this.yaw = new Quaternion().setFromAxisAngle(Y, yaw); // người cầm đen ngồi phía đối diện
    this.side = yaw ? -1 : 1;
    this.time = yaw;
    this.floor = BOUNDS.yMin;
    const groups = (4 << 16) | (1 | 2); // chạm bàn và quân cờ, không chạm các ngón của chính mình

    this.palm = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setGravityScale(0).setCanSleep(false));
    world.createCollider(RAPIER.ColliderDesc.roundCylinder(0.05, 0.28, 0.05)
      .setMass(H.palmMass).setFriction(0.4).setCollisionGroups(groups), this.palm);

    this.fingers = FINGERS.map((name, i) => {
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
        .setGravityScale(0).setCanSleep(false)
        .setAdditionalMassProperties(0.01, { x: 0, y: 0, z: 0 },
          { x: 0.08, y: 0.08, z: 0.08 }, { x: 0, y: 0, z: 0, w: 1 }));
      const collider = world.createCollider(RAPIER.ColliderDesc.capsule(H.bone2 / 2, H.tipRadius)
        .setMass(H.fingerMass).setFriction(H.fingerFriction)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Max)
        .setCollisionGroups(groups), body);
      return { name, body, collider, dir: DIRS[i], r: H.open, pressed: false, force: 0 };
    });
    this.reset();
  }

  reset() {
    this.target = v3(this.start);
    this.auto = null;
    this.pitch = 0;
    this.roll = 0;
    this.palm.setTranslation(this.target.clone().sub(DOWN), true);
    this.palm.setRotation(this.yaw, true);
    this.palm.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.palm.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (const f of this.fingers) {
      f.r = H.open;
      f.pressed = false;
      f.force = 0;
      f.locked = false;
      const g = this.goal(f);
      f.body.setTranslation(g.center, true);
      f.body.setRotation(g.rot, true);
      f.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      f.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
  }

  move(dx, dy, dz) {
    if (this.auto) return;
    this.target.x = clamp(this.target.x + dx, -BOUNDS.x, BOUNDS.x);
    this.target.z = clamp(this.target.z + dz, -BOUNDS.z, BOUNDS.z);
    this.target.y = clamp(this.target.y + dy, this.lowest(), BOUNDS.yMax);
  }

  // Ngoài bàn cờ thì hạ được tới mặt bàn, thấp hơn mặt cờ.
  lowest() {
    if (this.overClock()) return BOUNDS.yMin;
    const off = Math.max(Math.abs(this.target.x), Math.abs(this.target.z)) > DESK.half + 0.75;
    return this.floor > BOUNDS.yMin ? this.floor : BOUNDS.yMin + (off ? DESK.y : 0);
  }

  // Phía trên đồng hồ thì lúc nào cũng được hạ tay để bấm.
  overClock() { return this.target.x > CLOCK.x - 0.95 && Math.abs(this.target.z) < CLOCK.d + 0.7; }

  // Tự vươn tay ra bấm đồng hồ bằng ngón trỏ rồi rút về chỗ ngồi.
  slap() {
    if (this.auto) return;
    const tip = DIRS[1].clone().multiplyScalar(H.open * this.side);
    const x = CLOCK.x - tip.x;
    const z = this.side * CLOCK.button.z - tip.z;
    const high = Math.max(this.target.y, H.hover);
    this.pitch = this.roll = 0;
    this.auto = [
      new Vector3(this.target.x, high, this.target.z), new Vector3(x, 1.75, z), new Vector3(x, CLOCK.button.y - 0.12, z),
      new Vector3(x, 1.9, z), new Vector3(this.start.x, 2.3, this.start.z),
    ];
  }

  tilt(dPitch, dRoll) {
    if (this.auto) return;
    this.pitch = clamp(this.pitch + dPitch, -H.maxTilt, H.maxTilt);
    this.roll = clamp(this.roll + dRoll, -H.maxTilt, H.maxTilt);
  }

  press(name, on) {
    this.fingers.find((f) => f.name === name).pressed = on;
  }

  // Hai đốt ngón: giải tam giác khớp gốc - khớp giữa - đầu ngón, khớp giữa gập ra ngoài.
  goal(f) {
    const pp = v3(this.palm.translation());
    const q = this.palm.rotation();
    const pq = new Quaternion(q.x, q.y, q.z, q.w);
    const kr = H.knuckle;
    const dx = f.r - kr;
    const dy = -H.reach;
    const d = Math.min(Math.hypot(dx, dy), H.bone1 + H.bone2 - 0.001);
    const along = (H.bone1 ** 2 - H.bone2 ** 2 + d * d) / (2 * d);
    const off = Math.sqrt(Math.max(0, H.bone1 ** 2 - along ** 2));
    const ux = dx / d;
    const uy = dy / d;
    const mr = kr + ux * along - uy * off;
    const my = uy * along + ux * off;
    const world = (r, y) => f.dir.clone().multiplyScalar(r).setY(y).applyQuaternion(pq).add(pp);
    const knuckle = world(kr, 0);
    const mid = world(mr, my);
    const tip = world(f.r, dy);
    const center = mid.clone().add(tip).multiplyScalar(0.5);
    const rot = new Quaternion().setFromUnitVectors(Y, mid.clone().sub(tip).normalize());
    return { knuckle, mid, tip, center, rot, pp, pq };
  }

  step(dt) {
    this.time += dt;
    const palm = this.palm;
    const pp = v3(palm.translation());

    // --- Lòng bàn tay: bám theo chuột nhưng lực có hạn, nên vướng cột là khựng lại ---
    if (this.auto) {
      const to = this.auto[0].clone().sub(this.target);
      if (to.length() < 0.08 && this.auto[0].clone().sub(DOWN).distanceTo(pp) < 0.3) this.auto.shift();
      this.target.add(to.clampLength(0, 14 * dt));
      if (!this.auto.length) this.auto = null;
    } else this.move(0, 0, 0);
    const want = this.yaw.clone().multiply(new Quaternion().setFromEuler(new Euler(this.pitch, 0, this.roll)));
    const t = this.time;
    const shake = new Vector3(
      Math.sin(t * 7.3) + Math.sin(t * 12.1 + 1), Math.sin(t * 9.1 + 2) * 0.6,
      Math.sin(t * 8.2 + 4) + Math.sin(t * 13.7)).multiplyScalar(H.tremor / 2);
    const goalPos = this.target.clone().add(shake).sub(DOWN.clone().applyQuaternion(want));
    // Không cho mục tiêu chạy quá xa bàn tay thật, kẻo lúc hết vướng tay bị bắn đi.
    const lead = goalPos.clone().sub(pp);
    if (lead.length() > 0.7) {
      this.target.sub(lead.clone().setLength(lead.length() - 0.7));
      this.move(0, 0, 0);
      lead.setLength(0.7);
    }
    const vWant = lead.multiplyScalar(H.palmGain).clampLength(0, this.auto ? 14 : H.maxSpeed);
    const push = vWant.sub(v3(palm.linvel())).multiplyScalar(H.palmMass)
      .clampLength(0, H.palmForce * dt);
    palm.applyImpulse(push, true);
    this.turn(palm, want, 12, 5);

    // --- Ngón tay: lò xo có giới hạn lực, phản lực truyền ngược về lòng bàn tay ---
    const pv = v3(palm.linvel());
    const pw = v3(palm.angvel());
    for (const f of this.fingers) {
      const g = this.goal(f);
      const fp = v3(f.body.translation());
      const inv = g.pq.clone().invert();
      const radial = fp.clone().sub(g.center).applyQuaternion(inv).dot(f.dir);
      if (f.pressed) {
        // Siết đủ chặt thì khoá lại, chỉ siết tiếp khi cảm thấy vật đang tuột.
        // Không có khoảng trễ này, ngón yếu nhất sẽ đẩy dần vòng ra khỏi tay.
        if (radial >= H.squeeze) f.locked = true;
        else if (radial < H.squeeze * 0.35) f.locked = false;
        if (!f.locked) f.r = Math.max(H.closed, f.r - H.closeSpeed * dt);
      } else {
        f.locked = false;
        f.r = Math.min(H.open, f.r + H.openSpeed * dt);
      }
      const follow = pv.clone().add(pw.clone().cross(g.center.clone().sub(g.pp)));
      const err = g.center.sub(fp);
      const imp = err.multiplyScalar(H.fingerGain).clampLength(0, H.maxSpeed).add(follow)
        .sub(v3(f.body.linvel())).multiplyScalar(H.fingerMass).clampLength(0, H.fingerForce * dt);
      f.body.applyImpulse(imp, true);
      palm.applyImpulse(imp.negate(), true);
      this.turn(f.body, g.rot, 25, 20);
      f.force += (clamp(radial / H.squeeze, 0, 1.5) - f.force) * 0.15;
    }
  }

  // Tư thế tay gói thành mảng số: vừa để vẽ, vừa để gửi qua mạng.
  snapshot() {
    const pose = (b) => {
      const p = b.translation();
      const q = b.rotation();
      return [p.x, p.y, p.z, q.x, q.y, q.z, q.w];
    };
    return [...pose(this.palm), ...this.fingers.flatMap((f) => [...pose(f.body), f.force])];
  }

  turn(body, want, gain, max) {
    const r = body.rotation();
    const dq = want.clone().multiply(new Quaternion(r.x, r.y, r.z, r.w).invert());
    if (dq.w < 0) dq.set(-dq.x, -dq.y, -dq.z, -dq.w);
    const s = Math.hypot(dq.x, dq.y, dq.z);
    const angle = 2 * Math.atan2(s, dq.w);
    const w = s < 1e-6 ? new Vector3()
      : new Vector3(dq.x, dq.y, dq.z).multiplyScalar((angle * gain) / s).clampLength(0, max);
    body.setAngvel(w, true);
  }
}
