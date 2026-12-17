// The Jammed Gate · Rush-Hour style sliding beam puzzle for Lumen Vale shrines.
// Level string: n*n chars, '.' empty, 'x' fixed stone, 'A' the golden key block (horizontal, on the gate row),
// any other letter = a timber beam (orientation from its shape). A move = sliding one beam any distance.
export const LEVELS = [
{n:6,par:4,b:'.B..CC.BD.E.AADFE...DFE.............'},
{n:6,par:5,b:'BCCDD.B...E.BAA.E.....F.....F...GGG.'},
{n:6,par:6,b:'....B.....B.AAC.B..DC..EFDGGGEF....E'},
{n:6,par:7,b:'.B.CCC.B.D..EAADF.E..DF..GGHH.....II'},
{n:6,par:8,b:'BBCCDEFF.GDEAAHGDE..HIII......JJJ...'},
{n:6,par:10,b:'BBCDD.EEC..FAAC..F.....GHHH..GIIJJ..'},
{n:6,par:11,b:'BBCDEEFFCD.GHAADIGHJKKI..J.....JLL..'},
{n:6,par:13,b:'BBCCDEFGGGDEFAAHDEIJ.HKKIJ....LLMM..'},
{n:6,par:14,b:'.BCC...BDEEFAADGHFIJJGH.IKK.L.MMM.L.'},
{n:6,par:16,b:'BBC...D.CEEEDAA.FG.HHIFG.JJIKLMM.IKL'},
{n:6,par:18,b:'.BCDD..BCE..AAFEGHI.FJGHIKKJGH.LLMM.'},
{n:6,par:20,b:'BCCD..BEFDGG.EFAAH.II.JH..K.JLMMK.JL'},
{n:6,par:22,b:'BCCDEEB..DFFAA.DGHIIJJGH.KKK...LLMM.'},
{n:7,par:24,b:'.....BC.DEEEBC.D.FGGGAA.FHIJKK.LHIJ...L...MMMNN..'},
{n:6,par:26,b:'..BCCCDDBEFGAA.EFGHIJJF.HIKK..LLMM..'},
{n:6,par:28,b:'BBBCDEFFGCDEAAG...HI.JJ.HIKLL.MMK...'},
{n:7,par:30,b:'...BCCCDDDB.E.FFGHHE.AAG..E..xG.IJJKKK.I.LMMNNOOL'},
{n:7,par:33,b:'BC.DEFFBC.DEGHxIIDJGH.AA.JK...LLLKx..MNNOO.xM.PP.'},
{n:6,par:35,b:'BCCDDEBFFF.EAAGH.E..GHII.JJJK..LLLK.'},
{n:7,par:37,b:'BCCCD..BEFFDGGBEHHD.IJ.KAA.IJ.KLMMNJ.KL.ONPPPL.O.'},
{n:6,par:41,b:'BBCD..E.CDFFEAADGHII..GHJJJ.KHLL..K.'},
{n:6,par:46,b:'.BBBCDEFFGCDEAAGC.HHI....JIKK..JLLMM'}
];

export function gateRow(n) { return n === 6 ? 2 : 3; }
export function parseBoard(lv) {
  const n = lv.n, s = lv.b, map = {}, pieces = [], walls = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const ch = s[r * n + c];
    if (ch === '.') continue;
    if (ch === 'x') { walls.push(r * n + c); continue; }
    let p = map[ch];
    if (!p) { p = map[ch] = { id: ch, r, c, len: 0, h: false, key: ch === 'A' }; pieces.push(p); }
    p.len++; if (r === p.r && c !== p.c) p.h = true;
  }
  pieces.sort((a, b) => (b.key - a.key));
  for (const p of pieces) { p.fixed = p.h ? p.r : p.c; p.pos = p.h ? p.c : p.r; delete p.r; delete p.c; }
  return { n, pieces, walls };
}
export function occupancy(n, pieces, walls, skip = -1) {
  const g = new Int8Array(n * n).fill(-1);
  for (const w of walls) g[w] = 99;
  pieces.forEach((p, i) => { if (i === skip) return; for (let k = 0; k < p.len; k++) g[p.h ? p.fixed * n + p.pos + k : (p.pos + k) * n + p.fixed] = i; });
  return g;
}
// free range [lo, hi] of piece i's position
export function range(n, pieces, walls, i) {
  const g = occupancy(n, pieces, walls, i), p = pieces[i]; const cell = q => p.h ? p.fixed * n + q : q * n + p.fixed;
  let lo = p.pos, hi = p.pos;
  while (lo - 1 >= 0 && g[cell(lo - 1)] < 0) lo--;
  while (hi + p.len < n && g[cell(hi + p.len)] < 0) hi++;
  return [lo, hi];
}
export function isSolved(n, pieces) { return pieces[0].pos === n - pieces[0].len; }
// BFS: optimal number of slides (any distance = 1 move). Returns {moves, states, path:[[piece, toPos],...]}
export function solve(lv) {
  const { n, pieces, walls } = parseBoard(lv); const P = pieces.length;
  const len = pieces.map(p => p.len), hz = pieces.map(p => p.h), fx = pieces.map(p => p.fixed);
  const enc = s => { let v = 0; for (let i = P - 1; i >= 0; i--) v = v * 8 + s[i]; return v; };
  const dec = (v, s) => { for (let i = 0; i < P; i++) { s[i] = v % 8; v = Math.floor(v / 8); } return s; };
  const goal = n - len[0]; const start = pieces.map(p => p.pos);
  const prev = new Map(); const s0 = enc(start); prev.set(s0, null);
  if (start[0] === goal) return { moves: 0, states: 1, path: [] };
  let frontier = [s0], depth = 0; const s = new Array(P); const g = new Uint8Array(n * n);
  while (frontier.length) {
    depth++; const next = [];
    for (const v of frontier) {
      dec(v, s); g.fill(0); for (const w of walls) g[w] = 1;
      for (let i = 0; i < P; i++) for (let k = 0; k < len[i]; k++) g[hz[i] ? fx[i] * n + s[i] + k : (s[i] + k) * n + fx[i]] = 1;
      for (let i = 0; i < P; i++) {
        const o = s[i];
        for (const d of [-1, 1]) {
          let p = o;
          for (;;) {
            const np = p + d; if (np < 0 || np + len[i] > n) break;
            const q = d < 0 ? np : np + len[i] - 1;
            if (g[hz[i] ? fx[i] * n + q : q * n + fx[i]]) break;
            p = np; s[i] = p; const nv = enc(s);
            if (!prev.has(nv)) {
              prev.set(nv, [v, i, p]);
              if (i === 0 && p === goal) {
                const path = []; let x = nv; while (prev.get(x)) { const [pv, pi, pp] = prev.get(x); path.push([pi, pp]); x = pv; }
                return { moves: depth, states: prev.size, path: path.reverse() };
              }
              next.push(nv);
            }
          }
          s[i] = o;
        }
      }
    }
    frontier = next;
  }
  return { moves: -1, states: prev.size, path: null };
}

// ---------------------------------------------------------------- presentation
const CSS = `
.sld-wrap{position:absolute;inset:0;overflow:hidden;user-select:none;-webkit-user-select:none;
  font-family:'Nunito',system-ui,sans-serif;color:var(--pz-ink,#f2e9d0);
  background:radial-gradient(ellipse at 40% 45%,#1a333a 0%,var(--pz-bg,#0d1b20) 72%)}
.sld-board{position:absolute;touch-action:none;cursor:grab}
.sld-board.drag{cursor:grabbing}
.sld-panel{position:absolute;display:flex;flex-direction:column;align-items:stretch;justify-content:center;gap:10px}
.sld-card{background:linear-gradient(170deg,#1a3238,#12252a);border:1px solid var(--pz-line,#2b4a52);border-radius:14px;padding:10px 12px;
  box-shadow:inset 0 1px 0 #ffffff10,0 4px 14px #0006;text-align:center}
.sld-lbl{font:700 11px 'Cinzel',serif;letter-spacing:.12em;color:var(--pz-dim,#9fb3ad);text-transform:uppercase}
.sld-big{font:700 30px 'Cinzel',serif;line-height:1.1;color:var(--pz-ink,#f2e9d0)}
.sld-big.over{color:var(--pz-red,#e0604a)}
.sld-par{font-size:13px;color:var(--pz-dim,#9fb3ad)}.sld-par b{color:var(--pz-gold,#e7b24c)}
.sld-stars{display:flex;gap:3px;justify-content:center;margin-top:4px}
.sld-stars svg{width:18px;height:18px;transition:opacity .25s,transform .25s}.sld-stars svg.off{opacity:.2;transform:scale(.85)}
.sld-btns{display:flex;gap:10px}
.sld-btn{flex:1;min-height:44px;border-radius:12px;border:1px solid var(--pz-line,#2b4a52);background:linear-gradient(#21404a,#15292f);
  color:var(--pz-ink,#f2e9d0);font:700 14px 'Cinzel',serif;cursor:pointer;box-shadow:inset 0 1px 0 #ffffff14,0 3px 8px #0006;
  display:flex;align-items:center;justify-content:center;gap:6px}
.sld-btn:active{transform:translateY(1px);border-color:var(--pz-teal,#52d6c4)}
.sld-btn:disabled{opacity:.4}
.sld-btn svg{width:16px;height:16px}
.sld-hint{font-size:12px;color:var(--pz-dim,#9fb3ad);text-align:center;line-height:1.3}`;
const STAR = '<svg viewBox="0 0 24 24"><path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7-6.2-3.8-6.2 3.8 1.6-7L2 9.2l7.1-.6z" fill="#e7b24c" stroke="#fff3c4" stroke-width="1"/></svg>';
const UNDO = '<svg viewBox="0 0 24 24"><path d="M9 5L3 11l6 6M4 11h10a6 6 0 010 12h-3" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" transform="translate(0,-2)"/></svg>';
const RESET = '<svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 11-2.6-5.9M20 3v5h-5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function rr(x, a, b, w, h, r) { r = Math.min(r, w / 2, h / 2); x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
function mk(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; }
function hashStr(s) { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

// a timber beam with procedural grain and iron bands; drawn horizontally (L x T px), rotated by caller
function drawBeam(L, T, seed, tint) {
  const c = mk(L, T), x = c.getContext('2d'); let sd = seed || 1; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const m = T * 0.07, w = L - 2 * m, h = T - 2 * m, rad = T * 0.16;
  // drop shadow
  x.save(); x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = T * 0.12; x.shadowOffsetY = T * 0.05;
  rr(x, m, m, w, h, rad); const hue = 24 + tint * 10, lit = 34 + tint * 6;
  const base = x.createLinearGradient(0, m, 0, m + h); base.addColorStop(0, `hsl(${hue},48%,${lit + 12}%)`); base.addColorStop(0.5, `hsl(${hue},50%,${lit}%)`); base.addColorStop(1, `hsl(${hue - 4},52%,${lit - 12}%)`);
  x.fillStyle = base; x.fill(); x.restore();
  x.save(); rr(x, m, m, w, h, rad); x.clip();
  // grain: wavy lines along the length with a knot
  const kx = m + w * (0.3 + rnd() * 0.4), ky = m + h * (0.25 + rnd() * 0.5), kr = h * (0.12 + rnd() * 0.08);
  const lines = Math.max(6, Math.round(h / 3.2));
  for (let i = 0; i < lines; i++) {
    const y0 = m + (i + 0.5) * h / lines, ph = rnd() * 6, amp = h * 0.03 * (0.5 + rnd()), fq = (2 + rnd() * 3) / L;
    x.beginPath();
    for (let px = m; px <= m + w; px += 3) {
      const dx = px - kx, dy = y0 - ky, d = Math.sqrt(dx * dx + dy * dy);
      const bend = d < kr * 3.5 ? (dy >= 0 ? 1 : -1) * (kr * 3.5 - d) * 0.35 : 0;
      const yy = y0 + Math.sin(px * fq * 6.283 + ph) * amp + bend;
      px === m ? x.moveTo(px, yy) : x.lineTo(px, yy);
    }
    x.strokeStyle = `rgba(${rnd() < 0.5 ? '60,30,12' : '40,18,6'},${0.25 + rnd() * 0.3})`; x.lineWidth = Math.max(0.6, h * 0.012 + rnd() * h * 0.012); x.stroke();
  }
  // knot
  const kg = x.createRadialGradient(kx, ky, 0, kx, ky, kr); kg.addColorStop(0, 'rgba(40,18,6,.85)'); kg.addColorStop(0.6, 'rgba(70,34,12,.5)'); kg.addColorStop(1, 'rgba(70,34,12,0)');
  x.fillStyle = kg; x.beginPath(); x.ellipse(kx, ky, kr * 1.6, kr, 0, 0, 7); x.fill();
  // top light + bottom bevel
  const sh = x.createLinearGradient(0, m, 0, m + h); sh.addColorStop(0, 'rgba(255,230,190,.28)'); sh.addColorStop(0.18, 'rgba(255,230,190,0)'); sh.addColorStop(0.8, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.35)');
  x.fillStyle = sh; x.fillRect(m, m, w, h);
  // iron bands
  const bw = Math.max(4, T * 0.16);
  for (const bx of [m + T * 0.28, m + w - T * 0.28 - bw]) {
    const ig = x.createLinearGradient(0, m, 0, m + h); ig.addColorStop(0, '#9aa2a4'); ig.addColorStop(0.15, '#5c6467'); ig.addColorStop(0.85, '#2c3133'); ig.addColorStop(1, '#1b1f20');
    x.fillStyle = ig; x.fillRect(bx, m, bw, h);
    x.fillStyle = 'rgba(255,255,255,.25)'; x.fillRect(bx, m, Math.max(1, bw * 0.18), h);
    for (const ry of [m + h * 0.22, m + h * 0.78]) {
      const rg = x.createRadialGradient(bx + bw / 2 - bw * 0.1, ry - bw * 0.1, 0, bx + bw / 2, ry, bw * 0.32);
      rg.addColorStop(0, '#e6e9e6'); rg.addColorStop(1, '#3a3f40'); x.fillStyle = rg; x.beginPath(); x.arc(bx + bw / 2, ry, bw * 0.26, 0, 7); x.fill();
    }
  }
  x.restore();
  rr(x, m + 0.5, m + 0.5, w - 1, h - 1, rad); x.strokeStyle = 'rgba(30,14,4,.8)'; x.lineWidth = Math.max(1, T * 0.025); x.stroke();
  return c;
}
function drawKey(L, T) {
  const c = mk(L, T), x = c.getContext('2d'); const m = T * 0.07, w = L - 2 * m, h = T - 2 * m;
  x.save(); x.shadowColor = 'rgba(231,178,76,.7)'; x.shadowBlur = T * 0.25;
  rr(x, m, m, w, h, T * 0.18); const g = x.createLinearGradient(0, m, 0, m + h);
  g.addColorStop(0, '#fff0b0'); g.addColorStop(0.25, '#f0c35a'); g.addColorStop(0.7, '#b9801f'); g.addColorStop(1, '#6e4608');
  x.fillStyle = g; x.fill(); x.restore();
  rr(x, m + T * 0.1, m + T * 0.1, w - T * 0.2, h - T * 0.2, T * 0.12); x.strokeStyle = 'rgba(110,70,8,.7)'; x.lineWidth = Math.max(1, T * 0.035); x.stroke();
  // engraved key glyph
  const cy = T / 2, bx = m + w * 0.22, r = h * 0.2;
  x.save(); x.strokeStyle = '#6e4608'; x.fillStyle = '#6e4608'; x.lineWidth = h * 0.1; x.lineCap = 'round';
  x.beginPath(); x.arc(bx, cy, r, 0, 7); x.stroke();
  x.beginPath(); x.moveTo(bx + r, cy); x.lineTo(m + w * 0.82, cy); x.stroke();
  x.beginPath(); x.moveTo(m + w * 0.7, cy); x.lineTo(m + w * 0.7, cy + h * 0.2); x.moveTo(m + w * 0.8, cy); x.lineTo(m + w * 0.8, cy + h * 0.16); x.stroke();
  x.translate(0, -h * 0.03); x.strokeStyle = 'rgba(255,248,210,.55)'; x.lineWidth = h * 0.035;
  x.beginPath(); x.arc(bx, cy, r, Math.PI, Math.PI * 1.8); x.stroke(); x.beginPath(); x.moveTo(bx + r, cy - h * 0.04); x.lineTo(m + w * 0.82, cy - h * 0.04); x.stroke();
  x.restore();
  // sheen
  const sh = x.createLinearGradient(m, 0, m + w, 0); sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(0.45, 'rgba(255,255,255,.18)'); sh.addColorStop(0.55, 'rgba(255,255,255,0)');
  rr(x, m, m, w, h * 0.5, T * 0.18); x.fillStyle = sh; x.fill();
  return c;
}
function drawPillar(S) {
  const c = mk(S, S), x = c.getContext('2d'); const m = S * 0.05;
  const g = x.createLinearGradient(0, 0, S, S); g.addColorStop(0, '#7b8c88'); g.addColorStop(1, '#2c3a3c');
  rr(x, m, m, S - 2 * m, S - 2 * m, S * 0.1); x.fillStyle = g; x.fill();
  const g2 = x.createLinearGradient(0, 0, 0, S); g2.addColorStop(0, '#62746f'); g2.addColorStop(1, '#3a4a4b');
  rr(x, S * 0.16, S * 0.16, S * 0.68, S * 0.68, S * 0.06); x.fillStyle = g2; x.fill();
  x.strokeStyle = 'rgba(82,214,196,.35)'; x.lineWidth = Math.max(1, S * 0.04);
  x.beginPath(); x.moveTo(S * 0.5, S * 0.28); x.lineTo(S * 0.68, S * 0.5); x.lineTo(S * 0.5, S * 0.72); x.lineTo(S * 0.32, S * 0.5); x.closePath(); x.stroke();
  return c;
}

export default {
  id: 'slider',
  title: 'The Jammed Gate',
  blurb: 'Slide the timber beams along their length to clear a path, then guide the golden key block out through the gate on the right.',
  levels: LEVELS,
  mount(root, levelIndex, api) {
    if (!document.getElementById('sld-style')) { const st = document.createElement('style'); st.id = 'sld-style'; st.textContent = CSS; document.head.appendChild(st); }
    const lv = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, levelIndex | 0))];
    const base = parseBoard(lv); const n = base.n, walls = base.walls, GR = gateRow(n);
    let pieces = base.pieces.map(p => ({ ...p })); let history = []; let moves = 0; let solved = false;
    const wrap = document.createElement('div'); wrap.className = 'sld-wrap'; root.appendChild(wrap);
    const cv = document.createElement('canvas'); cv.className = 'sld-board'; wrap.appendChild(cv); const ctx = cv.getContext('2d');
    const panel = document.createElement('div'); panel.className = 'sld-panel'; wrap.appendChild(panel);
    panel.innerHTML = `<div class="sld-card"><div class="sld-lbl">Moves</div><div class="sld-big">0</div>
      <div class="sld-par">Par <b>${lv.par}</b></div><div class="sld-stars">${STAR}${STAR}${STAR}</div></div>
      <div class="sld-btns"><button class="sld-btn" data-a="undo">${UNDO}Undo</button><button class="sld-btn" data-a="reset">${RESET}Reset</button></div>
      <div class="sld-hint">Drag beams along their grain. Free the golden key through the gate.</div>`;
    const movesEl = panel.querySelector('.sld-big'), starEls = [...panel.querySelectorAll('.sld-stars svg')];
    const undoBtn = panel.querySelector('[data-a=undo]'), resetBtn = panel.querySelector('[data-a=reset]'), hintEl = panel.querySelector('.sld-hint');
    const starsFor = m => m <= lv.par ? 3 : m <= lv.par + 5 ? 2 : 1;
    function hud() {
      movesEl.textContent = moves; movesEl.classList.toggle('over', moves > lv.par);
      const st = starsFor(moves); starEls.forEach((e, i) => e.classList.toggle('off', i >= st));
      undoBtn.disabled = !history.length || solved; resetBtn.disabled = solved;
    }
    undoBtn.addEventListener('click', () => { if (!history.length || solved || drag) return; const h = history.pop(); anim.push({ i: h[0], from: pieces[h[0]].pos, to: h[1], t: 0 }); pieces[h[0]].pos = h[1]; moves--; api.sfx && api.sfx('undo'); hud(); });
    resetBtn.addEventListener('click', () => { if (solved || drag) return; if (!moves && !history.length) return; pieces = base.pieces.map(p => ({ ...p })); history = []; moves = 0; anim = []; api.sfx && api.sfx('undo'); hud(); });

    let dpr = 1, S = 40, ox = 0, oy = 0, W = 0, H = 0, frame = 0, sprites = [], keySpr = null, pillar = null, bg = null;
    function layout() {
      const RW = root.clientWidth, RH = root.clientHeight; if (!RW || !RH) return;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      const land = RW >= RH * 1.1, pad = 10; const units = n + 1.5; // frame + gate
      let bw, bh, bx, by;
      if (land) {
        const pw = Math.max(150, Math.min(220, RW * 0.26));
        S = Math.floor(Math.min((RW - pw - 3 * pad) / (units + 0.5), (RH - 2 * pad) / units));
        bw = Math.round(S * (units + 0.5)); bh = Math.round(S * units);
        const total = bw + pad * 2 + pw; bx = Math.round((RW - total) / 2); by = Math.round((RH - bh) / 2);
        Object.assign(panel.style, { left: (bx + bw + pad * 2) + 'px', top: pad + 'px', width: pw + 'px', height: (RH - 2 * pad) + 'px', flexDirection: 'column' });
        hintEl.style.display = RH < 300 ? 'none' : '';
      } else {
        const ph = 210;
        S = Math.floor(Math.min((RW - 2 * pad) / (units + 0.5), (RH - ph - 3 * pad) / units));
        bw = Math.round(S * (units + 0.5)); bh = Math.round(S * units);
        const total = bh + pad + ph; bx = Math.round((RW - bw) / 2); by = Math.max(pad, Math.round((RH - total) / 2));
        const pw = Math.min(RW - 2 * pad, 360);
        Object.assign(panel.style, { left: Math.round((RW - pw) / 2) + 'px', top: (by + bh + pad) + 'px', width: pw + 'px', height: ph + 'px', flexDirection: 'column' });
        hintEl.style.display = '';
      }
      Object.assign(cv.style, { left: bx + 'px', top: by + 'px', width: bw + 'px', height: bh + 'px' });
      W = bw; H = bh; cv.width = Math.round(bw * dpr); cv.height = Math.round(bh * dpr);
      ox = S * 0.75; oy = S * 0.75; // board origin inside frame (css px)
      buildSprites();
    }
    function buildSprites() {
      const s = S * dpr;
      sprites = pieces.map((p, i) => i === 0 ? null : drawBeam(p.len * s, s, hashStr(lv.b + p.id), (hashStr(p.id) % 5) / 4));
      keySpr = drawKey(pieces[0].len * s, s); pillar = drawPillar(s);
      // static background: carved stone frame, floor, gate
      bg = mk(cv.width, cv.height); const x = bg.getContext('2d'); const O = ox * dpr, fw = n * s;
      let sd = hashStr(lv.b) || 3; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
      // outer frame
      const fr = x.createLinearGradient(0, 0, 0, bg.height); fr.addColorStop(0, '#6f7f7a'); fr.addColorStop(0.5, '#4b5a58'); fr.addColorStop(1, '#2d3a3b');
      rr(x, s * 0.1, s * 0.1, O * 2 + fw - s * 0.2, O * 2 + fw - s * 0.2, s * 0.35); x.fillStyle = fr; x.fill();
      // frame blocks (masonry)
      x.save(); rr(x, s * 0.1, s * 0.1, O * 2 + fw - s * 0.2, O * 2 + fw - s * 0.2, s * 0.35); x.clip();
      x.strokeStyle = 'rgba(0,0,0,.28)'; x.lineWidth = Math.max(1, s * 0.03);
      for (let k = 0; k <= n * 2 + 2; k++) { const t = k * s * 0.5 + O * 0.2; x.beginPath(); x.moveTo(t, 0); x.lineTo(t, O); x.moveTo(t + s * 0.25, O + fw); x.lineTo(t + s * 0.25, bg.height); x.moveTo(0, t); x.lineTo(O, t); x.moveTo(O + fw, t + s * 0.25); x.lineTo(O * 2 + fw, t + s * 0.25); x.stroke(); }
      for (let k = 0; k < 40; k++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '0,0,0'},${0.04 + rnd() * 0.06})`; x.beginPath(); x.arc(rnd() * bg.width, rnd() * bg.height, s * (0.03 + rnd() * 0.08), 0, 7); x.fill(); }
      x.restore();
      // inner recess
      x.save(); x.shadowColor = 'rgba(0,0,0,.8)'; x.shadowBlur = s * 0.3;
      rr(x, O - s * 0.08, O - s * 0.08, fw + s * 0.16, fw + s * 0.16, s * 0.12); x.fillStyle = '#0b1518'; x.fill(); x.restore();
      // floor tiles
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        const l = 13 + rnd() * 5; const tg = x.createLinearGradient(0, O + r * s, 0, O + (r + 1) * s);
        tg.addColorStop(0, `hsl(192,22%,${l + 3}%)`); tg.addColorStop(1, `hsl(192,24%,${l - 2}%)`);
        rr(x, O + c * s + s * 0.04, O + r * s + s * 0.04, s * 0.92, s * 0.92, s * 0.08); x.fillStyle = tg; x.fill();
      }
      // gold trim
      x.strokeStyle = 'rgba(231,178,76,.55)'; x.lineWidth = Math.max(1, s * 0.04); rr(x, O - s * 0.14, O - s * 0.14, fw + s * 0.28, fw + s * 0.28, s * 0.16); x.stroke();
      // gate opening on the right edge
      const gy = O + GR * s, gx = O + fw - s * 0.1;
      x.save(); const gg = x.createLinearGradient(gx, 0, bg.width, 0); gg.addColorStop(0, '#0b1518'); gg.addColorStop(1, '#040809');
      x.fillStyle = gg; x.fillRect(gx, gy + s * 0.04, bg.width - gx, s * 0.92);
      const glow = x.createRadialGradient(bg.width, gy + s / 2, 0, bg.width, gy + s / 2, s * 1.6); glow.addColorStop(0, 'rgba(231,178,76,.55)'); glow.addColorStop(1, 'rgba(231,178,76,0)');
      x.fillStyle = glow; x.fillRect(gx, gy - s, bg.width - gx, s * 3);
      // gate posts
      for (const py of [gy - s * 0.12, gy + s * 0.96]) { const pg = x.createLinearGradient(0, py, 0, py + s * 0.16); pg.addColorStop(0, '#f6d78c'); pg.addColorStop(1, '#7a5512'); x.fillStyle = pg; x.fillRect(gx, py, bg.width - gx, s * 0.16); }
      x.restore();
      // carved diamond studs along the frame
      const stud = (cx, cy) => { const r = s * 0.09; x.beginPath(); x.moveTo(cx, cy - r); x.lineTo(cx + r, cy); x.lineTo(cx, cy + r); x.lineTo(cx - r, cy); x.closePath();
        x.fillStyle = 'rgba(10,20,22,.55)'; x.fill(); x.strokeStyle = 'rgba(82,214,196,.45)'; x.lineWidth = Math.max(1, s * 0.025); x.stroke(); };
      for (let k = 0; k < n; k++) { stud(O + k * s + s / 2, O * 0.42); stud(O + k * s + s / 2, O + fw + O * 0.58); stud(O * 0.42, O + k * s + s / 2); if (k !== GR) stud(O + fw + O * 0.58, O + k * s + s / 2); }
    }

    // ---------- interaction
    let drag = null, anim = [], winT = -1, hover = -1;
    const cellAt = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left - ox) / S, (e.clientY - r.top - oy) / S]; };
    cv.addEventListener('pointerdown', e => {
      if (solved || drag) return; e.preventDefault();
      const [fx, fy] = cellAt(e); const c = Math.floor(fx), r = Math.floor(fy); if (c < 0 || r < 0 || c >= n || r >= n) return;
      const g = occupancy(n, pieces, walls); const i = g[r * n + c]; if (i < 0 || i === 99) return;
      anim = anim.filter(a => a.i !== i);
      const [lo, hi] = range(n, pieces, walls, i);
      drag = { i, id: e.pointerId, start: pieces[i].h ? fx : fy, pos0: pieces[i].pos, cur: pieces[i].pos, lo, hi };
      try { cv.setPointerCapture(e.pointerId); } catch (_) {}
      cv.classList.add('drag'); api.sfx && api.sfx('tap');
    });
    cv.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return; const [fx, fy] = cellAt(e); const p = pieces[drag.i];
      const v = drag.pos0 + ((p.h ? fx : fy) - drag.start);
      // soft resistance beyond the free range
      const over = v < drag.lo ? v - drag.lo : v > drag.hi ? v - drag.hi : 0;
      drag.cur = Math.max(drag.lo, Math.min(drag.hi, v)) + over * 0.12;
    });
    const end = e => {
      if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; cv.classList.remove('drag');
      const p = pieces[d.i]; const target = Math.max(d.lo, Math.min(d.hi, Math.round(d.cur)));
      anim.push({ i: d.i, from: d.cur, to: target, t: 0 });
      if (target !== p.pos) { history.push([d.i, p.pos]); p.pos = target; moves++; api.sfx && api.sfx('move'); hud(); if (isSolved(n, pieces)) win(); }
    };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    function win() { solved = true; winT = 0; hud(); api.sfx && api.sfx('win'); }

    // ---------- render loop
    let raf = 0, alive = true, last = performance.now(); const sparks = [];
    function loop(now) {
      if (!alive) return; raf = requestAnimationFrame(loop); const dt = Math.min(0.05, (now - last) / 1000); last = now;
      for (const a of anim) a.t += dt; anim = anim.filter(a => a.t < 0.14);
      if (winT >= 0) {
        winT += dt;
        if (Math.random() < 0.6) sparks.push({ x: n + 0.2, y: GR + 0.5 + (Math.random() - 0.5) * 0.8, vx: 1 + Math.random() * 2, vy: (Math.random() - 0.5) * 2, t: 0 });
        if (winT > 1.15 && !solved2) { solved2 = true; api.solve({ moves, stars: starsFor(moves) }); }
      }
      for (const s of sparks) { s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; }
      while (sparks.length && sparks[0].t > 0.8) sparks.shift();
      draw(now / 1000);
    }
    let solved2 = false;
    function posOf(i) {
      if (drag && drag.i === i) return drag.cur;
      const a = anim.find(a => a.i === i); if (a) { const k = Math.min(1, a.t / 0.14); const e = 1 - (1 - k) * (1 - k); return a.from + (a.to - a.from) * e; }
      let p = pieces[i].pos; if (i === 0 && winT > 0) { const k = Math.min(1, winT / 0.9); p += k * k * (pieces[0].len + 1.2); } return p;
    }
    function draw(t) {
      if (!bg) return; const s = S * dpr, O = ox * dpr;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawImage(bg, 0, 0);
      for (const w of walls) ctx.drawImage(pillar, O + (w % n) * s, O + Math.floor(w / n) * s);
      // key path hint glow on gate row
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.08 + 0.04 * Math.sin(t * 2.5);
      ctx.fillStyle = '#e7b24c'; ctx.fillRect(O, O + GR * s + s * 0.42, n * s + O, s * 0.16); ctx.restore();
      // clip so the key can slide out through the gate but beams stay inside
      const order = pieces.map((_, i) => i).filter(i => !(drag && drag.i === i)); if (drag) order.push(drag.i);
      for (const i of order) {
        const p = pieces[i], pos = posOf(i); const x = O + (p.h ? pos : p.fixed) * s, y = O + (p.h ? p.fixed : pos) * s;
        const spr = i === 0 ? keySpr : sprites[i]; const lifted = drag && drag.i === i;
        ctx.save();
        if (lifted) { ctx.shadowColor = 'rgba(82,214,196,.9)'; ctx.shadowBlur = s * 0.35; }
        if (i === 0 && winT > 0) { ctx.beginPath(); ctx.rect(0, 0, cv.width - s * 0.02, cv.height); ctx.clip(); }
        if (p.h) ctx.drawImage(spr, x, y);
        else { ctx.translate(x + s, y); ctx.rotate(Math.PI / 2); ctx.drawImage(spr, 0, 0); }
        ctx.restore();
        if (lifted) { ctx.save(); ctx.strokeStyle = 'rgba(82,214,196,.9)'; ctx.lineWidth = Math.max(2, s * 0.05); rr(ctx, x + s * 0.06, y + s * 0.06, (p.h ? p.len : 1) * s - s * 0.12, (p.h ? 1 : p.len) * s - s * 0.12, s * 0.16); ctx.stroke(); ctx.restore(); }
      }
      if (sparks.length) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        for (const sp of sparks) { const k = 1 - sp.t / 0.8; ctx.globalAlpha = k; const g = ctx.createRadialGradient(O + sp.x * s, O + sp.y * s, 0, O + sp.x * s, O + sp.y * s, s * 0.18); g.addColorStop(0, '#fff3c4'); g.addColorStop(1, 'rgba(231,178,76,0)'); ctx.fillStyle = g; ctx.fillRect(O + sp.x * s - s * 0.2, O + sp.y * s - s * 0.2, s * 0.4, s * 0.4); }
        ctx.restore();
      }
    }

    hud(); layout();
    const ro = new ResizeObserver(() => layout()); ro.observe(root);
    raf = requestAnimationFrame(loop);
    return { destroy() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); wrap.remove(); } };
  }
};
