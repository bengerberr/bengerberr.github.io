// Aqueduct of the Spring · rotate-the-channels "net" puzzle for Lumen Vale.
// Tile masks: N=1 E=2 S=4 W=8 (hex digit in level string), 'X' = bridge (N-S and E-W pass separately).
// Levels were generated from random spanning trees, scrambled, and verified unique by puzzles/test/pipes.test.mjs.

// w x h grid, src = spring cell index, t = scrambled tiles, lock = locked cell indices (already in solved orientation), par = min clockwise turns
const RAW = [
{w:4,h:4,src:7,t:"8826e327c64a1e73",lock:[],par:28},
{w:4,h:4,src:10,t:"12597863be762388",lock:[],par:18},
{w:5,h:4,src:12,t:"49752ed59451db2c1c51",lock:[],par:27},
{w:5,h:5,src:17,t:"14b449ebd36389353f64c9461",lock:[],par:38},
{w:5,h:5,src:12,t:"4d9c4c6d7144fb1218a86e5d3",lock:[],par:54},
{w:6,h:5,src:20,t:"118571ce1de6179e484dfed4434171",lock:[],par:60},
{w:6,h:6,src:15,t:"2465546ba2638b7dc56ed21c2ed8c2236a79",lock:[18],par:46},
{w:6,h:6,src:21,t:"2336c22Xdebc2ea8814ced386bee151c6553",lock:[],par:51},
{w:7,h:5,src:26,t:"6aadee63d44582433ce943bX99f64361168",lock:[34],par:45},
{w:7,h:6,src:26,t:"4486aa63bdb28c11bd32173cb3fea93e85a11ee428",lock:[],par:49},
{w:7,h:6,src:24,t:"3dad92258336ea48d467a4ebbXb73b51a474114c89",lock:[17],par:56},
{w:7,h:7,src:23,t:"8153268a85e6e6a26379152f7dd651b6X94daX96d23a3c194",lock:[],par:65},
{w:8,h:6,src:10,t:"8ad4868244f7eed67a9517X9a32a1e25551e9145336c65d3",lock:[21],par:59},
{w:8,h:7,src:11,t:"28534ca4931fbb924X6a36dd25ddc1ca7d18a395554cXbdd16b53428",lock:[],par:66},
{w:8,h:7,src:10,t:"2191811267fdebed27913d7a8a43b1X33755237c4cb79d641a3448b2",lock:[19],par:85},
{w:9,h:6,src:29,t:"4c2868c3145a6db9d3bX71d98e257f5c17641a7d67X25232113b56",lock:[12],par:59},
{w:9,h:7,src:40,t:"c5c29a26151eXccad89e7b8d6444354957Xe689af48b3d5abd3b7148ac42c74",lock:[20],par:83},
{w:9,h:7,src:32,t:"8c817db4285c35251dbXa6a2c5d56c29d91835dd3bXe8163bX6bb6963e92981",lock:[],par:64}

];

export const rot = m => ((m << 1) | (m >> 3)) & 15;
const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];

export const LEVELS = RAW.map(r => {
  const N = r.w * r.h; const tiles = [], bridge = [], locked = new Array(N).fill(false);
  for (const ch of r.t) { if (ch === 'X') { tiles.push(15); bridge.push(true); } else { tiles.push(parseInt(ch, 16)); bridge.push(false); } }
  for (const i of r.lock) locked[i] = true;
  return { w: r.w, h: r.h, src: r.src, tiles, bridge, locked, par: r.par };
});

// node id for the passage of cell i used by direction d (bridges have two passages)
function nodeOf(L, i, d) { return L.bridge[i] && (d === 1 || d === 3) ? i + L.w * L.h : i; }

// water network from current masks: returns {dist: Int16Array(2N) (-1 = dry), parentDir, leaks, solved}
export function flow(L, cur) {
  const { w, h } = L; const N = w * h;
  const dist = new Int16Array(2 * N).fill(-1); const from = new Int8Array(2 * N).fill(-1);
  const q = [L.src]; dist[L.src] = 0; let leaks = 0, cycle = false;
  const conn = (i, d) => { const x = i % w, y = (i / w) | 0; const nx = x + DX[d], ny = y + DY[d]; if (nx < 0 || ny < 0 || nx >= w || ny >= h) return -1; const j = ny * w + nx; return cur[j] >> ((d + 2) & 3) & 1 ? j : -1; };
  while (q.length) {
    const n = q.shift(); const i = n % N; const dirs = L.bridge[i] ? (n >= N ? [1, 3] : [0, 2]) : [0, 1, 2, 3];
    for (const d of dirs) {
      if (!(cur[i] >> d & 1)) continue;
      const j = conn(i, d); if (j < 0) { leaks++; continue; }
      const m = nodeOf(L, j, (d + 2) & 3);
      if (dist[m] < 0) { dist[m] = dist[n] + 1; from[m] = (d + 2) & 3; q.push(m); }
      else if (from[n] !== d) cycle = true;
    }
  }
  let all = true;
  for (let i = 0; i < N; i++) { if (dist[i] < 0) all = false; if (L.bridge[i] && dist[i + N] < 0) all = false; }
  // global leak check (also for dry tiles)
  let anyLeak = false;
  for (let i = 0; i < N && !anyLeak; i++) for (let d = 0; d < 4; d++) if (cur[i] >> d & 1 && conn(i, d) < 0) { anyLeak = true; break; }
  return { dist, from, leaks, solved: all && !anyLeak && !cycle };
}

const CSS = `
.pipes-wrap{position:absolute;inset:0;display:flex;gap:12px;padding:8px;box-sizing:border-box;font-family:'Nunito',system-ui,sans-serif;color:var(--pz-ink,#f2e9d0);user-select:none;-webkit-user-select:none}
.pipes-wrap.land{flex-direction:row}.pipes-wrap.port{flex-direction:column}
.pipes-board{flex:1;min-width:0;min-height:0;display:flex;align-items:center;justify-content:center}
.pipes-board canvas{touch-action:none;display:block}
.pipes-side{flex:none;width:150px;display:flex;flex-direction:column;gap:8px;justify-content:center}
.port .pipes-side{width:auto;flex-direction:row;flex-wrap:wrap;justify-content:center;align-items:stretch}
.pipes-card{background:var(--pz-panel,#15292f);border:1px solid var(--pz-line,#2b4a52);border-radius:10px;padding:7px 10px}
.pipes-k{font-size:11px;color:var(--pz-dim,#9fb3ad);text-transform:uppercase;letter-spacing:.08em}
.pipes-v{font-family:'Cinzel',serif;font-size:19px;color:var(--pz-gold,#e7b24c)}
.pipes-v small{font-size:12px;color:var(--pz-dim,#9fb3ad);font-family:'Nunito',system-ui,sans-serif}
.pipes-row{display:flex;gap:8px}
.port .pipes-row{flex:none}
.pipes-btn{flex:1;min-height:44px;min-width:70px;border-radius:10px;border:1px solid var(--pz-line,#2b4a52);background:linear-gradient(#1c353c,#132a30);color:var(--pz-ink,#f2e9d0);font:700 13px 'Nunito',system-ui,sans-serif;cursor:pointer}
.pipes-btn:active{transform:translateY(1px)}.pipes-btn:disabled{opacity:.4}
`;
function injectCSS() { if (document.getElementById('pipes-css')) return; const s = document.createElement('style'); s.id = 'pipes-css'; s.textContent = CSS; document.head.appendChild(s); }

function mount(root, levelIndex, api) {
  injectCSS();
  const L = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, levelIndex | 0))];
  const { w, h } = L; const N = w * h;
  const sfx = n => api.sfx && api.sfx(n);
  const start = L.tiles.slice();
  let cur = start.slice();
  const ang = new Float32Array(N); // visual rotation offset in quarter turns (animates to 0)
  const water = new Float32Array(2 * N); // 0..1 fill per passage
  let net = flow(L, cur);
  let taps = 0, solved = false, destroyed = false, winT = 0;
  const hist = [];
  const basins = []; for (let i = 0; i < N; i++) if (i !== L.src && !L.bridge[i] && [1, 2, 4, 8].includes(start[i])) basins.push(i);

  const wrap = document.createElement('div'); wrap.className = 'pipes-wrap land';
  const boardBox = document.createElement('div'); boardBox.className = 'pipes-board';
  const cv = document.createElement('canvas'); boardBox.appendChild(cv);
  const side = document.createElement('div'); side.className = 'pipes-side';
  side.innerHTML = `<div class="pipes-card"><div class="pipes-k">Turns</div><div class="pipes-v"><span data-k="taps">0</span> <small>/ par ${L.par}</small></div></div>
    <div class="pipes-card"><div class="pipes-k">Basins filled</div><div class="pipes-v"><span data-k="bas">0</span> <small>/ ${basins.length}</small></div></div>
    <div class="pipes-row"><button class="pipes-btn" data-a="undo">Undo</button><button class="pipes-btn" data-a="reset">Reset</button></div>`;
  wrap.append(boardBox, side); root.appendChild(wrap);
  const tapsEl = side.querySelector('[data-k=taps]'), basEl = side.querySelector('[data-k=bas]');
  const undoBtn = side.querySelector('[data-a=undo]');
  const ctx = cv.getContext('2d');

  let cs = 50, dpr = 1, bw = 0, bh = 0;
  function layout() {
    const W = root.clientWidth, H = root.clientHeight;
    wrap.className = 'pipes-wrap ' + (W >= H * 1.05 ? 'land' : 'port');
    const aw = boardBox.clientWidth, ah = boardBox.clientHeight; if (!aw || !ah) return;
    cs = Math.max(24, Math.min(84, Math.floor(Math.min((aw - 12) / w, (ah - 12) / h))));
    bw = cs * w + 12; bh = cs * h + 12; dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = bw * dpr; cv.height = bh * dpr; cv.style.width = bw + 'px'; cv.style.height = bh + 'px';
  }

  function updateUI() {
    tapsEl.textContent = taps; undoBtn.disabled = !hist.length || solved;
    let f = 0; for (const b of basins) if (net.dist[b] >= 0) f++; basEl.textContent = f;
  }

  function turn(i, dir, record) {
    if (dir > 0) { cur[i] = rot(cur[i]); ang[i] -= 1; } else { cur[i] = rot(rot(rot(cur[i]))); ang[i] += 1; }
    if (record) hist.push([i, dir]);
    net = flow(L, cur);
    updateUI();
  }

  function onDown(e) {
    if (solved) return;
    const r = cv.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left - 6) / cs), y = Math.floor((e.clientY - r.top - 6) / cs);
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    e.preventDefault();
    const i = y * w + x;
    if (L.locked[i] || L.bridge[i]) { sfx('error'); shake[i] = performance.now(); return; }
    const before = basinsFilled();
    turn(i, e.button === 2 ? -1 : 1, true); taps++; updateUI();
    sfx('move');
    if (basinsFilled() > before) sfx('good');
    if (net.solved) win();
  }
  const shake = new Float64Array(N);
  function basinsFilled() { let f = 0; for (const b of basins) if (net.dist[b] >= 0) f++; return f; }
  cv.addEventListener('pointerdown', onDown);
  cv.addEventListener('contextmenu', e => e.preventDefault());
  undoBtn.addEventListener('click', () => { if (solved || !hist.length) return; const [i, d] = hist.pop(); turn(i, -d, false); taps = Math.max(0, taps - 1); updateUI(); sfx('undo'); });
  side.querySelector('[data-a=reset]').addEventListener('click', () => {
    if (solved) return; for (let i = 0; i < N; i++) if (cur[i] !== start[i]) ang[i] = (ang[i] || 0) - 0.5;
    cur = start.slice(); hist.length = 0; taps = 0; net = flow(L, cur); updateUI(); sfx('undo');
  });

  function win() {
    solved = true; winT = performance.now(); updateUI();
    const stars = taps <= L.par + 3 ? 3 : taps <= L.par * 2 ? 2 : 1;
    sfx('win');
    setTimeout(() => { if (!destroyed) api.solve({ moves: taps, stars }); }, 1400);
  }

  // ---------- drawing ----------
  let last = performance.now(), raf = 0;
  function frame(now) {
    if (destroyed) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    for (let i = 0; i < N; i++) if (ang[i]) { const s = Math.sign(ang[i]); ang[i] -= s * dt * 7; if (Math.sign(ang[i]) !== s) ang[i] = 0; }
    // water: fill if upstream is full, drain otherwise
    for (let n = 0; n < 2 * N; n++) {
      const i = n % N; if (n >= N && !L.bridge[i]) continue;
      const d = net.dist[n];
      if (d < 0) { water[n] = Math.max(0, water[n] - dt * 4); continue; }
      if (d === 0) { water[n] = Math.min(1, water[n] + dt * 5); continue; }
      const up = net.from[n]; const x = i % w, y = (i / w) | 0; const j = (y + DY[up]) * w + x + DX[up];
      const un = nodeOf(L, j, (up + 2) & 3);
      if (water[un] >= 0.98) water[n] = Math.min(1, water[n] + dt * 6.5);
      else water[n] = Math.min(water[n], Math.max(0, water[un] - 0.2));
    }
    draw(now);
    raf = requestAnimationFrame(frame);
  }

  function stoneTile(c, x, y, s, i, locked) {
    const g = c.createLinearGradient(x, y, x + s, y + s);
    const v = ((i * 37) % 11) / 11 * 0.06;
    if (locked) { g.addColorStop(0, '#4a4636'); g.addColorStop(1, '#2f2c22'); }
    else { g.addColorStop(0, `rgba(${104 + v * 200},${114 + v * 160},${108 + v * 120},1)`); g.addColorStop(1, '#3f4a47'); }
    c.fillStyle = g; rr(c, x + 1.5, y + 1.5, s - 3, s - 3, s * 0.1); c.fill();
    c.strokeStyle = 'rgba(255,255,240,0.13)'; c.lineWidth = 1; rr(c, x + 2, y + 2, s - 4, s - 4, s * 0.09); c.stroke();
    c.fillStyle = 'rgba(0,0,0,0.12)'; // speckles
    for (let k = 0; k < 3; k++) { const a = (i * 13 + k * 29) % 97 / 97, b = (i * 7 + k * 53) % 89 / 89; c.fillRect(x + 4 + a * (s - 10), y + 4 + b * (s - 10), 2, 2); }
  }
  function rr(c, x, y, ww, hh, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + ww, y, x + ww, y + hh, r); c.arcTo(x + ww, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + ww, y, r); c.closePath(); }

  // draw channel arms of mask m centred at 0,0 with half size s2; wl = water level 0..1, upDir arm fills first
  function channel(c, m, s2, wl, upDir, now, tint, noLip) {
    const cw = s2 * 0.7, tw = s2 * 0.42;
    const arms = [0, 1, 2, 3].filter(d => m >> d & 1);
    const arm = (d, width) => { c.save(); c.rotate(d * Math.PI / 2); c.fillRect(-width / 2, -s2 - 0.5, width, s2 + 0.5); c.restore(); };
    // carved lip
    if (!noLip) { c.fillStyle = '#c9b98f'; for (const d of arms) arm(d, cw); c.beginPath(); c.arc(0, 0, cw / 2, 0, 7); c.fill(); }
    c.fillStyle = '#8c7b56'; for (const d of arms) arm(d, cw * 0.78); c.beginPath(); c.arc(0, 0, cw * 0.39, 0, 7); c.fill();
    // trough
    c.fillStyle = '#1d2626'; for (const d of arms) arm(d, tw); c.beginPath(); c.arc(0, 0, tw / 2, 0, 7); c.fill();
    if (wl <= 0.001) return;
    c.save();
    c.shadowColor = 'rgba(80,190,255,0.9)'; c.shadowBlur = s2 * 0.35 * Math.min(1, wl * 2);
    const wg = tint || '#4fb6ff';
    c.fillStyle = wg;
    for (const d of arms) {
      let f;
      if (d === upDir) f = Math.min(1, wl * 2); else f = upDir < 0 ? wl : Math.max(0, wl * 2 - 1);
      if (f <= 0) continue;
      c.save(); c.rotate(d * Math.PI / 2);
      if (d === upDir) c.fillRect(-tw * 0.36, -s2 - 0.5, tw * 0.72, (s2 + 0.5) * f);
      else c.fillRect(-tw * 0.36, -(s2 + 0.5) * f, tw * 0.72, (s2 + 0.5) * f);
      c.restore();
    }
    if (wl > 0.45) { c.beginPath(); c.arc(0, 0, tw * 0.36, 0, 7); c.fill(); }
    c.restore();
    // ripples
    c.save(); c.globalAlpha = 0.55 * Math.min(1, wl); c.fillStyle = '#dff6ff';
    const t = now / 600;
    for (const d of arms) {
      c.save(); c.rotate(d * Math.PI / 2);
      const k = ((t + d * 0.3) % 1);
      const pos = d === upDir ? -s2 + k * s2 : -k * s2;
      if (wl > 0.9) c.fillRect(-tw * 0.16, pos, tw * 0.32, Math.max(1.5, s2 * 0.08));
      c.restore();
    }
    c.restore();
  }

  function draw(now) {
    const c = ctx; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, bw, bh);
    // aqueduct frame
    const fg = c.createLinearGradient(0, 0, 0, bh); fg.addColorStop(0, '#2c3e3d'); fg.addColorStop(1, '#1b2828');
    c.fillStyle = fg; rr(c, 0, 0, bw, bh, 10); c.fill();
    c.strokeStyle = solved ? '#e7b24c' : '#46605e'; c.lineWidth = 2; rr(c, 1, 1, bw - 2, bh - 2, 9); c.stroke();
    const winGlow = solved ? Math.min(1, (now - winT) / 600) : 0;
    for (let i = 0; i < N; i++) {
      const x = 6 + (i % w) * cs, y = 6 + ((i / w) | 0) * cs;
      let sx = 0; if (now - shake[i] < 250) sx = Math.sin((now - shake[i]) / 18) * 3 * (1 - (now - shake[i]) / 250);
      stoneTile(c, x + sx, y, cs, i, L.locked[i]);
      c.save(); c.translate(x + sx + cs / 2, y + cs / 2);
      const s2 = cs / 2 - 1.5;
      if (L.bridge[i]) {
        channel(c, 5, s2, water[i], net.from[i], now);
        // stone arch deck carrying the E-W channel over the N-S one
        const dk = s2 * 0.5;
        c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(-s2 - 0.5, -dk - 3, 2 * s2 + 1, 2 * dk + 6);
        const ag = c.createLinearGradient(0, -dk, 0, dk); ag.addColorStop(0, '#d8c79b'); ag.addColorStop(1, '#9d8b60');
        c.fillStyle = ag; c.fillRect(-s2 - 0.5, -dk, 2 * s2 + 1, 2 * dk);
        c.strokeStyle = 'rgba(60,45,20,0.6)'; c.lineWidth = 1;
        for (const sx2 of [-s2 * 0.55, 0, s2 * 0.55]) { c.beginPath(); c.moveTo(sx2, -dk); c.lineTo(sx2, -dk * 0.62); c.moveTo(sx2, dk); c.lineTo(sx2, dk * 0.62); c.stroke(); }
        channel(c, 10, s2, water[i + N], net.from[i + N], now, null, true);
      } else {
        c.rotate(ang[i] * Math.PI / 2);
        channel(c, cur[i], s2, water[i], ang[i] ? -1 : net.from[i], now);
        if (i === L.src) {
          // spring: carved round pool with bubbling
          c.fillStyle = '#d9c99a'; c.beginPath(); c.arc(0, 0, s2 * 0.52, 0, 7); c.fill();
          c.fillStyle = '#1c4a6a'; c.beginPath(); c.arc(0, 0, s2 * 0.4, 0, 7); c.fill();
          const pg = c.createRadialGradient(0, 0, 0, 0, 0, s2 * 0.4); pg.addColorStop(0, '#bff0ff'); pg.addColorStop(1, '#3a9ee8');
          c.fillStyle = pg; c.beginPath(); c.arc(0, 0, s2 * 0.34, 0, 7); c.fill();
          c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 1.2;
          for (let k = 0; k < 2; k++) { const p = ((now / 900) + k / 2) % 1; c.globalAlpha = 1 - p; c.beginPath(); c.arc(0, 0, s2 * 0.08 + p * s2 * 0.26, 0, 7); c.stroke(); }
          c.globalAlpha = 1;
        } else if ([1, 2, 4, 8].includes(cur[i])) {
          // fountain basin
          const wet = water[i] > 0.6;
          c.fillStyle = wet || winGlow ? '#f0c45a' : '#b39a5f'; c.beginPath(); c.arc(0, 0, s2 * 0.5, 0, 7); c.fill();
          c.fillStyle = '#2a2a24'; c.beginPath(); c.arc(0, 0, s2 * 0.38, 0, 7); c.fill();
          if (water[i] > 0.5) {
            const k = (water[i] - 0.5) * 2;
            c.save(); c.shadowColor = 'rgba(231,178,76,0.9)'; c.shadowBlur = s2 * 0.5 * k;
            const bg = c.createRadialGradient(0, 0, 0, 0, 0, s2 * 0.38); bg.addColorStop(0, '#c8f3ff'); bg.addColorStop(1, '#3d9de6');
            c.fillStyle = bg; c.beginPath(); c.arc(0, 0, s2 * 0.36 * k, 0, 7); c.fill(); c.restore();
            // jet
            const p = (now / 500) % 1; c.fillStyle = 'rgba(230,250,255,0.85)';
            for (let q = 0; q < 3; q++) { const a = q * 2.1 + now / 700; c.beginPath(); c.arc(Math.cos(a) * s2 * 0.18 * p, Math.sin(a) * s2 * 0.18 * p, Math.max(0.8, s2 * 0.06 * (1 - p)), 0, 7); c.fill(); }
          } else { c.strokeStyle = '#e7b24c'; c.globalAlpha = 0.5 + 0.3 * Math.sin(now / 400); c.lineWidth = 1.5; c.beginPath(); c.arc(0, 0, s2 * 0.5, 0, 7); c.stroke(); c.globalAlpha = 1; }
        }
      }
      c.restore();
      if (L.locked[i]) { // bronze rivets
        c.fillStyle = '#c59a4a'; const m = cs * 0.14;
        for (const [px, py] of [[m, m], [cs - m, m], [m, cs - m], [cs - m, cs - m]]) { c.beginPath(); c.arc(x + px, y + py, Math.max(1.6, cs * 0.045), 0, 7); c.fill(); }
      }
      // leaking ends of wet tiles
      if (!ang[i] && !L.bridge[i] && water[i] > 0.9 && !solved) {
        for (let d = 0; d < 4; d++) {
          if (!(cur[i] >> d & 1)) continue;
          const nx = (i % w) + DX[d], ny = ((i / w) | 0) + DY[d];
          const ok = nx >= 0 && ny >= 0 && nx < w && ny < h && (cur[ny * w + nx] >> ((d + 2) & 3) & 1);
          if (ok) continue;
          const ex = x + cs / 2 + DX[d] * (cs / 2 - 2), ey = y + cs / 2 + DY[d] * (cs / 2 - 2);
          const p = (now / 700 + i * 0.13) % 1;
          c.fillStyle = `rgba(140,210,255,${0.8 * (1 - p)})`;
          c.beginPath(); c.arc(ex + DX[d] * p * 4 + DY[d] * (p - 0.5) * 6, ey + DY[d] * p * 4 + DX[d] * (p - 0.5) * 6, cs * 0.05 + p * 2, 0, 7); c.fill();
        }
      }
    }
    if (solved) {
      const t = (now - winT) / 1000;
      c.save(); c.globalCompositeOperation = 'lighter';
      const gx = ((t * 0.8) % 1.6 - 0.3) * (bw + bh);
      const sg = c.createLinearGradient(gx - 80, 0, gx + 80, 0); sg.addColorStop(0, 'rgba(255,240,200,0)'); sg.addColorStop(0.5, 'rgba(255,240,200,0.18)'); sg.addColorStop(1, 'rgba(255,240,200,0)');
      c.fillStyle = sg; c.fillRect(0, 0, bw, bh); c.restore();
    }
  }

  const ro = new ResizeObserver(() => layout()); ro.observe(root);
  layout(); updateUI();
  // initial water fill state
  raf = requestAnimationFrame(frame);
  return { destroy() { destroyed = true; cancelAnimationFrame(raf); ro.disconnect(); wrap.remove(); } };
}

export default {
  id: 'pipes',
  title: 'Aqueduct of the Spring',
  blurb: 'Tap stones to turn their channels. Carry water from the spring to every fountain basin, with no channel left open and every stone in use.',
  levels: LEVELS.map(l => ({ w: l.w, h: l.h, par: l.par })),
  mount
};
