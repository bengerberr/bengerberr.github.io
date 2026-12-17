// ---- logic helpers (exported for tests) ----
export const FRUIT_BONUS = 3;
export function parseHorse(level) {
  const rows = level.m.split('/');
  const h = rows.length, w = rows[0].length, n = w * h;
  const cell = new Uint8Array(n), fruit = new Uint8Array(n), horses = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = rows[y][x], i = y * w + x;
    if (c === '~') cell[i] = 1; else if (c === '#') cell[i] = 2;
    else { if (c === 'a') fruit[i] = 1; if (c === 'H') horses.push(i); }
  }
  return { w, h, n, cell, fruit, horses, k: level.k, best: level.best };
}
export function isBorder(p, i) { const x = i % p.w, y = (i / p.w) | 0; return x === 0 || y === 0 || x === p.w - 1 || y === p.h - 1; }
export function neighbours(p, i) {
  const x = i % p.w, y = (i / p.w) | 0, r = [];
  if (x > 0) r.push(i - 1); if (x < p.w - 1) r.push(i + 1); if (y > 0) r.push(i - p.w); if (y < p.h - 1) r.push(i + p.w);
  return r;
}
export function canWall(p, i) { return p.cell[i] === 0 && !p.fruit[i] && !p.horses.includes(i); }
// evaluate a wall placement. returns {state:'enclosed'|'escape'|'split', region:[...], score, path:[...]}
export function evaluateHorse(p, walls) {
  const prev = new Int32Array(p.n).fill(-2), q = [p.horses[0]];
  prev[p.horses[0]] = -1;
  let exit = -1;
  for (let qi = 0; qi < q.length; qi++) {
    const v = q[qi];
    if (exit < 0 && isBorder(p, v)) exit = v;
    for (const u of neighbours(p, v)) if (prev[u] === -2 && p.cell[u] === 0 && !walls[u]) { prev[u] = v; q.push(u); }
  }
  if (exit >= 0) { const path = []; for (let v = exit; v >= 0; v = prev[v]) path.push(v); return { state: 'escape', region: q, score: 0, path: path.reverse() }; }
  for (const hh of p.horses) if (prev[hh] === -2) return { state: 'split', region: q, score: 0, path: [] };
  let score = 0; for (const v of q) score += 1 + (p.fruit[v] ? FRUIT_BONUS : 0);
  return { state: 'enclosed', region: q, score, path: [] };
}
export function starsFor(score, best) { return score >= best ? 3 : score >= 0.85 * best ? 2 : score >= 0.6 * best ? 1 : 0; }

// LEVELS-BEGIN
const LEVELS = [
  { k: 3, best: 10, m: '~.~~~~./~..~~~~/~..~~~~/~..~~.~/~.H~~.~/...~~.~/~.~~~.~' },
  { k: 4, best: 20, m: '~~~~.~./.~...../~~...../.~...../~~H...~/~~....~/~~~~~~~' },
  { k: 4, best: 10, m: '~~.~~~~~/~.~~..~~/~~~...~~/~~~~..../.~~~H.../~~....../~~....../~~.~~~~~' },
  { k: 5, best: 13, m: '.~.~~.~#/....#.~~/~.....~~/~...~..~/.~.~~.../~~~~.H.~/~~~~...~/...~.~..' },
  { k: 6, best: 15, m: '~~~~~~~../..~~~..a~/~.#~~.~~~/...~~~~~~/.~~~.H..~/~~......./...#...../~..~~~..~' },
  { k: 6, best: 23, m: '..~~....~/~~~~....~/~~~....../.~~..~~../~~~.H~.../~....~.../...~~~..~/~.a~~~~.~/.~~~.~~~.' },
  { k: 7, best: 18, m: '~.~~.~~.~~/~.~~...#../~....a..../~~...H..../....#....~/~......#../........../~........~/~~~.~~~~~.' },
  { k: 8, best: 22, m: '.~.......~/........../........~~/........~~/.....a.~~~/~~~~.H.~~~/.~~~~..#../...~~...../~~~...~.~.' },
  { k: 8, best: 44, m: '~~~~~~~~~./~~.~~.~~../~...a~~~.~/~..aa~~..~/......H.../....H~~~.~/...~~~.#../~....#..../.........~/..~~.~.~~.' },
  { k: 9, best: 30, m: '~.~~...~~~~/~.........~/..........~/.a~~..H...~/~~~~~~~~..~/~..~~~~~~~~/~~~~~~....~/~....~~~~~~/~.........~/~~.~~~~~..~' },
  { k: 10, best: 56, m: '~~~~~~..~../~.........~/.........../..........~/~........../.....Ha.~~~/~...a...~~~/~......#~../.....#...../~~~.~...~~~' },
  { k: 11, best: 64, m: '.~~....~..~./........~~~~/~....~~#~~~~/.....~~~~.~~/~......~..~~/#...aH....~~/....a.....~~/~........a~./...~..~~~~~./~.~~..~~~~~.' },
  { k: 11, best: 39, m: '.....~..~~~./.........~~./.........~~~/............/..........~~/.....aH.~~~~/...........~/...~~.....#~/~.~~~~....../..~~......../..~~.......~' },
  { k: 12, best: 34, m: '.~....~~~.../~a......~..~/....H...~..~/............/......H..a../............/...........~/~~~.~......~/..~~~~....../............/..~...~.....' },
  { k: 13, best: 59, m: '~~~~~~~.~~..~/#~..~~......~/.~~~~......a./...~~...~~~.~/...~~.a.#...~/~...~.H.....~/....~.....a.~/~...~~......./~....~#~...../~....~~~~...~/~~...~~~~~~.~' },
  { k: 13, best: 93, m: '~~..~~~~~~.~./......#....~~/~..........~./...........~~/............~/..~a........~/~.~....H....~/~.~.........~/............~/............~/............~/~.......~.~~~' },
  { k: 14, best: 115, m: '~~..~~~~.~...~/~............./~...~~~......~/~............~/..~.~........./~.~~~..H.....~/.............~/~............./~~...........~/~~...a.......~/~a..~........./.~~~~~~~~..~~~' },
  { k: 15, best: 113, m: '.~~..~.~.~~~.~/.a............/....~~.......~/~....~......../~..........~~~/~a........H.~~/............~./~.a...~H....~~/~.....~.....~~/......~~....../.....~~......~/.~..~~~~~.~~~~' },
  { k: 15, best: 93, m: '~..~~~.~.~~~~~~/....#.........~/~....#........~/...a..........~/~...........~~~/~....~~..~~~~~~/~.....~H....~~~/.....~~~....~~./.....~.#.~~~.~~/~...#~~~~~~~..~/~....~~~~.~...~/.......~.~....~/~~.~...~~~~~.~~' },
  { k: 16, best: 137, m: '..~~~~....~~.../~.....a......../~............../~.............~/..............~/.......H..#...~/~.............~/~............../.......#......~/~...#........../~......~~~....~/~....a.~~~...../.~~.~~..#~~~.~.' },
];
// LEVELS-END

// ---------- rendering helpers ----------
function hash(i, j) { let h = (i * 374761393 + j * 668265263) ^ 0x5bf03635; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

const CSS = `
.horse-wrap{position:absolute;inset:0;display:flex;gap:10px;padding:8px;box-sizing:border-box;font-family:'Nunito',system-ui,sans-serif;color:var(--pz-ink,#f2e9d0);user-select:none;-webkit-user-select:none}
.horse-wrap.land{flex-direction:row}.horse-wrap.port{flex-direction:column}
.horse-board{flex:1;min-width:0;min-height:0;display:flex;align-items:center;justify-content:center;position:relative}
.horse-board canvas{touch-action:none;display:block;border-radius:10px;box-shadow:0 0 0 2px #3b2a14,0 0 0 4px var(--pz-line,#2b4a52),0 8px 24px #0008}
.horse-panel{flex:none;display:flex;flex-direction:column;gap:7px;background:linear-gradient(180deg,var(--pz-panel,#15292f),#10232a);border:1px solid var(--pz-line,#2b4a52);border-radius:12px;padding:9px;box-sizing:border-box;overflow:hidden}
.horse-wrap.land .horse-panel{width:200px;justify-content:center}
.horse-wrap.port .horse-panel{width:100%;max-width:520px;align-self:center}
.horse-stats{display:flex;align-items:stretch;gap:8px}
.horse-stat{flex:1;background:#0c1a1f;border:1px solid var(--pz-line,#2b4a52);border-radius:9px;padding:4px 8px;text-align:center;min-width:0}
.horse-stat b{display:block;font-family:'Cinzel',serif;font-size:22px;line-height:1.1;color:var(--pz-gold,#e7b24c)}
.horse-stat span{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--pz-dim,#9fb3ad)}
.horse-stat.esc b{color:var(--pz-red,#e0604a);font-size:15px;line-height:1.65}
.horse-stat.ok b{color:#9fe27a}
.horse-fences{display:flex;flex-wrap:wrap;gap:3px;justify-content:center;min-height:14px}
.horse-fences i{width:7px;height:14px;border-radius:2px;background:linear-gradient(#b98545,#7a4d22);box-shadow:inset 0 -2px #0004}
.horse-fences i.used{background:#26393e;box-shadow:none}
.horse-note{font-size:12px;color:var(--pz-dim,#9fb3ad);text-align:center;line-height:1.25}
.horse-stars{display:flex;justify-content:center;gap:4px;height:20px}
.horse-stars svg{width:20px;height:20px}
.horse-row{display:flex;gap:6px}
.horse-btn{flex:1;min-height:40px;border-radius:9px;border:1px solid var(--pz-line,#2b4a52);background:linear-gradient(#1d3940,#132b31);color:var(--pz-ink,#f2e9d0);font:600 14px 'Nunito',system-ui,sans-serif;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:5px;padding:0 6px;touch-action:manipulation}
.horse-btn:active{transform:translateY(1px);filter:brightness(1.2)}
.horse-btn.on{border-color:var(--pz-teal,#52d6c4);color:var(--pz-teal,#52d6c4)}
.horse-btn.gate{font-family:'Cinzel',serif;font-weight:700;font-size:15px;color:#2a1a05;background:linear-gradient(#f2c96a,#c98f2c);border-color:#f6d98f;box-shadow:0 0 14px #e7b24c55}
.horse-btn.gate.dim{filter:saturate(.35) brightness(.75);box-shadow:none}
.horse-btn svg{width:18px;height:18px}
.horse-grid{display:flex;flex-direction:column;gap:7px}
.horse-wrap.port .horse-grid{display:grid;grid-template-columns:1fr 1fr;gap:7px}
`;
const ICON = {
  undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/></svg>',
  reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 109-9 9.7 9.7 0 00-6.7 2.8L3 8"/><path d="M3 3v5h5"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  star: (on) => `<svg viewBox="0 0 24 24"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" fill="${on ? '#e7b24c' : '#22383e'}" stroke="${on ? '#f8dc93' : '#35525a'}" stroke-width="1.2"/></svg>`,
};

function drawHorse(ctx, cx, cy, s, t, face, coat, hop) {
  ctx.save();
  ctx.translate(cx, cy - hop * s * 0.25); ctx.scale(face * s, s);
  const bob = Math.sin(t * 1.7) * 0.035, sw = Math.sin(t * 2.6) * 0.25;
  ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(0, 0.37 + hop * 0.25, 0.34 * (1 - hop * 0.3), 0.07, 0, 0, 7); ctx.fill();
  const dark = coat.dark, base = coat.base;
  const leg = (x, sh) => { ctx.beginPath(); ctx.moveTo(x - 0.035, 0.06); ctx.lineTo(x + 0.035, 0.06); ctx.lineTo(x + 0.03 + sh, 0.33); ctx.lineTo(x - 0.03 + sh, 0.33); ctx.fill(); const f = ctx.fillStyle; ctx.fillStyle = '#1d140c'; ctx.fillRect(x - 0.035 + sh, 0.31, 0.07, 0.04); ctx.fillStyle = f; };
  ctx.fillStyle = dark; leg(-0.17, 0); leg(0.24, 0.01);
  // tail
  ctx.strokeStyle = coat.mane; ctx.lineCap = 'round'; ctx.lineWidth = 0.07;
  ctx.beginPath(); ctx.moveTo(-0.28, -0.06); ctx.quadraticCurveTo(-0.42 + sw * 0.05, 0.02, -0.38 + sw * 0.18, 0.24); ctx.stroke();
  ctx.lineWidth = 0.04; ctx.beginPath(); ctx.moveTo(-0.3, -0.04); ctx.quadraticCurveTo(-0.46 + sw * 0.05, 0.06, -0.43 + sw * 0.2, 0.22); ctx.stroke();
  // body
  const g = ctx.createLinearGradient(0, -0.16, 0, 0.14); g.addColorStop(0, coat.light); g.addColorStop(1, base);
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(-0.02, -0.01, 0.31, 0.14, 0, 0, 7); ctx.fill();
  ctx.fillStyle = base; leg(-0.24, 0); leg(0.17, 0);
  // neck + head (bob)
  ctx.save(); ctx.translate(0.2, -0.06); ctx.rotate(bob);
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-0.06, 0.06); ctx.lineTo(0.04, -0.26); ctx.lineTo(0.14, -0.24); ctx.lineTo(0.12, 0.08); ctx.closePath(); ctx.fill();
  ctx.save(); ctx.translate(0.1, -0.26); ctx.rotate(0.55);
  ctx.fillStyle = coat.light; ctx.beginPath(); ctx.ellipse(0.08, 0, 0.13, 0.06, 0, 0, 7); ctx.fill();
  ctx.fillStyle = base; ctx.beginPath(); ctx.ellipse(0.19, 0.005, 0.045, 0.05, 0, 0, 7); ctx.fill();
  if (coat.blaze) { ctx.fillStyle = coat.blaze; ctx.beginPath(); ctx.ellipse(0.1, -0.035, 0.08, 0.015, 0, 0, 7); ctx.fill(); }
  ctx.fillStyle = '#120b06'; ctx.beginPath(); ctx.arc(0.03, -0.015, 0.014, 0, 7); ctx.fill();
  ctx.restore();
  ctx.fillStyle = base; ctx.beginPath(); ctx.moveTo(0.04, -0.29); ctx.lineTo(0.05, -0.37); ctx.lineTo(0.09, -0.3); ctx.fill();
  ctx.strokeStyle = coat.mane; ctx.lineWidth = 0.05; ctx.beginPath(); ctx.moveTo(0.05, -0.3); ctx.quadraticCurveTo(-0.02, -0.12, -0.08, 0.03); ctx.stroke();
  ctx.restore();
  ctx.restore();
}
const COATS = [
  { base: '#8a4f24', light: '#b06a35', dark: '#5f3417', mane: '#2b1a0e', blaze: '#f3ead8' },
  { base: '#b9b1a3', light: '#e9e3d6', dark: '#8d8577', mane: '#4a4239', blaze: null },
];


export default {
  id: 'horse', title: 'The Wild Pasture',
  blurb: 'Fence in the wild horse. It walks up, down, left and right through grass, never across water or rocks. Use your fences to give it the biggest pasture you can, then close the gate.',
  levels: LEVELS,
  mount(root, li, api) {
    if (!document.getElementById('horse-css')) { const st = document.createElement('style'); st.id = 'horse-css'; st.textContent = CSS; document.head.appendChild(st); }
    const lv = LEVELS[li], p = parseHorse(lv);
    const wrap = document.createElement('div'); wrap.className = 'horse-wrap land';
    wrap.innerHTML = `<div class="horse-board"><canvas></canvas></div>
      <div class="horse-panel">
        <div class="horse-stats"><div class="horse-stat" data-r="score"><span>Pasture</span><b>-</b></div><div class="horse-stat"><span>Best</span><b>${p.best}</b></div></div>
        <div class="horse-stars"></div>
        <div class="horse-fences"></div>
        <div class="horse-note"></div>
        <div class="horse-grid">
        <button class="horse-btn gate dim" data-a="gate">Close the gate</button>
        <div class="horse-row"><button class="horse-btn" data-a="undo" aria-label="Undo">${ICON.undo}</button><button class="horse-btn" data-a="reset" aria-label="Reset">${ICON.reset}</button><button class="horse-btn on" data-a="eye" aria-label="Preview">${ICON.eye}</button></div>
        </div>
      </div>`;
    root.appendChild(wrap);
    const cv = wrap.querySelector('canvas'), ctx = cv.getContext('2d'), boardEl = wrap.querySelector('.horse-board');
    const $ = (q) => wrap.querySelector(q);
    const notes = [];
    notes.push(`Tap grass to place or lift a fence.`);
    if (p.horses.length > 1) notes.push('Both horses must share one pasture.');
    if (p.fruit.some(Boolean)) notes.push(`Apples are worth +${FRUIT_BONUS}.`);
    $('.horse-note').textContent = notes.join(' ');

    let walls = new Uint8Array(p.n), placedAt = new Float64Array(p.n), hist = [], preview = true, done = false, solvedAt = 0, taps = 0;
    let ev = evaluateHorse(p, walls);
    let ts = 20, dpr = 1, ox = 0, oy = 0, land = null, raf = 0, last = 0;
    const used = () => walls.reduce((a, b) => a + b, 0);

    function refresh() {
      ev = evaluateHorse(p, walls);
      const sc = $('[data-r=score]'); sc.classList.toggle('esc', ev.state !== 'enclosed'); sc.classList.toggle('ok', ev.state === 'enclosed');
      sc.querySelector('b').textContent = ev.state === 'enclosed' ? ev.score : ev.state === 'split' ? 'Apart' : 'Escaping';
      const stars = ev.state === 'enclosed' ? starsFor(ev.score, p.best) : 0;
      $('.horse-stars').innerHTML = [1, 2, 3].map(i => ICON.star(i <= stars)).join('');
      const u = used(); $('.horse-fences').innerHTML = Array.from({ length: p.k }, (_, i) => `<i class="${i < u ? 'used' : ''}"></i>`).join('');
      $('[data-a=gate]').classList.toggle('dim', !(ev.state === 'enclosed' && stars >= 1));
    }

    function layout() {
      const W = root.clientWidth, H = root.clientHeight; if (!W || !H) return;
      const isLand = W > H * 1.15; wrap.className = 'horse-wrap ' + (isLand ? 'land' : 'port');
      const bw = boardEl.clientWidth - 8, bh = boardEl.clientHeight - 8;
      ts = Math.max(8, Math.floor(Math.min(bw / p.w, bh / p.h)));
      dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.style.width = ts * p.w + 'px'; cv.style.height = ts * p.h + 'px';
      cv.width = Math.round(ts * p.w * dpr); cv.height = Math.round(ts * p.h * dpr);
      buildLand();
    }
    const isLandT = (x, y) => x < 0 || y < 0 || x >= p.w || y >= p.h || p.cell[y * p.w + x] !== 1;
    function landPath(c, x, y, s) {
      const r = s * 0.34, X = x * s, Y = y * s;
      const tl = !isLandT(x - 1, y) && !isLandT(x, y - 1), tr = !isLandT(x + 1, y) && !isLandT(x, y - 1);
      const bl = !isLandT(x - 1, y) && !isLandT(x, y + 1), br = !isLandT(x + 1, y) && !isLandT(x, y + 1);
      c.beginPath();
      c.moveTo(X + (tl ? r : 0), Y); c.lineTo(X + s - (tr ? r : 0), Y); if (tr) c.quadraticCurveTo(X + s, Y, X + s, Y + r);
      c.lineTo(X + s, Y + s - (br ? r : 0)); if (br) c.quadraticCurveTo(X + s, Y + s, X + s - r, Y + s);
      c.lineTo(X + (bl ? r : 0), Y + s); if (bl) c.quadraticCurveTo(X, Y + s, X, Y + s - r);
      c.lineTo(X, Y + (tl ? r : 0)); if (tl) c.quadraticCurveTo(X, Y, X + r, Y);
      c.closePath();
    }
    function buildLand() {
      land = document.createElement('canvas'); land.width = cv.width; land.height = cv.height;
      const c = land.getContext('2d'); c.scale(dpr, dpr); const s = ts;
      // sandy rim
      c.fillStyle = '#cdb77c'; c.strokeStyle = '#cdb77c'; c.lineWidth = s * 0.16; c.lineJoin = 'round';
      for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (p.cell[y * p.w + x] !== 1) { landPath(c, x, y, s); c.fill(); c.stroke(); }
      c.strokeStyle = 'rgba(255,245,210,.35)'; c.lineWidth = s * 0.05;
      for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (p.cell[y * p.w + x] !== 1) { c.save(); c.translate(0, 0); landPath(c, x, y, s); c.lineWidth = s * 0.2; c.strokeStyle = 'rgba(120,96,50,.25)'; c.stroke(); c.restore(); }
      // grass
      for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
        const i = y * p.w + x; if (p.cell[i] === 1) continue;
        const v = hash(x, y), chk = (x + y) & 1;
        const g = c.createLinearGradient(x * s, y * s, x * s, (y + 1) * s);
        const l = 34 + v * 5 - chk * 2.5;
        g.addColorStop(0, `hsl(${98 + v * 10},48%,${l + 3}%)`); g.addColorStop(1, `hsl(${100 + v * 8},50%,${l - 3}%)`);
        c.fillStyle = g; landPath(c, x, y, s); c.fill();
        c.save(); landPath(c, x, y, s); c.clip();
        for (let k = 0; k < 7; k++) { const a = hash(i, k * 3 + 1), b = hash(i, k * 3 + 2); c.fillStyle = a > 0.5 ? 'rgba(255,255,190,.06)' : 'rgba(0,40,0,.09)'; c.beginPath(); c.arc(x * s + a * s, y * s + b * s, s * (0.08 + hash(i, k) * 0.12), 0, 7); c.fill(); }
        const nb = Math.max(4, Math.round(s / 3.2));
        c.lineCap = 'round';
        for (let k = 0; k < nb; k++) {
          const a = hash(i, 50 + k), b = hash(i, 90 + k), d = hash(i, 130 + k);
          const bx = x * s + a * s, by = y * s + (0.25 + b * 0.8) * s, len = s * (0.1 + d * 0.16), lean = (hash(i, 170 + k) - 0.5) * s * 0.15;
          c.strokeStyle = d > 0.55 ? `hsla(${88 + d * 20},60%,${52 + a * 10}%,.8)` : `hsla(${105 + a * 10},55%,${22 + b * 6}%,.75)`;
          c.lineWidth = Math.max(0.8, s / 30);
          c.beginPath(); c.moveTo(bx, by); c.quadraticCurveTo(bx + lean * 0.3, by - len * 0.6, bx + lean, by - len); c.stroke();
        }
        c.restore();
        if (p.cell[i] === 2) drawRock(c, x, y, s, i);
        if (p.fruit[i]) drawApple(c, (x + 0.5) * s, (y + 0.55) * s, s);
      }
    }
    function drawRock(c, x, y, s, i) {
      const cx = (x + 0.5) * s, cy = (y + 0.56) * s;
      c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(cx + s * 0.03, cy + s * 0.22, s * 0.4, s * 0.12, 0, 0, 7); c.fill();
      const pts = []; for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2, rr = s * (0.34 + hash(i, 200 + k) * 0.08); pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.78 - s * 0.02]); }
      const g = c.createLinearGradient(cx - s * 0.3, cy - s * 0.35, cx + s * 0.3, cy + s * 0.3); g.addColorStop(0, '#a8a99e'); g.addColorStop(0.55, '#77786f'); g.addColorStop(1, '#4b4c46');
      c.fillStyle = g; c.beginPath(); pts.forEach(([px, py], k) => k ? c.lineTo(px, py) : c.moveTo(px, py)); c.closePath(); c.fill();
      c.strokeStyle = '#33342f'; c.lineWidth = Math.max(1, s / 22); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,.25)'; c.beginPath(); c.moveTo(cx - s * 0.2, cy - s * 0.12); c.quadraticCurveTo(cx - s * 0.05, cy - s * 0.26, cx + s * 0.12, cy - s * 0.2); c.stroke();
      c.strokeStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.moveTo(cx + s * 0.02, cy - s * 0.05); c.lineTo(cx + s * 0.1, cy + s * 0.12); c.stroke();
      c.fillStyle = 'rgba(110,160,70,.7)'; c.beginPath(); c.ellipse(cx - s * 0.15, cy + s * 0.18, s * 0.08, s * 0.04, 0.3, 0, 7); c.fill();
    }
    function drawApple(c, cx, cy, s) {
      const r = s * 0.2;
      c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.ellipse(cx, cy + r * 1.05, r * 0.9, r * 0.3, 0, 0, 7); c.fill();
      const g = c.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.1, cx, cy, r * 1.1); g.addColorStop(0, '#ff8a6e'); g.addColorStop(0.5, '#d8322b'); g.addColorStop(1, '#8e1717');
      c.fillStyle = g; c.beginPath(); c.moveTo(cx, cy - r * 0.7);
      c.bezierCurveTo(cx + r * 0.6, cy - r * 1.2, cx + r * 1.3, cy - r * 0.2, cx + r * 0.75, cy + r * 0.7);
      c.bezierCurveTo(cx + r * 0.45, cy + r * 1.1, cx + r * 0.1, cy + r, cx, cy + r * 0.85);
      c.bezierCurveTo(cx - r * 0.1, cy + r, cx - r * 0.45, cy + r * 1.1, cx - r * 0.75, cy + r * 0.7);
      c.bezierCurveTo(cx - r * 1.3, cy - r * 0.2, cx - r * 0.6, cy - r * 1.2, cx, cy - r * 0.7); c.fill();
      c.strokeStyle = '#4a2c12'; c.lineWidth = Math.max(1, s / 22); c.beginPath(); c.moveTo(cx, cy - r * 0.6); c.lineTo(cx + r * 0.1, cy - r * 1.15); c.stroke();
      c.fillStyle = '#5fae3a'; c.beginPath(); c.ellipse(cx + r * 0.45, cy - r * 1.05, r * 0.38, r * 0.16, -0.5, 0, 7); c.fill();
      c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.ellipse(cx - r * 0.4, cy - r * 0.25, r * 0.14, r * 0.22, 0.4, 0, 7); c.fill();
    }

    function drawWater(t) {
      const s = ts, W = p.w * s, H = p.h * s;
      const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#1f6a80'); g.addColorStop(1, '#16475c');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.lineCap = 'round';
      for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
        const i = y * p.w + x; if (p.cell[i] !== 1) continue;
        for (let k = 0; k < 2; k++) {
          const ph = hash(i, 300 + k) * 6.28, sp = 0.6 + hash(i, 310 + k) * 0.6;
          const a = 0.5 + 0.5 * Math.sin(t * sp + ph);
          const yy = (y + 0.25 + k * 0.45 + hash(i, 320 + k) * 0.15) * s;
          const xx = (x + 0.15 + hash(i, 330 + k) * 0.3) * s + Math.sin(t * 0.8 + ph) * s * 0.08;
          ctx.strokeStyle = `rgba(190,240,255,${0.08 + a * 0.28})`; ctx.lineWidth = Math.max(1, s / 18);
          ctx.beginPath(); ctx.moveTo(xx, yy); ctx.quadraticCurveTo(xx + s * 0.15, yy - s * 0.07, xx + s * 0.32, yy); ctx.stroke();
        }
        const ph = hash(i, 340) * 6.28; const a = Math.max(0, Math.sin(t * 1.3 + ph)) ** 6;
        if (a > 0.05) { ctx.fillStyle = `rgba(230,255,255,${a * 0.6})`; ctx.beginPath(); ctx.arc((x + hash(i, 341)) * s, (y + hash(i, 342)) * s, s * 0.04, 0, 7); ctx.fill(); }
      }
    }
    function drawFences(now) {
      const s = ts, W = (x, y) => x >= 0 && y >= 0 && x < p.w && y < p.h && walls[y * p.w + x];
      const segs = [];
      for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (walls[y * p.w + x]) {
        let any = false;
        if (W(x + 1, y)) { segs.push([x, y, x + 1, y]); any = true; }
        if (W(x, y + 1)) { segs.push([x, y, x, y + 1]); any = true; }
        if (W(x + 1, y + 1) && !W(x + 1, y) && !W(x, y + 1)) { segs.push([x, y, x + 1, y + 1]); any = true; }
        if (W(x - 1, y + 1) && !W(x - 1, y) && !W(x, y + 1)) { segs.push([x, y, x - 1, y + 1]); any = true; }
        if (!any && !W(x - 1, y) && !W(x, y - 1) && !W(x - 1, y - 1) && !W(x + 1, y - 1)) segs.push([x - 0.32, y, x + 0.32, y, 1]);
      }
      const rail = (lw, col, off) => {
        ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round';
        for (const [x1, y1, x2, y2] of segs) {
          ctx.beginPath();
          for (const h of [-0.16, 0.04]) { ctx.moveTo((x1 + 0.5) * s, (y1 + 0.5 + h) * s + off); ctx.lineTo((x2 + 0.5) * s, (y2 + 0.5 + h) * s + off); }
          ctx.stroke();
        }
      };
      rail(s * 0.13, 'rgba(0,0,0,.28)', s * 0.18);
      rail(s * 0.12, '#3a2412', 0);
      rail(s * 0.07, '#a26c34', 0);
      rail(s * 0.025, 'rgba(255,220,160,.45)', -s * 0.015);
      for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
        const i = y * p.w + x; if (!walls[i]) continue;
        const age = Math.min(1, (now - placedAt[i]) / 180), sc = age < 1 ? 0.6 + 0.4 * Math.sin(age * Math.PI / 2) * 1.08 : 1;
        const cx = (x + 0.5) * s, cy = (y + 0.5) * s, pw = s * 0.2 * sc, ph = s * 0.5 * sc;
        ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(cx + s * 0.05, cy + s * 0.27, pw * 0.9, s * 0.07, 0, 0, 7); ctx.fill();
        const g = ctx.createLinearGradient(cx - pw / 2, 0, cx + pw / 2, 0); g.addColorStop(0, '#c48a4a'); g.addColorStop(1, '#6e4320');
        ctx.fillStyle = '#2e1c0e'; ctx.fillRect(cx - pw / 2 - 1, cy - ph * 0.62 - 1, pw + 2, ph + 2);
        ctx.fillStyle = g; ctx.fillRect(cx - pw / 2, cy - ph * 0.62, pw, ph);
        ctx.fillStyle = '#e0b57a'; ctx.fillRect(cx - pw / 2, cy - ph * 0.62, pw, Math.max(1.5, s * 0.05));
      }
    }
    function drawOverlay(t) {
      const s = ts;
      if (ev.state === 'enclosed' || done) {
        const pulse = done ? 0.5 + 0.2 * Math.sin(t * 5) : 0.16 + 0.05 * Math.sin(t * 2.2);
        ctx.fillStyle = done ? `rgba(255,214,120,${pulse * 0.6})` : `rgba(190,255,150,${pulse})`;
        const inR = new Uint8Array(p.n); for (const v of ev.region) inR[v] = 1;
        for (const v of ev.region) { const x = v % p.w, y = (v / p.w) | 0; ctx.fillRect(x * s, y * s, s, s); }
        ctx.strokeStyle = done ? '#ffe39a' : 'rgba(210,255,170,.8)'; ctx.lineWidth = Math.max(1.5, s / 14); ctx.beginPath();
        for (const v of ev.region) { const x = v % p.w, y = (v / p.w) | 0;
          if (y === 0 || !inR[v - p.w]) { ctx.moveTo(x * s, y * s); ctx.lineTo((x + 1) * s, y * s); }
          if (y === p.h - 1 || !inR[v + p.w]) { ctx.moveTo(x * s, (y + 1) * s); ctx.lineTo((x + 1) * s, (y + 1) * s); }
          if (x === 0 || !inR[v - 1]) { ctx.moveTo(x * s, y * s); ctx.lineTo(x * s, (y + 1) * s); }
          if (x === p.w - 1 || !inR[v + 1]) { ctx.moveTo((x + 1) * s, y * s); ctx.lineTo((x + 1) * s, (y + 1) * s); } }
        ctx.stroke();
      } else if (ev.state === 'escape' && ev.path.length) {
        const pts = ev.path.map(v => [((v % p.w) + 0.5) * s, (((v / p.w) | 0) + 0.5) * s]);
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(80,0,0,.35)'; ctx.lineWidth = s * 0.22; ctx.beginPath(); pts.forEach(([x, y], k) => k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
        ctx.setLineDash([s * 0.18, s * 0.16]); ctx.lineDashOffset = -t * s * 0.9;
        ctx.strokeStyle = 'rgba(255,110,90,.95)'; ctx.lineWidth = s * 0.1; ctx.beginPath(); pts.forEach(([x, y], k) => k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
        ctx.setLineDash([]);
        const [ex, ey] = pts[pts.length - 1], a = 0.5 + 0.5 * Math.sin(t * 6);
        ctx.strokeStyle = `rgba(255,90,70,${0.5 + a * 0.5})`; ctx.lineWidth = Math.max(2, s / 10);
        ctx.strokeRect(ex - s * 0.42, ey - s * 0.42, s * 0.84, s * 0.84);
      } else if (ev.state === 'split') {
        ctx.fillStyle = 'rgba(255,140,90,.15)'; for (const v of ev.region) { const x = v % p.w, y = (v / p.w) | 0; ctx.fillRect(x * s, y * s, s, s); }
      }
    }
    function frame(now) {
      raf = requestAnimationFrame(frame);
      if (now - last < 32) return; last = now;
      if (!land) return;
      const t = now / 1000;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawWater(t);
      ctx.drawImage(land, 0, 0, land.width / dpr, land.height / dpr);
      if (preview || done) drawOverlay(t);
      drawFences(now);
      p.horses.forEach((hh, k) => {
        const x = hh % p.w, y = (hh / p.w) | 0;
        let face = k ? -1 : 1;
        if (ev.state === 'escape' && ev.path.length > 1 && k === 0) { const nx = ev.path[1] % p.w; face = nx < x ? -1 : nx > x ? 1 : face; }
        const hop = done ? Math.abs(Math.sin((now - solvedAt) / 160)) * Math.max(0, 1 - (now - solvedAt) / 1600) : 0;
        drawHorse(ctx, (x + 0.5) * ts, (y + 0.5) * ts, ts * 1.4, t + k * 1.7, face, COATS[k], hop);
      });
    }

    // input
    let paint = null;
    function tileAt(e) { const r = cv.getBoundingClientRect(); const x = Math.floor((e.clientX - r.left) / ts), y = Math.floor((e.clientY - r.top) / ts); return x >= 0 && y >= 0 && x < p.w && y < p.h ? y * p.w + x : -1; }
    function setWall(i, on, quiet) {
      if (!!walls[i] === on) return true;
      if (on && used() >= p.k) { if (!quiet) { api.sfx && api.sfx('error'); api.toast && api.toast('No fences left. Lift one first.'); } return false; }
      walls[i] = on ? 1 : 0; placedAt[i] = performance.now(); hist.push(i); taps++;
      api.sfx && api.sfx(on ? 'place' : 'undo'); refresh(); return true;
    }
    function onDown(e) {
      if (done) return; const i = tileAt(e); if (i < 0) return;
      e.preventDefault();
      if (!canWall(p, i)) {
        if (p.cell[i] === 1) api.toast && api.toast('Fences cannot stand in water.');
        else if (p.cell[i] === 2) api.toast && api.toast('A rock already blocks this spot.');
        else if (p.fruit[i]) api.toast && api.toast('Leave the apple for the horse.');
        else api.toast && api.toast('That is the horse!');
        api.sfx && api.sfx('error'); return;
      }
      paint = { on: !walls[i], last: i }; setWall(i, paint.on);
      try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    }
    function onMove(e) { if (!paint || done) return; const i = tileAt(e); if (i < 0 || i === paint.last) return; paint.last = i; if (canWall(p, i)) setWall(i, paint.on, true); }
    function onUp() { paint = null; }
    cv.addEventListener('pointerdown', onDown); cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerup', onUp); cv.addEventListener('pointercancel', onUp);
    wrap.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
      if (a === 'eye') { preview = !preview; b.classList.toggle('on', preview); api.sfx && api.sfx('tap'); return; }
      if (done) return;
      if (a === 'undo') { if (!hist.length) return; const i = hist.pop(); walls[i] ^= 1; placedAt[i] = performance.now(); api.sfx && api.sfx('undo'); refresh(); }
      if (a === 'reset') { walls.fill(0); hist = []; api.sfx && api.sfx('undo'); refresh(); }
      if (a === 'gate') {
        if (ev.state === 'escape') { api.sfx && api.sfx('error'); api.toast && api.toast('The horse can still escape! Follow the red trail.'); preview = true; $('[data-a=eye]').classList.add('on'); return; }
        if (ev.state === 'split') { api.sfx && api.sfx('error'); api.toast && api.toast('The horses must share one pasture.'); return; }
        const st = starsFor(ev.score, p.best);
        if (st < 1) { api.sfx && api.sfx('error'); api.toast && api.toast(`Too small: ${ev.score} of ${p.best}. Aim for at least ${Math.ceil(p.best * 0.6)}.`); return; }
        done = true; solvedAt = performance.now(); api.sfx && api.sfx('win');
        api.toast && api.toast(st === 3 ? `Perfect pasture! ${ev.score} / ${p.best}` : `Pasture ${ev.score} / best ${p.best}`);
        setTimeout(() => api.solve({ moves: taps, stars: st }), 900);
      }
    });
    const ro = new ResizeObserver(() => layout()); ro.observe(root);
    layout(); refresh(); raf = requestAnimationFrame(frame);
    return { destroy() { cancelAnimationFrame(raf); ro.disconnect(); wrap.remove(); } };
  }
};
