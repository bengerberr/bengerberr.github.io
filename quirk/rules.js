/* Quirk rules: everything the phone and the ladder script have to agree on.
   This exact file is copied to src/Rules.js, so both work out the same puzzle and the same rating. test/run.sh checks they match.
   BANK, pick, spot, rate and daily decide which puzzle everyone gets and what it's worth. Changing them changes puzzles people are part way through. */
var QR = (function () {
  var COUNT = 12000, LOW = 400, HIGH = 2300, START = 800, EASIER = 150, SPREAD = 60, FLOOR = 100;

  function hash(s) {
    var h = 2166136261 >>> 0, i;
    for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    h ^= h >>> 16; h = Math.imul(h, 2246822507) >>> 0; h ^= h >>> 13; h = Math.imul(h, 3266489909) >>> 0; h ^= h >>> 16;
    return h >>> 0;
  }
  /* Puzzles are stored easiest first, so a puzzle's place in the list is how hard it is. */
  function level(id) { return Math.round(LOW + (HIGH - LOW) * id / (COUNT - 1)); }
  function near(target, key) {
    var lo = (target - SPREAD - LOW) / (HIGH - LOW), hi = (target + SPREAD - LOW) / (HIGH - LOW), w = hi - lo;
    if (lo < 0) { lo = 0; hi = w; } if (hi > 1) { hi = 1; lo = 1 - w; }
    var a = Math.floor(lo * COUNT), b = Math.min(COUNT, Math.floor(hi * COUNT)), h = hash(key);
    return { id: a + h % (b - a), turn: hash(key + '/turn') % 8 };
  }
  /* The next puzzle for someone: their own secret key, how many they've done, and their rating. */
  function pick(salt, n, rating) { return near(rating - EASIER, salt + ':' + n); }
  /* Where a square ends up when a board is turned or flipped (8 ways). */
  function spot(cell, size, turn) {
    var r = Math.floor(cell / size), c = cell % size, t;
    if (turn & 4) c = size - 1 - c;
    for (t = turn & 3; t > 0; t--) { var x = r; r = c; c = size - 1 - x; }
    return r * size + c;
  }

  /* Where someone starts. Keys made since the lessons came in begin with z, and start lower so the first puzzles are gentle. */
  function start(salt) { return String(salt)[0] === 'z' ? 600 : START; }
  /* what: 'w' solved, 'l' wrong answer, 's' skipped. Hints make a win worth less, but never cost you points. */
  function rate(rating, done, id, what, hints) {
    var k = done < 10 ? 60 : done < 30 ? 40 : 28, chance = 1 / (1 + Math.pow(10, (level(id) - rating) / 400));
    var change = what === 'w' ? k * (1 - chance) * Math.max(0.2, 1 - 0.25 * hints) : -k * chance * (what === 's' ? 0.5 : 1);
    change = what === 'w' ? Math.max(1, Math.round(change)) : Math.min(-1, Math.round(change));
    return Math.max(FLOOR, rating + change);
  }

  /* Daily: same for everyone, easier on Monday, hardest on Sunday. Number 1 is 2 January 2027. */
  var WEEK = [1450, 750, 850, 950, 1050, 1150, 1300];
  function dayNumber(date) {
    var p = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(date)); if (!p) return 0;
    var t = Date.UTC(+p[1], p[2] - 1, +p[3]), d = new Date(t);
    if (d.getUTCMonth() !== p[2] - 1 || d.getUTCDate() !== +p[3]) return 0;
    return Math.round((t - Date.UTC(2027, 0, 2)) / 86400000) + 1;
  }
  function daily(date) {
    var p = date.split('-'), day = new Date(Date.UTC(+p[0], p[1] - 1, +p[2])).getUTCDay();
    var g = near(WEEK[day], 'daily:' + date); g.number = dayNumber(date); return g;
  }

  var RANKS = [['Rookie', 0], ['Bronze', 900], ['Silver', 1100], ['Gold', 1300], ['Platinum', 1500], ['Diamond', 1700], ['Master', 1900], ['Legend', 2100]];
  function rank(rating) {
    for (var i = RANKS.length - 1; rating < RANKS[i][1]; i--);
    var from = i ? RANKS[i][1] : 500, to = i < RANKS.length - 1 ? RANKS[i + 1][1] : null;
    return { i: i, name: RANKS[i][0], next: to === null ? '' : RANKS[i + 1][0], to: to, part: to === null ? 1 : Math.max(0, Math.min(1, (rating - from) / (to - from))) };
  }
  return { COUNT: COUNT, START: START, start: start, hash: hash, level: level, pick: pick, spot: spot, rate: rate, daily: daily, dayNumber: dayNumber, rank: rank, RANKS: RANKS };
})();
if (typeof module !== 'undefined') module.exports = QR;
