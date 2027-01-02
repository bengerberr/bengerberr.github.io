/* Quirk: the game. rules.js decides which puzzle you get and what it's worth, solver.js knows how to solve it, bank.js holds the puzzles. */
(function () {
  'use strict';
  // The ladder script's link, from quirk/deployment.json. Everything except the ladder works without it.
  var API = window.QUIRK_API || 'https://script.google.com/macros/s/AKfycbxiGtY74cwiKU-3tP8FUvVB2sFThIimNwH15Rc9H3txsU-UpBcYxnoY80jv5uRMXk01kg/exec', CLIENT = '785421823351-h9g8s13h91ovmm5t4j2hkqhdt72g5s9t.apps.googleusercontent.com', LINK = 'https://bengerberr.github.io/quirk/';
  var $ = function (id) { return document.getElementById(id); };
  var LINES = window.QUIRK_BANK.split('\n');
  var FACE = '<svg class="face" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11.500" fill="#f5b921"/><circle cx="8.200" cy="11" r="2" fill="#2a1e00"/><circle cx="15.800" cy="11" r="2" fill="#2a1e00"/></svg>';
  var CROSS = '<path d="M3 3l10 10M13 3L3 13" fill="none" stroke-width="2.200" stroke-linecap="round"/></svg>', ROCK = '<svg class="rk" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18.500 5.500 9 11 5l7 2.500 3.500 8-2 4H4.500z" fill="#55555f"/><path d="M5.500 9 11 5l7 2.500-4.500 3.500L8 12z" fill="#74747f"/></svg>';
  var PODIUM = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="1" y="11" width="6.600" height="11" rx="1.500" fill="#74747f"/><rect x="8.700" y="3" width="6.600" height="19" rx="1.500" fill="#f5b921"/><rect x="16.400" y="14" width="6.600" height="8" rx="1.500" fill="#74747f"/></svg>';
  var SHADE = ['#1d1d21', '#34343b', '#4a4a54', '#28282d'];

  // ---------------------------------------------------------------- what this phone remembers
  function load(k, d) { try { return JSON.parse(localStorage.getItem('quirk:' + k)) || d; } catch (e) { return d; } }
  function keep(k, v) { try { localStorage.setItem('quirk:' + k, JSON.stringify(v)); } catch (e) { } }
  function rnd() { var a = new Uint8Array(8), s = ''; crypto.getRandomValues(a); a.forEach(function (b) { s += ('0' + b.toString(16)).slice(-2); }); return s; }
  var S = load('state', null) || { salt: rnd(), base: { r: QR.START, n: 0, w: 0, best: QR.START }, cur: null, day: null, days: {}, seen: {}, sound: true, session: '', me: null };
  var LOG = load('log', []);             // results since S.base: [what, hints, answer]
  function save() { keep('state', S); }
  function saveLog() { keep('log', LOG); }
  /* Where you're up to: the last thing the ladder agreed to, plus everything since. */
  function now() {
    var t = { r: S.base.r, n: S.base.n, w: S.base.w, best: S.base.best };
    LOG.forEach(function (x) { t.r = QR.rate(t.r, t.n, QR.pick(S.salt, t.n, t.r).id, x[0], x[1]); t.n++; if (x[0] === 'w') t.w++; t.best = Math.max(t.best, t.r); });
    return t;
  }
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function clock(s) { s = Math.floor(s); var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + ('0' + m).slice(-2) : m) + ':' + ('0' + s % 60).slice(-2); }
  function many(n, w, ws) { return n + ' ' + (n === 1 ? w : ws || w + 's'); }
  function th(n) { var t = n % 100; return n + (t > 10 && t < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'); }
  function comma(n) { return String(n).replace(/\B(?=(\d{3})+$)/g, ','); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function button(cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; b.onclick = function () { snd('tap'); fn(); }; return b; }
  var toastT; function toast(t) { $('toast').textContent = t; clearTimeout(toastT); toastT = setTimeout(function () { $('toast').textContent = ''; }, 3200); }

  // ---------------------------------------------------------------- soft clicks and chimes
  var ac = null;
  function wake() { if (!S.sound) return; try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume(); } catch (e) { } }
  addEventListener('pointerdown', wake, true); addEventListener('touchend', wake, true);
  function note(f, at, len, vol, type) {
    var t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type || 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + len + .02);
  }
  var TUNE = { tap: [[420, 0, .05, .05, 'triangle']], cross: [[300, 0, .05, .07, 'triangle']], clear: [[240, 0, .05, .05, 'triangle']], put: [[523, 0, .16, .11], [1046, 0, .1, .03]], rule: [[392, 0, .09, .07, 'triangle'], [294, .06, .12, .06, 'triangle']],
    hint: [[659, 0, .2, .06], [880, .09, .3, .06]], wrong: [[233, 0, .25, .09], [185, .13, .4, .09]], win: [[523, 0, .35, .09], [659, .1, .35, .09], [784, .2, .4, .09], [1046, .32, .8, .1]], rank: [[659, .5, .4, .08], [784, .62, .4, .08], [988, .74, .5, .08], [1318, .88, 1.1, .1]] };
  function snd(k) { if (S.sound && ac && ac.state === 'running') TUNE[k].forEach(function (x) { note.apply(null, x); }); }

  // ---------------------------------------------------------------- getting around
  var here = 'home';
  function show(id) { ['home', 'play', 'ladder', 'more'].forEach(function (s) { $(s).hidden = s !== id; }); here = id; if (id !== 'play') tickStop(); }
  function sheet(build) { var s = $('sheet'); s.textContent = ''; build(s); $('ov').hidden = false; s.scrollTop = 0; var b = s.querySelector('.go'); if (b) b.focus({ preventScroll: true }); }
  function shut() { $('ov').hidden = true; }
  function topBar(title, back) { var t = el('div', 'top'), x = $('back').cloneNode(true); x.removeAttribute('id'); x.onclick = function () { snd('tap'); back(); }; t.appendChild(x); t.appendChild(el('b', '', title)); return t; }

  function logo() { return '<svg viewBox="0 0 268 92" role="img" aria-label="Quirk"><g fill="#f5b921"><circle cx="42" cy="44" r="40"/><path d="M58 62l20 22" stroke="#f5b921" stroke-width="13" stroke-linecap="round"/></g><g fill="#2a1e00"><circle class="eye" cx="29" cy="40" r="7"/><circle class="eye" cx="55" cy="40" r="7"/></g><text x="94" y="71" font-family="ui-rounded, SF Pro Rounded, -apple-system, system-ui, Nunito, sans-serif" font-weight="800" font-size="76" letter-spacing="-2" fill="#f2f2f4" textLength="172" lengthAdjust="spacingAndGlyphs">uirk</text></svg>'; }
  function streak() { var d = new Date(), n = 0, k; if (!S.days[today()]) d.setDate(d.getDate() - 1); for (;;) { k = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); if (!S.days[k]) return n; n++; d.setDate(d.getDate() - 1); } }
  function home() {
    var h = $('home'), t = now(), rk = QR.rank(t.r), d = today(), done = S.days[d]; h.textContent = '';
    var l = el('div', 'logo'); l.innerHTML = logo(); h.appendChild(l);
    var c = button('rank', '', board); c.setAttribute('aria-label', rk.name + ', rating ' + t.r + '. Open the ladder');
    var a = el('div', 'a'); a.appendChild(el('span', '', rk.name)); a.appendChild(el('span', 'num', comma(t.r))); c.appendChild(a);
    var bar = el('div', 'bar'), i = el('i'); i.style.width = Math.round(rk.part * 100) + '%'; bar.appendChild(i); c.appendChild(bar);
    var b = el('div', 'b'); b.appendChild(el('span', '', rk.to ? comma(rk.to - t.r) + ' to ' + rk.next : 'Top rank')); b.appendChild(el('span', '', S.me && S.me.pos ? th(S.me.pos) + ' of ' + comma(S.me.of) + ' on the ladder' : t.n ? many(t.w, 'puzzle') + ' solved' : 'Ladder')); c.appendChild(b); h.appendChild(c);
    var going = S.cur && S.cur.n === t.n && S.cur.u.length;
    if (!S.seen.lesson && !t.n) { h.appendChild(button('btn go', 'Show me how to play', lesson)); var k = button('btn quiet', 'I already know how', function () { S.seen.lesson = 1; save(); play(); }); k.style.marginBottom = '10px'; h.appendChild(k); }
    else h.appendChild(button('btn go', going ? 'Carry on' : 'Play', play));
    var y = button('daily', '', daily), part = S.day && S.day.date === d && S.day.u.length ? 'Paused at ' + clock(S.day.secs) : 'Everyone gets the same one', s = el('span'); y.innerHTML = FACE;
    s.appendChild(el('b', '', 'Daily No. ' + QR.dayNumber(d))); s.appendChild(el('small', '', done ? 'Solved in ' + clock(done[2]) + (streak() > 1 ? ' · ' + streak() + ' days in a row' : '') : part)); y.appendChild(s); h.appendChild(y);
    if (!S.session) { var j = button('daily join', '', signIn), q = el('span'); j.innerHTML = PODIUM; q.appendChild(el('b', '', 'Join the ladder')); q.appendChild(el('small', '', 'Sign in to see where you rank')); j.appendChild(q); h.appendChild(j); }
    var r = el('div', 'row'); r.appendChild(button('btn', 'Ladder', board)); r.appendChild(button('btn', 'More', more)); h.appendChild(r);
    show('home');
  }

  // ---------------------------------------------------------------- the board
  var G = null;        // what's on screen: { kind, p, sol, st (the saved marks), ... }
  function puzzle(id, turn) { var p = QS.read(LINES[id], turn); p.shade = QS.shades(p); return p; }
  function fresh(p, more) { var b = QS.blank(p), o = { m: b.m.join(''), out: '', u: [], hints: 0 }; for (var k in more) o[k] = more[k]; return o; }
  function marks(s) { var out = {}; s.out.split('').forEach(function (q) { out[q] = true; }); return { m: s.m.split('').map(Number), out: out }; }
  /* A quirk drawn as a little game board: a creature in the middle, and a cross on every square where another can't sit. */
  function picture(q) {
    var d = QS.QUIRK[q], far = Math.max(2, d[1]), n = far * 2 + 1, u = 100 / n, s = '<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#3c3c44"/>', g = '', x, y;
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) { var a = Math.abs(x - far), b = Math.abs(y - far), X = x * u, Y = y * u, k = u * .27, cx = X + u / 2, cy = Y + u / 2;
      if (Math.min(a, b) === d[0] && Math.max(a, b) === d[1]) s += '<rect x="' + X + '" y="' + Y + '" width="' + u + '" height="' + u + '" fill="#151518"/><path d="M' + (cx - k) + ' ' + (cy - k) + 'l' + 2 * k + ' ' + 2 * k + 'm0 -' + 2 * k + 'l-' + 2 * k + ' ' + 2 * k + '" stroke="#fff" stroke-width="' + Math.max(2, u * .13) + '" stroke-linecap="round"/>'; }
    for (x = 1; x < n; x++) g += 'M' + x * u + ' 0V100M0 ' + x * u + 'H100';
    var r = u * .41, e = r * .17; return s + '<path d="' + g + '" stroke="#64646e" stroke-width=".9" fill="none"/><circle cx="50" cy="50" r="' + r + '" fill="#f5b921"/><circle cx="' + (50 - r * .33) + '" cy="' + (50 - r * .08) + '" r="' + e + '" fill="#2a1e00"/><circle cx="' + (50 + r * .33) + '" cy="' + (50 - r * .08) + '" r="' + e + '" fill="#2a1e00"/></svg>';
  }
  function lines(p) {
    var n = p.n, thin = '', thick = '';
    function edge(a, b, d) { if (p.reg[a] !== p.reg[b]) thick += d; else if (p.reg[a] >= 0) thin += d; }
    for (var i = 0; i < p.size; i++) { var y = Math.floor(i / n), x = i % n; if (x) edge(i, i - 1, 'M' + x + ' ' + y + 'v1'); if (y) edge(i, i - n, 'M' + x + ' ' + y + 'h1'); }
    return '<svg class="ln" viewBox="0 0 ' + n + ' ' + n + '" preserveAspectRatio="none" aria-hidden="true"><path d="' + thin + '" stroke="#55555f" stroke-width="1"/><path d="' + thick + '" stroke="#a9a9b4" stroke-width="3" stroke-linecap="square"/></svg>';
  }
  function build() {
    var p = G.p, n = p.n, bd = $('bd'), qs = $('qs'); bd.textContent = ''; qs.textContent = ''; bd.className = '';
    bd.style.gridTemplateColumns = 'repeat(' + n + ', 1fr)'; G.cells = []; G.pics = {}; G.was = [];
    for (var i = 0; i < p.size; i++) (function (i) {
      var b = el('button'), r = p.reg[i]; b.type = 'button'; b.style.background = r < 0 ? '#0c0c0e' : SHADE[p.shade[r]];
      b.onclick = function () { if (Date.now() - tapped > 400) tap(i); }; if (r < 0) b.innerHTML = ROCK; bd.appendChild(b); G.cells.push(b);
    })(i);
    bd.insertAdjacentHTML('beforeend', lines(p));
    p.pool.forEach(function (q) { var b = el('button', 'qk'); b.type = 'button'; b.innerHTML = picture(q); b.onclick = function () { rule(q); }; qs.appendChild(b); G.pics[q] = b; });
    $('lab').textContent = p.k === 1 ? 'The secret quirk is one of these. Tap to rule one out.' : 'Two of these quirks are true. Tap to rule one out.';
    fit();
  }
  function fit() {
    if (!G || here !== 'play') return; var w = $('wrap'), q = $('qs'), W = w.clientWidth, n = G.p.pool.length, room = w.clientHeight + q.offsetHeight, each = (W - 6 * (n - 1)) / n;
    each = Math.floor(Math.min(each, Math.max(room - W, 64))); q.style.setProperty('--pic', each + 'px');
    var s = Math.floor(Math.min(W, room - each)), bd = $('bd'); if (s > 0) { bd.style.width = bd.style.height = s + 'px'; $('paused').style.width = s + 'px'; }
  }
  if (window.ResizeObserver) new ResizeObserver(fit).observe($('wrap')); addEventListener('resize', function () { setTimeout(fit, 60); });
  /* ring: { hi, mk, pic } from a hint */
  function draw(ring) {
    var p = G.p, st = marks(G.st), v = QS.look(p, st), n = p.n, bad = {}; ring = ring || {};
    v.put.forEach(function (a) { v.put.forEach(function (b) { if (a < b && p.same[a].indexOf(b) >= 0) bad[a] = bad[b] = 1; }); });
    for (var i = 0; i < p.size; i++) {
      if (p.reg[i] < 0) { G.cells[i].setAttribute('aria-label', 'Row ' + (Math.floor(i / n) + 1) + ' column ' + (i % n + 1) + ', rock'); continue; }
      var m = st.m[i], how = m === 2 ? 2 : m === 1 ? 1 : v.open[i] ? 0 : 3, b = G.cells[i];
      if (G.was[i] !== how) { b.innerHTML = how === 2 ? FACE : how ? '<svg class="cr' + (how === 3 ? ' au' : '') + '" viewBox="0 0 16 16" aria-hidden="true">' + CROSS : ''; if (how === 2 && G.was[i] !== undefined) b.firstChild.classList.add('pop'); G.was[i] = how; }
      var hi = ring.hi && ring.hi.indexOf(i) >= 0, mk = ring.mk && ring.mk.indexOf(i) >= 0;
      b.className = mk ? 'mk' : hi ? 'hi' : bad[i] ? 'ng' : '';
      b.setAttribute('aria-label', 'Row ' + (Math.floor(i / n) + 1) + ' column ' + (i % n + 1) + ', area ' + (p.reg[i] + 1) + (how === 2 ? ', creature' : how ? ', crossed out' : ', open') + (hi ? ', outlined' : mk ? ', dotted' : ''));
    }
    p.pool.forEach(function (q) { var o = st.out[q], yes = !o && v.live.length === p.k, b = G.pics[q]; b.className = 'qk' + (o ? ' no' : '') + (ring.pic === q ? ' hi' : yes ? ' yes' : ''); b.setAttribute('aria-pressed', !!o); b.setAttribute('aria-label', 'Quirk: never ' + QS.NAME[q] + (o ? ', ruled out' : yes ? ', true' : '')); });
    return v;
  }
  function say(t, bad) { var m = $('ms'); m.textContent = t; m.className = bad ? 'bad' : ''; m.style.fontSize = ''; for (var f = 14.5; f > 12 && m.scrollHeight > m.clientHeight + 1; f -= .5) m.style.fontSize = f + 'px'; }
  function keepIt() { save(); }

  // ---------------------------------------------------------------- playing
  function setActs(list) { var a = $('acts'); a.textContent = ''; list.forEach(function (x) { a.appendChild(button('btn' + (x[2] ? ' go' : ''), x[0], x[1])); }); }
  function start(o) { shut(); G = o; show('play'); $('ttl').textContent = o.title; $('side').textContent = o.side || ''; $('paused').hidden = true; $('bd').style.visibility = ''; build(); }
  var PLAYING = [['Undo', undo], ['Hint', hint], ['Lock it in', lock, 1]], ENDLESS = [PLAYING[0], PLAYING[1], ['Skip', skip], PLAYING[2]];
  function hello(p) {
    var odd = p.pool.filter(function (q) { return 'abcd'.indexOf(q) < 0; }).length, t = '';
    function first(k, s) { if (!t && !S.seen[k]) { S.seen[k] = 1; t = s; } }
    if (p.k === 2) first('two', 'New: this time two of the pictures are true. Rule out the others, and both of the ones left count.');
    if (p.reg.indexOf(-1) >= 0) first('rocks', 'New: rocks. Nothing can sit on a rock, and it isn’t part of any area.');
    if (p.n === 8) first('big', 'New: a bigger board. There are 8 creatures to place.');
    if (odd) first('odd', 'New: some stranger quirks are turning up. They work the same way, just further apart.');
    return t || (now().n < 3 ? 'Put one creature in every row, column and area. Tap once for a cross, twice for a creature, or swipe to cross out a few at once.' : many(p.n, 'creature') + ' to place. Tap once for a cross, twice for a creature, or swipe for a few crosses.');
  }
  function play() {
    var t = now(), g = QR.pick(S.salt, t.n, t.r), p = puzzle(g.id, g.turn), c = S.cur;
    if (!c || c.n !== t.n || c.id !== g.id || c.turn !== g.turn || c.m.length !== p.size) c = S.cur = fresh(p, { n: t.n, id: g.id, turn: g.turn });
    start({ kind: 'endless', p: p, st: c, sol: QS.solve(p), title: 'Puzzle ' + comma(t.n + 1), side: QR.rank(t.r).name + ' ' + comma(t.r) }); setActs(ENDLESS); draw(); say(!S.seen.swipe && (t.n || c.u.length) ? 'New: swipe across squares to cross out a few at once. Swipe along your crosses to clear them.' : c.u.length ? 'Right where you left it.' : hello(p)); S.seen.swipe = 1; save();
  }
  function daily() {
    var d = today(), g = QR.daily(d), p = puzzle(g.id, g.turn);
    if (S.days[d]) return dayDone(d);
    if (!S.day || S.day.date !== d) S.day = fresh(p, { date: d, secs: 0, misses: 0 });
    start({ kind: 'daily', p: p, st: S.day, sol: QS.solve(p), title: 'Daily No. ' + g.number }); setActs(PLAYING); draw(); say(S.day.u.length ? 'Right where you left it. The clock’s going again.' : hello(p) + ' The clock’s going.'); save(); tickStart();
  }
  var TK = null, lastTick = 0, lastSave = 0;
  function tickStart() { tickStop(); lastTick = Date.now(); TK = setInterval(tick, 250); tick(); }
  function tickStop() { if (TK) { tick(); clearInterval(TK); TK = null; save(); } }
  /* Inside Gerber's Games the page stays open behind the hub, so check whether its frame can be seen. */
  function away() { if (document.hidden || innerWidth === 0) return true; try { var f = window.frameElement, c = f && f.ownerDocument.defaultView.getComputedStyle(f); return !!c && (c.visibility === 'hidden' || c.display === 'none'); } catch (e) { return false; } }
  function tick() {
    var t = Date.now(), d = t - lastTick; lastTick = t; if (!G || G.kind !== 'daily' || G.paused) return;
    if (away() || d > 3000) return pause();
    G.st.secs += d / 1000; $('side').textContent = clock(G.st.secs); if (t - lastSave > 3000) { lastSave = t; save(); }
  }
  function pause() { if (!G || G.kind !== 'daily' || G.paused || G.over) return; G.paused = true; $('paused').hidden = false; $('paused').style.height = $('bd').style.height; $('bd').style.visibility = 'hidden'; save(); }
  $('paused').onclick = function () { snd('tap'); G.paused = false; lastTick = Date.now(); $('paused').hidden = true; $('bd').style.visibility = ''; };
  document.addEventListener('visibilitychange', function () { if (document.hidden) { pause(); save(); } else { sync(); if (here === 'home') home(); } });

  function playing() { return G && !G.over && !G.paused && (G.kind === 'endless' || G.kind === 'daily'); }
  function push(u) { G.st.u.push(u); if (G.st.u.length > 300) G.st.u.shift(); G.asked = null; }
  function set(i, v) { G.st.m = G.st.m.slice(0, i) + v + G.st.m.slice(i + 1); }
  function tap(i) {
    if (G.kind === 'lesson') return lessonTap(i);
    if (!playing() || G.p.reg[i] < 0) return;
    if (G.p.giv.indexOf(i) >= 0) return say('That one was there from the start, so it’s always right.');
    var was = +G.st.m[i], v = (was + 1) % 3; push([i, was]); set(i, v); snd(['clear', 'cross', 'put'][v]);
    var put = draw().put.length; say(put === G.p.n ? 'All ' + put + ' placed. Sure? Lock it in.' : put > G.p.n ? 'That’s ' + put + ' creatures. There should only be ' + G.p.n + '.' : put + ' of ' + G.p.n + ' placed.'); keepIt();
  }
  function rule(q) {
    if (G.kind === 'lesson') return lessonRule(q);
    if (!playing()) return;
    var o = G.st.out, out = o.indexOf(q) >= 0; push([q]); G.st.out = out ? o.replace(q, '') : o + q; snd('rule');
    var n = draw().live.length, k = G.p.k; say(n < k ? (k === 1 ? 'You’ve ruled them all out, but one has to be true.' : 'Two of them have to be true. Tap one to bring it back.') : n === k ? (k === 1 ? 'One picture left, so that’s the quirk. The squares it bans are crossed out for you.' : 'Two left, so they’re both true. The squares they ban are crossed out for you.') : out ? 'Back in. ' + n + ' pictures left.' : 'Ruled out. ' + n + ' pictures left.'); keepIt();
  }
  /* Swiping: drag across squares to cross them all out, or start on your own crosses to clear them. Creatures, rocks and
     squares that are already crossed out for you are left alone, and one Undo takes back the whole swipe. */
  // Fingers and mice are read here, from press to release. The squares' own onclick is only for keyboards and screen readers.
  var sw = null, tapped = 0;
  function under(x, y) {
    var b = $('bd').getBoundingClientRect(), n = G.p.n, size = (b.width - 6) / n, c = (x - b.left - 3) / size, r = (y - b.top - 3) / size;
    if (c < 0 || r < 0 || c >= n || r >= n) return -1;
    if (Math.abs(c % 1 - .5) > .3 && Math.abs(r % 1 - .5) > .3) return -1;      // clipping a corner on a diagonal doesn't count
    return Math.floor(r) * n + Math.floor(c);
  }
  function over(i) {
    if (i < 0 || sw.seen[i]) return; sw.seen[i] = 1; var m = +G.st.m[i];
    if (G.p.reg[i] < 0 || m === 2 || (m === 0 && !QS.look(G.p, marks(G.st)).open[i])) return;
    if (m === 0 && sw.to === null) sw.to = 1;
    if (sw.to === null) { sw.wait.push(i); if (sw.wait.length > 1) { sw.to = 0; sw.wait.forEach(mark); } return; }      // two of your crosses in a row means you're clearing
    if (m !== sw.to) mark(i);
    function mark(k) { sw.did.push([k, +G.st.m[k]]); set(k, sw.to); snd(sw.to ? 'cross' : 'clear'); }
  }
  $('bd').addEventListener('pointerdown', function (e) {
    if (sw || !G || e.button > 0) return; var b = e.target.closest('button'), i = b ? G.cells.indexOf(b) : -1; if (i < 0) return;
    sw = { id: e.pointerId, at: i, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, on: false, seen: {}, wait: [], did: [], to: null };
  });
  addEventListener('pointermove', function (e) {
    if (!sw || e.pointerId !== sw.id) return;
    var size = $('bd').clientWidth / G.p.n, x = e.clientX, y = e.clientY, k;
    if (!sw.on) { if (Math.hypot(x - sw.x0, y - sw.y0) < Math.max(10, size * .4)) return; sw.on = true; }      // a wobbly tap is still a tap
    if (!playing()) return;
    var had = sw.did.length, steps = Math.max(1, Math.ceil(Math.hypot(x - sw.x, y - sw.y) / (size / 5)));      // fast swipes skip ahead, so fill in the gaps
    for (k = had || sw.any ? 1 : 0; k <= steps; k++) over(under(sw.x + (x - sw.x) * k / steps, sw.y + (y - sw.y) * k / steps));
    sw.any = true; sw.x = x; sw.y = y; if (sw.did.length !== had) draw();
  });
  function swipeEnd(e) {
    if (!sw || e.pointerId !== sw.id) return; var d = sw.did, to = sw.to, on = sw.on, i = sw.at; sw = null; tapped = Date.now();
    if (!on) { if (e.type === 'pointerup') tap(i); return; }
    if (!d.length || !playing()) return;
    push({ s: d }); draw(); say((to ? 'Crossed out ' : 'Cleared ') + many(d.length, to ? 'square' : 'cross', to ? 'squares' : 'crosses') + '.'); keepIt();
  }
  addEventListener('pointerup', swipeEnd); addEventListener('pointercancel', swipeEnd);
  function undo() { if (!playing()) return; var u = G.st.u.pop(); G.asked = null; if (!u) return say('Nothing to undo.'); if (u.s) u.s.forEach(function (x) { set(x[0], x[1]); }); else if (u.length === 1) G.st.out = G.st.out.indexOf(u[0]) >= 0 ? G.st.out.replace(u[0], '') : G.st.out + u[0]; else set(u[0], u[1]); draw(); say('Undone.'); keepIt(); }
  function hint() {
    if (!playing()) return; if (G.asked) { draw(G.asked); return say(G.asked.say); }
    var st = marks(G.st), a = G.sol.answer, h, bad = [];
    st.m.forEach(function (x, i) { if (x === 2 && a.indexOf(i) < 0) bad.push(i); });
    var lost = a.filter(function (i) { return st.m[i] === 1; }), q = G.sol.quirks.filter(function (q) { return st.out[q]; })[0];
    if (bad.length) h = { hi: [bad[bad.length - 1]], say: 'This creature is in the wrong spot.' };
    else if (q) h = { pic: q, say: 'You’ve ruled out a picture that’s actually true. Tap it to bring it back.' };
    else if (lost.length) h = { hi: [lost[0]], say: 'You’ve crossed out a square that a creature needs.' };
    else h = QS.next(G.p, st);
    if (!h) return say('Everything’s placed. Lock it in.');
    G.asked = h; G.st.hints++; snd('hint'); draw(h); say(h.say); keepIt();
  }
  function lock() {
    if (!playing()) return; var st = marks(G.st), put = []; st.m.forEach(function (x, i) { if (x === 2) put.push(i); });
    if (put.length !== G.p.n) return say('Place ' + G.p.n + ' creatures first. You’ve got ' + put.length + '.', true);
    var off = put.filter(function (i) { return G.sol.answer.indexOf(i) < 0; }).length;
    if (off && G.kind === 'daily') { G.st.misses++; G.asked = null; snd('wrong'); save(); return say('Not quite. ' + many(off, 'creature is', 'creatures are') + ' in the wrong spot. That’s ' + many(G.st.misses, 'miss', 'misses') + ', so keep going.', true); }
    if (G.kind === 'daily') return winDay();
    finish(off ? 'l' : 'w', off);
  }
  function quirkLine(pre) { return pre + G.sol.quirks.map(function (q) { return QS.NAME[q]; }).join(', or ') + '.'; }
  function cheer() { G.pics && G.sol.quirks.forEach(function (q) { G.pics[q].className = 'qk yes'; }); G.sol.answer.forEach(function (c, i) { var f = G.cells[c].firstChild; if (f && f.style) f.style.animationDelay = i * 60 + 'ms'; }); $('bd').className = 'yay'; }

  /* An endless puzzle is over: work out the new rating, save it, and tell the ladder. */
  function finish(what, off) {
    var a = now(), ra = QR.rank(a.r), st = G.st; LOG.push([what, st.hints, what === 'w' ? G.sol.answer.join('.') : '']); saveLog(); S.cur = null; save(); G.over = true;
    var b = now(), rb = QR.rank(b.r), up = rb.i > ra.i;
    if (what === 's') { sync(); play(); if ($('ms').textContent.indexOf('New') !== 0) say('Skipped. That’s ' + many(a.r - b.r, 'point') + ' off. Here’s the next one.'); return; }
    if (what === 'w') { cheer(); snd('win'); if (up) snd('rank'); } else snd('wrong');
    say(what === 'w' ? 'Solved!' : 'That’s not it.'); var me = G; setTimeout(function () {
      if (G !== me || here !== 'play') return;
      sheet(function (s) {
        s.appendChild(el('h2', '', what === 'w' ? up ? 'You’re ' + rb.name + ' now!' : ['Solved!', 'Cracked it!', 'Got them all!', 'Nailed it!'][b.n % 4] : 'Not this time'));
        s.appendChild(el('p', 'soft', (what === 'l' ? many(off, 'creature was', 'creatures were') + ' in the wrong spot. ' : '') + quirkLine('Their quirk: never ')));
        var c = el('div', 'score'), n = el('span', 'num', comma(b.r)), d = b.r - a.r; c.appendChild(n); c.appendChild(el('span', d > 0 ? 'up' : 'down', (d > 0 ? '+' : '−') + Math.abs(d))); if (st.hints && what === 'w') c.appendChild(el('span', 'soft', 'after ' + many(st.hints, 'hint'))); s.appendChild(c);
        var bar = el('div', 'bar'), i = el('i'); i.style.width = (up ? 0 : ra.part * 100) + '%'; bar.appendChild(i); s.appendChild(bar); setTimeout(function () { i.style.width = rb.part * 100 + '%'; }, 120);
        var w = el('p', 'soft', rb.name + (rb.to ? ', ' + comma(rb.to - b.r) + ' to ' + rb.next : '')); w.id = 'where'; s.appendChild(w); count(n, a.r, b.r);
        var guest = !S.session && what === 'w', ask1 = guest && (up || !S.seen.join), rep = button('btn', what === 'w' ? 'Watch the replay' : 'Show me why', replay);
        if (ask1) {
          S.seen.join = 1; save(); var inv = el('p', 'invite', 'Want to go on the ladder? Sign in and this puzzle counts.'); s.appendChild(inv); s.appendChild(button('btn go', 'Join the ladder', signIn));
          ask({ 'do': 'boards', date: today() }).then(function (x) { if (inv.isConnected) inv.textContent = x.of ? 'You’d be ' + th(x.top.filter(function (y) { return y[1] > b.r; }).length + 1) + ' of ' + comma(x.of + 1) + ' on the ladder. Sign in to claim your spot.' : 'Nobody’s on the ladder yet. Sign in and you’ll be first.'; }).catch(function () { });
          var two = el('div', 'row'); two.appendChild(rep); two.appendChild(button('btn', 'Next puzzle', play)); s.appendChild(two);
        } else { s.appendChild(button('btn go', 'Next puzzle', play)); if (guest) { var row = el('div', 'row'); row.appendChild(rep); row.appendChild(button('btn', 'Join the ladder', signIn)); s.appendChild(row); } else s.appendChild(rep); }
        s.appendChild(button('btn quiet', 'Home', function () { shut(); home(); }));
      });
      sync();
    }, what === 'w' ? 1150 : 500);
  }
  function count(e, from, to) { var t0 = Date.now(); if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; (function f() { var k = Math.min(1, (Date.now() - t0) / 700); e.textContent = comma(Math.round(from + (to - from) * k)); if (k < 1) requestAnimationFrame(f); })(); }
  function skip() {
    if (!playing()) return; var t = now(), lose = t.r - QR.rate(t.r, t.n, S.cur.id, 's', 0);
    sheet(function (s) { s.appendChild(el('h2', '', 'Skip this puzzle?')); s.appendChild(el('p', 'soft', 'It costs ' + many(lose, 'point') + '. Or leave it and come back later, it’ll wait for you.')); s.appendChild(button('btn go', 'Keep playing', shut)); s.appendChild(button('btn', 'Skip it', function () { finish('s'); })); });
  }
  $('back').onclick = function () { snd('tap'); leave(); };
  function leave() { if (G && G.kind === 'replay') return G.after(); if (G && G.kind === 'daily') pause(); home(); }

  // ---------------------------------------------------------------- the daily
  function winDay() {
    tick(); G.over = true; clearInterval(TK); TK = null; var d = G.st; S.days[d.date] = [d.misses, d.hints, Math.max(1, Math.round(d.secs))];
    Object.keys(S.days).sort().reverse().slice(400).forEach(function (k) { delete S.days[k]; });
    S.send = { date: d.date, answer: G.sol.answer.join('.') }; S.day = null; save(); cheer(); snd('win'); say('Solved!'); var me = G; setTimeout(function () { if (G === me && here === 'play') dayDone(d.date); }, 1150);
  }
  function dayDone(date) {
    var x = S.days[date], g = QR.daily(date), info = el('p', 'soft', '');
    sheet(function (s) {
      s.appendChild(el('h2', '', 'Daily No. ' + g.number + ' done')); var f = el('div', 'facts');
      [[clock(x[2]), 'time'], [x[0], x[0] === 1 ? 'miss' : 'misses'], [x[1], x[1] === 1 ? 'hint' : 'hints'], [streak(), streak() === 1 ? 'day' : 'days in a row']].forEach(function (y) { var e = el('div'); e.appendChild(el('b', 'num', y[0])); e.appendChild(document.createTextNode(y[1])); f.appendChild(e); });
      s.appendChild(f); info.style.marginTop = '14px'; info.style.minHeight = '46px'; s.appendChild(info);
      s.appendChild(button('btn go', 'Play more puzzles', play)); var r = el('div', 'row'); r.appendChild(button('btn', 'Watch the replay', function () { var p = puzzle(g.id, g.turn); G = { p: p, sol: QS.solve(p) }; replay(function () { home(); dayDone(date); }); }));
      r.appendChild(button('btn', 'Share', function () { share('Quirk daily No. ' + g.number + '\nSolved in ' + clock(x[2]) + (x[0] ? ', ' + many(x[0], 'miss', 'misses') : ', no misses') + (x[1] ? ', ' + many(x[1], 'hint') : ', no hints')); })); s.appendChild(r);
      if (!S.session) s.appendChild(button('btn', 'Sign in to go on the board', signIn)); s.appendChild(button('btn quiet', 'Home', function () { shut(); home(); }));
    });
    info.textContent = 'Seeing how everyone else went…';
    function crowd(y, sent) {
      if (!y || y.date !== date) { info.textContent = ''; return; }
      if (!y.of) { info.textContent = S.session ? '' : 'Nobody’s on today’s board yet.'; return; }
      if (y.of === 1 && y.pos) { info.textContent = 'You’re the first one on today’s board.'; return; }
      info.textContent = (y.pos ? 'You’re ' + th(y.pos) + ' of ' + y.of + ' so far. ' : many(y.of, 'person is', 'people are') + ' on today’s board. ') + 'The middle time is ' + clock(y.mid) + '. ' + (y.clean ? many(y.clean, 'person', 'people') + ' did it with no misses or hints.' : 'Nobody’s done it without a miss or a hint yet.');
    }
    sendDay().then(function (r) { return r || ask({ 'do': 'boards', session: S.session, date: date }); }).then(function (r) { crowd(r.day); }).catch(function (e) { info.textContent = S.session && S.send ? 'No signal right now. Your result will go on the board when you’re back online.' : 'Can’t see how everyone else went right now.'; });
  }
  function share(t) {
    t += '\n' + LINK;
    if (navigator.share) navigator.share({ text: t }).catch(function () { }); else if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { toast('Copied. Paste it anywhere.'); }, function () { toast('Couldn’t copy that.'); });
  }

  // ---------------------------------------------------------------- replay: how it can be solved, one step at a time
  function replay(after) {
    var g = G, at = 0, back = after || home;
    start({ kind: 'replay', p: g.p, sol: g.sol, st: fresh(g.p), title: 'How to solve it', after: back });
    function go(n) {
      at = Math.max(0, Math.min(g.sol.steps.length, n)); var st = QS.blank(g.p), s = g.sol.steps[at]; g.sol.steps.slice(0, at).forEach(function (x) { QS.apply(st, x); });
      G.st = { m: st.m.join(''), out: Object.keys(st.out).join(''), u: [], hints: 0 }; draw(s || {}); $('side').textContent = at + ' of ' + g.sol.steps.length;
      say(s ? s.say : 'And that’s all ' + g.p.n + '. ' + quirkLine('Their quirk: never '));
      setActs([['Back', function () { go(at - 1); }], s ? ['Next', function () { snd(s.put !== undefined ? 'put' : s.pic ? 'rule' : 'cross'); go(at + 1); }, 1] : after ? ['Done', back, 1] : ['Next puzzle', play, 1]]);
    }
    go(0);
  }

  // ---------------------------------------------------------------- the lesson
  var LESSON = { line: ['2000000222201122322112333666243666644356664555556', [48]], steps: [
    { t: 'Every row, column and outlined area gets one creature. One’s in the corner already, so its row, column and area are crossed out.', h: [48], a: ['n'] },
    { t: 'This long area only has one square that isn’t crossed out, so its creature has to go there. Tap it.', h: [38, 43, 44, 45, 46, 47], a: ['c', 38] },
    { t: 'Here’s the twist. They share a secret quirk, and it’s one of these pictures. The crosses show where another creature can never sit.', h: [], a: ['n'] },
    { t: 'Your two are 1 row and 3 columns apart. One picture has a cross exactly that far from its creature, so it’s wrong. Tap it to rule it out.', h: [38, 48], a: ['q', 'd'], w: 'Start at the creature in the middle. You want the picture with a cross 1 row and 3 columns away.' },
    { t: 'This area has only one open square left. Tap it.', h: [29, 35, 36, 42], a: ['c', 29] },
    { t: 'These two creatures are 1 row and 2 columns apart. Rule out the picture that bans that.', h: [29, 38], a: ['q', 'b'], w: 'Start at the creature in the middle. You want the picture with a cross 1 row and 2 columns away.' },
    { t: 'If the first picture were true, both open squares in this row would be banned and it’d have nowhere to go. Rule out the first picture.', h: [21, 23, 29], a: ['q', 'a'], w: 'It’s the first picture, with the four crosses touching the creature’s corners.' },
    { t: 'One picture left, so that’s the quirk: never two apart diagonally. Now use it to finish the board.', h: [], a: ['n'] },
    { t: 'This area’s open squares are both in one column, so its creature uses up that column. Cross out the rest of it.', h: [16, 23], m: [2, 9], a: ['n', 'Cross them out'], k: [2, 9] },
    { t: 'Same again here. Both open squares are in one column, so cross out the other one.', h: [12, 19], m: [5], a: ['n', 'Cross it out'], k: [5] },
    { t: 'A creature on the dotted square would ban both open squares in the top row. So it has to go in the square below. Tap it.', h: [0, 4], m: [16], a: ['c', 23], w: 'It’s the open square just below the dotted one.' },
    { t: 'The quirk just crossed out two squares in this row, two apart diagonally from your new creature. One’s left. Tap it.', h: [7, 8, 9, 10, 11, 12, 13], a: ['c', 12] },
    { t: 'Only one open square in this area now. Tap it.', h: [1, 2, 3, 4, 5, 6, 11], a: ['c', 4] },
    { t: 'Last one. Tap the only open square left on the board.', h: [], a: ['c', 14], w: 'Not that one. The open square is in the first column.' },
    { t: 'Solved! In a real puzzle, tap once for a cross and twice for a creature, or swipe to cross out a few at once.', h: [], a: ['e', 'Try a real one'] }] };
  function lesson() {
    var p = QS.ready({ n: 7, k: 1, pool: ['a', 'b', 'c', 'd'], giv: LESSON.line[1], reg: LESSON.line[0].split('').map(Number) }); p.shade = QS.shades(p);
    start({ kind: 'lesson', p: p, sol: QS.solve(p), st: fresh(p), title: 'How to play', at: 0 }); lessonGo(0);
  }
  function lessonGo(n) {
    var s = LESSON.steps[n], st = QS.blank(G.p); G.at = n;
    LESSON.steps.slice(0, n).forEach(function (x) { if (x.a[0] === 'c') st.m[x.a[1]] = 2; if (x.a[0] === 'q') st.out[x.a[1]] = true; (x.k || []).forEach(function (c) { st.m[c] = 1; }); });
    G.st = { m: st.m.join(''), out: Object.keys(st.out).join(''), u: [], hints: 0 }; draw({ hi: s.h, mk: s.m }); say(s.t); $('side').textContent = (n + 1) + ' of ' + LESSON.steps.length;
    if (s.a[0] === 'e') { S.seen.lesson = 1; save(); cheer(); snd('win'); }
    setActs([['Back', function () { if (n) lessonGo(n - 1); else home(); }], [s.a[0] === 'n' || s.a[0] === 'e' ? s.a[1] || 'Next' : 'Show me', function () { s.a[0] === 'e' ? play() : lessonGo(n + 1); }, 1]]);
  }
  function lessonTap(i) { var s = LESSON.steps[G.at]; if (s.a[0] !== 'c') return; if (s.a[1] === i) { snd('put'); return lessonGo(G.at + 1); } say(s.w || 'Not that one. Look for the outlined square with no cross in it.'); }
  function lessonRule(q) { var s = LESSON.steps[G.at]; if (s.a[0] !== 'q') return; if (s.a[1] === q) { snd('rule'); return lessonGo(G.at + 1); } say(s.w); }

  // ---------------------------------------------------------------- talking to the ladder
  function ask(b) {
    if (!/^http/.test(API)) return Promise.reject(new Error('off'));
    var c = window.AbortController ? new AbortController() : null, t = setTimeout(function () { if (c) c.abort(); }, 25000);
    return fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(b), signal: c ? c.signal : undefined }).then(function (r) { return r.json(); }).then(function (r) {
      clearTimeout(t); if (r.ok) return r; if (r.error === 'SIGNED_OUT') { S.session = ''; S.me = null; save(); toast('You’ve been signed out. Your puzzles are still on this phone.'); } var e = new Error(r.error); e.friendly = true; throw e;
    }, function (e) { clearTimeout(t); throw e; });
  }
  /* The ladder's answer wins. Anything played since it was asked stays in the queue. */
  function agree(me, from, sent) {
    var ahead = me.salt !== S.salt || me.n !== from + sent; LOG = ahead ? [] : LOG.slice(sent); saveLog();
    S.salt = me.salt; S.base = { r: me.r, n: me.n, w: me.w, best: me.best }; S.me = { nick: me.nick, pos: me.pos, of: me.of };
    Object.keys(me.days || {}).forEach(function (d) { if (!S.days[d]) S.days[d] = me.days[d]; }); save();
    if (here === 'home' && $('ov').hidden) home(); var w = $('where'); if (w && me.pos && !LOG.length) w.textContent = QR.rank(me.r).name + ', ' + th(me.pos) + ' of ' + comma(me.of) + ' on the ladder';
  }
  var busy = null, again = false;
  function sync() {
    if (!S.session) return Promise.resolve(); if (busy) { again = true; return busy; }
    var from = S.base.n, sent = LOG.length, who = S.session;
    busy = ask({ 'do': 'sync', session: who, from: from, log: LOG }).then(function (r) { if (S.session === who) agree(r.me, from, sent); return sendDay(); }).catch(function () { }).then(function () { busy = null; if (again) { again = false; sync(); } });
    return busy;
  }
  function sendDay() {
    var d = S.send, x = d && S.days[d.date]; if (!S.session || !x) return Promise.resolve(null);
    return ask({ 'do': 'daily', session: S.session, date: d.date, misses: x[0], hints: x[1], secs: x[2], answer: d.answer }).then(function (r) { S.send = null; if (S.me) { S.me.pos = r.me.pos; S.me.of = r.me.of; } save(); return r; }, function (e) { if (e.friendly) { S.send = null; save(); } throw e; });
  }
  addEventListener('online', sync);

  function google_() { return window.google && google.accounts && google.accounts.id; }
  function signIn() {
    if (!/^http/.test(API)) return toast('The ladder isn’t switched on yet.');
    var box = el('div'), tries = 0; box.id = 'gbtn'; box.textContent = 'Loading…';
    sheet(function (s) {
      s.appendChild(el('h2', '', 'Join the ladder')); s.appendChild(el('p', 'soft', 'Sign in with Google and the puzzles you’ve done come with you. Other players only see a nickname you choose.')); s.appendChild(box);
      var a = el('a', '', 'What it keeps about you'); a.href = 'privacy.html'; a.target = '_blank'; a.rel = 'noopener'; var p = el('p'); p.style.textAlign = 'center'; p.style.fontSize = '14px'; p.appendChild(a); s.appendChild(p);
      s.appendChild(button('btn quiet', 'Not now', function () { shut(); if (here === 'play') G.kind === 'endless' ? play() : home(); }));
    });
    if (!google_()) { var t = document.createElement('script'); t.src = 'https://accounts.google.com/gsi/client'; t.async = true; document.head.appendChild(t); }
    (function wait() {
      if (!box.isConnected || $('ov').hidden) return;
      if (!google_()) { if (++tries > 100) { box.textContent = 'Google’s sign-in isn’t loading. If you use an app or website blocker, allow accounts.google.com.'; return; } return setTimeout(wait, 100); }
      google.accounts.id.initialize({ client_id: CLIENT, itp_support: true, use_fedcm_for_prompt: true, callback: function (r) { if (r.credential) got(r.credential, box); } });
      box.textContent = ''; google.accounts.id.renderButton(box, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', width: 260 });
    })();
  }
  function got(cred, box) {
    box.textContent = 'Signing you in…'; var from = S.base.n, sent = LOG.length;
    ask({ 'do': 'signin', credential: cred, salt: S.salt, from: from, log: LOG }).then(function (r) {
      var had = now().n; S.session = r.session; agree(r.me, from, sent); sendDay().catch(function () { });
      if (r.fresh) return nick(true); shut(); board(); toast('Welcome back, ' + r.me.nick + '.');
    }).catch(function (e) { box.textContent = e.friendly ? e.message : 'Couldn’t reach the ladder. Check your signal and try again.'; });
  }
  function nick(first) {
    sheet(function (s) {
      s.appendChild(el('h2', '', first ? 'You’re in! Pick a nickname' : 'Change your nickname')); s.appendChild(el('p', 'soft', 'Everyone on the ladder can see it, so don’t use your full name.'));
      var i = el('input'), e = el('p', 'down', ''); i.maxLength = 16; i.value = S.me.nick; i.setAttribute('aria-label', 'Nickname'); i.autocomplete = 'off'; e.setAttribute('aria-live', 'polite'); s.appendChild(i); s.appendChild(e);
      var b = button('btn go', 'Save', function () { if (i.value.trim() === S.me.nick) return done(); e.textContent = ''; b.textContent = 'Saving…'; ask({ 'do': 'nick', session: S.session, nick: i.value }).then(function (r) { S.me.nick = r.me.nick; save(); done(); }).catch(function (x) { b.textContent = 'Save'; e.textContent = x.friendly ? x.message : 'Couldn’t save that. Check your signal.'; }); });
      function done() { shut(); if (first) board(); else more(); } s.appendChild(b); if (!first) s.appendChild(button('btn quiet', 'Cancel', shut));
    });
  }

  // ---------------------------------------------------------------- ladder and everything else
  var tab = 'all';
  function board() {
    shut(); var l = $('ladder'), d = today(), list = el('div', 'scroll'), tabs = el('div', 'tabs'); l.textContent = ''; list.id = 'list'; l.appendChild(topBar('Ladder', home)); tabs.setAttribute('role', 'tablist');
    [['all', 'Ratings'], ['day', 'Today’s daily']].forEach(function (x) { var b = button('', x[1], function () { tab = x[0]; [].forEach.call(tabs.children, function (c) { c.setAttribute('aria-selected', c === b); }); fill(); }); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', tab === x[0]); tabs.appendChild(b); });
    l.appendChild(tabs); l.appendChild(list); if (!S.session) { var j = button('btn go', 'Sign in to join the ladder', signIn); j.style.margin = '10px 0 12px'; l.appendChild(j); }
    var data = null, err = ''; show('ladder'); fill();
    function row(p, name, big, small, me) { var e = el('div', 'li' + (me ? ' me' : '')); e.appendChild(el('span', 'p num', p)); e.appendChild(el('span', 'n', name)); var r = el('span', '', ''); r.style.textAlign = 'right'; r.appendChild(el('b', 'num', big)); if (small) { r.appendChild(el('br')); r.appendChild(el('small', '', small)); } e.appendChild(r); return e; }
    function fill() {
      list.textContent = ''; if (!data) return list.appendChild(el('div', 'empty', err || 'Loading…'));
      var top = tab === 'all' ? data.top : data.day.top; if (!top.length) return list.appendChild(el('div', 'empty', tab === 'all' ? 'Nobody’s on the ladder yet. You could be first.' : 'Nobody’s on today’s board yet. You could be first.'));
      top.forEach(function (x, i) { list.appendChild(tab === 'all' ? row(i + 1, x[0], comma(x[1]), QR.rank(x[1]).name, x[3]) : row(i + 1, x[0], clock(x[3]), (x[1] ? many(x[1], 'miss', 'misses') : 'no misses') + ', ' + (x[2] ? many(x[2], 'hint') : 'no hints'), x[4])); });
      if (tab === 'all' && data.me && data.me.pos > top.length) list.appendChild(row(data.me.pos, data.me.nick, comma(data.me.r), QR.rank(data.me.r).name, 1));
    }
    sync().then(function () { return ask({ 'do': 'boards', session: S.session, date: d }); }).then(function (r) { data = r; if (r.me && S.me) { S.me.pos = r.me.pos; S.me.of = r.me.of; save(); } fill(); }).catch(function (e) { err = e.message === 'off' ? 'The ladder isn’t switched on yet.' : e.friendly && e.message !== 'SIGNED_OUT' ? e.message : 'Can’t reach the ladder right now. Your puzzles still count, and they’ll go on it when you’re back online.'; fill(); });
  }
  function more() {
    var m = $('more'); m.textContent = ''; m.appendChild(topBar('More', home)); var t = now();
    var f = el('div', 'facts'); f.style.margin = '0 0 14px'; [[comma(t.w), 'solved'], [t.n ? Math.round(100 * t.w / t.n) + '%' : '0%', 'solve rate'], [comma(t.best), 'best rating']].forEach(function (y) { var e = el('div'); e.appendChild(el('b', 'num', y[0])); e.appendChild(document.createTextNode(y[1])); f.appendChild(e); }); m.appendChild(f);
    function line(a, b, fn) { var x = button('btn', '', fn); x.appendChild(el('span', '', a)); x.appendChild(el('span', 'soft', b || '')); m.appendChild(x); return x; }
    line('How to play', '', lesson); line('Sound', S.sound ? 'On' : 'Off', function () { S.sound = !S.sound; save(); wake(); more(); });
    if (S.session && S.me) { line('Nickname', S.me.nick, function () { nick(false); }); line('Sign out', '', function () { var s = S.session; sync().then(function () { S.session = ''; S.me = null; save(); more(); toast('Signed out. This phone keeps your puzzles.'); ask({ 'do': 'signout', session: s }).catch(function () { }); }); });
      line('Delete my account', '', function () { sheet(function (s) { s.appendChild(el('h2', '', 'Delete your account?')); s.appendChild(el('p', 'soft', 'This takes you off the ladder and deletes your results from it. It can’t be undone. What’s on this phone stays.')); s.appendChild(button('btn go', 'Keep it', shut)); s.appendChild(button('btn', 'Delete it', function () { ask({ 'do': 'delete', session: S.session }).then(function () { S.session = ''; S.me = null; save(); shut(); more(); toast('Deleted.'); }).catch(function (e) { toast(e.friendly ? e.message : 'Couldn’t reach the ladder. Try again when you have signal.'); }); })); }); });
    } else line('Sign in', 'Join the ladder', signIn);
    var a = el('a', '', 'Privacy'); a.href = 'privacy.html'; a.target = '_blank'; a.rel = 'noopener'; var p = el('p'); p.style.textAlign = 'center'; p.style.padding = '8px'; p.appendChild(a); m.appendChild(p); show('more');
  }
  $('ov').onclick = function (e) { if (e.target === $('ov') && here !== 'play') shut(); };

  save(); home(); sync();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    // When a new version lands, switch to it straight away if you're just sitting on the home screen. Otherwise it waits for next time.
    var old = navigator.serviceWorker.controller, turned = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (old && !turned && here === 'home' && $('ov').hidden) { turned = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js').catch(function () { });
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { });
})();
