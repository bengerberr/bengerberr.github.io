// ---------- logic helpers (exported for tests) ----------
export function parseSoko(level) {
  const rows = level.m.split('/');
  const h = rows.length, w = Math.max(...rows.map(r => r.length)), n = w * h;
  const wall = new Uint8Array(n), goal = new Uint8Array(n), boxes = []; let player = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = rows[y][x] || ' ', i = y * w + x;
    if (c === '#') wall[i] = 1;
    if (c === '.' || c === '*' || c === '+') goal[i] = 1;
    if (c === '$' || c === '*') boxes.push(i);
    if (c === '@' || c === '+') player = i;
  }
  // inside = reachable from player through non-walls
  const inside = new Uint8Array(n), q = [player]; inside[player] = 1;
  for (let k = 0; k < q.length; k++) { const v = q[k], x = v % w; for (const u of [x > 0 ? v - 1 : -1, x < w - 1 ? v + 1 : -1, v - w, v + w]) if (u >= 0 && u < n && !wall[u] && !inside[u]) { inside[u] = 1; q.push(u); } }
  return { w, h, n, wall, goal, boxes, player, inside, par: level.par };
}
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export function step(p, st, d) { // st: {player, boxes:Set}; returns {player, from, to} or null
  const [dx, dy] = DIRS[d], x = st.player % p.w, y = (st.player / p.w) | 0, nx = x + dx, ny = y + dy;
  if (nx < 0 || ny < 0 || nx >= p.w || ny >= p.h) return null;
  const t = ny * p.w + nx; if (p.wall[t]) return null;
  if (st.boxes.has(t)) {
    const bx = nx + dx, by = ny + dy; if (bx < 0 || by < 0 || bx >= p.w || by >= p.h) return null;
    const b = by * p.w + bx; if (p.wall[b] || st.boxes.has(b)) return null;
    return { player: t, from: t, to: b };
  }
  return { player: t, from: -1, to: -1 };
}
export function isSolved(p, boxes) { for (const b of boxes) if (!p.goal[b]) return false; return true; }
export function starsFor(pushes, par) { return pushes <= par ? 3 : pushes <= Math.floor(par * 1.5) ? 2 : 1; }

// LEVELS-BEGIN
const LEVELS = [
  { par: 8, m: '#######/##  ###/#    .#/#  #$ #/#  #@##/#######' },
  { par: 12, m: '########/#  #   #/#     ##/#. #   #/# $#   #/##@# ###/########' },
  { par: 15, m: '########/#  ##  #/## ##$.#/#   #  #/#  @#  #/##     #/##  #  #/########' },
  { par: 10, m: '#######/#.   ##/#     #/# $   #/###$  #/#@   .#/#######' },
  { par: 16, m: '########/#####  #/# $ $  #/#      #/# . @  #/#.   ###/########' },
  { par: 21, m: '########/#  ..  #/##$#   #/#@ ## ##/# $ # ##/#      #/#     ##/########' },
  { par: 18, m: '########/#     +#/#   ####/# $$   #/## $  .#/#   . ##/########' },
  { par: 24, m: '########/#   ####/# $@$  #/# $#  .#/#      #/###.   #/#   . ##/########' },
  { par: 29, m: '#########/##. #####/#   ## .#/#    #$ #/#     $.#/#   ##$@#/#  ###  #/#########' },
  { par: 28, m: '#########/#  # . ##/#      .#/# $##   #/# $  #  #/# $  #  #/#  ## @ #/####.   #/#########' },
  { par: 28, m: '#########/#    $+##/#  $$   #/#   $ . #/#  ##   #/#    #. #/#  ##.  #/#########' },
  { par: 28, m: '#########/##      #/# $$$ . #/# $     #/# ###  .#/#       #/###   @ #/# ..    #/#########' },
  { par: 32, m: '##########/###      #/#   $$ $ #/#.#  # $ #/# #  ##  #/#  . @####/#        #/###. .   #/##########' },
  { par: 38, m: '#########/##.     #/#    .#*#/#. ######/# @  $  #/#  . $  #/# $  $  #/### ##  #/#########' },
  { par: 30, m: '##########/# .  +  ##/# $#$#####/##  $ # ##/## $  # ##/# $    . #/#.       #/## #  .  #/##########' },
  { par: 37, m: '##########/###     ##/# $$  #  #/#  $ ##  #/#  $    .#/# #      #/#.   #.  #/#$## #.#.#/#  @##  ##/##########' },
  { par: 32, m: '##########/##    .. #/#  ##$#  #/# . # $. #/#.     #.#/#  #  $$$#/###@#$   #/#     ####/##########' },
  { par: 29, m: '#########/####   .#/#.      #/#  . .# #/#$ #    #/# $@$   #/#. *$ $ #/##  #####/#########' },
];
// LEVELS-END
function hash(i, j) { let h = (i * 374761393 + j * 668265263) ^ 0x2c1b3c6d; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
const CSS = `
.sokoban-wrap{position:absolute;inset:0;display:flex;gap:10px;padding:8px;box-sizing:border-box;font-family:'Nunito',system-ui,sans-serif;color:var(--pz-ink,#f2e9d0);user-select:none;-webkit-user-select:none}
.sokoban-wrap.land{flex-direction:row}.sokoban-wrap.port{flex-direction:column}
.sokoban-board{flex:1;min-width:0;min-height:0;display:flex;align-items:center;justify-content:center}
.sokoban-board canvas{touch-action:none;display:block}
.sokoban-panel{flex:none;display:flex;gap:8px;background:linear-gradient(180deg,var(--pz-panel,#15292f),#10232a);border:1px solid var(--pz-line,#2b4a52);border-radius:12px;padding:8px;box-sizing:border-box}
.sokoban-wrap.land .sokoban-panel{flex-direction:column;width:196px;justify-content:center;align-items:stretch}
.sokoban-wrap.port .sokoban-panel{flex-direction:row;align-items:center;justify-content:center;width:100%;max-width:520px;align-self:center}
.sokoban-col{display:flex;flex-direction:column;gap:8px;flex:1;min-width:0}
.sokoban-stats{display:flex;gap:5px}
.sokoban-stat{flex:1;background:#0c1a1f;border:1px solid var(--pz-line,#2b4a52);border-radius:8px;padding:3px 2px;text-align:center;min-width:0}
.sokoban-stat b{display:block;font-family:'Cinzel',serif;font-size:19px;line-height:1.15;color:var(--pz-ink,#f2e9d0)}
.sokoban-stat.par b{color:var(--pz-gold,#e7b24c)}
.sokoban-stat span{font-size:10px;letter-spacing:.06em;text-transform:uppercase;color:var(--pz-dim,#9fb3ad)}
.sokoban-pad{display:grid;grid-template-columns:repeat(3,46px);grid-template-rows:repeat(3,46px);gap:4px;align-self:center;flex:none}
.sokoban-btn{min-height:40px;border-radius:9px;border:1px solid var(--pz-line,#2b4a52);background:linear-gradient(#1d3940,#132b31);color:var(--pz-ink,#f2e9d0);font:600 14px 'Nunito',system-ui,sans-serif;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:5px;padding:0 6px;touch-action:none}
.sokoban-btn:active,.sokoban-btn.held{filter:brightness(1.35);border-color:var(--pz-teal,#52d6c4)}
.sokoban-btn svg{width:20px;height:20px}
.sokoban-pad .sokoban-btn{min-height:0;padding:0;color:var(--pz-teal,#52d6c4)}
.sokoban-pad .c{border-radius:50%;margin:9px;background:radial-gradient(#2b4a52,#10232a);border:1px solid var(--pz-line,#2b4a52)}
.sokoban-row{display:flex;gap:6px}.sokoban-row .sokoban-btn{flex:1}
.sokoban-wrap.short .sokoban-note{display:none}
.sokoban-wrap.short .sokoban-pad{grid-template-columns:repeat(3,42px);grid-template-rows:repeat(3,42px)}
.sokoban-note{font-size:11.5px;color:var(--pz-dim,#9fb3ad);text-align:center;line-height:1.25}
`;
const ARROW = (rot) => `<svg viewBox="0 0 24 24" style="transform:rotate(${rot}deg)"><path d="M12 4l8 10h-5v6H9v-6H4z" fill="currentColor"/></svg>`;
const ICON = {
  undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/></svg>',
  reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 109-9 9.7 9.7 0 00-6.7 2.8L3 8"/><path d="M3 3v5h5"/></svg>',
};
const RUNES = [ // little carved glyphs, unit square coords
  [[0.5, 0.2, 0.5, 0.8], [0.5, 0.4, 0.75, 0.25], [0.5, 0.55, 0.75, 0.4]],
  [[0.3, 0.2, 0.3, 0.8], [0.3, 0.2, 0.7, 0.45], [0.7, 0.45, 0.3, 0.6]],
  [[0.5, 0.2, 0.5, 0.8], [0.28, 0.35, 0.72, 0.65], [0.72, 0.35, 0.28, 0.65]],
  [[0.3, 0.8, 0.3, 0.2], [0.3, 0.2, 0.7, 0.8], [0.7, 0.8, 0.7, 0.2]],
  [[0.5, 0.2, 0.25, 0.5], [0.25, 0.5, 0.5, 0.8], [0.5, 0.8, 0.75, 0.5], [0.75, 0.5, 0.5, 0.2]],
  [[0.3, 0.2, 0.3, 0.8], [0.3, 0.5, 0.7, 0.2], [0.3, 0.5, 0.7, 0.8]],
];

export default {
  id: 'sokoban', title: 'Stones of the Old Temple',
  blurb: 'Push every rune-stone onto a glowing sigil. Stones can be pushed, never pulled, and only one at a time. Par counts pushes.',
  levels: LEVELS,
  mount(root, li, api) {
    if (!document.getElementById('sokoban-css')) { const st = document.createElement('style'); st.id = 'sokoban-css'; st.textContent = CSS; document.head.appendChild(st); }
    const lv = LEVELS[li], p = parseSoko(lv);
    const wrap = document.createElement('div'); wrap.className = 'sokoban-wrap land';
    wrap.innerHTML = `<div class="sokoban-board"><canvas></canvas></div>
     <div class="sokoban-panel">
      <div class="sokoban-col">
       <div class="sokoban-stats"><div class="sokoban-stat"><span>Moves</span><b data-r="m">0</b></div><div class="sokoban-stat"><span>Pushes</span><b data-r="p">0</b></div><div class="sokoban-stat par"><span>Par</span><b>${p.par}</b></div></div>
       <div class="sokoban-note">Par is counted in pushes. Tap a tile to walk there, swipe or use the pad to move.</div>
       <div class="sokoban-row"><button class="sokoban-btn" data-a="undo">${ICON.undo}Undo</button><button class="sokoban-btn" data-a="reset">${ICON.reset}Reset</button></div>
      </div>
      <div class="sokoban-pad">
       <span></span><button class="sokoban-btn" data-d="0" aria-label="Up">${ARROW(0)}</button><span></span>
       <button class="sokoban-btn" data-d="3" aria-label="Left">${ARROW(-90)}</button><span class="c"></span><button class="sokoban-btn" data-d="1" aria-label="Right">${ARROW(90)}</button>
       <span></span><button class="sokoban-btn" data-d="2" aria-label="Down">${ARROW(180)}</button><span></span>
      </div>
     </div>`;
    root.appendChild(wrap);
    const $ = (q) => wrap.querySelector(q);
    const cv = $('canvas'), ctx = cv.getContext('2d'), boardEl = $('.sokoban-board'), panel = $('.sokoban-panel'), col = $('.sokoban-col'), pad = $('.sokoban-pad');

    // visible cells: inside + walls touching inside (8-neighbourhood)
    const show = new Uint8Array(p.n);
    let x0 = p.w, x1 = 0, y0 = p.h, y1 = 0;
    for (let i = 0; i < p.n; i++) {
      const x = i % p.w, y = (i / p.w) | 0; let vis = p.inside[i];
      if (!vis && p.wall[i]) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < p.w && yy < p.h && p.inside[yy * p.w + xx]) vis = 1; }
      if (vis) { show[i] = 1; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
    const cols = x1 - x0 + 1, rows = y1 - y0 + 1;

    // state
    let player = p.player, boxes = p.boxes.slice(), moves = 0, pushes = 0, hist = [], done = false, facing = 2;
    const anim = { px: p.player % p.w, py: (p.player / p.w) | 0, bx: boxes.map(b => b % p.w), by: boxes.map(b => (b / p.w) | 0), from: null, t0: 0, walk: 0 };
    let queue = [], ts = 32, dpr = 1, D = 8, floorCache = null, raf = 0, last = 0, bump = null;
    const DUR = 115;
    const boxAt = (i) => boxes.indexOf(i);
    function updateStats() { $('[data-r=m]').textContent = moves; $('[data-r=p]').textContent = pushes; }

    function tryStep(d) {
      const st = { player, boxes: new Set(boxes) }; const r = step(p, st, d); facing = d;
      if (!r) { bump = { d, t0: performance.now() }; queue = []; return false; }
      hist.push({ player, boxes: boxes.slice(), moves, pushes });
      anim.from = { px: player % p.w, py: (player / p.w) | 0, bx: boxes.map(b => b % p.w), by: boxes.map(b => (b / p.w) | 0) }; anim.t0 = performance.now();
      player = r.player; moves++;
      if (r.from >= 0) { const k = boxAt(r.from); boxes[k] = r.to; pushes++; api.sfx && api.sfx(p.goal[r.to] ? 'good' : 'move'); }
      anim.walk++;
      updateStats();
      if (isSolved(p, boxes)) win();
      return true;
    }
    function win() {
      done = true; queue = [];
      const stars = starsFor(pushes, p.par);
      setTimeout(() => { api.sfx && api.sfx('win'); api.toast && api.toast(stars === 3 ? `Sealed in ${pushes} pushes. Par!` : `Sealed in ${pushes} pushes (par ${p.par})`); }, 150);
      setTimeout(() => api.solve({ moves, stars }), 900);
    }
    function busy() { return anim.from && performance.now() - anim.t0 < DUR; }
    function pump() { if (!busy() && queue.length && !done) tryStep(queue.shift()); }
    function move(d) { if (done) return; if (busy()) { if (queue.length < 2) queue.push(d); return; } queue = []; if (!tryStep(d)) api.sfx && api.sfx('bounce'); }
    function undo() {
      if (!hist.length || done) return; const h = hist.pop(); queue = [];
      player = h.player; boxes = h.boxes; moves = h.moves; pushes = h.pushes; anim.from = null; updateStats(); api.sfx && api.sfx('undo');
    }
    function reset() { if (done) return; if (!moves) return; hist.push({ player, boxes: boxes.slice(), moves, pushes }); player = p.player; boxes = p.boxes.slice(); moves = 0; pushes = 0; anim.from = null; queue = []; updateStats(); api.sfx && api.sfx('undo'); }
    function walkTo(target) {
      const prev = new Int32Array(p.n).fill(-1), q = [player]; prev[player] = player; const off = [-p.w, 1, p.w, -1];
      for (let k = 0; k < q.length && prev[target] < 0; k++) { const v = q[k]; for (let d = 0; d < 4; d++) { const u = v + off[d]; if (u >= 0 && u < p.n && p.inside[u] && !p.wall[u] && prev[u] < 0 && boxAt(u) < 0) { prev[u] = v; q.push(u); } } }
      if (prev[target] < 0) return false;
      const path = []; for (let v = target; v !== player; v = prev[v]) { const u = prev[v]; path.push(off.indexOf(v - u)); }
      queue = path.reverse(); pump(); return true;
    }

    function layout() {
      const W = root.clientWidth, H = root.clientHeight; if (!W || !H) return;
      const land = W > H * 1.15; wrap.className = 'sokoban-wrap ' + (land ? 'land' : 'port') + (land && H < 400 ? ' short' : '');
      const bw = boardEl.clientWidth - 4, bh = boardEl.clientHeight - 4;
      ts = Math.max(10, Math.floor(Math.min(bw / cols, bh / (rows + 0.35))));
      D = Math.round(ts * 0.22);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = ts * cols, ch = ts * rows + D;
      cv.style.width = cw + 'px'; cv.style.height = ch + 'px'; cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
      buildFloor();
    }
    const SX = (x) => (x - x0) * ts, SY = (y) => (y - y0) * ts + D;
    function buildFloor() {
      floorCache = document.createElement('canvas'); floorCache.width = cv.width; floorCache.height = cv.height;
      const c = floorCache.getContext('2d'); c.scale(dpr, dpr); const s = ts;
      for (let i = 0; i < p.n; i++) {
        if (!p.inside[i] || p.wall[i]) continue;
        const x = i % p.w, y = (i / p.w) | 0, X = SX(x), Y = SY(y), v = hash(x, y);
        const g = c.createLinearGradient(X, Y, X + s, Y + s); const l = 25 + v * 5;
        g.addColorStop(0, `hsl(${190 + v * 15},10%,${l + 4}%)`); g.addColorStop(1, `hsl(${195 + v * 10},12%,${l - 3}%)`);
        c.fillStyle = g; c.fillRect(X, Y, s, s);
        c.fillStyle = 'rgba(255,255,255,.07)'; c.fillRect(X + 1, Y + 1, s - 2, Math.max(1, s * 0.05)); c.fillRect(X + 1, Y + 1, Math.max(1, s * 0.05), s - 2);
        c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(X, Y + s - Math.max(1, s * 0.05), s, Math.max(1, s * 0.05)); c.fillRect(X + s - Math.max(1, s * 0.05), Y, Math.max(1, s * 0.05), s);
        for (let k = 0; k < 5; k++) { c.fillStyle = hash(i, k) > 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.07)'; c.beginPath(); c.arc(X + hash(i, k + 9) * s, Y + hash(i, k + 19) * s, s * (0.06 + hash(i, k + 29) * 0.1), 0, 7); c.fill(); }
        if (v > 0.82) { c.strokeStyle = 'rgba(0,0,0,.3)'; c.lineWidth = 1; c.beginPath(); c.moveTo(X + s * 0.2, Y + s * 0.3); c.lineTo(X + s * 0.45, Y + s * 0.45); c.lineTo(X + s * 0.5, Y + s * 0.75); c.stroke(); }
        else if (v < 0.12) { c.strokeStyle = 'rgba(160,200,200,.08)'; c.lineWidth = Math.max(1, s / 24); c.beginPath(); c.arc(X + s / 2, Y + s / 2, s * 0.22, 0, 7); c.stroke(); }
        // ambient occlusion from walls above/left
        if (y > 0 && p.wall[i - p.w]) { const gg = c.createLinearGradient(0, Y, 0, Y + s * 0.4); gg.addColorStop(0, 'rgba(0,0,0,.45)'); gg.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gg; c.fillRect(X, Y, s, s * 0.4); }
        if (x > 0 && p.wall[i - 1]) { const gg = c.createLinearGradient(X, 0, X + s * 0.25, 0); gg.addColorStop(0, 'rgba(0,0,0,.3)'); gg.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gg; c.fillRect(X, Y, s * 0.25, s); }
      }
    }
    function drawGoal(i, t) {
      const s = ts, x = i % p.w, y = (i / p.w) | 0, cx = SX(x) + s / 2, cy = SY(y) + s / 2;
      const filled = boxAt(i) >= 0, a = 0.55 + 0.25 * Math.sin(t * 2.4 + i);
      ctx.save();
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, s * 0.55); g.addColorStop(0, `rgba(231,178,76,${0.35 * a})`); g.addColorStop(1, 'rgba(231,178,76,0)');
      ctx.fillStyle = g; ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
      ctx.strokeStyle = `rgba(255,214,120,${0.5 + 0.4 * a})`; ctx.lineWidth = Math.max(1.2, s / 20);
      ctx.shadowColor = '#e7b24c'; ctx.shadowBlur = s * 0.25;
      ctx.beginPath(); ctx.arc(cx, cy, s * 0.32, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, s * 0.17, 0, 7); ctx.stroke();
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.3 * (filled ? 3 : 1));
      for (let k = 0; k < 4; k++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(0, -s * 0.36); ctx.lineTo(0, -s * 0.44); ctx.stroke(); ctx.beginPath(); ctx.arc(0, -s * 0.245, s * 0.025, 0, 7); ctx.fill && (ctx.fillStyle = ctx.strokeStyle, ctx.fill()); }
      ctx.restore(); ctx.restore();
    }
    function drawWall(x, y) {
      const s = ts, X = SX(x), Y = SY(y) - D, i = y * p.w + x, v = hash(x, y + 99);
      const below = y + 1 < p.h && p.wall[i + p.w] && show[i + p.w];
      if (!below) { // front face
        const g = ctx.createLinearGradient(0, Y + s, 0, Y + s + D); g.addColorStop(0, '#4b4436'); g.addColorStop(1, '#2a261e');
        ctx.fillStyle = g; ctx.fillRect(X, Y + s, s, D);
        ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(X + s * 0.5 - 0.5, Y + s, 1, D);
      }
      const g = ctx.createLinearGradient(X, Y, X, Y + s); g.addColorStop(0, `hsl(42,${14 + v * 8}%,${44 + v * 6}%)`); g.addColorStop(1, `hsl(40,${12 + v * 6}%,${34 + v * 5}%)`);
      ctx.fillStyle = g; ctx.fillRect(X, Y, s, s);
      // block seams
      ctx.strokeStyle = 'rgba(30,24,14,.55)'; ctx.lineWidth = Math.max(1, s / 28);
      ctx.beginPath();
      const off = (y & 1) ? 0.5 : 0;
      ctx.moveTo(X, Y + s * 0.5); ctx.lineTo(X + s, Y + s * 0.5);
      ctx.moveTo(X + s * (0.25 + off * 0.5), Y); ctx.lineTo(X + s * (0.25 + off * 0.5), Y + s * 0.5);
      ctx.moveTo(X + s * (0.75 - off * 0.5), Y + s * 0.5); ctx.lineTo(X + s * (0.75 - off * 0.5), Y + s);
      ctx.stroke();
      const W = (dx, dy) => { const xx = x + dx, yy = y + dy; return xx >= 0 && yy >= 0 && xx < p.w && yy < p.h && p.wall[yy * p.w + xx] && show[yy * p.w + xx]; };
      ctx.fillStyle = 'rgba(255,240,200,.18)';
      if (!W(0, -1)) ctx.fillRect(X, Y, s, Math.max(1.5, s * 0.07));
      if (!W(-1, 0)) ctx.fillRect(X, Y, Math.max(1.5, s * 0.06), s);
      ctx.fillStyle = 'rgba(0,0,0,.28)';
      if (!W(1, 0)) ctx.fillRect(X + s - Math.max(1.5, s * 0.06), Y, Math.max(1.5, s * 0.06), s + (below ? 0 : D));
      if (v > 0.7) { ctx.fillStyle = 'rgba(90,130,70,.35)'; ctx.beginPath(); ctx.ellipse(X + s * hash(x, y), Y + s * 0.9, s * 0.18, s * 0.07, 0, 0, 7); ctx.fill(); }
    }
    function drawStone(fx, fy, k, onGoal, t) {
      const s = ts, X = SX(fx) + s * 0.08, Y = SY(fy) + s * 0.08 - D * 0.45, w = s * 0.84, h = s * 0.8;
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(X + w / 2, SY(fy) + s * 0.86, w * 0.5, s * 0.12, 0, 0, 7); ctx.fill();
      const r = s * 0.12;
      const rr = (x, y, ww, hh) => { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + ww, y, x + ww, y + hh, r); ctx.arcTo(x + ww, y + hh, x, y + hh, r); ctx.arcTo(x, y + hh, x, y, r); ctx.arcTo(x, y, x + ww, y, r); ctx.closePath(); };
      ctx.fillStyle = onGoal ? '#2f5a5a' : '#4c4a44'; rr(X, Y + D * 0.45, w, h); ctx.fill();
      const g = ctx.createLinearGradient(X, Y, X + w, Y + h); g.addColorStop(0, onGoal ? '#9fd8cf' : '#bdb6a2'); g.addColorStop(1, onGoal ? '#4f8f88' : '#7d7766');
      ctx.fillStyle = g; rr(X, Y, w, h * 0.9); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = Math.max(1, s / 30); ctx.stroke();
      ctx.save();
      const glow = onGoal ? 0.75 + 0.25 * Math.sin(t * 3 + k) : 0;
      ctx.strokeStyle = onGoal ? `rgba(200,255,245,${0.8 + glow * 0.2})` : 'rgba(40,34,26,.75)'; ctx.lineWidth = Math.max(1.5, s / 13); ctx.lineCap = 'round';
      if (onGoal) { ctx.shadowColor = '#52d6c4'; ctx.shadowBlur = s * 0.35 * glow; }
      const R = RUNES[k % RUNES.length], gx = X + w * 0.18, gy = Y + h * 0.1, gs = w * 0.64;
      ctx.beginPath(); for (const [a, b, c2, d] of R) { ctx.moveTo(gx + a * gs, gy + b * gs * 0.95); ctx.lineTo(gx + c2 * gs, gy + d * gs * 0.95); } ctx.stroke();
      if (!onGoal) { ctx.strokeStyle = 'rgba(255,250,230,.18)'; ctx.lineWidth = Math.max(1, s / 30); ctx.beginPath(); for (const [a, b, c2, d] of R) { ctx.moveTo(gx + a * gs + 1, gy + b * gs * 0.95 + 1); ctx.lineTo(gx + c2 * gs + 1, gy + d * gs * 0.95 + 1); } ctx.stroke(); }
      ctx.restore();
    }
    function drawExplorer(fx, fy, t, walking) {
      const s = ts, cx = SX(fx) + s / 2, cy = SY(fy) + s / 2, step = walking ? Math.sin(walking * Math.PI) : 0;
      const bob = Math.sin(t * 2.2) * s * 0.012 - Math.abs(step) * s * 0.04;
      ctx.save(); ctx.translate(cx, cy); ctx.scale(1.18, 1.18); ctx.translate(0, -s * 0.04);
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(0, s * 0.33, s * 0.24, s * 0.08, 0, 0, 7); ctx.fill();
      const side = facing === 1 ? 1 : facing === 3 ? -1 : 0;
      // legs
      ctx.fillStyle = '#3b2d1f';
      const ls = step * s * 0.06;
      ctx.fillRect(-s * 0.1 + ls * (side ? 1 : 0), s * 0.12 - (side ? 0 : ls), s * 0.08, s * 0.2);
      ctx.fillRect(s * 0.02 - ls * (side ? 1 : 0), s * 0.12 + (side ? 0 : ls), s * 0.08, s * 0.2);
      ctx.translate(0, bob);
      // backpack (behind when facing down / side)
      const pack = () => { ctx.fillStyle = '#7a5530'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-s * 0.15 - side * s * 0.12, -s * 0.1, s * 0.3, s * 0.26, s * 0.05) : ctx.rect(-s * 0.15, -s * 0.1, s * 0.3, s * 0.26); ctx.fill(); ctx.fillStyle = '#5a3c1f'; ctx.fillRect(-s * 0.12 - side * s * 0.12, -s * 0.02, s * 0.24, s * 0.04); };
      if (facing !== 0) pack();
      // body
      const g = ctx.createLinearGradient(0, -s * 0.12, 0, s * 0.18); g.addColorStop(0, '#5f8a4a'); g.addColorStop(1, '#3f6431');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(side * s * 0.02, s * 0.03, s * 0.16, s * 0.17, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#7a4d26'; ctx.fillRect(-s * 0.16, s * 0.07, s * 0.32, s * 0.04);
      if (facing === 0) pack();
      // arms
      ctx.strokeStyle = '#e0b48a'; ctx.lineWidth = s * 0.06; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-s * 0.15, -s * 0.02); ctx.lineTo(-s * 0.19, s * 0.1 + step * s * 0.03); ctx.moveTo(s * 0.15, -s * 0.02); ctx.lineTo(s * 0.19, s * 0.1 - step * s * 0.03); ctx.stroke();
      // head
      ctx.fillStyle = '#e8bf95'; ctx.beginPath(); ctx.arc(side * s * 0.03, -s * 0.2, s * 0.12, 0, 7); ctx.fill();
      if (facing !== 0) { ctx.fillStyle = '#1b130c'; const ex = side * s * 0.06; if (side) { ctx.beginPath(); ctx.arc(ex + side * s * 0.03, -s * 0.19, s * 0.018, 0, 7); ctx.fill(); } else { ctx.beginPath(); ctx.arc(-s * 0.04, -s * 0.18, s * 0.018, 0, 7); ctx.arc(s * 0.04, -s * 0.18, s * 0.018, 0, 7); ctx.fill(); } }
      // hat
      ctx.fillStyle = '#9c7440'; ctx.beginPath(); ctx.ellipse(side * s * 0.03, -s * 0.25, s * 0.2, s * 0.065, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#b58a4f'; ctx.beginPath(); ctx.ellipse(side * s * 0.03, -s * 0.3, s * 0.11, s * 0.08, 0, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#5a3c1f'; ctx.fillRect(side * s * 0.03 - s * 0.11, -s * 0.3, s * 0.22, s * 0.025);
      ctx.restore();
    }
    function frame(now) {
      raf = requestAnimationFrame(frame);
      pump();
      if (now - last < 30 && !busy()) return; last = now;
      if (!floorCache) return;
      const t = now / 1000;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.drawImage(floorCache, 0, 0, cv.width / dpr, cv.height / dpr);
      for (let i = 0; i < p.n; i++) if (p.goal[i]) drawGoal(i, t);
      // interpolated positions
      let k = 1; if (anim.from) { k = Math.min(1, (now - anim.t0) / DUR); if (k >= 1) anim.from = null; }
      const e = k * k * (3 - 2 * k), L = (a, b) => a + (b - a) * e;
      let px = player % p.w, py = (player / p.w) | 0;
      if (anim.from) { px = L(anim.from.px, px); py = L(anim.from.py, py); }
      if (bump && now - bump.t0 < 160) { const a = Math.sin((now - bump.t0) / 160 * Math.PI) * 0.12; px += DIRS[bump.d][0] * a; py += DIRS[bump.d][1] * a; }
      const items = [];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * p.w + x; if (p.wall[i] && show[i]) items.push([y, 0, () => drawWall(x, y)]); }
      boxes.forEach((b, j) => { let bx = b % p.w, by = (b / p.w) | 0; if (anim.from) { bx = L(anim.from.bx[j], bx); by = L(anim.from.by[j], by); } items.push([by, 1, () => drawStone(bx, by, j, !anim.from && p.goal[b] || (anim.from && k > 0.9 && p.goal[b]), t)]); });
      const walking = anim.from ? k : 0;
      items.push([py, 2, () => drawExplorer(px, py, t, walking)]);
      items.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      for (const it of items) it[2]();
      if (done) { ctx.fillStyle = `rgba(82,214,196,${0.08 + 0.05 * Math.sin(t * 4)})`; ctx.fillRect(0, 0, cv.width, cv.height); }
    }
    // input: board
    let down = null;
    cv.addEventListener('pointerdown', (e) => { e.preventDefault(); down = { x: e.clientX, y: e.clientY }; try { cv.setPointerCapture(e.pointerId); } catch (_) {} });
    cv.addEventListener('pointerup', (e) => {
      if (!down || done) { down = null; return; }
      const dx = e.clientX - down.x, dy = e.clientY - down.y; down = null;
      if (Math.hypot(dx, dy) > Math.max(22, ts * 0.45)) { move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0)); return; }
      const r = cv.getBoundingClientRect(); const x = Math.floor((e.clientX - r.left) / ts) + x0, y = Math.floor((e.clientY - r.top - D) / ts) + y0;
      if (x < 0 || y < 0 || x >= p.w || y >= p.h) return; const i = y * p.w + x;
      if (i === player) return;
      const pxx = player % p.w, pyy = (player / p.w) | 0;
      if (Math.abs(x - pxx) + Math.abs(y - pyy) === 1) { move(x > pxx ? 1 : x < pxx ? 3 : y > pyy ? 2 : 0); return; }
      if (p.inside[i] && !p.wall[i] && boxAt(i) < 0) { if (busy()) return; if (!walkTo(i)) api.sfx && api.sfx('error'); else api.sfx && api.sfx('tap'); }
    });
    cv.addEventListener('pointercancel', () => { down = null; });
    // pad with auto-repeat
    let rep = null;
    const stopRep = () => { if (rep) { clearTimeout(rep.t); rep.b.classList.remove('held'); rep = null; } };
    pad.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('[data-d]'); if (!b) return; e.preventDefault(); stopRep();
      const d = +b.dataset.d; move(d); b.classList.add('held');
      rep = { b, t: setTimeout(function again() { move(d); rep && (rep.t = setTimeout(again, 140)); }, 320) };
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => pad.addEventListener(ev, stopRep));
    wrap.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (!b) return; if (b.dataset.a === 'undo') undo(); else reset(); });
    const onKey = (e) => {
      const m = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3, w: 0, d: 1, s: 2, a: 3 }[e.key];
      if (m !== undefined) { e.preventDefault(); move(m); } else if (e.key === 'z' || e.key === 'u' || e.key === 'Backspace') undo(); else if (e.key === 'r') reset();
    };
    window.addEventListener('keydown', onKey);
    const ro = new ResizeObserver(() => layout()); ro.observe(root);
    layout(); updateStats(); raf = requestAnimationFrame(frame);
    return { destroy() { cancelAnimationFrame(raf); ro.disconnect(); stopRep(); window.removeEventListener('keydown', onKey); wrap.remove(); } };
  }
};
