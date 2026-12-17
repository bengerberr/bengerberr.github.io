// Sky dome (gradient, sun, moon, clouds, stars), lighting, day/night cycle, water.
import * as THREE from 'three';
import { WATER_Y } from './world.js';

const skyVS = `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = (projectionMatrix*p).xyww; }`;
const skyFS = `
precision highp float;
varying vec3 vDir;
uniform vec3 uSun; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGround; uniform vec3 uSunCol;
uniform float uTime; uniform float uNight; uniform float uCloud;
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5;} return s; }
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uZenith, pow(clamp(h,0.0,1.0), 0.55));
  col = mix(col, uGround, smoothstep(0.0,-0.25,h));
  float sd = max(dot(d, uSun), 0.0);
  // sun glow & disc
  col += uSunCol * (pow(sd, 6.0)*0.25 + pow(sd, 64.0)*0.6) * (1.0-uNight*0.8);
  col += uSunCol * smoothstep(0.9993, 0.9996, sd) * 6.0 * (1.0-uNight);
  // moon (opposite sun)
  float md = max(dot(d, -uSun), 0.0);
  col += vec3(0.85,0.9,1.0) * smoothstep(0.99955,0.9997,md) * 1.6 * uNight;
  col += vec3(0.3,0.4,0.6) * pow(md, 40.0) * 0.25 * uNight;
  // stars
  if (uNight > 0.01 && h > 0.0) {
    vec2 sp = d.xz / (d.y + 0.4) * 120.0;
    float s = hash(floor(sp)); float tw = 0.6+0.4*sin(uTime*3.0 + s*50.0);
    col += vec3(smoothstep(0.996,1.0,s) * tw * 1.4) * uNight * smoothstep(0.0,0.3,h);
  }
  // clouds: projected on a plane
  if (h > 0.0) {
    vec2 uv = d.xz / (h + 0.12) * 1.3 + vec2(uTime*0.006, uTime*0.002);
    float c = fbm(uv*1.2);
    c = smoothstep(0.45 - uCloud*0.25, 0.85, c);
    float lit = 0.75 + 0.35*fbm(uv*1.2 + uSun.xz*0.15);
    vec3 cc = mix(uHorizon*1.1, vec3(1.0), 0.6) * lit;
    cc = mix(cc, uSunCol*1.2, pow(sd,8.0)*0.5);
    cc *= 1.0 - uNight*0.82;
    col = mix(col, cc, c * smoothstep(0.0, 0.18, h) * 0.9);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export class Environment {
  constructor(scene, renderer) {
    this.scene = scene;
    this.t = 0.34; // time of day 0..1 (0.25 = sunrise, 0.5 = noon, 0.75 = sunset)
    this.dayLength = 1200; // seconds per full day
    this.uniforms = {
      uSun: { value: new THREE.Vector3(0, 1, 0) }, uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
      uGround: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() }, uTime: { value: 0 }, uNight: { value: 0 }, uCloud: { value: 0.5 },
    };
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({ vertexShader: skyVS, fragmentShader: skyFS, uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false }));
    sky.scale.setScalar(3000); sky.frustumCulled = false; sky.renderOrder = -10;
    this.sky = sky; scene.add(sky);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    const S = this.sun.shadow; S.mapSize.set(2048, 2048); S.bias = -0.0004; S.normalBias = 0.04;
    const cam = S.camera; cam.left = -45; cam.right = 45; cam.top = 45; cam.bottom = -45; cam.near = 1; cam.far = 400;
    scene.add(this.sun); scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x4a5a30, 1.0); scene.add(this.hemi);
    this.fog = new THREE.FogExp2(0xbcd0e0, 0.0022); scene.fog = this.fog;
    this.sunDir = new THREE.Vector3();
    this.keys = [
      // t, zenith, horizon, sunCol, sunI, hemiSky, hemiGround, hemiI, fog
      [0.00, '#08102a', '#1c2a4a', '#7080b0', 0.55, '#4a5a8a', '#1e2430', 0.75, '#18223a'],
      [0.22, '#0e1a38', '#3a3a58', '#ff8a50', 0.5, '#58608a', '#262a28', 0.65, '#3a3d55'],
      [0.27, '#3f6fb0', '#f4a070', '#ffb070', 2.0, '#a8b8d8', '#5a5040', 0.8, '#d8b8a0'],
      [0.35, '#3a78c8', '#bcd6ee', '#fff0d8', 3.2, '#c4dcff', '#5a6a3a', 1.05, '#c0d4e6'],
      [0.50, '#2f72c8', '#b6d4f0', '#fff6e8', 3.6, '#c8e0ff', '#5c6c3c', 1.1, '#bcd2ea'],
      [0.65, '#3876c4', '#c4d8ec', '#fff0d8', 3.2, '#c4dcff', '#5a6a3a', 1.0, '#c4d6e8'],
      [0.73, '#4a6aa8', '#f0a068', '#ff9050', 2.0, '#b0a8c8', '#5a4a3a', 0.8, '#e0a888'],
      [0.78, '#16203e', '#5a3a50', '#ff6040', 0.5, '#5a5a80', '#262228', 0.65, '#40344a'],
      [1.00, '#08102a', '#1c2a4a', '#7080b0', 0.55, '#4a5a8a', '#1e2430', 0.75, '#18223a'],
    ].map(k => k.map((v, i) => typeof v === 'string' ? new THREE.Color(v) : v));
  }
  update(dt, focus) {
    this.t = (this.t + dt / this.dayLength) % 1;
    const t = this.t, U = this.uniforms; U.uTime.value += dt;
    // sun path
    const a = (t - 0.25) * Math.PI * 2; // 0 at sunrise
    this.sunDir.set(Math.cos(a) * 0.8, Math.sin(a), 0.45).normalize();
    const night = THREE.MathUtils.smoothstep(-this.sunDir.y, -0.02, 0.18);
    U.uNight.value = night;
    // interpolate keys
    let i = 0; while (i < this.keys.length - 2 && this.keys[i + 1][0] <= t) i++;
    const A = this.keys[i], B = this.keys[i + 1], f = (t - A[0]) / (B[0] - A[0]);
    const lc = (k, out) => out.copy(A[k]).lerp(B[k], f);
    lc(1, U.uZenith.value); lc(2, U.uHorizon.value); lc(3, U.uSunCol.value);
    U.uGround.value.copy(U.uHorizon.value).multiplyScalar(0.55);
    U.uSun.value.copy(this.sunDir);
    // light follows the sun by day, the moon by night
    const lightDir = this.sunDir.y > -0.05 ? this.sunDir : this._moon || (this._moon = new THREE.Vector3());
    if (this.sunDir.y <= -0.05) this._moon.copy(this.sunDir).negate();
    const li = A[4] + (B[4] - A[4]) * f;
    this.sun.intensity = li;
    this.sun.color.copy(U.uSunCol.value);
    if (night > 0.5) this.sun.color.set(0x8fa6d8);
    this.hemi.color.copy(A[5]).lerp(B[5], f); this.hemi.groundColor.copy(A[6]).lerp(B[6], f); this.hemi.intensity = A[7] + (B[7] - A[7]) * f;
    this.fog.color.copy(A[8]).lerp(B[8], f);
    // shadow camera centred on the player, snapped to texels to avoid shimmering
    const snap = 90 / 2048;
    const fx = Math.round(focus.x / snap) * snap, fz = Math.round(focus.z / snap) * snap;
    this.sun.target.position.set(fx, focus.y, fz);
    this.sun.position.set(fx + lightDir.x * 150, focus.y + Math.max(0.15, lightDir.y) * 150, fz + lightDir.z * 150);
    this.sun.target.updateMatrixWorld();
    this.sky.position.copy(focus);
    return night;
  }
  get isNight() { return this.uniforms.uNight.value > 0.5; }
}

// ---------------- Water -----------------
export function makeWater(normalTex) {
  normalTex.wrapS = normalTex.wrapT = THREE.RepeatWrapping;
  const uniforms = {
    uTime: { value: 0 }, uNormal: { value: normalTex }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
    uSky: { value: new THREE.Color(0.6, 0.75, 0.9) }, uDeep: { value: new THREE.Color(0.05, 0.22, 0.28) }, uShallow: { value: new THREE.Color(0.18, 0.5, 0.5) },
    uHeight: { value: null }, uFogColor: { value: new THREE.Color() }, uFogDensity: { value: 0.002 }, uNight: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `varying vec3 vW; varying float vFogDepth; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; vec4 mv = viewMatrix*w; vFogDepth = -mv.z; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `
precision highp float;
varying vec3 vW; varying float vFogDepth;
uniform float uTime; uniform sampler2D uNormal; uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uSky; uniform vec3 uDeep; uniform vec3 uShallow;
uniform sampler2D uHeight; uniform vec3 uFogColor; uniform float uFogDensity; uniform float uNight;
void main(){
  vec2 uv = vW.xz;
  vec3 n1 = texture2D(uNormal, uv*0.045 + vec2(uTime*0.012, uTime*0.008)).xzy*2.0-1.0;
  vec3 n2 = texture2D(uNormal, uv*0.11 - vec2(uTime*0.02, -uTime*0.015)).xzy*2.0-1.0;
  vec3 n = normalize(n1 + n2*0.6 + vec3(0.0,2.2,0.0));
  vec3 V = normalize(cameraPosition - vW);
  float fres = 0.04 + 0.96*pow(1.0 - max(dot(n,V),0.0), 5.0);
  float th = texture2D(uHeight, (vW.xz + 512.0)/1024.0).r;
  float depth = clamp(-th, 0.0, 30.0);
  vec3 water = mix(uShallow, uDeep, smoothstep(0.2, 6.0, depth));
  vec3 R = reflect(-V, n);
  vec3 refl = mix(uSky*0.85, uSky*1.15, clamp(R.y,0.0,1.0));
  vec3 col = mix(water, refl, fres);
  float spec = pow(max(dot(R, uSun), 0.0), 220.0) * 4.0 * (1.0-uNight);
  col += uSunCol * spec;
  // shoreline foam
  float foam = smoothstep(0.55, 0.0, depth) * (0.55 + 0.45*sin(uTime*1.6 + depth*9.0 + n1.x*4.0));
  col = mix(col, vec3(0.92), foam*0.55);
  float alpha = clamp(0.55 + depth*0.12 + fres*0.4, 0.0, 0.97) ;
  alpha = max(alpha, foam*0.6);
  float fogF = 1.0 - exp(-uFogDensity*uFogDensity*vFogDepth*vFogDepth);
  col = mix(col, uFogColor, fogF);
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}`,
  });
  const geo = new THREE.PlaneGeometry(2400, 2400, 1, 1); geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat); mesh.position.y = WATER_Y; mesh.renderOrder = 2;
  mesh.userData.uniforms = uniforms;
  return mesh;
}
