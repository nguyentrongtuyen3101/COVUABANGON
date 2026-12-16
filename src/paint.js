// Chất liệu "nửa 3D nửa 2D": khối 3D nhưng sáng tối chia mảng, mép mảng bị nét cọ xé ra, viền sáng màu hai bên.
import * as THREE from 'three';

// Vải nhiễu dạng nét cọ, dùng chung cho mọi vật: RG lệch pháp tuyến, B đậm nhạt của màu.
function strokes() {
  const N = 256;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d');
  g.fillStyle = 'rgb(128,128,128)';
  g.fillRect(0, 0, N, N);
  g.lineCap = 'round';
  for (let i = 0; i < 1500; i++) {
    const x = Math.random() * N;
    const y = Math.random() * N;
    const a = -0.7 + (Math.random() - 0.5) * 1.5;
    const l = 8 + Math.random() * 26;
    const v = () => 128 + (Math.random() - 0.5) * 230;
    g.strokeStyle = `rgba(${v()},${v()},${v()},.5)`;
    g.lineWidth = 2 + Math.random() * 7;
    // Vẽ lặp qua mép để ảnh lát gạch không lộ đường nối.
    for (const ox of [-N, 0, N]) {
      for (const oy of [-N, 0, N]) {
        g.beginPath();
        g.moveTo(x + ox, y + oy);
        g.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l);
        g.stroke();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function ramp() {
  // 5 nấc sáng, chuyển nấc hơi mềm để không ra kiểu hoạt hình phẳng.
  const stops = [[0, 18], [0.3, 30], [0.36, 92], [0.56, 112], [0.62, 182], [0.84, 205], [0.9, 255], [1, 255]];
  const d = new Uint8Array(128 * 4);
  for (let i = 0; i < 128; i++) {
    const x = i / 127;
    const k = Math.max(1, stops.findIndex(([s]) => s >= x));
    const [[a, va], [b, vb]] = [stops[k - 1], stops[k]];
    d.fill(va + (vb - va) * ((x - a) / (b - a)), i * 4, i * 4 + 4);
  }
  const t = new THREE.DataTexture(d, 128, 1);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

let shared;
export const RIM = { left: new THREE.Color(0x27e0d0), right: new THREE.Color(0xff4fa0) };

export function paint({ brush = 0.5, rim = 1, scale = 0.35, gloss = 0, glow, ...opts } = {}) {
  shared ??= { tStroke: { value: strokes() }, gradientMap: ramp() };
  const m = new THREE.MeshToonMaterial({ gradientMap: shared.gradientMap, ...opts });
  const u = m.userData.u = {
    tStroke: shared.tStroke, uBrush: { value: brush }, uRim: { value: rim }, uScale: { value: scale },
    uGloss: { value: gloss }, uGlow: { value: new THREE.Color(glow ?? 0) },
    uRimL: { value: RIM.left }, uRimR: { value: RIM.right },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest; varying vec3 vRestN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vRestN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRest; varying vec3 vRestN;
      uniform sampler2D tStroke; uniform float uBrush, uRim, uScale, uGloss; uniform vec3 uRimL, uRimR, uGlow;
      vec3 strokeAt() {
        vec3 w = pow(abs(normalize(vRestN)) + .01, vec3(3.)); w /= w.x + w.y + w.z;
        return texture2D(tStroke, vRest.yz * uScale).xyz * w.x + texture2D(tStroke, vRest.xz * uScale).xyz * w.y
          + texture2D(tStroke, vRest.xy * uScale).xyz * w.z;
      }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 stroke = strokeAt() - .5;
        vec3 clean = normal;
        normal = normalize(normal + vec3(stroke.xy, 0.) * uBrush);
        diffuseColor.rgb *= 1. + stroke.z * uBrush * .7;`)
      .replace('#include <opaque_fragment>', `
        vec3 eye = normalize(vViewPosition);
        float edge = pow(1. - clamp(dot(eye, normalize(clean + vec3(stroke.xy, 0.) * uBrush * .5)), 0., 1.), 2.6);
        edge = smoothstep(.28, .46, edge) * uRim * (gl_FrontFacing ? 1. : 0.);
        if (!gl_FrontFacing) outgoingLight *= .45;
        float side = smoothstep(-.25, .25, normal.x);
        outgoingLight += mix(uRimL, uRimR, side) * edge * (.35 + .65 * smoothstep(-.6, .3, normal.y)) * .8;
        vec3 hv = normalize(eye + normalize(vec3(-.25, .8, .35)));
        float sp = smoothstep(.9, .97, dot(normal, hv) + stroke.z * .05);
        outgoingLight += sp * uGloss * (diffuseColor.rgb * .6 + .4);
        outgoingLight += uGlow * (1. + stroke.z * uBrush);
        #include <opaque_fragment>`);
  };
  return m;
}
