// Regression test: nach eme Zug gaht dr Zug erscht 200 ms spöter wiiter. En
// zweite schnelle Tipp (Doppeltipp uf em Handy) derf i dem Fenschter kei
// zweiti Charte lege — susch startet dr Bot zwei Züg glichzittig, und en
// veraltete Zugwechsel hebt d Deckpflicht vomene Ass uf: s Ass blibt blutt.
import fs from 'node:fs';

// Usage: node scripts/sim/test-double-play.mjs [index.html]
const INDEX = process.argv[2] || new URL('../../index.html', import.meta.url).pathname;
const src = fs.readFileSync(INDEX, 'utf8').match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/)[1];

let now = 0, seq = 0;
const timers = [];
globalThis.setTimeout = (fn, ms) => { timers.push({ at: now + (ms || 0), fn, id: ++seq }); return seq; };
globalThis.setInterval = () => 0;
globalThis.clearTimeout = (id) => { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); };
globalThis.window = { innerHeight: 900, innerWidth: 1400, addEventListener() {}, removeEventListener() {} };
globalThis.document = { addEventListener() {}, removeEventListener() {} };

function advance(ms) {
  const target = now + ms;
  for (;;) {
    timers.sort((a, b) => a.at - b.at || a.id - b.id);
    if (!timers.length || timers[0].at > target) break;
    const t = timers.shift();
    now = t.at;
    t.fn();
  }
  now = target;
}

class DCLogic {
  constructor(props) { this.props = props || {}; this.state = {}; }
  setState(update, cb) {
    const patch = typeof update === 'function' ? update(this.state) : update;
    this.state = { ...this.state, ...patch };
    cb && cb();
  }
  forceUpdate() {}
}

const Component = new Function('DCLogic', 'StreamableLogic', 'React', src + '\n;return Component;')(DCLogic, DCLogic, {});

const TOP = { id: 900, suit: 'rose', rank: '6' };
const MINE = [{ id: 'M1', suit: 'rose', rank: '9' }, { id: 'M2', suit: 'rose', rank: 'K' }, { id: 'M3', suit: 'eichle', rank: '6' }];
// Dr Bot het es Ass zum Decke parat — er söll's spiele und sälber decke.
const BOT = [{ id: 'B1', suit: 'rose', rank: 'A' }, { id: 'B2', suit: 'rose', rank: 'O' }, { id: 'B3', suit: 'schilte', rank: '9' }];
const PILE = [{ id: 801, suit: 'eichle', rank: '9' }, { id: 802, suit: 'schilte', rank: 'K' }, { id: 803, suit: 'schaelle', rank: '6' }];

function table(difficulty) {
  now = 0;
  timers.length = 0;
  const c = new Component({ startcharte: '5' });
  c.state = {
    ...c.state, sound: false, mode: 'bot', difficulty, mySeat: 0, roundNum: 1, starter: 0, busy: false,
    phase: 'play', turn: 0, cover: null, wish: null, wisher: null,
    pending7: 0, sevenChain: 0, pendingWinner: null, hasDrawn: false, roundEnd: null,
    discard: [TOP], pile: PILE.slice(), history: [], debugLog: [],
    seats: [
      { name: 'Du', kind: 'local', hand: MINE.slice(), said: false, status: 'ok', score: 0, rounds: 0 },
      { name: 'Bot', kind: 'bot', difficulty, hand: BOT.slice(), said: false, status: 'ok', score: 0, rounds: 0 },
    ],
  };
  return c;
}

// Doppeltipp: zwei spielbari Charte churz hinterenand.
function secondTapIgnored() {
  const c = table('gwieft');
  c.tryPlay('M1');
  advance(50);
  c.tryPlay('M2');
  advance(50);
  const inHand = c.state.seats[0].hand.some(x => x.id === 'M2');
  const ok = inHand && c.state.discard.length === 2;
  console.log(`${ok ? 'PASS' : 'FAIL'} zweite Tipp leit kei Charte: M2InDrHand=${inHand} Ablag=${c.state.discard.length}`);
  return ok;
}

// Jedes Ass, wo dr Bot leit, muess är sälber decke, bevor dr Zug zu mir chunt.
// Dr gmüetlich Bot wählt zuefällig — drum vili Zuefallsläuf.
function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function botCoversItsAce() {
  const rnd = Math.random;
  let bare = 0;
  for (let seed = 1; seed <= 300; seed++) {
    Math.random = mulberry32(seed);
    const c = table('gmuetlich');
    c.tryPlay('M1');
    advance(50);
    c.tryPlay('M2');
    advance(5000); // alli Bot-Züg sind dure, ich bi wieder dra
    const s = c.state, top = s.discard[s.discard.length - 1];
    // Es Ass vom Bot obe, aber ich bi dra: dr Bot het's nöd deckt.
    if (s.turn === 0 && top.rank === 'A' && top.playedBy !== 0) bare++;
  }
  Math.random = rnd;
  const ok = bare === 0;
  console.log(`${ok ? 'PASS' : 'FAIL'} Bot deckt sis Ass sälber: bluttsAss i ${bare} vo 300 Läuf`);
  return ok;
}

let failed = false;
if (!secondTapIgnored()) failed = true;
if (!botCoversItsAce()) failed = true;
process.exit(failed ? 1 : 0);
