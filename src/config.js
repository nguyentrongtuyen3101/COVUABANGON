// Mọi con số chỉnh độ khó nằm ở đây. Một ô cờ rộng đúng 1 đơn vị.

export const PHYS = { gravity: 20, dt: 1 / 240 };

export const HAND = {
  reach: 1.6,        // từ lòng bàn tay xuống đầu ngón
  knuckle: 0.3,
  bone1: 0.83,
  bone2: 0.83,
  tipRadius: 0.1,
  open: 0.56,        // mở vừa đủ lách giữa hai quân cạnh nhau
  closed: 0.12,
  closeSpeed: 0.9,
  openSpeed: 1.1,
  squeeze: 0.03,
  fingerMass: 0.25,
  fingerGain: 20,
  fingerForce: 50,
  fingerFriction: 0.55, // dưới 0.577 thì phải đủ 3 ngón mới giữ nổi
  palmMass: 1.5,
  palmGain: 12,
  palmForce: 130,
  maxSpeed: 6,
  tremor: 0.014,     // tay run
  maxTilt: 0.8,
  hover: 2.05,       // độ cao chờ khi chưa tới lượt, cao hơn mọi quân cờ
};

// Bàn cờ là khối gỗ dày đặt trên mặt bàn: mặt cờ ở độ cao 0, mặt bàn thấp hơn; half là nửa cạnh khối gỗ.
export const DESK = { y: -0.45, half: 4.4 };

// Đồng hồ cờ bên phải người cầm trắng: x giữa, nửa rộng w, nửa dài d, cao h; mỗi bên một nút bấm tròn.
export const CLOCK = { x: 5.75, w: 0.46, d: 1.2, h: 0.82, button: { z: 0.6, r: 0.42, y: 0.55 } };

export const BOUNDS = { x: 6.6, z: 5.4, yMin: 0.12, yMax: 3 };

// Khối va chạm: f = nón cụt [r dưới, r trên, y dưới, y trên], b = cầu [r, y], c = hộp [nửa x, y, z, tâm y, tâm z].
// Khối đầu tiên luôn là đế, được đổ nặng để quân đứng vững.
export const PIECES = {
  p: { name: 'tốt', solids: [['f', 0.29, 0.25, 0, 0.13], ['f', 0.17, 0.12, 0.13, 0.54], ['b', 0.185, 0.67]] },
  r: { name: 'xe', solids: [['f', 0.32, 0.28, 0, 0.15], ['f', 0.21, 0.18, 0.15, 0.72], ['f', 0.25, 0.25, 0.72, 0.97]] },
  n: { name: 'mã', solids: [['f', 0.32, 0.28, 0, 0.15], ['f', 0.2, 0.17, 0.15, 0.5], ['c', 0.12, 0.3, 0.2, 0.8, 0.03]] },
  b: { name: 'tượng', solids: [['f', 0.32, 0.28, 0, 0.15], ['f', 0.19, 0.13, 0.15, 0.82], ['b', 0.19, 0.97], ['b', 0.06, 1.2]] },
  q: { name: 'hậu', solids: [['f', 0.34, 0.29, 0, 0.16], ['f', 0.21, 0.14, 0.16, 1.02], ['f', 0.16, 0.27, 1.02, 1.32], ['b', 0.09, 1.38]] },
  k: { name: 'vua', solids: [['f', 0.35, 0.3, 0, 0.16], ['f', 0.22, 0.15, 0.16, 1.1], ['f', 0.17, 0.26, 1.1, 1.36], ['c', 0.05, 0.13, 0.04, 1.49, 0]] },
};
