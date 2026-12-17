// Lumen Vale — procedural props library (three.js r170)
// All geometry is generated at runtime, vertex coloured, merged per material.
// Units: metres, Y up. Groups follow src/CONTRACTS.md (userData.colliders / glow / interact).
// Triangle counts quoted per export were measured with the default arguments.

import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';

const { mergeGeometries, mergeVertices } = BufferGeometryUtils;

// ---------------------------------------------------------------------------
// RNG + noise
// ---------------------------------------------------------------------------
let _seed = 1;
function seed(s) { _seed = (s >>> 0) || 1; }
function rnd() {
  _seed = (_seed + 0x6D2B79F5) | 0;
  let t = _seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const rr = (a, b) => a + (b - a) * rnd();
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

function hash3(x, y, z) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const a = lerp(lerp(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u), lerp(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v);
  const b = lerp(lerp(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u), lerp(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v);
  return lerp(a, b, w);
}
function fbm(x, y, z) {
  return vnoise(x, y, z) * 0.6 + vnoise(x * 2.13 + 31.7, y * 2.13 + 11.3, z * 2.13 + 5.1) * 0.28 +
    vnoise(x * 4.7 + 7.1, y * 4.7 + 3.3, z * 4.7 + 1.9) * 0.12;
}

// ---------------------------------------------------------------------------
// Palette (sRGB hex -> linear THREE.Color)
// ---------------------------------------------------------------------------
const C = (h) => new THREE.Color(h);
const P = {
  stone: C(0x9d978a), stoneLight: C(0xbdb5a3), stoneDark: C(0x6d6a64), stoneWarm: C(0xa89a82),
  rune: C(0x666a6a), runeDark: C(0x575b5e),
  moss: C(0x76894a), mossDark: C(0x55693a), dirt: C(0x5e4d3a),
  wood: C(0x84613f), woodDark: C(0x4e3926), woodLight: C(0xa98559), woodGrey: C(0x857a6a),
  plaster: C(0xe3d8bf), plasterWarm: C(0xe8d2ad),
  thatch: C(0xb09a62), slate: C(0x5a6670), terracotta: C(0xa15f45), shingle: C(0x7a5f4c),
  glass: C(0x28323a), iron: C(0x3a3937), bronze: C(0x9a7a3c),
  clothRed: C(0xb35a42), clothCream: C(0xeadfc4), clothBlue: C(0x5a7d96), clothGreen: C(0x6f8f5a),
  rope: C(0xb59b6c), ash: C(0x3c3936), hay: C(0xd1b267),
  bark: C(0x76614c), barkDark: C(0x4f4033), birchBark: C(0xe6e2d6), deadBark: C(0x8b8377),
  rock: C(0x8e8a82), rockWarm: C(0x9c8f7b), rockCool: C(0x7f8286),
};
const SH_COLORS = [C(0x6f8a78), C(0x5d7891), C(0x8a4b3b), C(0x8a7a4a)];

// ---------------------------------------------------------------------------
// Shared materials
// ---------------------------------------------------------------------------
export const MATERIALS = {
  std: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 }),
  flat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, flatShading: true }),
  cloth: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide }),
  foliage: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }),
  rock: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, flatShading: true }),
};
MATERIALS.std.name = 'props_std';
MATERIALS.flat.name = 'props_flat';
MATERIALS.cloth.name = 'props_cloth';
MATERIALS.foliage.name = 'props_foliage';
MATERIALS.rock.name = 'props_rock';

function glowMaterial(hex = 0x52d6c4, base = 0x2c5f58) {
  const m = new THREE.MeshStandardMaterial({ color: base, emissive: hex, emissiveIntensity: 0.15, roughness: 0.45 });
  m.name = 'props_glow';
  return m;
}

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _v = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

function prep(g) {
  if (g.index) g = g.toNonIndexed();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  g.morphAttributes = {};
  return g;
}
function place(g, o) {
  if (!o.p && !o.r && !o.s && !o.q) return;
  if (o.q) _q.copy(o.q); else { _e.set(...(o.r || [0, 0, 0]), o.ro || 'XYZ'); _q.setFromEuler(_e); }
  const s = o.s;
  if (typeof s === 'number') _s.set(s, s, s); else if (s) _s.set(s[0], s[1], s[2]); else _s.set(1, 1, 1);
  _m4.compose(_v.set(...(o.p || [0, 0, 0])), _q, _s);
  g.applyMatrix4(_m4);
}
function displace(g, amt, freq = 1.3) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setXYZ(i,
      x + (vnoise(x * freq, y * freq, z * freq) - 0.5) * 2 * amt,
      y + (vnoise(x * freq + 19.1, y * freq + 7.3, z * freq + 2.2) - 0.5) * 2 * amt,
      z + (vnoise(x * freq + 4.4, y * freq + 23.9, z * freq + 13.7) - 0.5) * 2 * amt);
  }
}

// Paint vertex colours: base colour * noise variation, moss on up-facing surfaces,
// ivy on vertical faces, dirt/AO towards ground, darkened under-faces.
function paint(g, base, o = {}) {
  const pos = g.attributes.position, nor = g.attributes.normal, n = pos.count;
  const arr = new Float32Array(n * 3);
  const isFn = typeof base === 'function';
  const bc = isFn ? null : (base.isColor ? base : C(base));
  const jit = o.jit ?? 0.07;
  const k = 1 + (rnd() * 2 - 1) * jit;
  const vary = o.vary ?? 0.14, ns = o.ns ?? 0.8, moss = o.moss ?? 0, ivy = o.ivy ?? 0;
  const ao = o.ao ?? 0.6, aoH = o.aoH ?? 1.0, base0 = o.base ?? 0, dirt = o.dirt ?? 0.35;
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
    const f = fbm(x * ns + 3.1, y * ns + 1.7, z * ns + 8.3);
    let r, gg, b;
    if (isFn) [r, gg, b] = base(x, y, z, nx, ny, nz, f);
    else { r = bc.r; gg = bc.g; b = bc.b; }
    const m = k * (1 + vary * (f * 2 - 1) * 1.5);
    r *= m; gg *= m; b *= m;
    if (moss > 0 && ny > 0.3) {
      const mf = fbm(x * 1.6 + 5.2, y * 1.6, z * 1.6 + 2.5);
      const t = sstep(0.3, 0.85, ny) * sstep(0.62 - moss * 0.5, 0.78 - moss * 0.4, mf + moss * 0.15);
      const mc = mf > 0.55 ? P.moss : P.mossDark;
      r = lerp(r, mc.r, t); gg = lerp(gg, mc.g, t); b = lerp(b, mc.b, t);
    }
    if (ivy > 0 && Math.abs(ny) < 0.5) {
      const vf = fbm(x * 0.9 + 11, y * 0.6, z * 0.9 + 7);
      const t = sstep(0.58 - ivy * 0.25, 0.66 - ivy * 0.25, vf) * sstep(o.ivyH ?? 4, 0, y - base0) * 0.9;
      const mc = vf > 0.68 ? P.moss : P.mossDark;
      r = lerp(r, mc.r, t); gg = lerp(gg, mc.g, t); b = lerp(b, mc.b, t);
    }
    if (ao > 0) {
      const t = clamp((y - base0) / aoH, 0, 1);
      const d = (1 - t) * (1 - t);
      r = lerp(r, P.dirt.r, d * dirt); gg = lerp(gg, P.dirt.g, d * dirt); b = lerp(b, P.dirt.b, d * dirt);
      const a = 1 - ao * 0.5 * d;
      r *= a; gg *= a; b *= a;
    }
    if (ny < -0.4) { const d = 1 - 0.3 * sstep(-0.4, -1, ny); r *= d; gg *= d; b *= d; }
    arr[i * 3] = r; arr[i * 3 + 1] = gg; arr[i * 3 + 2] = b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
}

// quaternion that rotates +Y to the direction a->b
function qFromTo(a, b) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = d.length();
  return { q: new THREE.Quaternion().setFromUnitVectors(_up, d.normalize()), len, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] };
}

function triCount(obj) {
  let t = 0;
  obj.traverse((o) => { if (o.isMesh) { const g = o.geometry; t += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
  return t;
}
export { triCount };

// ---------------------------------------------------------------------------
// Kit: accumulates parts per material and builds a Group
// ---------------------------------------------------------------------------
class Kit {
  constructor() { this.parts = {}; this.glowParts = []; this.colliders = []; this.group = new THREE.Group(); this.frame = null; }
  _xf(g, o) {
    place(g, o);
    if (this.frame) g.applyMatrix4(this.frame);
  }
  add(g, color, o = {}) {
    g = prep(g);
    this._xf(g, o);
    if (o.disp) { displace(g, o.disp, o.dispF ?? 1.3); g.computeVertexNormals(); }
    paint(g, color, o);
    (this.parts[o.mat || 'std'] ||= []).push(g);
    return g;
  }
  box(w, h, d, c, o = {}) { return this.add(new THREE.BoxGeometry(w, h, d, o.sx || 1, o.sy || 1, o.sz || 1), c, o); }
  cyl(rt, rb, h, seg, c, o = {}) { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg, o.hseg || 1, o.open || false, o.t0 || 0, o.tl || Math.PI * 2), c, o); }
  // a beam/box from point a to point b with cross-section s (or [sx,sz])
  beam(a, b, s, c, o = {}) {
    const { q, len, mid } = qFromTo(a, b);
    const sx = Array.isArray(s) ? s[0] : s, sz = Array.isArray(s) ? s[1] : s;
    const g = o.round ? new THREE.CylinderGeometry(sx * (o.taper ?? 1), sx, len, o.round, 1, false) : new THREE.BoxGeometry(sx, len, sz);
    return this.add(g, c, { ...o, q, p: mid, r: undefined });
  }
  glow(g, o = {}) { g = prep(g); this._xf(g, o); this.glowParts.push(g); return g; }
  with(p, ry, fn) {
    const prev = this.frame;
    const m = new THREE.Matrix4().makeRotationY(ry || 0).setPosition(p[0], p[1], p[2]);
    this.frame = prev ? prev.clone().multiply(m) : m;
    fn();
    this.frame = prev;
  }
  bc(c, h, climb = false, extra) { this.colliders.push({ type: 'box', c, h, climb, ...(extra || {}) }); }
  cc(c, r, hh, climb = false, extra) { this.colliders.push({ type: 'cyl', c, r, hh, climb, ...(extra || {}) }); }
  build(name, glowHex) {
    const g = this.group;
    g.name = name || 'prop';
    for (const key of Object.keys(this.parts)) {
      const mesh = new THREE.Mesh(mergeGeometries(this.parts[key], false), MATERIALS[key]);
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.name = name + '_' + key;
      g.add(mesh);
    }
    if (this.glowParts.length) {
      const gm = new THREE.Mesh(mergeGeometries(this.glowParts, false), glowMaterial(glowHex));
      gm.name = name + '_glow';
      g.add(gm);
      g.userData.glow = [gm];
    } else g.userData.glow = [];
    g.userData.colliders = this.colliders;
    return g;
  }
}

// ===========================================================================
// VEGETATION (geometries for InstancedMesh; origin at base centre)
// ===========================================================================
class VegKit {
  constructor() { this.parts = []; }
  push(g) { this.parts.push(g); }
  build() {
    const g = mergeGeometries(this.parts, false);
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}

function lobeGeo(r, c, sc, detail, so) {
  let g = new THREE.IcosahedronGeometry(r, detail);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  g = mergeVertices(g);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const d = 1 + (fbm(x / r * 1.4 + so, y / r * 1.4 + so * 0.7, z / r * 1.4 - so) - 0.5) * 0.7;
    x *= d * sc[0]; z *= d * sc[2]; y *= d * sc[1];
    if (y < 0) y *= 0.62;
    p.setXYZ(i, x + c[0], y + c[1], z + c[2]);
  }
  g.computeVertexNormals();
  return g.toNonIndexed();
}

// paint foliage: gradient light top/dark under, outward-facing lighter, painterly noise patches;
// also "spherify" normals around canopy centre for soft, fluffy shading.
function paintFoliage(g, cc, rad, light, dark, so = 0, soft = 0.62, vmin = 0.1) {
  const pos = g.attributes.position, nor = g.attributes.normal, n = pos.count;
  const arr = new Float32Array(n * 3);
  const d = new THREE.Vector3(), nn = new THREE.Vector3();
  const warm = light.clone().lerp(C(0xe6dc6a), 0.35);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    d.set(x - cc[0], (y - cc[1]) * 1.2, z - cc[2]).normalize();
    nn.set(nor.getX(i), nor.getY(i), nor.getZ(i));
    const out = nn.dot(d) * 0.5 + 0.5;
    const t = clamp((y - (cc[1] - rad)) / (rad * 2), 0, 1);
    const f = fbm(x * 0.8 + so, y * 0.8, z * 0.8 - so);
    let v = clamp(t * 0.72 + out * 0.38 + (f - 0.5) * 0.6 - 0.1, vmin, 1);
    const c = dark.clone().lerp(light, v);
    if (f > 0.62 && t > 0.45) c.lerp(warm, (f - 0.62) * 2.2);
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
    nn.multiplyScalar(1 - soft).addScaledVector(d, soft).normalize();
    nor.setXYZ(i, nn.x, nn.y, nn.z);
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
}

function paintBark(g, base, dark, opt = {}) {
  const pos = g.attributes.position, nor = g.attributes.normal;
  const arr = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const f = fbm(x * 4 + 2, y * 0.7, z * 4 + 5);
    const c = base.clone().lerp(dark, sstep(0.35, 0.75, f) * 0.8);
    if (opt.birch) { const m = vnoise(x * 6, y * 5, z * 6); if (m > 0.62) c.lerp(P.barkDark, 0.85); }
    if (opt.moss && nor.getY(i) > -0.2) {
      const mf = fbm(x * 2, y * 1.2, z * 2 + 9);
      if (mf > 0.55 && y < opt.moss) c.lerp(P.mossDark, sstep(0.55, 0.7, mf) * 0.8);
    }
    const ao = 1 - 0.45 * (1 - clamp(y / 0.8, 0, 1)) ** 2;
    c.multiplyScalar(ao);
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
}

function trunkGeo(h, r0, r1, { flare = 0.7, lean = 0.3, seg = 7, hseg = 5, cap = false } = {}) {
  const g0 = new THREE.CylinderGeometry(r1, r0, h, seg, hseg, !cap);
  g0.deleteAttribute('uv'); g0.deleteAttribute('normal');
  let g = mergeVertices(g0);
  const lx = rr(-1, 1) * lean, lz = rr(-1, 1) * lean, ph = rnd() * 6;
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i) + h / 2, z = p.getZ(i);
    const t = y / h, a = Math.atan2(z, x);
    const fl = 1 + flare * Math.exp(-y * 2.6) * (0.55 + 0.6 * Math.abs(Math.sin(a * 2.5 + ph)));
    const wob = 1 + (vnoise(x * 3 + ph, y * 1.5, z * 3) - 0.5) * 0.25;
    x *= fl * wob; z *= fl * wob;
    x += lx * t * t * h * 0.12 + Math.sin(y * 0.9 + ph) * 0.06;
    z += lz * t * t * h * 0.12 + Math.cos(y * 0.8 + ph) * 0.06;
    if (y < 0.01) y = -0.25;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  g = g.toNonIndexed();
  return { g, top: [lx * h * 0.12, h, lz * h * 0.12] };
}
function limbGeo(a, b, r0, r1, seg = 5) {
  const { q, len, mid } = qFromTo(a, b);
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, true);
  g.deleteAttribute('uv');
  _m4.compose(_v.set(...mid), q, _s.set(1, 1, 1));
  g.applyMatrix4(_m4);
  return g.toNonIndexed();
}

const LEAF = {
  oak: [C(0x93ba4c), C(0x2c5228)],
  oak2: [C(0xa6bd52), C(0x37592c)],
  pine: [C(0x7aa45a), C(0x30603f)],
  birch: [C(0xc4d86a), C(0x5b8a36)],
  autumn: [C(0xf2c450), C(0xa45a22)],
  willow: [C(0xc0d676), C(0x4e7631)],
};

function makeOak(s, h, pal) {
  seed(s);
  const vk = new VegKit();
  const th = h * 0.45;
  const { g: tg, top } = trunkGeo(th + 0.5, h * 0.055, h * 0.032, { flare: 0.8 });
  paintBark(tg, P.bark, P.barkDark, { moss: 1.5 });
  vk.push(tg);
  const cy = h * 0.64, rad = h * 0.34;
  const cc = [top[0], cy, top[2]];
  const lobes = [[cc[0], cy + rad * 0.12, cc[2], rad * 0.7, 1]];
  const nl = 5;
  const a0 = rnd() * 6;
  for (let i = 0; i < nl; i++) {
    const a = a0 + (i / nl) * Math.PI * 2 + rr(-0.3, 0.3);
    const d = rad * rr(0.55, 0.72);
    lobes.push([cc[0] + Math.cos(a) * d, cy + rr(-0.32, 0.12) * rad, cc[2] + Math.sin(a) * d, rad * rr(0.45, 0.56), 1]);
  }
  for (let i = 0; i < 2; i++) {
    const a = a0 + i * 3 + rr(0, 1);
    lobes.push([cc[0] + Math.cos(a) * rad * 0.3, cy + rad * 0.62, cc[2] + Math.sin(a) * rad * 0.3, rad * 0.32, 0]);
  }
  // branches into the ring lobes
  for (let i = 1; i <= 3; i++) {
    const L = lobes[i * 2 - 1] || lobes[i];
    const bg = limbGeo([top[0] * 0.6, th * 0.85, top[2] * 0.6], [lerp(cc[0], L[0], 0.8), L[1] - L[3] * 0.35, lerp(cc[2], L[2], 0.8)], h * 0.022, h * 0.01, 4);
    paintBark(bg, P.bark, P.barkDark);
    vk.push(bg);
  }
  const so = rnd() * 50;
  for (const L of lobes) {
    const g = lobeGeo(L[3], [L[0], L[1], L[2]], [1, 0.78, 1], L[4], so + L[0]);
    paintFoliage(g, cc, rad, pal[0], pal[1], so);
    vk.push(g);
  }
  return { geometry: vk.build(), height: cy + rad * 0.95, trunkRadius: h * 0.055 };
}

function makePine(s, h) {
  seed(s);
  const vk = new VegKit();
  const { g: tg, top } = trunkGeo(h * 0.92, h * 0.032, h * 0.008, { flare: 0.5, lean: 0.1, seg: 6, hseg: 4 });
  paintBark(tg, P.bark.clone().multiplyScalar(0.9), P.barkDark);
  vk.push(tg);
  const tiers = 5 + (rnd() < 0.5 ? 1 : 0);
  const y0 = h * 0.2, so = rnd() * 40;
  const cc = [top[0] * 0.5, h * 0.55, top[2] * 0.5];
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const r = lerp(h * 0.27, h * 0.07, t) * rr(0.9, 1.1);
    const ch = lerp(h * 0.3, h * 0.2, t);
    const yb = lerp(y0, h * 0.84, t);
    const seg = 10;
    let g = new THREE.ConeGeometry(r, ch, seg, 2, false);
    g.deleteAttribute('uv'); g.deleteAttribute('normal');
    g = mergeVertices(g);
    const p = g.attributes.position, rot = rnd() * 6;
    for (let k = 0; k < p.count; k++) {
      let x = p.getX(k), y = p.getY(k), z = p.getZ(k);
      const rad = Math.hypot(x, z);
      if (rad > 0.001) {
        const a = Math.atan2(z, x) + rot;
        const rim = y < -ch * 0.49 ? 1 : 0;
        const vi = Math.round((Math.atan2(z, x) + Math.PI) / (Math.PI * 2 / seg));
        const star = rim && (vi % 2) ? 0.72 : 1;
        const j = (1 + (vnoise(Math.cos(a) * 2 + i * 7 + so, Math.sin(a) * 2, i) - 0.5) * 0.5) * star;
        x = Math.cos(a) * rad * j; z = Math.sin(a) * rad * j;
        if (rim) y -= ch * (star < 1 ? 0.05 : 0.22); // drooping tips
        if (rim && Math.abs(p.getY(k) + ch / 2) < 0.001 && rad < r * 0.05) y += ch * 0.25; // cap centre pushed up
      }
      const tx = lerp(0, top[0], (yb) / h), tz = lerp(0, top[2], (yb) / h);
      p.setXYZ(k, x + tx, y + yb + ch / 2, z + tz);
    }
    g.computeVertexNormals();
    g = g.toNonIndexed();
    paintFoliage(g, cc, h * 0.45, LEAF.pine[0], LEAF.pine[1], so, 0.5, 0.3);
    vk.push(g);
  }
  return { geometry: vk.build(), height: h * 1.02, trunkRadius: h * 0.032 };
}

function makeBirch(s, h, pal) {
  seed(s);
  const vk = new VegKit();
  const { g: tg, top } = trunkGeo(h * 0.75, h * 0.03, h * 0.014, { flare: 0.35, lean: 0.6, seg: 6, hseg: 5 });
  paintBark(tg, P.birchBark, C(0x9c9488), { birch: true });
  vk.push(tg);
  const cy = h * 0.62, rad = h * 0.3, so = rnd() * 40;
  const cc = [top[0], cy, top[2]];
  const lobes = [[cc[0], cy + rad * 0.45, cc[2], rad * 0.55, 1]];
  const a0 = rnd() * 6;
  for (let i = 0; i < 5; i++) {
    const a = a0 + i * 1.256 + rr(-0.3, 0.3);
    const yy = cy + lerp(-0.75, 0.25, (i % 3) / 2) * rad;
    lobes.push([cc[0] + Math.cos(a) * rad * 0.5, yy, cc[2] + Math.sin(a) * rad * 0.5, rad * rr(0.4, 0.5), 1]);
  }
  const bg = limbGeo([top[0] * 0.5, h * 0.45, top[2] * 0.5], [lobes[1][0], lobes[1][1] - 0.4, lobes[1][2]], h * 0.012, h * 0.006, 4);
  paintBark(bg, P.birchBark, C(0x9c9488), { birch: true });
  vk.push(bg);
  for (const L of lobes) {
    const g = lobeGeo(L[3], [L[0], L[1], L[2]], [0.85, 1.25, 0.85], L[4], so + L[1]);
    paintFoliage(g, cc, rad * 1.2, pal[0], pal[1], so);
    vk.push(g);
  }
  return { geometry: vk.build(), height: cy + rad * 1.3, trunkRadius: h * 0.03 };
}

function makeWillow(s, h) {
  seed(s);
  const vk = new VegKit();
  const { g: tg, top } = trunkGeo(h * 0.5, h * 0.06, h * 0.035, { flare: 0.9, lean: 0.3, seg: 7, hseg: 4 });
  paintBark(tg, P.bark, P.barkDark, { moss: 2 });
  vk.push(tg);
  const cy = h * 0.68, rad = h * 0.32, so = rnd() * 40;
  const cc = [top[0], cy, top[2]];
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1;
    const L = [cc[0] + Math.cos(a) * rad * 0.35, cy + rad * 0.1, cc[2] + Math.sin(a) * rad * 0.35, rad * 0.62];
    const bg = limbGeo([top[0], h * 0.45, top[2]], [L[0], L[1] - 0.3, L[2]], h * 0.025, h * 0.012, 5);
    paintBark(bg, P.bark, P.barkDark); vk.push(bg);
    const g = lobeGeo(L[3], [L[0], L[1], L[2]], [1.1, 0.8, 1.1], 1, so + i);
    paintFoliage(g, cc, rad, LEAF.willow[0], LEAF.willow[1], so);
    vk.push(g);
  }
  const nd = 11;
  for (let i = 0; i < nd; i++) {
    const a = (i / nd) * Math.PI * 2 + rr(-0.2, 0.2);
    const dr = rad * rr(0.85, 1.0);
    const len = rr(h * 0.32, h * 0.45);
    const g = lobeGeo(1, [cc[0] + Math.cos(a) * dr, cy - len * 0.35, cc[2] + Math.sin(a) * dr], [rad * 0.3, len * 0.55, rad * 0.3], 0, so + i * 3);
    // thin curtain: flatten radially
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k) - cc[0], z = p.getZ(k) - cc[2];
      const ca = Math.cos(a), sa = Math.sin(a);
      const rad2 = x * ca + z * sa, tang = -x * sa + z * ca;
      const r2 = dr + (rad2 - dr) * 0.45;
      p.setXYZ(k, cc[0] + ca * r2 - sa * tang, p.getY(k), cc[2] + sa * r2 + ca * tang);
    }
    g.computeVertexNormals();
    paintFoliage(g, [cc[0], cy - len * 0.2, cc[2]], len * 0.6, LEAF.willow[0], LEAF.willow[1], so, 0.55);
    vk.push(g);
  }
  return { geometry: vk.build(), height: cy + rad * 0.75, trunkRadius: h * 0.06 };
}

function makeDeadTree(s, h) {
  seed(s);
  const vk = new VegKit();
  const { g: tg, top } = trunkGeo(h * 0.7, h * 0.05, h * 0.016, { flare: 0.9, lean: 0.5, seg: 6, hseg: 5, cap: true });
  paintBark(tg, P.deadBark, C(0x5a5249));
  vk.push(tg);
  const nb = 5;
  for (let i = 0; i < nb; i++) {
    const y = h * rr(0.35, 0.68), a = (i / nb) * 6.28 + rr(-0.4, 0.4);
    const t = y / (h * 0.7);
    const sx = top[0] * t * t, sz = top[2] * t * t;
    const len = h * rr(0.2, 0.34) * (1 - t * 0.4);
    const e = [sx + Math.cos(a) * len, y + len * rr(0.4, 0.9), sz + Math.sin(a) * len];
    const r0 = h * 0.018 * (1 - t * 0.5);
    let g = limbGeo([sx, y, sz], e, r0, r0 * 0.3, 4);
    paintBark(g, P.deadBark, C(0x5a5249)); vk.push(g);
    const a2 = a + rr(-1, 1);
    const e2 = [e[0] + Math.cos(a2) * len * 0.45, e[1] + len * 0.35, e[2] + Math.sin(a2) * len * 0.45];
    g = limbGeo([lerp(sx, e[0], 0.6), lerp(y, e[1], 0.6), lerp(sz, e[2], 0.6)], e2, r0 * 0.45, r0 * 0.15, 3);
    paintBark(g, P.deadBark, C(0x5a5249)); vk.push(g);
  }
  return { geometry: vk.build(), height: h * 0.85, trunkRadius: h * 0.05 };
}

// treeVariants(): oak 614 tris, pine 248-288, birch 548, willow 546, deadTree 142
export function treeVariants() {
  return {
    oak: [makeOak(11, 10, LEAF.oak), makeOak(23, 12.5, LEAF.oak2), makeOak(37, 8, LEAF.oak)],
    pine: [makePine(41, 12), makePine(53, 14), makePine(67, 9)],
    birch: [makeBirch(71, 9, LEAF.birch), makeBirch(83, 8, LEAF.autumn)],
    willow: [makeWillow(97, 8.5)],
    deadTree: [makeDeadTree(101, 7)],
  };
}

// ---------------------------------------------------------------------------
// Rocks
// ---------------------------------------------------------------------------
function rockGeo(s, size, sc, { detail = 1, cuts = 5, tint = P.rock, moss = 0.6, cliff = false } = {}) {
  seed(s);
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  g = mergeVertices(g);
  const p = g.attributes.position, so = rnd() * 30;
  const planes = [];
  for (let i = 0; i < cuts; i++) {
    const n = new THREE.Vector3(rr(-1, 1), rr(-0.4, 1), rr(-1, 1)).normalize();
    planes.push([n, rr(0.62, 0.85)]);
  }
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i), p.getY(i), p.getZ(i));
    v.multiplyScalar(1 + (fbm(v.x * 1.1 + so, v.y * 1.1, v.z * 1.1) - 0.5) * 0.5);
    for (const [n, d] of planes) { const k = v.dot(n); if (k > d) v.addScaledVector(n, d - k); }
    if (cliff) {
      // stratified ledges
      const layer = Math.floor((v.y + 1) * 3.2);
      const j = 1 + (hash3(layer, s, 3) - 0.5) * 0.18;
      v.x *= j; v.z *= j;
    }
    v.x *= sc[0]; v.y *= sc[1]; v.z *= sc[2];
    if (v.y < -sc[1] * 0.35) v.y = -sc[1] * 0.35 + (v.y + sc[1] * 0.35) * 0.25;
    p.setXYZ(i, v.x * size, v.y * size, v.z * size);
  }
  g.computeBoundingBox();
  const minY = g.boundingBox.min.y;
  g.translate(0, -minY - size * 0.12, 0);
  g = g.toNonIndexed();
  g.computeVertexNormals();
  const pos = g.attributes.position, nor = g.attributes.normal;
  const arr = new Float32Array(pos.count * 3);
  const light = tint.clone().lerp(C(0xd8d0c0), 0.3), dark = tint.clone().multiplyScalar(0.62);
  // per-face constant colour (flat facets read better) -> colour by face centroid
  for (let i = 0; i < pos.count; i += 3) {
    const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
    const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    const ny = nor.getY(i);
    for (let k = 0; k < 3; k++) {
      const x = pos.getX(i + k), y = pos.getY(i + k), z = pos.getZ(i + k);
      const f = fbm(x * 0.7 / size * 2 + so, y * 0.7 / size * 2, z * 0.7 / size * 2);
      const fc = hash3(Math.floor(cx * 9), Math.floor(cy * 9), Math.floor(cz * 9));
      const c = dark.clone().lerp(light, clamp(f * 0.9 + fc * 0.25 + ny * 0.15, 0, 1));
      if (cliff) { const band = vnoise(0, y * 0.9, s); c.lerp(P.rockWarm, band * 0.5); }
      // lichen speckles
      if (vnoise(x * 5 / size * 2, y * 5 / size * 2, z * 5 / size * 2) > 0.78) c.lerp(C(0xc9c2a0), 0.35);
      const mf = fbm(x * 1.4 / Math.sqrt(size) + 4, y * 1.4 / Math.sqrt(size), z * 1.4 / Math.sqrt(size));
      const mt = sstep(0.25, 0.8, ny) * sstep(0.6 - moss * 0.35, 0.75 - moss * 0.35, mf);
      c.lerp(mf > 0.6 ? P.moss : P.mossDark, mt);
      const ao = 1 - 0.4 * (1 - clamp(y / (size * 0.5), 0, 1)) ** 2;
      c.multiplyScalar(ao);
      arr[(i + k) * 3] = c.r; arr[(i + k) * 3 + 1] = c.g; arr[(i + k) * 3 + 2] = c.b;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.computeBoundingBox(); g.computeBoundingSphere();
  const bb = g.boundingBox;
  return { geometry: g, height: bb.max.y, radius: Math.max(bb.max.x, -bb.min.x, bb.max.z, -bb.min.z), kind: cliff ? 'cliff' : 'boulder' };
}

// rockVariants(): 6 boulders (80 tris each, the 4 m one 180) + 2 cliff chunks (180 tris each)
export function rockVariants() {
  return [
    rockGeo(1, 0.5, [1.1, 0.75, 0.9], { moss: 0.3 }),
    rockGeo(2, 0.9, [1.2, 0.8, 1.0], { moss: 0.5, tint: P.rockCool }),
    rockGeo(3, 1.4, [1.0, 0.95, 1.1], { moss: 0.6 }),
    rockGeo(4, 2.0, [1.3, 0.7, 1.0], { moss: 0.7, tint: P.rockWarm }),
    rockGeo(5, 3.0, [1.0, 1.05, 0.85], { moss: 0.6, cuts: 6 }),
    rockGeo(6, 4.0, [1.2, 0.8, 1.05], { moss: 0.75, detail: 2, cuts: 7, tint: P.rockCool }),
    rockGeo(7, 4.5, [0.8, 1.5, 0.65], { moss: 0.55, detail: 2, cuts: 6, cliff: true, tint: P.rockWarm }),
    rockGeo(8, 5.0, [1.1, 1.3, 0.7], { moss: 0.65, detail: 2, cuts: 8, cliff: true }),
  ];
}

// bushVariants(): 320 / 608 (blossom) / 760 (berry) tris
export function bushVariants() {
  const out = [];
  const defs = [
    { s: 201, n: 4, r: 0.75, pal: [C(0x9fc457), C(0x2f5a2a)] },
    { s: 202, n: 5, r: 0.6, pal: [C(0x8fb24c), C(0x2a4d2a)], blossom: C(0xf0c2d4) },
    { s: 203, n: 3, r: 0.95, pal: [C(0xb2c862), C(0x3d6330)], berry: C(0xb2403a) },
  ];
  for (const d of defs) {
    seed(d.s);
    const vk = new VegKit();
    const cc = [0, d.r * 0.75, 0], so = rnd() * 30;
    for (let i = 0; i < d.n; i++) {
      const a = (i / d.n) * 6.28 + rr(-0.3, 0.3), dist = i === 0 ? 0 : d.r * 0.65;
      const r = d.r * (i === 0 ? 1 : rr(0.65, 0.85));
      const g = lobeGeo(r, [Math.cos(a) * dist, r * 0.72, Math.sin(a) * dist], [1, 0.8, 1], 1, so + i);
      paintFoliage(g, cc, d.r * 1.1, d.pal[0], d.pal[1], so, 0.55);
      vk.push(g);
    }
    const dots = d.blossom || d.berry;
    if (dots) {
      const leaves = mergeGeometries(vk.parts, false);
      const lp = leaves.attributes.position, ln = leaves.attributes.normal;
      const nDots = d.blossom ? 26 : 26;
      for (let i = 0, tries = 0; i < nDots && tries < 500; tries++) {
        const vi = Math.floor(rnd() * lp.count);
        if (ln.getY(vi) < -0.1) continue;
        // skip points hidden inside another lobe: keep those far from centre axis
        const c = [lp.getX(vi) + ln.getX(vi) * 0.03, lp.getY(vi) + ln.getY(vi) * 0.03, lp.getZ(vi) + ln.getZ(vi) * 0.03];
        if (Math.hypot(c[0], c[2]) < d.r * 0.4 && c[1] < d.r * 1.2) continue;
        i++;
        const g = prep(d.blossom ? new THREE.OctahedronGeometry(0.075, 0) : new THREE.IcosahedronGeometry(0.065, 0));
        if (d.blossom) g.scale(1, 0.45, 1);
        g.rotateY(rnd() * 3);
        g.translate(...c);
        paint(g, dots, { ao: 0, vary: 0.1 });
        vk.push(g);
      }
    }
    const geo = vk.build();
    out.push({ geometry: geo, height: geo.boundingBox.max.y });
  }
  return out;
}

// flowerGeometry(): clump of 3 flowers, 87 tris. Petals white so instanceColor tints them; stems pale green.
export function flowerGeometry() {
  seed(301);
  const vk = new VegKit();
  const stemC = C(0xb7d79a), petalC = C(0xffffff), eyeC = C(0xfff2c0);
  for (let i = 0; i < 3; i++) {
    const a = i * 2.2 + 0.3, d = i === 0 ? 0 : 0.12;
    const x = Math.cos(a) * d, z = Math.sin(a) * d, h = rr(0.28, 0.42);
    const st = prep(new THREE.CylinderGeometry(0.008, 0.012, h, 3, 1, true));
    st.translate(x, h / 2, z);
    paint(st, stemC, { ao: 0.5, aoH: 0.2, dirt: 0 }); vk.push(st);
    // leaf
    const lf = prep(new THREE.ConeGeometry(0.03, 0.14, 3, 1, true));
    lf.applyMatrix4(new THREE.Matrix4().makeRotationZ(0.9).setPosition(x + 0.04, h * 0.35, z));
    paint(lf, stemC, { ao: 0.3, dirt: 0 }); vk.push(lf);
    // petals: 5-point flat star
    const tilt = rr(-0.3, 0.3);
    const pts = [], n = 5, R = 0.07, r = 0.03;
    const pos = [];
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * 6.283, a1 = a0 + 3.1416 / n, a2 = a0 - 3.1416 / n;
      pos.push(0, 0.012, 0, Math.cos(a2) * r, 0, Math.sin(a2) * r, Math.cos(a0) * R, 0.015, Math.sin(a0) * R);
      pos.push(0, 0.012, 0, Math.cos(a0) * R, 0.015, Math.sin(a0) * R, Math.cos(a1) * r, 0, Math.sin(a1) * r);
    }
    let pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    // make double-sided by adding reversed tris
    const rev = [];
    for (let k = 0; k < pos.length; k += 9) rev.push(pos[k], pos[k + 1] - 0.002, pos[k + 2], pos[k + 6], pos[k + 7] - 0.002, pos[k + 8], pos[k + 3], pos[k + 4] - 0.002, pos[k + 5]);
    pg.setAttribute('position', new THREE.Float32BufferAttribute(pos.concat(rev), 3));
    pg.computeVertexNormals();
    pg.applyMatrix4(new THREE.Matrix4().makeRotationX(tilt).setPosition(x, h, z));
    const arr = new Float32Array(pg.attributes.position.count * 3);
    for (let k = 0; k < arr.length / 3; k++) {
      const px = pg.attributes.position.getX(k) - x, pz = pg.attributes.position.getZ(k) - z;
      const c = Math.hypot(px, pz) < 0.02 ? eyeC : petalC;
      arr[k * 3] = c.r; arr[k * 3 + 1] = c.g; arr[k * 3 + 2] = c.b;
    }
    pg.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    vk.push(pg);
  }
  return vk.build();
}

// mushroomGeometry(): cluster of 3 hylian-style shrooms, 228 tris
export function mushroomGeometry() {
  seed(311);
  const vk = new VegKit();
  const capC = C(0xb0573c), spotC = C(0xf2e8cc), stemC = C(0xe8dcc0);
  const defs = [[0, 0, 0.22, 1], [0.16, 0.08, 0.14, 0.75], [-0.1, 0.14, 0.1, 0.6]];
  for (const [x, z, h, s] of defs) {
    const st = prep(new THREE.CylinderGeometry(0.028 * s, 0.04 * s, h, 6, 1, true));
    st.translate(x, h / 2, z);
    paint(st, stemC, { ao: 0.6, aoH: 0.15, dirt: 0.4 }); vk.push(st);
    const cap = prep(new THREE.SphereGeometry(0.11 * s, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.5));
    cap.scale(1, 0.75, 1);
    cap.translate(x, h - 0.01, z);
    paint(cap, (px, py, pz) => {
      const sp = vnoise((px - x) * 40 / s + 3, py * 40, (pz - z) * 40 / s) > 0.68;
      return sp ? [spotC.r, spotC.g, spotC.b] : [capC.r, capC.g, capC.b];
    }, { ao: 0, vary: 0.08 });
    vk.push(cap);
    const under = prep(new THREE.CircleGeometry(0.105 * s, 8));
    under.rotateX(Math.PI / 2); under.translate(x, h - 0.012, z);
    paint(under, C(0xc9b48e), { ao: 0 }); vk.push(under);
  }
  return vk.build();
}

// reedGeometry(): 9 blades + 2 cattails, 106 tris
export function reedGeometry() {
  seed(321);
  const vk = new VegKit();
  const light = C(0xb4c46a), dark = C(0x4d6a32);
  for (let i = 0; i < 9; i++) {
    const a = rr(0, 6.28), d = rr(0, 0.18), h = rr(0.9, 1.6);
    const x = Math.cos(a) * d, z = Math.sin(a) * d, bend = rr(-0.35, 0.35), bend2 = rr(-0.2, 0.2), w = 0.035;
    const pos = [];
    const pt = (t) => [x + bend * t * t * h * 0.5, t * h, z + bend2 * t * t * h * 0.5];
    const p0 = pt(0), p1 = pt(0.5), p2 = pt(1);
    const ca = Math.cos(a + 1.57) * w, sa = Math.sin(a + 1.57) * w;
    pos.push(p0[0] - ca, p0[1], p0[2] - sa, p0[0] + ca, p0[1], p0[2] + sa, p1[0] + ca * 0.7, p1[1], p1[2] + sa * 0.7);
    pos.push(p0[0] - ca, p0[1], p0[2] - sa, p1[0] + ca * 0.7, p1[1], p1[2] + sa * 0.7, p1[0] - ca * 0.7, p1[1], p1[2] - sa * 0.7);
    pos.push(p1[0] - ca * 0.7, p1[1], p1[2] - sa * 0.7, p1[0] + ca * 0.7, p1[1], p1[2] + sa * 0.7, p2[0], p2[1], p2[2]);
    const n = pos.length;
    for (let k = 0; k < n; k += 9) pos.push(pos[k], pos[k + 1], pos[k + 2], pos[k + 6], pos[k + 7], pos[k + 8], pos[k + 3], pos[k + 4], pos[k + 5]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const nrm = g.attributes.normal;
    for (let k = 0; k < nrm.count; k++) { nrm.setY(k, nrm.getY(k) * 0.3 + 0.7); }
    paint(g, (px, py) => { const t = clamp(py / 1.4, 0, 1); return [lerp(dark.r, light.r, t), lerp(dark.g, light.g, t), lerp(dark.b, light.b, t)]; }, { ao: 0, vary: 0.1 });
    vk.push(g);
  }
  for (let i = 0; i < 2; i++) {
    const x = i ? 0.08 : -0.06, z = i ? -0.05 : 0.07, h = 1.5 + i * 0.2;
    const st = prep(new THREE.CylinderGeometry(0.01, 0.012, h, 3, 1, true)); st.translate(x, h / 2, z);
    paint(st, dark, { ao: 0 }); vk.push(st);
    const hd = prep(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 5, 1, false)); hd.translate(x, h - 0.08, z);
    paint(hd, C(0x6a4a30), { ao: 0 }); vk.push(hd);
  }
  return vk.build();
}

// ===========================================================================
// STRUCTURE HELPERS
// ===========================================================================
const STONE = { mat: 'flat', moss: 0.5, vary: 0.16, jit: 0.1 };

function windowPiece(k, w, h, shut = P.woodDark, { shutters = true, box = false } = {}) {
  // local: wall surface z=0, centre of opening at origin, facing +z
  k.box(w, h, 0.06, P.glass, { p: [0, 0, 0.0], ao: 0, vary: 0.05 });
  const fr = 0.09;
  k.box(w + fr * 2, fr, 0.12, P.woodDark, { p: [0, h / 2 + fr / 2, 0.03], ao: 0 });
  k.box(w + fr * 2.6, fr, 0.2, P.woodDark, { p: [0, -h / 2 - fr / 2, 0.06], ao: 0 }); // sill
  k.box(fr, h, 0.12, P.woodDark, { p: [-w / 2 - fr / 2, 0, 0.03], ao: 0 });
  k.box(fr, h, 0.12, P.woodDark, { p: [w / 2 + fr / 2, 0, 0.03], ao: 0 });
  k.box(0.05, h, 0.06, P.woodDark, { p: [0, 0, 0.04], ao: 0 });
  k.box(w, 0.05, 0.06, P.woodDark, { p: [0, h * 0.1, 0.04], ao: 0 });
  if (shutters) {
    for (const sd of [-1, 1]) {
      k.box(w / 2 + 0.02, h + 0.04, 0.05, shut, { p: [sd * (w * 0.75 + fr + 0.04), 0, 0.08], r: [0, sd * 0.35, 0], ao: 0, vary: 0.1 });
      k.box(w / 2 + 0.02, 0.06, 0.04, shut.clone().multiplyScalar(0.75), { p: [sd * (w * 0.75 + fr + 0.04), h * 0.25, 0.12], r: [0, sd * 0.35, 0], ao: 0 });
      k.box(w / 2 + 0.02, 0.06, 0.04, shut.clone().multiplyScalar(0.75), { p: [sd * (w * 0.75 + fr + 0.04), -h * 0.25, 0.12], r: [0, sd * 0.35, 0], ao: 0 });
    }
  }
  if (box) {
    k.box(w + 0.2, 0.22, 0.25, P.wood, { p: [0, -h / 2 - 0.2, 0.2], ao: 0 });
    for (let i = 0; i < 5; i++) {
      const col = [C(0xd9707a), C(0xf0d070), C(0xe8e0f0), C(0xb070c0)][i % 4];
      k.add(new THREE.IcosahedronGeometry(0.09, 0), col, { p: [(i - 2) * (w / 5), -h / 2 - 0.04, 0.2 + rr(-0.04, 0.04)], ao: 0 });
    }
    k.add(new THREE.IcosahedronGeometry(0.17, 0), C(0x5f8a3a), { p: [0, -h / 2 - 0.1, 0.2], s: [w * 3, 0.7, 0.7], ao: 0 });
  }
}

function doorPiece(k, w = 1.1, h = 2.1, col = P.wood, { stoneFrame = true } = {}) {
  // local: wall surface z=0, door bottom at y=0
  for (let i = 0; i < 3; i++) k.box(w / 3 - 0.02, h, 0.08, col, { p: [(i - 1) * w / 3, h / 2, 0.02], ao: 0.4, aoH: 0.6 });
  k.box(w * 0.9, 0.1, 0.06, P.woodDark, { p: [0, h * 0.25, 0.07], ao: 0 });
  k.box(w * 0.9, 0.1, 0.06, P.woodDark, { p: [0, h * 0.75, 0.07], ao: 0 });
  k.add(new THREE.SphereGeometry(0.05, 5, 3), P.iron, { p: [w * 0.32, h * 0.5, 0.11], ao: 0 });
  const fc = stoneFrame ? P.stone : P.woodDark;
  const fo = stoneFrame ? { ...STONE, moss: 0.2 } : { ao: 0 };
  k.box(0.22, h + 0.1, 0.22, fc, { ...fo, p: [-w / 2 - 0.11, h / 2, 0.04] });
  k.box(0.22, h + 0.1, 0.22, fc, { ...fo, p: [w / 2 + 0.11, h / 2, 0.04] });
  k.box(w + 0.7, 0.28, 0.28, fc, { ...fo, p: [0, h + 0.14, 0.06] });
  k.box(w + 0.6, 0.18, 0.6, P.stone, { ...STONE, p: [0, 0.09, 0.35] });
}

// gable roof along local X, eaves at y, centred on (0,*,0) in the current frame
function gableRoof(k, w, d, y, ph, ov, kind, col) {
  const hd = d / 2, th = Math.atan2(ph, hd);
  const L = Math.hypot(hd, ph) + ov;
  const t = kind === 'thatch' ? 0.42 : 0.18;
  const W = w + ov * 2;
  for (const sd of [1, -1]) {
    const cz = sd * (L / 2) * Math.cos(th) - sd * 0.0, cy = y + ph - (L / 2) * Math.sin(th);
    const nz = sd * Math.sin(th) * t / 2, ny = Math.cos(th) * t / 2;
    if (kind === 'thatch') {
      const straw = (x, yy, z) => {
        const st = vnoise(x * 7 + (k.frame ? 0 : 0), yy * 1.5, z * 7) * 0.6 + vnoise(x * 2.5, yy * 0.8 + 9, z * 2.5) * 0.4;
        const c = col.clone().multiplyScalar(0.72 + st * 0.5);
        if (vnoise(x * 0.9 + 3, yy * 0.9, z * 0.9) > 0.68) c.lerp(P.dirt, 0.35);
        return [c.r, c.g, c.b];
      };
      k.box(W, t, L, straw, { p: [0, cy + ny, cz + nz], r: [sd * th, 0, 0], mat: 'flat', sx: 9, sz: 6, disp: 0.11, dispF: 1.4, moss: 0.3, vary: 0.08, ao: 0.4, base: y - 0.5, aoH: 1.5 });
      // thick eave lip
      const ex = sd * (L - 0.15) * Math.cos(th), ey = y + ph - (L - 0.15) * Math.sin(th);
      k.add(new THREE.CylinderGeometry(t * 0.62, t * 0.62, W, 6, 1), col, { p: [0, ey + ny * 0.6, ex + nz * 0.6], r: [0, 0, Math.PI / 2], mat: 'flat', disp: 0.05, vary: 0.2, ao: 0.2, base: y - 1 });
    } else {
      k.box(W, t, L, col, { p: [0, cy + ny, cz + nz], r: [sd * th, 0, 0], vary: 0.12, ao: 0.2, base: y - 1, moss: 0.12 });
      // shingle courses
      const rows = Math.max(4, Math.round(L / 0.55));
      for (let i = 0; i < rows; i++) {
        const s = (i + 0.7) / rows * L;
        const ex = sd * s * Math.cos(th), ey = y + ph - s * Math.sin(th);
        const c2 = col.clone().multiplyScalar(rr(0.75, 1.05));
        k.box(W + 0.02, 0.07, 0.22, c2, { p: [0, ey + ny * 2 + 0.02, ex + nz * 2], r: [sd * th, 0, 0], vary: 0.1, ao: 0, moss: 0.12 });
      }
    }
  }
  // ridge
  if (kind === 'thatch') k.add(new THREE.CylinderGeometry(0.34, 0.34, W + 0.1, 7, 1), col.clone().multiplyScalar(0.82), { p: [0, y + ph + 0.12, 0], r: [0, 0, Math.PI / 2], mat: 'flat', disp: 0.05, ao: 0 });
  else k.box(W + 0.1, 0.22, 0.22, col.clone().multiplyScalar(0.7), { p: [0, y + ph + 0.08, 0], r: [Math.PI / 4, 0, 0], ao: 0 });
}

// gable end triangles (plaster + timber) at x=±w/2
function gableEnds(k, w, d, y, ph, frame = true) {
  const sh = new THREE.Shape();
  sh.moveTo(-d / 2, 0); sh.lineTo(d / 2, 0); sh.lineTo(0, ph); sh.lineTo(-d / 2, 0);
  for (const sd of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.2, bevelEnabled: false });
    g.translate(0, 0, -0.1); g.rotateY(Math.PI / 2);
    k.add(g, P.plaster, { p: [sd * (w / 2 - 0.1), y, 0], ao: 0, vary: 0.08 });
    if (frame) {
      k.box(0.16, ph * 0.85, 0.16, P.woodDark, { p: [sd * (w / 2 - 0.02), y + ph * 0.42, 0], ao: 0 });
      k.box(0.16, 0.16, d * 0.55, P.woodDark, { p: [sd * (w / 2 - 0.02), y + ph * 0.45, 0], ao: 0 });
      k.beam([sd * (w / 2 - 0.02), y + 0.05, -d * 0.35], [sd * (w / 2 - 0.02), y + ph * 0.45, -0.05], 0.13, P.woodDark, { ao: 0 });
      k.beam([sd * (w / 2 - 0.02), y + 0.05, d * 0.35], [sd * (w / 2 - 0.02), y + ph * 0.45, 0.05], 0.13, P.woodDark, { ao: 0 });
    }
  }
}

// timber-framed plaster box (walls), footprint centred at origin
function timberWalls(k, w, d, y0, h, { plaster = P.plaster, braces = true } = {}) {
  k.box(w, h, d, plaster, { p: [0, y0 + h / 2, 0], vary: 0.1, ao: 0.35, base: y0, aoH: 0.8, dirt: 0.2 });
  const b = 0.2, o = 0.05;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(b, h + 0.05, b, P.woodDark, { p: [sx * (w / 2 - b / 2 + o), y0 + h / 2, sz * (d / 2 - b / 2 + o)], ao: 0 });
  for (const yy of [y0 + 0.1, y0 + h - 0.1]) {
    for (const sz of [-1, 1]) k.box(w + 0.1, 0.2, 0.16, P.woodDark, { p: [0, yy, sz * (d / 2 + 0.02)], ao: 0 });
    for (const sx of [-1, 1]) k.box(0.16, 0.2, d + 0.1, P.woodDark, { p: [sx * (w / 2 + 0.02), yy, 0], ao: 0 });
  }
  if (braces) {
    for (const sz of [-1, 1]) for (const sx of [-1, 1]) {
      k.beam([sx * (w / 2 - 0.15), y0 + 0.15, sz * (d / 2 + 0.02)], [sx * (w / 2 - Math.min(1.3, w * 0.22)), y0 + h - 0.15, sz * (d / 2 + 0.02)], [0.14, 0.12], P.woodDark, { ao: 0 });
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      k.beam([sx * (w / 2 + 0.02), y0 + 0.15, sz * (d / 2 - 0.15)], [sx * (w / 2 + 0.02), y0 + h - 0.15, sz * (d / 2 - Math.min(1.2, d * 0.24))], [0.12, 0.14], P.woodDark, { ao: 0 });
    }
  }
}

function stonePlinth(k, w, d, h, { quoins = true } = {}) {
  k.box(w, h, d, P.stone, { ...STONE, p: [0, h / 2, 0], sx: 3, sz: 3, sy: 2, disp: 0.04, ao: 0.6, aoH: 0.6, ivy: 0.4, ivyH: 1 });
  if (quoins) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      for (let i = 0; i < Math.round(h / 0.38); i++) {
        const alt = i % 2;
        k.box(alt ? 0.55 : 0.38, 0.34, alt ? 0.38 : 0.55, P.stoneLight, { ...STONE, p: [sx * (w / 2 - 0.12), 0.19 + i * 0.38, sz * (d / 2 - 0.12)], ao: 0.4, aoH: 0.6 });
      }
    }
  }
}

function chimney(k, x, z, y0, y1) {
  k.box(0.85, y1 - y0, 0.85, P.stone, { ...STONE, p: [x, (y0 + y1) / 2, z], sy: 3, disp: 0.03, base: y0, ao: 0 });
  k.box(1.05, 0.18, 1.05, P.stoneDark, { ...STONE, p: [x, y1 + 0.09, z], ao: 0 });
  k.box(0.5, 0.2, 0.5, C(0x2a2522), { p: [x, y1 + 0.2, z], ao: 0 });
}

function porch(k, w, y, depth = 1.3, roofCol = P.shingle) {
  // in frame: wall at z=0, porch extends +z
  for (const sx of [-1, 1]) {
    k.box(0.16, y, 0.16, P.wood, { p: [sx * w / 2, y / 2, depth], ao: 0.4 });
    k.beam([sx * w / 2, y - 0.5, depth], [sx * w / 2, y - 0.05, depth - 0.45], 0.1, P.woodDark, { ao: 0 });
  }
  k.box(w + 0.3, 0.18, 0.18, P.woodDark, { p: [0, y, depth], ao: 0 });
  const th = 0.38;
  k.box(w + 0.6, 0.12, depth + 0.45, roofCol, { p: [0, y + 0.3, depth / 2 + 0.05], r: [th, 0, 0], ao: 0, moss: 0.3 });
  for (let i = 0; i < 3; i++) k.box(w + 0.62, 0.05, 0.16, roofCol.clone().multiplyScalar(0.8), { p: [0, y + 0.45 - i * 0.18 * Math.sin(th) * 2.2, 0.25 + i * 0.45], r: [th, 0, 0], ao: 0 });
  k.box(w + 0.4, 0.15, depth + 0.3, P.stone, { ...STONE, p: [0, 0.075, depth / 2 + 0.1], moss: 0.1 });
}

// ===========================================================================
// HOUSES
// ===========================================================================
// makeHouse(v): v0 thatch cottage + lean-to 2432 tris, v1 two-storey jettied 2524,
// v2 L-shape 2828, v3 round tower-house 2224
export function makeHouse(variant = 0) {
  variant = ((variant | 0) % 4 + 4) % 4;
  seed(1000 + variant * 17);
  const k = new Kit();
  const shut = SH_COLORS[variant];
  if (variant === 0) {
    const w = 7, d = 5, base = 0.7, wh = 2.5, ph = 3.0, ov = 0.6;
    stonePlinth(k, w + 0.2, d + 0.2, base);
    timberWalls(k, w, d, base, wh, { plaster: P.plasterWarm });
    gableEnds(k, w, d, base + wh, ph);
    gableRoof(k, w, d, base + wh, ph, ov, 'thatch', P.thatch);
    chimney(k, -w / 2 + 0.9, -0.9, base + wh - 0.5, base + wh + ph + 0.9);
    k.with([0.6, base, d / 2], 0, () => doorPiece(k, 1.1, 2.0, P.wood));
    k.with([-1.9, base + 1.4, d / 2], 0, () => windowPiece(k, 0.9, 0.9, shut, { box: true }));
    k.with([2.4, base + 1.4, d / 2], 0, () => windowPiece(k, 0.9, 0.9, shut));
    k.with([0, base + 1.4, -d / 2], Math.PI, () => windowPiece(k, 0.9, 0.9, shut));
    k.with([-w / 2, base + 3.4, 0], -Math.PI / 2, () => windowPiece(k, 0.6, 0.6, shut, { shutters: false }));
    // lean-to on +x
    const lx = w / 2 + 0.1, lw = 2.4, ld = 4.0;
    for (const sz of [-1, 1]) k.box(0.18, 2.3, 0.18, P.wood, { p: [lx + lw, 1.15, sz * ld / 2], ao: 0.4 });
    k.box(0.18, 0.18, ld + 0.3, P.woodDark, { p: [lx + lw, 2.3, 0], ao: 0 });
    const lth = Math.atan2(0.9, lw);
    k.box(lw + 0.8, 0.12, ld + 0.6, P.shingle, { p: [lx + lw / 2 + 0.2, 2.75, 0], r: [0, 0, -lth], moss: 0.4 });
    for (let i = 0; i < 4; i++) k.box(0.16, 0.05, ld + 0.62, P.shingle.clone().multiplyScalar(0.78), { p: [lx + 0.3 + i * 0.65, 3.12 - i * 0.65 * Math.tan(lth), 0], r: [0, 0, -lth], ao: 0 });
    k.box(0.08, 1.0, ld, P.woodGrey, { p: [lx + lw, 0.5, 0], ao: 0.5 });
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) k.add(new THREE.CylinderGeometry(0.13, 0.13, 1.1, 6), P.woodLight, { p: [lx + 0.5 + i * 0.27, 0.13 + j * 0.24, -1 + (i % 2) * 0.1], r: [Math.PI / 2, 0, 0], ao: 0.3 });
    k.bc([0, (base + wh) / 2, 0], [w / 2 + 0.1, (base + wh) / 2, d / 2 + 0.1], true);
    k.bc([0, base + wh + ph / 2, 0], [w / 2 + ov, ph / 2, d / 2 + ov], false);
    k.bc([lx + lw / 2 + 0.2, 1.4, 0], [lw / 2 + 0.2, 1.4, ld / 2 + 0.2], true);
    k.group.userData.interact = { x: 0.6, y: 1, z: d / 2 + 0.8, r: 1.5 };
  } else if (variant === 1) {
    const w = 6.5, d = 5.5, g1 = 3.0, wh2 = 2.7, ph = 3.4, ov = 0.5, jet = 0.35;
    stonePlinth(k, w, d, g1);
    k.box(w + 0.5, 0.25, d + 0.5, P.woodDark, { p: [0, g1 + 0.1, 0], ao: 0 });
    for (let i = 0; i < 6; i++) k.box(0.18, 0.18, d + 0.7, P.woodDark, { p: [-w / 2 + 0.3 + i * (w - 0.6) / 5, g1 - 0.05, 0], ao: 0 });
    timberWalls(k, w + jet * 2, d + jet * 2, g1 + 0.2, wh2);
    const ey = g1 + 0.2 + wh2;
    gableEnds(k, w + jet * 2, d + jet * 2, ey, ph);
    gableRoof(k, w + jet * 2, d + jet * 2, ey, ph, ov, 'shingle', P.slate);
    chimney(k, w / 2 - 0.6, -1.2, 1, ey + ph + 0.6);
    k.with([-1.5, 0, d / 2], 0, () => doorPiece(k, 1.15, 2.2, C(0x6a4a34)));
    k.with([1.4, 1.6, d / 2], 0, () => windowPiece(k, 0.9, 1.0, shut, { shutters: false }));
    k.with([-1.5, g1 + 1.5, d / 2 + jet], 0, () => windowPiece(k, 0.9, 1.0, shut, { box: true }));
    k.with([1.4, g1 + 1.5, d / 2 + jet], 0, () => windowPiece(k, 0.9, 1.0, shut, { box: true }));
    k.with([0, g1 + 1.5, -d / 2 - jet], Math.PI, () => windowPiece(k, 0.9, 1.0, shut));
    k.with([-w / 2 - jet, g1 + 1.5, 0], -Math.PI / 2, () => windowPiece(k, 0.8, 1.0, shut));
    k.with([w / 2, 1.6, 0.8], Math.PI / 2, () => windowPiece(k, 0.8, 0.9, shut, { shutters: false }));
    // small porch hood over door
    k.with([-1.5, 0, d / 2], 0, () => porch(k, 1.6, 2.6, 1.0, P.slate));
    k.bc([0, ey / 2, 0], [w / 2 + jet, ey / 2, d / 2 + jet], true);
    k.bc([0, ey + ph / 2, 0], [w / 2 + jet + ov, ph / 2, d / 2 + jet + ov], false);
    k.group.userData.interact = { x: -1.5, y: 1, z: d / 2 + 0.8, r: 1.5 };
  } else if (variant === 2) {
    const w = 8, d = 5, base = 0.6, wh = 2.8, ph = 2.8, ov = 0.55;
    stonePlinth(k, w + 0.2, d + 0.2, base);
    timberWalls(k, w, d, base, wh);
    gableEnds(k, w, d, base + wh, ph);
    gableRoof(k, w, d, base + wh, ph, ov, 'shingle', P.terracotta);
    // wing along +z on the -x side, ridge along z
    const ww = 4.2, wd = 4.5, wx = -w / 2 + ww / 2, wz = d / 2 + wd / 2;
    k.with([wx, 0, wz], Math.PI / 2, () => {
      stonePlinth(k, wd + 0.2, ww + 0.2, base, { quoins: false });
      timberWalls(k, wd + 0.6, ww, base, wh - 0.3, { braces: true });
      gableEnds(k, wd + 0.6, ww, base + wh - 0.3, ph * 0.8);
      gableRoof(k, wd + 0.6, ww, base + wh - 0.3, ph * 0.8, ov, 'shingle', P.terracotta);
    });
    chimney(k, w / 2 - 1.0, 0.8, base + wh - 0.5, base + wh + ph + 0.8);
    k.with([0.8, base, d / 2], 0, () => { doorPiece(k, 1.1, 2.1, C(0x5f7a8a)); porch(k, 1.8, 2.5, 1.2, P.terracotta); });
    k.with([2.9, base + 1.5, d / 2], 0, () => windowPiece(k, 0.9, 0.95, shut, { box: true }));
    k.with([wx + ww / 2, base + 1.4, wz + 0.4], Math.PI / 2, () => windowPiece(k, 0.9, 0.95, shut));
    k.with([wx, base + 1.4, d / 2 + wd + 0.3], 0, () => windowPiece(k, 1.0, 1.0, shut));
    k.with([-1, base + 1.5, -d / 2], Math.PI, () => windowPiece(k, 0.9, 0.95, shut));
    k.with([2.2, base + 1.5, -d / 2], Math.PI, () => windowPiece(k, 0.9, 0.95, shut));
    k.with([w / 2, base + 1.5, 0], Math.PI / 2, () => windowPiece(k, 0.8, 0.9, shut));
    // barrels & bench by the door
    k.box(1.4, 0.1, 0.4, P.wood, { p: [2.6, 0.95, d / 2 + 0.45], ao: 0 });
    for (const sx of [-0.6, 0.6]) k.box(0.1, 0.45, 0.35, P.woodDark, { p: [2.6 + sx, 0.7, d / 2 + 0.45], ao: 0.3 });
    k.bc([0, (base + wh) / 2, 0], [w / 2 + 0.1, (base + wh) / 2, d / 2 + 0.1], true);
    k.bc([0, base + wh + ph / 2, 0], [w / 2 + ov, ph / 2, d / 2 + ov], false);
    k.bc([wx, (base + wh) / 2, wz + 0.2], [ww / 2 + 0.1, (base + wh) / 2, wd / 2 + 0.4], true);
    k.bc([wx, base + wh - 0.3 + ph * 0.4, wz + 0.2], [ww / 2 + ov, ph * 0.4, wd / 2 + 0.4], false);
    k.group.userData.interact = { x: 0.8, y: 1, z: d / 2 + 0.9, r: 1.5 };
  } else {
    // round tower-house
    const R = 3, h1 = 3.4, h2 = 2.8, seg = 14;
    k.cyl(R, R + 0.15, h1, seg, P.stone, { ...STONE, p: [0, h1 / 2, 0], hseg: 4, disp: 0.06, ivy: 0.5, ivyH: 2.5, ao: 0.6, aoH: 0.8 });
    for (let i = 0; i < 3; i++) k.cyl(R + 0.08, R + 0.1, 0.16, seg, P.stoneLight, { ...STONE, p: [0, 0.9 + i * 1.1, 0], ao: 0 });
    k.cyl(R + 0.25, R + 0.25, 0.25, seg, P.woodDark, { p: [0, h1 + 0.05, 0], ao: 0 });
    k.cyl(R + 0.15, R + 0.15, h2, seg, P.plaster, { p: [0, h1 + 0.15 + h2 / 2, 0], ao: 0, vary: 0.1 });
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      k.box(0.18, h2, 0.14, P.woodDark, { p: [Math.sin(a) * (R + 0.2), h1 + 0.15 + h2 / 2, Math.cos(a) * (R + 0.2)], r: [0, a, 0], ao: 0 });
    }
    const top = h1 + 0.15 + h2;
    k.cyl(R + 0.3, R + 0.3, 0.2, seg, P.woodDark, { p: [0, top, 0], ao: 0 });
    // conical roof in three shingle tiers + finial
    const RR = R + 0.9, rh = 4.6;
    for (let i = 0; i < 3; i++) {
      const t0 = i / 3, t1 = (i + 1) / 3 + 0.06;
      const r0 = RR * (1 - t0) + 0.1, r1 = RR * (1 - t1);
      k.cyl(Math.max(r1, 0.05), r0, rh * (t1 - t0), seg, P.slate.clone().multiplyScalar(1 - i * 0.04), { p: [0, top + 0.05 + rh * (t0 + t1) / 2 - 0.05 * i, 0], vary: 0.12, ao: 0, moss: 0.1, open: false });
    }
    for (let i = 0; i < 6; i++) {
      const t = (i + 0.5) / 7, r = RR * (1 - t) + 0.14, yy = top + 0.05 + rh * t;
      k.cyl(r - 0.12, r + 0.02, 0.14, seg, P.slate.clone().multiplyScalar(rr(0.7, 0.85)), { p: [0, yy, 0], ao: 0, moss: 0.1, open: true });
    }
    k.cyl(0.04, 0.08, 1.0, 5, P.iron, { p: [0, top + rh + 0.4, 0], ao: 0 });
    k.add(new THREE.OctahedronGeometry(0.15, 0), P.bronze, { p: [0, top + rh + 0.55, 0], ao: 0 });
    chimney(k, 1.3, -1.3, top - 0.5, top + 3.6);
    k.with([0, 0, R + 0.1], 0, () => { doorPiece(k, 1.1, 2.2, C(0x6b5038)); });
    const wins = [[0.9, 1.9, 0.8], [2.4, 1.9, 0.8], [-1.0, h1 + 1.5, 0.95], [0.4, h1 + 1.5, 0.95], [2.0, h1 + 1.5, 0.95], [3.6, h1 + 1.5, 0.95], [-2.4, 1.9, 0.7]];
    for (const [a, y, s] of wins) {
      const rad = y > h1 ? R + 0.15 : R + 0.08;
      k.with([Math.sin(a) * rad, y, Math.cos(a) * rad], a, () => windowPiece(k, 0.75 * s, 0.9 * s, shut, { shutters: y > h1, box: false }));
    }
    // annex lean-to on -x
    const ax = -R - 1.2;
    k.box(2.6, 2.4, 3.0, P.stoneWarm, { ...STONE, p: [ax, 1.2, -0.3], sy: 2, disp: 0.04, ivy: 0.4 });
    k.box(3.2, 0.14, 3.6, P.shingle, { p: [ax - 0.1, 2.75, -0.3], r: [0, 0, 0.32], moss: 0.4 });
    k.with([ax - 1.3, 0, -0.3], -Math.PI / 2, () => doorPiece(k, 0.9, 1.8, P.woodGrey, { stoneFrame: false }));
    k.cc([0, top / 2, 0], R + 0.3, top / 2, true);
    k.cc([0, top + rh / 2, 0], RR * 0.7, rh / 2, false);
    k.bc([ax, 1.4, -0.3], [1.4, 1.4, 1.7], true);
    k.group.userData.interact = { x: 0, y: 1, z: R + 0.9, r: 1.5 };
  }
  return k.build('house' + variant);
}

// ===========================================================================
// SHRINE / WARDSTONE / SANCTUM / GATE
// ===========================================================================
function runeStrip(k, a, b, w = 0.07) { const { q, len, mid } = qFromTo(a, b); k.glow(new THREE.BoxGeometry(w, len, w), { q, p: mid }); }

// makeShrine(): 2208 tris (incl. crystal 8 tris)
export function makeShrine() {
  seed(2001);
  const k = new Kit();
  const seg = 28;
  const tiers = [[4.15, 0.25], [3.8, 0.5], [3.45, 0.78]];
  let yb = 0;
  for (const [r, top] of tiers) {
    const h = top - yb;
    k.cyl(r, r + 0.05, h + 0.02, seg, P.stone, { ...STONE, p: [0, yb + h / 2, 0], moss: 0.55, ao: 0.4, aoH: 0.4, hseg: 1, disp: 0.03 });
    k.cc([0, top / 2, 0], r, top / 2, false);
    yb = top;
  }
  const fy = 0.78;
  // floor slabs: radial paving ring and inner disc
  k.cyl(1.6, 1.6, 0.06, 16, P.stoneLight, { ...STONE, p: [0, fy + 0.02, 0], moss: 0.2 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    k.box(1.6, 0.05, 1.3, P.stone.clone().lerp(P.stoneLight, rnd() * 0.6), { ...STONE, p: [Math.sin(a) * 2.7, fy + 0.01, Math.cos(a) * 2.7], r: [0, a, 0], moss: 0.6 });
  }
  // glowing floor ring + spokes
  const ring = new THREE.RingGeometry(1.95, 2.12, 40, 1);
  k.glow(ring, { r: [-Math.PI / 2, 0, 0], p: [0, fy + 0.045, 0] });
  const ring2 = new THREE.RingGeometry(0.95, 1.03, 28, 1);
  k.glow(ring2, { r: [-Math.PI / 2, 0, 0], p: [0, fy + 0.06, 0] });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    k.glow(new THREE.BoxGeometry(0.1, 0.03, 0.55), { p: [Math.sin(a) * 2.42, fy + 0.04, Math.cos(a) * 2.42], r: [0, a, 0] });
    const b = a + Math.PI / 4;
    k.glow(new THREE.BoxGeometry(0.08, 0.03, 0.95), { p: [Math.sin(b) * 1.5, fy + 0.07, Math.cos(b) * 1.5], r: [0, b, 0] });
  }
  // pillars
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const px = Math.sin(a) * 2.9, pz = Math.cos(a) * 2.9;
    const broken = i === 2;
    const H = broken ? 2.1 : 3.4 + (i % 2) * 0.25;
    k.box(0.95, 0.35, 0.95, P.stone, { ...STONE, p: [px, fy + 0.17, pz], r: [0, a, 0] });
    k.add(new THREE.CylinderGeometry(0.33, 0.38, H, 8, 3), P.rune, { ...STONE, p: [px, fy + 0.35 + H / 2, pz], r: [0, a + 0.2, 0], disp: broken ? 0.06 : 0.03, moss: 0.6, base: fy, aoH: 1.2 });
    if (!broken) {
      k.box(0.85, 0.3, 0.85, P.stone, { ...STONE, p: [px, fy + 0.35 + H + 0.15, pz], r: [0, a, 0], moss: 0.8 });
      k.box(0.6, 0.22, 0.6, P.stoneDark, { ...STONE, p: [px, fy + 0.35 + H + 0.41, pz], r: [0, a + 0.785, 0], moss: 0.9 });
    } else {
      k.add(new THREE.CylinderGeometry(0.33, 0.33, 1.3, 8, 1), P.rune, { ...STONE, p: [px + 1.2, 0.55, pz + 1.1], r: [1.4, a, 0.3], moss: 0.7 });
    }
    // vertical rune lines on the inward and outward faces
    for (const s of [1, -1]) {
      const nx = Math.sin(a) * s, nz = Math.cos(a) * s, rr0 = 0.335;
      runeStrip(k, [px + nx * rr0, fy + 0.6, pz + nz * rr0], [px + nx * rr0 * 0.97, fy + 0.35 + H - 0.3, pz + nz * rr0 * 0.97], 0.06);
    }
    k.glow(new THREE.TorusGeometry(0.365, 0.03, 4, 16), { p: [px, fy + 1.0, pz], r: [Math.PI / 2, 0, 0] });
    k.cc([px, fy + (H + 0.6) / 2, pz], 0.45, (H + 0.6) / 2, false);
  }
  // pedestal
  k.cyl(0.62, 0.7, 0.3, 8, P.stone, { ...STONE, p: [0, fy + 0.15, 0], moss: 0.4 });
  k.cyl(0.34, 0.42, 0.9, 8, P.rune, { ...STONE, p: [0, fy + 0.75, 0], moss: 0.3 });
  k.cyl(0.6, 0.38, 0.22, 8, P.stone, { ...STONE, p: [0, fy + 1.31, 0], moss: 0.2 });
  for (let i = 0; i < 8; i += 2) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    runeStrip(k, [Math.sin(a) * 0.4, fy + 0.4, Math.cos(a) * 0.4], [Math.sin(a) * 0.35, fy + 1.15, Math.cos(a) * 0.35], 0.05);
  }
  k.glow(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 12), { p: [0, fy + 1.43, 0] });
  k.cc([0, fy + 0.72, 0], 0.65, 0.72, false);
  // scattered rubble
  for (let i = 0; i < 6; i++) {
    const a = rr(0, 6.28), d = rr(4.3, 5.2);
    k.add(new THREE.DodecahedronGeometry(rr(0.18, 0.42), 0), P.stone, { ...STONE, p: [Math.sin(a) * d, 0.08, Math.cos(a) * d], r: [rnd(), rnd(), rnd()], s: [1, 0.7, 1], moss: 0.7 });
  }
  const g = k.build('shrine');
  // floating crystal (separate mesh)
  const cg = new THREE.OctahedronGeometry(0.42, 0);
  cg.scale(1, 1.7, 1);
  const cm = new THREE.MeshStandardMaterial({ color: 0x7fe9dc, emissive: 0x52d6c4, emissiveIntensity: 0.6, roughness: 0.15, metalness: 0.1, flatShading: true, transparent: true, opacity: 0.92 });
  cm.name = 'props_crystal';
  const crystal = new THREE.Mesh(cg, cm);
  crystal.position.set(0, fy + 2.35, 0);
  crystal.castShadow = true;
  crystal.name = 'shrine_crystal';
  g.add(crystal);
  g.userData.crystal = crystal;
  g.userData.interact = { x: 0, y: fy + 1.0, z: 0, r: 2.2 };
  return g;
}

// makeWardstone(): 2628 tris incl. 3 rings
export function makeWardstone() {
  seed(2101);
  const k = new Kit();
  const tiers = [[11, 1.2], [8.2, 1.2], [5.6, 1.1]];
  let y = 0;
  for (let i = 0; i < tiers.length; i++) {
    const [s, h] = tiers[i];
    k.box(s, h, s, i === 2 ? P.rune : P.stone, { ...STONE, p: [0, y + h / 2, 0], sx: 4, sz: 4, disp: 0.07, moss: 0.65, ivy: 0.5, ivyH: 2, base: 0, aoH: 1.5 });
    // corner blocks and edge coping
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(1.0, h + 0.15, 1.0, P.stoneDark, { ...STONE, p: [sx * (s / 2 - 0.4), y + (h + 0.15) / 2, sz * (s / 2 - 0.4)], moss: 0.7 });
    // stair on the +z face
    const nst = 4, run = 0.4;
    for (let j = 0; j < nst; j++) k.box(2.2, (h / nst) * (j + 1), run, P.stoneLight, { ...STONE, p: [0, y + (h / nst) * (j + 1) / 2, s / 2 + (nst - j - 0.5) * run], moss: 0.4 });
    k.bc([0, y + h / 2, 0], [s / 2, h / 2, s / 2], true);
    for (let j = 0; j < nst; j++) k.bc([0, y + (h / nst) * (j + 1) / 2, s / 2 + (nst - j - 0.5) * run], [1.1, (h / nst) * (j + 1) / 2, run / 2], false);
    y += h;
  }
  const by = y;
  // monolith: tapered square prism with pointed cap
  const H = 13;
  const mono = new THREE.CylinderGeometry(1.05, 1.55, H, 4, 6);
  k.add(mono, P.runeDark, { ...STONE, p: [0, by + H / 2, 0], r: [0, Math.PI / 4, 0], disp: 0.05, moss: 0.35, base: by, aoH: 2, vary: 0.2 });
  k.add(new THREE.ConeGeometry(1.05, 1.9, 4, 1), P.runeDark, { ...STONE, p: [0, by + H + 0.95, 0], r: [0, Math.PI / 4, 0], moss: 0.2 });
  k.box(2.6, 0.7, 2.6, P.rune, { ...STONE, p: [0, by + 0.35, 0], moss: 0.5 });
  // rune lines on each face
  for (let f = 0; f < 4; f++) {
    const a = (f / 4) * Math.PI * 2;
    const nx = Math.sin(a), nz = Math.cos(a);
    const at = (yy) => { const t = (yy - by) / H; return 1.55 / Math.SQRT2 * (1 - t) + 1.05 / Math.SQRT2 * t + 0.02; };
    const tx = Math.cos(a), tz = -Math.sin(a);
    const P0 = (yy, off) => { const r = at(yy); return [nx * r + tx * off, yy, nz * r + tz * off]; };
    runeStrip(k, P0(by + 1.2, 0), P0(by + H - 1.5, 0), 0.09);
    for (let j = 0; j < 4; j++) {
      const yy = by + 2.5 + j * 2.6;
      runeStrip(k, P0(yy, 0), P0(yy + 0.7, 0.55), 0.07);
      runeStrip(k, P0(yy, 0), P0(yy + 0.7, -0.55), 0.07);
      runeStrip(k, P0(yy + 1.3, -0.35), P0(yy + 1.3, 0.35), 0.06);
    }
  }
  k.bc([0, by + H / 2, 0], [1.2, H / 2, 1.2], false);
  // glowing threshold on top tier
  k.glow(new THREE.RingGeometry(1.95, 2.08, 4, 1, Math.PI / 4), { r: [-Math.PI / 2, 0, 0], p: [0, by + 0.02, 0] });
  const g = k.build('wardstone');
  // floating rings
  const rings = [];
  const ringDefs = [[2.7, by + 5.5, 0.12], [3.3, by + 8.5, -0.18], [2.3, by + 11.2, 0.25]];
  for (let i = 0; i < ringDefs.length; i++) {
    const [r, yy, tilt] = ringDefs[i];
    seed(2200 + i);
    const tk = new Kit();
    // segmented ring: 8 stone arcs with gaps
    const n = 8;
    for (let j = 0; j < n; j++) {
      const a0 = (j / n) * Math.PI * 2, al = (Math.PI * 2 / n) * 0.82;
      tk.add(new THREE.TorusGeometry(r, 0.2, 4, 4, al), P.rune, { ...STONE, r: [Math.PI / 2, 0, a0], moss: 0.25, ao: 0 });
    }
    tk.glow(new THREE.TorusGeometry(r, 0.06, 3, 32), { r: [Math.PI / 2, 0, 0], p: [0, 0.21, 0] });
    const rg = tk.build('ward_ring' + i);
    rg.position.set(0, yy, 0);
    rg.rotation.x = tilt;
    rg.rotation.z = tilt * 0.6;
    g.add(rg);
    rings.push(rg);
    g.userData.glow.push(...rg.userData.glow);
  }
  g.userData.rings = rings;
  g.userData.interact = { x: 0, y: by + 0.5, z: 1.9, r: 2.2 };
  g.userData.top = { x: 0, y: by, z: 0 };
  return g;
}

// fluted column shaft
function flutedShaft(r, h, n = 16, hseg = 1, taper = 0.9) {
  const g = new THREE.CylinderGeometry(r * taper, r, h, n, hseg, true);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const idx = Math.round(Math.atan2(x, z) / (Math.PI * 2 / n));
    if (((idx % 2) + 2) % 2) { p.setX(i, x * 0.88); p.setZ(i, z * 0.88); }
  }
  g.computeVertexNormals();
  return g;
}

function columnInto(k, x, z, y0, H, { broken = false, r = 0.5, cap = true, moss = 0.5 } = {}) {
  k.box(r * 2.8, 0.4, r * 2.8, P.stone, { ...STONE, p: [x, y0 + 0.2, z], moss, base: y0, aoH: 0.5 });
  k.cyl(r * 1.15, r * 1.25, 0.28, 12, P.stoneLight, { ...STONE, p: [x, y0 + 0.54, z], moss });
  const sh = broken ? H * 0.5 : H - 1.3;
  const sg = flutedShaft(r, sh, 16, broken ? 3 : 2, 0.9);
  if (broken) {
    const p = sg.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > sh / 2 - 0.01) p.setY(i, p.getY(i) - rnd() * 0.5);
    sg.computeVertexNormals();
  }
  k.add(sg, P.stoneWarm, { ...STONE, p: [x, y0 + 0.68 + sh / 2, z], moss, base: y0, aoH: 1.5, ivy: 0.3, ivyH: 2.5 });
  if (broken) {
    const cap2 = new THREE.CircleGeometry(r * 0.85, 8); cap2.rotateX(-Math.PI / 2);
    k.add(cap2, P.stoneLight, { p: [x, y0 + 0.68 + sh - 0.25, z], ao: 0, moss: 0.6 });
    return y0 + 0.68 + sh;
  }
  if (cap) {
    k.cyl(r * 1.35, r * 0.9, 0.35, 12, P.stoneLight, { ...STONE, p: [x, y0 + 0.68 + sh + 0.17, z], moss });
    k.box(r * 3, 0.32, r * 3, P.stone, { ...STONE, p: [x, y0 + 0.68 + sh + 0.5, z], moss: moss + 0.2 });
  }
  return y0 + H;
}

// makeColumn(broken): 184 tris intact, 340 broken (with fallen drum + rubble)
export function makeColumn(broken = false) {
  seed(broken ? 2302 : 2301);
  const k = new Kit();
  const H = 6;
  const top = columnInto(k, 0, 0, 0, H, { broken });
  if (broken) {
    k.add(flutedShaft(0.48, 1.6, 16, 1, 1), P.stoneWarm, { ...STONE, p: [1.5, 0.45, 0.8], r: [Math.PI / 2, 0.6, 0], moss: 0.6 });
    for (let i = 0; i < 4; i++) k.add(new THREE.DodecahedronGeometry(rr(0.15, 0.3), 0), P.stoneWarm, { ...STONE, p: [rr(-1.4, 1.4), 0.08, rr(-1.4, 1.4)], r: [rnd(), rnd(), 0], moss: 0.6 });
    k.cc([1.5, 0.45, 0.8], 0.5, 0.45, false);
  }
  k.cc([0, top / 2, 0], 0.7, top / 2, true);
  return k.build(broken ? 'columnBroken' : 'column');
}

// makeSanctum(): 6504 tris
export function makeSanctum() {
  seed(2401);
  const k = new Kit();
  const seg = 40;
  k.cyl(16.6, 16.9, 0.6, seg, P.stone, { ...STONE, p: [0, 0.3, 0], moss: 0.5, ao: 0.5, aoH: 0.6 });
  k.cyl(15.8, 15.9, 0.6, seg, P.stoneLight, { ...STONE, p: [0, 0.9, 0], moss: 0.4, ao: 0 });
  k.cc([0, 0.3, 0], 16.9, 0.3, false);
  k.cc([0, 0.6, 0], 15.9, 0.6, false);
  const fy = 1.2;
  // floor pattern: concentric paving rings
  k.cyl(11.5, 11.5, 0.04, seg, P.stone, { ...STONE, p: [0, fy + 0.02, 0], moss: 0.3 });
  k.cyl(10.2, 10.2, 0.06, seg, P.stoneLight, { ...STONE, p: [0, fy + 0.03, 0], moss: 0.2 });
  k.cyl(5.2, 5.2, 0.08, 24, P.stone, { ...STONE, p: [0, fy + 0.04, 0], moss: 0.2 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + Math.PI / 16;
    k.box(0.12, 0.05, 4.5, P.stoneDark, { p: [Math.sin(a) * 13.3, fy + 0.02, Math.cos(a) * 13.3], r: [0, a, 0], ao: 0 });
  }
  // glow: ring at r=8, spokes to pedestals
  k.glow(new THREE.RingGeometry(7.85, 8.05, 64, 1), { r: [-Math.PI / 2, 0, 0], p: [0, fy + 0.09, 0] });
  k.glow(new THREE.RingGeometry(4.0, 4.15, 40, 1), { r: [-Math.PI / 2, 0, 0], p: [0, fy + 0.1, 0] });
  // colonnade
  const nc = 16, R = 14.3, CH = 8;
  for (let i = 0; i < nc; i++) {
    const a = (i / nc) * Math.PI * 2;
    const x = Math.sin(a) * R, z = Math.cos(a) * R;
    const broken = i === 5 || i === 11;
    columnInto(k, x, z, fy, CH, { broken, r: 0.62, moss: 0.45 });
    k.cc([x, fy + CH / 2, z], 0.85, CH / 2, true);
    if (broken) k.add(flutedShaft(0.6, 2.4, 16, 1, 1), P.stoneWarm, { ...STONE, p: [x * 1.12 + 1, fy + 0.4, z * 1.12], r: [Math.PI / 2, a + 1, 0], moss: 0.6 });
  }
  // entablature: lintels between intact columns
  for (let i = 0; i < nc; i++) {
    const a0 = (i / nc) * Math.PI * 2, a1 = ((i + 1) / nc) * Math.PI * 2;
    const skip = [4, 5, 10, 11].includes(i);
    if (skip) continue;
    const am = (a0 + a1) / 2, chord = 2 * R * Math.sin(Math.PI / nc) + 1.4;
    k.box(chord, 0.9, 1.6, P.stone, { ...STONE, p: [Math.sin(am) * R, fy + CH + 0.45, Math.cos(am) * R], r: [0, am, 0], moss: 0.4, ao: 0 });
    k.box(chord + 0.1, 0.3, 2.0, P.stoneLight, { ...STONE, p: [Math.sin(am) * R, fy + CH + 1.05, Math.cos(am) * R], r: [0, am, 0], moss: 0.45, ao: 0 });
    k.glow(new THREE.BoxGeometry(chord * 0.8, 0.08, 0.04), { p: [Math.sin(am) * (R - 0.81), fy + CH + 0.45, Math.cos(am) * (R - 0.81)], r: [0, am, 0] });
  }
  // central altar dais
  k.cyl(3.6, 3.7, 0.4, 24, P.stone, { ...STONE, p: [0, fy + 0.2, 0], moss: 0.3 });
  k.cyl(2.8, 2.9, 0.4, 24, P.stoneLight, { ...STONE, p: [0, fy + 0.6, 0], moss: 0.2 });
  k.cc([0, fy + 0.2, 0], 3.7, 0.2, false);
  k.cc([0, fy + 0.4, 0], 2.9, 0.4, false);
  const ay = fy + 0.8;
  k.box(2.6, 0.25, 1.6, P.stone, { ...STONE, p: [0, ay + 0.12, 0] });
  k.box(2.1, 0.8, 1.1, P.rune, { ...STONE, p: [0, ay + 0.65, 0] });
  k.box(2.7, 0.22, 1.7, P.stoneLight, { ...STONE, p: [0, ay + 1.16, 0], moss: 0.15 });
  k.glow(new THREE.BoxGeometry(1.7, 0.07, 0.03), { p: [0, ay + 0.75, 0.56] });
  k.glow(new THREE.BoxGeometry(1.7, 0.07, 0.03), { p: [0, ay + 0.75, -0.56] });
  k.glow(new THREE.CylinderGeometry(0.35, 0.35, 0.03, 12), { p: [0, ay + 1.28, 0] });
  k.bc([0, ay + 0.63, 0], [1.35, 0.63, 0.85], false);
  // big floating ring above the altar (glow), with 4 stone clamps
  k.glow(new THREE.TorusGeometry(4.2, 0.16, 6, 48), { r: [Math.PI / 2, 0, 0], p: [0, fy + 7.2, 0] });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    k.box(0.7, 0.6, 0.5, P.rune, { ...STONE, p: [Math.sin(a) * 4.2, fy + 7.2, Math.cos(a) * 4.2], r: [0, a, 0], ao: 0 });
  }
  // 9 pedestals on r=8
  const peds = [];
  const pedGlows = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const x = Math.sin(a) * 8, z = Math.cos(a) * 8;
    k.box(1.0, 0.3, 1.0, P.stone, { ...STONE, p: [x, fy + 0.15, z], r: [0, a, 0] });
    k.cyl(0.28, 0.34, 0.9, 8, P.rune, { ...STONE, p: [x, fy + 0.75, z], r: [0, a, 0] });
    k.cyl(0.5, 0.3, 0.18, 8, P.stoneLight, { ...STONE, p: [x, fy + 1.29, z], r: [0, a, 0] });
    peds.push({ x, y: fy + 1.38, z });
    k.cc([x, fy + 0.69, z], 0.55, 0.69, false);
  }
  const g = k.build('sanctum');
  for (const p of peds) {
    const pg = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.22, 0.06, 10), glowMaterial());
    pg.position.set(p.x, p.y + 0.0, p.z);
    pg.name = 'sanctum_pedestalGlow';
    g.add(pg);
    pedGlows.push(pg);
  }
  g.userData.pedestals = peds;
  g.userData.pedestalGlows = pedGlows;
  g.userData.interact = { x: 0, y: ay + 0.5, z: 1.6, r: 2.5 };
  return g;
}

// makeGate(): 928 tris incl. barrier plane
export function makeGate() {
  seed(2501);
  const k = new Kit();
  const gap = 7.6, pw = 2.6, pd = 2.8, PH = 9;
  for (const sx of [-1, 1]) {
    const cx = sx * (gap / 2 + pw / 2);
    k.box(pw + 0.6, 0.8, pd + 0.6, P.stone, { ...STONE, p: [cx, 0.4, 0], moss: 0.6 });
    // stacked blocks
    let y = 0.8, i = 0;
    while (y < PH - 0.01) {
      const h = Math.min(rr(0.9, 1.3), PH - y);
      const inset = (i % 2) * 0.08;
      k.box(pw - inset, h - 0.04, pd - inset, i % 3 === 0 ? P.stoneWarm : P.stone, { ...STONE, p: [cx + rr(-0.03, 0.03), y + h / 2, 0], moss: 0.5, ivy: 0.4, ivyH: 4, base: 0, aoH: 1.4 });
      y += h; i++;
    }
    // rune channels on inner and outer faces
    for (const sz of [-1, 1]) {
      runeStrip(k, [cx, 1.4, sz * (pd / 2 + 0.01)], [cx, PH - 1.0, sz * (pd / 2 + 0.01)], 0.09);
      for (let j = 0; j < 3; j++) {
        const yy = 2.4 + j * 2.0;
        runeStrip(k, [cx - 0.5, yy, sz * (pd / 2 + 0.01)], [cx + 0.5, yy + 0.5, sz * (pd / 2 + 0.01)], 0.07);
      }
    }
    k.bc([cx, PH / 2, 0], [pw / 2 + 0.05, PH / 2, pd / 2 + 0.05], true);
  }
  const LW = gap + pw * 2 + 1.0;
  k.box(LW, 1.4, pd + 0.4, P.rune, { ...STONE, p: [0, PH + 0.7, 0], sx: 4, disp: 0.05, moss: 0.8, ao: 0 });
  k.box(LW + 0.6, 0.45, pd + 0.8, P.stone, { ...STONE, p: [0, PH + 1.62, 0], moss: 0.9, ao: 0 });
  k.box(3.2, 1.1, pd, P.stoneDark, { ...STONE, p: [0, PH + 2.4, 0], moss: 0.9, ao: 0 });
  k.add(new THREE.ConeGeometry(1.3, 1.2, 4, 1), P.stone, { ...STONE, p: [0, PH + 3.5, 0], r: [0, Math.PI / 4, 0], moss: 0.5, ao: 0 });
  for (const sz of [-1, 1]) {
    runeStrip(k, [-gap / 2 - 0.4, PH + 0.7, sz * (pd / 2 + 0.21)], [gap / 2 + 0.4, PH + 0.7, sz * (pd / 2 + 0.21)], 0.08);
    k.glow(new THREE.TorusGeometry(0.4, 0.06, 4, 16), { p: [0, PH + 2.4, sz * (pd / 2 + 0.02)] });
  }
  k.bc([0, PH + 1.2, 0], [LW / 2, 1.2, pd / 2 + 0.2], true);
  // threshold
  k.box(gap, 0.12, pd, P.stoneLight, { ...STONE, p: [0, 0.06, 0], moss: 0.3 });
  const g = k.build('gate');
  // mist barrier
  const bg = new THREE.PlaneGeometry(gap, PH, 8, 10);
  const bp = bg.attributes.position;
  const bc = new Float32Array(bp.count * 3);
  for (let i = 0; i < bp.count; i++) {
    const y = bp.getY(i) / PH + 0.5;
    const f = fbm(bp.getX(i) * 0.6, bp.getY(i) * 0.4, 1);
    const v = 0.65 + 0.35 * f - 0.25 * y;
    bc[i * 3] = v * 0.8; bc[i * 3 + 1] = v; bc[i * 3 + 2] = v * 0.97;
  }
  bg.setAttribute('color', new THREE.BufferAttribute(bc, 3));
  const bm = new THREE.MeshBasicMaterial({ color: 0x9fd8cf, vertexColors: true, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, fog: true });
  bm.name = 'props_barrier';
  const barrier = new THREE.Mesh(bg, bm);
  barrier.position.set(0, PH / 2, 0);
  barrier.name = 'gate_barrier';
  barrier.renderOrder = 2;
  g.add(barrier);
  g.userData.barrier = barrier;
  g.userData.colliders.push({ type: 'box', c: [0, PH / 2, 0], h: [gap / 2, PH / 2, 0.3], climb: false, barrier: true });
  return g;
}

// ===========================================================================
// VILLAGE PROPS
// ===========================================================================
// makeWindmill(): 1548 tris (sails mesh in userData.sails rotates about its local Z)
export function makeWindmill() {
  seed(2601);
  const k = new Kit();
  const H = 10, seg = 10;
  k.cyl(1.95, 2.8, H, seg, P.stoneWarm, { ...STONE, p: [0, H / 2, 0], hseg: 5, disp: 0.07, ivy: 0.5, ivyH: 3, base: 0, aoH: 1.2 });
  for (let i = 1; i < 4; i++) { const y = i * 2.6, r = lerp(2.8, 1.95, y / H) + 0.07; k.cyl(r - 0.02, r, 0.18, seg, P.stoneLight, { ...STONE, p: [0, y, 0], ao: 0 }); }
  k.cyl(2.15, 2.15, 0.35, seg, P.woodDark, { p: [0, H + 0.1, 0], ao: 0 });
  // cap: boat-shaped shingle roof (gable)
  k.with([0, 0, 0], Math.PI / 2, () => { gableRoof(k, 3.6, 4.0, H + 0.25, 2.0, 0.35, 'shingle', P.shingle); gableEnds(k, 3.6, 4.0, H + 0.25, 2.0, false); });
  k.box(3.6, 0.6, 3.6, P.wood, { p: [0, H + 0.55, 0], ao: 0 });
  // door + windows
  k.with([0, 0, 2.78], -0.04, () => doorPiece(k, 1.1, 2.1, P.wood));
  for (const [a, y] of [[0.4, 4.4], [2.6, 6.2], [-1.9, 3.4], [-0.2, 7.6]]) {
    const r = lerp(2.8, 1.95, y / H) - 0.02;
    k.with([Math.sin(a) * r, y, Math.cos(a) * r], a, () => windowPiece(k, 0.55, 0.75, P.woodDark, { shutters: false }));
  }
  // flour sacks
  for (let i = 0; i < 3; i++) k.add(new THREE.SphereGeometry(0.32, 6, 4), P.clothCream, { p: [1.6 + i * 0.45, 0.3, 2.6 - i * 0.2], s: [0.85, 1.1, 0.75], ao: 0.4 });
  k.cc([0, H / 2, 0], 2.6, H / 2, true);
  k.cc([0, H + 1.2, 0], 2.2, 1.2, false);
  const g = k.build('windmill');
  // sails
  seed(2602);
  const sk = new Kit();
  sk.cyl(0.35, 0.35, 0.8, 8, P.woodDark, { r: [Math.PI / 2, 0, 0], ao: 0 });
  sk.cyl(0.18, 0.12, 0.3, 6, P.iron, { r: [Math.PI / 2, 0, 0], p: [0, 0, 0.5], ao: 0 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.3;
    sk.with([0, 0, 0.2], 0, () => {
      const ca = Math.cos(a), sa = Math.sin(a);
      sk.beam([0, 0, 0], [ca * 7.2, sa * 7.2, 0], [0.22, 0.18], P.woodDark, { ao: 0 });
      // lattice frame + cloth
      const ox = -sa, oy = ca; // perpendicular
      for (let j = 0; j < 6; j++) {
        const t = 1.8 + j * 1.05;
        sk.beam([ca * t, sa * t, 0.02], [ca * t + ox * 1.35, sa * t + oy * 1.35, 0.02], 0.07, P.wood, { ao: 0 });
      }
      sk.beam([ca * 1.8 + ox * 1.35, sa * 1.8 + oy * 1.35, 0.02], [ca * 7.1 + ox * 1.35, sa * 7.1 + oy * 1.35, 0.02], 0.08, P.wood, { ao: 0 });
      const cl = new THREE.BoxGeometry(5.2, 1.25, 0.03);
      sk.add(cl, P.clothCream, { mat: 'cloth', q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, a)), p: [ca * 4.5 + ox * 0.68, sa * 4.5 + oy * 0.68, -0.04], ao: 0, vary: 0.12 });
    });
  }
  const sails = sk.build('windmill_sails');
  sails.position.set(0, H + 1.0, 2.6);
  g.add(sails);
  g.userData.sails = sails;
  return g;
}

// makeWell(): 500 tris
export function makeWell() {
  seed(2701);
  const k = new Kit();
  const lathe = new THREE.LatheGeometry([new THREE.Vector2(0.72, 0.9), new THREE.Vector2(0.72, 0), new THREE.Vector2(1.05, 0), new THREE.Vector2(1.05, 0.85), new THREE.Vector2(0.98, 0.98), new THREE.Vector2(0.72, 0.9)].reverse(), 14);
  k.add(lathe, P.stone, { ...STONE, disp: 0.05, ivy: 0.5, ivyH: 1, aoH: 0.6 });
  k.cyl(0.72, 0.72, 0.02, 14, C(0x24343a), { p: [0, 0.45, 0], ao: 0, vary: 0.05 });
  for (const sx of [-1, 1]) k.box(0.18, 2.4, 0.18, P.wood, { p: [sx * 0.95, 1.2, 0], ao: 0.5, aoH: 0.8 });
  k.cyl(0.08, 0.08, 2.2, 6, P.woodDark, { p: [0, 1.85, 0], r: [0, 0, Math.PI / 2], ao: 0 });
  k.cyl(0.1, 0.1, 0.55, 6, P.rope, { p: [0, 1.85, 0], r: [0, 0, Math.PI / 2], ao: 0 });
  k.box(0.08, 0.4, 0.06, P.woodDark, { p: [1.15, 1.7, 0], ao: 0 });
  k.box(0.06, 0.06, 0.3, P.woodDark, { p: [1.2, 1.52, 0.12], ao: 0 });
  k.cyl(0.015, 0.015, 0.8, 3, P.rope, { p: [0, 1.4, 0], ao: 0 });
  k.cyl(0.17, 0.14, 0.3, 8, P.wood, { p: [0, 0.98, 0], ao: 0 });
  k.with([0, 0, 0], 0, () => gableRoof(k, 2.3, 1.6, 2.25, 0.75, 0.15, 'shingle', P.shingle));
  // bucket resting on the rim
  k.cyl(0.17, 0.14, 0.3, 8, P.woodLight, { p: [0.75, 1.12, 0.62], ao: 0 });
  k.cc([0, 0.5, 0], 1.05, 0.5, false);
  k.group.userData.interact = { x: 0, y: 1, z: 1.4, r: 1.5 };
  return k.build('well');
}

// makeMarketStall(): 906 tris
export function makeMarketStall() {
  seed(2801);
  const k = new Kit();
  const w = 3.2, d = 1.8;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.14, sz > 0 ? 2.3 : 2.8, 0.14, P.wood, { p: [sx * w / 2, (sz > 0 ? 2.3 : 2.8) / 2, sz * d / 2], ao: 0.4 });
  k.box(w + 0.1, 0.9, 0.08, P.woodLight, { p: [0, 0.45, d / 2], ao: 0.4 });
  for (let i = 0; i < 5; i++) k.box(0.05, 0.9, 0.04, P.woodDark, { p: [-w / 2 + 0.1 + i * (w - 0.2) / 4, 0.45, d / 2 + 0.05], ao: 0 });
  k.box(w + 0.3, 0.08, 0.9, P.wood, { p: [0, 0.94, d / 2 - 0.3], ao: 0 });
  k.box(w, 0.06, d, P.woodGrey, { p: [0, 0.4, 0], ao: 0 });
  // striped awning (cloth)
  const th = Math.atan2(0.5, d);
  const L = Math.hypot(d, 0.5) + 0.5, nS = 8;
  for (let i = 0; i < nS; i++) {
    const col = i % 2 ? P.clothCream : P.clothRed;
    k.box((w + 0.4) / nS, 0.03, L, col, { mat: 'cloth', p: [-(w + 0.4) / 2 + (i + 0.5) * (w + 0.4) / nS, 2.62, 0.15], r: [th, 0, 0], ao: 0, vary: 0.06 });
    k.box((w + 0.4) / nS, 0.3, 0.02, col, { mat: 'cloth', p: [-(w + 0.4) / 2 + (i + 0.5) * (w + 0.4) / nS, 2.25, 0.15 + L / 2 * Math.cos(th)], ao: 0 });
  }
  // crates with produce
  const prod = [C(0xc8423a), C(0xe0a43a), C(0x8fb04a), C(0x7a4a8a)];
  for (let i = 0; i < 3; i++) {
    const x = -1.05 + i * 1.05;
    k.box(0.85, 0.24, 0.6, P.woodLight, { p: [x, 1.1, 0.55], r: [-0.15, 0, 0], ao: 0 });
    for (let j = 0; j < 7; j++) k.add(new THREE.IcosahedronGeometry(0.09, 0), prod[i], { p: [x + rr(-0.32, 0.32), 1.25 + rnd() * 0.05, 0.55 + rr(-0.2, 0.2)], ao: 0, vary: 0.12 });
  }
  k.add(new THREE.SphereGeometry(0.35, 6, 4), P.clothCream.clone().lerp(P.hay, 0.4), { p: [w / 2 + 0.45, 0.35, 0.5], s: [0.9, 1.1, 0.8], ao: 0.3 });
  k.add(new THREE.SphereGeometry(0.3, 6, 4), P.clothCream.clone().lerp(P.hay, 0.3), { p: [w / 2 + 0.5, 0.3, -0.2], s: [0.9, 1.1, 0.8], ao: 0.3 });
  k.box(0.7, 0.55, 0.55, P.wood, { p: [-w / 2 - 0.5, 0.275, 0.3], r: [0, 0.3, 0], ao: 0.4 });
  // hanging goods
  for (let i = 0; i < 3; i++) k.add(new THREE.ConeGeometry(0.1, 0.35, 5), C(0xd9c890), { p: [-0.8 + i * 0.8, 2.0, 0.75], r: [Math.PI, 0, 0], ao: 0 });
  k.bc([0, 0.5, 0], [w / 2 + 0.1, 0.5, d / 2 + 0.1], false);
  k.bc([0, 2.6, 0.15], [w / 2 + 0.2, 0.15, d / 2 + 0.3], false);
  k.group.userData.interact = { x: 0, y: 1, z: d / 2 + 0.9, r: 1.6 };
  return k.build('stall');
}

// makeFence(length): 216 tris at 8 m (~27/m)
export function makeFence(length = 8) {
  seed(2901 + Math.round(length * 10));
  const k = new Kit();
  const n = Math.max(1, Math.round(length / 2));
  const step = length / n;
  for (let i = 0; i <= n; i++) {
    const x = -length / 2 + i * step;
    k.box(0.14, 1.25, 0.14, P.woodGrey, { p: [x, 0.55, 0], r: [rr(-0.04, 0.04), rr(-0.3, 0.3), rr(-0.04, 0.04)], ao: 0.5, aoH: 0.5, moss: 0.4 });
    k.box(0.18, 0.06, 0.18, P.woodDark, { p: [x, 1.18, 0], ao: 0 });
  }
  for (let i = 0; i < n; i++) {
    const x0 = -length / 2 + i * step;
    for (const y of [0.45, 0.92]) {
      k.beam([x0, y + rr(-0.03, 0.03), 0.09], [x0 + step, y + rr(-0.03, 0.03), 0.09], [0.08, 0.05], P.woodGrey, { ao: 0, vary: 0.15, moss: 0.2 });
    }
  }
  k.bc([0, 0.6, 0], [length / 2, 0.6, 0.12], false);
  return k.build('fence');
}

// makeLampPost(): 216 tris (glass = glow, warm amber)
export function makeLampPost() {
  seed(3001);
  const k = new Kit();
  k.box(0.6, 0.35, 0.6, P.stone, { ...STONE, p: [0, 0.175, 0], moss: 0.4 });
  k.cyl(0.09, 0.12, 3.2, 6, P.woodDark, { p: [0, 1.95, 0], ao: 0 });
  k.beam([0, 3.4, 0], [0.75, 3.4, 0], 0.09, P.woodDark, { ao: 0 });
  k.beam([0, 2.9, 0], [0.5, 3.38, 0], 0.07, P.woodDark, { ao: 0 });
  k.cyl(0.015, 0.015, 0.25, 3, P.iron, { p: [0.68, 3.25, 0], ao: 0 });
  // lantern frame
  const ly = 2.85;
  k.cyl(0.05, 0.26, 0.22, 6, P.iron, { p: [0.68, ly + 0.36, 0], ao: 0 });
  k.cyl(0.2, 0.17, 0.08, 6, P.iron, { p: [0.68, ly - 0.25, 0], ao: 0 });
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.box(0.03, 0.5, 0.03, P.iron, { p: [0.68 + Math.sin(a) * 0.2, ly, Math.cos(a) * 0.2], ao: 0 }); }
  k.glow(new THREE.CylinderGeometry(0.18, 0.15, 0.48, 6), { p: [0.68, ly, 0] });
  k.cc([0, 1.7, 0], 0.3, 1.7, false);
  return k.build('lamppost', 0xffc46b);
}

function wheel(k, r, p, ry) {
  k.with(p, ry, () => {
    k.add(new THREE.TorusGeometry(r, 0.07, 4, 14), P.woodDark, { ao: 0 });
    k.cyl(0.13, 0.13, 0.22, 8, P.woodDark, { r: [Math.PI / 2, 0, 0], ao: 0 });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.beam([0, 0, 0], [Math.cos(a) * r, Math.sin(a) * r, 0], 0.06, P.wood, { ao: 0 }); }
  });
}

// makeCart(): 776 tris
export function makeCart() {
  seed(3101);
  const k = new Kit();
  const bw = 1.5, bl = 2.6, by = 0.75;
  k.box(bl, 0.1, bw, P.wood, { p: [0, by, 0], ao: 0 });
  for (const sz of [-1, 1]) {
    k.box(bl, 0.5, 0.06, P.woodLight, { p: [0, by + 0.3, sz * (bw / 2)], ao: 0 });
    for (let i = 0; i < 4; i++) k.box(0.08, 0.6, 0.08, P.woodDark, { p: [-bl / 2 + 0.05 + i * (bl - 0.1) / 3, by + 0.3, sz * (bw / 2 + 0.03)], ao: 0 });
    k.box(bl + 0.1, 0.06, 0.1, P.woodDark, { p: [0, by + 0.56, sz * (bw / 2)], ao: 0 });
  }
  k.box(0.06, 0.5, bw, P.woodLight, { p: [-bl / 2, by + 0.3, 0], ao: 0 });
  k.box(0.06, 0.5, bw, P.woodLight, { p: [bl / 2, by + 0.3, 0], ao: 0 });
  // hay load
  k.add(new THREE.IcosahedronGeometry(1, 1), P.hay, { mat: 'flat', p: [0.1, by + 0.55, 0], s: [1.2, 0.55, 0.7], disp: 0.08, vary: 0.2, ao: 0 });
  k.add(new THREE.BoxGeometry(0.7, 0.45, 0.5), P.hay, { mat: 'flat', p: [-0.7, by + 1.05, 0.2], r: [0, 0.3, 0.1], ao: 0 });
  // axle + wheels
  k.cyl(0.06, 0.06, bw + 0.5, 6, P.iron, { p: [0.2, 0.55, 0], r: [Math.PI / 2, 0, 0], ao: 0 });
  wheel(k, 0.55, [0.2, 0.55, bw / 2 + 0.22], 0);
  wheel(k, 0.55, [0.2, 0.55, -bw / 2 - 0.22], 0);
  // shafts resting on ground
  for (const sz of [-0.5, 0.5]) k.beam([bl / 2 - 0.2, by, sz], [bl / 2 + 1.9, 0.1, sz * 0.9], 0.08, P.wood, { ao: 0 });
  k.beam([bl / 2 + 1.7, 0.18, -0.45], [bl / 2 + 1.7, 0.18, 0.45], 0.07, P.wood, { ao: 0 });
  // rear prop leg
  k.beam([-bl / 2 + 0.2, by, 0], [-bl / 2 + 0.1, 0, 0], 0.09, P.woodDark, { ao: 0.3 });
  k.bc([0.3, 0.75, 0], [bl / 2 + 0.2, 0.75, bw / 2 + 0.3], false);
  return k.build('cart');
}

function barrel(k, p, s = 1, lying = false) {
  const pts = [];
  for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push(new THREE.Vector2(0.36 * s + Math.sin(t * Math.PI) * 0.07 * s, t * 0.95 * s)); }
  const g = new THREE.LatheGeometry(pts, 10);
  g.translate(0, -0.475 * s, 0);
  const o = lying ? { r: [Math.PI / 2, 0, rr(-0.5, 0.5)] } : { r: [0, rnd() * 6, 0] };
  k.add(g, (x, y, z) => {
    // hoops via local band test (approximate: by distance from barrel centre along axis)
    const ly = lying ? (z - p[2]) : (y - p[1]);
    const a = Math.abs(ly) / (0.475 * s);
    const hoop = (a > 0.56 && a < 0.7) || a > 0.88;
    const c = hoop ? P.iron : P.wood;
    return [c.r, c.g, c.b];
  }, { ...o, p, ao: 0.3, aoH: 0.4, vary: 0.12 });
  const lid = new THREE.CircleGeometry(0.36 * s, 10);
  lid.rotateX(-Math.PI / 2); lid.translate(0, 0.475 * s, 0);
  k.add(lid, P.woodDark, { ...o, p, ao: 0 });
}

// makeBarrelStack(): 722 tris
export function makeBarrelStack() {
  seed(3201);
  const k = new Kit();
  barrel(k, [-0.42, 0.475, 0]); barrel(k, [0.42, 0.475, 0.05]); barrel(k, [0, 0.475, -0.75]);
  barrel(k, [0, 1.43, -0.3], 0.95);
  barrel(k, [1.3, 0.38, 0.4], 0.8, true);
  k.box(0.75, 0.7, 0.75, P.woodLight, { p: [-1.3, 0.35, -0.2], r: [0, 0.4, 0], ao: 0.3 });
  k.box(0.8, 0.07, 0.8, P.woodDark, { p: [-1.3, 0.71, -0.2], r: [0, 0.4, 0], ao: 0 });
  k.box(0.55, 0.5, 0.55, P.wood, { p: [-1.25, 0.98, -0.2], r: [0, 0.9, 0], ao: 0 });
  k.add(new THREE.SphereGeometry(0.3, 6, 4), P.clothCream.clone().lerp(P.hay, 0.4), { p: [-0.9, 0.27, 0.6], s: [0.9, 0.9, 0.8], ao: 0.3 });
  k.bc([-0.1, 0.95, -0.3], [0.95, 0.95, 0.85], false);
  k.bc([-1.3, 0.62, -0.2], [0.45, 0.62, 0.45], false);
  k.bc([1.3, 0.38, 0.4], [0.5, 0.38, 0.5], false);
  return k.build('barrels');
}

// makeSignpost(): 162 tris
export function makeSignpost() {
  seed(3301);
  const k = new Kit();
  k.cyl(0.08, 0.1, 2.6, 6, P.woodGrey, { p: [0, 1.3, 0], ao: 0.5, aoH: 0.5 });
  k.add(new THREE.ConeGeometry(0.12, 0.2, 6), P.woodDark, { p: [0, 2.7, 0], ao: 0 });
  const boards = [[2.1, 0.3, P.woodLight], [1.75, -0.9, P.wood], [1.4, 2.2, P.woodLight]];
  for (const [y, ry, c] of boards) {
    k.with([0, y, 0], ry, () => {
      k.box(0.9, 0.24, 0.05, c, { p: [0.5, 0, 0.1], ao: 0 });
      const tip = new THREE.CylinderGeometry(0.0, 0.17, 0.2, 3, 1); // arrow point
      k.add(tip, c, { p: [1.03, 0, 0.1], r: [0, Math.PI / 2, -Math.PI / 2], s: [1, 1, 0.3], ao: 0 });
      k.box(0.6, 0.03, 0.02, P.woodDark, { p: [0.45, 0.02, 0.13], ao: 0 });
    });
  }
  k.add(new THREE.DodecahedronGeometry(0.3, 0), P.stone, { ...STONE, p: [0.2, 0.1, 0.15], s: [1, 0.6, 1] });
  k.cc([0, 1.3, 0], 0.15, 1.3, false);
  k.group.userData.interact = { x: 0, y: 1.6, z: 0.6, r: 1.4 };
  return k.build('signpost');
}

// ===========================================================================
// RUINS & STRUCTURES
// ===========================================================================
// makeTower(height): 2280 tris at 25 m. Top standing point userData.top.
export function makeTower(height = 25) {
  const H = clamp(height, 15, 35);
  seed(3401 + Math.round(H));
  const k = new Kit();
  const B = 6.6, T = 5.6;
  const half = (y) => lerp(B, T, y / H) / 2;
  const core = new THREE.CylinderGeometry(T / Math.SQRT2, B / Math.SQRT2, H, 4, Math.round(H / 3));
  k.add(core, P.stone, { ...STONE, p: [0, H / 2, 0], r: [0, Math.PI / 4, 0], disp: 0.08, dispF: 0.7, ivy: 0.55, ivyH: H * 0.4, moss: 0.6, base: 0, aoH: 2, vary: 0.2 });
  // base batter
  k.box(B + 0.8, 1.2, B + 0.8, P.stoneDark, { ...STONE, p: [0, 0.6, 0], sx: 3, sz: 3, disp: 0.06, moss: 0.7 });
  // string courses
  for (let y = 3.2; y < H - 1; y += 3.2) { const s = half(y) * 2 + 0.16; k.box(s, 0.22, s, P.stoneLight, { ...STONE, p: [0, y, 0], ao: 0, moss: 0.7 }); }
  // quoins
  for (let i = 0, y = 1.6; y < H - 1.2; i++, y += 1.25) {
    const hs = half(y);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const alt = (i + (sx * sz > 0 ? 0 : 1)) % 2;
      k.box(alt ? 1.15 : 0.7, 0.6, alt ? 0.7 : 1.15, P.stoneLight, { ...STONE, p: [sx * (hs - 0.3), y, sz * (hs - 0.3)], moss: 0.4, ao: 0.4, aoH: 2 });
    }
  }
  // arrow slits + door
  for (let f = 0; f < 4; f++) {
    const a = (f / 4) * Math.PI * 2;
    for (let y = 6 + f * 1.5; y < H - 3; y += 7.5) {
      const hs = half(y);
      k.with([Math.sin(a) * hs, y, Math.cos(a) * hs], a, () => {
        k.box(0.32, 1.4, 0.1, C(0x1e1c1b), { p: [0, 0, 0.0], ao: 0 });
        k.box(0.8, 0.22, 0.3, P.stoneLight, { ...STONE, p: [0, 0.82, 0.05], ao: 0 });
        k.box(0.7, 0.16, 0.3, P.stoneLight, { ...STONE, p: [0, -0.78, 0.05], ao: 0 });
      });
    }
  }
  k.with([0, 0, half(1) + 0.02], 0, () => {
    k.box(1.6, 2.6, 0.1, C(0x1e1c1b), { p: [0, 1.3 + 0.9, 0], ao: 0 });
    k.box(2.4, 0.5, 0.5, P.stoneLight, { ...STONE, p: [0, 3.75, 0.15], ao: 0 });
    for (const sx of [-1, 1]) k.box(0.45, 2.6, 0.45, P.stoneLight, { ...STONE, p: [sx * 1.0, 2.2, 0.15], ao: 0 });
    k.box(1.8, 0.2, 0.6, P.woodDark, { p: [0, 0.95, 0.4], ao: 0 });
  });
  // broken parapet
  const hs = half(H);
  const nb = 6;
  for (let f = 0; f < 4; f++) {
    for (let i = 0; i < nb; i++) {
      if (rnd() < 0.25) continue;
      const t = (i + 0.5) / nb - 0.5;
      const bh = f === 1 && i < 2 ? rr(1.8, 2.8) : rr(0.3, 1.4);
      const lx = t * hs * 2, lz = hs - 0.35;
      const a = (f / 4) * Math.PI * 2;
      const x = Math.sin(a) * lz + Math.cos(a) * lx, z = Math.cos(a) * lz - Math.sin(a) * lx;
      k.box(hs * 2 / nb - 0.05, bh, 0.7, P.stone, { ...STONE, p: [x, H + bh / 2, z], r: [0, a, 0], disp: 0.06, moss: 0.8 });
    }
  }
  // top floor slab (worn)
  k.box(hs * 2 - 1.2, 0.2, hs * 2 - 1.2, P.stoneLight, { ...STONE, p: [0, H - 0.05, 0], moss: 0.9 });
  // rubble at foot
  for (let i = 0; i < 7; i++) {
    const a = rr(0, 6.28), d = rr(4.4, 6);
    k.add(new THREE.DodecahedronGeometry(rr(0.25, 0.55), 0), P.stone, { ...STONE, p: [Math.sin(a) * d, 0.15, Math.cos(a) * d], r: [rnd(), rnd(), rnd()], moss: 0.7 });
  }
  // wooden scaffold platform on +z face
  const py = H - 4.2, pz0 = half(py);
  const pd = 2.4, pw = 4.2;
  k.box(pw, 0.14, pd, P.woodGrey, { p: [0, py, pz0 + pd / 2], ao: 0, moss: 0.2 });
  for (let i = 0; i < 9; i++) k.box(0.42, 0.05, pd, P.wood.clone().lerp(P.woodGrey, rnd()), { p: [-pw / 2 + 0.23 + i * 0.47, py + 0.08, pz0 + pd / 2], ao: 0 });
  for (const sx of [-1, 1]) {
    k.beam([sx * (pw / 2 - 0.2), py - 2.2, pz0], [sx * (pw / 2 - 0.2), py - 0.05, pz0 + pd - 0.1], 0.16, P.woodDark, { ao: 0 });
    k.box(0.14, 1.1, 0.14, P.woodDark, { p: [sx * (pw / 2 - 0.1), py + 0.55, pz0 + pd - 0.1], ao: 0 });
    k.box(0.14, 5.5, 0.14, P.woodDark, { p: [sx * (pw / 2 - 0.1), py - 2.75, pz0 + pd - 0.1], ao: 0 });
  }
  k.box(pw, 0.1, 0.1, P.woodDark, { p: [0, py + 1.05, pz0 + pd - 0.1], ao: 0 });
  k.beam([-pw / 2 + 0.1, py - 5, pz0 + pd - 0.1], [pw / 2 - 0.1, py - 0.2, pz0 + pd - 0.1], 0.1, P.woodDark, { ao: 0 });
  // ladder from platform to top
  for (const sx of [-0.3, 0.3]) k.beam([1.2 + sx, py, pz0 + 0.45], [1.2 + sx, H + 0.9, hs + 0.05], 0.08, P.wood, { ao: 0 });
  for (let i = 1; i < 11; i++) {
    const t = i / 11;
    k.box(0.6, 0.05, 0.05, P.woodLight, { p: [1.2, lerp(py, H + 0.9, t), lerp(pz0 + 0.45, hs + 0.05, t)], ao: 0 });
  }
  k.bc([0, H / 2, 0], [lerp(B, T, 0.5) / 2, H / 2, lerp(B, T, 0.5) / 2], true);
  k.bc([0, py - 0.05, pz0 + pd / 2], [pw / 2, 0.12, pd / 2], false);
  const g = k.build('tower');
  g.userData.top = { x: 0, y: H, z: 0 };
  return g;
}

// makeRuinWall(length): 420 tris at 10 m (~40/m)
export function makeRuinWall(length = 10) {
  seed(3501 + Math.round(length * 7));
  const k = new Kit();
  const t = 1.0, course = 0.6;
  const so = rnd() * 20;
  const hAt = (x) => {
    const e = sstep(0, 1.8, length / 2 - Math.abs(x));
    return 0.6 + (0.8 + 2.2 * vnoise(x * 0.33 + so, 0, 0) + 1.1 * (vnoise(x * 1.1 + so, 5, 0) - 0.4)) * e;
  };
  const segs = Math.max(2, Math.round(length / 2));
  const sl = length / segs;
  for (let i = 0; i < segs; i++) {
    const x0 = -length / 2 + i * sl, xm = x0 + sl / 2;
    const h = Math.min(hAt(x0 + 0.2), hAt(xm), hAt(x0 + sl - 0.2));
    k.box(sl, h, t - 0.12, P.stoneDark, { ...STONE, p: [xm, h / 2, 0], ao: 0.5, aoH: 1, moss: 0.7 });
    k.bc([xm, h / 2, 0], [sl / 2, h / 2, t / 2], true);
  }
  for (let row = 0; ; row++) {
    const yb = row * course;
    if (yb > 4.5) break;
    let x = -length / 2 - (row % 2 ? 0.45 : 0);
    let any = false;
    while (x < length / 2) {
      const len = rr(0.8, 1.5);
      const xa = Math.max(x, -length / 2), xb = Math.min(x + len, length / 2);
      const xm = (xa + xb) / 2;
      x += len;
      if (xb - xa < 0.3) continue;
      const hh = hAt(xm);
      if (yb + course * 0.5 > hh) continue;
      any = true;
      const top = yb + course > hh;
      const bh = top ? Math.max(0.25, hh - yb) : course;
      const c = P.stone.clone().lerp(rnd() < 0.3 ? P.stoneWarm : P.stoneLight, rnd() * 0.6);
      k.box(xb - xa - 0.05, bh - 0.05, t + rr(-0.04, 0.1), c, { ...STONE, p: [xm, yb + bh / 2, rr(-0.03, 0.03)], r: [0, rr(-0.02, 0.02), top ? rr(-0.06, 0.06) : 0], moss: top ? 0.9 : 0.5, ivy: 0.45, ivyH: 2.5, base: 0, aoH: 1.2 });
    }
    if (!any) break;
  }
  // fallen blocks
  for (let i = 0; i < Math.round(length / 3); i++) {
    k.box(rr(0.6, 1.1), rr(0.4, 0.55), rr(0.5, 0.9), P.stone, { ...STONE, p: [rr(-length / 2, length / 2), 0.2, rr(0.9, 1.8) * (rnd() < 0.5 ? -1 : 1)], r: [rr(-0.2, 0.2), rnd() * 3, rr(-0.2, 0.2)], moss: 0.8 });
  }
  return k.build('ruinwall');
}

// makeArch(): 456 tris
export function makeArch() {
  seed(3601);
  const k = new Kit();
  const R = 2.1, sy = 4.0, D = 1.5, pw = 1.4;
  for (const sx of [-1, 1]) {
    const cx = sx * (R + pw / 2);
    k.box(pw + 0.4, 0.5, D + 0.4, P.stone, { ...STONE, p: [cx, 0.25, 0], moss: 0.6 });
    let y = 0.5, i = 0;
    while (y < sy + 2.7) {
      const h = Math.min(0.75, sy + 2.7 - y);
      k.box(pw - (i % 2) * 0.06, h - 0.04, D - (i % 2) * 0.06, i % 3 ? P.stone : P.stoneWarm, { ...STONE, p: [cx, y + h / 2, 0], moss: 0.5, ivy: 0.4, ivyH: 3 });
      y += h; i++;
    }
    k.box(pw + 0.3, 0.3, D + 0.25, P.stoneLight, { ...STONE, p: [cx, sy, 0], ao: 0 });
    k.bc([cx, (sy + 2.7) / 2, 0], [pw / 2, (sy + 2.7) / 2, D / 2], true);
  }
  // voussoirs
  const nv = 11, rt = 0.7;
  for (let i = 0; i < nv; i++) {
    const a = Math.PI * (i + 0.5) / nv;
    const cx = Math.cos(a) * (R + rt / 2), cy = sy + Math.sin(a) * (R + rt / 2);
    const len = Math.PI * (R + rt / 2) / nv - 0.04;
    const key = i === (nv - 1) / 2;
    k.box(len, rt + (key ? 0.25 : 0), D + (key ? 0.15 : 0), key ? P.stoneLight : P.stone, { ...STONE, p: [cx, cy + (key ? 0.1 : 0), 0], r: [0, 0, a - Math.PI / 2], moss: 0.6, ao: 0 });
  }
  // spandrel fill
  for (const sx of [-1, 1]) k.box(0.9, 1.2, D - 0.1, P.stoneDark, { ...STONE, p: [sx * 1.9, sy + 2.2, 0], ao: 0, moss: 0.5 });
  // broken entablature
  k.box(R * 2 + pw * 2 - 1.2, 0.6, D + 0.3, P.stoneLight, { ...STONE, p: [-0.6, sy + 3.0, 0], moss: 0.85, ao: 0, disp: 0.04 });
  k.box(1.1, 0.5, D + 0.2, P.stoneLight, { ...STONE, p: [R + pw - 0.5, sy + 2.95, 0.1], r: [0, 0.1, -0.2], moss: 0.8, ao: 0 });
  k.box(1.2, 0.55, 0.9, P.stoneLight, { ...STONE, p: [R + pw + 1.4, 0.27, 1.1], r: [0.1, 0.6, 0.15], moss: 0.8 });
  k.bc([0, sy + 2.95, 0], [R + pw, 0.35, D / 2 + 0.15], true);
  return k.build('arch');
}

// makeStairs(height): 492 tris at 3 m
export function makeStairs(height = 3) {
  seed(3701 + Math.round(height * 10));
  const k = new Kit();
  const n = Math.max(2, Math.ceil(height / 0.3));
  const rise = height / n, run = 0.45, W = 3;
  for (let i = 0; i < n; i++) {
    const top = rise * (i + 1);
    const z = i * run + run / 2;
    k.box(W, rise, run + 0.02, P.stone.clone().lerp(P.stoneLight, rnd() * 0.5), { ...STONE, p: [0, top - rise / 2, z], moss: 0.45, ao: 0 });
    k.bc([0, top / 2, z], [W / 2, top / 2, run / 2], false);
  }
  // solid core under the steps
  const L = n * run;
  for (let i = 0; i < n; i++) {
    const top = rise * i;
    if (top > 0.01) k.box(W - 0.05, top, run, P.stoneDark, { ...STONE, p: [0, top / 2, i * run + run / 2], ao: 0.5, aoH: 1 });
  }
  // cheek walls
  for (const sx of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const top = rise * (i + 1) + 0.45;
      k.box(0.45, top, run, P.stone, { ...STONE, p: [sx * (W / 2 + 0.22), top / 2, i * run + run / 2], moss: 0.6, ao: 0.5, aoH: 1, ivy: 0.4 });
    }
    k.beam([sx * (W / 2 + 0.22), 0.45 + rise * 0.5, 0], [sx * (W / 2 + 0.22), height + 0.45 + rise * 0.5, L], [0.55, 0.25], P.stoneLight, { ...STONE, moss: 0.8, ao: 0 });
    k.bc([sx * (W / 2 + 0.22), (height + 0.45) / 2, L / 2], [0.23, (height + 0.45) / 2, L / 2], true);
  }
  const g = k.build('stairs');
  g.userData.top = { x: 0, y: height, z: L };
  return g;
}

// makeStoneBridge(length): 1148 tris at 20 m. Deck top y=0.4, spans x in [-L/2, L/2], width 4.4 (walkable ±1.75)
export function makeStoneBridge(length = 20) {
  const L = Math.max(8, length);
  seed(3801 + Math.round(L));
  const k = new Kit();
  const W = 4.4, deckTop = 0.4, foot = -6;
  const nA = Math.max(1, Math.round(L / 13));
  const abut = 1.2, pier = 2.0;
  const span = (L - 2 * abut - (nA - 1) * pier) / nA;
  const rise = Math.min(span / 2, 4.8);
  const crown = deckTop - 0.9;
  const spring = crown - rise;
  const arches = [];
  for (let i = 0; i < nA; i++) { const xa = -L / 2 + abut + i * (span + pier); arches.push([xa, xa + span]); }
  const bottomAt = (x) => {
    for (const [a, b] of arches) if (x > a && x < b) { const t = (x - (a + b) / 2) / (span / 2); return spring + rise * Math.sqrt(Math.max(0, 1 - t * t)); }
    return foot;
  };
  // spandrel columns
  const nc = Math.round(L / 0.9);
  const cw = L / nc;
  for (let i = 0; i < nc; i++) {
    const x = -L / 2 + (i + 0.5) * cw;
    const yb = Math.max(bottomAt(x - cw / 2), bottomAt(x + cw / 2), bottomAt(x));
    const top = deckTop - 0.35;
    if (top - yb < 0.05) continue;
    k.box(cw + 0.01, top - yb, W - 0.2, P.stone.clone().lerp(P.stoneWarm, rnd() * 0.5), { ...STONE, p: [x, (top + yb) / 2, 0], moss: 0.4, ivy: 0.55, ivyH: 3, base: foot, aoH: 3, ao: 0.8 });
  }
  // voussoir rings
  for (const [a, b] of arches) {
    const cx = (a + b) / 2, nv = Math.max(9, Math.round(span * 1.3));
    for (let i = 0; i < nv; i++) {
      const t0 = Math.PI * i / nv, t1 = Math.PI * (i + 1) / nv;
      const p0 = [cx + Math.cos(t0) * span / 2, spring + Math.sin(t0) * rise], p1 = [cx + Math.cos(t1) * span / 2, spring + Math.sin(t1) * rise];
      const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2;
      const ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const nx = -Math.sin(ang), ny = Math.cos(ang);
      k.box(len + 0.02, 0.7, W + 0.12, P.stoneLight.clone().lerp(P.stone, rnd() * 0.5), { ...STONE, p: [mx - nx * 0.3, my - ny * 0.3, 0], r: [0, 0, ang], moss: 0.3, ao: 0 });
    }
  }
  // piers' cutwaters
  for (let i = 0; i < nA - 1; i++) {
    const x = arches[i][1] + pier / 2;
    for (const sz of [-1, 1]) k.add(new THREE.CylinderGeometry(0.01, pier / 2 + 0.1, 0.9, 4, 1), P.stoneDark, { ...STONE, p: [x, spring - 0.6, sz * (W / 2 + 0.3)], r: [0, Math.PI / 4, 0], ao: 0 });
    for (const sz of [-1, 1]) k.box(pier * 0.72, spring - foot, pier * 0.72, P.stoneDark, { ...STONE, p: [x, (spring + foot) / 2 - 0.5, sz * (W / 2)], r: [0, Math.PI / 4, 0], ao: 0.6, base: foot, aoH: 2 });
    k.bc([x, (deckTop + foot) / 2, 0], [pier / 2, (deckTop - foot) / 2, W / 2], true);
  }
  // deck, cornice and parapets
  k.box(L + 0.3, 0.35, W + 0.3, P.stoneLight, { ...STONE, p: [0, deckTop - 0.175, 0], moss: 0.3, ao: 0, sx: Math.round(L / 2) });
  for (const sz of [-1, 1]) {
    k.box(L + 0.4, 0.22, 0.3, P.stone, { ...STONE, p: [0, deckTop - 0.42, sz * (W / 2 + 0.1)], ao: 0 });
    const nseg = Math.round(L / 2.2);
    for (let i = 0; i < nseg; i++) {
      const x0 = -L / 2 + i * L / nseg, x1 = x0 + L / nseg;
      k.box(x1 - x0 - 0.04, 0.62, 0.42, P.stone.clone().lerp(P.stoneLight, rnd() * 0.5), { ...STONE, p: [(x0 + x1) / 2, deckTop + 0.31, sz * (W / 2 - 0.21)], moss: 0.5, ao: 0.4, base: deckTop, aoH: 0.4 });
      k.box(x1 - x0 + 0.02, 0.12, 0.52, P.stoneLight, { ...STONE, p: [(x0 + x1) / 2, deckTop + 0.68, sz * (W / 2 - 0.21)], moss: 0.8, ao: 0 });
    }
    for (const sx of [-1, 1]) k.box(0.7, 1.15, 0.7, P.stoneWarm, { ...STONE, p: [sx * (L / 2 - 0.35), deckTop + 0.55, sz * (W / 2 - 0.2)], moss: 0.6, ao: 0 });
    k.bc([0, deckTop + 0.4, sz * (W / 2 - 0.21)], [L / 2, 0.4, 0.21], false);
  }
  // abutments
  for (const sx of [-1, 1]) k.bc([sx * (L / 2 - abut / 2), (deckTop + foot) / 2, 0], [abut / 2, (deckTop - foot) / 2, W / 2], true);
  k.bc([0, deckTop - 0.25, 0], [L / 2 + 0.15, 0.25, W / 2 + 0.15], false);
  const g = k.build('stonebridge');
  g.userData.deckY = deckTop;
  return g;
}

// makeWoodBridge(length): 1764 tris at 16 m. Deck y=0 at ends, sags to -sag at centre, spans x in [-L/2, L/2]
export function makeWoodBridge(length = 16) {
  const L = Math.max(4, length);
  seed(3901 + Math.round(L));
  const k = new Kit();
  const W = 2.0, sag = Math.min(L * 0.045, 1.3);
  const yAt = (x) => -sag * (1 - (2 * x / L) ** 2);
  // planks
  const np = Math.round(L / 0.34);
  for (let i = 0; i < np; i++) {
    const x = -L / 2 + (i + 0.5) * L / np;
    const slope = Math.atan(sag * 8 * x / (L * L));
    k.box(L / np - 0.05, 0.07, W + rr(-0.1, 0.15), P.woodGrey.clone().lerp(P.wood, rnd() * 0.7), { p: [x + rr(-0.02, 0.02), yAt(x) - 0.035, rr(-0.05, 0.05)], r: [rr(-0.02, 0.02), rr(-0.04, 0.04), slope], ao: 0, moss: 0.25, vary: 0.15 });
  }
  // stringers, handrail ropes and hangers in segments
  const ns = Math.max(6, Math.round(L / 1.5));
  for (const sz of [-1, 1]) {
    for (let i = 0; i < ns; i++) {
      const x0 = -L / 2 + i * L / ns, x1 = x0 + L / ns;
      k.beam([x0, yAt(x0) - 0.1, sz * (W / 2 - 0.1)], [x1, yAt(x1) - 0.1, sz * (W / 2 - 0.1)], [0.1, 0.12], P.woodDark, { ao: 0 });
      const ry = (x) => yAt(x) * 0.55 + 1.05;
      k.beam([x0, ry(x0), sz * (W / 2 + 0.05)], [x1, ry(x1), sz * (W / 2 + 0.05)], 0.035, P.rope, { round: 4, ao: 0 });
      k.beam([x0, yAt(x0) - 0.05, sz * (W / 2 + 0.02)], [x0, ry(x0), sz * (W / 2 + 0.05)], 0.02, P.rope, { round: 3, ao: 0 });
    }
    for (const sx of [-1, 1]) {
      k.cyl(0.11, 0.14, 1.9, 6, P.woodDark, { p: [sx * L / 2, 0.45, sz * (W / 2 + 0.08)], ao: 0.5, aoH: 0.8, moss: 0.3 });
      k.cyl(0.13, 0.13, 0.08, 6, P.rope, { p: [sx * L / 2, 1.05, sz * (W / 2 + 0.08)], ao: 0 });
      k.beam([sx * L / 2, 1.3, sz * (W / 2 + 0.08)], [sx * (L / 2 + 1.4), -0.1, sz * (W / 2 + 0.3)], 0.03, P.rope, { round: 3, ao: 0 });
      k.cyl(0.08, 0.1, 0.6, 5, P.woodDark, { p: [sx * (L / 2 + 1.4), 0.15, sz * (W / 2 + 0.3)], ao: 0 });
    }
  }
  const nc = Math.max(4, Math.round(L / 2.5));
  for (let i = 0; i < nc; i++) {
    const x0 = -L / 2 + i * L / nc, x1 = x0 + L / nc, xm = (x0 + x1) / 2;
    k.bc([xm, (yAt(x0) + yAt(x1)) / 2 - 0.1, 0], [L / nc / 2 + 0.05, 0.1, W / 2], false);
    k.bc([xm, yAt(xm) + 0.55, W / 2 + 0.05], [L / nc / 2, 0.55, 0.05], false);
    k.bc([xm, yAt(xm) + 0.55, -W / 2 - 0.05], [L / nc / 2, 0.55, 0.05], false);
  }
  const g = k.build('woodbridge');
  g.userData.deckY = 0;
  return g;
}

// makeStatue(): 724 tris
export function makeStatue() {
  seed(4001);
  const k = new Kit();
  k.box(3.2, 0.6, 3.2, P.stone, { ...STONE, p: [0, 0.3, 0], moss: 0.7 });
  k.box(2.5, 0.8, 2.5, P.stoneDark, { ...STONE, p: [0, 1.0, 0], moss: 0.6 });
  k.box(2.7, 0.18, 2.7, P.stoneLight, { ...STONE, p: [0, 1.48, 0], moss: 0.8, ao: 0 });
  k.glow(new THREE.BoxGeometry(1.2, 0.08, 0.04), { p: [0, 1.0, 1.27] });
  const by = 1.57;
  const stone = P.stoneWarm.clone().lerp(P.stoneLight, 0.3);
  // robe (lathe) with folds
  const prof = [[0, 0], [1.05, 0], [1.0, 0.35], [0.82, 1.4], [0.68, 2.4], [0.7, 2.85], [0.85, 3.15], [0.55, 3.45], [0.28, 3.55], [0, 3.56]];
  const robe = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 14);
  const rp = robe.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i);
    const a = Math.atan2(x, z);
    const fold = 1 + 0.08 * Math.sin(a * 7) * (1 - y / 3.6);
    rp.setXYZ(i, x * fold, y, z * fold * 0.82);
  }
  robe.computeVertexNormals();
  k.add(robe, stone, { mat: 'flat', p: [0, by, 0], moss: 0.55, base: by, aoH: 1.5, ao: 0.4, vary: 0.18 });
  // hood + head
  const hoodProf = [[0.66, 0], [0.62, 0.3], [0.52, 0.65], [0.36, 0.95], [0.16, 1.12], [0, 1.18]];
  const hood = new THREE.LatheGeometry(hoodProf.map(([x, y]) => new THREE.Vector2(x, y)), 10);
  const hp = hood.attributes.position;
  for (let i = 0; i < hp.count; i++) { const y = hp.getY(i), z = hp.getZ(i); hp.setZ(i, z * 1.08 - y * 0.18); }
  hood.computeVertexNormals();
  k.add(hood, stone, { mat: 'flat', p: [0, by + 3.3, -0.05], moss: 0.6, ao: 0 });
  // shadowed face opening
  k.add(new THREE.SphereGeometry(0.3, 8, 6), C(0x23211f), { mat: 'flat', p: [0, by + 3.72, 0.3], s: [1, 1.25, 0.55], ao: 0, vary: 0.05 });
  k.add(new THREE.TorusGeometry(0.33, 0.08, 4, 10), stone, { mat: 'flat', p: [0, by + 3.72, 0.33], s: [1, 1.25, 1], r: [-0.15, 0, 0], ao: 0, moss: 0.3 });
  k.glow(new THREE.BoxGeometry(0.06, 0.06, 0.04), { p: [-0.1, by + 3.75, 0.47] });
  k.glow(new THREE.BoxGeometry(0.06, 0.06, 0.04), { p: [0.1, by + 3.75, 0.47] });
  // arms to hands on the pommel
  const hand = [0, by + 2.55, 0.85];
  for (const sx of [-1, 1]) {
    k.beam([sx * 0.72, by + 3.1, 0], [sx * 0.42, by + 2.6, 0.62], [0.32, 0.36], stone, { mat: 'flat', ao: 0, moss: 0.6 });
    k.add(new THREE.IcosahedronGeometry(0.2, 0), stone, { mat: 'flat', p: [sx * 0.16, hand[1] + 0.05, hand[2]], ao: 0 });
  }
  // sleeves (bell-shaped drapes)
  for (const sx of [-1, 1]) k.add(new THREE.ConeGeometry(0.32, 0.9, 6, 1, true), stone, { mat: 'flat', p: [sx * 0.62, by + 2.4, 0.35], r: [0.25, 0, sx * 0.2], ao: 0, moss: 0.4 });
  // greatsword planted in front
  k.box(0.32, 2.4, 0.08, P.stoneLight, { mat: 'flat', p: [0, by + 1.05, 0.95], moss: 0.3, ao: 0.5, base: by, aoH: 0.8 });
  k.add(new THREE.ConeGeometry(0.16, 0.3, 4), P.stoneLight, { mat: 'flat', p: [0, by - 0.1, 0.95], r: [Math.PI, Math.PI / 4, 0], s: [1, 1, 0.3], ao: 0 });
  k.box(1.0, 0.14, 0.18, P.stone, { mat: 'flat', p: [0, by + 2.3, 0.95], moss: 0.5, ao: 0 });
  k.box(0.1, 0.45, 0.1, P.stone, { mat: 'flat', p: [0, by + 2.55, 0.95], ao: 0 });
  k.add(new THREE.OctahedronGeometry(0.11, 0), P.stone, { mat: 'flat', p: [0, by + 2.85, 0.95], ao: 0 });
  k.glow(new THREE.BoxGeometry(0.05, 1.8, 0.02), { p: [0, by + 1.15, 1.0] });
  k.bc([0, 0.78, 0], [1.6, 0.78, 1.6], true);
  k.cc([0, by + 2.2, 0], 1.0, 2.2, true);
  return k.build('statue');
}

// makeCampfire(): 572 tris incl. fire
export function makeCampfire() {
  seed(4101);
  const k = new Kit();
  k.cyl(0.65, 0.7, 0.04, 10, P.ash, { p: [0, 0.02, 0], ao: 0, vary: 0.3 });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rr(-0.1, 0.1);
    k.add(new THREE.DodecahedronGeometry(rr(0.16, 0.22), 0), P.stone, { ...STONE, p: [Math.cos(a) * 0.78, 0.08, Math.sin(a) * 0.78], r: [rnd(), rnd(), rnd()], s: [1, 0.75, 1], moss: 0.2, ao: 0.5, aoH: 0.3 });
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    k.add(new THREE.CylinderGeometry(0.07, 0.08, 0.95, 5), (x, y) => { const c = P.wood.clone().lerp(C(0x1c1612), clamp(1.1 - y * 2.2, 0, 1)); return [c.r, c.g, c.b]; },
      { p: [Math.cos(a) * 0.22, 0.3, Math.sin(a) * 0.22], r: [0, -a, 0.95], ro: 'YXZ', ao: 0, vary: 0.1 });
  }
  // seat logs
  for (const [x, z, ry] of [[1.7, 0.3, 0.3], [-0.6, 1.7, 1.6]]) {
    k.add(new THREE.CylinderGeometry(0.22, 0.24, 1.5, 7), P.wood, { p: [x, 0.22, z], r: [0, ry, Math.PI / 2], ro: 'YXZ', ao: 0.3, aoH: 0.4, moss: 0.3 });
  }
  const g = k.build('campfire');
  // fire
  const parts = [];
  const fdef = [[0, 0, 0.26, 0.85], [0.1, 0.06, 0.17, 0.6], [-0.09, -0.05, 0.18, 0.55], [0.02, -0.1, 0.13, 0.45]];
  for (const [x, z, r, h] of fdef) {
    const cg = prep(new THREE.ConeGeometry(r, h, 6, 2, true));
    cg.translate(x, 0.12 + h / 2, z);
    const pos = cg.attributes.position;
    const arr = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const t = clamp((pos.getY(i) - 0.12) / h, 0, 1);
      const c = C(0xffe08a).lerp(C(0xff6a1f), t);
      arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
    }
    cg.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    parts.push(cg);
  }
  const fm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
  fm.name = 'props_fire';
  const fire = new THREE.Mesh(mergeGeometries(parts), fm);
  fire.name = 'campfire_fire';
  g.add(fire);
  g.userData.fire = fire;
  g.userData.lightPos = { x: 0, y: 0.7, z: 0 };
  g.userData.colliders.push({ type: 'cyl', c: [0, 0.15, 0], r: 0.95, hh: 0.15, climb: false });
  g.userData.interact = { x: 0, y: 0.5, z: 0, r: 2.0 };
  return g;
}

// makeChest(): 224 tris. userData.lid = pivot Group (hinge at back top edge); open with lid.rotation.x = -1.6
export function makeChest() {
  seed(4201);
  const k = new Kit();
  const w = 1.1, d = 0.68, h = 0.55;
  k.box(w, h, d, P.wood, { p: [0, h / 2, 0], ao: 0.3, aoH: 0.3, vary: 0.15 });
  for (let i = 1; i < 4; i++) k.box(w + 0.01, 0.02, d + 0.01, P.woodDark, { p: [0, i * h / 4, 0], ao: 0 });
  for (const sx of [-1, 1]) {
    k.box(0.1, h + 0.02, d + 0.04, P.bronze, { p: [sx * (w / 2 - 0.12), h / 2, 0], ao: 0, vary: 0.1 });
    for (const sz of [-1, 1]) k.box(0.08, h + 0.03, 0.08, P.bronze, { p: [sx * (w / 2 - 0.02), h / 2, sz * (d / 2 - 0.02)], ao: 0 });
  }
  k.box(0.18, 0.22, 0.06, P.bronze, { p: [0, h - 0.06, d / 2 + 0.02], ao: 0 });
  k.colliders.push({ type: 'box', c: [0, 0.45, 0], h: [w / 2, 0.45, d / 2], climb: false });
  const g = k.build('chest');
  // lid
  seed(4202);
  const lk = new Kit();
  const lid = new THREE.CylinderGeometry(d / 2, d / 2, w, 10, 1, false, 0, Math.PI);
  lk.add(lid, P.wood, { r: [0, 0, Math.PI / 2], p: [0, 0, d / 2], s: [1, 1, 1], ao: 0 });
  for (const sx of [-1, 1]) lk.add(new THREE.CylinderGeometry(d / 2 + 0.015, d / 2 + 0.015, 0.1, 10, 1, true, 0, Math.PI), P.bronze, { r: [0, 0, Math.PI / 2], p: [sx * (w / 2 - 0.12), 0, d / 2], ao: 0 });
  lk.box(0.14, 0.18, 0.05, P.bronze, { p: [0, -0.02, d + 0.01], ao: 0 });
  const lg = lk.build('chest_lid');
  lg.position.set(0, h, -d / 2);
  g.add(lg);
  g.userData.lid = lg;
  g.userData.interact = { x: 0, y: 0.5, z: d / 2 + 0.6, r: 1.4 };
  return g;
}
