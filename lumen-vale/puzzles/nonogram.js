// Woven Glyphs · nonogram / picross puzzle module for Lumen Vale
// Pictures are pixel strings; '.' = empty, any other char = filled (char picks the reveal colour).
export const ART = [
['Heart Container', `
.r.r.
rrrrr
rrrrr
.rrr.
..r..`],
['Toadstool', `
.rrr.
rr.rr
rrrrr
..w..
.www.`],
['Old Key', `
.yyy.....
yy.yy....
y...yyyyy
yy.yy..yy
.yyy...y.`],
['Red Potion', `
..nnn..
...s...
..s.s..
.srrrs.
srrwrrs
srrrrrs
.sssss.`],
["Hero's Blade", `
...s...
..sss..
..sws..
..sws..
..sws..
..sws..
y.sws.y
yyyyyyy
...d...
...d...
..yyy..`],
['Crest Shield', `
ssssssss
s..yy..s
s..yy..s
syyyyyys
s..yy..s
.s.yy.s.
..syys..
...ss...`],
['River Fish', `
...bbbb...
.bbbbbbb.b
b.bbbbbbbb
bbbbbbbbb.
.bccccbbbb
..bbbbb..b
....bb....`],
['Old Oak', `
..GGGGG..
.GgggggG.
GgggggggG
GggGgggGG
GgggggggG
.GgggggG.
..GGnGG..
....n....
...nnn...`],
['Shrine Lantern', `
...SS...
..S..S..
.SSSSSS.
.S.yy.S.
.SyooyS.
.SyooyS.
.S.yy.S.
.SSSSSS.
..SSSS..
...SS...`],
['Royal Crown', `
y...yy...y
yy..yy..yy
yyy.yy.yyy
yyyyyyyyyy
yrryybbyrr
y.y.yy.y.y
yyyyyyyyyy
.yyyyyyyy.`],
['Night Owl', `
.n......n.
.nn....nn.
.nnnnnnnn.
nn..nn..nn
n.k.nn.k.n
nn..yy..nn
.nnnyynnn.
.nwnnnnwn.
.nnwnnwnn.
..nnnnnn..
...y..y...`],
['Sailboat', `
.....n.....
.....nw....
...w.nww...
..ww.nwww..
.www.nwwww.
wwww.nwwwww
.....n.....
nnnnnnnnnnn
.nnnnnnnnn.
b.bb.b.bb.b`],
['Twin Peaks', `
.........yy.
....w...yyyy
...www..yyyy
..wwSww..yy.
..SSSSSS....
.SSSSSSSw...
.SSSSSSwww..
SSSSSSSSSSS.
SSSSSSSSSSSS
GGGGGGGGGGGG`],
['Hill Castle', `
.r.......r.
.rr......rr
.s...r...s.
sss..rr.sss
s.s..s..s.s
sss.sss.sss
sssssssssss
ss.sssss.ss
ss.sssss.ss
sssss.sssss
ssss...ssss
ssss...ssss`],
['Powder Bomb', `
.........y.y
..........y.
........nn.y
........n...
....kkkkn...
..kkkkkkkk..
.kkwwkkkkkk.
.kwwkkkkkkk.
kkwkkkkkkkkk
kkkkkkkkkkkk
kkkkkkkkkkkk
.kkkkkkkkkk.
.kkkkkkkkkk.
..kkkkkkkk..
....kkkk....`],
['Bone Warden', `
....wwwwwww....
..wwwwwwwwwww..
.wwwwwwwwwwwww.
.wwwwwwwwwwwww.
wwwwwwwwwwwwwww
ww...wwwww...ww
ww...wwwww...ww
ww...ww.ww...ww
wwwwww...wwwwww
.wwwwww.wwwwww.
..wwwwwwwwwww..
...w.w.w.w.w...
...wwwwwwwww...
....w.w.w.w....`],
['Wyrm Head', `
G.............
GG..G.........
.GGGG.........
..GGGGG.......
.GGG.GGGGG....
GGGG.GGGGGGGG.
GGGGGGGGGGGGGG
GGGGGGGGGGGG.G
GGGGGw.w.w.w..
GGGG..........
GGGGw.w.w.w...
GGGGGGGGGGGG..
GGGGGGGGGG....
.GGGGG........`],
["Knight's Helm", `
.......r.......
......rrr......
.......r.......
.....sssss.....
...sssssssss...
..sssssssssss..
.sssssssssssss.
.ss...sss...ss.
.ss...sss...ss.
.sssssssssssss.
.sss.s.s.s.sss.
.sss.s.s.s.sss.
..sssssssssss..
...sssssssss...
.sssssssssssss.`],
];

// Palette for the colour reveal (any non '.' character is a filled cell)
const PAL = {
  k: '#3d4a7a', w: '#f4efe0', r: '#d8433a', o: '#f08a3a', y: '#f2c94c', n: '#9a6436', d: '#5e3c24',
  g: '#62b84f', G: '#2f7a44', b: '#3d7fd6', c: '#8fd8f2', p: '#9a5ad0', s: '#b4b8c4', S: '#7b7f92', t: '#52d6c4'
};

export function runsOf(arr) { const r = []; let c = 0; for (const v of arr) { if (v === 1) c++; else if (c) { r.push(c); c = 0; } } if (c) r.push(c); return r; }

export const LEVELS = ART.map(([name, art]) => {
  const rows = art.trim().split('\n').map(s => s.trim());
  const h = rows.length, w = rows[0].length;
  const sol = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sol[y * w + x] = rows[y][x] === '.' ? 0 : 1;
  const rowClues = [], colClues = [];
  for (let y = 0; y < h; y++) rowClues.push(runsOf(Array.from(sol.slice(y * w, y * w + w))));
  for (let x = 0; x < w; x++) { const c = []; for (let y = 0; y < h; y++) c.push(sol[y * w + x]); colClues.push(runsOf(c)); }
  return { name, w, h, rows, sol, rowClues, colClues, par: Math.round(20 + w * h * 0.9) };
});

const CSS = `
.nono-wrap{position:absolute;inset:0;display:flex;gap:10px;padding:8px;box-sizing:border-box;font-family:'Nunito',system-ui,sans-serif;color:var(--pz-ink,#f2e9d0);user-select:none;-webkit-user-select:none}
.nono-wrap.land{flex-direction:row}.nono-wrap.port{flex-direction:column}
.nono-board{flex:1;min-width:0;min-height:0;position:relative;display:flex;align-items:center;justify-content:center}
.nono-board canvas{touch-action:none;display:block}
.nono-side{flex:none;display:flex;flex-direction:column;gap:8px;justify-content:center;width:156px}
.port .nono-side{width:auto;flex-direction:row;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px}
.nono-info{background:var(--pz-panel,#15292f);border:1px solid var(--pz-line,#2b4a52);border-radius:10px;padding:6px 10px;display:flex;align-items:center;gap:10px;justify-content:space-between}
.nono-time{font-family:'Cinzel',serif;font-size:20px;color:var(--pz-gold,#e7b24c);letter-spacing:1px}
.nono-par{font-size:11px;color:var(--pz-dim,#9fb3ad);line-height:1.2}
.nono-thumb{image-rendering:pixelated;border-radius:4px;background:#0a1417;border:1px solid var(--pz-line,#2b4a52)}
.nono-tools{display:flex;border-radius:10px;overflow:hidden;border:1px solid var(--pz-line,#2b4a52)}
.nono-tool{flex:1;min-height:44px;min-width:58px;background:var(--pz-panel,#15292f);color:var(--pz-dim,#9fb3ad);border:0;font:700 13px 'Nunito',system-ui,sans-serif;display:flex;align-items:center;justify-content:center;gap:6px;cursor:pointer}
.nono-tool.on{background:linear-gradient(#1f4a4c,#173b3d);color:var(--pz-teal,#52d6c4);box-shadow:inset 0 0 0 2px var(--pz-teal,#52d6c4)}
.nono-tool svg{width:16px;height:16px}
.nono-row{display:flex;gap:8px}
.nono-btn{flex:1;min-height:42px;min-width:64px;border-radius:10px;border:1px solid var(--pz-line,#2b4a52);background:linear-gradient(#1c353c,#132a30);color:var(--pz-ink,#f2e9d0);font:700 13px 'Nunito',system-ui,sans-serif;cursor:pointer}
.nono-btn:active,.nono-tool:active{transform:translateY(1px)}
.nono-btn:disabled{opacity:.4}
.nono-name{font-family:'Cinzel',serif;color:var(--pz-gold,#e7b24c);text-align:center;font-size:15px;min-height:18px;transition:opacity .6s;opacity:0}
.nono-name.show{opacity:1}
`;

function injectCSS() {
  if (document.getElementById('nono-css')) return;
  const s = document.createElement('style'); s.id = 'nono-css'; s.textContent = CSS; document.head.appendChild(s);
}

const ICON_FILL = '<svg viewBox="0 0 16 16"><rect x="2" y="2" width="12" height="12" rx="2" fill="currentColor"/></svg>';
const ICON_MARK = '<svg viewBox="0 0 16 16"><path d="M3 3L13 13M13 3L3 13" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';

function fmt(t) { t = Math.floor(t); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }

function mount(root, levelIndex, api) {
  injectCSS();
  const L = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, levelIndex | 0))];
  const { w, h } = L;
  const grid = new Uint8Array(w * h); // 0 empty, 1 fill, 2 mark
  const history = [];
  let tool = 1, solved = false, strokes = 0, destroyed = false;
  const t0 = performance.now(); let elapsed = 0;

  const wrap = document.createElement('div'); wrap.className = 'nono-wrap land';
  const boardBox = document.createElement('div'); boardBox.className = 'nono-board';
  const cv = document.createElement('canvas'); boardBox.appendChild(cv);
  const side = document.createElement('div'); side.className = 'nono-side';
  side.innerHTML = `
    <div class="nono-info"><div><div class="nono-time">0:00</div><div class="nono-par">Par ${fmt(L.par)}</div></div><canvas class="nono-thumb"></canvas></div>
    <div class="nono-tools"><button class="nono-tool on" data-t="1">${ICON_FILL}Fill</button><button class="nono-tool" data-t="2">${ICON_MARK}Mark</button></div>
    <div class="nono-row"><button class="nono-btn" data-a="undo">Undo</button><button class="nono-btn" data-a="reset">Reset</button></div>
    <div class="nono-name"></div>`;
  wrap.append(boardBox, side); root.appendChild(wrap);
  const timeEl = side.querySelector('.nono-time'), nameEl = side.querySelector('.nono-name');
  const thumb = side.querySelector('.nono-thumb');
  const toolBtns = [...side.querySelectorAll('.nono-tool')];
  const undoBtn = side.querySelector('[data-a=undo]');
  const ctx = cv.getContext('2d');

  // thumbnail
  const ts = Math.max(2, Math.floor(44 / Math.max(w, h)));
  thumb.width = w * ts; thumb.height = h * ts; thumb.style.width = w * ts + 'px'; thumb.style.height = h * ts + 'px';
  const tctx = thumb.getContext('2d');
  function drawThumb(reveal) {
    tctx.fillStyle = '#0a1417'; tctx.fillRect(0, 0, w * ts, h * ts);
    for (let i = 0; i < w * h; i++) {
      const on = reveal ? L.sol[i] : grid[i] === 1; if (!on) continue;
      tctx.fillStyle = reveal ? PAL[L.rows[(i / w) | 0][i % w]] || '#f2e9d0' : '#52d6c4';
      tctx.fillRect((i % w) * ts, ((i / w) | 0) * ts, ts, ts);
    }
  }

  function setTool(t) { tool = t; toolBtns.forEach(b => b.classList.toggle('on', +b.dataset.t === t)); api.sfx && api.sfx('tap'); }
  toolBtns.forEach(b => b.addEventListener('click', () => setTool(+b.dataset.t)));
  side.querySelector('[data-a=undo]').addEventListener('click', () => {
    if (solved || !history.length) return; grid.set(history.pop()); api.sfx && api.sfx('undo'); changed();
  });
  side.querySelector('[data-a=reset]').addEventListener('click', () => {
    if (solved || grid.every(v => v === 0)) return; history.push(grid.slice()); grid.fill(0); api.sfx && api.sfx('undo'); changed();
  });

  // ---- layout ----
  let cs = 20, ox = 0, oy = 0, rcw = 0, cch = 0, fs = 12, dpr = 1, cw = 0, chh = 0;
  const maxRowN = Math.max(...L.rowClues.map(c => Math.max(1, c.length)));
  const rowUnits = Math.max(...L.rowClues.map(c => (c.length ? c : [0]).reduce((a, v) => a + (v >= 10 ? 1.3 : 0.86), 0)));
  const maxColN = Math.max(...L.colClues.map(c => Math.max(1, c.length)));
  function layout() {
    const W = root.clientWidth, H = root.clientHeight;
    const land = W >= H * 1.05;
    wrap.className = 'nono-wrap ' + (land ? 'land' : 'port');
    const bw = boardBox.clientWidth, bh = boardBox.clientHeight;
    if (!bw || !bh) return;
    // find largest cell size that fits
    for (cs = 48; cs > 8; cs--) {
      fs = Math.min(cs * 0.66, 15);
      rcw = rowUnits * fs * 1.0 + 8;
      cch = maxColN * fs * 1.0 + 6;
      if (rcw + w * cs + 4 <= bw && cch + h * cs + 4 <= bh) break;
    }
    void maxRowN;
    cw = Math.ceil(rcw + w * cs + 4); chh = Math.ceil(cch + h * cs + 4);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = cw * dpr; cv.height = chh * dpr; cv.style.width = cw + 'px'; cv.style.height = chh + 'px';
    ox = Math.round(rcw); oy = Math.round(cch); cv.dataset.geom = ox + ',' + oy + ',' + cs;
    draw();
  }

  // ---- drawing ----
  let hover = -1, revealT = -1, rafId = 0;
  const rowDone = new Uint8Array(h), colDone = new Uint8Array(w);
  function lineState() {
    for (let y = 0; y < h; y++) { const a = []; for (let x = 0; x < w; x++) a.push(grid[y * w + x] === 1 ? 1 : 0); rowDone[y] = same(runsOf(a), L.rowClues[y]) ? 1 : 0; }
    for (let x = 0; x < w; x++) { const a = []; for (let y = 0; y < h; y++) a.push(grid[y * w + x] === 1 ? 1 : 0); colDone[x] = same(runsOf(a), L.colClues[x]) ? 1 : 0; }
  }
  function same(a, b) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }

  function draw() {
    const c = ctx; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, cw, chh);
    const gw = w * cs, gh = h * cs;
    const hx = hover >= 0 ? hover % w : -1, hy = hover >= 0 ? (hover / w) | 0 : -1;
    // clue panels
    c.fillStyle = '#132a30';
    roundRect(c, 0, oy, ox - 3, gh, 6); c.fill();
    roundRect(c, ox, 0, gw, oy - 3, 6); c.fill();
    // highlight hovered line in clues
    if (hx >= 0 && revealT < 0) {
      c.fillStyle = 'rgba(82,214,196,0.14)';
      c.fillRect(0, oy + hy * cs, ox - 3, cs); c.fillRect(ox + hx * cs, 0, cs, oy - 3);
    }
    c.textBaseline = 'middle'; c.textAlign = 'center';
    c.font = `700 ${fs}px Nunito, system-ui, sans-serif`;
    for (let y = 0; y < h; y++) {
      const cl = L.rowClues[y].length ? L.rowClues[y] : [0];
      let xx = ox - 7;
      c.globalAlpha = rowDone[y] ? 0.3 : 1; c.fillStyle = rowDone[y] ? '#9fb3ad' : '#f2e9d0';
      for (let i = cl.length - 1; i >= 0; i--) { const wv = (cl[i] >= 10 ? 1.3 : 0.86) * fs; c.fillText(String(cl[i]), xx - wv / 2, oy + y * cs + cs / 2 + 1); xx -= wv; }
    }
    for (let x = 0; x < w; x++) {
      const cl = L.colClues[x].length ? L.colClues[x] : [0];
      let yy = oy - 6;
      c.globalAlpha = colDone[x] ? 0.3 : 1; c.fillStyle = colDone[x] ? '#9fb3ad' : '#f2e9d0';
      const f2 = cl.some(v => v >= 10) && cs < fs * 1.25 ? `700 ${fs * 0.8}px Nunito, system-ui, sans-serif` : null;
      if (f2) c.font = f2;
      for (let i = cl.length - 1; i >= 0; i--) { c.fillText(String(cl[i]), ox + x * cs + cs / 2, yy - fs / 2 + 1); yy -= fs; }
      if (f2) c.font = `700 ${fs}px Nunito, system-ui, sans-serif`;
    }
    c.globalAlpha = 1;
    // board base
    const g = c.createLinearGradient(0, oy, 0, oy + gh); g.addColorStop(0, '#1d3a40'); g.addColorStop(1, '#162f35');
    c.fillStyle = g; c.fillRect(ox, oy, gw, gh);
    if (hx >= 0 && revealT < 0) { c.fillStyle = 'rgba(82,214,196,0.07)'; c.fillRect(ox, oy + hy * cs, gw, cs); c.fillRect(ox + hx * cs, oy, cs, gh); }
    const now = performance.now();
    const rp = revealT >= 0 ? Math.min(1, (now - revealT) / 900) : 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = grid[y * w + x]; const px = ox + x * cs, py = oy + y * cs;
      if (revealT >= 0) {
        if (!L.sol[y * w + x]) continue;
        const col = PAL[L.rows[y][x]] || '#f2e9d0';
        const d = (x + y) / (w + h);
        const k = Math.max(0, Math.min(1, rp * 1.6 - d * 0.6));
        c.fillStyle = '#52d6c4'; c.fillRect(px, py, cs, cs);
        c.globalAlpha = k; c.fillStyle = col; c.fillRect(px, py, cs, cs); c.globalAlpha = 1;
        // shimmer band
        const sweep = ((now - revealT) / 1400) % 1.6 - 0.3;
        const dd = Math.abs((x + y) / (w + h) - sweep);
        if (dd < 0.12) { c.fillStyle = `rgba(255,250,220,${0.45 * (1 - dd / 0.12)})`; c.fillRect(px, py, cs, cs); }
        continue;
      }
      if (v === 1) {
        const pad = Math.max(1, cs * 0.06);
        const fg = c.createLinearGradient(px, py, px + cs, py + cs);
        fg.addColorStop(0, '#6fe6d3'); fg.addColorStop(1, '#2aa596');
        c.fillStyle = fg; c.fillRect(px + pad, py + pad, cs - 2 * pad, cs - 2 * pad);
        c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(px + pad, py + pad, cs - 2 * pad, Math.max(1, cs * 0.12));
      } else if (v === 2) {
        const m = cs * 0.3; c.strokeStyle = 'rgba(224,96,74,0.75)'; c.lineWidth = Math.max(1.2, cs * 0.08); c.lineCap = 'round';
        c.beginPath(); c.moveTo(px + m, py + m); c.lineTo(px + cs - m, py + cs - m); c.moveTo(px + cs - m, py + m); c.lineTo(px + m, py + cs - m); c.stroke();
      }
    }
    // grid lines
    if (revealT < 0 || rp < 1) {
      c.globalAlpha = revealT >= 0 ? 1 - rp : 1;
      c.lineWidth = 1; c.strokeStyle = 'rgba(122,170,165,0.28)'; c.beginPath();
      for (let x = 1; x < w; x++) if (x % 5) { c.moveTo(ox + x * cs + 0.5, oy); c.lineTo(ox + x * cs + 0.5, oy + gh); }
      for (let y = 1; y < h; y++) if (y % 5) { c.moveTo(ox, oy + y * cs + 0.5); c.lineTo(ox + gw, oy + y * cs + 0.5); }
      c.stroke();
      c.strokeStyle = 'rgba(231,178,76,0.55)'; c.lineWidth = 1.5; c.beginPath();
      for (let x = 5; x < w; x += 5) { c.moveTo(ox + x * cs, oy); c.lineTo(ox + x * cs, oy + gh); }
      for (let y = 5; y < h; y += 5) { c.moveTo(ox, oy + y * cs); c.lineTo(ox + gw, oy + y * cs); }
      c.stroke(); c.globalAlpha = 1;
    }
    c.strokeStyle = revealT >= 0 ? '#e7b24c' : '#3f6a70'; c.lineWidth = 2; c.strokeRect(ox - 1, oy - 1, gw + 2, gh + 2);
  }
  function roundRect(c, x, y, ww, hh, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + ww, y, x + ww, y + hh, r); c.arcTo(x + ww, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + ww, y, r); c.closePath(); }

  // ---- input ----
  let drag = null;
  function cellAt(e) {
    const r = cv.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left - ox) / cs), y = Math.floor((e.clientY - r.top - oy) / cs);
    return { x, y, inside: x >= 0 && y >= 0 && x < w && y < h };
  }
  function applyDrag(cx, cy) {
    grid.set(drag.snap);
    let ex = cx, ey = cy;
    const dx = ex - drag.x, dy = ey - drag.y;
    if (!drag.axis && (dx || dy)) drag.axis = Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
    if (drag.axis === 'h') ey = drag.y; else if (drag.axis === 'v') ex = drag.x; else { ex = drag.x; ey = drag.y; }
    ex = Math.max(0, Math.min(w - 1, ex)); ey = Math.max(0, Math.min(h - 1, ey));
    const sx = Math.sign(ex - drag.x), sy = Math.sign(ey - drag.y);
    let x = drag.x, y = drag.y;
    for (;;) {
      const i = y * w + x;
      if (drag.snap[i] === drag.from) grid[i] = drag.to;
      if (x === ex && y === ey) break; x += sx; y += sy;
    }
    hover = ey * w + ex;
  }
  function onDown(e) {
    if (solved) return;
    const p = cellAt(e); if (!p.inside) return;
    e.preventDefault(); cv.setPointerCapture && cv.setPointerCapture(e.pointerId);
    const t = e.button === 2 ? 2 : tool;
    const i = p.y * w + p.x; const from = grid[i];
    const to = from === t ? 0 : t;
    drag = { x: p.x, y: p.y, from, to, snap: grid.slice(), axis: null, id: e.pointerId };
    applyDrag(p.x, p.y); api.sfx && api.sfx(to === 1 ? 'place' : 'tap'); lineState(); draw(); drawThumb();
  }
  function onMove(e) {
    if (solved) return;
    const p = cellAt(e);
    if (!drag) { const nh = p.inside ? p.y * w + p.x : -1; if (nh !== hover) { hover = nh; draw(); } return; }
    if (e.pointerId !== drag.id) return;
    const before = grid.slice(); applyDrag(p.x, p.y);
    let diff = false; for (let i = 0; i < grid.length; i++) if (grid[i] !== before[i]) { diff = true; break; }
    if (diff) { api.sfx && api.sfx('tap'); lineState(); drawThumb(); }
    draw();
  }
  function onUp(e) {
    if (!drag || e.pointerId !== drag.id) return;
    let diff = false; for (let i = 0; i < grid.length; i++) if (grid[i] !== drag.snap[i]) { diff = true; break; }
    if (diff) { history.push(drag.snap); strokes++; }
    drag = null; if (e.pointerType !== 'mouse') hover = -1;
    changed();
  }
  function onLeave() { if (!drag) { hover = -1; draw(); } }
  cv.addEventListener('pointerdown', onDown); cv.addEventListener('pointermove', onMove);
  cv.addEventListener('pointerup', onUp); cv.addEventListener('pointercancel', onUp); cv.addEventListener('pointerleave', onLeave);
  cv.addEventListener('contextmenu', e => e.preventDefault());

  function changed() {
    lineState(); drawThumb(); undoBtn.disabled = !history.length; draw();
    if (!solved) { let ok = true; for (let i = 0; i < w * h; i++) if ((grid[i] === 1) !== (L.sol[i] === 1)) { ok = false; break; } if (ok) win(); }
  }
  function win() {
    solved = true; elapsed = (performance.now() - t0) / 1000; timeEl.textContent = fmt(elapsed);
    const stars = elapsed <= L.par ? 3 : elapsed <= L.par * 2 ? 2 : 1;
    hover = -1; revealT = performance.now(); nameEl.textContent = L.name; nameEl.classList.add('show');
    drawThumb(true); api.sfx && api.sfx('good');
    const loop = () => { if (destroyed) return; draw(); rafId = requestAnimationFrame(loop); };
    loop();
    setTimeout(() => { if (!destroyed) { api.sfx && api.sfx('win'); api.solve({ moves: strokes, stars }); } }, 1500);
  }

  const timer = setInterval(() => { if (!solved) { elapsed = (performance.now() - t0) / 1000; timeEl.textContent = fmt(elapsed); timeEl.style.color = elapsed > L.par ? '#c99a5a' : ''; } }, 500);
  const ro = new ResizeObserver(() => layout()); ro.observe(root);
  undoBtn.disabled = true; lineState(); drawThumb(); layout();
  return {
    destroy() { destroyed = true; clearInterval(timer); cancelAnimationFrame(rafId); ro.disconnect(); wrap.remove(); }
  };
}

export default {
  id: 'nonogram',
  title: 'Woven Glyphs',
  blurb: 'Numbers give the runs of woven cells in each row and column, in order. Fill the grid to reveal the hidden glyph.',
  levels: LEVELS.map(l => ({ w: l.w, h: l.h })),
  mount
};
