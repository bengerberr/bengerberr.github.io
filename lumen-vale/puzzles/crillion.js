// Orb of Hues · a Crillion-style action puzzle for Lumen Vale shrines.
// Physics is a deterministic integer fixed-timestep simulation (120 ticks/s, 1 unit per tick per axis,
// 20 units per cell) so it is frame-rate independent and cannot tunnel. The same `step` is used by the test solver.
export const LEVELS = [
{ name:'First Light', col:'r', map:[
'...............',
'...r.......r...',
'...............',
'.......r.......',
'.......o.......',
'...............',
'..r.........r..',
'...............',
'...............']},
{ name:'Two Hues', col:'r', map:[
'...............',
'..g.g.....r.r..',
'...............',
'...............',
'.......o.......',
'...............',
'...............',
'.G...........R.',
'...............']},
{ name:'Thorn Floor', col:'r', map:[
'...............',
'..r...r.r...r..',
'...............',
'...............',
'.......o.......',
'...............',
'.....#...#.....',
'...............',
'xxxx.......xxxx']},
{ name:'Stone Halls', col:'g', map:[
'...............',
'.r.#.......#.r.',
'.r.#...g...#.r.',
'.###.......###.',
'.......o.......',
'...............',
'..g...###...g..',
'.......R.......',
'...............']},
{ name:'The Shove', col:'r', map:[
'...............',
'.#####.........',
'.#rrr#.....r...',
'.#...1.........',
'.#####..o......',
'...............',
'...#.......#...',
'...............',
'...............']},
{ name:'Spike Garden', col:'y', map:[
'...............',
'.y..x..y..x..y.',
'...............',
'....y.....y....',
'x......o......x',
'...............',
'..x..y...y..x..',
'...............',
'xx...x...x...xx']},
{ name:'Painted Locks', col:'b', map:[
'...............',
'.##y##...##g##.',
'.#yyy#...#ggg#.',
'.#...#...#...#.',
'.##r##.o.##r##.',
'...............',
'...............',
'.Y.....R.....G.',
'...............']},
{ name:'Sapphire Vault', col:'r', map:[
'...............',
'.#####b#####...',
'.#bbbb.bbbb#...',
'.#.........#.B.',
'.#####r#####...',
'.......o.......',
'..r.......r....',
'...............',
'xx...........xx']},
{ name:'Amethyst Stair', col:'p', map:[
'..p.........p..',
'..#.........#..',
'....p.....p....',
'....#..o..#....',
'......p.p......',
'......#.#......',
'..x.........x..',
'...p.......p...',
'xx.#xxxxxxx#.xx']},
{ name:'Thorned Pots', col:'g', map:[
'...............',
'.g...r...g...r.',
'...............',
'..x.......x....',
'...R..o...G....',
'..x.......x....',
'...............',
'.......#.......',
'xxx.........xxx']},
{ name:'Crossfire', col:'r', map:[
'.r.....x.....b.',
'.#.....#.....#.',
'...............',
'.x.g...o...g.x.',
'.#.#.......#.#.',
'...............',
'.....r...b.....',
'.G...........B.',
'xx...x...x...xx']},
{ name:'Sliding Gate', col:'p', map:[
'...............',
'.#############.',
'.#ppp.....yyy#.',
'.#....5.4....#.',
'.######.######.',
'...............',
'..Y....o....P..',
'...............',
'..x.........x..']},
{ name:'Prism Engine', col:'g', map:[
'.b..#.....#..r.',
'.x..#.ggg.#..x.',
'....#.....#....',
'.##.#..o..#.##.',
'.Br.........gR.',
'.##...###...##.',
'..x...xGx...x..',
'...............',
'xx..xx...xx..xx']},
{ name:'Locksmith', col:'y', map:[
'...............',
'.##g###.###r##.',
'.#rr.y#.#y.gg#.',
'.#...x#.#x...#.',
'.##y###o###y##.',
'...............',
'.R...........G.',
'...............',
'xxxx..xxx..xxxx']},
{ name:'Twin Furnaces', col:'b', map:[
'.y...........r.',
'.#####...#####.',
'.#bbb#...#bbb#.',
'.#.3.......1.#.',
'.#####.o.#####.',
'...............',
'.R....x.x....Y.',
'...............',
'..xx.......xx..']},
{ name:'Crown of Hues', col:'y', map:[
'.p...#.y.#...b.',
'.#...#...#...#.',
'...............',
'.B..g##o##r..P.',
'.#...#...#...#.',
'.x.r.#...#.g.x.',
'.....#...#.R...',
'.............G.',
'xx.xxx.y.xxx.xx']},
];
// ---- deterministic physics core (shared by game and test) ----
export const CW = 15, CH = 9, CELL = 20, R = 6, TPS = 120, DECIDE = 10;
// cell codes: 0 empty, 1 stone, 2 spike, 10+c gem block, 20+c paint pot, 30+c movable gem
const COLCH = 'rgbyp', POTCH = 'RGBYP', MOVCH = '12345';
export function parseLevel(lv) {
  const g = new Uint8Array(CW * CH); let ox = 0, oy = 0;
  for (let r = 0; r < CH; r++) for (let c = 0; c < CW; c++) {
    const ch = lv.map[r][c]; let v = 0;
    if (ch === '#') v = 1; else if (ch === 'x') v = 2;
    else if (COLCH.includes(ch)) v = 10 + COLCH.indexOf(ch);
    else if (POTCH.includes(ch)) v = 20 + POTCH.indexOf(ch);
    else if (MOVCH.includes(ch)) v = 30 + MOVCH.indexOf(ch);
    else if (ch === 'o') { ox = c; oy = r; }
    g[r * CW + c] = v;
  }
  return { grid: g, ox, oy, col: COLCH.indexOf(lv.col || 'r') };
}
export function newState(lv) {
  const p = parseLevel(lv); let left = 0;
  for (const v of p.grid) if (v >= 10 && v < 20) left++;
  return { grid: p.grid, x: p.ox * CELL + CELL / 2, y: p.oy * CELL + CELL / 2, vy: 1, col: p.col, left, dead: false, ev: null };
}
export function cloneState(s) { return { grid: s.grid.slice(), x: s.x, y: s.y, vy: s.vy, col: s.col, left: s.left, dead: s.dead, ev: null }; }
function at(g, c, r) { return (c < 0 || c >= CW || r < 0 || r >= CH) ? 1 : g[r * CW + c]; }
function touching(s, x, y, out) {
  out.length = 0;
  const c0 = Math.floor((x - R) / CELL), c1 = Math.floor((x + R - 1) / CELL);
  const r0 = Math.floor((y - R) / CELL), r1 = Math.floor((y + R - 1) / CELL);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (at(s.grid, c, r)) out.push(c, r);
  return out.length;
}
const tmp = [];
function hit(s, cells, dir) { // dir: 0 vertical, -1/1 horizontal
  const g = s.grid, ev = s.ev;
  for (let i = 0; i < cells.length; i += 2) if (at(g, cells[i], cells[i + 1]) === 2) { s.dead = true; ev && ev.push({ t: 'die' }); return; }
  let paint = -1;
  for (let i = 0; i < cells.length; i += 2) {
    const c = cells[i], r = cells[i + 1], v = at(g, c, r);
    if (v >= 10 && v < 20) {
      if (v - 10 === s.col) { g[r * CW + c] = 0; s.left--; ev && ev.push({ t: 'break', c, r, col: s.col }); }
      else ev && ev.push({ t: 'clink', c, r });
    } else if (v >= 20 && v < 30) paint = v - 20;
    else if (v >= 30 && dir && v - 30 === s.col) {
      const nc = c + dir;
      if (nc >= 0 && nc < CW && g[r * CW + nc] === 0) { g[r * CW + nc] = v; g[r * CW + c] = 0; ev && ev.push({ t: 'push', c, r, nc }); }
    }
  }
  if (paint >= 0 && paint !== s.col) { s.col = paint; ev && ev.push({ t: 'paint', col: paint }); }
}
// one fixed tick. input: -1 left, 0 none, 1 right
export function step(s, input) {
  if (s.dead) return;
  if (input) {
    const nx = s.x + input;
    if (touching(s, nx, s.y, tmp)) hit(s, tmp, input); else s.x = nx;
    if (s.dead) return;
  }
  const ny = s.y + s.vy;
  if (touching(s, s.x, ny, tmp)) { hit(s, tmp, 0); s.vy = -s.vy; s.ev && s.ev.push({ t: 'bounce' }); }
  else s.y = ny;
}
// ---- solver: best-first over steering held for DECIDE ticks ----
export function solveLevel(lv, budget = 3e6) {
  const s0 = newState(lv);
  const key = s => s.x + ',' + s.y + ',' + s.vy + ',' + s.col + String.fromCharCode.apply(null, s.grid);
  const seen = new Set([key(s0)]);
  const buckets = []; const push = n => { (buckets[n.s.left] ||= { a: [], i: 0 }).a.push(n); };
  push({ s: s0, p: null, d: 0, inp: 0 });
  let exp = 0;
  while (exp < budget) {
    let b = null; for (const bk of buckets) if (bk && bk.i < bk.a.length) { b = bk; break; }
    if (!b) return { ok: false, exp };
    const n = b.a[b.i]; b.a[b.i++] = null; exp++; const ns = n.s; n.s = null;
    for (const inp of [0, -1, 1]) {
      const s = cloneState(ns);
      for (let k = 0; k < DECIDE && !s.dead && s.left; k++) step(s, inp);
      if (s.dead) continue;
      const m = { s, p: n, d: n.d + 1, inp };
      if (!s.left) { const seq = []; for (let q = m; q.p; q = q.p) seq.push(q.inp); seq.reverse(); return { ok: true, exp, decisions: m.d, seq }; }
      const k = key(s); if (seen.has(k)) continue; seen.add(k); push(m);
    }
  }
  return { ok: false, exp, budget: true };
}

// ---------------------------------------------------------------- presentation
const GEMS = [ // base, light, dark, glow
  ['#d8283f', '#ff9aa6', '#5e0715', '#ff4d64'], // ruby
  ['#1fae6c', '#9af5c8', '#06452a', '#3dffa0'], // emerald
  ['#2f63e6', '#a8c6ff', '#0c1f66', '#5c8dff'], // sapphire
  ['#e89a17', '#ffe39a', '#6e4304', '#ffc23d'], // amber
  ['#9b45dc', '#e3b8ff', '#3e1066', '#c372ff'], // amethyst
];
const GEM_NAMES = ['Ruby', 'Emerald', 'Sapphire', 'Amber', 'Amethyst'];
const CSS = `
.crl-wrap{position:absolute;inset:0;overflow:hidden;user-select:none;-webkit-user-select:none;touch-action:none;
  font-family:'Nunito',system-ui,sans-serif;color:var(--pz-ink,#f2e9d0);
  background:radial-gradient(ellipse at 50% 40%,#173038 0%,var(--pz-bg,#0d1b20) 70%)}
.crl-board{position:absolute;touch-action:none;border-radius:10px;box-shadow:0 8px 30px #0009,0 0 0 1px #0006}
.crl-pad{position:absolute;touch-action:none;border-radius:18px;display:flex;align-items:center;justify-content:center;
  background:linear-gradient(160deg,#1d363d,#122329);border:2px solid var(--pz-line,#2b4a52);
  box-shadow:inset 0 2px 0 #ffffff10,inset 0 -4px 10px #0006,0 4px 12px #0007;transition:background .08s,border-color .08s,box-shadow .08s}
.crl-pad svg{width:46%;max-width:64px;height:auto;filter:drop-shadow(0 0 6px #52d6c455);transition:transform .08s}
.crl-pad.on{border-color:var(--pz-teal,#52d6c4);background:linear-gradient(160deg,#24525a,#163a40);
  box-shadow:inset 0 0 22px #52d6c455,0 0 16px #52d6c455}
.crl-pad.on svg{transform:scale(.92)}
.crl-info{position:absolute;display:flex;flex-direction:column;gap:4px;align-items:center;justify-content:center;text-align:center}
.crl-hearts{display:flex;gap:4px}.crl-hearts svg{width:22px;height:20px;transition:opacity .3s,transform .3s}
.crl-hearts svg.lost{opacity:.22;transform:scale(.8)}
.crl-time{font:700 18px 'Cinzel',serif;letter-spacing:.06em;color:var(--pz-gold,#e7b24c);text-shadow:0 0 10px #e7b24c44}
.crl-name{font:700 12px 'Cinzel',serif;color:var(--pz-dim,#9fb3ad);letter-spacing:.04em;line-height:1.1}
.crl-left{font-size:13px;color:var(--pz-dim,#9fb3ad)}.crl-left b{color:var(--pz-ink,#f2e9d0)}
.crl-btn{min-width:84px;min-height:40px;padding:0 14px;border-radius:12px;border:1px solid var(--pz-line,#2b4a52);
  background:linear-gradient(#1f3a41,#15292f);color:var(--pz-ink,#f2e9d0);font:700 14px 'Cinzel',serif;cursor:pointer;
  box-shadow:inset 0 1px 0 #ffffff14,0 3px 8px #0006}
.crl-btn:active{transform:translateY(1px);border-color:var(--pz-teal,#52d6c4)}
.crl-row{display:flex;gap:10px;align-items:center;justify-content:center}`;
const ARROW = d => `<svg viewBox="0 0 64 64"><path d="${d < 0 ? 'M40 10 L16 32 L40 54' : 'M24 10 L48 32 L24 54'}" fill="none" stroke="#52d6c4" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/><path d="${d < 0 ? 'M40 10 L16 32 L40 54' : 'M24 10 L48 32 L24 54'}" fill="none" stroke="#c9fff6" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".7"/></svg>`;
const HEART = '<svg viewBox="0 0 24 22"><path d="M12 21 C5 15 1 11.5 1 7 A5.5 5.5 0 0 1 12 4.5 A5.5 5.5 0 0 1 23 7 C23 11.5 19 15 12 21Z" fill="#e0604a" stroke="#ffb3a3" stroke-width="1.2"/><path d="M5 6.5 A3 3 0 0 1 9 4.5" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".6"/></svg>';

function rrect(x, c, y, w, h, r) { x.beginPath(); x.moveTo(c + r, y); x.arcTo(c + w, y, c + w, y + h, r); x.arcTo(c + w, y + h, c, y + h, r); x.arcTo(c, y + h, c, y, r); x.arcTo(c, y, c + w, y, r); x.closePath(); }
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; }

// faceted gem block with bevels
function drawGem(x, s, gi, movable) {
  const [base, light, dark] = GEMS[gi]; const m = s * 0.06, b = s * 0.2, w = s - 2 * m;
  x.save(); x.translate(m, m);
  rrect(x, 0, 0, w, w, s * 0.1); x.fillStyle = dark; x.fill();
  const f = (pts, col) => { x.beginPath(); x.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) x.lineTo(pts[i], pts[i + 1]); x.closePath(); x.fillStyle = col; x.fill(); };
  const g1 = x.createLinearGradient(0, 0, 0, b); g1.addColorStop(0, light); g1.addColorStop(1, base);
  f([0, 0, w, 0, w - b, b, b, b], g1);
  const g2 = x.createLinearGradient(0, 0, b, 0); g2.addColorStop(0, light); g2.addColorStop(1, base);
  f([0, 0, b, b, b, w - b, 0, w], g2);
  f([w, 0, w, w, w - b, w - b, w - b, b], dark);
  const g3 = x.createLinearGradient(0, w - b, 0, w); g3.addColorStop(0, base); g3.addColorStop(1, dark);
  f([0, w, b, w - b, w - b, w - b, w, w], g3);
  const tg = x.createRadialGradient(w * 0.38, w * 0.35, 0, w * 0.5, w * 0.5, w * 0.5);
  tg.addColorStop(0, light); tg.addColorStop(0.45, base); tg.addColorStop(1, dark);
  x.fillStyle = tg; x.fillRect(b, b, w - 2 * b, w - 2 * b);
  // inner facet lines
  x.strokeStyle = 'rgba(255,255,255,.18)'; x.lineWidth = Math.max(1, s * 0.015);
  x.beginPath(); x.moveTo(b, b); x.lineTo(w - b, w - b); x.moveTo(w - b, b); x.lineTo(b, w - b); x.stroke();
  x.strokeStyle = 'rgba(0,0,0,.35)'; x.strokeRect(b, b, w - 2 * b, w - 2 * b);
  // sparkle
  x.fillStyle = 'rgba(255,255,255,.85)'; x.beginPath();
  const sx = b * 1.5, sy = b * 1.4, r = s * 0.07;
  x.moveTo(sx, sy - r); x.quadraticCurveTo(sx, sy, sx + r, sy); x.quadraticCurveTo(sx, sy, sx, sy + r); x.quadraticCurveTo(sx, sy, sx - r, sy); x.quadraticCurveTo(sx, sy, sx, sy - r); x.fill();
  if (movable) { // engraved double arrow + iron rivets
    x.fillStyle = 'rgba(20,10,10,.55)'; x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = Math.max(1, s * 0.02);
    const cy = w / 2, a = w * 0.3;
    x.beginPath(); x.moveTo(w / 2 - a, cy); x.lineTo(w / 2 - a * 0.45, cy - a * 0.5); x.lineTo(w / 2 - a * 0.45, cy - a * 0.18); x.lineTo(w / 2 + a * 0.45, cy - a * 0.18);
    x.lineTo(w / 2 + a * 0.45, cy - a * 0.5); x.lineTo(w / 2 + a, cy); x.lineTo(w / 2 + a * 0.45, cy + a * 0.5); x.lineTo(w / 2 + a * 0.45, cy + a * 0.18);
    x.lineTo(w / 2 - a * 0.45, cy + a * 0.18); x.lineTo(w / 2 - a * 0.45, cy + a * 0.5); x.closePath(); x.fill(); x.stroke();
    for (const [px, py] of [[b * .5, b * .5], [w - b * .5, b * .5], [b * .5, w - b * .5], [w - b * .5, w - b * .5]]) {
      const rg = x.createRadialGradient(px - 1, py - 1, 0, px, py, s * 0.05); rg.addColorStop(0, '#e8e2d0'); rg.addColorStop(1, '#3b3a36');
      x.fillStyle = rg; x.beginPath(); x.arc(px, py, s * 0.045, 0, 7); x.fill();
    }
  }
  x.restore();
}
function drawStone(x, s) {
  const m = s * 0.03, w = s - 2 * m; x.save(); x.translate(m, m);
  const g = x.createLinearGradient(0, 0, w, w); g.addColorStop(0, '#6f8584'); g.addColorStop(1, '#2f3f42');
  rrect(x, 0, 0, w, w, s * 0.08); x.fillStyle = g; x.fill();
  const g2 = x.createLinearGradient(0, 0, 0, w); g2.addColorStop(0, '#5b7070'); g2.addColorStop(1, '#3a4b4e');
  rrect(x, s * 0.1, s * 0.1, w - s * 0.2, w - s * 0.2, s * 0.05); x.fillStyle = g2; x.fill();
  x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = Math.max(1, s * 0.025);
  x.beginPath(); x.moveTo(w * 0.25, w * 0.15); x.lineTo(w * 0.4, w * 0.42); x.lineTo(w * 0.33, w * 0.6); x.moveTo(w * 0.4, w * 0.42); x.lineTo(w * 0.62, w * 0.5); x.stroke();
  x.strokeStyle = 'rgba(255,255,255,.12)'; x.beginPath(); x.moveTo(w * 0.27, w * 0.17); x.lineTo(w * 0.42, w * 0.44); x.stroke();
  x.restore();
}
function drawSpike(x, s) {
  const c = s / 2; x.save();
  const g = x.createRadialGradient(c, c, 0, c, c, s * 0.6); g.addColorStop(0, '#3a1418'); g.addColorStop(1, '#120a0c');
  rrect(x, s * 0.05, s * 0.05, s * 0.9, s * 0.9, s * 0.1); x.fillStyle = g; x.fill();
  x.strokeStyle = '#5a2a2c'; x.lineWidth = Math.max(1, s * 0.03); x.stroke();
  for (let i = 0; i < 8; i++) { // star of blades
    const a = i * Math.PI / 4, l = i % 2 ? s * 0.36 : s * 0.46, wd = s * 0.11;
    x.beginPath(); x.moveTo(c + Math.cos(a) * l, c + Math.sin(a) * l);
    x.lineTo(c + Math.cos(a + Math.PI / 2) * wd, c + Math.sin(a + Math.PI / 2) * wd); x.lineTo(c + Math.cos(a - Math.PI / 2) * wd, c + Math.sin(a - Math.PI / 2) * wd); x.closePath();
    const bg = x.createLinearGradient(c, c, c + Math.cos(a) * l, c + Math.sin(a) * l); bg.addColorStop(0, '#8a8f93'); bg.addColorStop(1, '#e8eef0');
    x.fillStyle = bg; x.fill();
  }
  // skull boss
  x.fillStyle = '#d9d2bf'; x.beginPath(); x.arc(c, c - s * 0.02, s * 0.14, 0, 7); x.fill(); x.fillRect(c - s * 0.08, c + s * 0.06, s * 0.16, s * 0.07);
  x.fillStyle = '#ff3b30'; x.shadowColor = '#ff3b30'; x.shadowBlur = s * 0.12;
  x.beginPath(); x.arc(c - s * 0.055, c - s * 0.02, s * 0.035, 0, 7); x.arc(c + s * 0.055, c - s * 0.02, s * 0.035, 0, 7); x.fill();
  x.restore();
}
function drawPot(x, s, gi) {
  const [base, light, dark] = GEMS[gi], c = s / 2; x.save();
  // stone plinth
  const g = x.createLinearGradient(0, 0, 0, s); g.addColorStop(0, '#4c5f60'); g.addColorStop(1, '#223033');
  rrect(x, s * 0.05, s * 0.05, s * 0.9, s * 0.9, s * 0.18); x.fillStyle = g; x.fill();
  x.strokeStyle = '#7d8f8a'; x.lineWidth = Math.max(1, s * 0.03); x.stroke();
  // bowl rim
  x.beginPath(); x.ellipse(c, c, s * 0.34, s * 0.34, 0, 0, 7); x.fillStyle = '#1a1412'; x.fill();
  x.lineWidth = s * 0.06; x.strokeStyle = '#b48a3c'; x.stroke();
  x.lineWidth = s * 0.02; x.strokeStyle = '#ffe1a0'; x.beginPath(); x.arc(c, c, s * 0.34, Math.PI * 1.1, Math.PI * 1.6); x.stroke();
  // liquid
  const lg = x.createRadialGradient(c - s * 0.08, c - s * 0.08, 0, c, c, s * 0.3); lg.addColorStop(0, light); lg.addColorStop(0.5, base); lg.addColorStop(1, dark);
  x.beginPath(); x.arc(c, c, s * 0.28, 0, 7); x.fillStyle = lg; x.fill();
  x.fillStyle = 'rgba(255,255,255,.55)';
  for (const [dx, dy, r] of [[-0.1, -0.08, 0.05], [0.08, 0.05, 0.035], [0.02, -0.13, 0.025]]) { x.beginPath(); x.arc(c + dx * s, c + dy * s, r * s, 0, 7); x.fill(); }
  x.restore();
}

export default {
  id: 'crillion',
  title: 'Orb of Hues',
  blurb: 'The orb bounces on its own: steer it left and right, shatter every gem of its colour, dip it in paint pots to change hue, and never touch the thorns.',
  levels: LEVELS,
  mount(root, levelIndex, api) {
    if (!document.getElementById('crl-style')) { const st = document.createElement('style'); st.id = 'crl-style'; st.textContent = CSS; document.head.appendChild(st); }
    const lv = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, levelIndex | 0))];
    const wrap = document.createElement('div'); wrap.className = 'crl-wrap'; root.appendChild(wrap);
    const cv = document.createElement('canvas'); cv.className = 'crl-board'; wrap.appendChild(cv);
    const ctx = cv.getContext('2d');
    const padL = document.createElement('div'); padL.className = 'crl-pad'; padL.innerHTML = ARROW(-1); padL.setAttribute('aria-label', 'Steer left');
    const padR = document.createElement('div'); padR.className = 'crl-pad'; padR.innerHTML = ARROW(1); padR.setAttribute('aria-label', 'Steer right');
    const info1 = document.createElement('div'); info1.className = 'crl-info';
    info1.innerHTML = `<div class="crl-hearts">${HEART}${HEART}${HEART}</div><div class="crl-time">0:00.0</div>`;
    const info2 = document.createElement('div'); info2.className = 'crl-info';
    info2.innerHTML = `<div class="crl-name">${lv.name}</div><div class="crl-left">Gems <b>0</b></div><button class="crl-btn">Reset</button>`;
    wrap.append(padL, padR, info1, info2);
    const heartEls = [...info1.querySelectorAll('.crl-hearts svg')], timeEl = info1.querySelector('.crl-time'), leftEl = info2.querySelector('.crl-left b');
    const resetBtn = info2.querySelector('.crl-btn');

    let dpr = 1, cs = 20, bw = 0, bh = 0, border = 10, sprites = null, bgCanvas = null;
    let st, mode, lives, timeAcc, acc, prevX, prevY, particles = [], ghosts = [], slides = [], rings = [], trail = [];
    let shake = 0, flash = 0, solved = false, deadT = 0, wonT = 0, lastBounceSfx = 0, msg = '', msgT = 0;

    function resetLevel(full) {
      st = newState(lv); st.ev = []; mode = 'ready'; acc = 0; prevX = st.x; prevY = st.y; trail = []; slides = []; ghosts = [];
      if (full) { lives = 3; timeAcc = 0; }
      updateHud();
    }
    function updateHud() {
      heartEls.forEach((h, i) => h.classList.toggle('lost', i >= lives));
      leftEl.textContent = st.left;
    }
    function fmt(t) { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); }

    // ---------- layout
    function layout() {
      const W = root.clientWidth, H = root.clientHeight; if (!W || !H) return;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const land = W >= H * 1.15; const pad = 8;
      const BW = CW + 1, BH = CH + 1; // in cells incl. half-cell border each side
      const place = (el, x, y, w, h) => { Object.assign(el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }); };
      if (land) {
        const side = Math.round(Math.max(84, Math.min(160, W * 0.16)));
        const aw = W - 2 * side - 4 * pad, ah = H - 2 * pad;
        cs = Math.max(8, Math.floor(Math.min(aw / BW, ah / BH)));
        bw = cs * BW; bh = cs * BH;
        const bx = Math.round((W - bw) / 2), by = Math.round((H - bh) / 2);
        place(cv, bx, by, bw, bh);
        const infoH = Math.min(96, Math.round(H * 0.3));
        const lx = Math.max(pad, Math.round((bx - side) / 2)), rx = W - lx - side;
        place(info1, lx, pad, side, infoH); place(info2, rx, pad, side, infoH);
        place(padL, lx, pad + infoH + pad, side, H - infoH - 3 * pad);
        place(padR, rx, pad + infoH + pad, side, H - infoH - 3 * pad);
        info2.style.flexDirection = 'column'; info1.style.flexDirection = 'column';
      } else {
        const padH = Math.round(Math.max(80, Math.min(190, H * 0.26))), infoH = 56;
        const aw = W - 2 * pad, ah = H - padH - infoH - 4 * pad;
        cs = Math.max(8, Math.floor(Math.min(aw / BW, ah / BH)));
        bw = cs * BW; bh = cs * BH;
        const total = bh + infoH + padH + 2 * pad;
        const by = Math.max(pad, Math.round((H - total) / 2));
        place(cv, Math.round((W - bw) / 2), by, bw, bh);
        const iy = by + bh + pad, hw = (W - 3 * pad) / 2;
        place(info1, pad, iy, hw, infoH); place(info2, pad * 2 + hw, iy, hw, infoH);
        info1.style.flexDirection = 'row'; info1.style.gap = '12px'; info2.style.flexDirection = 'row'; info2.style.gap = '10px';
        const py = iy + infoH + pad;
        place(padL, pad, py, hw, padH); place(padR, pad * 2 + hw, py, hw, padH);
      }
      info2.querySelector('.crl-name').style.display = (!land && W < 420) ? 'none' : '';
      border = cs / 2;
      cv.width = Math.round(bw * dpr); cv.height = Math.round(bh * dpr);
      buildSprites();
    }
    function buildSprites() {
      const s = Math.max(4, Math.round(cs * dpr)); sprites = { s, gem: [], mov: [], pot: [] };
      const one = fn => { const c = mkCanvas(s, s); fn(c.getContext('2d'), s); return c; };
      sprites.stone = one(drawStone); sprites.spike = one(drawSpike);
      for (let i = 0; i < 5; i++) { sprites.gem[i] = one((x, s) => drawGem(x, s, i, false)); sprites.mov[i] = one((x, s) => drawGem(x, s, i, true)); sprites.pot[i] = one((x, s) => drawPot(x, s, i)); }
      // background: floor tiles + carved frame
      bgCanvas = mkCanvas(cv.width, cv.height); const x = bgCanvas.getContext('2d'); const S = cs * dpr, B = border * dpr;
      const fg = x.createLinearGradient(0, 0, 0, bgCanvas.height); fg.addColorStop(0, '#11262c'); fg.addColorStop(1, '#0a171b');
      x.fillStyle = fg; x.fillRect(0, 0, bgCanvas.width, bgCanvas.height);
      let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let r = 0; r < CH; r++) for (let c = 0; c < CW; c++) {
        const l = 14 + rnd() * 6; x.fillStyle = `hsl(190,28%,${l}%)`; x.fillRect(B + c * S + 1, B + r * S + 1, S - 2, S - 2);
        x.fillStyle = 'rgba(255,255,255,.035)'; x.fillRect(B + c * S + 1, B + r * S + 1, S - 2, S * 0.12);
      }
      // rune circle on floor
      x.save(); x.globalAlpha = 0.09; x.strokeStyle = '#52d6c4'; x.lineWidth = S * 0.06; x.beginPath();
      x.arc(bgCanvas.width / 2, bgCanvas.height / 2, S * 3.2, 0, 7); x.stroke(); x.beginPath(); x.arc(bgCanvas.width / 2, bgCanvas.height / 2, S * 2.5, 0, 7); x.stroke();
      for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; x.beginPath(); x.moveTo(bgCanvas.width / 2 + Math.cos(a) * S * 2.5, bgCanvas.height / 2 + Math.sin(a) * S * 2.5); x.lineTo(bgCanvas.width / 2 + Math.cos(a) * S * 3.2, bgCanvas.height / 2 + Math.sin(a) * S * 3.2); x.stroke(); }
      x.restore();
      // vignette
      const vg = x.createRadialGradient(bgCanvas.width / 2, bgCanvas.height / 2, S * 2, bgCanvas.width / 2, bgCanvas.height / 2, bgCanvas.width * 0.6);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.45)'); x.fillStyle = vg; x.fillRect(0, 0, bgCanvas.width, bgCanvas.height);
      // frame
      x.save(); x.lineWidth = B; const fr = x.createLinearGradient(0, 0, bgCanvas.width, bgCanvas.height);
      fr.addColorStop(0, '#5d6f6b'); fr.addColorStop(0.5, '#3a4a4a'); fr.addColorStop(1, '#27343a');
      x.strokeStyle = fr; x.strokeRect(B / 2, B / 2, bgCanvas.width - B, bgCanvas.height - B);
      x.lineWidth = Math.max(1, S * 0.05); x.strokeStyle = '#e7b24c'; x.globalAlpha = 0.55;
      x.strokeRect(B - S * 0.06, B - S * 0.06, bgCanvas.width - 2 * B + S * 0.12, bgCanvas.height - 2 * B + S * 0.12);
      x.globalAlpha = 0.25; x.strokeStyle = '#000'; x.strokeRect(S * 0.08, S * 0.08, bgCanvas.width - S * 0.16, bgCanvas.height - S * 0.16);
      x.globalAlpha = 1; // corner studs
      for (const [px, py] of [[B / 2, B / 2], [bgCanvas.width - B / 2, B / 2], [B / 2, bgCanvas.height - B / 2], [bgCanvas.width - B / 2, bgCanvas.height - B / 2]]) {
        const rg = x.createRadialGradient(px - B * 0.1, py - B * 0.1, 0, px, py, B * 0.4); rg.addColorStop(0, '#ffe39a'); rg.addColorStop(1, '#7a5512');
        x.fillStyle = rg; x.beginPath(); x.arc(px, py, B * 0.32, 0, 7); x.fill();
      }
      x.restore();
    }

    // ---------- input
    const held = new Map(); const keys = { l: false, r: false };
    const inputDir = () => { let l = keys.l, r = keys.r; for (const d of held.values()) { if (d < 0) l = true; else r = true; } padL.classList.toggle('on', l); padR.classList.toggle('on', r); return (r ? 1 : 0) - (l ? 1 : 0); };
    function begin() { if (mode === 'ready') { mode = 'run'; acc = 0; api.sfx && api.sfx('tap'); } }
    function bindPad(el, d) {
      el.addEventListener('pointerdown', e => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (_) {} held.set(e.pointerId, d); begin(); inputDir(); });
      const up = e => { held.delete(e.pointerId); inputDir(); };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
    }
    bindPad(padL, -1); bindPad(padR, 1);
    cv.addEventListener('pointerdown', e => { e.preventDefault(); const r = cv.getBoundingClientRect(); const d = e.clientX < r.left + r.width / 2 ? -1 : 1; try { cv.setPointerCapture(e.pointerId); } catch (_) {} held.set(e.pointerId, d); begin(); inputDir(); });
    const cup = e => { held.delete(e.pointerId); inputDir(); };
    cv.addEventListener('pointerup', cup); cv.addEventListener('pointercancel', cup); cv.addEventListener('lostpointercapture', cup);
    const kd = e => { const k = e.key; if (k === 'ArrowLeft' || k === 'a' || k === 'A') { keys.l = true; begin(); e.preventDefault(); } else if (k === 'ArrowRight' || k === 'd' || k === 'D') { keys.r = true; begin(); e.preventDefault(); } else if (k === ' ' || k === 'Enter') { begin(); } else if (k === 'r' || k === 'R') resetBtn.click(); inputDir(); };
    const ku = e => { const k = e.key; if (k === 'ArrowLeft' || k === 'a' || k === 'A') keys.l = false; else if (k === 'ArrowRight' || k === 'd' || k === 'D') keys.r = false; inputDir(); };
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
    const blur = () => { keys.l = keys.r = false; held.clear(); inputDir(); }; window.addEventListener('blur', blur);
    resetBtn.addEventListener('click', () => { if (solved) return; resetLevel(true); particles = []; api.sfx && api.sfx('undo'); });

    // ---------- effects
    function burst(cx, cy, gi, n, speed, kind) {
      const col = GEMS[gi];
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random());
        particles.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.3, life: 0, max: 0.5 + Math.random() * 0.6,
          size: kind === 'spark' ? 0.05 + Math.random() * 0.05 : 0.08 + Math.random() * 0.12, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 16,
          col: Math.random() < 0.3 ? col[1] : col[0], glow: col[3], kind });
      }
    }
    function handleEvents() {
      for (const e of st.ev) {
        if (e.t === 'break') {
          burst(e.c + 0.5, e.r + 0.5, e.col, 16, 4, 'shard'); burst(e.c + 0.5, e.r + 0.5, e.col, 14, 6, 'spark');
          ghosts.push({ c: e.c, r: e.r, gi: e.col, t: 0 }); shake = Math.max(shake, 0.12); api.sfx && api.sfx('break'); updateHud();
        } else if (e.t === 'push') { slides.push({ r: e.r, nc: e.nc, from: e.c, t: 0 }); api.sfx && api.sfx('move'); }
        else if (e.t === 'paint') { rings.push({ x: st.x / CELL, y: st.y / CELL, gi: e.col, t: 0 }); flash = 0.35; api.sfx && api.sfx('good'); }
        else if (e.t === 'die') { burst(st.x / CELL, st.y / CELL, st.col, 34, 7, 'spark'); burst(st.x / CELL, st.y / CELL, st.col, 14, 4, 'shard'); shake = 0.45; api.sfx && api.sfx('lose'); }
        else if (e.t === 'bounce') { const now = performance.now(); if (now - lastBounceSfx > 120) { lastBounceSfx = now; api.sfx && api.sfx('bounce'); } }
        else if (e.t === 'clink') { /* wrong colour: plain bounce */ }
      }
      st.ev.length = 0;
    }

    // ---------- main loop
    const TICK = 1 / TPS; let raf = 0, last = performance.now(), alive = true, lastTimeTxt = '';
    function frame(now) {
      if (!alive) return; raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
      if (mode === 'run') {
        timeAcc += dt; acc += dt; const inp = inputDir(); let n = 0;
        while (acc >= TICK && n < 40) {
          prevX = st.x; prevY = st.y; step(st, inp); acc -= TICK; n++;
          if (st.ev.length) handleEvents();
          if (st.dead) { mode = 'dead'; deadT = 0; lives--; updateHud(); break; }
          if (!st.left) { mode = 'won'; wonT = 0; winFx(); break; }
        }
        if (n >= 40) acc = 0;
      } else if (mode === 'dead') {
        deadT += dt;
        if (deadT > 1.1) {
          if (lives <= 0) { resetLevel(true); msg = 'Out of hearts: a fresh attempt'; msgT = 2.2; api.toast && api.toast('Out of hearts: fresh attempt'); }
          else { resetLevel(false); }
        }
      } else if (mode === 'won') {
        wonT += dt;
        if (wonT > 1.1 && !solved) { solved = true; const lost = 3 - lives; api.solve({ moves: Math.round(timeAcc), stars: lost === 0 ? 3 : lost === 1 ? 2 : 1 }); }
      }
      const tt = fmt(timeAcc); if (tt !== lastTimeTxt) { timeEl.textContent = tt; lastTimeTxt = tt; }
      // effects update
      for (const p of particles) { p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 9 * dt; p.vx *= 1 - 1.5 * dt; p.rot += p.vr * dt; }
      particles = particles.filter(p => p.life < p.max);
      for (const g of ghosts) g.t += dt; ghosts = ghosts.filter(g => g.t < 0.3);
      for (const s of slides) s.t += dt; slides = slides.filter(s => s.t < 0.14);
      for (const r of rings) r.t += dt; rings = rings.filter(r => r.t < 0.6);
      shake = Math.max(0, shake - dt * 1.4); flash = Math.max(0, flash - dt); msgT = Math.max(0, msgT - dt);
      draw(now / 1000, mode === 'run' ? acc / TICK : 1);
    }
    function winFx() {
      api.sfx && api.sfx('win');
      for (let i = 0; i < 5; i++) burst(st.x / CELL, st.y / CELL, i, 10, 6, 'spark');
      rings.push({ x: st.x / CELL, y: st.y / CELL, gi: st.col, t: 0 });
    }
    function draw(t, alpha) {
      if (!sprites) return;
      const S = cs * dpr, B = border * dpr, W = cv.width, H = cv.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
      const sh = shake * shake * S * 0.9; ctx.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);
      ctx.drawImage(bgCanvas, 0, 0);
      const px = c => B + c * S, g = st.grid;
      // blocks
      for (let r = 0; r < CH; r++) for (let c = 0; c < CW; c++) {
        const v = g[r * CW + c]; if (!v) continue; let x = px(c), y = px(r);
        const sl = slides.find(s => s.r === r && s.nc === c); if (sl) { const k = Math.min(1, sl.t / 0.14); x = px(sl.from + (c - sl.from) * (1 - (1 - k) * (1 - k))); }
        let spr = v === 1 ? sprites.stone : v === 2 ? sprites.spike : v < 20 ? sprites.gem[v - 10] : v < 30 ? sprites.pot[v - 20] : sprites.mov[v - 30];
        ctx.drawImage(spr, x, y, S, S);
      }
      // glows (additive)
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let r = 0; r < CH; r++) for (let c = 0; c < CW; c++) {
        const v = g[r * CW + c];
        if (v >= 10 && v < 20 && v - 10 === st.col) { // gems the orb can break shimmer
          const a = 0.18 + 0.12 * Math.sin(t * 4 + c * 0.7 + r * 1.3);
          const gg = ctx.createRadialGradient(px(c) + S / 2, px(r) + S / 2, 0, px(c) + S / 2, px(r) + S / 2, S * 0.8);
          gg.addColorStop(0, GEMS[v - 10][3]); gg.addColorStop(1, 'rgba(0,0,0,0)'); ctx.globalAlpha = a; ctx.fillStyle = gg; ctx.fillRect(px(c) - S * 0.3, px(r) - S * 0.3, S * 1.6, S * 1.6);
        } else if (v >= 20 && v < 30) {
          const a = 0.35 + 0.15 * Math.sin(t * 3 + c);
          const gg = ctx.createRadialGradient(px(c) + S / 2, px(r) + S / 2, 0, px(c) + S / 2, px(r) + S / 2, S * 0.9);
          gg.addColorStop(0, GEMS[v - 20][3]); gg.addColorStop(1, 'rgba(0,0,0,0)'); ctx.globalAlpha = a; ctx.fillStyle = gg; ctx.fillRect(px(c) - S * 0.4, px(r) - S * 0.4, S * 1.8, S * 1.8);
        } else if (v === 2) {
          const a = 0.12 + 0.08 * Math.sin(t * 5 + r);
          const gg = ctx.createRadialGradient(px(c) + S / 2, px(r) + S / 2, 0, px(c) + S / 2, px(r) + S / 2, S * 0.7);
          gg.addColorStop(0, '#ff2a1a'); gg.addColorStop(1, 'rgba(0,0,0,0)'); ctx.globalAlpha = a; ctx.fillStyle = gg; ctx.fillRect(px(c) - S * 0.2, px(r) - S * 0.2, S * 1.4, S * 1.4);
        }
      }
      ctx.globalAlpha = 1;
      for (const gh of ghosts) { // break flash
        const k = gh.t / 0.3; const cx = px(gh.c) + S / 2, cy = px(gh.r) + S / 2;
        ctx.globalAlpha = 1 - k; ctx.drawImage(sprites.gem[gh.gi], cx - S * (0.5 + k * 0.4), cy - S * (0.5 + k * 0.4), S * (1 + k * 0.8), S * (1 + k * 0.8));
      }
      ctx.globalAlpha = 1;
      for (const rg of rings) {
        const k = rg.t / 0.6; ctx.globalAlpha = (1 - k) * 0.8; ctx.strokeStyle = GEMS[rg.gi][3]; ctx.lineWidth = S * 0.12 * (1 - k) + 1;
        ctx.beginPath(); ctx.arc(B + rg.x * S, B + rg.y * S, S * (0.3 + k * 2.2), 0, 7); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      // orb
      const ox = B + (prevX + (st.x - prevX) * Math.min(1, alpha)) / CELL * S, oy = B + (prevY + (st.y - prevY) * Math.min(1, alpha)) / CELL * S;
      const col = GEMS[st.col];
      if (mode !== 'dead') {
        trail.push([ox, oy]); if (trail.length > 16) trail.shift();
        for (let i = 0; i < trail.length - 1; i++) {
          const k = i / trail.length, [tx, ty] = trail[i]; const rr = S * (0.12 + 0.2 * k);
          const tg = ctx.createRadialGradient(tx, ty, 0, tx, ty, rr * 1.6); tg.addColorStop(0, col[3]); tg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.globalAlpha = 0.4 * k; ctx.fillStyle = tg; ctx.beginPath(); ctx.arc(tx, ty, rr * 1.6, 0, 7); ctx.fill();
        }
        ctx.globalAlpha = 0.55 + 0.1 * Math.sin(t * 6);
        const bl = ctx.createRadialGradient(ox, oy, 0, ox, oy, S * 1.5); bl.addColorStop(0, col[3]); bl.addColorStop(0.3, col[3] + 'aa'); bl.addColorStop(0.6, col[0] + '44'); bl.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = bl; ctx.beginPath(); ctx.arc(ox, oy, S * 1.5, 0, 7); ctx.fill();
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
        const orr = R / CELL * S * 1.08;
        const og = ctx.createRadialGradient(ox - orr * 0.35, oy - orr * 0.4, 0, ox, oy, orr);
        og.addColorStop(0, '#ffffff'); og.addColorStop(0.3, col[1]); og.addColorStop(0.75, col[0]); og.addColorStop(1, col[2]);
        ctx.fillStyle = og; ctx.beginPath(); ctx.arc(ox, oy, orr, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = Math.max(1, S * 0.03); ctx.beginPath(); ctx.arc(ox, oy, orr * 0.7, Math.PI * 1.1, Math.PI * 1.5); ctx.stroke();
        ctx.globalCompositeOperation = 'lighter';
      } else trail = [];
      // particles
      for (const p of particles) {
        const k = 1 - p.life / p.max; const x = B + p.x * S, y = B + p.y * S, sz = p.size * S;
        if (p.kind === 'spark') { ctx.globalAlpha = k; ctx.fillStyle = p.glow; ctx.beginPath(); ctx.arc(x, y, sz * (0.6 + k), 0, 7); ctx.fill(); }
        else { ctx.save(); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = Math.min(1, k * 1.5); ctx.translate(x, y); ctx.rotate(p.rot); ctx.fillStyle = p.col;
          ctx.beginPath(); ctx.moveTo(0, -sz); ctx.lineTo(sz * 0.7, 0); ctx.lineTo(0, sz); ctx.lineTo(-sz * 0.7, 0); ctx.closePath(); ctx.fill(); ctx.restore(); }
      }
      ctx.restore(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      if (flash > 0) { ctx.fillStyle = col[3]; ctx.globalAlpha = flash * 0.25; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
      // overlay text
      let text = '', sub = '';
      if (mode === 'ready') { text = msgT > 0 ? msg : (lives < 3 ? 'Hearts left: ' + lives : lv.name); sub = 'Hold a pad (or the board) to launch'; }
      else if (mode === 'won') { text = 'All gems shattered!'; }
      else if (mode === 'dead') { text = lives > 0 ? 'The orb shattered' : 'Out of hearts'; }
      if (text) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = 'rgba(5,14,16,.62)'; const bh2 = S * (sub ? 1.9 : 1.2); const by2 = mode === 'ready' ? (st.y / CELL > CH / 2 ? B + S * 0.2 : H - B - bh2 - S * 0.2) : H * 0.5 - bh2 / 2;
        ctx.fillRect(0, by2, W, bh2);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#f2e9d0'; ctx.shadowColor = '#e7b24c'; ctx.shadowBlur = S * 0.3;
        ctx.font = `700 ${Math.round(S * 0.62)}px Cinzel, serif`; ctx.fillText(text, W / 2, by2 + (sub ? bh2 * 0.33 : bh2 / 2));
        ctx.shadowBlur = 0;
        if (sub) { ctx.fillStyle = '#9fb3ad'; ctx.font = `600 ${Math.round(S * 0.42)}px Nunito, system-ui, sans-serif`; ctx.fillText(sub, W / 2, by2 + bh2 * 0.72); }
      }
    }

    resetLevel(true); layout();
    const ro = new ResizeObserver(() => layout()); ro.observe(root);
    raf = requestAnimationFrame(frame);
    return {
      destroy() {
        alive = false; cancelAnimationFrame(raf); ro.disconnect();
        window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', blur);
        wrap.remove();
      }
    };
  }
};
