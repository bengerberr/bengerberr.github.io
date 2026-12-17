// GPU grass & flowers (world-locked tiling around the camera), instanced trees/rocks/bushes in chunks.
import * as THREE from 'three';
import { W, heightAt, normalAt, maskAt, regionAt, distPoly, ROADS, RIVER, VILLAGE, addCollider, REGIONS } from './world.js';
import { mulberry32, makeNoise, smooth } from './noise.js';

// ---------- grass ----------
const grassVS = `
precision highp float;
attribute vec2 aOff; attribute vec3 aRnd;
uniform vec3 uCenter; uniform float uR; uniform sampler2D uH; uniform sampler2D uCol; uniform float uTime; uniform vec3 uPlayer;
uniform float uHeightScale; uniform float uFlower;
varying vec3 vCol; varying float vY; varying float vFogDepth; varying vec3 vN; varying float vAO;
void main(){
  vec2 w = aOff + 2.0*uR*floor((uCenter.xz - aOff)/(2.0*uR) + 0.5);
  vec2 tuv = (w + 512.0)/1024.0;
  vec4 hd = texture2D(uH, tuv);
  float dens = hd.g;
  float d = length(w - uCenter.xz);
  float fade = smoothstep(uR, uR*0.62, d);
  float alive = step(aRnd.x, dens * (uFlower > 0.5 ? smoothstep(0.35,0.75, fract(sin(dot(floor(w/9.0),vec2(12.9898,78.233)))*43758.5453)) : 1.0));
  float sc = fade * alive;
  vec3 p = position;
  float ang = aRnd.y * 6.2831;
  float hgt = uHeightScale * (0.55 + aRnd.z*0.75) * sc;
  p.y *= hgt; p.x *= (0.9+aRnd.z*0.4) * (uFlower>0.5? hgt*1.6 : 1.0); p.z *= (uFlower>0.5? hgt*1.6 : 1.0);
  float c = cos(ang), s = sin(ang);
  p.xz = mat2(c,-s,s,c) * p.xz;
  float t = p.y / max(hgt, 0.001);
  // wind
  float wv = sin(uTime*1.7 + w.x*0.13 + w.y*0.07) + 0.5*sin(uTime*3.1 + w.x*0.4);
  vec2 bend = vec2(0.22, 0.12) * wv * t*t * hgt;
  // player push
  vec2 pd = w - uPlayer.xz; float pl = length(pd);
  bend += (pl < 1.1 && abs(uPlayer.y - hd.r) < 1.5) ? normalize(pd+1e-4) * (1.1-pl) * 0.7 * t : vec2(0.0);
  p.xz += bend; p.y -= dot(bend,bend)*0.5;
  vec3 wp = vec3(w.x, hd.r, w.y) + p;
  vec3 base = texture2D(uCol, tuv).rgb;
  vCol = base; vY = t; vAO = mix(0.45, 1.0, t);
  vN = normalize(vec3(-s*0.3, 1.0, c*0.3));
  vec4 mv = viewMatrix * vec4(wp,1.0);
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const grassFS = `
precision highp float;
varying vec3 vCol; varying float vY; varying float vFogDepth; varying vec3 vN; varying float vAO;
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uSky; uniform vec3 uGround; uniform vec3 uFogColor; uniform float uFogDensity;
uniform vec3 uTint; uniform float uFlower;
void main(){
  vec3 albedo = vCol * mix(vec3(0.72,0.8,0.6), vec3(1.25,1.2,0.85), vY);
  if (uFlower > 0.5) albedo = mix(vCol*0.7, uTint, smoothstep(0.55,0.75,vY));
  float ndl = max(dot(vN, uSunDir), 0.0)*0.6 + 0.4;
  vec3 light = uSunCol * ndl * 0.33 + mix(uGround, uSky, 0.5+0.5*vN.y) * 0.9;
  vec3 col = albedo * light * vAO;
  col += uSunCol * 0.08 * vY * vY; // translucency tip glow
  float fogF = 1.0 - exp(-uFogDensity*uFogDensity*vFogDepth*vFogDepth);
  col = mix(col, uFogColor, fogF);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

function bladeGeometry() {
  // 7-vertex tapered blade (3 segments)
  const w = 0.055, pts = [[-w, 0], [w, 0], [-w * 0.8, 0.35], [w * 0.8, 0.35], [-w * 0.45, 0.7], [w * 0.45, 0.7], [0, 1]];
  const pos = []; for (const [x, y] of pts) pos.push(x, y, 0);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6]);
  return g;
}
function flowerGeometry() {
  // stem + cross of 2 petal quads
  const pos = [], idx = [];
  const add = (a, b, c, d) => { const o = pos.length / 3; pos.push(...a, ...b, ...c, ...d); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  add([-0.01, 0, 0], [0.01, 0, 0], [0.01, 0.6, 0], [-0.01, 0.6, 0]);
  const y = 0.62, r = 0.09;
  add([-r, y, -r], [r, y, -r], [r, y + 0.02, r], [-r, y + 0.02, r]);
  add([-r * 1.3, y + 0.01, 0], [0, y + 0.03, -r * 1.3], [r * 1.3, y + 0.01, 0], [0, y + 0.03, r * 1.3]);
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}

export class Grass {
  constructor(scene, heightTex, colorTex, quality) {
    this.layers = [];
    const mk = (geo, count, R, hs, flower, tint) => {
      const rnd = mulberry32(flower ? 99 : 7);
      const off = new Float32Array(count * 2), r3 = new Float32Array(count * 3);
      // stratified jitter for even coverage
      const side = Math.ceil(Math.sqrt(count)), cell = 2 * R / side;
      for (let i = 0; i < count; i++) {
        const gx = i % side, gz = (i / side) | 0;
        off[i * 2] = -R + (gx + rnd()) * cell; off[i * 2 + 1] = -R + (gz + rnd()) * cell;
        r3[i * 3] = rnd(); r3[i * 3 + 1] = rnd(); r3[i * 3 + 2] = rnd();
      }
      const g = geo.clone(); g.instanceCount = count;
      g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 2));
      g.setAttribute('aRnd', new THREE.InstancedBufferAttribute(r3, 3));
      const uniforms = {
        uCenter: { value: new THREE.Vector3() }, uR: { value: R }, uH: { value: heightTex }, uCol: { value: colorTex }, uTime: { value: 0 },
        uPlayer: { value: new THREE.Vector3() }, uHeightScale: { value: hs }, uFlower: { value: flower ? 1 : 0 }, uTint: { value: new THREE.Color(tint || '#fff') },
        uSunDir: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() }, uSky: { value: new THREE.Color() }, uGround: { value: new THREE.Color() },
        uFogColor: { value: new THREE.Color() }, uFogDensity: { value: 0.002 },
      };
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: grassVS, fragmentShader: grassFS, uniforms, side: THREE.DoubleSide }));
      m.frustumCulled = false; scene.add(m); this.layers.push(m); return m;
    };
    const hi = quality !== 'low';
    const nB = quality === 'high' ? 80000 : quality === 'mid' ? 48000 : 24000, rB = quality === 'high' ? 32 : quality === 'mid' ? 26 : 20;
    mk(bladeGeometry(), nB, rB, 0.46, false);
    const fl = flowerGeometry();
    mk(fl, hi ? 2200 : 1100, 34, 0.55, true, '#f4f0e0');
    mk(fl, hi ? 1600 : 800, 34, 0.5, true, '#f2c83a');
    mk(fl, hi ? 1300 : 650, 34, 0.5, true, '#b48ee6');
    mk(fl, hi ? 900 : 450, 34, 0.48, true, '#e86a5a');
  }
  update(dt, center, player, env, scene) {
    for (const m of this.layers) {
      const u = m.material.uniforms;
      u.uTime.value += dt; u.uCenter.value.copy(center); u.uPlayer.value.copy(player);
      u.uSunDir.value.copy(env.sun.position).sub(env.sun.target.position).normalize();
      u.uSunCol.value.copy(env.sun.color).multiplyScalar(env.sun.intensity);
      u.uSky.value.copy(env.hemi.color).multiplyScalar(env.hemi.intensity); u.uGround.value.copy(env.hemi.groundColor).multiplyScalar(env.hemi.intensity);
      u.uFogColor.value.copy(scene.fog.color); u.uFogDensity.value = scene.fog.density;
    }
  }
}

// ---------- trees, rocks, bushes (instanced in chunks) ----------
const CHUNK = 128;
export class Forest {
  constructor(scene, variants, quality) {
    this.chunks = new Map(); this.scene = scene;
    const rnd = mulberry32(4242), nz = makeNoise(303);
    const hi = quality !== 'low';
    // material with wind sway
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
    const uTime = { value: 0 }; this.uTime = uTime;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        { vec3 ip = instanceMatrix[3].xyz; float sway = max(transformed.y - 1.5, 0.0) * 0.012;
          transformed.x += sin(uTime*1.3 + ip.x*0.05 + ip.z*0.03) * sway * transformed.y * 0.35;
          transformed.z += cos(uTime*1.1 + ip.z*0.05) * sway * transformed.y * 0.25; }
        #endif`);
    };
    mat.customProgramCacheKey = () => 'tree-sway';
    const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
    this.materials = [mat, rockMat];
    const lists = new Map(); // key chunk|kind|variant -> matrices
    const push = (kind, vi, x, y, z, yaw, s) => {
      const ck = Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK), k = ck + '|' + kind + '|' + vi;
      let L = lists.get(k); if (!L) lists.set(k, L = { ck, kind, vi, m: [] });
      const M = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(s, s, s));
      L.m.push(M);
    };
    const keepOut = (x, z) => {
      if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 52) return true;
      if (W.pasture && Math.hypot(x - W.pasture.x, z - W.pasture.z) < 26) return true;
      for (const s of W.shrines) if (Math.hypot(x - s.x, z - s.z) < 11) return true;
      for (const s of W.wardstones) if (Math.hypot(x - s.x, z - s.z) < 18) return true;
      for (const s of W.towers) if (Math.hypot(x - s.x, z - s.z) < 7) return true;
      for (const p of W.props) if (Math.hypot(x - p.x, z - p.z) < (p.kind === 'house' ? 9 : 5)) return true;
      if (Math.hypot(x - W.sanctum.x, z - W.sanctum.z) < 32) return true;
      return false;
    };
    const N = { x: 0, y: 0, z: 0 };
    const target = hi ? 4200 : 2600; let placed = 0;
    for (let t = 0; t < 200000 && placed < target; t++) {
      const x = (rnd() - 0.5) * 900, z = (rnd() - 0.5) * 900; if (Math.hypot(x, z) > 440) continue;
      const h = heightAt(x, z); if (h < 1.2) continue;
      normalAt(x, z, N); if (N.y < 0.82) continue;
      const m = maskAt(x, z); if (m.path > 0.3 || m.sand > 0.5 || m.rock > 0.6) continue;
      const reg = regionAt(x, z);
      const patch = nz(x / 70, z / 70) * 0.5 + 0.5;
      let p = [0.10, 0.6, 0.12, 0.14, 0.16, 0.05][reg] * (0.25 + patch * 1.6);
      if (h > 95) p *= 0.4;
      if (rnd() > p || keepOut(x, z)) continue;
      if (distPoly(x, z, RIVER) < 8) continue;
      // species by region / altitude
      let kind = 'oak';
      if (reg === 1) kind = rnd() < 0.55 ? 'oak' : rnd() < 0.6 ? 'birch' : 'pine';
      if (reg === 4 || h > 70) kind = 'pine';
      if (reg === 3) kind = rnd() < 0.35 ? 'deadTree' : 'pine';
      if (reg === 2) kind = rnd() < 0.3 ? 'willow' : rnd() < 0.5 ? 'birch' : 'oak';
      if (reg === 0) kind = rnd() < 0.75 ? 'oak' : 'birch';
      const vs = variants.trees[kind] || variants.trees.oak; const vi = (rnd() * vs.length) | 0;
      const s = 0.8 + rnd() * 0.5;
      push('tree:' + kind, vi, x, h - 0.15, z, rnd() * 6.28, s);
      addCollider({ type: 'cyl', x, y: h + 3, z, r: 0.42 * s, hh: 3, climb: false, tree: true });
      placed++;
    }
    // bushes and rocks
    for (let t = 0, nb = 0, nr = 0; t < 120000 && (nb < (hi ? 2600 : 1400) || nr < 900); t++) {
      const x = (rnd() - 0.5) * 900, z = (rnd() - 0.5) * 900; if (Math.hypot(x, z) > 440) continue;
      const h = heightAt(x, z); if (h < 0.6) continue; normalAt(x, z, N);
      const m = maskAt(x, z); if (m.path > 0.3 || keepOut(x, z)) continue;
      const reg = regionAt(x, z);
      if (rnd() < 0.45) { // rock
        if (nr >= 900) continue;
        const rp = 0.1 + m.rock * 0.8 + (reg === 3 || reg === 4 ? 0.3 : 0);
        if (rnd() > rp) continue;
        const vi = (rnd() * variants.rocks.length) | 0, big = vi >= variants.rocks.length - 2;
        if (big && N.y > 0.9 && rnd() < 0.7) continue;
        const s = big ? 0.8 + rnd() * 0.8 : 0.6 + rnd() * 1.4;
        push('rock', vi, x, h - 0.3 * s, z, rnd() * 6.28, s);
        const rad = (variants.rockRadius ? variants.rockRadius[vi] : 1) * s;
        if (rad > 0.5) addCollider({ type: 'cyl', x, y: h + rad * 0.5, z, r: rad * 0.85, hh: rad * 0.8, climb: true, rock: true });
        nr++;
      } else {
        if (nb >= (hi ? 2600 : 1400) || N.y < 0.85 || m.sand > 0.4 || h > 100) continue;
        const bp = [0.5, 0.9, 0.4, 0.25, 0.3, 0.2][reg]; if (rnd() > bp) continue;
        const vi = (rnd() * variants.bushes.length) | 0;
        push('bush', vi, x, h - 0.1, z, rnd() * 6.28, 0.7 + rnd() * 0.6); nb++;
      }
    }
    // one near (detailed) + one far (low-poly) InstancedMesh per variant; instances re-bucketed as the camera moves
    const byVar = new Map();
    for (const L of lists.values()) { const k = L.kind + '|' + L.vi; let v = byVar.get(k); if (!v) byVar.set(k, v = { kind: L.kind, vi: L.vi, m: [] }); v.m.push(...L.m); }
    this.sets = [];
    for (const v of byVar.values()) {
      let geo;
      if (v.kind === 'rock') geo = variants.rocks[v.vi]; else if (v.kind === 'bush') geo = variants.bushes[v.vi]; else geo = variants.trees[v.kind.split(':')[1]][v.vi];
      const low = v.kind.startsWith('tree') ? lowPolyTree(geo) : v.kind === 'rock' ? geo : null;
      const pos = new Float32Array(v.m.length * 2); v.m.forEach((M, i) => { pos[i * 2] = M.elements[12]; pos[i * 2 + 1] = M.elements[14]; });
      const mk = (g, shadow) => { const im = new THREE.InstancedMesh(g, v.kind === 'rock' ? rockMat : mat, v.m.length); im.count = 0; im.castShadow = shadow; im.receiveShadow = true; im.frustumCulled = false; scene.add(im); return im; };
      this.sets.push({ mats: v.m, pos, near: mk(geo, v.kind !== 'bush'), mid: mk(geo, false), far: low ? mk(low, false) : null, bush: v.kind === 'bush' });
    }
    this.viewDist = quality === 'high' ? 440 : quality === 'mid' ? 400 : 320; this.lodDist = quality === 'high' ? 120 : quality === 'mid' ? 88 : 75; this.lastC = null;
  }
  rebucket(cam) {
    const nd2 = this.lodDist ** 2, fd2 = this.viewDist ** 2, bd2 = (this.lodDist * 0.6) ** 2;
    for (const S of this.sets) {
      let n = 0, m = 0, f = 0; const near = S.near, mid = S.mid, far = S.far, P = S.pos, sd2 = 58 * 58;
      for (let i = 0; i < S.mats.length; i++) {
        const dx = P[i * 2] - cam.x, dz = P[i * 2 + 1] - cam.z, d2 = dx * dx + dz * dz;
        if (d2 < sd2) near.setMatrixAt(n++, S.mats[i]);
        else if (d2 < (S.bush ? bd2 : nd2)) mid.setMatrixAt(m++, S.mats[i]);
        else if (far && d2 < fd2) far.setMatrixAt(f++, S.mats[i]);
      }
      near.count = n; near.instanceMatrix.needsUpdate = true; near.visible = n > 0;
      mid.count = m; mid.instanceMatrix.needsUpdate = true; mid.visible = m > 0;
      if (far) { far.count = f; far.instanceMatrix.needsUpdate = true; far.visible = f > 0; }
    }
  }
  update(dt, cam) {
    this.uTime.value += dt;
    if (!this.lastC || Math.hypot(cam.x - this.lastC.x, cam.z - this.lastC.z) > 12) { this.lastC = { x: cam.x, z: cam.z }; this.rebucket(cam); }
  }
}

// Low-poly stand-in for a tree: trunk prism + 1-2 lumpy blobs coloured from the source foliage
function lowPolyTree(src) {
  const pos = src.attributes.position, col = src.attributes.color; src.computeBoundingBox(); const bb = src.boundingBox;
  const H = bb.max.y; let fy0 = H, fc = [0, 0, 0], fn = 0, tc = [0, 0, 0], tn = 0, rx = 0;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i), r = Math.hypot(pos.getX(i), pos.getZ(i)); const c = col ? [col.getX(i), col.getY(i), col.getZ(i)] : [0.3, 0.5, 0.2];
    if (r > 0.6 || y > H * 0.45) { fc[0] += c[0]; fc[1] += c[1]; fc[2] += c[2]; fn++; fy0 = Math.min(fy0, y); rx = Math.max(rx, r); } else { tc[0] += c[0]; tc[1] += c[1]; tc[2] += c[2]; tn++; } }
  fn = Math.max(fn, 1); tn = Math.max(tn, 1);
  const trunk = new THREE.CylinderGeometry(0.18, 0.32, Math.max(fy0, H * 0.3) + 0.5, 5, 1, true).translate(0, (Math.max(fy0, H * 0.3) + 0.5) / 2, 0).toNonIndexed();
  const fh = H - fy0, blob = new THREE.IcosahedronGeometry(1, 1).toNonIndexed();
  const p = blob.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.12 * Math.sin(x * 5 + z * 3) ; p.setXYZ(i, x * rx * 0.9 * k, fy0 + (y * 0.5 + 0.5) * fh, z * rx * 0.9 * k); }
  const paint = (g, c, shade) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); g.computeBoundingBox(); const y0 = g.boundingBox.min.y, y1 = g.boundingBox.max.y; for (let i = 0; i < n; i++) { const t = shade ? 0.75 + 0.45 * (g.attributes.position.getY(i) - y0) / (y1 - y0 + 1e-3) : 1; a[i * 3] = c[0] * t; a[i * 3 + 1] = c[1] * t; a[i * 3 + 2] = c[2] * t; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); };
  paint(trunk, tc.map(v => v / tn), false); paint(blob, fc.map(v => v / fn), true);
  trunk.deleteAttribute('uv'); blob.deleteAttribute('uv');
  const m = mergeGeos([trunk, blob]); m.computeVertexNormals(); return m;
}
// Fallback variants (used if props.js is missing a list)
export function fallbackVariants() {
  const tint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); const col = new THREE.Color(c); for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const tree = () => { const t = tint(new THREE.CylinderGeometry(0.2, 0.35, 4, 6).translate(0, 2, 0), '#6b4a2f'); const f = tint(new THREE.IcosahedronGeometry(2.4, 1).translate(0, 5, 0), '#4f7a2f'); return mergeGeos([t, f]); };
  const rock = () => tint(new THREE.DodecahedronGeometry(1, 0), '#888');
  return { trees: { oak: [tree()], pine: [tree()], birch: [tree()], willow: [tree()], deadTree: [tree()] }, rocks: [rock(), rock(), rock()], bushes: [tint(new THREE.IcosahedronGeometry(0.8, 0).translate(0, 0.5, 0), '#4a7a30')] };
}
export function mergeGeos(list) {
  const out = []; for (const g of list) out.push(g.index ? g.toNonIndexed() : g);
  const attrs = ['position', 'normal', 'color']; const merged = new THREE.BufferGeometry();
  for (const a of attrs) { const parts = out.map(g => g.attributes[a]).filter(Boolean); if (parts.length !== out.length) continue; const len = parts.reduce((s, p) => s + p.array.length, 0); const arr = new Float32Array(len); let o = 0; for (const p of parts) { arr.set(p.array, o); o += p.array.length; } merged.setAttribute(a, new THREE.BufferAttribute(arr, 3)); }
  if (!merged.attributes.normal) merged.computeVertexNormals();
  return merged;
}
