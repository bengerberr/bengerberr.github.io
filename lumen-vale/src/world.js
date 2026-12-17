// World definition: heightmap, regions, feature layout, collision.
import { makeNoise, fbm, ridged, mulberry32, clamp, lerp, smooth } from './noise.js';

export const SIZE = 1024;          // metres across
export const RES = 513;            // heightmap samples per side
export const CELL = SIZE / (RES - 1);
export const HALF = SIZE / 2;
export const WATER_Y = 0;

export const REGIONS = [
  { id: 0, name: 'Dawnmeadow', sub: 'Cradle of the Vale', x: 0, z: 230, dome: 0, tint: [0.42, 0.62, 0.26] },
  { id: 1, name: 'Elderwood', sub: 'The Murmuring Forest', x: -300, z: 140, dome: 165, tint: [0.30, 0.52, 0.24] },
  { id: 2, name: 'Mirrormere', sub: 'Lake of a Thousand Skies', x: 300, z: 170, dome: 165, tint: [0.46, 0.62, 0.30] },
  { id: 3, name: 'Ember Mesa', sub: 'Where the Sun Sleeps', x: -270, z: -260, dome: 175, tint: [0.62, 0.48, 0.28] },
  { id: 4, name: 'Highwind Peaks', sub: 'Roof of the World', x: 260, z: -270, dome: 175, tint: [0.40, 0.52, 0.32] },
  { id: 5, name: 'Lumen Peak', sub: 'The Sanctum of First Light', x: 0, z: -40, dome: 0, tint: [0.45, 0.55, 0.35] },
];
export const PEAK = { x: 0, z: -40, top: 168 };
export const VILLAGE = { x: 0, z: 236 };

const n1 = makeNoise(11), n2 = makeNoise(23), n3 = makeNoise(37), n4 = makeNoise(51), n5 = makeNoise(77);

// River polyline (from Mirrormere south-west to the sea)
export const RIVER = [[262, 250], [215, 272], [176, 300], [148, 340], [132, 390], [118, 440], [104, 500], [96, 560]];
// Dirt roads
export const ROADS = [
  [[0, 236], [-40, 210], [-110, 190], [-180, 175], [-240, 160]],
  [[0, 236], [60, 224], [130, 218], [190, 210], [240, 200]],
  [[0, 236], [6, 180], [0, 120], [-6, 72]],
  [[-300, 120], [-310, 40], [-300, -40], [-290, -120], [-280, -190]],
  [[300, 140], [320, 60], [310, -40], [290, -130], [270, -200]],
  [[0, 236], [20, 300], [60, 346], [120, 366], [190, 378], [240, 400]],
];

function distSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  let t = l2 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = clamp(t, 0, 1);
  const x = ax + dx * t - px, z = az + dz * t - pz; return Math.sqrt(x * x + z * z);
}
export function distPoly(px, pz, poly) {
  let d = 1e9; for (let i = 0; i < poly.length - 1; i++) d = Math.min(d, distSeg(px, pz, poly[i][0], poly[i][1], poly[i + 1][0], poly[i + 1][1]));
  return d;
}

// --- raw (pre-flatten) terrain height ---------------------------------------
function rawHeight(x, z) {
  let h = 7 + fbm(n1, x / 300, z / 300, 4) * 12 + fbm(n2, x / 70, z / 70, 4) * 3.2;
  // region influences
  const R = REGIONS;
  // Elderwood: rolling forest hills
  { const r = Math.hypot(x - R[1].x, z - R[1].z), m = smooth(230, 80, r); h += m * (6 + 9 * fbm(n3, x / 90, z / 90, 4)); }
  // Ember Mesa: terraced mesas and canyons
  { const r = Math.hypot(x - R[3].x, z - R[3].z), m = smooth(240, 110, r);
    const v = fbm(n4, x / 120, z / 120, 3) * 0.5 + 0.5;
    const steps = 4; const s = v * steps, fl = Math.floor(s), fr = s - fl;
    const terr = (fl + smooth(0.78, 0.98, fr)) / steps; // sharp cliff steps
    const canyon = smooth(0.06, 0.0, Math.abs(fbm(n5, x / 160, z / 160, 3)));
    h += m * (terr * 62 - canyon * 22 + 4); }
  // Highwind Peaks: tall ridged mountains
  { const r = Math.hypot(x - R[4].x, z - R[4].z), m = smooth(250, 70, r);
    h += m * (18 + 120 * Math.pow(ridged(n2, x / 150, z / 150, 5), 2.2)); }
  // Mirrormere: lake basin with islands
  { const r = Math.hypot(x - R[2].x, z - R[2].z), m = smooth(175, 115, r);
    const isl = Math.max(0, fbm(n3, x / 45 + 7, z / 45, 3) - 0.18) * 40;
    h = lerp(h, -7 + isl + fbm(n1, x / 30, z / 30, 2) * 2, m); }
  // Lumen Peak: the great central mountain
  { const r = Math.hypot(x - PEAK.x, z - PEAK.z);
    const rr = r * (1 + 0.18 * fbm(n4, x / 60, z / 60, 3));
    const m = Math.exp(-Math.pow(rr / 112, 2.0));
    h += m * 170 + smooth(170, 40, r) * 25 * (ridged(n5, x / 70, z / 70, 4) - 0.5);
    if (r < 26) h = lerp(h, PEAK.top, smooth(26, 14, r)); }
  // Dawnmeadow: soften
  { const r = Math.hypot(x - R[0].x, z - R[0].z), m = smooth(150, 40, r); h = lerp(h, 9 + fbm(n2, x / 120, z / 120, 3) * 4, m * 0.85); }
  // river channel
  { const d = distPoly(x, z, RIVER); if (d < 40) { const k = smooth(5, 24, d); h = Math.min(h, lerp(-2.6, Math.max(h, 2.5), k)); } }
  // island coastline
  { const d = Math.hypot(x, z) * (1 + 0.07 * fbm(n1, x / 90, z / 90, 3)); h = lerp(h, -28, smooth(440, 505, d)); }
  return h;
}

// --- generation ---------------------------------------------------------------
export const W = {
  h: null, // Float32Array RES*RES
  mask: null, // Uint8Array RES*RES*4: rock, snow, sand, path
  shrines: [], wardstones: [], towers: [], motes: [], props: [], trees: [], rocks: [],
  colliders: [], grid: new Map(), sanctum: null, flats: [],
};

const idx = (i, j) => j * RES + i;
export function toGrid(x) { return (x + HALF) / CELL; }

export function heightAt(x, z) {
  const gx = clamp(toGrid(x), 0, RES - 1.001), gz = clamp(toGrid(z), 0, RES - 1.001);
  const i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j, H = W.h;
  const a = H[idx(i, j)], b = H[idx(i + 1, j)], c = H[idx(i, j + 1)], d = H[idx(i + 1, j + 1)];
  return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
}
export function normalAt(x, z, out) {
  const e = CELL; const hl = heightAt(x - e, z), hr = heightAt(x + e, z), hd = heightAt(x, z - e), hu = heightAt(x, z + e);
  let nx = hl - hr, ny = 2 * e, nz = hd - hu; const l = Math.hypot(nx, ny, nz);
  out = out || { x: 0, y: 0, z: 0 }; out.x = nx / l; out.y = ny / l; out.z = nz / l; return out;
}
export function maskAt(x, z) {
  const i = clamp(Math.round(toGrid(x)), 0, RES - 1), j = clamp(Math.round(toGrid(z)), 0, RES - 1), k = idx(i, j) * 4, M = W.mask;
  return { rock: M[k] / 255, snow: M[k + 1] / 255, sand: M[k + 2] / 255, path: M[k + 3] / 255 };
}
export function regionAt(x, z) {
  let best = 0, bd = 1e9;
  for (const r of REGIONS) { if (r.id === 5) continue; const d = Math.hypot(x - r.x, z - r.z); if (d < bd) { bd = d; best = r.id; } }
  if (Math.hypot(x - PEAK.x, z - PEAK.z) < 120) best = 5;
  return best;
}

export function generate(progress = () => {}) {
  const H = new Float32Array(RES * RES);
  for (let j = 0; j < RES; j++) {
    const z = j * CELL - HALF;
    for (let i = 0; i < RES; i++) H[idx(i, j)] = rawHeight(i * CELL - HALF, z);
    if ((j & 63) === 0) progress(0.4 * j / RES);
  }
  W.h = H;
  layout();
  // apply flattening (weighted toward target heights)
  for (const f of W.flats) {
    const r2 = f.r + f.blend, i0 = Math.max(0, Math.floor(toGrid(f.x - r2))), i1 = Math.min(RES - 1, Math.ceil(toGrid(f.x + r2)));
    const j0 = Math.max(0, Math.floor(toGrid(f.z - r2))), j1 = Math.min(RES - 1, Math.ceil(toGrid(f.z + r2)));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = i * CELL - HALF, z = j * CELL - HALF, d = Math.hypot(x - f.x, z - f.z);
      const w = smooth(f.r + f.blend, f.r, d); if (w > 0) H[idx(i, j)] = lerp(H[idx(i, j)], f.y, w);
    }
  }
  progress(0.5);
  // masks
  const M = new Uint8Array(RES * RES * 4);
  const N = { x: 0, y: 0, z: 0 };
  for (let j = 0; j < RES; j++) {
    const z = j * CELL - HALF;
    for (let i = 0; i < RES; i++) {
      const x = i * CELL - HALF, h = H[idx(i, j)];
      normalAt(x, z, N);
      const slope = 1 - N.y;
      const reg = regionAt(x, z);
      let rock = smooth(0.17, 0.32, slope + 0.04 * n2(x / 8, z / 8));
      if (reg === 3) rock = Math.max(rock, smooth(0.10, 0.2, slope));
      const snowLine = reg === 4 ? 78 : 120;
      const snow = smooth(snowLine, snowLine + 18, h + 10 * n3(x / 40, z / 40)) * (1 - smooth(0.42, 0.6, slope));
      const sand = smooth(2.4, 0.6, h + n1(x / 6, z / 6) * 0.6);
      let path = 0;
      for (const rd of ROADS) path = Math.max(path, smooth(3.4, 1.4, distPoly(x, z, rd) + n4(x / 5, z / 5) * 0.8));
      const k = idx(i, j) * 4;
      M[k] = rock * 255; M[k + 1] = snow * 255; M[k + 2] = sand * 255; M[k + 3] = path * 255;
    }
    if ((j & 63) === 0) progress(0.5 + 0.3 * j / RES);
  }
  W.mask = M;
  progress(0.8);
}

// --- feature layout ---------------------------------------------------------------
function slopeRaw(x, z) { const e = 3; const a = rawHeight(x - e, z), b = rawHeight(x + e, z), c = rawHeight(x, z - e), d = rawHeight(x, z + e); return Math.hypot(a - b, c - d) / (2 * e); }

function layout() {
  const rnd = mulberry32(2026);
  const taken = [];
  const free = (x, z, r) => taken.every(t => Math.hypot(t.x - x, t.z - z) > t.r + r);
  const take = (x, z, r) => taken.push({ x, z, r });
  // village keep-out & sanctum
  take(VILLAGE.x, VILLAGE.z, 48); take(PEAK.x, PEAK.z, 30);
  const nearRoad = (x, z, d) => ROADS.some(rd => distPoly(x, z, rd) < d) || distPoly(x, z, RIVER) < d + 6;

  // Wardstones: near each region centre (not peak)
  for (const R of REGIONS) {
    if (R.id === 5) continue;
    let best = null;
    for (let t = 0; t < 400; t++) {
      const a = rnd() * Math.PI * 2, d = R.id === 0 ? 70 + rnd() * 20 : rnd() * 60;
      const x = R.x + Math.cos(a) * d, z = R.z + Math.sin(a) * d, h = rawHeight(x, z), s = slopeRaw(x, z);
      if (h < 4 || s > 0.5 || !free(x, z, 14) || nearRoad(x, z, 8)) continue;
      const score = -s * 40 - Math.abs(d - 30) * 0.05 + (R.id === 2 ? h * 0.2 : 0);
      if (!best || score > best.score) best = { x, z, score };
    }
    const y = rawHeight(best.x, best.z);
    W.wardstones.push({ region: R.id, x: best.x, z: best.z, y, yaw: rnd() * 6.28 });
    W.flats.push({ x: best.x, z: best.z, r: 11, blend: 10, y }); take(best.x, best.z, 20);
  }
  // Shrines: 9 per region (0..4)
  for (const R of REGIONS) {
    if (R.id === 5) continue;
    let placed = 0, tries = 0;
    const minR = R.id === 0 ? 55 : 30, maxR = R.id === 0 ? 175 : 165;
    while (placed < 9 && tries < 20000) {
      tries++;
      const a = rnd() * Math.PI * 2, d = minR + Math.sqrt(rnd()) * (maxR - minR);
      const x = R.x + Math.cos(a) * d, z = R.z + Math.sin(a) * d;
      if (Math.hypot(x, z) > 420 || regionAt(x, z) !== R.id) continue;
      const h = rawHeight(x, z), s = slopeRaw(x, z);
      const sl = tries < 12000 ? 0.22 : 0.45;
      if (h < 3 || s > sl || !free(x, z, 30 - (tries > 15000 ? 8 : 0)) || nearRoad(x, z, 7)) continue;
      W.shrines.push({ region: R.id, slot: placed, x, z, y: h, yaw: rnd() * 6.28 });
      W.flats.push({ x, z, r: 6.5, blend: 8, y: h }); take(x, z, 12);
      placed++;
    }
  }
  // Sanctum
  W.sanctum = { x: PEAK.x, z: PEAK.z, y: PEAK.top };
  W.flats.push({ x: PEAK.x, z: PEAK.z, r: 20, blend: 10, y: PEAK.top });
  // Towers: 2 per region on high ground
  for (const R of REGIONS) {
    if (R.id === 5) continue;
    for (let k = 0; k < 2; k++) {
      let best = null;
      for (let t = 0; t < 600; t++) {
        const a = rnd() * Math.PI * 2, d = 40 + rnd() * 140, x = R.x + Math.cos(a) * d, z = R.z + Math.sin(a) * d;
        if (regionAt(x, z) !== R.id || !free(x, z, 8)) continue;
        const h = rawHeight(x, z), s = slopeRaw(x, z); if (h < 5 || s > 0.35) continue;
        const sc = h - s * 30; if (!best || sc > best.sc) best = { x, z, sc, h };
      }
      if (!best) continue;
      W.towers.push({ region: R.id, x: best.x, z: best.z, y: best.h, height: 18 + rnd() * 14, yaw: rnd() * 6.28 });
      W.flats.push({ x: best.x, z: best.z, r: 4, blend: 5, y: best.h }); take(best.x, best.z, 9);
    }
  }
  // Village
  const vy = rawHeight(VILLAGE.x, VILLAGE.z);
  W.flats.push({ x: VILLAGE.x, z: VILLAGE.z, r: 44, blend: 26, y: vy });
  W.village = { x: VILLAGE.x, z: VILLAGE.z, y: vy };
  const houses = [];
  for (let k = 0; k < 11; k++) {
    const a = k / 11 * Math.PI * 2 + 0.3, d = 24 + (k % 2) * 9;
    const x = VILLAGE.x + Math.cos(a) * d, z = VILLAGE.z + Math.sin(a) * d;
    if (distPoly(x, z, ROADS[0]) < 6 || distPoly(x, z, ROADS[1]) < 6 || distPoly(x, z, ROADS[2]) < 6 || distPoly(x, z, ROADS[5]) < 6) continue;
    houses.push({ kind: 'house', v: k % 4, x, z, y: vy, yaw: Math.atan2(VILLAGE.x - x, VILLAGE.z - z) });
  }
  W.props.push(...houses);
  W.props.push({ kind: 'well', x: VILLAGE.x, z: VILLAGE.z, y: vy, yaw: 0 });
  for (let k = 0; k < 3; k++) { const a = 0.9 + k * 0.5; W.props.push({ kind: 'stall', x: VILLAGE.x + Math.cos(a) * 11, z: VILLAGE.z + Math.sin(a) * 11, y: vy, yaw: -a - Math.PI / 2 }); }
  for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; W.props.push({ kind: 'lamp', x: VILLAGE.x + Math.cos(a) * 16, z: VILLAGE.z + Math.sin(a) * 16, y: vy, yaw: a }); }
  W.props.push({ kind: 'campfire', x: VILLAGE.x - 8, z: VILLAGE.z + 6, y: vy, yaw: 0 });
  W.props.push({ kind: 'cart', x: VILLAGE.x + 7, z: VILLAGE.z - 9, y: vy, yaw: 0.7 });
  W.props.push({ kind: 'barrels', x: VILLAGE.x - 12, z: VILLAGE.z - 5, y: vy, yaw: 0.2 });
  // windmill on a rise
  { let best = null; for (let t = 0; t < 300; t++) { const a = rnd() * 6.28, d = 60 + rnd() * 40, x = VILLAGE.x + Math.cos(a) * d, z = VILLAGE.z + Math.sin(a) * d; if (!free(x, z, 8) || nearRoad(x, z, 6)) continue; const h = rawHeight(x, z); if (!best || h > best.h) best = { x, z, h }; }
    W.props.push({ kind: 'windmill', x: best.x, z: best.z, y: best.h, yaw: rnd() * 6 }); W.flats.push({ x: best.x, z: best.z, r: 5, blend: 6, y: best.h }); take(best.x, best.z, 9); }
  // pasture with fences + horses
  { const px = VILLAGE.x - 70, pz = VILLAGE.z + 40; W.pasture = { x: px, z: pz, r: 22 };
    for (let k = 0; k < 14; k++) { const a = k / 14 * 6.283, x = px + Math.cos(a) * 22, z = pz + Math.sin(a) * 22; if (k === 3) continue; W.props.push({ kind: 'fence', len: 9.6, x, z, y: rawHeight(x, z), yaw: -a }); }
    take(px, pz, 24); }
  // signposts at road forks
  W.props.push({ kind: 'sign', x: VILLAGE.x + 6, z: VILLAGE.z - 52, y: rawHeight(VILLAGE.x + 6, VILLAGE.z - 52), yaw: 0 });
  // Bridges where roads cross river
  for (const rd of ROADS) for (let i = 0; i < rd.length - 1; i++) for (let s = 0; s <= 1; s += 0.02) {
    const x = lerp(rd[i][0], rd[i + 1][0], s), z = lerp(rd[i][1], rd[i + 1][1], s);
    if (distPoly(x, z, RIVER) < 2) {
      const yaw = Math.atan2(rd[i + 1][0] - rd[i][0], rd[i + 1][1] - rd[i][1]);
      if (!W.props.some(p => p.kind === 'bridge' && Math.hypot(p.x - x, p.z - z) < 20)) W.props.push({ kind: 'bridge', len: 30, x, z, y: 0, yaw });
    }
  }
  // Ruins clusters (4 per region) and statues
  for (const R of REGIONS) {
    if (R.id === 5) continue;
    for (let k = 0; k < (R.id === 0 ? 3 : 5); k++) {
      let ok = null;
      for (let t = 0; t < 300 && !ok; t++) { const a = rnd() * 6.28, d = 20 + rnd() * 170, x = R.x + Math.cos(a) * d, z = R.z + Math.sin(a) * d; if (regionAt(x, z) !== R.id || !free(x, z, 14) || nearRoad(x, z, 6)) continue; const h = rawHeight(x, z); if (h < 3 || slopeRaw(x, z) > 0.25) continue; ok = { x, z, h }; }
      if (!ok) continue; take(ok.x, ok.z, 14); W.flats.push({ x: ok.x, z: ok.z, r: 9, blend: 8, y: ok.h });
      const yaw = rnd() * 6.28, cs = Math.cos(yaw), sn = Math.sin(yaw);
      const put = (kind, lx, lz, extra = {}) => W.props.push({ kind, x: ok.x + lx * cs + lz * sn, z: ok.z - lx * sn + lz * cs, y: ok.h, yaw: yaw + (extra.dy || 0), ...extra });
      const style = k % 3;
      if (style === 0) { put('ruinWall', 0, -5, { len: 10 }); put('ruinWall', -5, 0, { len: 8, dy: Math.PI / 2 }); put('column', 4, 3, { broken: true }); put('column', 6, -2, { broken: false }); put('arch', 0, 5); }
      else if (style === 1) { for (let c = 0; c < 6; c++) { const a = c / 6 * 6.28; put('column', Math.cos(a) * 7, Math.sin(a) * 7, { broken: c % 2 === 0 }); } put('statue', 0, 0); }
      else { put('ruinWall', 0, 0, { len: 12 }); put('stairs', 0, 3, { height: 4 }); put('ruinWall', 7, 4, { len: 6, dy: 1.2 }); put('chest', -3, 2); }
    }
  }
  // Motes: tower tops + local high points + islands
  for (const t of W.towers) W.motes.push({ x: t.x, z: t.z, y: t.y + t.height + 1.4, tower: true });
  for (let t = 0, n = 0; t < 30000 && n < 52; t++) {
    const x = (rnd() - 0.5) * 860, z = (rnd() - 0.5) * 860; if (Math.hypot(x, z) > 410) continue;
    const h = rawHeight(x, z); if (h < 2) continue;
    // local maximum test
    let isMax = true; for (let a = 0; a < 8 && isMax; a++) { const ax = x + Math.cos(a * 0.785) * 12, az = z + Math.sin(a * 0.785) * 12; if (rawHeight(ax, az) > h - 1.5) isMax = false; }
    if (!isMax || W.motes.some(m => Math.hypot(m.x - x, m.z - z) < 50)) continue;
    W.motes.push({ x, z, y: h + 1.6 }); n++;
  }
}

// --- collision -------------------------------------------------------------------
const GC = 16;
const key = (i, j) => i * 4096 + j;
export function addCollider(c) {
  W.colliders.push(c);
  const r = c.type === 'box' ? Math.hypot(c.hx, c.hz) : c.r;
  const i0 = Math.floor((c.x - r) / GC), i1 = Math.floor((c.x + r) / GC), j0 = Math.floor((c.z - r) / GC), j1 = Math.floor((c.z + r) / GC);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = key(i, j); let a = W.grid.get(k); if (!a) W.grid.set(k, a = []); a.push(c); }
}
const _q = new Set();
export function queryColliders(x, z, r, out = []) {
  out.length = 0; _q.clear();
  const i0 = Math.floor((x - r) / GC), i1 = Math.floor((x + r) / GC), j0 = Math.floor((z - r) / GC), j1 = Math.floor((z + r) / GC);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const a = W.grid.get(key(i, j)); if (a) for (const c of a) if (!_q.has(c) && !c.off) { _q.add(c); out.push(c); } }
  return out;
}
// Add colliders from a group's local list with transform
export function addLocalColliders(list, px, py, pz, yaw, scale = 1, tag) {
  if (!list) return [];
  const cs = Math.cos(yaw), sn = Math.sin(yaw), res = [];
  for (const L of list) {
    const lx = L.c[0] * scale, ly = L.c[1] * scale, lz = L.c[2] * scale;
    const x = px + lx * cs + lz * sn, z = pz - lx * sn + lz * cs, y = py + ly;
    let c;
    if (L.type === 'box') c = { type: 'box', x, y, z, hx: L.h[0] * scale, hy: L.h[1] * scale, hz: L.h[2] * scale, cs, sn, climb: !L.barrier && (L.climb !== false || L.h[1] * scale > 0.6), barrier: !!L.barrier, tag };
    else c = { type: 'cyl', x, y, z, r: L.r * scale, hh: L.hh * scale, climb: !!L.climb, tag };
    addCollider(c); res.push(c);
  }
  return res;
}

// --- baked world (fast load) -------------------------------------------------------
export function serialize() {
  const meta = { shrines: W.shrines, wardstones: W.wardstones, towers: W.towers, motes: W.motes, props: W.props, sanctum: W.sanctum, village: W.village, pasture: W.pasture };
  const buf = new Uint8Array(RES * RES * 4 + RES * RES * 4);
  buf.set(new Uint8Array(W.h.buffer), 0); buf.set(W.mask, RES * RES * 4);
  return { buf, meta };
}
export function loadBaked(arrayBuffer, meta) {
  W.h = new Float32Array(arrayBuffer.slice(0, RES * RES * 4));
  W.mask = new Uint8Array(arrayBuffer.slice(RES * RES * 4, RES * RES * 8));
  Object.assign(W, meta);
}
