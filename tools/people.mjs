// Ghép hai nhân vật từ tài nguyên CC0 của MakeHuman thành file gọn cho trình duyệt.
// Chỉ cần chạy lại khi muốn đổi nhân vật:
//   npm i --no-save sharp
//   node tools/people.mjs <thư mục makehuman/data> <thư mục makehuman_system_assets đã giải nén>
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import sharp from 'sharp';

const [DATA, PACK] = process.argv.slice(2);
const OUT = new URL('../public/people/', import.meta.url).pathname;
const both = (s, v) => ({ [s.replace('#', 'l')]: v, [s.replace('#', 'r')]: v });

const PEOPLE = {
  w: {
    targets: {
      'macrodetails/asian-female-young': 0.6, 'macrodetails/caucasian-female-young': 0.4,
      'macrodetails/universal-female-young-averagemuscle-averageweight': 1,
      'chin/chin-triangle': 0.5, 'head/head-fat-decr': 0.35, 'chin/chin-height-decr': 0.2,
      'nose/nose-scale-horiz-decr': 0.35, 'nose/nose-point-up': 0.25,
      ...both('eyes/#-eye-scale-incr', 0.55), ...both('cheek/#-cheek-bones-incr', 0.5),
      ...both('eyes/#-eye-corner2-up', 0.45), ...both('cheek/#-cheek-inner-decr', 0.35),
    },
    skin: 'skins/young_asian_female/young_lightskinned_female_diffuse3.png',
    wear: {
      cloth: 'clothes/female_elegantsuit01/female_elegantsuit01',
      hair: 'hair/bob01/bob01', brow: 'eyebrows/eyebrow010/eyebrow010', lash: 'eyelashes/eyelashes02/eyelashes02',
    },
    eye: 'eyes/materials/brownlight_eye.png',
  },
  b: {
    targets: {
      'macrodetails/caucasian-male-young': 1,
      'macrodetails/universal-male-young-averagemuscle-averageweight': 0.6,
      'macrodetails/universal-male-young-averagemuscle-minweight': 0.4,
      'head/head-fat-decr': 0.5, 'chin/chin-width-incr': 0.3, 'chin/chin-prominent-incr': 0.4,
      'nose/nose-hump-incr': 0.4, 'nose/nose-scale-vert-incr': 0.2,
      ...both('eyes/#-eye-scale-incr', 0.3), ...both('cheek/#-cheek-bones-incr', 0.8), ...both('cheek/#-cheek-inner-decr', 0.8),
    },
    skin: 'skins/young_caucasian_male2/young_lightskinned_male_diffuse2.png',
    wear: {
      cloth: 'clothes/male_elegantsuit01/male_elegantsuit01',
      hair: 'hair/short04/short04', brow: 'eyebrows/eyebrow012/eyebrow012', lash: 'eyelashes/eyelashes01/eyelashes01',
    },
    eye: 'eyes/materials/ice_eye.png',
  },
};

const X = 'expression/units/caucasian/';
const MORPHS = {
  blink: { [`${X}eye-left-closure`]: 1, [`${X}eye-right-closure`]: 1 },
  smile: { [`${X}mouth-corner-puller`]: 0.8, [`${X}mouth-part-later`]: 0.15, [`${X}eye-left-slit`]: 0.3, [`${X}eye-right-slit`]: 0.3 },
  frown: { [`${X}eyebrows-left-down`]: 1, [`${X}eyebrows-right-down`]: 1, [`${X}mouth-compression`]: 0.5 },
  shock: { [`${X}eyebrows-left-up`]: 1, [`${X}eyebrows-right-up`]: 1, [`${X}eye-left-opened-up`]: 0.7, [`${X}eye-right-opened-up`]: 0.7, [`${X}mouth-open`]: 0.35 },
  talk: { [`${X}mouth-open`]: 0.8 },
};

// Rút bộ xương 163 khúc còn những khúc game thật sự điều khiển.
function slim(name) {
  const side = name.slice(-2);
  let m;
  if ((m = name.match(/^finger(\d)-(\d)/))) return `f${m[1]}${m[2]}${side}`;
  if (/^(metacarpal|wrist)/.test(name)) return `hand${side}`;
  if (/^lowerarm01/.test(name)) return `fore1${side}`;
  if (/^lowerarm02/.test(name)) return `fore2${side}`;
  if (/^upperarm/.test(name)) return `arm${side}`;
  if (/^(clavicle|shoulder)/.test(name)) return `clav${side}`;
  if (/^(spine01|spine02|breast)/.test(name)) return 'chest';
  if (/^(spine03|spine04)/.test(name)) return 'belly';
  if (/^(neck01|neck02)/.test(name)) return 'neck';
  if (/^(root|spine05|pelvis|upperleg|lowerleg|foot|toe)/.test(name)) return 'hips';
  return 'head';
}

function readObj(path) {
  const v = [];
  const vt = [];
  const faces = [];
  let group = '';
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const a = line.trim().split(/\s+/);
    if (a[0] === 'v') v.push(a.slice(1, 4).map(Number));
    else if (a[0] === 'vt') vt.push(a.slice(1, 3).map(Number));
    else if (a[0] === 'g') group = a[1];
    else if (a[0] === 'f') faces.push({ group, c: a.slice(1).map((s) => s.split('/').map((n) => Number(n) - 1)) });
  }
  return { v, vt, faces };
}

function readClo(path) {
  const out = { ref: [], scale: {}, del: new Set() };
  let part = '';
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const a = line.trim().split(/\s+/);
    if (!a[0] || a[0] === '#') continue;
    if (/^[xyz]_scale$/.test(a[0])) out.scale[a[0][0]] = [Number(a[1]), Number(a[2]), Number(a[3])];
    else if (a[0] === 'verts') part = 'verts';
    else if (a[0] === 'delete_verts') part = 'del';
    else if (part === 'del') {
      for (let i = 0; i < a.length; i++) {
        if (a[i + 1] === '-') { for (let k = Number(a[i]); k <= Number(a[i + 2]); k++) out.del.add(k); i += 2; } else out.del.add(Number(a[i]));
      }
    } else if (part === 'verts' && /^-?\d/.test(a[0])) {
      const n = a.map(Number);
      out.ref.push(n.length === 1 ? { i: [n[0]], w: [1], d: [0, 0, 0] } : { i: n.slice(0, 3), w: n.slice(3, 6), d: n.slice(6, 9) });
    }
  }
  return out;
}

const base = readObj(`${DATA}/3dobjs/base.obj`);
const skel = JSON.parse(readFileSync(`${DATA}/rigs/default.mhskel`));
const rawW = JSON.parse(readFileSync(`${DATA}/rigs/default_weights.mhw`)).weights;
const weights = base.v.map(() => new Map());
for (const [bone, list] of Object.entries(rawW)) {
  const j = slim(bone);
  for (const [i, w] of list) weights[i].set(j, (weights[i].get(j) ?? 0) + w);
}

const cache = new Map();
function target(name) {
  if (!cache.has(name)) {
    cache.set(name, readFileSync(`${DATA}/targets/${name}.target`, 'utf8').split('\n')
      .filter((l) => /^\d/.test(l)).map((l) => l.trim().split(/\s+/).map(Number)));
  }
  return cache.get(name);
}
function bend(v, list) {
  const out = v.map((p) => [...p]);
  for (const [name, k] of Object.entries(list)) for (const [i, x, y, z] of target(name)) { out[i][0] += x * k; out[i][1] += y * k; out[i][2] += z * k; }
  return out;
}
function dress(clo, v) {
  const s = ['x', 'y', 'z'].map((ax, k) => { const r = clo.scale[ax]; return r ? Math.abs(v[r[0]][k] - v[r[1]][k]) / r[2] : 1; });
  return clo.ref.map(({ i, w, d }) => [0, 1, 2].map((k) => i.reduce((t, n, q) => t + v[n][k] * w[q], 0) + d[k] * s[k]));
}
const mean = (v, ids) => [0, 1, 2].map((k) => ids.reduce((t, i) => t + v[i][k], 0) / ids.length);

for (const [id, who] of Object.entries(PEOPLE)) {
  const body = bend(base.v, who.targets);
  const morphed = Object.values(MORPHS).map((m) => bend(body, m));
  const joint = (name) => mean(body, skel.joints[name]);

  // Khớp: lấy đầu khúc xương đầu tiên của mỗi nhóm.
  const bones = {};
  const put = (n, from) => { bones[n] = { head: joint(`${from}____head`), tail: joint(`${from}____tail`) }; };
  put('hips', 'root'); put('belly', 'spine04'); put('chest', 'spine02'); put('neck', 'neck01'); put('head', 'head');
  for (const s of ['.L', '.R']) {
    put(`clav${s}`, `clavicle${s}`); put(`arm${s}`, `upperarm01${s}`); put(`fore1${s}`, `lowerarm01${s}`);
    put(`fore2${s}`, `lowerarm02${s}`); put(`hand${s}`, `wrist${s}`); put(`eye${s}`, `eye${s}`);
    for (let f = 1; f <= 5; f++) for (let k = 1; k <= 3; k++) put(`f${f}${k}${s}`, `finger${f}-${k}${s}`);
  }
  const names = Object.keys(bones);
  const waist = bones.hips.head[1] + 0.2;

  const cloClo = readClo(`${PACK}/${who.wear.cloth}.mhclo`);
  const hidden = cloClo.del;
  const blocks = [];
  const meshes = {};
  let size = 0;
  const push = (arr) => {
    const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
    const pad = (4 - (b.length % 4)) % 4;
    const at = size;
    blocks.push(b, Buffer.alloc(pad));
    size += b.length + pad;
    return [at, arr.length];
  };

  function bake(name, obj, pos, morphs, infl, keep) {
    const map = new Map();
    const src = [];
    const uv = [];
    const index = [];
    const corner = ([v, t]) => {
      const k = `${v}/${t}`;
      if (!map.has(k)) { map.set(k, src.length); src.push(v); uv.push(...(obj.vt[t] ?? [0, 0])); }
      return map.get(k);
    };
    const used = obj.faces.filter((f) => keep(f));
    for (const f of used) {
      const c = f.c.map(corner);
      for (let k = 2; k < c.length; k++) index.push(c[0], c[k - 1], c[k]);
    }
    // Pháp tuyến tính trên đỉnh chưa tách theo UV để không lộ đường may.
    const normals = (P) => {
      const n = P.map(() => [0, 0, 0]);
      for (const f of obj.faces) {
        const q = f.c.map(([v]) => v);
        for (let k = 2; k < q.length; k++) {
          const [a, b, c] = [P[q[0]], P[q[k - 1]], P[q[k]]];
          const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
          const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
          const x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
          for (const i of [q[0], q[k - 1], q[k]]) for (let d = 0; d < 3; d++) n[i][d] += x[d];
        }
      }
      return n.map((x) => { const l = Math.hypot(...x) || 1; return x.map((c) => c / l); });
    };
    const N = normals(pos);
    const si = new Uint8Array(src.length * 4);
    const sw = new Float32Array(src.length * 4);
    src.forEach((v, i) => {
      const top = [...infl(v)].sort((a, b) => b[1] - a[1]).slice(0, 4);
      const sum = top.reduce((t, [, w]) => t + w, 0) || 1;
      top.forEach(([j, w], k) => { si[i * 4 + k] = names.indexOf(j); sw[i * 4 + k] = w / sum; });
      if (!top.length) sw[i * 4] = 1;
    });
    const flat = (a, n) => Float32Array.from(src.flatMap((v) => n(a, v)));
    const m = {
      position: push(flat(pos, (a, v) => a[v])),
      normal: push(Int8Array.from(src.flatMap((v) => [...N[v].map((c) => Math.round(c * 127)), 0]))),
      uv: push(Float32Array.from(uv)),
      skinIndex: push(si), skinWeight: push(sw), index: push(Uint16Array.from(index)), morph: {},
    };
    Object.keys(MORPHS).forEach((k, i) => {
      const d = flat(pos, (a, v) => [0, 1, 2].map((c) => morphs[i][v][c] - a[v][c]));
      const max = d.reduce((t, x) => Math.max(t, Math.abs(x)), 0);
      if (max > 1e-4) m.morph[k] = [max, ...push(Int16Array.from(d, (x) => Math.round((x / max) * 32767)))];
    });
    meshes[name] = m;
    console.log(id, name, src.length, 'đỉnh', index.length / 3, 'tam giác', Object.keys(m.morph).join(' '));
  }

  bake('body', base, body, morphed, (v) => weights[v], (f) => f.group === 'body'
    && f.c.every(([v]) => !hidden.has(v) && body[v][1] > waist));

  const eyeSide = (clo) => (v) => [[mean(body, clo.ref[v].i)[0] > 0 ? 'eye.L' : 'eye.R', 1]];
  for (const [name, path] of [['eyes', `${DATA}/eyes/high-poly/high-poly`], ...Object.entries(who.wear).map(([k, p]) => [k, `${PACK}/${p}`])]) {
    const clo = readClo(`${path}.mhclo`);
    const obj = readObj(`${path}.obj`);
    const P = dress(clo, body);
    const infl = name === 'eyes' ? eyeSide(clo) : (v) => {
      const t = new Map();
      clo.ref[v].i.forEach((b, q) => { for (const [j, w] of weights[b]) t.set(j, (t.get(j) ?? 0) + w * Math.max(0, clo.ref[v].w[q])); });
      return t;
    };
    const shapes = name === 'cloth' || name === 'eyes' ? morphed.map(() => P) : morphed.map((m) => dress(clo, m));
    bake(name, obj, P, shapes, infl, (f) => f.c.every(([v]) => P[v][1] > waist));
  }
  writeFileSync(`${OUT}${id}.bin`, Buffer.concat(blocks));
  writeFileSync(`${OUT}${id}.json`, JSON.stringify({ names, bones, meshes }, (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Number(v.toFixed(5)) : v)));

  // Vải và tóc gốc quá tối nên tô màu không lên: kéo về tông xám sáng, màu sẽ nhuộm lúc vẽ.
  const skin = (s) => s.median(3).modulate({ saturation: id === 'b' ? 0.55 : 0.82 }).linear(1.22, 6);
  const pale = { 'w-cloth': (s) => s.grayscale().negate({ alpha: false }).linear(1.15, -70), 'w-hair': (s) => s.grayscale().linear(3, 24), 'b-hair': (s) => s.grayscale().linear(3.2, 40), 'b-cloth': (s) => s.linear(2.2, 12) };
  const tex = (src, out, w, fn = pale[`${id}-${out}`] ?? ((s) => s)) => fn(sharp(src).resize(w, w)).webp({ quality: 84, alphaQuality: 80 }).toFile(`${OUT}${id}-${out}.webp`);
  await tex(`${PACK}/${who.skin}`, 'body', 1024, skin);
  await tex(`${PACK}/${who.eye}`, 'eyes', 256);
  for (const [k, p] of Object.entries(who.wear)) {
    const mat = readFileSync(`${PACK}/${p}.mhmat`, 'utf8').match(/diffuseTexture\s+(\S+)/)[1];
    await tex(`${PACK}/${p.replace(/[^/]+$/, '')}${basename(mat)}`, k, k === 'cloth' || k === 'hair' ? 1024 : 256);
  }
}
