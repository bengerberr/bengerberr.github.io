// Lanterns of the Grove · Lights-Out family for Lumen Vale.
// start: one char per cell, '.' = no lantern (hole), digit = state (0 = dark ... k-1 = fully lit).
// mode 'plus': a tap changes the lantern and its 4 neighbours; 'knight': the lantern and the cells a knight's move away.
// k = number of states (2 = off/lit, 3 = off/dim/bright cycling). Goal: every lantern at state k-1.
// Solvability and par (minimum taps) are verified by linear algebra over GF(k) in puzzles/test/lights.test.mjs.
const RAW = [
  { w: 3, h: 3, mode: 'plus', k: 2, start: '101101110', par: 2 },
  { w: 3, h: 3, mode: 'plus', k: 2, start: '000110111', par: 4 },
  { w: 4, h: 4, mode: 'plus', k: 2, start: '0100101011011110', par: 5 },
  { w: 5, h: 5, mode: 'plus', k: 2, start: '1111011101101100101000001', par: 7 },
  { w: 5, h: 5, mode: 'plus', k: 2, start: '1110010100100101101001001', par: 9 },
  { w: 6, h: 6, mode: 'plus', k: 2, start: '000111010000100000110101101010000100', par: 11 },
  { w: 5, h: 5, mode: 'plus', k: 2, start: '.000.1000011.1011011.011.', par: 8 },
  { w: 6, h: 6, mode: 'plus', k: 2, start: '10..10101110.0010..0001.10010110..11', par: 11 },
  { w: 7, h: 7, mode: 'plus', k: 2, start: '0001101010111011010101111111000101111101000010011', par: 14 },
  { w: 7, h: 7, mode: 'plus', k: 2, start: '...0.....110...01.01.110.001.00.00...111.....0...', par: 12 },
  { w: 4, h: 4, mode: 'knight', k: 2, start: '0100100001001111', par: 5 },
  { w: 5, h: 5, mode: 'knight', k: 2, start: '1010011100000111100100010', par: 8 },
  { w: 6, h: 6, mode: 'knight', k: 2, start: '.0100.11110001..1000..01010101.1100.', par: 11 },
  { w: 4, h: 4, mode: 'plus', k: 3, start: '2220020001211010', par: 8 },
  { w: 5, h: 5, mode: 'plus', k: 3, start: '2110010021020010220022220', par: 14 },
  { w: 6, h: 6, mode: 'plus', k: 3, start: '.0210.22..2120001012101111..10.1200.', par: 18 },
];

export const LEVELS = RAW.map(r => ({ ...r, mask: r.start.replace(/[0-9]/g, '#') }));

export function affected(L, i) {
  const { w, h } = L; const x = i % w, y = (i / w) | 0; const out = [i];
  const moves = L.mode === 'knight' ? [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]] : [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [dx, dy] of moves) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < w && ny < h && L.mask[ny * w + nx] !== '.') out.push(ny * w + nx); }
  return out;
}

const CSS = `
.lights-wrap{position:absolute;inset:0;display:flex;gap:12px;padding:8px;box-sizing:border-box;font-family:'Nunito',system-ui,sans-serif;color:var(--pz-ink,#f2e9d0);user-select:none;-webkit-user-select:none}
.lights-wrap.land{flex-direction:row}.lights-wrap.port{flex-direction:column}
.lights-board{flex:1;min-width:0;min-height:0;display:flex;align-items:center;justify-content:center}
.lights-board canvas{touch-action:none;display:block}
.lights-side{flex:none;width:150px;display:flex;flex-direction:column;gap:8px;justify-content:center}
.port .lights-side{width:auto;flex-direction:row;flex-wrap:wrap;justify-content:center;align-items:stretch}
.lights-card{background:var(--pz-panel,#15292f);border:1px solid var(--pz-line,#2b4a52);border-radius:10px;padding:7px 10px;display:flex;align-items:center;gap:10px;justify-content:space-between}
.lights-k{font-size:11px;color:var(--pz-dim,#9fb3ad);text-transform:uppercase;letter-spacing:.08em}
.lights-v{font-family:'Cinzel',serif;font-size:19px;color:var(--pz-gold,#e7b24c)}
.lights-v small{font-size:12px;color:var(--pz-dim,#9fb3ad);font-family:'Nunito',system-ui,sans-serif}
.lights-pat{display:block}
.lights-row{display:flex;gap:8px}
.lights-btn{flex:1;min-height:44px;min-width:70px;border-radius:10px;border:1px solid var(--pz-line,#2b4a52);background:linear-gradient(#1c353c,#132a30);color:var(--pz-ink,#f2e9d0);font:700 13px 'Nunito',system-ui,sans-serif;cursor:pointer}
.lights-btn:active{transform:translateY(1px)}.lights-btn:disabled{opacity:.4}
`;
function injectCSS() { if (document.getElementById('lights-css')) return; const s = document.createElement('style'); s.id = 'lights-css'; s.textContent = CSS; document.head.appendChild(s); }

function mount(root, levelIndex, api) {
  injectCSS();
  const L = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, levelIndex | 0))];
  const { w, h, k } = L; const N = w * h;
  const sfx = n => api.sfx && api.sfx(n);
  const start = [...L.start].map(c => c === '.' ? -1 : +c);
  let st = start.slice();
  const vis = new Float32Array(N); for (let i = 0; i < N; i++) vis[i] = Math.max(0, st[i]) / (k - 1);
  const pulse = new Float64Array(N);
  const hist = []; let taps = 0, solved = false, destroyed = false, winT = 0, press = -1;

  const wrap = document.createElement('div'); wrap.className = 'lights-wrap land';
  const boardBox = document.createElement('div'); boardBox.className = 'lights-board';
  const cv = document.createElement('canvas'); boardBox.appendChild(cv);
  const side = document.createElement('div'); side.className = 'lights-side';
  side.innerHTML = `<div class="lights-card"><div><div class="lights-k">Taps</div><div class="lights-v"><span data-k="taps">0</span> <small>/ par ${L.par}</small></div></div></div>
    <div class="lights-card"><div><div class="lights-k">${L.mode === 'knight' ? 'Knight' : 'Cross'}${k === 3 ? ' · 3 glows' : ''}</div><div class="lights-v"><small>tap pattern</small></div></div><canvas class="lights-pat"></canvas></div>
    <div class="lights-row"><button class="lights-btn" data-a="undo">Undo</button><button class="lights-btn" data-a="reset">Reset</button></div>`;
  wrap.append(boardBox, side); root.appendChild(wrap);
  const tapsEl = side.querySelector('[data-k=taps]'); const undoBtn = side.querySelector('[data-a=undo]');
  const ctx = cv.getContext('2d');

  // pattern legend
  (function legend() {
    const pc = side.querySelector('.lights-pat'); const s = 9, n = 5; const d = Math.min(2, window.devicePixelRatio || 1);
    pc.width = n * s * d; pc.height = n * s * d; pc.style.width = n * s + 'px'; pc.style.height = n * s + 'px';
    const c = pc.getContext('2d'); c.scale(d, d);
    const fake = { w: n, h: n, mode: L.mode, mask: '#'.repeat(n * n) }; const hit = new Set(affected(fake, 12));
    for (let i = 0; i < n * n; i++) { c.fillStyle = i === 12 ? '#ffd27a' : hit.has(i) ? '#e7a03c' : '#24363a'; c.beginPath(); c.arc((i % n) * s + s / 2, ((i / n) | 0) * s + s / 2, s * 0.36, 0, 7); c.fill(); }
  })();

  let cs = 60, dpr = 1, bw = 0, bh = 0;
  function layout() {
    const W = root.clientWidth, H = root.clientHeight;
    wrap.className = 'lights-wrap ' + (W >= H * 1.05 ? 'land' : 'port');
    const aw = boardBox.clientWidth, ah = boardBox.clientHeight; if (!aw || !ah) return;
    cs = Math.max(28, Math.min(96, Math.floor(Math.min((aw - 16) / w, (ah - 16) / h))));
    bw = cs * w + 16; bh = cs * h + 16; dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = bw * dpr; cv.height = bh * dpr; cv.style.width = bw + 'px'; cv.style.height = bh + 'px';
  }
  function ui() { tapsEl.textContent = taps; undoBtn.disabled = !hist.length || solved; }
  function apply(i, times) { const now = performance.now(); for (const t of affected(L, i)) { st[t] = (st[t] + times) % k; pulse[t] = now; } }
  function isDone() { for (let i = 0; i < N; i++) if (st[i] >= 0 && st[i] !== k - 1) return false; return true; }

  function cellAt(e) { const r = cv.getBoundingClientRect(); const x = Math.floor((e.clientX - r.left - 8) / cs), y = Math.floor((e.clientY - r.top - 8) / cs); if (x < 0 || y < 0 || x >= w || y >= h) return -1; const i = y * w + x; return st[i] < 0 ? -1 : i; }
  cv.addEventListener('pointerdown', e => { if (solved) return; const i = cellAt(e); if (i < 0) return; e.preventDefault(); press = i; cv.setPointerCapture && cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointerup', e => {
    if (solved || press < 0) return; const i = cellAt(e); const p = press; press = -1; if (i !== p) return;
    apply(i, 1); hist.push(i); taps++; ui(); sfx('tap');
    if (isDone()) win();
  });
  cv.addEventListener('pointercancel', () => { press = -1; });
  undoBtn.addEventListener('click', () => { if (solved || !hist.length) return; apply(hist.pop(), k - 1); taps = Math.max(0, taps - 1); ui(); sfx('undo'); });
  side.querySelector('[data-a=reset]').addEventListener('click', () => { if (solved || !hist.length) return; const now = performance.now(); for (let i = 0; i < N; i++) if (st[i] !== start[i]) pulse[i] = now; st = start.slice(); hist.length = 0; taps = 0; ui(); sfx('undo'); });

  function win() {
    solved = true; winT = performance.now(); ui(); sfx('win');
    const stars = taps <= L.par ? 3 : taps <= L.par + 4 ? 2 : 1;
    setTimeout(() => { if (!destroyed) api.solve({ moves: taps, stars }); }, 1300);
  }

  // ---------- drawing ----------
  function moss(c) {
    const g = c.createRadialGradient(bw / 2, bh / 2, 10, bw / 2, bh / 2, Math.max(bw, bh) * 0.7);
    g.addColorStop(0, '#1b3324'); g.addColorStop(1, '#0d1a14');
    c.fillStyle = g; rr(c, 0, 0, bw, bh, 14); c.fill();
    // moss speckles
    for (let q = 0; q < N * 6; q++) { const a = (q * 7919) % 1000 / 1000, b = (q * 104729) % 997 / 997; c.fillStyle = q % 3 ? 'rgba(90,140,70,0.10)' : 'rgba(30,60,40,0.35)'; c.beginPath(); c.arc(8 + a * (bw - 16), 8 + b * (bh - 16), 1.5 + (q % 4), 0, 7); c.fill(); }
    c.strokeStyle = 'rgba(82,214,196,0.25)'; c.lineWidth = 1.5; rr(c, 1, 1, bw - 2, bh - 2, 13); c.stroke();
  }
  function rr(c, x, y, ww, hh, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + ww, y, x + ww, y + hh, r); c.arcTo(x + ww, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + ww, y, r); c.closePath(); }
  let mossCache = null, mossKey = '';
  function lantern(c, cx, cy, s, v, pv, pressed) {
    // v: 0..1 glow, pv: pulse 0..1
    const sc = 1 + 0.08 * pv - (pressed ? 0.05 : 0);
    const r = s * 0.34 * sc;
    // stone pedestal
    c.fillStyle = '#2c3a33'; c.beginPath(); c.ellipse(cx, cy + r * 1.05, r * 0.95, r * 0.32, 0, 0, 7); c.fill();
    c.fillStyle = '#3c4c43'; c.beginPath(); c.ellipse(cx, cy + r * 0.98, r * 0.75, r * 0.22, 0, 0, 7); c.fill();
    // body (paper lantern)
    const bodyW = r * 0.92, bodyH = r * 1.05;
    const lit = v;
    const bg = c.createRadialGradient(cx, cy, r * 0.1, cx, cy, bodyW * 1.1);
    const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
    const inner = mix([70, 58, 48], [255, 236, 170], lit), outer = mix([44, 36, 32], [235, 140, 48], lit);
    bg.addColorStop(0, `rgb(${inner})`); bg.addColorStop(1, `rgb(${outer})`);
    c.fillStyle = bg; c.beginPath(); c.ellipse(cx, cy, bodyW, bodyH * 0.92, 0, 0, 7); c.fill();
    // ribs
    c.strokeStyle = `rgba(${lit > 0.3 ? '150,70,20' : '20,16,14'},0.55)`; c.lineWidth = Math.max(1, s * 0.018);
    for (const f of [-0.55, 0, 0.55]) { c.beginPath(); c.ellipse(cx, cy, Math.abs(bodyW * f) + 0.01, bodyH * 0.92, 0, -Math.PI / 2, Math.PI / 2, f < 0); c.stroke(); }
    for (const f of [-0.45, 0.45]) { const yy = cy + bodyH * 0.92 * f; const ww = bodyW * Math.sqrt(1 - f * f); c.beginPath(); c.moveTo(cx - ww, yy); c.lineTo(cx + ww, yy); c.stroke(); }
    // caps
    c.fillStyle = '#4a3a2a'; c.fillRect(cx - r * 0.42, cy - bodyH * 0.98, r * 0.84, r * 0.2); c.fillRect(cx - r * 0.42, cy + bodyH * 0.8, r * 0.84, r * 0.2);
    c.fillStyle = '#c7963e'; c.fillRect(cx - r * 0.42, cy - bodyH * 0.98, r * 0.84, Math.max(1, r * 0.05));
    if (lit > 0.02) {
      c.fillStyle = `rgba(255,250,220,${0.5 * lit})`; c.beginPath(); c.ellipse(cx - bodyW * 0.3, cy - bodyH * 0.3, bodyW * 0.18, bodyH * 0.25, -0.4, 0, 7); c.fill();
    }
  }
  function draw(now) {
    const c = ctx; c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const key = bw + 'x' + bh + '@' + dpr;
    if (mossKey !== key) { mossCache = document.createElement('canvas'); mossCache.width = bw * dpr; mossCache.height = bh * dpr; const mc = mossCache.getContext('2d'); mc.scale(dpr, dpr); moss(mc); for (let i = 0; i < N; i++) if (st[i] >= 0) { const cx = 8 + (i % w + 0.5) * cs, cy = 8 + (((i / w) | 0) + 0.5) * cs; const g = mc.createRadialGradient(cx, cy, 0, cx, cy, cs * 0.48); g.addColorStop(0, 'rgba(0,0,0,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)'); mc.fillStyle = g; mc.fillRect(cx - cs / 2, cy - cs / 2, cs, cs); } else { const cx = 8 + (i % w + 0.5) * cs, cy = 8 + (((i / w) | 0) + 0.5) * cs; mc.fillStyle = 'rgba(70,110,60,0.35)'; for (let q = 0; q < 3; q++) { mc.beginPath(); mc.ellipse(cx + (q - 1) * cs * 0.13, cy + cs * 0.05, cs * 0.05, cs * 0.2, (q - 1) * 0.5, 0, 7); mc.fill(); } } mossKey = key; }
    c.clearRect(0, 0, bw, bh); c.drawImage(mossCache, 0, 0, bw, bh);
    // bloom
    c.save(); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < N; i++) {
      if (st[i] < 0 || vis[i] < 0.02) continue;
      const cx = 8 + (i % w + 0.5) * cs, cy = 8 + (((i / w) | 0) + 0.5) * cs;
      const flick = 0.92 + 0.08 * Math.sin(now / 170 + i * 1.7) * Math.sin(now / 410 + i);
      const a = vis[i] * flick * (solved ? 1.2 : 1);
      const g = c.createRadialGradient(cx, cy, 0, cx, cy, cs * (0.5 + 0.35 * vis[i]));
      g.addColorStop(0, `rgba(255,190,90,${0.62 * a})`); g.addColorStop(0.5, `rgba(230,130,40,${0.24 * a})`); g.addColorStop(1, 'rgba(200,90,20,0)');
      c.fillStyle = g; c.fillRect(cx - cs, cy - cs, cs * 2, cs * 2);
    }
    c.restore();
    for (let i = 0; i < N; i++) {
      if (st[i] < 0) continue;
      const cx = 8 + (i % w + 0.5) * cs, cy = 8 + (((i / w) | 0) + 0.5) * cs;
      const pt = (now - pulse[i]) / 350; const pv = pt >= 0 && pt < 1 ? Math.sin(pt * Math.PI) : 0;
      lantern(c, cx, cy, cs, vis[i], pv, press === i);
      if (k > 2) { // state pips under the lantern
        for (let q = 0; q < k - 1; q++) { const px = cx + (q - (k - 2) / 2) * cs * 0.14, py = cy + cs * 0.43; c.fillStyle = st[i] > q ? '#ffd27a' : 'rgba(0,0,0,0.45)'; c.beginPath(); c.arc(px, py, Math.max(2, cs * 0.035), 0, 7); c.fill(); }
      }
      if (pt >= 0 && pt < 1) { c.strokeStyle = `rgba(255,220,140,${0.6 * (1 - pt)})`; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, cs * (0.25 + 0.25 * pt), 0, 7); c.stroke(); }
    }
    if (press >= 0) { // preview what this tap will change
      for (const t of affected(L, press)) { const cx = 8 + (t % w + 0.5) * cs, cy = 8 + (((t / w) | 0) + 0.5) * cs; c.strokeStyle = 'rgba(82,214,196,0.8)'; c.lineWidth = 2; c.setLineDash([4, 4]); c.beginPath(); c.arc(cx, cy, cs * 0.42, 0, 7); c.stroke(); c.setLineDash([]); }
    }
    if (solved) {
      const t = (now - winT) / 1000;
      c.save(); c.globalCompositeOperation = 'lighter';
      for (let q = 0; q < 24; q++) { // fireflies
        const a = q * 2.399 + t * 0.6, rr2 = (q / 24) * Math.max(bw, bh) * 0.5 * Math.min(1, t * 0.8 + 0.2);
        const x = bw / 2 + Math.cos(a) * rr2, y = bh / 2 + Math.sin(a) * rr2 * 0.8 - t * 12 % 30;
        c.fillStyle = `rgba(255,230,150,${0.7 * (0.5 + 0.5 * Math.sin(t * 6 + q))})`; c.beginPath(); c.arc(x, y, 2, 0, 7); c.fill();
      }
      c.restore();
    }
  }
  let last = performance.now(), raf = 0;
  function frame(now) {
    if (destroyed) return; const dt = Math.min(0.05, (now - last) / 1000); last = now;
    for (let i = 0; i < N; i++) if (st[i] >= 0) { const tgt = st[i] / (k - 1); vis[i] += (tgt - vis[i]) * Math.min(1, dt * 10); }
    if (bw) draw(now); raf = requestAnimationFrame(frame);
  }
  const ro = new ResizeObserver(() => { layout(); mossKey = ''; }); ro.observe(root);
  layout(); ui(); raf = requestAnimationFrame(frame);
  return { destroy() { destroyed = true; cancelAnimationFrame(raf); ro.disconnect(); wrap.remove(); } };
}

export default {
  id: 'lights',
  title: 'Lanterns of the Grove',
  blurb: 'Tapping a lantern also flips the lanterns in its pattern (shown beside the grove). Light every lantern.',
  levels: LEVELS.map(l => ({ w: l.w, h: l.h, mode: l.mode, k: l.k, par: l.par })),
  mount
};
