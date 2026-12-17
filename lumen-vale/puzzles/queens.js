// Crown of Regions · one crown per row, column and coloured region; crowns never touch.

/* ======================================================================
   LOGIC (shared with puzzles/test/queens.test.mjs)
   A level is a string of N*N region letters ('a'..), row-major.
   ====================================================================== */
export function parseLevel(str) {
  const n = Math.round(Math.sqrt(str.length));
  if (n * n !== str.length) throw new Error('level is not square');
  const reg = [...str].map((c) => c.charCodeAt(0) - 97);
  return { n, reg };
}

// Count solutions (stops at `limit`). Returns { count, first }.
export function countSolutions(n, reg, limit = 2) {
  const cols = new Array(n).fill(-1);
  let count = 0, first = null, colMask = 0, regMask = 0;
  const rec = (r, prevC) => {
    if (r === n) { count++; if (!first) first = cols.slice(); return count >= limit; }
    for (let c = 0; c < n; c++) {
      if (colMask & (1 << c)) continue;
      if (prevC >= 0 && Math.abs(prevC - c) <= 1) continue;
      const g = reg[r * n + c];
      if (regMask & (1 << g)) continue;
      colMask |= 1 << c; regMask |= 1 << g; cols[r] = c;
      const stop = rec(r + 1, c);
      colMask &= ~(1 << c); regMask &= ~(1 << g);
      if (stop) return true;
    }
    return false;
  };
  rec(0, -1);
  return { count, first };
}

// Human-style deduction solver. Rules (cheapest first):
//  1 single   · a row/column/region has one candidate cell left: crown it
//  2 confine  · a unit's candidates lie inside one other unit: clear the rest of that unit
//  3 probe    · crowning a cell would wipe out some unit: mark X
//  4 groups   · k regions confined to k rows/cols (or k rows/cols to k regions): clear the rest
//  5 chain    · crowning a cell leads, by rules 1-2, to a contradiction: mark X
//  6 guess    · fallback search (counts nodes)
export function logicSolve(n, reg) {
  const N2 = n * n;
  const units = []; // each unit: array of cells; type 0 row,1 col,2 region
  for (let r = 0; r < n; r++) units.push({ t: 0, cells: [...Array(n)].map((_, c) => r * n + c) });
  for (let c = 0; c < n; c++) units.push({ t: 1, cells: [...Array(n)].map((_, r) => r * n + c) });
  for (let g = 0; g < n; g++) units.push({ t: 2, cells: [] });
  for (let i = 0; i < N2; i++) units[2 * n + reg[i]].cells.push(i);
  const unitsOf = [...Array(N2)].map((_, i) => [Math.floor(i / n), n + (i % n), 2 * n + reg[i]]);
  const neigh = [...Array(N2)].map((_, i) => {
    const r = Math.floor(i / n), c = i % n, out = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue; const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < n && cc >= 0 && cc < n) out.push(rr * n + cc);
    }
    return out;
  });
  const uses = [0, 0, 0, 0, 0, 0, 0];
  let guessNodes = 0;

  // state: cand Uint8Array (1 candidate), crown Uint8Array
  const place = (st, i) => {
    st.crown[i] = 1; st.cand[i] = 0;
    for (const u of unitsOf[i]) for (const j of units[u].cells) st.cand[j] = 0;
    for (const j of neigh[i]) st.cand[j] = 0;
  };
  const unitDone = (st, u) => units[u].cells.some((j) => st.crown[j]);
  const candsOf = (st, u) => units[u].cells.filter((j) => st.cand[j]);
  const contradiction = (st) => units.some((u, k) => !unitDone(st, k) && !candsOf(st, k).length);
  const solved = (st) => st.crown.reduce((a, b) => a + b, 0) === n;
  const clone = (st) => ({ cand: st.cand.slice(), crown: st.crown.slice() });

  const rule1 = (st) => {
    for (let u = 0; u < units.length; u++) {
      if (unitDone(st, u)) continue; const cs = candsOf(st, u);
      if (cs.length === 1) { place(st, cs[0]); return true; }
    }
    return false;
  };
  const rule2 = (st) => {
    for (let u = 0; u < units.length; u++) {
      if (unitDone(st, u)) continue; const cs = candsOf(st, u); if (!cs.length) continue;
      for (let k = 0; k < 3; k++) {
        if (k === units[u].t) continue;
        const target = unitsOf[cs[0]][k];
        if (!cs.every((j) => unitsOf[j][k] === target)) continue;
        let ch = false;
        for (const j of units[target].cells) if (st.cand[j] && !cs.includes(j)) { st.cand[j] = 0; ch = true; }
        if (ch) return true;
      }
    }
    return false;
  };
  const wouldBreak = (st, i) => { const s2 = clone(st); place(s2, i); return contradiction(s2); };
  const rule3 = (st) => {
    for (let i = 0; i < N2; i++) if (st.cand[i] && wouldBreak(st, i)) { st.cand[i] = 0; return true; }
    return false;
  };
  const rule4 = (st) => {
    // regions vs lines, lines vs regions (k = 2..n-2)
    const open = (t) => units.map((u, k) => k).filter((k) => units[k].t === t && !unitDone(st, k));
    const tryGroups = (fromT, toT) => {
      const from = open(fromT);
      const spans = from.map((u) => new Set(candsOf(st, u).map((j) => unitsOf[j][toT])));
      const m = from.length;
      if (m > 14) return false;
      for (let mask = 1; mask < (1 << m); mask++) {
        const k = popcount(mask); if (k < 2 || k > m - 1) continue;
        const span = new Set();
        for (let x = 0; x < m; x++) if (mask & (1 << x)) for (const v of spans[x]) span.add(v);
        if (span.size !== k) continue;
        const inside = new Set(); for (let x = 0; x < m; x++) if (mask & (1 << x)) inside.add(from[x]);
        let ch = false;
        for (const t of span) for (const j of units[t].cells) {
          if (st.cand[j] && !inside.has(unitsOf[j][fromT])) { st.cand[j] = 0; ch = true; }
        }
        if (ch) return true;
      }
      return false;
    };
    return tryGroups(2, 0) || tryGroups(2, 1) || tryGroups(0, 2) || tryGroups(1, 2);
  };
  const propagate12 = (st) => { for (;;) { if (contradiction(st)) return false; if (solved(st)) return true; if (!(rule1(st) || rule2(st))) return true; } };
  const rule5 = (st) => {
    for (let i = 0; i < N2; i++) {
      if (!st.cand[i]) continue;
      const s2 = clone(st); place(s2, i);
      if (!propagate12(s2)) { st.cand[i] = 0; return true; }
    }
    return false;
  };
  const rules = [null, rule1, rule2, rule3, rule4, rule5];
  const run = (st, count) => {
    for (;;) {
      if (contradiction(st)) return false;
      if (solved(st)) return true;
      let did = false;
      for (let k = 1; k <= 5; k++) if (rules[k](st)) { if (count) uses[k]++; did = true; break; }
      if (!did) return null;
    }
  };
  const st = { cand: new Uint8Array(N2).fill(1), crown: new Uint8Array(N2) };
  let res = run(st, true);
  let maxRule = 0; for (let k = 1; k <= 5; k++) if (uses[k]) maxRule = k;
  if (res === null) {
    // guess search
    maxRule = 6;
    const search = (s) => {
      guessNodes++;
      const r = run(s, false); if (r !== null) return r;
      const i = s.cand.indexOf(1);
      const a = clone(s); place(a, i); if (search(a)) return true;
      const b = clone(s); b.cand[i] = 0; return search(b);
    };
    res = search(st);
    uses[6] = guessNodes;
  }
  const score = uses[1] * 1 + uses[2] * 2 + uses[3] * 4 + uses[4] * 7 + uses[5] * 12 + uses[6] * 30;
  return { ok: !!res, uses, maxRule, score };
}
function popcount(x) { let c = 0; while (x) { x &= x - 1; c++; } return c; }

// Conflicts on a player board: returns Set of crown cells that clash.
export function conflicts(n, reg, crowns) {
  const bad = new Set(); const list = [];
  for (let i = 0; i < n * n; i++) if (crowns[i]) list.push(i);
  for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
    const i = list[a], j = list[b];
    const ri = Math.floor(i / n), ci = i % n, rj = Math.floor(j / n), cj = j % n;
    if (ri === rj || ci === cj || reg[i] === reg[j] || (Math.abs(ri - rj) <= 1 && Math.abs(ci - cj) <= 1)) { bad.add(i); bad.add(j); }
  }
  return bad;
}

/* ======================================================================
   LEVELS (generated + verified unique, ordered by logic difficulty)
   ====================================================================== */
const LEVELS = [
  'aabbcbbbccbdbccedeeeeeeee',
  'aaabbaabbbcdddbcceebccccc',
  'abbbbbaabcdbaaccddaefdddeeedddeeeeee',
  'aaaaaabaaaaabcccddccecfdcceefdeeeffd',
  'abbcddbbbcddbbccddbbcceebbcccefffcee',
  'aaaaaabaaccbbbaddccbeaadddbeafdeeeeddddeeeddddegg',
  'abbbcccabbcccdeeeccddeeeeccdffeeeddgffgdddgggggdd',
  'aaabbbbacdddbbeccdbbbeeddbfbeggggfgeggggggeeggggg',
  'aaaaabbcaabbbbccaaabdccdaeeeddcdeeedddddefegddddeffddhddeeffdddd',
  'aaaaaaabaacaaabbaacdbbbbacceebebccfeeeebcffeeggbffffeggggggggghh',
  'abbbbcccabbbbccdeffbbbcdeeffbdddeeeebgdgeeggggggeehggggghhhggggg',
  'aaaabbbbcccaaaabcdccabbbcdccbbbbdddceffgdddcefgghhdheggehhhheeee',
  'aabccddddaaeccdcfdaeeecccffggeeehcffgeeeehcffggeeehhffigeeeghffiggggghhfiigggghff',
  'aabbbbbbbaaacbdbdbaecccdddbcccccdddbcccfccgddcccffcdddchccffiidchhhiiiddhhiiiiiid',
  'aaaabbbccaaabbbcccaaaadcccceaaaddccceafffddcgeffffddccefehhdccceeeehdccciiehhcccc',
  'aabbbbbbbbabbcccbcddabbbbcccddebfbgggdddffffgggdhdfffgggghhdffggggiihhfggggiiijhggggiijjjhggiiiiiijj',
  'aabbbcccccaaaabbccccaddbbeeeccdddbffgeggddfffhggggdhhhhhiggghhhhhhiigghhhhhiiiigjhhhhihiiijjjhhhhhhh',
  'aaaaaabbbbacdeeaafbbccddeeffggchddeeiiighhddeeiiighhhddeiiiihhhdeeieiihhheeeeeiihheeejjeeihhhjjjjjii',
];

export default {
  id: 'queens',
  title: 'Crown of Regions',
  blurb: 'Place one crown in every row, column and colour region. Crowns may never touch, not even at the corners.',
  levels: LEVELS,
  mount(root, levelIndex, api) { return mountQueens(root, LEVELS[levelIndex] || LEVELS[0], levelIndex, api); },
};

const COLORS = ['#9e3a44', '#c08a3a', '#3f8f68', '#3d679f', '#7b54a3', '#2b9196', '#b0623a', '#7f8f3c', '#c27f9b', '#5e6a7d'];
const CSS = `
.queens-wrap{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:14px;padding:10px;box-sizing:border-box;
 font-family:'Nunito',system-ui,sans-serif;color:var(--pz-ink,#f2e9d0);user-select:none;-webkit-user-select:none}
.queens-wrap.queens-col{flex-direction:column;gap:10px}
.queens-canvas{display:block;touch-action:none;cursor:pointer;flex:none}
.queens-panel{flex:none;display:flex;flex-direction:column;gap:10px;background:linear-gradient(180deg,var(--pz-panel,#15292f),#10211f);
 border:1px solid var(--pz-line,#2b4a52);border-radius:14px;padding:14px;box-sizing:border-box;box-shadow:inset 0 1px 0 rgba(255,255,255,.05),0 6px 18px rgba(0,0,0,.35)}
.queens-col .queens-panel{flex-direction:row;flex-wrap:wrap;align-items:center;justify-content:space-between;padding:10px 12px;gap:8px 12px}
.queens-trial{font-family:'Cinzel',serif;color:var(--pz-gold,#e7b24c);font-size:13px;letter-spacing:.14em;text-transform:uppercase}
.queens-goal{font-family:'Cinzel',serif;font-size:18px;font-weight:700;line-height:1.25}
.queens-rules{font-size:13px;color:var(--pz-dim,#9fb3ad);line-height:1.45}
.queens-col .queens-rules{display:none}
.queens-count{font-size:15px}
.queens-count b{color:var(--pz-gold,#e7b24c);font-size:18px}
.queens-count .bad{color:var(--pz-red,#e0604a);font-weight:700}
.queens-btns{display:flex;gap:8px}
.queens-spacer{flex:1}
.queens-col .queens-spacer{display:none}
.queens-btn{min-height:42px;min-width:84px;padding:0 14px;border-radius:10px;border:1px solid var(--pz-line,#2b4a52);font:700 15px 'Nunito',system-ui,sans-serif;
 color:var(--pz-ink,#f2e9d0);background:linear-gradient(180deg,#24434a,#183238);cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,255,255,.08),0 2px 0 #0a1518}
.queens-btn:active{transform:translateY(1px)}
.queens-btn:disabled{opacity:.45}
`;
const CROWN = 'M14 74 L8 30 L30 50 L50 16 L70 50 L92 30 L86 74 Z';
const CROWN_BAND = 'M14 74 L86 74 L84 86 L16 86 Z';
let CROWN_P = null;

function mountQueens(root, levelStr, levelIndex, api) {
  if (!document.getElementById('queens-style')) {
    const st = document.createElement('style'); st.id = 'queens-style'; st.textContent = CSS; document.head.appendChild(st);
  }
  if (!CROWN_P) CROWN_P = { body: new Path2D(CROWN), band: new Path2D(CROWN_BAND) };
  const sfx = (n) => { try { api.sfx && api.sfx(n); } catch (e) { /* ignore */ } };
  const { n, reg } = parseLevel(levelStr);
  const wrap = document.createElement('div'); wrap.className = 'queens-wrap';
  const cv = document.createElement('canvas'); cv.className = 'queens-canvas';
  const panel = document.createElement('div'); panel.className = 'queens-panel';
  panel.innerHTML = `<div><div class="queens-trial">Trial ${levelIndex + 1} &middot; ${n}&times;${n}</div><div class="queens-goal">Crown every region</div></div>
    <div class="queens-rules">One crown in each row, column and colour. Crowns may not touch, even diagonally. Tap to cycle: mark &rarr; crown &rarr; clear. Drag to mark many.</div>
    <div class="queens-count"></div><div class="queens-spacer"></div>
    <div class="queens-btns"><button class="queens-btn" data-a="undo">Undo</button><button class="queens-btn" data-a="reset">Reset</button></div>`;
  wrap.append(cv, panel); root.appendChild(wrap);
  const countEl = panel.querySelector('.queens-count');
  const undoBtn = panel.querySelector('[data-a=undo]'), resetBtn = panel.querySelector('[data-a=reset]');

  // cell state: 0 empty, 1 X, 2 crown
  let cells = new Uint8Array(n * n), undo = [], bad = new Set(), conflictMoments = 0, actions = 0, solved = false;
  let S = 0, M = 0, dpr = 1, raf = 0, ptr = null, pulse = new Map(), solvedAt = 0, timers = [], destroyed = false;
  const later = (fn, ms) => { const t = setTimeout(() => { if (!destroyed) fn(); }, ms); timers.push(t); };

  function update(changed) {
    const crowns = cells.map((v) => (v === 2 ? 1 : 0));
    const was = bad.size > 0;
    bad = conflicts(n, reg, crowns);
    if (bad.size && !was && changed) { conflictMoments++; sfx('error'); }
    const placed = crowns.reduce((a, b) => a + b, 0);
    countEl.innerHTML = `Crowns <b>${placed}</b> / ${n}` + (bad.size ? ' &nbsp;<span class="bad">Clash!</span>' : '');
    undoBtn.disabled = !undo.length || solved;
    if (!solved && placed === n && !bad.size) {
      solved = true; solvedAt = performance.now(); sfx('win'); undoBtn.disabled = true;
      const stars = conflictMoments === 0 ? 3 : conflictMoments <= 2 ? 2 : 1;
      countEl.innerHTML = `<b>All ${n} crowns placed!</b>`;
      later(() => api.solve({ moves: actions, stars }), 900);
    }
    requestDraw();
  }
  function snapshot() { undo.push(cells.slice()); if (undo.length > 300) undo.shift(); }

  function layout() {
    const W = root.clientWidth, H = root.clientHeight;
    const landscape = W > H * 1.05;
    wrap.classList.toggle('queens-col', !landscape);
    let size;
    if (landscape) {
      const pw = Math.max(180, Math.min(260, W * 0.3));
      size = Math.min(H - 20, W - pw - 34);
      panel.style.width = pw + 'px'; panel.style.height = Math.min(size, H - 20) + 'px';
    } else {
      size = Math.min(W - 20, H - 130);
      panel.style.width = size + 'px'; panel.style.height = '';
    }
    size = Math.max(150, Math.floor(size));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.style.width = cv.style.height = size + 'px'; cv.width = cv.height = Math.round(size * dpr);
    M = Math.max(6, Math.round(size * 0.03)); S = (size - 2 * M) / n;
    draw();
  }
  function requestDraw() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); }
  function draw() {
    const ctx = cv.getContext('2d'); const size = cv.width / dpr; const now = performance.now();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, size, size);
    // stone frame
    const fg = ctx.createLinearGradient(0, 0, size, size); fg.addColorStop(0, '#5b5243'); fg.addColorStop(1, '#2a251e');
    rr(ctx, 0, 0, size, size, M * 1.2); ctx.fillStyle = fg; ctx.fill();
    ctx.strokeStyle = 'rgba(231,178,76,0.5)'; ctx.lineWidth = 1.2; rr(ctx, M * 0.4, M * 0.4, size - M * 0.8, size - M * 0.8, M); ctx.stroke();
    ctx.fillStyle = '#0b1416'; ctx.fillRect(M - 1, M - 1, n * S + 2, n * S + 2);
    let anim = false;
    for (let i = 0; i < n * n; i++) {
      const r = Math.floor(i / n), c = i % n, x = M + c * S, y = M + r * S;
      const base = COLORS[reg[i] % COLORS.length];
      const g = ctx.createLinearGradient(x, y, x + S, y + S);
      g.addColorStop(0, shade(base, 0.16)); g.addColorStop(1, shade(base, -0.18));
      ctx.fillStyle = g; ctx.fillRect(x, y, S, S);
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x, y, S, 1.2); ctx.fillRect(x, y, 1.2, S);
      ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(x, y + S - 1.2, S, 1.2); ctx.fillRect(x + S - 1.2, y, 1.2, S);
      if (bad.has(i)) {
        ctx.fillStyle = 'rgba(224,96,74,0.45)'; ctx.fillRect(x, y, S, S);
      }
      if (solved) {
        const t = Math.min(1, (now - solvedAt - (r + c) * 40) / 400);
        if (t > 0) { ctx.fillStyle = `rgba(255,220,140,${0.22 * Math.sin(Math.PI * t)})`; ctx.fillRect(x, y, S, S); }
        if (t < 1) anim = true;
      }
    }
    // region borders
    ctx.strokeStyle = 'rgba(8,14,16,0.9)'; ctx.lineCap = 'round';
    for (let i = 0; i < n * n; i++) {
      const r = Math.floor(i / n), c = i % n, x = M + c * S, y = M + r * S;
      ctx.lineWidth = Math.max(2.5, S * 0.07);
      if (c < n - 1 && reg[i] !== reg[i + 1]) line(ctx, x + S, y, x + S, y + S);
      if (r < n - 1 && reg[i] !== reg[i + n]) line(ctx, x, y + S, x + S, y + S);
      ctx.lineWidth = 0.8; ctx.strokeStyle = 'rgba(8,14,16,0.35)';
      if (c < n - 1 && reg[i] === reg[i + 1]) line(ctx, x + S, y + 2, x + S, y + S - 2);
      if (r < n - 1 && reg[i] === reg[i + n]) line(ctx, x + 2, y + S, x + S - 2, y + S);
      ctx.strokeStyle = 'rgba(8,14,16,0.9)';
    }
    ctx.lineWidth = Math.max(2.5, S * 0.07); ctx.strokeRect(M, M, n * S, n * S);
    // marks & crowns
    for (let i = 0; i < n * n; i++) {
      const r = Math.floor(i / n), c = i % n, x = M + c * S, y = M + r * S;
      const pt = pulse.get(i); let k = 1;
      if (pt) { const t = (now - pt) / 220; if (t >= 1) pulse.delete(i); else { k = 0.6 + 0.4 * easeOutBack(t); anim = true; } }
      if (cells[i] === 1) {
        ctx.strokeStyle = 'rgba(20,14,8,0.55)'; ctx.lineWidth = Math.max(1.6, S * 0.06);
        const d = S * 0.15 * k; line(ctx, x + S / 2 - d, y + S / 2 - d, x + S / 2 + d, y + S / 2 + d); line(ctx, x + S / 2 + d, y + S / 2 - d, x + S / 2 - d, y + S / 2 + d);
      } else if (cells[i] === 2) drawCrown(ctx, x + S / 2, y + S / 2, S * 0.72 * k, bad.has(i));
    }
    if (anim) requestDraw();
  }
  function drawCrown(ctx, cx, cy, s, isBad) {
    ctx.save(); ctx.translate(cx - s / 2, cy - s / 2); ctx.scale(s / 100, s / 100);
    ctx.shadowColor = isBad ? 'rgba(255,80,60,0.9)' : 'rgba(255,210,120,0.7)'; ctx.shadowBlur = s * 0.25;
    const g = ctx.createLinearGradient(0, 10, 0, 90);
    if (isBad) { g.addColorStop(0, '#ffb3a3'); g.addColorStop(1, '#b8382a'); } else { g.addColorStop(0, '#fff0b8'); g.addColorStop(0.5, '#e7b24c'); g.addColorStop(1, '#9a6418'); }
    ctx.lineJoin = 'round'; ctx.strokeStyle = '#2a1a08'; ctx.lineWidth = 7;
    ctx.stroke(CROWN_P.body); ctx.stroke(CROWN_P.band);
    ctx.fillStyle = g; ctx.fill(CROWN_P.body); ctx.shadowBlur = 0; ctx.fill(CROWN_P.band);
    ctx.fillStyle = isBad ? '#ffd9cf' : '#fff6d8';
    for (const [x, y] of [[8, 28], [50, 14], [92, 28]]) { ctx.beginPath(); ctx.arc(x, y, 6.5, 0, 7); ctx.fill(); ctx.lineWidth = 3; ctx.stroke(); }
    ctx.fillStyle = isBad ? '#5a1010' : '#1d8f84'; ctx.beginPath(); ctx.arc(50, 80, 5, 0, 7); ctx.fill();
    ctx.fillStyle = isBad ? '#5a1010' : '#a8434f'; ctx.beginPath(); ctx.arc(32, 80, 3.5, 0, 7); ctx.arc(68, 80, 3.5, 0, 7); ctx.fill();
    ctx.restore();
  }

  // ----- input -----
  function cellAt(e) {
    const b = cv.getBoundingClientRect(); const x = e.clientX - b.left - M, y = e.clientY - b.top - M;
    const c = Math.floor(x / S), r = Math.floor(y / S);
    return r >= 0 && r < n && c >= 0 && c < n ? r * n + c : -1;
  }
  function onDown(e) {
    if (solved) return; const i = cellAt(e); if (i < 0) return;
    cv.setPointerCapture && cv.setPointerCapture(e.pointerId);
    ptr = { start: i, last: i, drag: false, snap: cells.slice(), mode: cells[i] === 1 ? 'erase' : 'mark' };
  }
  function paint(i) {
    if (ptr.mode === 'mark' && cells[i] === 0) { cells[i] = 1; pulse.set(i, performance.now()); }
    else if (ptr.mode === 'erase' && cells[i] === 1) { cells[i] = 0; }
  }
  function onMove(e) {
    if (!ptr) return; const i = cellAt(e); if (i < 0 || i === ptr.last) return;
    if (!ptr.drag) { ptr.drag = true; paint(ptr.start); }
    paint(i); ptr.last = i; requestDraw();
  }
  function onUp() {
    if (!ptr) return; const p = ptr; ptr = null;
    if (p.drag) {
      if (cells.some((v, k) => v !== p.snap[k])) { undo.push(p.snap); actions++; sfx('tap'); update(true); }
      return;
    }
    const i = p.start; snapshot(); actions++;
    cells[i] = (cells[i] + 1) % 3; pulse.set(i, performance.now());
    sfx(cells[i] === 2 ? 'place' : 'tap');
    update(true);
  }
  function onCancel() { if (ptr && ptr.drag) onUp(); ptr = null; }
  cv.addEventListener('pointerdown', onDown); cv.addEventListener('pointermove', onMove);
  cv.addEventListener('pointerup', onUp); cv.addEventListener('pointercancel', onCancel);
  undoBtn.addEventListener('click', () => { if (solved || !undo.length) return; cells = undo.pop(); sfx('undo'); update(false); });
  resetBtn.addEventListener('click', () => {
    if (solved) return; if (cells.some((v) => v)) snapshot(); cells = new Uint8Array(n * n); sfx('undo'); update(false);
  });
  const ro = new ResizeObserver(() => layout()); ro.observe(root);
  update(false); layout();
  return {
    destroy() {
      destroyed = true; for (const t of timers) clearTimeout(t); ro.disconnect(); if (raf) cancelAnimationFrame(raf);
      cv.removeEventListener('pointerdown', onDown); cv.removeEventListener('pointermove', onMove);
      cv.removeEventListener('pointerup', onUp); cv.removeEventListener('pointercancel', onCancel);
      wrap.remove();
    },
  };
}
function line(ctx, a, b, c, d) { ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); }
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function easeOutBack(t) { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }
function shade(hex, amt) {
  const v = parseInt(hex.slice(1), 16); let r = v >> 16, g = (v >> 8) & 255, b = v & 255;
  const f = (x) => Math.round(amt >= 0 ? x + (255 - x) * amt : x * (1 + amt));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
