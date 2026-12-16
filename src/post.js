// Bước cuối: biến khung hình 3D thành tranh. Lọc Kuwahara cho ra mảng cọ, viền mực theo độ sâu, quầng sáng, chỉnh màu.
import * as THREE from 'three';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const quad = (fs, uniforms) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false });

export class Post {
  // crisp (điện thoại): chỉ quệt cọ lên hậu cảnh, bàn cờ và quân giữ nét, viền tách rõ từng quân.
  constructor(renderer, crisp = false) {
    this.r = renderer;
    this.crisp = crisp;
    const half = { type: THREE.HalfFloatType, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.b1 = new THREE.WebGLRenderTarget(4, 4, half);
    this.b2 = new THREE.WebGLRenderTarget(4, 4, half);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.mesh);
    this.bright = quad(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px;
      void main(){ vec3 c = vec3(0.);
        for (int i = 0; i < 4; i++) c += min(texture2D(t, vUv + px * (vec2(i & 1, i >> 1) * 2. - 1.)).rgb, vec3(6.));
        c *= .25; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(.95, 1.9, l), 1.); }`,
    { t: { value: null }, px: { value: new THREE.Vector2() } });
    this.blur = quad(`varying vec2 vUv; uniform sampler2D t; uniform vec2 d;
      void main(){ vec3 c = texture2D(t, vUv).rgb * .2;
        for (int i = 1; i < 6; i++) { float f = float(i); float w = .16 * (1. - f / 6.5); c += (texture2D(t, vUv + d * f).rgb + texture2D(t, vUv - d * f).rgb) * w; }
        gl_FragColor = vec4(c, 1.); }`, { t: { value: null }, d: { value: new THREE.Vector2() } });
    this.u = {
      t: { value: this.main.texture }, tDepth: { value: this.main.depthTexture }, tBloom: { value: this.b1.texture },
      px: { value: new THREE.Vector2() }, near: { value: 0.1 }, far: { value: 80 }, time: { value: 0 },
      alarm: { value: 0 }, hit: { value: 0 }, warm: { value: 0 }, dim: { value: 0 },
      zone: { value: new THREE.Vector2(13, 24) }, // khoảng cách bắt đầu và kết thúc chuyển sang hậu cảnh
    };
    this.final = quad(`precision highp float; varying vec2 vUv;
      uniform sampler2D t, tDepth, tBloom; uniform vec2 px, zone; uniform float near, far, time, alarm, hit, warm, dim;
      float lin(vec2 p){ float z = texture2D(tDepth, p).r * 2. - 1.; return 2. * near * far / (far + near - z * (far - near)); }
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      vec3 paintAt(vec2 uv, vec2 s){
        vec3 best = vec3(0.); float low = 1e9;
        for (int q = 0; q < 4; q++) {
          vec2 dir = vec2(q & 1, q >> 1) * 2. - 1.;
          vec3 m = vec3(0.), v = vec3(0.);
          for (int i = 0; i <= R; i++) for (int j = 0; j <= R; j++) {
            vec3 c = min(texture2D(t, uv + vec2(i, j) * dir * s).rgb, vec3(4.)); m += c; v += c * c;
          }
          float n = float((R + 1) * (R + 1)); m /= n; v = abs(v / n - m * m);
          float e = v.r + v.g + v.b; if (e < low) { low = e; best = m; }
        }
        return best;
      }
      void main(){
        vec2 c = vUv - .5;
        float z = lin(vUv);
        float back = smoothstep(zone.x, zone.y, z);
        vec2 uv = vUv;
        #ifdef CRISP
        vec3 col = min(texture2D(t, uv).rgb, vec3(4.));
        if (back > .01) col = mix(col, paintAt(uv, px * 2.), min(back * 5., 1.));
        #else
        vec3 col = paintAt(uv, px * mix(1., 2., back));
        #endif
        if (hit > .01) { col.r = mix(col.r, texture2D(t, uv + c * .025 * hit).r, .7); col.b = mix(col.b, texture2D(t, uv - c * .025 * hit).b, .7); }
        // Viền mực: chỗ độ sâu gãy đột ngột, mảnh hơn ở xa.
        #ifdef CRISP
        vec2 w = 1. / vec2(textureSize(tDepth, 0)); // đúng một điểm ảnh, lẻ ra là viền đứt đoạn
        #else
        vec2 w = px * 1.2;
        #endif
        float gap = lin(uv + vec2(w.x, 0.)) + lin(uv - vec2(w.x, 0.)) + lin(uv + vec2(0., w.y)) + lin(uv - vec2(0., w.y)) - 4. * z;
        float d = abs(gap);
        #ifdef CRISP
        // Quân tối màu thì mép của nó sáng lên, vì viền mực đen chìm mất trên nền tím.
        float ink = smoothstep(.012, .05, d / min(z, 13.)) * (1. - back) * .8;
        float dark = step(0., gap) * (1. - smoothstep(.06, .16, dot(col, vec3(.3, .55, .15))));
        col = mix(col, mix(col * vec3(.16, .1, .24), col * 1.5 + vec3(.1, .16, .24), dark), ink);
        #else
        float ink = smoothstep(.012, .05, d / z) * (1. - back) * .62;
        col = mix(col, col * vec3(.16, .1, .24), ink);
        #endif
        col += texture2D(tBloom, uv).rgb * .6;
        // Đường cong phim, bóng ngả chàm, sáng ngả hổ phách.
        col = col * (1. + col * .12) / (1. + col * .42);
        float l = dot(col, vec3(.3, .55, .15));
        col = mix(col, col * vec3(.8, .88, 1.28) + vec3(.006, .004, .022), (1. - smoothstep(0., .35, l)) * .8);
        col = mix(col, col * vec3(1.08, 1.01, .88), smoothstep(.3, .9, l) * .7);
        col = mix(vec3(l), col, 1.16);
        float v = dot(c, c);
        col *= 1. - smoothstep(.12, .62, v) * .72;
        col += vec3(.95, .05, .38) * alarm * smoothstep(.1, .5, v) * .55;
        col += vec3(1., .72, .3) * warm * (.06 + v * .9);
        col *= 1. - dim;
        col = pow(clamp(col, 0., 1.), vec3(1. / 2.2));
        col += (hash(floor(vUv / px / 1.5) + floor(time * 12.)) - .5) * .028;
        gl_FragColor = vec4(col, 1.);
      }`, this.u);
    this.final.defines = crisp ? { R: 2, CRISP: 1 } : { R: 3 };
  }

  setSize(w, h) {
    this.main.setSize(w, h);
    this.b1.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
    this.b2.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
    // Nét cọ giữ cỡ theo màn hình chứ không theo số điểm ảnh.
    const s = Math.max(0.55, Math.min(h / 1150, w / 2000));
    this.u.px.value.set(s / w, s / h);
  }

  pass(mat, out) {
    this.mesh.material = mat;
    this.r.setRenderTarget(out);
    this.r.render(this.scene, this.cam);
  }

  render(scene, camera, time) {
    this.r.setRenderTarget(this.main);
    this.r.render(scene, camera);
    this.bright.uniforms.t.value = this.main.texture;
    this.bright.uniforms.px.value.set(1 / this.main.width, 1 / this.main.height);
    this.pass(this.bright, this.b1);
    for (const k of [1, 2.2]) {
      this.blur.uniforms.t.value = this.b1.texture;
      this.blur.uniforms.d.value.set((k * 1.3) / this.b1.width, 0);
      this.pass(this.blur, this.b2);
      this.blur.uniforms.t.value = this.b2.texture;
      this.blur.uniforms.d.value.set(0, (k * 1.3) / this.b1.height);
      this.pass(this.blur, this.b1);
    }
    this.u.time.value = time;
    this.u.near.value = camera.near;
    this.u.far.value = camera.far;
    if (this.crisp) { const d = camera.position.length(); this.u.zone.value.set(d + 5, d + 14); } // cầm dọc máy quay đứng xa, hậu cảnh phải lùi theo
    this.pass(this.final, null);
  }
}
