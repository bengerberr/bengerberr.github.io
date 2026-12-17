// The Checkmate Trials · mate-in-N puzzles for Lumen Vale shrines.
// Contains a complete legal chess move generator (castling, en passant,
// promotion, check rules) and a forced-mate solver used both in play and in tests.

/* ======================================================================
   ENGINE (0x88 board). Pieces: 1P 2N 3B 4R 5Q 6K, white > 0, black < 0.
   ====================================================================== */
const N_OFF = [33, 31, 18, 14, -14, -18, -31, -33];
const K_OFF = [1, -1, 16, -16, 17, 15, -15, -17];
const B_OFF = [17, 15, -15, -17];
const R_OFF = [1, -1, 16, -16];
const FEN_P = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 };
const P_CH = ['', 'p', 'n', 'b', 'r', 'q', 'k'];
const F_EP = 1, F_CASTLE = 2, F_DOUBLE = 4;
const CASTLE_MASK = new Uint8Array(128).fill(15);
CASTLE_MASK[0x04] = 12; CASTLE_MASK[0x07] = 14; CASTLE_MASK[0x00] = 13;
CASTLE_MASK[0x74] = 3; CASTLE_MASK[0x77] = 11; CASTLE_MASK[0x70] = 7;

export const mvFrom = (m) => m & 127;
export const mvTo = (m) => (m >> 7) & 127;
export const mvPromo = (m) => (m >> 14) & 7;
export const mvFlag = (m) => (m >> 17) & 7;
const mkMove = (f, t, promo, flag) => f | (t << 7) | (promo << 14) | (flag << 17);

export const sqName = (s) => 'abcdefgh'[s & 7] + ((s >> 4) + 1);
export const sqFromName = (n) => (n.charCodeAt(0) - 97) + 16 * (n.charCodeAt(1) - 49);

export class Pos {
  constructor(fen) {
    this.b = new Int8Array(128);
    this.turn = 1; this.castle = 0; this.ep = -1; this.kings = [0, 0]; // [white, black]
    this.stack = [];
    if (fen) this.load(fen);
  }
  load(fen) {
    const [pl, side, cas, ep] = fen.trim().split(/\s+/);
    this.b.fill(0);
    const rows = pl.split('/');
    if (rows.length !== 8) throw new Error('bad fen ' + fen);
    for (let r = 0; r < 8; r++) {
      let f = 0;
      for (const ch of rows[r]) {
        if (ch >= '1' && ch <= '8') { f += +ch; continue; }
        const lo = ch.toLowerCase(); const v = FEN_P[lo];
        if (!v || f > 7) throw new Error('bad fen ' + fen);
        const sq = (7 - r) * 16 + f;
        this.b[sq] = ch === lo ? -v : v;
        if (v === 6) this.kings[ch === lo ? 1 : 0] = sq;
        f++;
      }
      if (f !== 8) throw new Error('bad fen row ' + fen);
    }
    this.turn = side === 'b' ? -1 : 1;
    this.castle = 0;
    if (cas && cas !== '-') for (const c of cas) this.castle |= ({ K: 1, Q: 2, k: 4, q: 8 })[c] || 0;
    this.ep = ep && ep !== '-' ? sqFromName(ep) : -1;
    this.stack = [];
  }
  fen() {
    let s = '';
    for (let r = 7; r >= 0; r--) {
      let e = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.b[r * 16 + f];
        if (!p) { e++; continue; }
        if (e) { s += e; e = 0; }
        const c = P_CH[Math.abs(p)]; s += p > 0 ? c.toUpperCase() : c;
      }
      if (e) s += e;
      if (r) s += '/';
    }
    let c = '';
    if (this.castle & 1) c += 'K'; if (this.castle & 2) c += 'Q';
    if (this.castle & 4) c += 'k'; if (this.castle & 8) c += 'q';
    return s + ' ' + (this.turn > 0 ? 'w' : 'b') + ' ' + (c || '-') + ' ' + (this.ep >= 0 ? sqName(this.ep) : '-');
  }
  clone() { const p = new Pos(); p.b.set(this.b); p.turn = this.turn; p.castle = this.castle; p.ep = this.ep; p.kings = this.kings.slice(); return p; }

  // is square `sq` attacked by side `by` (1 white, -1 black)?
  attacked(sq, by) {
    const b = this.b;
    if (by > 0) {
      let t = sq - 15; if (!(t & 0x88) && b[t] === 1) return true;
      t = sq - 17; if (!(t & 0x88) && b[t] === 1) return true;
    } else {
      let t = sq + 15; if (!(t & 0x88) && b[t] === -1) return true;
      t = sq + 17; if (!(t & 0x88) && b[t] === -1) return true;
    }
    const kn = 2 * by, kg = 6 * by, bi = 3 * by, ro = 4 * by, qu = 5 * by;
    for (let i = 0; i < 8; i++) {
      let t = sq + N_OFF[i]; if (!(t & 0x88) && b[t] === kn) return true;
      t = sq + K_OFF[i]; if (!(t & 0x88) && b[t] === kg) return true;
    }
    for (let i = 0; i < 4; i++) {
      const d = B_OFF[i]; let t = sq + d;
      while (!(t & 0x88)) { const p = b[t]; if (p) { if (p === bi || p === qu) return true; break; } t += d; }
      const e = R_OFF[i]; t = sq + e;
      while (!(t & 0x88)) { const p = b[t]; if (p) { if (p === ro || p === qu) return true; break; } t += e; }
    }
    return false;
  }
  inCheck(side = this.turn) { return this.attacked(this.kings[side > 0 ? 0 : 1], -side); }

  pseudo(out) {
    const b = this.b, s = this.turn;
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = b[sq] * s; if (p <= 0) continue;
      if (p === 1) {
        const dir = 16 * s, one = sq + dir, rank = sq >> 4;
        const promoRank = s > 0 ? 6 : 1, startRank = s > 0 ? 1 : 6;
        if (!(one & 0x88) && !b[one]) {
          if (rank === promoRank) for (let pr = 5; pr >= 2; pr--) out.push(mkMove(sq, one, pr, 0));
          else {
            out.push(mkMove(sq, one, 0, 0));
            if (rank === startRank && !b[one + dir]) out.push(mkMove(sq, one + dir, 0, F_DOUBLE));
          }
        }
        for (const t of [one - 1, one + 1]) {
          if (t & 0x88) continue;
          if (b[t] * s < 0) {
            if (rank === promoRank) for (let pr = 5; pr >= 2; pr--) out.push(mkMove(sq, t, pr, 0));
            else out.push(mkMove(sq, t, 0, 0));
          } else if (t === this.ep) out.push(mkMove(sq, t, 0, F_EP));
        }
      } else if (p === 2 || p === 6) {
        const offs = p === 2 ? N_OFF : K_OFF;
        for (let i = 0; i < 8; i++) { const t = sq + offs[i]; if (!(t & 0x88) && b[t] * s <= 0) out.push(mkMove(sq, t, 0, 0)); }
        if (p === 6) this._castles(sq, out);
      } else {
        const dirs = p === 3 ? B_OFF : p === 4 ? R_OFF : K_OFF;
        for (const d of dirs) {
          let t = sq + d;
          while (!(t & 0x88)) { const q = b[t]; if (q * s > 0) break; out.push(mkMove(sq, t, 0, 0)); if (q) break; t += d; }
        }
      }
    }
    return out;
  }
  _castles(sq, out) {
    const b = this.b, s = this.turn, base = s > 0 ? 0 : 0x70;
    if (sq !== base + 4) return;
    const kr = s > 0 ? 1 : 4, qr = s > 0 ? 2 : 8;
    if ((this.castle & kr) && b[base + 7] === 4 * s && !b[base + 5] && !b[base + 6] &&
      !this.attacked(base + 4, -s) && !this.attacked(base + 5, -s) && !this.attacked(base + 6, -s))
      out.push(mkMove(sq, base + 6, 0, F_CASTLE));
    if ((this.castle & qr) && b[base] === 4 * s && !b[base + 1] && !b[base + 2] && !b[base + 3] &&
      !this.attacked(base + 4, -s) && !this.attacked(base + 3, -s) && !this.attacked(base + 2, -s))
      out.push(mkMove(sq, base + 2, 0, F_CASTLE));
  }
  make(m) {
    const b = this.b, s = this.turn, f = m & 127, t = (m >> 7) & 127, pr = (m >> 14) & 7, fl = (m >> 17) & 7;
    const p = b[f];
    let cap = b[t];
    if (fl & F_EP) { const cs = t - 16 * s; cap = b[cs]; b[cs] = 0; }
    b[t] = pr ? pr * s : p; b[f] = 0;
    if (fl & F_CASTLE) {
      if (t > f) { b[f + 1] = b[f + 3]; b[f + 3] = 0; } else { b[f - 1] = b[f - 4]; b[f - 4] = 0; }
    }
    if (p * s === 6) this.kings[s > 0 ? 0 : 1] = t;
    this.stack.push(m, cap, this.castle, this.ep);
    this.castle &= CASTLE_MASK[f] & CASTLE_MASK[t];
    this.ep = (fl & F_DOUBLE) ? (f + t) >> 1 : -1;
    this.turn = -s;
  }
  unmake() {
    const st = this.stack, ep = st.pop(), castle = st.pop(), cap = st.pop(), m = st.pop();
    const b = this.b; const s = -this.turn; this.turn = s; this.castle = castle; this.ep = ep;
    const f = m & 127, t = (m >> 7) & 127, pr = (m >> 14) & 7, fl = (m >> 17) & 7;
    const p = pr ? s : b[t];
    b[f] = p;
    if (fl & F_EP) { b[t] = 0; b[t - 16 * s] = cap; } else b[t] = cap;
    if (fl & F_CASTLE) {
      if (t > f) { b[f + 3] = b[f + 1]; b[f + 1] = 0; } else { b[f - 4] = b[f - 1]; b[f - 1] = 0; }
    }
    if (p * s === 6) this.kings[s > 0 ? 0 : 1] = f;
  }
  legal() {
    const ps = this.pseudo([]), out = [];
    for (const m of ps) { this.make(m); if (!this.inCheck(-this.turn)) out.push(m); this.unmake(); }
    return out;
  }
  hasLegal() {
    const ps = this.pseudo([]);
    for (const m of ps) { this.make(m); const ok = !this.inCheck(-this.turn); this.unmake(); if (ok) return true; }
    return false;
  }
  isMate() { return this.inCheck() && !this.hasLegal(); }
  // Long algebraic (uci-like) e.g. e7e8n
  uci(m) { const pr = mvPromo(m); return sqName(mvFrom(m)) + sqName(mvTo(m)) + (pr ? P_CH[pr] : ''); }
  // Standard algebraic notation for display
  san(m) {
    const f = mvFrom(m), t = mvTo(m), pr = mvPromo(m), fl = mvFlag(m);
    const p = Math.abs(this.b[f]);
    let s;
    if (fl & F_CASTLE) s = t > f ? 'O-O' : 'O-O-O';
    else {
      const cap = this.b[t] || (fl & F_EP);
      if (p === 1) s = (cap ? 'abcdefgh'[f & 7] + 'x' : '') + sqName(t) + (pr ? '=' + P_CH[pr].toUpperCase() : '');
      else {
        let dis = '';
        const others = this.legal().filter((o) => o !== m && mvTo(o) === t && Math.abs(this.b[mvFrom(o)]) === p);
        if (others.length) {
          const sameFile = others.some((o) => (mvFrom(o) & 7) === (f & 7));
          const sameRank = others.some((o) => (mvFrom(o) >> 4) === (f >> 4));
          if (!sameFile) dis = 'abcdefgh'[f & 7];
          else if (!sameRank) dis = '' + ((f >> 4) + 1);
          else dis = sqName(f);
        }
        s = P_CH[p].toUpperCase() + dis + (cap ? 'x' : '') + sqName(t);
      }
    }
    this.make(m);
    if (this.inCheck()) s += this.hasLegal() ? '+' : '#';
    this.unmake();
    return s;
  }
}

// Can the side to move force mate within n of its own moves?
export function mateIn(pos, n) {
  const ms = pos.pseudo([]);
  for (const m of ms) {
    pos.make(m);
    if (pos.inCheck(-pos.turn)) { pos.unmake(); continue; } // illegal
    let win = false;
    if (n === 1) {
      win = pos.inCheck() && !pos.hasLegal();
    } else {
      const replies = pos.legal();
      if (!replies.length) win = pos.inCheck();
      else {
        win = true;
        for (const r of replies) {
          pos.make(r); const ok = mateIn(pos, n - 1); pos.unmake();
          if (!ok) { win = false; break; }
        }
      }
    }
    pos.unmake();
    if (win) return true;
  }
  return false;
}
// After the attacker played (defender to move): does every defence lose within n attacker moves?
// n=0 means the position must already be mate.
export function forcedAfter(pos, n) {
  const replies = pos.legal();
  if (!replies.length) return pos.inCheck();
  if (n <= 0) return false;
  for (const r of replies) { pos.make(r); const ok = mateIn(pos, n); pos.unmake(); if (!ok) return false; }
  return true;
}
// Minimum mate length (<= max) for side to move, or 0 if none.
export function mateLen(pos, max) { for (let n = 1; n <= max; n++) if (mateIn(pos, n)) return n; return 0; }
// All attacker moves that keep a forced mate within n moves (including this one).
export function winningMoves(pos, n) {
  const out = [];
  for (const m of pos.legal()) { pos.make(m); if (forcedAfter(pos, n - 1)) out.push(m); pos.unmake(); }
  return out;
}
// Defender's most resilient reply when the attacker has `n` moves left: longest survival,
// tie broken by fixed order (captures first, then lowest uci string).
export function bestDefence(pos, n) {
  const rs = pos.legal();
  let best = null, bestLen = -1, bestKey = '';
  for (const r of rs) {
    pos.make(r);
    let len = mateLen(pos, n); if (!len) len = 99;
    pos.unmake();
    const key = (pos.b[mvTo(r)] ? '0' : '1') + pos.uci(r);
    if (len > bestLen || (len === bestLen && key < bestKey)) { best = r; bestLen = len; bestKey = key; }
  }
  return best;
}
// Does the piece on `from` attack square `to` on the current board?
export function pieceAttacks(pos, from, to) {
  const p = pos.b[from], a = Math.abs(p), d = to - from;
  if (a === 1) return p > 0 ? (d === 15 || d === 17) : (d === -15 || d === -17);
  if (a === 2) return N_OFF.includes(d);
  if (a === 6) return K_OFF.includes(d);
  const dirs = a === 3 ? B_OFF : a === 4 ? R_OFF : K_OFF;
  for (const dir of dirs) {
    let t = from + dir;
    while (!(t & 0x88)) { if (t === to) return true; if (pos.b[t]) break; t += dir; }
  }
  return false;
}
// Basic legality of a puzzle position.
export function positionProblems(fen) {
  const errs = [];
  let pos; try { pos = new Pos(fen); } catch (e) { return ['parse: ' + e.message]; }
  const cnt = {};
  for (let sq = 0; sq < 128; sq++) { if (sq & 0x88) continue; const p = pos.b[sq]; if (p) cnt[p] = (cnt[p] || 0) + 1; if (Math.abs(p) === 1 && ((sq >> 4) === 0 || (sq >> 4) === 7)) errs.push('pawn on back rank'); }
  if (cnt[6] !== 1 || cnt[-6] !== 1) errs.push('need exactly one king each');
  for (const s of [1, -1]) {
    const pawns = cnt[s] || 0;
    if (pawns > 8) errs.push('too many pawns');
    let extra = 0; const base = { 2: 2, 3: 2, 4: 2, 5: 1 };
    for (const t of [2, 3, 4, 5]) extra += Math.max(0, (cnt[t * s] || 0) - base[t]);
    if (extra > 8 - pawns) errs.push('too many promoted pieces');
    let total = 0; for (const t of [1, 2, 3, 4, 5, 6]) total += cnt[t * s] || 0; if (total > 16) errs.push('too many pieces');
  }
  if (pos.inCheck(-pos.turn)) errs.push('side not to move is in check');
  // checks on side to move: at most 2 checkers
  const k = pos.kings[pos.turn > 0 ? 0 : 1]; let checkers = 0;
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) continue; const p = pos.b[sq]; if (!p || p * pos.turn > 0) continue;
    if (pieceAttacks(pos, sq, k)) checkers++;
  }
  if (checkers > 2) errs.push('more than two checkers');
  // castling rights consistent
  const C = [[1, 0x04, 6, 0x07, 4], [2, 0x04, 6, 0x00, 4], [4, 0x74, -6, 0x77, -4], [8, 0x74, -6, 0x70, -4]];
  for (const [bit, ks, kv, rs, rv] of C) if ((pos.castle & bit) && (pos.b[ks] !== kv || pos.b[rs] !== rv)) errs.push('bad castling rights');
  // en passant square consistent
  if (pos.ep >= 0) {
    const s = pos.turn; // side to move captures; opponent just double-pushed
    const r = pos.ep >> 4;
    if (r !== (s > 0 ? 5 : 2)) errs.push('bad ep rank');
    else {
      if (pos.b[pos.ep] || pos.b[pos.ep + 16 * s]) errs.push('ep squares not empty');
      if (pos.b[pos.ep - 16 * s] !== -s) errs.push('no pawn to capture ep');
    }
  }
  return errs;
}

/* ======================================================================
   LEVELS · generated by a random-position search with the solver above,
   curated by metrics (see test). [fen, mateIn]
   ====================================================================== */
const LEVELS = [
  '8/8/8/4R3/8/7K/8/7k w - -|1',
  'k1B5/2K5/8/8/3B4/8/8/8 w - -|1',
  '5K2/8/8/3N4/4p3/2p5/Q7/2Rn2k1 w - -|1',
  '7K/8/5k1P/6n1/8/8/1b6/8 b - -|1',
  '7B/8/8/3pP3/8/8/3R4/k1K5 w - d6|1',
  '8/5QP1/7k/8/5P2/7K/8/8 w - -|1',
  '8/8/2R5/8/1k2NQ2/8/8/2K5 w - -|2',
  '8/8/4R3/4p2p/8/3P4/5K2/7k w - -|2',
  'k2K4/8/8/1Rp5/B2p4/8/8/8 w - -|2',
  '6k1/7p/2R1K3/8/4B3/8/8/8 w - -|2',
  '7r/2N5/8/2n5/8/k7/1p6/1K6 b - -|2',
  '8/8/5B2/8/6N1/3BK3/p7/7k w - -|2',
  '2R5/4p3/6Q1/k7/8/8/8/6K1 w - -|2',
  '1k2B3/8/K7/2R4R/8/8/1n5r/8 w - -|2',
  '4k3/8/8/5R1p/5p2/1N6/8/R3K2R w KQ -|2',
  '3n4/5Pp1/8/5K2/6Bk/8/2R2P2/8 w - -|2',
  '8/8/4B1K1/8/5Q2/8/1k6/8 w - -|3',
  '8/7k/3r4/2R5/8/4K2N/8/3R4 w - -|3',
  '4k3/6p1/3R3p/4NK2/2N5/8/8/8 w - -|3',
  '8/8/8/7N/2nPn2k/8/8/4n1K1 b - -|3',
  '1R6/6k1/8/4p3/3p4/4P3/4Q3/7K w - -|3',
  '8/2K4k/8/8/4b3/2R5/8/5Q2 w - -|3',
  '7k/5Kp1/6P1/8/4P3/4B3/8/8 w - -|3',
  '8/2P5/1Q3K2/8/8/8/k1p5/8 w - -|3',
];

/* ======================================================================
   UI
   ====================================================================== */
export default {
  id: 'chess',
  title: 'The Checkmate Trials',
  blurb: 'Deliver checkmate in the stated number of moves, against any defence.',
  levels: LEVELS.map((s) => { const [fen, n] = s.split('|'); return { fen, mate: +n }; }),
  mount(root, levelIndex, api) { return mountChess(root, this.levels[levelIndex] || this.levels[0], levelIndex, api); },
};

/* ---------------- piece artwork (100x100 box, SVG path data) ---------------- */
const ELL = (cx, cy, rx, ry) => `M${cx - rx} ${cy} A${rx} ${ry} 0 1 1 ${cx + rx} ${cy} A${rx} ${ry} 0 1 1 ${cx - rx} ${cy} Z`;
const BASE_S = 'M22 91 Q22 81 31 80 L69 80 Q78 81 78 91 Z';
const BASE_L = 'M18 91 Q18 81 28 80 L72 80 Q82 81 82 91 Z';
const ART = {
  1: { parts: [BASE_S, 'M34 81 Q41 70 42 57 L58 57 Q59 70 66 81 Z', ELL(50, 57, 17, 4.5), ELL(50, 38, 14, 14)],
    details: ['M30 80 L70 80'] },
  4: { parts: ['M19 91 Q19 81 28 80 L72 80 Q81 81 81 91 Z', 'M27 81 L73 81 L69 72 L31 72 Z', 'M34 73 L36 39 L64 39 L66 73 Z',
    'M29 41 L71 41 L73 32 L27 32 Z', 'M27 33 L27 15 L37 15 L37 22 L45 22 L45 15 L55 15 L55 22 L63 22 L63 15 L73 15 L73 33 Z'],
    details: ['M31 72 L69 72', 'M36 41 L64 41', 'M29 32 L71 32', 'M42 50 L58 50', 'M50 50 L50 61', 'M38 61 L62 61'] },
  3: { parts: [BASE_S, 'M35 81 Q41 70 42 60 L58 60 Q59 70 65 81 Z', ELL(50, 60, 17, 4.5),
    'M50 15 C36 27 32 39 36 48 Q40 56 50 56 Q60 56 64 48 C68 39 64 27 50 15 Z', ELL(50, 12, 5, 5)],
    details: ['M57 27 L46 41', 'M30 80 L70 80'] },
  2: { parts: ['M19 91 Q19 81 28 80 L72 80 Q81 81 81 91 Z',
    'M30 81 C30 68 37 60 46 53 C40 52 35 56 29 58 C22 61 17 57 17 52 C17 47 21 44 26 41 C32 35 35 29 39 23 L37 13 L44 18 L49 11 L53 19 C67 21 77 34 77 53 C77 65 72 72 72 81 Z'],
    details: ['M54 21 C66 28 72 40 71 57', 'M28 80 L72 80', 'M46 53 C49 55 51 58 52 61'], eye: [40, 32, 2.6], nostril: [22, 49, 1.8] },
  5: { parts: [BASE_L, ELL(50, 79, 23, 5), 'M31 79 Q42 64 40 49 L60 49 Q58 64 69 79 Z',
    'M30 49 L19 23 L34 37 L36 15 L45 34 L50 11 L55 34 L64 15 L66 37 L81 23 L70 49 Z', ELL(50, 49, 20, 4.5),
    ELL(19, 21, 4, 4), ELL(36, 13, 4, 4), ELL(50, 9, 4, 4), ELL(64, 13, 4, 4), ELL(81, 21, 4, 4)],
    details: ['M36 62 L64 62'] },
  6: { parts: [BASE_L, ELL(50, 79, 23, 5), 'M32 79 Q42 64 41 51 L59 51 Q58 64 68 79 Z',
    'M32 52 C23 41 27 30 38 30 C44 30 48 34 50 38 C52 34 56 30 62 30 C73 30 77 41 68 52 Z', ELL(50, 52, 19, 4.5),
    'M47 32 L47 22 L41 22 L41 16 L47 16 L47 8 L53 8 L53 16 L59 16 L59 22 L53 22 L53 32 Z'],
    details: ['M36 63 L64 63', 'M50 38 L50 46'] },
};
let PATHS = null;
function piecePaths() {
  if (PATHS) return PATHS;
  PATHS = {};
  for (const k in ART) {
    const a = ART[k]; const parts = a.parts.map((d) => new Path2D(d));
    const all = new Path2D(); for (const p of parts) all.addPath(p);
    PATHS[k] = { parts, all, details: a.details.map((d) => new Path2D(d)), eye: a.eye, nostril: a.nostril };
  }
  return PATHS;
}
// draw piece p (signed) centred in a box at (x,y) of size s
function drawPiece(ctx, p, x, y, s, alpha = 1) {
  const P = piecePaths()[Math.abs(p)]; if (!P) return;
  const white = p > 0;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y); ctx.scale(s / 100, s / 100);
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(52, 91, 33, 6, 0, 0, Math.PI * 2); ctx.fill();
  // outline pass (thick stroke under the fill -> only the silhouette edge stays)
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.strokeStyle = white ? '#3a2c1c' : 'rgba(200,228,216,0.9)';
  ctx.lineWidth = white ? 6.5 : 9;
  for (const q of P.parts) ctx.stroke(q);
  if (!white) { ctx.strokeStyle = '#05080a'; ctx.lineWidth = 4; for (const q of P.parts) ctx.stroke(q); }
  const g = ctx.createLinearGradient(20, 10, 80, 92);
  if (white) { g.addColorStop(0, '#fffaf0'); g.addColorStop(0.45, '#eadcbc'); g.addColorStop(1, '#b89c6c'); }
  else { g.addColorStop(0, '#5a6570'); g.addColorStop(0.4, '#262c34'); g.addColorStop(1, '#0b0e12'); }
  ctx.fillStyle = g;
  for (const q of P.parts) ctx.fill(q);
  // sheen
  ctx.save(); ctx.clip(P.all);
  const h = ctx.createLinearGradient(20, 0, 70, 0);
  h.addColorStop(0, white ? 'rgba(255,255,255,0.55)' : 'rgba(170,230,215,0.30)');
  h.addColorStop(0.35, 'rgba(255,255,255,0)');
  ctx.fillStyle = h; ctx.fillRect(0, 0, 100, 100);
  const r = ctx.createLinearGradient(0, 0, 100, 0);
  r.addColorStop(0.7, 'rgba(0,0,0,0)'); r.addColorStop(1, white ? 'rgba(90,60,20,0.35)' : 'rgba(0,0,0,0.4)');
  ctx.fillStyle = r; ctx.fillRect(0, 0, 100, 100);
  ctx.restore();
  ctx.strokeStyle = white ? 'rgba(70,50,25,0.75)' : 'rgba(150,200,185,0.55)';
  ctx.lineWidth = 2;
  for (const d of P.details) ctx.stroke(d);
  if (P.eye) { ctx.fillStyle = white ? '#3a2c1c' : '#b9d3c8'; ctx.beginPath(); ctx.arc(P.eye[0], P.eye[1], P.eye[2], 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(P.nostril[0], P.nostril[1], P.nostril[2], 0, 7); ctx.fill(); }
  ctx.restore();
}

const CSS = `
.chess-wrap{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:14px;padding:10px;box-sizing:border-box;
 font-family:'Nunito',system-ui,sans-serif;color:var(--pz-ink,#f2e9d0);user-select:none;-webkit-user-select:none}
.chess-wrap.chess-col{flex-direction:column;gap:10px}
.chess-boardbox{position:relative;flex:none}
.chess-canvas{display:block;touch-action:none;cursor:pointer}
.chess-panel{flex:none;display:flex;flex-direction:column;gap:10px;background:linear-gradient(180deg,var(--pz-panel,#15292f),#10211f);
 border:1px solid var(--pz-line,#2b4a52);border-radius:14px;padding:14px;box-sizing:border-box;box-shadow:inset 0 1px 0 rgba(255,255,255,.05),0 6px 18px rgba(0,0,0,.35)}
.chess-col .chess-panel{flex-direction:row;flex-wrap:wrap;align-items:center;justify-content:space-between;padding:10px 12px}
.chess-trial{font-family:'Cinzel',serif;color:var(--pz-gold,#e7b24c);font-size:13px;letter-spacing:.14em;text-transform:uppercase}
.chess-goal{font-family:'Cinzel',serif;font-size:19px;line-height:1.25;font-weight:700}
.chess-goal b{color:var(--pz-gold,#e7b24c)}
.chess-pips{display:flex;gap:7px;align-items:center}
.chess-pip{width:14px;height:14px;border-radius:50%;border:2px solid var(--pz-gold,#e7b24c);box-sizing:border-box;transition:all .25s}
.chess-pip.on{background:radial-gradient(circle at 35% 35%,#ffe7a8,var(--pz-gold,#e7b24c) 60%,#9a6b1c);box-shadow:0 0 8px rgba(231,178,76,.6)}
.chess-log{font-size:14px;color:var(--pz-dim,#9fb3ad);min-height:20px;line-height:1.5;word-spacing:2px}
.chess-log b{color:var(--pz-ink,#f2e9d0);font-weight:700}
.chess-meta{font-size:13px;color:var(--pz-dim,#9fb3ad)}
.chess-meta .bad{color:var(--pz-red,#e0604a);font-weight:700}
.chess-btn{min-height:42px;min-width:110px;padding:0 16px;border-radius:10px;border:1px solid var(--pz-line,#2b4a52);font:700 15px 'Nunito',system-ui,sans-serif;
 color:var(--pz-ink,#f2e9d0);background:linear-gradient(180deg,#24434a,#183238);cursor:pointer;box-shadow:inset 0 1px 0 rgba(255,255,255,.08),0 2px 0 #0a1518}
.chess-btn:active{transform:translateY(1px)}
.chess-spacer{flex:1}
.chess-col .chess-spacer{display:none}
.chess-promo{position:absolute;display:flex;gap:4px;padding:6px;border-radius:12px;background:rgba(13,27,32,.96);border:1px solid var(--pz-teal,#52d6c4);
 box-shadow:0 0 18px rgba(82,214,196,.35);z-index:3}
.chess-promo canvas{border-radius:8px;background:radial-gradient(circle,#2a4a50,#15292f);cursor:pointer}
.chess-promo canvas:active{outline:2px solid var(--pz-teal,#52d6c4)}
`;

function mountChess(root, level, levelIndex, api) {
  if (!document.getElementById('chess-style')) {
    const st = document.createElement('style'); st.id = 'chess-style'; st.textContent = CSS; document.head.appendChild(st);
  }
  const sfx = (n) => { try { api.sfx && api.sfx(n); } catch (e) { /* ignore */ } };
  const wrap = document.createElement('div'); wrap.className = 'chess-wrap';
  const boardBox = document.createElement('div'); boardBox.className = 'chess-boardbox';
  const cv = document.createElement('canvas'); cv.className = 'chess-canvas'; boardBox.appendChild(cv);
  const panel = document.createElement('div'); panel.className = 'chess-panel';
  wrap.append(boardBox, panel); root.appendChild(wrap);

  const pos = new Pos(level.fen);
  const player = pos.turn;
  const flip = player < 0;
  const side = player > 0 ? 'White' : 'Black';
  panel.innerHTML = `<div><div class="chess-trial">Trial ${levelIndex + 1}</div>
    <div class="chess-goal">${side} to move · <b>mate in ${level.mate}</b></div></div>
    <div class="chess-pips"></div><div class="chess-log"></div><div class="chess-meta"></div><div class="chess-spacer"></div>`;
  const pipsEl = panel.querySelector('.chess-pips'), logEl = panel.querySelector('.chess-log'), metaEl = panel.querySelector('.chess-meta');
  const resetBtn = document.createElement('button'); resetBtn.className = 'chess-btn'; resetBtn.textContent = 'Reset'; panel.appendChild(resetBtn);

  let remaining = level.mate, mistakes = 0, playerMoves = 0, history = [], lastMove = 0, sel = -1, legal = [], busy = false, solved = false;
  let anim = null, hidden = -1, drag = null, promoEl = null, timers = [], raf = 0, destroyed = false;
  let S = 0, M = 0, dpr = 1; // square size, frame margin
  const later = (fn, ms) => { const t = setTimeout(() => { timers = timers.filter((x) => x !== t); if (!destroyed) fn(); }, ms); timers.push(t); };

  function updatePanel() {
    pipsEl.innerHTML = '';
    for (let i = 0; i < level.mate; i++) { const d = document.createElement('div'); d.className = 'chess-pip' + (i < level.mate - remaining ? ' on' : ''); pipsEl.appendChild(d); }
    let t = '', num = 1;
    for (let i = 0; i < history.length; i++) {
      if (i % 2 === 0) t += `<span>${num++}.</span> `;
      t += i % 2 === 0 ? `<b>${history[i]}</b> ` : `${history[i]} `;
    }
    logEl.innerHTML = t || (solved ? '' : 'Tap a piece, then a square.');
    metaEl.innerHTML = solved ? '<span style="color:var(--pz-gold,#e7b24c);font-weight:700">Checkmate!</span>' : (mistakes ? `Slips: <span class="bad">${mistakes}</span>` : 'No slips yet');
  }

  // ----- geometry -----
  function layout() {
    const W = root.clientWidth, H = root.clientHeight;
    const landscape = W > H * 1.05;
    wrap.classList.toggle('chess-col', !landscape);
    let size;
    if (landscape) {
      const panelW = Math.max(190, Math.min(280, W * 0.3));
      size = Math.min(H - 20, W - panelW - 34);
      panel.style.width = panelW + 'px'; panel.style.height = Math.min(size, H - 20) + 'px';
    } else {
      size = Math.min(W - 20, H - 150);
      panel.style.width = size + 'px'; panel.style.height = '';
    }
    size = Math.max(160, Math.floor(size));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.style.width = cv.style.height = size + 'px';
    cv.width = cv.height = Math.round(size * dpr);
    M = Math.round(size * 0.055); S = (size - 2 * M) / 8;
    draw();
  }
  const sqXY = (sq) => { let f = sq & 7, r = sq >> 4; if (flip) { f = 7 - f; r = 7 - r; } return [M + f * S, M + (7 - r) * S]; };
  const xyToSq = (x, y) => {
    let f = Math.floor((x - M) / S), r = 7 - Math.floor((y - M) / S);
    if (f < 0 || f > 7 || r < 0 || r > 7) return -1;
    if (flip) { f = 7 - f; r = 7 - r; }
    return r * 16 + f;
  };

  // ----- rendering -----
  function requestDraw() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); }
  function draw() {
    const ctx = cv.getContext('2d'); const size = cv.width / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    // carved frame
    const fg = ctx.createLinearGradient(0, 0, size, size);
    fg.addColorStop(0, '#5b5243'); fg.addColorStop(0.5, '#3d372d'); fg.addColorStop(1, '#2a251e');
    roundRect(ctx, 0, 0, size, size, M * 0.7); ctx.fillStyle = fg; ctx.fill();
    ctx.strokeStyle = 'rgba(255,235,190,0.22)'; ctx.lineWidth = 1.5; roundRect(ctx, 1.5, 1.5, size - 3, size - 3, M * 0.65); ctx.stroke();
    ctx.strokeStyle = 'rgba(231,178,76,0.55)'; ctx.lineWidth = 1.2; ctx.strokeRect(M * 0.45, M * 0.45, size - M * 0.9, size - M * 0.9);
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(M - 3, M - 3, 8 * S + 6, 8 * S + 6);
    // squares
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const sq = r * 16 + f; const [x, y] = sqXY(sq); const light = (r + f) % 2 === 1;
      const g = ctx.createLinearGradient(x, y, x + S, y + S);
      if (light) { g.addColorStop(0, '#efdfba'); g.addColorStop(1, '#cdb487'); } else { g.addColorStop(0, '#2f6e64'); g.addColorStop(1, '#1b4842'); }
      ctx.fillStyle = g; ctx.fillRect(x, y, S, S);
      ctx.fillStyle = light ? 'rgba(255,255,255,0.35)' : 'rgba(150,230,210,0.16)'; ctx.fillRect(x, y, S, 1.5); ctx.fillRect(x, y, 1.5, S);
      ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(x, y + S - 1.5, S, 1.5); ctx.fillRect(x + S - 1.5, y, 1.5, S);
      // faint speckle for stone texture
      const h = ((sq * 2654435761) >>> 0);
      ctx.fillStyle = light ? 'rgba(120,90,40,0.07)' : 'rgba(0,0,0,0.10)';
      for (let k = 0; k < 4; k++) { const hx = ((h >> (k * 5)) & 31) / 31, hy = ((h >> (k * 5 + 3)) & 31) / 31; ctx.beginPath(); ctx.arc(x + 4 + hx * (S - 8), y + 4 + hy * (S - 8), S * (0.03 + 0.03 * ((h >> k) & 1)), 0, 7); ctx.fill(); }
    }
    // last move
    if (lastMove) for (const s of [mvFrom(lastMove), mvTo(lastMove)]) { const [x, y] = sqXY(s); ctx.fillStyle = 'rgba(231,178,76,0.38)'; ctx.fillRect(x, y, S, S); }
    // selection
    if (sel >= 0) { const [x, y] = sqXY(sel); ctx.fillStyle = 'rgba(82,214,196,0.35)'; ctx.fillRect(x, y, S, S); ctx.strokeStyle = '#52d6c4'; ctx.lineWidth = 2.5; ctx.strokeRect(x + 1.5, y + 1.5, S - 3, S - 3); }
    // check / mate glow
    if (pos.inCheck()) {
      const k = pos.kings[pos.turn > 0 ? 0 : 1]; const [x, y] = sqXY(k);
      const g = ctx.createRadialGradient(x + S / 2, y + S / 2, S * 0.1, x + S / 2, y + S / 2, S * 0.75);
      g.addColorStop(0, 'rgba(255,90,60,0.95)'); g.addColorStop(0.5, 'rgba(224,96,74,0.55)'); g.addColorStop(1, 'rgba(224,96,74,0)');
      ctx.fillStyle = g; ctx.fillRect(x - S / 4, y - S / 4, S * 1.5, S * 1.5);
    }
    // labels
    ctx.font = `700 ${Math.max(9, Math.round(M * 0.62))}px Cinzel, serif`; ctx.fillStyle = 'rgba(242,233,208,0.75)';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < 8; i++) {
      const fl = flip ? 7 - i : i;
      ctx.fillText('abcdefgh'[fl], M + i * S + S / 2, size - M / 2 + 0.5);
      ctx.fillText(String(flip ? i + 1 : 8 - i), M / 2, M + i * S + S / 2 + 0.5);
    }
    // pieces
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const sq = r * 16 + f; const p = pos.b[sq]; if (!p || sq === hidden || (drag && drag.moved && sq === drag.from)) continue;
      const [x, y] = sqXY(sq); drawPiece(ctx, p, x + S * 0.01, y - S * 0.01, S * 0.98);
    }
    // legal dots
    if (sel >= 0) for (const m of legal) {
      if (mvFrom(m) !== sel) continue; const t = mvTo(m); const [x, y] = sqXY(t);
      if (pos.b[t] || (mvFlag(m) & F_EP)) { ctx.strokeStyle = 'rgba(82,214,196,0.9)'; ctx.lineWidth = S * 0.07; ctx.beginPath(); ctx.arc(x + S / 2, y + S / 2, S * 0.43, 0, 7); ctx.stroke(); }
      else { ctx.fillStyle = 'rgba(82,214,196,0.85)'; ctx.beginPath(); ctx.arc(x + S / 2, y + S / 2, S * 0.14, 0, 7); ctx.fill(); ctx.fillStyle = 'rgba(10,40,38,0.35)'; ctx.beginPath(); ctx.arc(x + S / 2, y + S / 2, S * 0.07, 0, 7); ctx.fill(); }
    }
    // animating piece
    if (anim) {
      const t = Math.min(1, (performance.now() - anim.t0) / anim.dur); const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const x = anim.x0 + (anim.x1 - anim.x0) * e, y = anim.y0 + (anim.y1 - anim.y0) * e;
      drawPiece(ctx, anim.p, x + S * 0.01, y - S * 0.01 - Math.sin(Math.PI * t) * S * 0.12, S * 0.98);
      if (t >= 1) { const done = anim.done; anim = null; hidden = -1; done && done(); requestDraw(); } else requestDraw();
    }
    if (drag && drag.moved) drawPiece(ctx, pos.b[drag.from], drag.x - S * 0.5, drag.y - S * 0.62, S);
    if (solved) {
      ctx.strokeStyle = 'rgba(231,178,76,0.9)'; ctx.lineWidth = 3; ctx.shadowColor = '#e7b24c'; ctx.shadowBlur = 16;
      ctx.strokeRect(M - 2, M - 2, 8 * S + 4, 8 * S + 4); ctx.shadowBlur = 0;
    }
  }
  function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  // animate piece on `from` sliding to `to`, the board model already updated or not (p given)
  function slide(p, from, to, done, dur = 190) {
    const [x0, y0] = sqXY(from), [x1, y1] = sqXY(to);
    anim = { p, x0, y0, x1, y1, t0: performance.now(), dur, done }; hidden = to; requestDraw();
  }

  // ----- game flow -----
  function refreshLegal() { legal = (!solved && pos.turn === player) ? pos.legal() : []; }
  function playerMove(m, animate = true) {
    busy = true; sel = -1;
    const p = pos.b[mvFrom(m)];
    const prevLast = lastMove;
    const capture = !!pos.b[mvTo(m)] || !!(mvFlag(m) & F_EP);
    const san = pos.san(m);
    pos.make(m); lastMove = m; history.push(san);
    sfx(capture ? 'break' : 'move');
    const after = () => {
      // evaluation may take a moment for mate-in-3; let the frame paint first
      later(() => evaluate(m, prevLast), 20);
    };
    if (animate) slide(mvPromo(m) ? p : pos.b[mvTo(m)], mvFrom(m), mvTo(m), after); else { requestDraw(); after(); }
    updatePanel();
  }
  function evaluate(m, prevLast) {
    if (pos.isMate()) {
      solved = true; playerMoves++; remaining--; refreshLegal(); updatePanel(); requestDraw(); sfx('win');
      const stars = mistakes === 0 ? 3 : mistakes === 1 ? 2 : 1;
      later(() => api.solve({ moves: playerMoves, stars }), 700);
      return;
    }
    const ok = remaining > 1 && forcedAfter(pos, remaining - 1);
    if (ok) {
      playerMoves++; remaining--; updatePanel(); sfx('good');
      later(() => {
        const r = bestDefence(pos, remaining);
        const p = pos.b[mvFrom(r)];
        const rs = pos.san(r);
        pos.make(r); lastMove = r; history.push(rs); updatePanel();
        slide(mvPromo(r) ? p : pos.b[mvTo(r)], mvFrom(r), mvTo(r), () => { sfx('move'); busy = false; refreshLegal(); requestDraw(); }, 230);
      }, 450);
    } else {
      mistakes++; sfx('error');
      const stale = !pos.inCheck() && !pos.hasLegal();
      api.toast && api.toast(stale ? 'Stalemate! That lets the king escape' : 'That lets the king escape');
      updatePanel();
      later(() => {
        pos.unmake(); history.pop();
        lastMove = prevLast;
        slide(pos.b[mvFrom(m)], mvTo(m), mvFrom(m), () => { busy = false; refreshLegal(); requestDraw(); sfx('undo'); }, 240);
        updatePanel();
      }, 650);
      return;
    }
  }

  function reset() {
    clearTimers(); anim = null; hidden = -1; closePromo();
    pos.load(level.fen); remaining = level.mate; history = []; lastMove = 0; sel = -1; busy = false;
    refreshLegal(); updatePanel(); requestDraw(); sfx('undo');
  }
  function clearTimers() { for (const t of timers) clearTimeout(t); timers = []; }

  // ----- promotion picker -----
  function closePromo() { if (promoEl) { promoEl.remove(); promoEl = null; } }
  function openPromo(cands) {
    closePromo();
    const to = mvTo(cands[0]); const [x, y] = sqXY(to);
    promoEl = document.createElement('div'); promoEl.className = 'chess-promo';
    const bs = Math.max(40, Math.round(S * 0.95));
    for (const pr of [5, 4, 3, 2]) {
      const m = cands.find((c) => mvPromo(c) === pr); if (!m) continue;
      const c = document.createElement('canvas'); c.width = c.height = bs * dpr; c.style.width = c.style.height = bs + 'px';
      const cx = c.getContext('2d'); cx.scale(dpr, dpr); drawPiece(cx, pr * player, bs * 0.04, 0, bs * 0.92);
      c.addEventListener('pointerdown', (e) => { e.stopPropagation(); closePromo(); playerMove(m); });
      promoEl.appendChild(c);
    }
    boardBox.appendChild(promoEl);
    const w = 4 * bs + 24, size = cv.clientWidth;
    promoEl.style.left = Math.max(2, Math.min(size - w - 2, x + S / 2 - w / 2)) + 'px';
    promoEl.style.top = Math.max(2, Math.min(size - bs - 16, y + (y < size / 2 ? S + 4 : -bs - 18))) + 'px';
  }

  // ----- input -----
  function tryMoveTo(sq) {
    const cands = legal.filter((m) => mvFrom(m) === sel && mvTo(m) === sq);
    if (!cands.length) return false;
    if (cands.length > 1) { openPromo(cands); sel = -1; requestDraw(); return true; }
    playerMove(cands[0]); return true;
  }
  function local(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function onDown(e) {
    if (promoEl) { closePromo(); requestDraw(); }
    if (busy || solved || anim) return;
    const [x, y] = local(e); const sq = xyToSq(x, y); if (sq < 0) return;
    cv.setPointerCapture && cv.setPointerCapture(e.pointerId);
    const own = pos.b[sq] * player > 0;
    if (sel >= 0 && !own) { if (!tryMoveTo(sq)) { sel = -1; requestDraw(); } return; }
    if (own) {
      const wasSel = sel === sq;
      sel = sq; sfx('tap'); requestDraw();
      drag = { from: sq, x, y, x0: x, y0: y, moved: false, wasSel };
    }
  }
  function onMove(e) {
    if (!drag) return; const [x, y] = local(e); drag.x = x; drag.y = y;
    if (!drag.moved && Math.hypot(x - drag.x0, y - drag.y0) > S * 0.25) drag.moved = true;
    if (drag.moved) requestDraw();
  }
  function onUp(e) {
    if (!drag) return; const d = drag; drag = null;
    if (d.moved) {
      const [x, y] = local(e); const sq = xyToSq(x, y);
      if (sq >= 0 && sq !== d.from) {
        const cands = legal.filter((m) => mvFrom(m) === d.from && mvTo(m) === sq);
        if (cands.length > 1) { openPromo(cands); sel = -1; }
        else if (cands.length === 1) { sel = -1; playerMove(cands[0], false); }
      }
      requestDraw();
    } else if (d.wasSel) { sel = -1; requestDraw(); }
  }
  cv.addEventListener('pointerdown', onDown);
  cv.addEventListener('pointermove', onMove);
  cv.addEventListener('pointerup', onUp);
  cv.addEventListener('pointercancel', () => { drag = null; requestDraw(); });
  resetBtn.addEventListener('click', reset);

  const ro = new ResizeObserver(() => { closePromo(); layout(); });
  ro.observe(root);
  refreshLegal(); updatePanel(); layout();

  return {
    destroy() {
      destroyed = true; clearTimers(); ro.disconnect(); if (raf) cancelAnimationFrame(raf);
      cv.removeEventListener('pointerdown', onDown); cv.removeEventListener('pointermove', onMove); cv.removeEventListener('pointerup', onUp);
      wrap.remove();
    },
  };
}
