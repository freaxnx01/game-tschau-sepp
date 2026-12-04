// Regression test: nach em Wunsch vomene Under gaht dr Zug erscht 800 ms
// spöter wiiter. I dem Fenschter derf dä, wo gwünscht het, kei zweiti Charte
// lege — susch chan er Under + gwünschti Farb im gliche Zug spiele.
import fs from 'node:fs';

// Usage: node scripts/sim/test-wish-lock.mjs [index.html]
const INDEX = process.argv[2] || new URL('../../index.html', import.meta.url).pathname;
const html = fs.readFileSync(INDEX, 'utf8');
const src = html.match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/)[1];

let now = 0;
let seq = 0;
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

const TOP = { id: 900, suit: 'schaelle', rank: '9' };
const UNDER = { id: 'U1', suit: 'schaelle', rank: 'U' };
const BANNER = { id: 'B1', suit: 'rose', rank: 'B' };
const PILE = [{ id: 801, suit: 'eichle', rank: '6' }, { id: 802, suit: 'schilte', rank: 'K' }];

// Host-Position: `wisher` am Zug mit Under + Banner Rose, dr ander Sitz wartet.
function table(mode, wisher) {
  now = 0;
  timers.length = 0;
  const c = new Component({ startcharte: '5' });
  const other = 1 - wisher;
  const seats = [];
  seats[wisher] = { name: 'Wünscher', kind: wisher === 0 ? 'local' : 'remote', hand: [UNDER, BANNER, { id: 'X1', suit: 'eichle', rank: '9' }], said: false, status: 'ok', score: 0, rounds: 0 };
  seats[other] = { name: 'Andere', kind: other === 0 ? 'local' : 'remote', hand: [{ id: 'X2', suit: 'schilte', rank: '9' }, { id: 'X3', suit: 'eichle', rank: 'K' }], said: false, status: 'ok', score: 0, rounds: 0 };
  c.state = {
    ...c.state, sound: false, mode, mySeat: 0, roundNum: 1, starter: 0, busy: false,
    phase: 'play', turn: wisher, cover: null, wish: null, wisher: null,
    pending7: 0, sevenChain: 0, pendingWinner: null, hasDrawn: false, roundEnd: null,
    discard: [TOP], pile: PILE.slice(), history: [], debugLog: [], seats,
  };
  c.guests = {};
  c.send = () => {};
  return c;
}

function report(label, c, wisher) {
  const handHasBanner = c.state.seats[wisher].hand.some(x => x.id === BANNER.id);
  const ok = handHasBanner && c.state.turn === 1 - wisher && c.state.wish === 'rose';
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}: BannerNoInDrHand=${handHasBanner} turn=${c.state.turn} wish=${c.state.wish}`);
  return ok;
}

// Gascht (Sitz 1) spielt Under, wünscht Rose und schickt sofort Banner Rose.
function guestCannotPlayTwice() {
  const c = table('host', 1);
  c.onNet(1, { t: 'play', id: UNDER.id });
  c.onNet(1, { t: 'wish', suit: 'rose' });
  advance(100);
  c.onNet(1, { t: 'play', id: BANNER.id });
  advance(3000);
  return report('Gascht: kei zweiti Charte nach em Wunsch', c, 1);
}

// Host sälber: Under, Wunsch Rose, sofort Banner Rose klicke.
function hostCannotPlayTwice() {
  const c = table('host', 0);
  c.tryPlay(UNDER.id);
  c.pickWish('rose');
  advance(100);
  c.tryPlay(BANNER.id);
  advance(3000);
  return report('Host: kei zweiti Charte nach em Wunsch', c, 0);
}

let failed = false;
if (!guestCannotPlayTwice()) failed = true;
if (!hostCannotPlayTwice()) failed = true;
process.exit(failed ? 1 : 0);
