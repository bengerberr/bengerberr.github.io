// Lumen Vale — main game: boot, world assembly, progression, UI.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as SU from 'three/addons/utils/SkeletonUtils.js';
import { W, REGIONS, PEAK, VILLAGE, heightAt, normalAt, maskAt, regionAt, addLocalColliders, addCollider, loadBaked, generate, WATER_Y, distPoly, RIVER } from './world.js';
import { buildTerrain, buildHeightTexture, buildColorTexture, setDetailTexture } from './terrain.js';
import { Environment, makeWater } from './env.js';
import { Grass, Forest, fallbackVariants } from './vegetation.js';
import { Player } from './player.js';
import { Input, OrbitCam } from './input.js';
import { Sound } from './audio.js';
import { PUZZLE_TYPES, TYPE_INFO, allocate, shrineName, WARD_REQ, LINES } from './story.js';
import { POSES } from './anim.js';

const $ = (id) => document.getElementById(id);
const lbar = $('lbar'), lmsg = $('lmsg');
const setLoad = (f, m) => { lbar.style.width = (f * 100).toFixed(0) + '%'; if (m) lmsg.textContent = m; };
const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

// ---------------------------------------------------------------- settings & save
const SAVE_KEY = 'lumenvale.save.v1', SET_KEY = 'lumenvale.settings.v1';
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } } };
const isTouch = matchMedia('(pointer:coarse)').matches;
const settings = Object.assign({ quality: isTouch ? 'balanced' : 'high', music: 0.7, sfx: 0.9, invertY: false, sens: 1 }, store.get(SET_KEY) || {});
let save = store.get(SAVE_KEY);
{ const qp = new URLSearchParams(location.search).get('q'); if (qp) settings.quality = qp; }
const freshSave = () => ({ v: 1, pos: null, yaw: Math.PI, t: 0.3, solved: {}, motes: [], chests: [], wards: [false, false, false, false, false], disc: [], seen: [], intro: false, elder: false, sanctumSeen: false, ending: false, playTime: 0, pin: null });

// ---------------------------------------------------------------- renderer
const canvas = $('c');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: settings.quality !== 'low', powerPreference: 'high-performance' }); }
catch (e) { lmsg.textContent = 'This browser could not start 3D graphics. Try opening the game in Safari or Chrome, or restart the browser.'; lbar.parentNode.style.display = 'none'; throw e; }
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const maxDPR = settings.quality === 'high' ? 2 : settings.quality === 'balanced' ? 1.5 : 1;
let dpr = Math.min(devicePixelRatio, maxDPR); renderer.setPixelRatio(dpr);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, 1, 0.12, 1800);
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < 1 ? 72 : 58; camera.updateProjectionMatrix(); $('rot').classList.toggle('on', true); }
addEventListener('resize', resize); resize();

// ---------------------------------------------------------------- boot
let G = null; // game state container
const modCache = {};
boot().catch(e => { console.error(e); lmsg.textContent = 'Something went wrong: ' + e.message; });

async function boot() {
  const loader = new GLTFLoader();
  const texLoader = new THREE.TextureLoader();
  setLoad(0.03, 'Gathering the world…');
  const progress = {}; let totalBytes = 0;
  const fetchBin = async (url, w) => {
    const res = await fetch(url); const len = +res.headers.get('content-length') || 0; const rd = res.body.getReader(); const parts = []; let got = 0;
    for (; ;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; progress[url] = got; const sum = Object.values(progress).reduce((a, b) => a + b, 0); setLoad(0.03 + 0.42 * Math.min(1, sum / 11.5e6), `Gathering the world… ${(sum / 1e6).toFixed(1)} MB`); }
    const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out.buffer;
  };
  // glTF JSON with an embedded base64 buffer -> in-memory GLB (avoids fetching data: URLs, which page policies may block)
  const toGLB = (ab) => {
    const j = JSON.parse(new TextDecoder().decode(ab)); const s = atob(j.buffers[0].uri.split(',')[1]); delete j.buffers[0].uri;
    const bin = new Uint8Array((s.length + 3) & ~3); for (let i = 0; i < s.length; i++) bin[i] = s.charCodeAt(i);
    let js = new TextEncoder().encode(JSON.stringify(j)); const jl = (js.length + 3) & ~3; const jp = new Uint8Array(jl).fill(0x20); jp.set(js);
    const out = new ArrayBuffer(12 + 8 + jl + 8 + bin.length), dv = new DataView(out), u = new Uint8Array(out);
    dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.byteLength, true);
    dv.setUint32(12, jl, true); dv.setUint32(16, 0x4E4F534A, true); u.set(jp, 20);
    dv.setUint32(20 + jl, bin.length, true); dv.setUint32(24 + jl, 0x004E4942, true); u.set(bin, 28 + jl);
    return out;
  };
  const parseGLB = (buf) => new Promise((res, rej) => loader.parse(toGLB(buf), './assets/', res, rej));
  const [avatarBuf, soldierBuf, horseBuf, parrotBuf, flamBuf, storkBuf, worldBuf, worldJson, detail, waterN, propsMod] = await Promise.all([
    fetchBin('assets/avatar.gltf.json'), fetchBin('assets/mocap.gltf.json'), fetchBin('assets/horse.gltf.json'), fetchBin('assets/parrot.gltf.json'), fetchBin('assets/flamingo.gltf.json'), fetchBin('assets/stork.gltf.json'),
    fetchBin('assets/worldh.json').then(b => { const s = atob(JSON.parse(new TextDecoder().decode(b)).b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; }), fetch('assets/world.json').then(r => r.json()),
    texLoader.loadAsync('assets/detail.jpg'), texLoader.loadAsync('assets/waternormals.jpg'),
    import('./props.js').catch(e => { console.warn('props missing', e); return {}; }),
    ...PUZZLE_TYPES.map(t => loadPuzzle(t).catch(e => console.warn('puzzle failed', t, e))),
  ]);
  setLoad(0.48, 'Raising the mountains…'); await nextFrame();
  loadBaked(worldBuf, worldJson);
  const [avatar, soldier, horse, parrot, flamingo, stork] = await Promise.all([avatarBuf, soldierBuf, horseBuf, parrotBuf, flamBuf, storkBuf].map(parseGLB));
  detail.wrapS = detail.wrapT = THREE.RepeatWrapping; detail.anisotropy = 4; setDetailTexture(detail);

  setLoad(0.55, 'Painting the land…'); await nextFrame();
  const env = new Environment(scene, renderer);
  if (settings.quality === 'low') { env.sun.shadow.mapSize.set(1024, 1024); }
  const terrain = buildTerrain(scene);
  const heightTex = buildHeightTexture(); const colorTex = buildColorTexture();
  const water = makeWater(waterN); water.userData.uniforms.uHeight.value = heightTex; scene.add(water);
  setLoad(0.66, 'Planting the forests…'); await nextFrame();
  const geo = (v) => v && v.geometry ? v.geometry : v;
  const variants = fallbackVariants();
  if (propsMod.treeVariants) {
    const tv = propsMod.treeVariants(); variants.trees = {}; for (const k in tv) variants.trees[k] = tv[k].map(geo);
    const rv = propsMod.rockVariants(); variants.rocks = rv.map(geo); variants.rockRadius = rv.map(r => r.radius || 1);
    variants.bushes = propsMod.bushVariants().map(geo);
  } else variants.rockRadius = variants.rocks.map(g => { g.computeBoundingSphere(); return g.boundingSphere.radius * 0.8; });
  const q = settings.quality === 'high' ? 'high' : settings.quality === 'balanced' ? 'high' : 'low';
  const forest = new Forest(scene, variants, settings.quality === 'low' ? 'low' : settings.quality === 'balanced' ? 'mid' : 'high');
  const grass = new Grass(scene, heightTex, colorTex.tex, settings.quality === 'low' ? 'low' : settings.quality === 'balanced' ? 'mid' : 'high');
  setLoad(0.78, 'Raising the old stones…'); await nextFrame();
  const builds = buildStructures(propsMod);
  setLoad(0.86, 'Waking the villagers…'); await nextFrame();
  const player = new Player(scene, avatar, soldier);
  player._maskFn = maskAt;
  const life = buildLife(avatar, player, { horse, parrot, flamingo, stork });
  const motes = buildMotes();
  const domes = buildDomes();
  const lio = buildLio();
  setLoad(0.95, 'Almost there…'); await nextFrame();

  const input = new Input(canvas, { stickBase: $('stickBase'), stickKnob: $('stickKnob'), btnJump: $('bJump'), btnSprint: $('bSprint'), btnAct: $('bAct') });
  const cam = new OrbitCam(camera);
  window.__lv = { sim(n, dt = 1 / 60, keys = []) { while (dlgQueue) nextLine(); simMode = true; const I = G.input; keys.forEach(k => I.keys.add(k)); for (let i = 0; i < n; i++) { if (keys.includes('Space') && i === 0) I.jumpPressed = true; tick(dt, false); } keys.forEach(k => I.keys.delete(k)); simMode = false; const P = G.player; return { p: P.pos.toArray().map(v => +v.toFixed(2)), s: P.state, sp: +P.speedH.toFixed(2), st: +P.stamina.toFixed(2), script: P.script && P.script.kind }; }, render() { G.cam.update(0.016, G.input, G.player, heightAt); updateScenery(0.016, camera.position); renderer.render(scene, camera); return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, progs: renderer.info.programs.length }; }, press(k) { if (k === 'Space') G.input.jumpPressed = true; if (k === 'KeyE') G.input.actionPressed = true; }, get G() { return G; }, shrines, wardstones, W, save: () => save, travel: (t) => travel(t), dialogueSkip: () => { while (dlgQueue) nextLine(); } };
  G = { env, terrain, water, grass, forest, builds, player, life, motes, domes, lio, input, cam, colorTex, heightTex, propsMod };
  if (!save) save = freshSave();
  // spawn
  const sp = save.pos || spawnPoint();
  player.spawn(sp[0], sp[1], sp[2], save.yaw ?? Math.PI);
  env.t = save.t ?? 0.3;
  cam.yaw = player.yaw + Math.PI;
  refreshWorldState(true);
  // warm up shaders
  renderer.compile(scene, camera);
  setLoad(1);
  $('load').classList.add('ready');
  if (save.intro) { $('btnGo').textContent = 'Continue'; $('btnNew').style.display = 'block'; }
  title = true;
  requestAnimationFrame(loop);
  const start = (fresh) => {
    Sound.init(); Sound.setMusic(settings.music); Sound.setSfx(settings.sfx);
    if (fresh) { save = freshSave(); const s = spawnPoint(); player.spawn(s[0], s[1], s[2], Math.PI); cam.yaw = 0; refreshWorldState(true); store.set(SAVE_KEY, save); }
    $('load').classList.add('gone'); title = false;
    $('hud').classList.add('on'); $('ctl').classList.add('on');
    if (!save.intro) setTimeout(() => dialogue(LINES.intro, () => { save.intro = true; persist(); toast('Head to the village and speak with the Elder'); }), 1400);
    else showRegion(regionAt(player.pos.x, player.pos.z), true);
    tryFullscreenLandscape();
  };
  $('btnGo').onclick = () => start(false);
  $('btnNew').onclick = () => { if ($('btnNew').dataset.sure) start(true); else { $('btnNew').dataset.sure = 1; $('btnNew').textContent = 'Tap again to erase your journey'; } };
}
function tryFullscreenLandscape() {
  try { const el = document.documentElement; const p = el.requestFullscreen && el.requestFullscreen({ navigationUI: 'hide' }); p && p.then(() => screen.orientation?.lock?.('landscape').catch(() => { })).catch(() => { }); } catch { }
}
function spawnPoint() { const x = VILLAGE.x + 6, z = VILLAGE.z + 70; return [x, heightAt(x, z), z]; }
function persist() { const p = G.player; save.pos = [p.lastSafe.x, p.lastSafe.y, p.lastSafe.z]; save.yaw = p.yaw; save.t = G.env.t; store.set(SAVE_KEY, save); }

// ---------------------------------------------------------------- structures
const shrines = [], wardstones = [], interactables = [], glowMats = [], crystals = [], ringsList = [], fires = [], farObjects = [];
let sanctum = null;
// Static meshes of every structure are merged into per-area batches (one draw call per material per 128 m cell).
const batches = new Map();
function place(group, x, y, z, yaw, s = 1, opts = {}) {
  group.position.set(x, y, z); group.rotation.y = yaw; group.scale.setScalar(s);
  scene.add(group); group.updateMatrixWorld(true);
  const keep = new Set(); const U = group.userData;
  const mark = (o) => { if (!o) return; if (Array.isArray(o)) return o.forEach(mark); if (o.isObject3D) o.traverse(c => keep.add(c)); };
  mark(U.glow); mark(U.crystal); mark(U.rings); mark(U.sails); mark(U.lid); mark(U.fire); mark(U.barrier); mark(U.pedestalGlows);
  const take = [];
  group.traverse(o => { if (o.isMesh && !keep.has(o) && !o.isSkinnedMesh && !o.isInstancedMesh) take.push(o); else if (o.isMesh) { o.castShadow = opts.shadow !== false; o.receiveShadow = true; } });
  const cell = Math.floor(x / 128) + ',' + Math.floor(z / 128) + (opts.always ? ':far' : '');
  for (const m of take) {
    const mats = Array.isArray(m.material) ? null : m.material; if (!mats) { m.castShadow = true; continue; }
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    const sig = Object.keys(g.attributes).sort().join('|');
    for (const k of Object.keys(g.morphAttributes)) delete g.morphAttributes[k];
    const key = cell + '#' + mats.uuid + '#' + sig;
    let b = batches.get(key); if (!b) batches.set(key, b = { mat: mats, geos: [], cell, far: !!opts.always, x: (Math.floor(x / 128) + 0.5) * 128, z: (Math.floor(z / 128) + 0.5) * 128 });
    b.geos.push(g); m.parent.remove(m);
  }
  const cols = addLocalColliders(group.userData.colliders, x, y, z, yaw, s, opts.tag);
  if (!opts.always) farObjects.push({ g: group, x, z, r: opts.viewR || 260 });
  return cols;
}
function flushBatches() {
  for (const b of batches.values()) {
    const geo = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos, false); if (!geo) continue;
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, b.mat); m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m);
    if (!b.far) farObjects.push({ g: m, x: b.x, z: b.z, r: 330 });
  }
  batches.clear();
}
function toWorld(group, local) { const v = new THREE.Vector3(local.x, local.y, local.z); return group.localToWorld(v); }
function fallbackBox(w, h, d, c) { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 })); m.position.y = h / 2; g.add(m); g.userData.colliders = [{ type: 'box', c: [0, h / 2, 0], h: [w / 2, h / 2, d / 2], climb: true }]; return g; }
function setGlow(group, v) { for (const m of group.userData.glow || []) { const mats = Array.isArray(m.material) ? m.material : [m.material]; for (const mt of mats) if ('emissiveIntensity' in mt) mt.emissiveIntensity = v; else if (mt.opacity !== undefined) mt.opacity = Math.min(1, v / 2); } }
function cloneGlowMats(group) { for (const m of group.userData.glow || []) m.material = Array.isArray(m.material) ? m.material.map(x => x.clone()) : m.material.clone(); }

function buildStructures(P) {
  const mk = (fn, ...a) => (P[fn] ? P[fn](...a) : fallbackBox(3, 3, 3, '#888'));
  // level allocation
  const typeLevels = {};
  for (const t of PUZZLE_TYPES) typeLevels[t] = null; // filled lazily from module
  // shrines
  for (const s of W.shrines) {
    const g = mk('makeShrine'); cloneGlowMats(g);
    place(g, s.x, s.y, s.z, s.yaw, 1, { tag: 'shrine' });
    const type = PUZZLE_TYPES[(s.slot + s.region * 2) % 9];
    const ip = g.userData.interact ? toWorld(g, g.userData.interact) : new THREE.Vector3(s.x, s.y + 0.8, s.z);
    const sh = { id: 'r' + s.region + 's' + s.slot, region: s.region, slot: s.slot, type, name: shrineName(s.region, s.slot), x: s.x, y: s.y, z: s.z, g, ip, cleared: false, beacon: makeBeacon(s.x, s.y, s.z) };
    shrines.push(sh); if (g.userData.crystal) crystals.push({ m: g.userData.crystal, base: g.userData.crystal.position.y, sh });
    interactables.push({ kind: 'shrine', ref: sh, p: ip, r: 3.2, label: 'Enter' });
  }
  // wardstones
  for (const w of W.wardstones) {
    const g = mk('makeWardstone'); cloneGlowMats(g);
    place(g, w.x, w.y, w.z, w.yaw, 1, { tag: 'ward', viewR: 700, always: true });
    const ip = g.userData.interact ? toWorld(g, g.userData.interact) : new THREE.Vector3(w.x, w.y + 1, w.z);
    const ws = { region: w.region, x: w.x, y: w.y, z: w.z, g, ip, lit: false };
    wardstones.push(ws); for (const r of g.userData.rings || []) ringsList.push({ m: r, ws, sp: 0.15 + Math.random() * 0.2 });
    interactables.push({ kind: 'ward', ref: ws, p: ip, r: 6, label: 'Touch' });
  }
  // sanctum
  { const s = W.sanctum, g = mk('makeSanctum'); cloneGlowMats(g);
    place(g, s.x, s.y, s.z, 0, 1, { tag: 'sanctum', always: true });
    sanctum = { g, pedestals: [] };
    const peds = g.userData.pedestals || [...Array(9)].map((_, i) => ({ x: Math.cos(i / 9 * 6.283) * 10, y: 0.5, z: Math.sin(i / 9 * 6.283) * 10 }));
    peds.forEach((pp, i) => {
      const wp = toWorld(g, pp); const type = PUZZLE_TYPES[i];
      const sh = { id: 'sanct' + i, region: 5, slot: i, type, name: 'Sanctum: ' + TYPE_INFO[type].short, x: wp.x, y: wp.y, z: wp.z, g: null, ip: wp, cleared: false, beacon: null };
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.35, 0), new THREE.MeshStandardMaterial({ color: '#cfe', emissive: '#52d6c4', emissiveIntensity: 0.2, roughness: 0.3 }));
      orb.position.copy(wp).y += 1.4; scene.add(orb); sh.orb = orb; crystals.push({ m: orb, base: orb.position.y, sh, world: true });
      shrines.push(sh); interactables.push({ kind: 'shrine', ref: sh, p: wp, r: 2.4, label: 'Begin trial' });
    });
  }
  // towers
  for (const t of W.towers) { const g = mk('makeTower', t.height); place(g, t.x, t.y, t.z, t.yaw, 1, { viewR: 600, always: true }); }
  // props
  for (const p of W.props) {
    let g = null, extra = {};
    switch (p.kind) {
      case 'house': g = mk('makeHouse', p.v); break;
      case 'well': g = mk('makeWell'); break;
      case 'stall': g = mk('makeMarketStall'); break;
      case 'lamp': g = mk('makeLampPost'); cloneGlowMats(g); break;
      case 'campfire': g = mk('makeCampfire'); interactables.push({ kind: 'fire', p: new THREE.Vector3(p.x, p.y, p.z), r: 3, label: 'Rest' }); break;
      case 'cart': g = mk('makeCart'); break;
      case 'barrels': g = mk('makeBarrelStack'); break;
      case 'windmill': g = mk('makeWindmill'); extra.viewR = 500; break;
      case 'fence': g = mk('makeFence', p.len); break;
      case 'sign': g = mk('makeSignpost'); interactables.push({ kind: 'sign', p: new THREE.Vector3(p.x, p.y + 1, p.z), r: 2.6, label: 'Read' }); break;
      case 'bridge': {
        const L = p.len, dx = Math.sin(p.yaw), dz = Math.cos(p.yaw);
        const y = Math.max(heightAt(p.x + dx * L / 2, p.z + dz * L / 2), heightAt(p.x - dx * L / 2, p.z - dz * L / 2), 1.2);
        g = mk('makeStoneBridge', L); p.y = y - 0.4; extra.yawAdd = -Math.PI / 2; break; }
      case 'ruinWall': g = mk('makeRuinWall', p.len); break;
      case 'column': g = mk('makeColumn', !!p.broken); break;
      case 'arch': g = mk('makeArch'); break;
      case 'statue': g = mk('makeStatue'); break;
      case 'stairs': g = mk('makeStairs', p.height || 4); break;
      case 'chest': { g = mk('makeChest'); const id = 'c' + Math.round(p.x) + '_' + Math.round(p.z); interactables.push({ kind: 'chest', id, g, p: new THREE.Vector3(p.x, p.y + 0.5, p.z), r: 2.2, label: 'Open' }); break; }
    }
    if (!g) continue;
    if (p.kind === 'lamp') glowMats.push(g);
    if (g.userData.fire) fires.push(g.userData.fire);
    if (g.userData.sails) fires.push({ rotor: g.userData.sails });
    place(g, p.x, p.y, p.z, p.yaw + (extra.yawAdd || 0), 1, extra);
  }
  flushBatches();
  return { shrines, wardstones };
}
function makeBeacon(x, y, z) {
  // tall soft light shaft over uncleared shrines (visible from afar like BotW's orange shrine glow)
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.6, 60, 12, 1, true), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uC: { value: new THREE.Color('#e7a040') }, uA: { value: 0.32 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'varying vec2 vUv; uniform vec3 uC; uniform float uA; void main(){ float a = pow(1.0-vUv.y, 2.2) * uA * (0.6+0.4*sin(vUv.x*6.283*3.0)); gl_FragColor=vec4(uC*a, a); }',
  }));
  m.position.set(x, y + 30, z); m.renderOrder = 5; scene.add(m); return m;
}

// ---------------------------------------------------------------- life: villagers, animals, Lio
const npcs = [], critters = [];
function buildLife(avatarGltf, player, models) {
  const outfits = [['#8a3b2e', '#3c3a33'], ['#6b7a3a', '#4a3b2b'], ['#7a5a8c', '#3b3247'], ['#b08a3c', '#523d28'], ['#3e6a5e', '#2c2a28'], ['#9b9488', '#3a3530']];
  const idle = player.R.clips.idle, walk = player.R.clips.walk;
  const elderPos = { x: VILLAGE.x - 3, z: VILLAGE.z - 4 };
  const spots = [elderPos, { x: VILLAGE.x + 9, z: VILLAGE.z + 7 }, { x: VILLAGE.x - 12, z: VILLAGE.z + 9 }, { x: VILLAGE.x + 14, z: VILLAGE.z - 10 }, { x: VILLAGE.x - 16, z: VILLAGE.z - 14 }, { x: VILLAGE.x + 3, z: VILLAGE.z + 16 }];
  spots.forEach((s, i) => {
    const g = SU.clone(player.avatar);
    g.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.castShadow = true; const n = o.name;
      if (n.includes('Outfit_Top')) o.material.color.set(outfits[i][0]);
      if (n.includes('Outfit_Bottom')) o.material.color.set(outfits[i][1]);
      if (n.includes('Headwear')) o.visible = i % 2 === 0;
      if (n.includes('Beard')) o.visible = i === 0 || i === 3;
      if (n.includes('Teeth') || n.includes('Eye')) { o.visible = false; o.castShadow = false; }
      if (i === 0 && (n.includes('Hair') || n.includes('Head'))) o.material.color.multiplyScalar(i === 0 ? 0.95 : 1);
    } });
    const root = new THREE.Group(); root.add(g); scene.add(root);
    const y = heightAt(s.x, s.z); root.position.set(s.x, y, s.z);
    root.rotation.y = Math.atan2(VILLAGE.x - s.x, VILLAGE.z - s.z);
    if (i === 0) root.scale.setScalar(0.96);
    const mixer = new THREE.AnimationMixer(g); const a = mixer.clipAction(idle); a.play(); a.time = Math.random() * idle.duration;
    const walker = i === 5 ? { a: mixer.clipAction(walk), ang: 0, r: 20 } : null;
    if (walker) { a.stop(); walker.a.play(); walker.a.timeScale = 0.75; }
    const npc = { root, mixer, i, name: i === 0 ? 'Elder Maren' : LINES.villagers[(i - 1) % 5][0], lines: i === 0 ? null : LINES.villagers[(i - 1) % 5][1], li: 0, walker };
    npcs.push(npc);
    interactables.push({ kind: 'npc', ref: npc, p: root.position, r: 2.6, label: 'Talk' });
    addCollider({ type: 'cyl', x: s.x, y: y + 0.9, z: s.z, r: 0.35, hh: 0.9, npc: true });
  });
  // horses in the pasture
  const P = W.pasture;
  if (P && models.horse) for (let k = 0; k < 3; k++) {
    const h = SU.clone(models.horse.scene); h.scale.setScalar(0.0105); h.traverse(o => { if (o.isMesh) { o.castShadow = true; o.material = o.material.clone(); o.material.color.set(['#6b4a32', '#d8cbb2', '#3b2a20'][k]); o.material.roughness = 0.8; } });
    scene.add(h); const m = new THREE.AnimationMixer(h); const a = m.clipAction(models.horse.animations[0]); a.play(); a.timeScale = 0.35;
    critters.push({ kind: 'horse', o: h, m, ang: k * 2.1, r: 8 + k * 4, sp: 0.09 + k * 0.02, cx: P.x, cz: P.z });
  }
  // birds
  const birdSets = [[models.parrot, 4, VILLAGE.x, VILLAGE.z, 26, 0.012], [models.stork, 5, REGIONS[1].x, REGIONS[1].z, 48, 0.02], [models.flamingo, 5, REGIONS[2].x, REGIONS[2].z, 60, 0.02], [models.stork, 3, REGIONS[4].x, REGIONS[4].z, 70, 0.02]];
  for (const [mdl, n, cx, cz, alt, sc] of birdSets) if (mdl) for (let k = 0; k < n; k++) {
    const b = SU.clone(mdl.scene); b.scale.setScalar(sc); b.traverse(o => { if (o.isMesh) o.castShadow = false; }); scene.add(b);
    const m = new THREE.AnimationMixer(b); const a = m.clipAction(mdl.animations[0]); a.play(); a.time = Math.random(); a.timeScale = 0.9 + Math.random() * 0.3;
    critters.push({ kind: 'bird', o: b, m, ang: Math.random() * 6.28, r: 30 + Math.random() * 50, sp: (0.1 + Math.random() * 0.1) * (k % 2 ? 1 : -1), cx, cz, alt: alt + Math.random() * 20 });
  }
  return { npcs, critters };
}
function buildLio() {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), new THREE.MeshBasicMaterial({ color: '#fff6d8' }));
  g.add(core);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#ffd27a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.setScalar(0.9); g.add(halo);
  scene.add(g); return { g, halo, t: 0, pos: new THREE.Vector3() };
}
let _glowTex = null;
function glowTexture() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64); _glowTex = new THREE.CanvasTexture(c); _glowTex.colorSpace = THREE.SRGBColorSpace; return _glowTex;
}
function buildMotes() {
  const list = [];
  W.motes.forEach((m, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#ffe08a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.scale.setScalar(1.4); s.position.set(m.x, m.y, m.z); scene.add(s);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), new THREE.MeshBasicMaterial({ color: '#fff3c8' })); core.position.copy(s.position); scene.add(core);
    list.push({ id: i, s, core, base: m.y });
  });
  return list;
}
function buildDomes() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uA: { value: 1 } },
    vertexShader: 'varying vec3 vW; varying vec3 vN; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: `varying vec3 vW; varying vec3 vN; uniform float uTime; uniform float uA;
      float h(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
      float n3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
      void main(){ vec3 V=normalize(cameraPosition-vW); float fr=pow(1.0-abs(dot(V,vN)),2.0);
        float n=n3(vW*0.04+vec3(0.0,uTime*0.05,uTime*0.03))*0.6+n3(vW*0.11-vec3(uTime*0.07,0.0,0.0))*0.4;
        float a=(0.18+fr*0.55)*(0.55+0.7*n)*uA; vec3 c=mix(vec3(0.42,0.38,0.5),vec3(0.62,0.58,0.68),n);
        gl_FragColor=vec4(c,a); }`,
  });
  const list = [];
  for (const R of REGIONS) {
    if (!R.dome) continue;
    const m = new THREE.Mesh(new THREE.SphereGeometry(R.dome, 48, 24), mat.clone());
    m.position.set(R.x, -R.dome * 0.25, R.z); m.renderOrder = 8; scene.add(m);
    list.push({ region: R.id, m, r: R.dome, a: 1 });
  }
  // Sanctum barrier
  const s = new THREE.Mesh(new THREE.SphereGeometry(26, 40, 20), mat.clone()); s.position.set(PEAK.x, PEAK.top - 6, PEAK.z); s.renderOrder = 8; scene.add(s);
  list.push({ region: 5, m: s, r: 26, a: 1, sanctum: true });
  return list;
}

// ---------------------------------------------------------------- progression helpers
async function loadPuzzle(type) { if (!modCache[type]) modCache[type] = (await import(`../puzzles/${type}.js`)).default; return modCache[type]; }
const LEVEL_COUNTS = { chess: 24, queens: 18, horse: 20, sokoban: 18, crillion: 16, slider: 22, nonogram: 18, pipes: 18, lights: 16 };
function shrineRange(sh) { const n = (modCache[sh.type]?.levels.length) || LEVEL_COUNTS[sh.type]; return allocate(sh.type, n)[sh.region]; }
function solvedStars(type, i) { return (save.solved[type] || {})[i] || 0; }
function shrineCleared(sh) { const [a, b] = shrineRange(sh); for (let i = a; i < b; i++) if (!solvedStars(sh.type, i)) return false; return true; }
function regionCleared(r) { return shrines.filter(s => s.region === r && shrineCleared(s)).length; }
function regionUnlocked(r) { if (r === 0) return true; if (r === 5) return save.wards.every(Boolean); return !!save.wards[r - 1]; }

function refreshWorldState(instant) {
  for (const sh of shrines) {
    sh.cleared = shrineCleared(sh);
    if (sh.g) setGlow(sh.g, sh.cleared ? 2.2 : 0.35);
    if (sh.beacon) sh.beacon.visible = !sh.cleared && regionUnlocked(sh.region);
    if (sh.orb) sh.orb.material.emissiveIntensity = sh.cleared ? 2.5 : 0.3;
  }
  wardstones.forEach((w, i) => { w.lit = !!save.wards[i]; setGlow(w.g, w.lit ? 2.6 : 0.15); });
  for (const d of G.domes) d.target = regionUnlocked(d.region) ? 0 : 1;
  if (instant) for (const d of G.domes) { d.a = d.target; d.m.visible = d.a > 0.01; }
  if (sanctum) setGlow(sanctum.g, save.wards.every(Boolean) ? 2 : 0.2);
  // stamina from motes: +0.2 per 6 motes
  const found = save.motes.length + save.chests.length;
  G.player.maxStamina = 1 + Math.floor(found / 6) * 0.2;
  for (const m of G.motes) { const got = save.motes.includes(m.id); m.s.visible = m.core.visible = !got; }
  for (const it of interactables) if (it.kind === 'chest' && save.chests.includes(it.id)) it.opened = true;
  $('hMotes').textContent = found; $('hShrines').textContent = shrines.filter(s => s.cleared).length + ' / ' + shrines.length;
}

// ---------------------------------------------------------------- UI: toast, region card, dialogue
let toastT = 0;
function toast(t, dur = 3) { $('toast').textContent = t; $('toast').classList.add('on'); toastT = dur; }
let regionShown = -1, regionCardT = 0;
function showRegion(r, force) {
  if (r === regionShown && !force) return; regionShown = r; const R = REGIONS[r];
  $('hRegion').textContent = R.name;
  if (!save.seen.includes(r) || force) {
    $('rA').textContent = R.name; $('rB').textContent = R.sub; $('region').classList.add('on'); regionCardT = 4;
    if (!save.seen.includes(r)) { save.seen.push(r); Sound.sfx('discover'); persist(); }
  }
}
let dlgQueue = null, dlgDone = null;
function dialogue(lines, done) {
  dlgQueue = lines.slice(); dlgDone = done; G.input.reset(); G.input.enabled = false; nextLine();
}
function nextLine() {
  if (!dlgQueue || !dlgQueue.length) { $('dlg').classList.remove('on'); G.input.enabled = true; const d = dlgDone; dlgQueue = null; dlgDone = null; d && d(); return; }
  const [n, t] = dlgQueue.shift(); $('dlgN').textContent = n; $('dlgT').textContent = t; $('dlg').classList.add('on'); Sound.sfx('ui');
}
$('dlg').addEventListener('pointerdown', (e) => { e.stopPropagation(); nextLine(); });
addEventListener('keydown', (e) => { if (dlgQueue && (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE')) { e.preventDefault(); nextLine(); } });

// ---------------------------------------------------------------- shrine & puzzle flow
let curShrine = null, curPuzzle = null, curLevel = 0;
async function openShrine(sh) {
  if (!regionUnlocked(sh.region)) return;
  G.input.reset(); G.input.enabled = false; Sound.sfx('shrineEnter'); Sound.music('shrine');
  curShrine = sh; const mod = await loadPuzzle(sh.type).catch(() => null);
  if (!mod) { toast('This shrine is sealed (failed to load).'); closeShrine(); return; }
  renderShrineCard();
  $('ovShrine').classList.add('on');
}
function renderShrineCard() {
  const sh = curShrine, mod = modCache[sh.type], [a, b] = shrineRange(sh);
  let firstOpen = -1; const cells = [];
  for (let i = a; i < b; i++) {
    const st = solvedStars(sh.type, i); const unlocked = i === a || solvedStars(sh.type, i - 1) || st;
    if (!st && unlocked && firstOpen < 0) firstOpen = i;
    cells.push(`<button data-l="${i}" class="${st ? 'done' : ''} ${i === firstOpen ? 'cur' : ''}" ${unlocked ? '' : 'disabled'}>${i - a + 1}<small>${st ? '★'.repeat(st) : unlocked ? 'new' : 'locked'}</small></button>`);
  }
  const total = [...Array(b - a)].reduce((s, _, k) => s + solvedStars(sh.type, a + k), 0);
  $('shrineCard').innerHTML = `<div class="sub">${REGIONS[sh.region].name}</div><h2>${esc(sh.name)}</h2>
    <div class="sub" style="margin-top:6px">${esc(TYPE_INFO[sh.type].name)} · ${b - a} trials · <span class="stars">${total}★</span></div>
    <p style="margin:12px 0 0;font-size:15px">${esc(mod.blurb || '')}</p>
    <div class="lv">${cells.join('')}</div>
    <div class="row"><button class="pill pri" id="shGo">${firstOpen >= 0 ? (firstOpen === a ? 'Begin' : 'Continue') : 'Replay'}</button><button class="pill" id="shLeave">Leave shrine</button></div>`;
  $('shGo').onclick = () => startLevel(firstOpen >= 0 ? firstOpen : a);
  $('shLeave').onclick = closeShrine;
  for (const btn of $('shrineCard').querySelectorAll('.lv button')) btn.onclick = () => startLevel(+btn.dataset.l);
}
function closeShrine() {
  $('ovShrine').classList.remove('on'); $('ovWin').classList.remove('on'); $('pz').classList.remove('on');
  if (curPuzzle) { try { curPuzzle.destroy(); } catch { } curPuzzle = null; }
  curShrine = null; G.input.enabled = true; G.input.reset(); Sound.music(G.env.isNight ? 'night' : 'field');
}
function startLevel(i) {
  const sh = curShrine, mod = modCache[sh.type], [a, b] = shrineRange(sh);
  curLevel = i; $('ovShrine').classList.remove('on'); $('ovWin').classList.remove('on');
  $('pz').classList.add('on'); Sound.music('puzzle');
  $('pzT').textContent = sh.name; $('pzN').textContent = `Trial ${i - a + 1} of ${b - a}`;
  const root = $('pzRoot'); if (curPuzzle) { try { curPuzzle.destroy(); } catch { } } root.innerHTML = '';
  let solvedOnce = false;
  const api = {
    solve: (r = {}) => { if (solvedOnce) return; solvedOnce = true; onSolved(sh, i, Math.max(1, Math.min(3, r.stars || 1))); },
    sfx: (n) => Sound.sfx(n), toast: (t) => { const el = $('pzToast'); el.textContent = t; el.classList.add('on'); clearTimeout(api._t); api._t = setTimeout(() => el.classList.remove('on'), 1800); },
    exit: () => backToShrine(),
  };
  try { curPuzzle = mod.mount(root, i, api); } catch (e) { console.error(e); api.toast('This trial is broken: ' + e.message); }
}
function backToShrine() { if (curPuzzle) { try { curPuzzle.destroy(); } catch { } curPuzzle = null; } $('pz').classList.remove('on'); $('ovWin').classList.remove('on'); renderShrineCard(); $('ovShrine').classList.add('on'); Sound.music('shrine'); }
$('pzBack').onclick = backToShrine;
$('pzHelp').onclick = () => { const m = modCache[curShrine?.type]; if (m) { const el = $('pzToast'); el.textContent = m.blurb; el.classList.add('on'); setTimeout(() => el.classList.remove('on'), 5000); } };
function onSolved(sh, i, stars) {
  const prev = solvedStars(sh.type, i);
  (save.solved[sh.type] = save.solved[sh.type] || {})[i] = Math.max(prev, stars);
  const wasCleared = sh.cleared; refreshWorldState(); persist();
  Sound.sfx('win');
  const [a, b] = shrineRange(sh); const nowCleared = sh.cleared && !wasCleared;
  setTimeout(() => {
    $('winCard').innerHTML = `<div class="sub">${esc(sh.name)}</div><h2 style="margin-top:4px">${nowCleared ? 'Shrine cleared' : 'Trial complete'}</h2>
      <div class="stars" style="font-size:40px;margin:8px 0">${'★'.repeat(stars)}<span style="opacity:.25">${'★'.repeat(3 - stars)}</span></div>
      <div class="sub">${nowCleared ? clearMsg(sh) : stars < 3 ? 'Replay any time for a better score.' : 'A flawless solution.'}</div>
      <div class="row" style="justify-content:center">${i + 1 < b ? '<button class="pill pri" id="wNext">Next trial</button>' : ''}<button class="pill" id="wBack">${i + 1 < b ? 'Shrine' : 'Leave shrine'}</button></div>`;
    $('ovWin').classList.add('on');
    const nx = $('wNext'); if (nx) nx.onclick = () => startLevel(i + 1);
    $('wBack').onclick = () => { if (i + 1 < b) backToShrine(); else closeShrine(); };
  }, 900);
  if (nowCleared) { Sound.sfx('chest'); }
}
function clearMsg(sh) {
  if (sh.region === 5) { const n = shrines.filter(s => s.region === 5 && s.cleared).length; return n >= 9 ? 'The First Light stirs…' : `${n} of 9 Sanctum pedestals lit.`; }
  const n = regionCleared(sh.region); const R = REGIONS[sh.region];
  if (n >= WARD_REQ && !save.wards[sh.region]) return `${n} of 9 shrines in ${R.name}. The Wardstone is ready to wake!`;
  return `${n} of 9 shrines in ${R.name} cleared.`;
}
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ---------------------------------------------------------------- wardstone awakening
let cine = null;
function touchWardstone(ws) {
  const r = ws.region;
  if (save.wards[r]) { dialogue([['Lio', `The ${REGIONS[r].name} Wardstone hums with light. ${regionCleared(r)} of 9 shrines here are cleared.`]]); return; }
  const n = regionCleared(r);
  if (n < WARD_REQ) { dialogue([['Lio', `The stone is cold. It needs ${WARD_REQ - n} more shrine${WARD_REQ - n === 1 ? '' : 's'} in ${REGIONS[r].name} before it remembers its light. (${n} of ${WARD_REQ})`]]); return; }
  // awaken!
  save.wards[r] = true; persist();
  G.input.reset(); G.input.enabled = false; Sound.sfx('wardstone');
  cine = { t: 0, ws, dur: 5.5, dist: G.cam.targetDist, pitch: G.cam.pitch };
  G.cam.focus = new THREE.Vector3(ws.x, ws.y + 9, ws.z); G.cam.targetDist = 16; G.cam.pitch = 0.32;
  G.cam.yaw = Math.atan2(G.player.pos.x - ws.x, G.player.pos.z - ws.z);
}
function finishCine() {
  const r = cine.ws.region; G.cam.targetDist = cine.dist; cine = null; G.cam.focus = null; refreshWorldState();
  dialogue(LINES.ward[r], () => { if (r === 4) toast('The Sanctum on Lumen Peak is open'); else toast(`${REGIONS[r + 1].name} is now open`); });
}

// ---------------------------------------------------------------- interaction
let curInteract = null;
function findInteract(p) {
  let best = null, bd = 1e9;
  for (const it of interactables) {
    if (it.opened) continue;
    const d = Math.hypot(it.p.x - p.x, it.p.z - p.z); if (d > it.r || Math.abs(it.p.y - p.y) > 3.5) continue;
    if (d < bd) { bd = d; best = it; }
  }
  return best;
}
function doInteract(it) {
  const p = G.player; Sound.sfx('ui');
  switch (it.kind) {
    case 'shrine': if (!regionUnlocked(it.ref.region)) return toast('The Hush still seals this shrine'); openShrine(it.ref); break;
    case 'ward': touchWardstone(it.ref); break;
    case 'npc': {
      const n = it.ref; n.root.rotation.y = Math.atan2(p.pos.x - n.root.position.x, p.pos.z - n.root.position.z);
      if (n.i === 0) { if (!save.elder) dialogue(LINES.elder, () => { save.elder = true; persist(); }); else dialogue([['Elder Maren', elderHint()]]); }
      else { dialogue([[n.name, n.lines[n.li % n.lines.length]]]); n.li++; }
      break; }
    case 'fire': dialogue([['', G.env.isNight ? 'You rest by the fire until morning…' : 'You rest by the fire until nightfall…']], () => { G.env.t = G.env.isNight ? 0.27 : 0.76; toast('Time passes'); }); break;
    case 'sign': dialogue([['Signpost', 'West: Elderwood. East: Mirrormere. North: Lumen Peak. South: the shore.']]); break;
    case 'chest': {
      it.opened = true; save.chests.push(it.id); Sound.sfx('chest'); refreshWorldState(); persist();
      if (it.g.userData.lid) it.g.userData.lid.rotation.x = -1.6;
      toast('Found a mote of light! ' + moteMsg()); break; }
  }
}
function elderHint() {
  const r = save.wards.indexOf(false);
  if (r < 0) return 'Every Wardstone shines. Go, the Sanctum on the Peak awaits you.';
  const n = regionCleared(r);
  return `The ${REGIONS[r].name} Wardstone sleeps still. ${n} of its shrines are cleared; it needs ${WARD_REQ}. Look for the golden glow rising over the trees.`;
}
function moteMsg() { const n = save.motes.length + save.chests.length; const left = 6 - (n % 6); return left === 6 ? 'Your stamina grows!' : `${left} more for stamina.`; }

// ---------------------------------------------------------------- menu / map / journal / settings
const menuEl = $('menu');
$('menuBtn').onclick = () => openMenu('map');
$('menuX').onclick = closeMenu;
for (const b of menuEl.querySelectorAll('nav button[data-tab]')) b.onclick = () => openMenu(b.dataset.tab);
addEventListener('keydown', (e) => { if (e.code === 'KeyM' && !title) menuEl.classList.contains('on') ? closeMenu() : openMenu('map'); if (e.code === 'Escape') { if (menuEl.classList.contains('on')) closeMenu(); else if ($('pz').classList.contains('on')) backToShrine(); else if ($('ovShrine').classList.contains('on')) closeShrine(); } });
let mapView = null;
function openMenu(tab) {
  G.input.reset(); G.input.enabled = false; menuEl.classList.add('on'); Sound.sfx('open');
  for (const b of menuEl.querySelectorAll('nav button[data-tab]')) b.classList.toggle('on', b.dataset.tab === tab);
  for (const s of menuEl.querySelectorAll('section')) s.classList.toggle('on', s.dataset.tab === tab);
  if (tab === 'map') drawMap(); if (tab === 'journal') drawJournal(); if (tab === 'settings') drawSettings();
}
function closeMenu() { menuEl.classList.remove('on'); G.input.enabled = !dlgQueue && !curShrine; Sound.sfx('close'); }
let mapBase = null;
function mapBaseImage() {
  if (mapBase) return mapBase;
  const { data, R } = G.colorTex, c = document.createElement('canvas'); c.width = c.height = R; const x = c.getContext('2d'); const im = x.createImageData(R, R);
  for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
    const k = (j * R + i) * 4, wx = i * 4 - 512, wz = j * 4 - 512, h = heightAt(wx, wz);
    const sh = THREE.MathUtils.clamp(1 + (heightAt(wx - 4, wz - 4) - h) * 0.09, 0.55, 1.35);
    let r = data[k], g = data[k + 1], b = data[k + 2];
    if (h < WATER_Y) { const d = Math.min(1, -h / 8); r = 70 - d * 30; g = 130 - d * 40; b = 150 - d * 20; }
    im.data[k] = r * sh; im.data[k + 1] = g * sh; im.data[k + 2] = b * sh; im.data[k + 3] = 255;
  }
  x.putImageData(im, 0, 0); mapBase = c; return c;
}
function drawMap() {
  const c = $('mapC'), dpr2 = Math.min(2, devicePixelRatio); const w = c.clientWidth, h = c.clientHeight; c.width = w * dpr2; c.height = h * dpr2;
  const x = c.getContext('2d'); x.setTransform(dpr2, 0, 0, dpr2, 0, 0);
  if (!mapView) mapView = { cx: G.player.pos.x, cz: G.player.pos.z, s: Math.min(w, h) / 520 };
  const V = mapView, toS = (wx, wz) => [w / 2 + (wx - V.cx) * V.s, h / 2 + (wz - V.cz) * V.s];
  x.fillStyle = '#1c4a58'; x.fillRect(0, 0, w, h);
  const [ox, oy] = toS(-512, -512); x.imageSmoothingEnabled = true; x.drawImage(mapBaseImage(), ox, oy, 1024 * V.s, 1024 * V.s);
  // hush domes
  for (const d of G.domes) if (d.target > 0.5 && !d.sanctum) { const [sx, sy] = toS(d.m.position.x, d.m.position.z); x.fillStyle = 'rgba(70,64,84,.55)'; x.beginPath(); x.arc(sx, sy, d.r * 0.97 * V.s, 0, 7); x.fill(); }
  x.font = '600 12px Nunito, sans-serif'; x.textAlign = 'center';
  mapHits = [];
  for (const R of REGIONS) { const [sx, sy] = toS(R.x, R.z + (R.id === 0 ? -30 : 0)); x.fillStyle = 'rgba(255,248,228,.85)'; x.font = '700 14px Cinzel, serif'; x.fillText(R.name, sx, sy - 26); }
  x.font = '600 11px Nunito, sans-serif';
  for (const sh of shrines) {
    const known = save.disc.includes(sh.id) || sh.region === 5; if (!known) continue;
    const [sx, sy] = toS(sh.x, sh.z); x.save(); x.translate(sx, sy); x.rotate(Math.PI / 4);
    x.fillStyle = sh.cleared ? '#52d6c4' : '#e7b24c'; x.strokeStyle = '#0008'; x.lineWidth = 2; x.fillRect(-5, -5, 10, 10); x.strokeRect(-5, -5, 10, 10); x.restore();
    mapHits.push({ x: sx, y: sy, kind: 'shrine', ref: sh });
  }
  wardstones.forEach(ws => { const [sx, sy] = toS(ws.x, ws.z); x.fillStyle = ws.lit ? '#52d6c4' : '#d8d0b8'; x.beginPath(); x.moveTo(sx, sy - 10); x.lineTo(sx + 6, sy - 3); x.lineTo(sx + 4, sy + 7); x.lineTo(sx - 4, sy + 7); x.lineTo(sx - 6, sy - 3); x.closePath(); x.fill(); x.strokeStyle = '#000a'; x.stroke(); mapHits.push({ x: sx, y: sy, kind: 'ward', ref: ws }); });
  { const [sx, sy] = toS(VILLAGE.x, VILLAGE.z); x.fillStyle = '#fff'; x.fillRect(sx - 4, sy - 4, 8, 8); x.fillText('Dawnmeadow Village', sx, sy + 18); mapHits.push({ x: sx, y: sy, kind: 'village' }); }
  if (save.pin) { const [sx, sy] = toS(save.pin[0], save.pin[1]); x.fillStyle = '#e0604a'; x.beginPath(); x.arc(sx, sy - 8, 6, 0, 7); x.fill(); x.fillRect(sx - 1, sy - 8, 2, 9); }
  // player arrow
  { const [sx, sy] = toS(G.player.pos.x, G.player.pos.z); x.save(); x.translate(sx, sy); x.rotate(-G.player.yaw + Math.PI); x.fillStyle = '#fff'; x.strokeStyle = '#000'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, -9); x.lineTo(7, 7); x.lineTo(0, 3); x.lineTo(-7, 7); x.closePath(); x.stroke(); x.fill(); x.restore(); }
  // side panel
  const side = $('mapSide');
  side.innerHTML = `<div style="color:var(--dim);font-size:12px">Drag to pan, pinch or scroll to zoom. Tap a discovered shrine to travel there or place a pin.</div>` +
    REGIONS.map(R => { const n = shrines.filter(s => s.region === R.id && s.cleared).length, tot = R.id === 5 ? 9 : 9; return `<div class="reg"><b>${R.name}</b> <span style="color:var(--dim)">${n}/${tot}</span>${R.id < 5 ? (save.wards[R.id] ? ' <span style="color:var(--teal)">· Wardstone lit</span>' : '') : ''}<div class="bars">${[...Array(tot)].map((_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div></div>`; }).join('');
}
let mapHits = [];
{
  const c = $('mapC'); const pts = new Map(); let moved = 0, pinchD = 0;
  c.addEventListener('pointerdown', e => { pts.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; c.setPointerCapture(e.pointerId); });
  c.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId) || !mapView) return; const [px, py] = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) { mapView.cx -= (e.clientX - px) / mapView.s; mapView.cz -= (e.clientY - py) / mapView.s; moved += Math.abs(e.clientX - px) + Math.abs(e.clientY - py); }
    else { const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinchD) mapView.s = THREE.MathUtils.clamp(mapView.s * d / pinchD, 0.3, 6); pinchD = d; moved = 99; }
    drawMap();
  });
  const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinchD = 0; if (moved < 8 && e.type === 'pointerup') mapTap(e); };
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  c.addEventListener('wheel', e => { if (!mapView) return; mapView.s = THREE.MathUtils.clamp(mapView.s * (e.deltaY > 0 ? 0.88 : 1.14), 0.3, 6); drawMap(); }, { passive: true });
}
function mapTap(e) {
  const c = $('mapC'), r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  let best = null, bd = 22; for (const h of mapHits) { const d = Math.hypot(h.x - x, h.y - y); if (d < bd) { bd = d; best = h; } }
  if (!best) { // place pin
    const V = mapView, w = c.clientWidth, h = c.clientHeight; save.pin = [V.cx + (x - w / 2) / V.s, V.cz + (y - h / 2) / V.s]; persist(); drawMap(); return; }
  let target = null, label = '';
  if (best.kind === 'shrine') { target = best.ref; label = best.ref.name + (best.ref.cleared ? ' (cleared)' : ''); }
  if (best.kind === 'ward') { target = best.ref; label = REGIONS[best.ref.region].name + ' Wardstone'; }
  if (best.kind === 'village') { target = { x: VILLAGE.x + 6, z: VILLAGE.z + 22, y: heightAt(VILLAGE.x + 6, VILLAGE.z + 22) }; label = 'Dawnmeadow Village'; }
  const side = $('mapSide');
  side.insertAdjacentHTML('afterbegin', `<div class="reg" style="border:0"><b>${esc(label)}</b><div class="row" style="margin-top:8px"><button class="pill pri" id="tvl">Travel here</button></div></div>`);
  if (isTouch && innerWidth < 640) { if (confirmTravel(label)) travel(target); return; }
  $('tvl').onclick = () => travel(target);
}
function confirmTravel(label) { return true; }
function travel(t) {
  closeMenu(); const ang = Math.random() * 6.28; const x = t.x + Math.cos(ang) * 6, z = t.z + Math.sin(ang) * 6;
  fade(() => { G.player.spawn(x, Math.max(heightAt(x, z), t.y || 0) + 0.3, z, Math.atan2(t.x - x, t.z - z)); G.cam.yaw = G.player.yaw + Math.PI; G.cam.target = null; persist(); });
}
function fade(mid) { const f = $('load'); f.classList.remove('gone', 'ready'); f.style.opacity = 1; f.querySelector('.t').style.display = 'none'; f.querySelector('.s').style.display = 'none'; $('lbar').parentNode.style.display = 'none'; lmsg.textContent = '';
  setTimeout(() => { mid(); setTimeout(() => { f.classList.add('gone'); }, 350); }, 450); }
function drawJournal() {
  const typeRows = PUZZLE_TYPES.map(t => { const n = (modCache[t]?.levels.length) || LEVEL_COUNTS[t]; let s = 0, d = 0; for (let i = 0; i < n; i++) { const v = solvedStars(t, i); if (v) { d++; s += v; } } return `<div class="set"><label><b class="h">${TYPE_INFO[t].name}</b><br><span style="color:var(--dim);font-size:13px">${d} of ${n} trials · ${s}★</span></label><div class="bars" style="width:40%">${[...Array(n)].map((_, i) => `<i class="${solvedStars(t, i) ? 'on' : ''}"></i>`).join('')}</div></div>`; }).join('');
  const story = [];
  if (save.intro) story.push(...LINES.intro.slice(0, 3));
  save.wards.forEach((w, i) => { if (w) story.push(LINES.ward[i][LINES.ward[i].length - 1]); });
  const solvedTotal = PUZZLE_TYPES.reduce((s, t) => s + Object.keys(save.solved[t] || {}).length, 0);
  const hrs = (save.playTime / 3600);
  $('journal').innerHTML = `<h2 class="h" style="margin:4px 0 6px">The Lamplighter's Journal</h2><div style="color:var(--dim)">${solvedTotal} trials solved · ${shrines.filter(s => s.cleared).length} of ${shrines.length} shrines · ${save.motes.length + save.chests.length} motes · ${hrs >= 1 ? hrs.toFixed(1) + ' h' : Math.round(save.playTime / 60) + ' min'} played</div>
    <h3 class="h" style="margin:18px 0 4px">Memories</h3>${story.map(([n, t]) => `<p style="margin:6px 0;font-size:15px"><span style="color:var(--gold)">${n}:</span> ${esc(t)}</p>`).join('') || '<p style="color:var(--dim)">Nothing yet.</p>'}
    <h3 class="h" style="margin:18px 0 4px">Trials</h3>${typeRows}`;
}
function drawSettings() {
  const seg = (k, opts) => `<div class="seg">${opts.map(([v, l]) => `<button data-k="${k}" data-v="${v}" class="${settings[k] === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  $('settings').innerHTML = `<h2 class="h" style="margin:4px 0 6px">Settings</h2>
   <div class="set"><label>Graphics quality<br><span style="color:var(--dim);font-size:13px">Applies on reload</span></label>${seg('quality', [['low', 'Smooth'], ['balanced', 'Balanced'], ['high', 'Beautiful']])}</div>
   <div class="set"><label for="sMus">Music</label><input id="sMus" type="range" min="0" max="1" step="0.05" value="${settings.music}"></div>
   <div class="set"><label for="sSfx">Sound effects</label><input id="sSfx" type="range" min="0" max="1" step="0.05" value="${settings.sfx}"></div>
   <div class="set"><label for="sSens">Camera speed</label><input id="sSens" type="range" min="0.4" max="2" step="0.1" value="${settings.sens}"></div>
   <div class="set"><label>Invert camera up/down</label>${seg('invertY', [[false, 'Off'], [true, 'On']])}</div>
   <div class="set"><label>Reload with new settings</label><button class="pill" id="sReload">Reload</button></div>
   <p style="color:var(--dim);font-size:13px">Your journey saves automatically on this device.</p>`;
  for (const b of $('settings').querySelectorAll('.seg button')) b.onclick = () => { const k = b.dataset.k; let v = b.dataset.v; if (v === 'true') v = true; if (v === 'false') v = false; settings[k] = v; store.set(SET_KEY, settings); drawSettings(); };
  $('sMus').oninput = e => { settings.music = +e.target.value; Sound.setMusic(settings.music); store.set(SET_KEY, settings); };
  $('sSfx').oninput = e => { settings.sfx = +e.target.value; Sound.setSfx(settings.sfx); store.set(SET_KEY, settings); };
  $('sSens').oninput = e => { settings.sens = +e.target.value; store.set(SET_KEY, settings); };
  $('sReload').onclick = () => { persist(); location.reload(); };
}

// ---------------------------------------------------------------- HUD: compass & stamina
const compassEl = $('compass'); const compassMarks = [];
function updateCompass() {
  const p = G.player.pos, camYaw = G.cam.forwardYaw, W2 = compassEl.clientWidth;
  const marks = [];
  for (const sh of shrines) { const d = Math.hypot(sh.x - p.x, sh.z - p.z); if (sh.region !== 5 && d < 200 && regionUnlocked(sh.region)) marks.push({ x: sh.x, z: sh.z, cls: 'm dia' + (sh.cleared ? ' done' : '') + (save.disc.includes(sh.id) ? '' : ' far') }); }
  wardstones.forEach(ws => marks.push({ x: ws.x, z: ws.z, cls: 'm ward' + (ws.lit ? ' lit' : '') }));
  if (save.pin) marks.push({ x: save.pin[0], z: save.pin[1], cls: 'm pin' });
  ['N', 'E', 'S', 'W'].forEach((l, i) => marks.push({ dir: [Math.PI, Math.PI / 2, 0, -Math.PI / 2][i], label: l }));
  while (compassMarks.length < marks.length) { const e = document.createElement('div'); compassEl.appendChild(e); compassMarks.push(e); }
  compassMarks.forEach((e, i) => {
    const m = marks[i]; if (!m) { e.style.display = 'none'; return; }
    const ang = m.dir !== undefined ? m.dir : Math.atan2(m.x - p.x, m.z - p.z);
    let d = ((ang - camYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    if (Math.abs(d) > 1.3) { e.style.display = 'none'; return; }
    e.style.display = ''; e.className = m.label ? 'm' : m.cls; e.textContent = m.label || '';
    e.style.left = (W2 / 2 - d / 1.3 * W2 / 2) + 'px';
  });
}
const stamC = $('stam'), stamX = stamC.getContext('2d'); const _v = new THREE.Vector3();
function updateStamina() {
  const P = G.player; const show = P.staminaShowT > 0;
  stamC.style.opacity = show ? 1 : 0; if (!show) return;
  _v.copy(P.pos); _v.y += 1.4; _v.project(camera);
  const sx = (_v.x * 0.5 + 0.5) * innerWidth, sy = (-_v.y * 0.5 + 0.5) * innerHeight;
  stamC.style.transform = `translate(${sx + 48}px,${sy - 70}px)`;
  const x = stamX; x.clearRect(0, 0, 112, 112);
  const rings = Math.ceil(P.maxStamina - 1e-6); let left = P.stamina;
  for (let i = 0; i < Math.max(1, rings); i++) {
    const cap = Math.min(1, P.maxStamina - i), f = Math.max(0, Math.min(cap, left)) / 1; left -= cap;
    const r = 40 - i * 11; x.lineWidth = i === 0 ? 11 : 7;
    x.strokeStyle = '#0006'; x.beginPath(); x.arc(56, 56, r, -Math.PI / 2, -Math.PI / 2 + cap * Math.PI * 2); x.stroke();
    x.strokeStyle = P.exhausted ? '#e0604a' : f < 0.25 * cap && i === 0 ? '#f2c14e' : '#7ee07a';
    x.beginPath(); x.arc(56, 56, r, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); x.stroke();
  }
}

// ---------------------------------------------------------------- main loop
let title = true, last = performance.now(), fpsAcc = 0, fpsN = 0, saveT = 0, ambT = 0, stepCooldown = 0;
const clock = { t: 0 };
let simMode = false, onScreen = true;
// Pause drawing and sound when the game is hidden (e.g. Gerber's Games keeps it open in the background)
try { new IntersectionObserver(es => { const v = es[es.length - 1].isIntersecting; if (v === onScreen) return; onScreen = v; Sound.mute(!v); if (v && G) G.input.reset(); }).observe(canvas); } catch { }
function loop(now) {
  requestAnimationFrame(loop);
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!G || simMode || !onScreen || document.hidden) return;
  tick(dt, true);
}
function tick(dt, render) {
  clock.t += dt;
  const { player, input, cam, env } = G;
  const inPuzzle = $('pz').classList.contains('on');
  if (inPuzzle && render) { return; } // pause 3D while solving: saves battery
  if (title) {
    // slow cinematic orbit on title
    const a = clock.t * 0.04; const p = player.pos;
    camera.position.set(p.x + Math.sin(a) * 26, p.y + 9, p.z + Math.cos(a) * 26); camera.lookAt(p.x, p.y + 4, p.z);
    env.update(dt * 0.3, p); updateScenery(dt, camera.position); player.animate(dt, 0);
    if (render) renderer.render(scene, camera); return;
  }
  input.poll();
  if (settings.invertY) input.look.y = -input.look.y;
  input.look.x *= settings.sens; input.look.y *= settings.sens;
  if (cine) { cine.t += dt; setGlow(cine.ws.g, 0.15 + Math.min(1, cine.t / 3) * 2.6); for (const r of ringsList) if (r.ws === cine.ws) r.m.rotation.y += dt * 3 * Math.min(1, cine.t / 2); if (cine.t > cine.dur) finishCine(); }
  player.update(dt, input.enabled ? input : { move: { x: 0, y: 0 }, sprint: false, jumpPressed: false }, cam.forwardYaw, null);
  for (const e of player.events) onPlayerEvent(e);
  cam.update(dt, input, player, heightAt);
  // Hush barrier
  for (const d of G.domes) {
    if (d.target < 0.5) continue; const dx = player.pos.x - d.m.position.x, dz = player.pos.z - d.m.position.z, dy = player.pos.y - d.m.position.y;
    const dist = Math.hypot(dx, dy, dz), lim = d.r + 1.2;
    if (dist < lim) {
      const k = lim / Math.max(dist, 0.01); player.pos.x = d.m.position.x + dx * k; player.pos.z = d.m.position.z + dz * k; if (d.sanctum) player.pos.y = Math.max(player.pos.y, d.m.position.y + dy * k);
      player.vel.x *= -0.2; player.vel.z *= -0.2;
      if (!d.warnT || clock.t - d.warnT > 4) { d.warnT = clock.t; const need = d.sanctum ? 'every region' : REGIONS[d.region - 1].name; toast(d.sanctum ? 'The Sanctum is sealed until all five Wardstones shine.' : LINES.locked(REGIONS[d.region].name, need)); }
    }
  }
  const night = env.update(dt, player.pos);
  updateScenery(dt, camera.position);
  // interactions
  curInteract = (input.enabled && player.state === 'ground') ? findInteract(player.pos) : null;
  const act = $('bAct');
  if (curInteract) { act.textContent = curInteract.label; act.classList.add('on'); if (input.actionPressed) doInteract(curInteract); }
  else act.classList.remove('on');
  $('hint').textContent = curInteract && !isTouch ? `E · ${curInteract.label}` : '';
  // discovery, region, motes
  const reg = regionAt(player.pos.x, player.pos.z); if (!cine) showRegion(reg);
  for (const sh of shrines) if (!save.disc.includes(sh.id) && Math.hypot(sh.x - player.pos.x, sh.z - player.pos.z) < 45) { save.disc.push(sh.id); if (sh.region !== 5) toast('Discovered ' + sh.name); }
  for (const m of G.motes) if (m.s.visible && !save.motes.includes(m.id) && player.pos.distanceTo(m.s.position) < 1.9) { save.motes.push(m.id); Sound.sfx('mote'); refreshWorldState(); persist(); toast('Mote of light! ' + moteMsg()); }
  if (save.wards.every(Boolean) && !save.sanctumSeen && Math.hypot(player.pos.x - PEAK.x, player.pos.z - PEAK.z) < 40) { save.sanctumSeen = true; dialogue(LINES.sanctumOpen); }
  if (!save.ending && shrines.filter(s => s.region === 5 && s.cleared).length >= 9) { save.ending = true; persist(); Sound.sfx('wardstone'); dialogue(LINES.ending); }
  // audio ambience
  ambT -= dt; if (ambT <= 0) { ambT = 0.25;
    const nearWater = Math.min(distPoly(player.pos.x, player.pos.z, RIVER), heightAt(player.pos.x, player.pos.z) < 1.5 ? 0 : 99);
    Sound.ambience({ wind: THREE.MathUtils.clamp(0.25 + player.pos.y / 160 + (player.state === 'glide' ? 0.4 : 0), 0, 1), birds: night > 0.5 ? 0 : (reg === 1 ? 0.9 : 0.55), water: THREE.MathUtils.clamp(1 - nearWater / 35, 0, 1), night, cave: 0 });
    const inVillage = Math.hypot(player.pos.x - VILLAGE.x, player.pos.z - VILLAGE.z) < 70;
    if (!curShrine) Sound.music(inVillage ? 'village' : night > 0.5 ? 'night' : 'field');
  }
  // UI timers
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.remove('on'); }
  if (regionCardT > 0) { regionCardT -= dt; if (regionCardT <= 0) $('region').classList.remove('on'); }
  if (render) { updateCompass(); updateStamina(); }
  saveT += dt; save.playTime += dt; if (saveT > 10) { saveT = 0; persist(); }
  if (render) renderer.render(scene, camera);
  input.endFrame();
  if (!render) return;
  // dynamic resolution
  fpsAcc += dt; fpsN++;
  if (fpsAcc > 2) { const fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
    if (fps < 40 && dpr > 0.7) { dpr = Math.max(0.7, dpr - 0.15); renderer.setPixelRatio(dpr); resize(); }
    else if (fps > 57 && dpr < Math.min(devicePixelRatio, maxDPR)) { dpr = Math.min(Math.min(devicePixelRatio, maxDPR), dpr + 0.1); renderer.setPixelRatio(dpr); resize(); } }
}
function onPlayerEvent(e) {
  const p = G.player;
  switch (e) {
    case 'step': Sound.step(p.surface === 'terrain' ? 'grass' : p.surface, Math.min(1, p.speedH / 6)); break;
    case 'jump': Sound.sfx('jump'); break; case 'land': Sound.sfx('land'); break; case 'landHard': Sound.sfx('landHard'); break;
    case 'grab': Sound.sfx('grab'); break; case 'vault': Sound.sfx('vault'); break; case 'climbLeap': Sound.sfx('climb'); break;
    case 'glideOpen': Sound.sfx('glideOpen'); break; case 'glideClose': Sound.sfx('glideClose'); break;
    case 'exhausted': Sound.sfx('stamina'); break; case 'splash': Sound.step('water', 1); break;
    case 'respawn': toast(p.state === 'swim' ? 'You were swept back to shore' : 'Back to safe ground'); break;
  }
}
const _cp = new THREE.Vector3();
function updateScenery(dt, camPos) {
  const { env, grass, forest, water, player, life, motes, domes, lio } = G;
  grass.update(dt, camPos.clone().setY(0).add(player.pos).multiplyScalar(0.5).setY(0).lerp(player.pos, 0.6), player.pos, env, scene);
  forest.update(dt, camPos);
  const U = water.userData.uniforms; U.uTime.value += dt; U.uSun.value.copy(env.sunDir); U.uSunCol.value.copy(env.sun.color);
  U.uSky.value.copy(env.uniforms.uHorizon.value); U.uFogColor.value.copy(scene.fog.color); U.uFogDensity.value = scene.fog.density; U.uNight.value = env.uniforms.uNight.value;
  // distance culling for props
  for (const f of farObjects) f.g.visible = Math.hypot(f.x - camPos.x, f.z - camPos.z) < f.r;
  // crystals, rings, beacons, lamps
  const t = clock.t;
  for (const c of crystals) { c.m.rotation.y += dt * 0.8; c.m.position.y = c.base + Math.sin(t * 1.3 + c.base) * 0.12; }
  for (const r of ringsList) { r.m.rotation.y += dt * r.sp * (r.ws.lit ? 2.5 : 0.4); }
  for (const s of shrines) if (s.beacon) s.beacon.material.uniforms.uA.value = 0.28 + 0.06 * Math.sin(t * 2 + s.x);
  const night = env.uniforms.uNight.value;
  for (const g of glowMats) setGlow(g, 0.2 + night * 3);
  for (const f of fires) { if (f.rotor) f.rotor.rotation.z += dt * 0.6; else { f.scale.y = 1 + Math.sin(t * 13 + f.position.x) * 0.12; f.rotation.y += dt * 2; } }
  // domes fade
  for (const d of domes) { d.a += ((d.target ?? 1) - d.a) * Math.min(1, dt * 0.6); d.m.material.uniforms.uA.value = d.a; d.m.material.uniforms.uTime.value = t; d.m.visible = d.a > 0.01; }
  // motes bob
  for (const m of motes) { const got = save.motes.includes(m.id); const near = !got && Math.hypot(m.s.position.x - camPos.x, m.s.position.z - camPos.z) < 180; m.s.visible = m.core.visible = near; if (!near) continue; const y = m.base + Math.sin(t * 2 + m.id) * 0.18; m.s.position.y = y; m.core.position.y = y; m.core.rotation.y += dt * 2; }
  // villagers & critters (only near)
  for (const n of life.npcs) {
    const d = n.root.position.distanceTo(camPos); n.root.visible = d < 90; if (!n.root.visible) continue;
    n.mixer.update(dt);
    if (n.walker && !dlgQueue) { const w = n.walker; w.ang += dt * 0.055; const x = VILLAGE.x + Math.cos(w.ang) * w.r, z = VILLAGE.z + Math.sin(w.ang) * w.r; n.root.rotation.y = Math.atan2(x - n.root.position.x, z - n.root.position.z); n.root.position.set(x, heightAt(x, z), z); }
  }
  for (const c of life.critters) {
    const d = Math.hypot(c.cx - camPos.x, c.cz - camPos.z); c.o.visible = d < 260; if (!c.o.visible) continue;
    c.m.update(dt); c.ang += dt * c.sp * (c.kind === 'horse' ? 0.5 : 1);
    const x = c.cx + Math.cos(c.ang) * c.r, z = c.cz + Math.sin(c.ang) * c.r;
    const y = c.kind === 'horse' ? heightAt(x, z) : Math.max(heightAt(x, z) + 15, c.alt + Math.sin(c.ang * 3) * 4);
    c.o.rotation.y = Math.atan2(x - c.o.position.x, z - c.o.position.z) || c.o.rotation.y; c.o.position.set(x, y, z);
  }
  // Lio floats by the player's shoulder
  lio.t += dt; const side = new THREE.Vector3(-Math.cos(player.visYaw), 0, Math.sin(player.visYaw));
  _cp.copy(player.root.position).addScaledVector(side, 0.55); _cp.y += 1.9 + Math.sin(lio.t * 2.2) * 0.12;
  if (player.state === 'swim') _cp.y += 0.6;
  lio.g.position.lerp(_cp, 1 - Math.exp(-dt * 5)); lio.halo.material.opacity = 0.75 + 0.25 * Math.sin(lio.t * 3.1);
}
