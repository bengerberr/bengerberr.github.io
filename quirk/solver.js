/* Quirk solver: reads a stored puzzle, and finds the next step the way a person would.
   Used for hints, the replay after each puzzle, grading how hard a puzzle is, and making sure none of them need a guess. */
var QS = (function () {
  /* The quirks: how many rows and columns apart two creatures can never be. */
  var QUIRK = { a: [1, 1], b: [1, 2], c: [2, 2], d: [1, 3], e: [2, 3], f: [3, 3], g: [1, 4], h: [2, 4] };
  var NAME = { a: 'touching at the corners', b: 'one across and two along', c: 'two apart diagonally', d: 'one across and three along',
    e: 'two across and three along', f: 'three apart diagonally', g: 'one across and four along', h: 'two across and four along' };
  var ABC = '', i;
  for (i = 35; ABC.length < 90 && i < 127; i++) if ('\\`"\'<&$'.indexOf(String.fromCharCode(i)) < 0) ABC += String.fromCharCode(i);

  /* Line format: size, how many quirks are true, the pictures, a comma, the given squares, a comma, the areas two squares to a letter. */
  function write(p) {
    var s = p.n + '' + p.k + p.pool.join('') + ',' + p.giv.map(function (c) { return ABC[c]; }).join('') + ',', b = p.n + 1;
    for (var i = 0; i < p.reg.length; i += 2) s += ABC[(p.reg[i] + 1) * b + (i + 1 < p.reg.length ? p.reg[i + 1] + 1 : 0)];
    return s;
  }
  function read(line, turn) {
    var n = +line[0], a = line.indexOf(','), b = line.length - Math.ceil(n * n / 2) - 1, base = n + 1, reg = [], i;      // the areas are always the same length, so count back from the end
    for (i = b + 1; i < line.length; i++) { var v = ABC.indexOf(line[i]); reg.push(Math.floor(v / base) - 1, v % base - 1); }
    reg.length = n * n;
    var p = { n: n, k: +line[1], pool: line.slice(2, a).split(''), giv: line.slice(a + 1, b).split('').filter(String).map(function (c) { return ABC.indexOf(c); }), reg: reg };
    if (turn) {
      var spot = (typeof QR !== 'undefined' ? QR : require('./rules.js')).spot, t = [];
      for (i = 0; i < n * n; i++) t[spot(i, n, turn)] = reg[i];
      p.reg = t; p.giv = p.giv.map(function (c) { return spot(c, n, turn); });
    }
    return ready(p);
  }
  function ready(p) {
    var n = p.n, i, j, u = [];
    p.size = n * n; p.units = [];
    for (i = 0; i < 3 * n; i++) u.push([]);
    for (i = 0; i < p.size; i++) if (p.reg[i] >= 0) { u[p.reg[i]].push(i); u[n + Math.floor(i / n)].push(i); u[2 * n + i % n].push(i); }
    for (i = 0; i < 3 * n; i++) p.units.push({ t: i < n ? 'area' : i < 2 * n ? 'row' : 'column', i: i % n, cells: u[i] });
    p.ban = {};
    p.pool.forEach(function (q) { p.ban[q] = bans(n, q); });
    p.same = [];
    for (i = 0; i < p.size; i++) { p.same.push([]); for (j = 0; j < p.size; j++) if (i !== j && p.reg[j] >= 0 && (p.reg[i] === p.reg[j] || i % n === j % n || Math.floor(i / n) === Math.floor(j / n))) p.same[i].push(j); }
    return p;
  }
  var cache = {};
  function bans(n, q) {
    if (cache[n + q]) return cache[n + q];
    var out = [], a = QUIRK[q][0], b = QUIRK[q][1], seen;
    for (var i = 0; i < n * n; i++) {
      var r = Math.floor(i / n), c = i % n, l = []; seen = {};
      [[a, b], [b, a]].forEach(function (d) { [1, -1].forEach(function (s) { [1, -1].forEach(function (t) {
        var y = r + s * d[0], x = c + t * d[1], z = y * n + x;
        if (y >= 0 && y < n && x >= 0 && x < n && !seen[z]) { seen[z] = 1; l.push(z); }
      }); }); });
      out.push(l);
    }
    return (cache[n + q] = out);
  }

  /* st = { m: per square 0 blank, 1 crossed, 2 creature; out: { quirk: true } for pictures ruled out } */
  function blank(p) { var m = []; for (var i = 0; i < p.size; i++) m.push(p.giv.indexOf(i) >= 0 ? 2 : 0); return { m: m, out: {} }; }
  function live(p, st) { return p.pool.filter(function (q) { return !st.out[q]; }); }
  /* Which squares can still take a creature, given what's on the board and any quirks that are known for sure. */
  function look(p, st) {
    var open = [], put = [], L = live(p, st), known = L.length === p.k ? L : [], i;
    for (i = 0; i < p.size; i++) { open.push(p.reg[i] >= 0 && st.m[i] === 0); if (st.m[i] === 2) put.push(i); }
    put.forEach(function (c) {
      p.same[c].forEach(function (x) { open[x] = false; });
      known.forEach(function (q) { p.ban[q][c].forEach(function (x) { open[x] = false; }); });
    });
    return { open: open, put: put, live: L, known: known };
  }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function gap(n, a, b) { return plural(Math.abs(Math.floor(a / n) - Math.floor(b / n)), 'row') + ' and ' + plural(Math.abs(a % n - b % n), 'column'); }
  function pairs(n, k) { var o = [], i, j; if (k === 1) for (i = 0; i < n; i++) o.push([i]); else for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) o.push([i, j]); return o; }

  /* The simplest next step, or null if there isn't one. */
  function next(p, st) {
    var v = look(p, st), n = p.n, open = v.open, i, j, c, q, u, l;
    var need = p.units.filter(function (u) { return !u.cells.some(function (c) { return st.m[c] === 2; }); });
    need.forEach(function (u) { u.o = u.cells.filter(function (c) { return open[c]; }); });
    for (i = 0; i < need.length; i++) if (!need[i].o.length) return { t: 'dead', hi: need[i].cells, mk: [], say: 'This ' + need[i].t + ' has nowhere left to put a creature, so something on the board isn’t right.' };

    if (v.live.length > p.k) for (i = 0; i < v.put.length; i++) for (j = 0; j < i; j++) for (l = 0; l < v.live.length; l++) {
      q = v.live[l];
      if (p.ban[q][v.put[i]].indexOf(v.put[j]) >= 0) return { t: 'clash', w: 1.2, pic: q, hi: [v.put[j]], ng: [v.put[i]], ghost: p.ban[q][v.put[j]], mk: [], say: 'This quirk says nobody can sit on the marked squares, but someone is. So it’s a fake. Tap it to cross it out.' };
    }
    for (i = 0; i < need.length; i++) if ((u = need[i]).o.length === 1) return { t: 'put', w: u.t === 'area' ? 1 : 1.4, put: u.o[0], u: u.t, hi: u.cells, mk: [], say: 'Only one square in this ' + u.t + ' is still open, so a creature goes there.' };

    var s = lock(p, need, open, 1); if (s) return s;

    if (v.live.length > p.k) {
      for (l = 0; l < v.live.length; l++) {
        q = v.live[l]; var hit = {}; v.put.forEach(function (c) { p.ban[q][c].forEach(function (x) { hit[x] = 1; }); });
        for (i = 0; i < need.length; i++) if (need[i].o.every(function (c) { return hit[c]; }))
          return { t: 'starve', w: 4.5, pic: q, hi: need[i].o, mk: [], from: v.put.filter(function (c) { return need[i].o.some(function (x) { return p.ban[q][c].indexOf(x) >= 0; }); }), ghost: [].concat.apply([], v.put.map(function (c) { return p.ban[q][c]; })).filter(function (x) { return p.reg[x] >= 0; }), say: 'If this quirk were real, every open square in this ' + need[i].t + ' would be banned. So it’s a fake. Tap it to cross it out.' };
      }
      var by = {}; v.live.forEach(function (q) { var h = {}; v.put.forEach(function (c) { p.ban[q][c].forEach(function (x) { h[x] = 1; }); }); for (var x in h) by[x] = (by[x] || 0) + 1; });
      var all = []; for (c = 0; c < p.size; c++) if (open[c] && by[c] > v.live.length - p.k) all.push(c);
      if (all.length) return { t: 'common', w: 4.5, cross: all, hi: [], mk: all, say: (p.k === 1 ? 'Every quirk that’s left bans ' : 'Whichever quirks are real, at least one of them bans ') + (all.length === 1 ? 'the dotted square. Cross it out.' : 'the dotted squares. Cross them out.') };
    }
    for (c = 0; c < p.size; c++) if (open[c]) {
      var gone = {}; gone[c] = 1; p.same[c].forEach(function (x) { gone[x] = 1; }); v.known.forEach(function (q) { p.ban[q][c].forEach(function (x) { gone[x] = 1; }); });
      for (i = 0; i < need.length; i++) { u = need[i]; if (u.cells.indexOf(c) < 0 && u.o.every(function (x) { return gone[x]; }))
        return { t: 'kill', w: 4, cross: [c], hi: u.o, mk: [c], say: 'A creature on the dotted square would ban every outlined square, and that ' + u.t + ' would have nowhere to go. Cross it out.' }; }
    }
    return lock(p, need, open, 2);
  }
  /* One or two areas that can only use one or two rows (or the other way round) fill them, so nothing else can. */
  function lock(p, need, open, k) {
    var kinds = [['area', 'row'], ['area', 'column'], ['row', 'area'], ['column', 'area']];
    for (var x = 0; x < 4; x++) {
      var A = need.filter(function (u) { return u.t === kinds[x][0]; }), B = need.filter(function (u) { return u.t === kinds[x][1]; }), sets = pairs(A.length, k);
      for (var y = 0; y < sets.length; y++) {
        var cells = [].concat.apply([], sets[y].map(function (i) { return A[i].o; }));
        var hit = B.filter(function (b) { return b.o.some(function (c) { return cells.indexOf(c) >= 0; }); });
        if (hit.length !== k) continue;
        var rest = [].concat.apply([], hit.map(function (b) { return b.o; })).filter(function (c) { return cells.indexOf(c) < 0; });
        if (!rest.length) continue;
        var a = kinds[x][0], b = kinds[x][1], cut = rest.length === 1 ? 'Cross out the dotted square.' : 'Cross out the dotted squares.';
        return { t: 'lock' + k, w: k === 1 ? 2.5 : 6, cross: rest, hi: cells, mk: rest, say: k === 1
          ? 'This ' + a + '’s open squares are all in the same ' + b + ', so its creature uses up that ' + b + '. ' + cut
          : 'These two ' + a + 's’ open squares are all in the same two ' + b + 's, so they fill both. ' + cut };
      }
    }
    return null;
  }
  function apply(st, s) {
    if (s.put !== undefined) st.m[s.put] = 2;
    if (s.pic) st.out[s.pic] = true;
    (s.cross || []).forEach(function (c) { st.m[c] = 1; });
  }
  /* Every step from the start, and the answer. null if logic alone can't finish it. */
  function solve(p) {
    var st = blank(p), steps = [], s;
    for (;;) {
      var put = st.m.filter(function (x) { return x === 2; }).length;
      if (put === p.n && live(p, st).length === p.k) break;
      s = next(p, st); if (!s || s.t === 'dead' || steps.length > 200) return null;
      steps.push(s); apply(st, s);
    }
    var ans = []; st.m.forEach(function (x, i) { if (x === 2) ans.push(i); });
    return { steps: steps, answer: ans, quirks: live(p, st) };
  }
  /* Four shades so no two touching areas match. */
  function shades(p) {
    var n = p.n, near = [], t = [], i, c;
    for (i = 0; i < n; i++) near.push({});
    for (c = 0; c < p.size; c++) [c % n < n - 1 ? c + 1 : -1, c + n].forEach(function (d) { if (d >= 0 && d < p.size && p.reg[c] >= 0 && p.reg[d] >= 0 && p.reg[c] !== p.reg[d]) { near[p.reg[c]][p.reg[d]] = 1; near[p.reg[d]][p.reg[c]] = 1; } });
    (function go(i) { if (i === n) return true; for (var s = 0; s < 4; s++) { var v = (s + i) % 4, ok = true; for (var j in near[i]) if (+j < i && t[j] === v) ok = false; if (ok) { t[i] = v; if (go(i + 1)) return true; } } return false; })(0);
    return t;
  }
  return { QUIRK: QUIRK, NAME: NAME, ABC: ABC, write: write, read: read, ready: ready, bans: bans, blank: blank, live: live, look: look, next: next, apply: apply, solve: solve, shades: shades, gap: gap };
})();
if (typeof module !== 'undefined') module.exports = QS;
