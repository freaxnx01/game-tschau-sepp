# Room-Code Relay Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Online games connect via one short room code (`TSP-4827`) or a `#room=` link through the existing signaling relay, with the manual code exchange kept as „Ohne Server verbinde".

**Architecture:** `relayclient.js` (verbatim copy from game-rhyflitzer) is exposed to the classic-script dc logic as `window.gameRelay` by a tiny module `relay.js`. The dc logic uses it only to carry the existing `enc()`/`dec()` offer/answer strings; game traffic stays on the WebRTC data channel. The host keeps one pending `RTCPeerConnection` per relay peer, so several guests can connect at once.

**Tech Stack:** Vanilla JS, dc bundle (`source/Tschau Sepp Online.dc.html` → `scripts/bundle.sh` → `index.html`), WebRTC, WebSocket relay protocol v1, Node 22 sim tests in `scripts/sim/`.

**Spec:** `docs/superpowers/specs/2026-11-27-mp-room-code-relay-design.md`

## Global Constraints

- `RELAY_URL = 'wss://relay.freaxnx01.ch/'`, `RELAY_GAME = 'tschau-sepp'`, `RELAY_PREFIX = 'TSP'`; empty `RELAY_URL` disables the relay.
- `relayclient.js` is a byte-for-byte copy of game-rhyflitzer `f914df8:relayclient.js` plus nothing else; never edit it here.
- Nothing switches automatically between relay and manual; „Ohne Server verbinde" is always visible on both relay stages.
- All UI text Swiss German (match surrounding strings). Code comments in the dc source are Swiss German like the existing ones.
- No room codes, SDP or names in analytics.
- Every relay `signal.data` goes through `this.dec()` before use; host accepts only `answer` from a peer in `relayPcs`; guest accepts exactly one `offer` from peer `0`.
- **dc workflow:** edit JS only in `source/Tschau Sepp Online.dc.html`, then run `scripts/bundle.sh`. Markup (anything outside the `<script type="text/x-dc">` block, incl. `<head>`) must be hand-edited identically into **both** `source/Tschau Sepp Online.dc.html` and `index.html`. `scripts/check-dc-sync.sh` must pass (it also runs as the pre-commit hook).
- Full verification command (used in every task):
  ```bash
  scripts/bundle.sh && for t in scripts/sim/test-*.mjs; do node "$t" >/dev/null 2>&1 || echo "FAIL $t"; done; node scripts/sim/harness.mjs >/dev/null 2>&1 || echo "FAIL harness"
  ```
  Expected: the two `✓` lines from bundle.sh and **no** `FAIL` lines.
- Commits: Conventional Commits, end with
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_013t7qRNfK1abXtKAWyq7z6j
  ```

## Review Focus

1. **A seated guest's connection must survive the relay closing.** When a guest's data channel opens it closes its relay socket; the relay then sends the host `left{peer}`. The host must not close that (now seated) pc. Pinned in Task 2 (`claimPc` test).
2. **`gameRelay` may not exist yet at mount** (`relay.js` is a deferred module). A `#room=` link must still open the room-code stage, and joining must re-check `gameRelay` at click time. Pinned in Task 3.
3. **A late answer/offer after teardown** (host pressed „Ohne Server verbinde" or started the game) must be ignored, not applied to a closed pc. Pinned in Tasks 2 and 3 (`this.relay === relay` guards).
4. **Room overfill:** 3 guests pending + seated must never exceed 4 seats; the 4th concurrent joiner gets `'full'`. Pinned in Task 2.
5. **Host's lobby state when a guest seats via relay:** the stage must stay `host-room` with its `room`, not jump to the manual `host-lobby`. Pinned in Task 2.

---

## File Structure

| File | Responsibility |
|---|---|
| `relayclient.js` (new) | Verbatim relay protocol client (game-agnostic). |
| `relay.js` (new) | Module bridge: `window.gameRelay = { openRelay, normalizeRoom }`. |
| `source/Tschau Sepp Online.dc.html` | dc logic + markup (relay host/guest flow, stages). |
| `index.html` | Bundle; markup/head hand-mirrored, dc block via bundle.sh. |
| `scripts/sim/test-relayclient.mjs` (new) | Port of Rhyflitzer's relayclient unit tests. |
| `scripts/sim/test-relay-flow.mjs` (new) | dc relay flow against FakeRelay + FakeRTCPeerConnection. |
| `docs/adr/0001-signaling-relay.md` (new) | ADR pointing to Rhyflitzer ADR 0001. |
| `AGENT-NOTES.md`, `README.md`, `CHANGELOG.md` | Docs. |

---

### Task 1: Shared relay client and bridge

**Files:**
- Create: `relayclient.js`, `relay.js`, `scripts/sim/test-relayclient.mjs`, `docs/adr/0001-signaling-relay.md`
- Modify: `index.html` (head, after line 15 `<script src="./analytics.js"></script>`), `source/Tschau Sepp Online.dc.html` (head, after `<script src="../analytics.js"></script>`), `AGENT-NOTES.md`

**Interfaces:**
- Produces: `window.gameRelay.openRelay({ url, game, prefix, onEvent })` → `{ create(max), join(room), signal(to, data), close(), bad }`; `window.gameRelay.normalizeRoom(text, prefix)` → `'TSP-NNNN' | null`. Events: `created{room,ttl}`, `joined{peer}`, `guest{peer}`, `left{peer}`, `signal{from,data}`, `closed`, `expired`, `error{code}`, `unreachable`, `lost`.

- [ ] **Step 1: Copy the client and its tests**

```bash
R=~/repos/github/freaxnx01/public/game-rhyflitzer
git -C "$R" show f914df8:relayclient.js > relayclient.js
git -C "$R" show f914df8:tests/relayclient.test.mjs \
  | sed "s#from '../relayclient.js'#from '../../relayclient.js'#" > scripts/sim/test-relayclient.mjs
sed -i '1i // Port of game-rhyflitzer tests/relayclient.test.mjs (f914df8) — relayclient.js is a verbatim copy, so are these cases.' scripts/sim/test-relayclient.mjs
cmp relayclient.js <(git -C "$R" show f914df8:relayclient.js) && echo identical
```
Expected: `identical`.

- [ ] **Step 2: Run the ported tests**

Run: `node scripts/sim/test-relayclient.mjs; echo exit=$?`
Expected: node:test summary with `# fail 0`, `exit=0`.

- [ ] **Step 3: Write the bridge `relay.js`**

```js
// relay.js — macht relayclient.js (es ES-Modul, 1:1 vo game-rhyflitzer) für d dc-Logik
// (klassischs Script) erreichbar, wie analytics.js `window.gameAnalytics`.
// Fählt das Objekt (alte Browser, blockiert), bietet s Spiel nume dr Wäg ohni Server aa.
import { openRelay, normalizeRoom } from './relayclient.js';

window.gameRelay = { openRelay, normalizeRoom };
```

- [ ] **Step 4: Load it in both heads**

`index.html`, directly after `<script src="./analytics.js"></script>`:
```html
<script type="module" src="./relay.js"></script>
```
`source/Tschau Sepp Online.dc.html`, directly after `<script src="../analytics.js"></script>`:
```html
<script type="module" src="../relay.js"></script>
```

- [ ] **Step 5: ADR and agent notes**

`docs/adr/0001-signaling-relay.md`:
```markdown
# ADR 0001 — Room codes via the shared signaling relay

Date: 2026-11-27 · Status: accepted

## Context
Joining an online game meant swapping two long WebRTC codes by hand. game-rhyflitzer
solved the same problem with its own small signaling relay (its ADR 0001,
`docs/adr/0001-own-signaling-relay.md`, protocol `docs/relay-protocol.md`; server repo
`freaxnx01/p2p-relay`, live at `wss://relay.freaxnx01.ch/`).

## Decision
Tschau Sepp uses the same relay, as an exception to the browser-game stack's
"no signaling server" rule — on the same terms as Rhyflitzer:
- the relay carries only the existing offer/answer strings; game traffic stays peer-to-peer;
- the manual exchange stays, always visible as „Ohne Server verbinde"; nothing switches automatically;
- game key `tschau-sepp`, room prefix `TSP`;
- `relayclient.js` is a verbatim copy of Rhyflitzer's (f914df8), bridged to the dc logic by `relay.js`.

## Consequences
A relay outage only removes the shortcut; the manual route keeps working. Fixes to
`relayclient.js` are made in game-rhyflitzer and copied over unchanged.
```

Append to `AGENT-NOTES.md`:
```markdown

## Room-code relay (ADR 0001)

- `relayclient.js` is a **verbatim copy** of game-rhyflitzer's. Never edit it here — fix it
  there and copy it over; `scripts/sim/test-relayclient.mjs` is the matching test port.
- The relay is untrusted: every `signal.data` goes through `dec()` like a pasted code
  before anything uses it. Don't remove the manual „Ohne Server verbinde" route.
```

- [ ] **Step 6: Verify and commit**

Run the full verification command (Global Constraints). Expected: no `FAIL`.
```bash
git add relayclient.js relay.js scripts/sim/test-relayclient.mjs docs/adr/0001-signaling-relay.md AGENT-NOTES.md index.html "source/Tschau Sepp Online.dc.html"
git commit -m "feat(p2p): bring in the shared signaling relay client"
```

---

### Task 2: Host opens a room and offers each guest

**Files:**
- Modify: `source/Tschau Sepp Online.dc.html` (statics near `static ZUECKERLI_KEY`; `mpHostStart` ~:1685; `hostPcWatch`; `mpMakeCode`; `onGuestMsg`; `mpStartGame`; `teardownGuest` ~:1648)
- Create: `scripts/sim/test-relay-flow.mjs`

**Interfaces:**
- Consumes: `window.gameRelay` (Task 1).
- Produces (used by Tasks 3–4):
  - statics `RELAY_URL`, `RELAY_GAME`, `RELAY_PREFIX`, `RELAY_FAIL_REASONS`
  - `relayAvailable()` → boolean
  - `openRelayWith(onEvent)` → relay handle, stored in `this.relay`
  - `closeRelay()` (closes `this.relay` and every pc in `this.relayPcs`)
  - `relayErrorText(reason)` → string; `reportRelayFail(reason)`
  - `mpHostRelay()`, `mpHostManual()`, `onHostRelayEvent(e)`, `relayOffer(peer)`, `relayAnswer(from, data)`, `dropRelayPc(peer)`, `claimPc(pc)`
  - `mp` for stage `host-room`: `{ stage: 'host-room', room: string, opening: boolean, error: string }`
  - data channels carry `ch._pc` (their pc) and `ch._via` (`'relay' | 'manual'`)

- [ ] **Step 1: Write the failing test file**

Create `scripts/sim/test-relay-flow.mjs`:
```js
// Tests für Raumcodes (ADR 0001): d dc-Logik gäge en Fake-Vermittler und es Fake-RTCPeerConnection.
// Echts WebRTC und dr echt Vermittler sind nöd drin — das wär e Handprob.
import fs from 'node:fs';
import { normalizeRoom } from '../../relayclient.js';

const INDEX = process.argv[2] || new URL('../../index.html', import.meta.url).pathname;
const src = fs.readFileSync(INDEX, 'utf8').match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/)[1];

globalThis.setInterval = () => 0;
globalThis.clearInterval = () => {};

// --- Fakes ---
let relays = [], pcs = [], tracked = [];
function fakeOpenRelay(opts) {
  const r = {
    opts, sent: [], closed: false, bad: 0,
    create(max) { r.sent.push({ t: 'create', max }); },
    join(room) { r.sent.push({ t: 'join', room }); },
    signal(to, data) { r.sent.push({ t: 'signal', to, data }); },
    close() { r.closed = true; },
    emit(e) { opts.onEvent(e); },
  };
  relays.push(r);
  return r;
}
class FakeChan {
  constructor() { this.readyState = 'connecting'; this.sent = []; }
  send(s) { this.sent.push(JSON.parse(s)); }
  close() { this.readyState = 'closed'; }
  open() { this.readyState = 'open'; this.onopen && this.onopen(); }
  recv(o) { this.onmessage && this.onmessage({ data: JSON.stringify(o) }); }
}
class FakePc {
  constructor() { this.iceGatheringState = 'complete'; this.connectionState = 'new'; this.localDescription = null; this.remoteDescription = null; this.closed = false; pcs.push(this); }
  createDataChannel() { this.chan = new FakeChan(); return this.chan; }
  async createOffer() { return { type: 'offer', sdp: 'v=0 offer' }; }
  async createAnswer() { return { type: 'answer', sdp: 'v=0 answer' }; }
  async setLocalDescription(d) { this.localDescription = d; }
  async setRemoteDescription(d) { this.remoteDescription = d; }
  addEventListener() {}
  close() { this.closed = true; }
}
globalThis.RTCPeerConnection = FakePc;

function stubWindow(hash, withRelay = true) {
  globalThis.window = {
    innerHeight: 900, innerWidth: 1400,
    addEventListener() {}, removeEventListener() {},
    location: { origin: 'https://tschau-sepp.freax.games', pathname: '/', search: '', hash: hash || '' },
    history: { replaceState: () => { globalThis.window.location.hash = ''; } },
    gameAnalytics: { track: (n, d) => tracked.push({ n, d }), trackOnce: (n, d) => tracked.push({ n, d }), input: () => 'mouse' },
  };
  if (withRelay) globalThis.window.gameRelay = { openRelay: fakeOpenRelay, normalizeRoom };
  globalThis.document = { addEventListener() {}, removeEventListener() {} };
}

class DCLogic {
  constructor(props) { this.props = props || {}; this.state = {}; }
  setState(update, cb) { const p = typeof update === 'function' ? update(this.state) : update; this.state = { ...this.state, ...p }; cb && cb(); }
  forceUpdate() {}
}
stubWindow('');
const Component = new Function('DCLogic', 'StreamableLogic', 'React', src + '\n;return Component;')(DCLogic, DCLogic, {});

let failed = false;
function check(name, cond, detail) { if (cond) { console.log('PASS ' + name); return; } failed = true; console.log('FAIL ' + name + (detail ? ': ' + detail : '')); }
async function attempt(name, fn) {
  try { return await fn(); }
  catch (e) { failed = true; console.log('FAIL ' + name + ': threw ' + e.message); return null; }
}
const flush = async () => { for (let i = 0; i < 30; i++) await new Promise(r => setImmediate(r)); };

function boot(hash, withRelay = true) {
  relays = []; pcs = []; tracked = [];
  stubWindow(hash, withRelay);
  const c = new Component({ startcharte: '5' });
  c.state = { ...c.state, sound: false }; // kei AudioContext im Node
  c.componentDidMount();
  return c;
}
async function hostWithRoom() {
  const c = boot('');
  c.openMp();
  await attempt('mpHostStart', () => c.mpHostStart());
  const r = relays[0];
  r && r.emit({ t: 'created', room: 'TSP-4827', ttl: 3600 });
  return { c, r };
}
const sigTo = (r, peer) => r.sent.filter(f => f.t === 'signal' && f.to === peer);

// ===== Host =====
{
  // 1) Dr Host überchunnt en Raumcode.
  const { c, r } = await hostWithRoom();
  check('host opens a room for 3 guests', r && r.sent[0] && r.sent[0].t === 'create' && r.sent[0].max === 3, JSON.stringify(r && r.sent));
  check('relay is opened with game and prefix', r && r.opts.game === 'tschau-sepp' && r.opts.prefix === 'TSP' && r.opts.url === 'wss://relay.freaxnx01.ch/');
  check('the room code is shown', c.state.mp.stage === 'host-room' && c.state.mp.room === 'TSP-4827', JSON.stringify(c.state.mp));
}

{
  // 2) E Gascht chunt: Offer über dr Vermittler, Antwort landet bim richtige pc.
  const { c, r } = await hostWithRoom();
  r.emit({ t: 'guest', peer: 2 });
  await flush();
  const offers = sigTo(r, 2);
  check('the guest gets an offer', offers.length === 1 && /^TS[01]\./.test(offers[0].data), JSON.stringify(offers));
  const decoded = await attempt('dec offer', () => c.dec(offers[0].data));
  check('the offer is an offer', decoded && decoded.type === 'offer');
  const answer = await c.enc({ type: 'answer', sdp: 'v=0 answer' });
  r.emit({ t: 'signal', from: 2, data: answer });
  await flush();
  check('the answer reaches that peer\'s pc', c.relayPcs[2] && c.relayPcs[2].remoteDescription && c.relayPcs[2].remoteDescription.type === 'answer');
}

{
  // 3) Zwei Gäscht glichzitig.
  const { c, r } = await hostWithRoom();
  r.emit({ t: 'guest', peer: 1 });
  r.emit({ t: 'guest', peer: 2 });
  await flush();
  check('two guests get their own offers', sigTo(r, 1).length === 1 && sigTo(r, 2).length === 1);
  check('and their own pcs', c.relayPcs[1] && c.relayPcs[2] && c.relayPcs[1] !== c.relayPcs[2]);
}

{
  // 4) Müll, falsche Typ und unbekannti Peers wärded nie aagwändet.
  const { c, r } = await hostWithRoom();
  r.emit({ t: 'guest', peer: 1 });
  await flush();
  const offer = sigTo(r, 1)[0].data;
  r.emit({ t: 'signal', from: 1, data: 'garbage' });
  r.emit({ t: 'signal', from: 1, data: offer });           // es Offer statt Antwort
  r.emit({ t: 'signal', from: 9, data: await c.enc({ type: 'answer', sdp: 'x' }) }); // unbekannte Peer
  await flush();
  check('garbage, wrong type and unknown peers are ignored', !c.relayPcs[1].remoteDescription && !c.relayPcs[9]);
}

{
  // 5) Review Focus 1: wenn e Gascht sitzt und sin Vermittler zuemacht, blibt sini Verbindig.
  const { c, r } = await hostWithRoom();
  r.emit({ t: 'guest', peer: 1 });
  await flush();
  const pc = c.relayPcs[1];
  pc.chan.open();
  pc.chan.recv({ t: 'hello', name: 'Eichle-Elvira', custom: false });
  r.emit({ t: 'left', peer: 1 });
  check('the guest is seated', c.state.seats.length === 2);
  check('its pc survives the relay leaving', !pc.closed);
  check('the host stays in the room view', c.state.mp.stage === 'host-room' && c.state.mp.room === 'TSP-4827', JSON.stringify(c.state.mp));
  check('online-connect says relay', tracked.some(t => t.n === 'online-connect' && t.d.role === 'host' && t.d.via === 'relay'), JSON.stringify(tracked));
}

{
  // 6) Review Focus 4: meh als 3 Gäscht → 'full'.
  const { c, r } = await hostWithRoom();
  for (const p of [1, 2, 3, 4]) r.emit({ t: 'guest', peer: p });
  await flush();
  check('the 4th concurrent guest is told full', sigTo(r, 4).length === 1 && sigTo(r, 4)[0].data === 'full', JSON.stringify(sigTo(r, 4)));
  check('and gets no pc', !c.relayPcs[4]);
}

{
  // 7) E Gascht, wo vor em Verbinde gaht, verlüürt si pc.
  const { c, r } = await hostWithRoom();
  r.emit({ t: 'guest', peer: 1 });
  await flush();
  const pc = c.relayPcs[1];
  r.emit({ t: 'left', peer: 1 });
  check('a guest leaving before connecting frees its pc', pc.closed && !c.relayPcs[1]);
}

{
  // 8) Fehler vom Vermittler.
  for (const [ev, text] of [[{ t: 'unreachable' }, 'Vermittler'], [{ t: 'expired' }, 'abgloffe'], [{ t: 'error', code: 'rate' }, 'schiefgloffe']]) {
    const { c, r } = await hostWithRoom();
    r.emit(ev);
    check('host shows ' + JSON.stringify(ev), c.state.mp.stage === 'host-room' && !c.state.mp.room && c.state.mp.error.includes(text), JSON.stringify(c.state.mp));
    check('and the relay is closed for ' + ev.t, r.closed);
  }
  const { r } = await hostWithRoom();
  r.emit({ t: 'expired' });
  check('relay-fail is tracked without codes', tracked.some(t => t.n === 'relay-fail' && t.d.reason === 'expired' && !('room' in t.d)), JSON.stringify(tracked));
}

{
  // 9) Review Focus 3: «Ohne Server verbinde» und «Spiel starte» mache dr Raum zue; spät Antworte zählet nüm.
  const { c, r } = await hostWithRoom();
  r.emit({ t: 'guest', peer: 1 });
  await flush();
  const pc = c.relayPcs[1];
  c.mpHostManual();
  check('manual closes the relay', r.closed && pc.closed);
  check('and opens the manual lobby', c.state.mp.stage === 'host-lobby');
  r.emit({ t: 'signal', from: 1, data: await c.enc({ type: 'answer', sdp: 'x' }) });
  await flush();
  check('a late answer is ignored', !pc.remoteDescription);
  const h = await hostWithRoom();
  h.c.setState({ seats: h.c.state.seats.concat([{ name: 'B', kind: 'remote', hand: [], said: false, status: 'ok', score: 0, rounds: 0 }]) });
  h.c.guests = { 1: { chan: new FakeChan(), pc: new FakePc() } };
  await attempt('mpStartGame', () => h.c.mpStartGame());
  check('starting the game closes the relay', h.r.closed);
}

{
  // 10) Ohni gameRelay gaht «Spiel erstelle» uf dr Wäg ohni Server.
  const c = boot('', false);
  c.openMp();
  c.mpHostStart();
  check('no gameRelay → manual lobby', c.state.mp.stage === 'host-lobby' && relays.length === 0);
}

// ===== Guest =====

process.exit(failed ? 1 : 0);
```

- [ ] **Step 2: Run it to see it fail**

Run: `node scripts/sim/test-relay-flow.mjs | grep -c FAIL`
Expected: a non-zero count (e.g. `mpHostStart` goes to `host-lobby`, `relays[0]` undefined).

- [ ] **Step 3: Add statics and relay helpers**

After `static ZUECKERLI_PTS = 2; …` add:
```js
  static RELAY_URL = 'wss://relay.freaxnx01.ch/'; // leer = kei Vermittler, nume dr Wäg ohni Server
  static RELAY_GAME = 'tschau-sepp';
  static RELAY_PREFIX = 'TSP';
  static RELAY_FAIL_REASONS = ['unreachable', 'no-room', 'full', 'expired', 'lost'];
```

Before `// --- Host ---` (just after `netDrop`) add:
```js
  // ---------- Vermittler (Raumcodes, ADR 0001) ----------
  // Dr Vermittler treit nume d Offer/Antwort-Codes — gspielt wird wie bisher direkt.
  // Query: isch dr Vermittler parat (relay.js glade und e URL gsetzt)?
  relayAvailable() {
    return !!(Component.RELAY_URL && typeof window !== 'undefined' && window.gameRelay && window.gameRelay.openRelay);
  }
  // Command: macht e nöii Verbindig zum Vermittler uf; Ereignis vo ere alte Verbindig wärded ignoriert.
  openRelayWith(onEvent) {
    this.closeRelay();
    let relay = null;
    relay = window.gameRelay.openRelay({
      url: Component.RELAY_URL, game: Component.RELAY_GAME, prefix: Component.RELAY_PREFIX,
      onEvent: e => { if (relay && this.relay === relay) onEvent(e); },
    });
    this.relay = relay;
    return relay;
  }
  // Command: macht dr Vermittler und alli no nöd verbundene Iiladige zue.
  closeRelay() {
    const r = this.relay;
    this.relay = null;
    try { if (r) r.close(); } catch (e) { }
    Object.values(this.relayPcs || {}).forEach(pc => { try { pc.onconnectionstatechange = null; pc.close(); } catch (e) { } });
    this.relayPcs = {};
  }
  // Query: dr Text für en Vermittler-Fehler.
  relayErrorText(reason) {
    if (reason === 'unreachable' || reason === 'lost') return 'Dr Vermittler isch grad nöd erreichbar.';
    if (reason === 'no-room') return 'Es git kei Spiel mit dem Code.';
    if (reason === 'full') return 'S Spiel isch scho voll (max. 4 Spiler).';
    if (reason === 'expired') return 'Dr Raum isch abgloffe.';
    if (reason === 'closed') return 'Dr Gastgeber het dr Raum zuegmacht.';
    return 'Öppis isch schiefgloffe — probiers nomol.';
  }
  // Command: zellt en Vermittler-Fehler (nume dr Grund — kei Code, kei Name).
  reportRelayFail(reason) {
    if (Component.RELAY_FAIL_REASONS.includes(reason)) this.track('relay-fail', { reason });
  }
  // Command: e Verbindig isch jetzt e Sitz — si ghört nüm zu de offene Iiladige.
  claimPc(pc) {
    if (this.pendingPc === pc) this.pendingPc = null;
    Object.keys(this.relayPcs || {}).forEach(k => { if (this.relayPcs[k] === pc) delete this.relayPcs[k]; });
  }
```

- [ ] **Step 4: Host flow**

Replace `mpHostStart()` with:
```js
  mpHostStart() {
    const name = (this.state.myName || this.funnyName()).slice(0, 18);
    this.guests = {}; this.pendingPc = null; this.closing = false;
    const seats = [{ name, kind: 'local', hand: [], said: false, status: 'ok', score: 0, rounds: 0 }];
    this.setState({ mode: 'host', seats, mySeat: 0, mp: { stage: 'host-lobby' } });
    if (this.relayAvailable()) this.mpHostRelay();
  }
```
Add after it:
```js
  // Command: eröffnet en Raum bim Vermittler — jede Gascht, wo drichunnt, überchunnt sis eigete Offer.
  mpHostRelay() {
    const relay = this.openRelayWith(e => this.onHostRelayEvent(e));
    relay.create(3);
    this.setState({ mp: { stage: 'host-room', room: '', opening: true, error: '' } });
  }
  // Command: «Ohne Server verbinde» — Raum zue, wiiter mit Codes vo Hand. Wer scho sitzt, blibt.
  mpHostManual() {
    this.closeRelay();
    this.setState({ mp: { stage: 'host-lobby' } });
  }
  onHostRelayEvent(e) {
    if (e.t === 'created') { this.setState({ mp: { ...this.state.mp, room: e.room, opening: false } }); return; }
    if (e.t === 'guest') { this.relayOffer(e.peer); return; }
    if (e.t === 'signal') { this.relayAnswer(e.from, e.data); return; }
    if (e.t === 'left') { this.dropRelayPc(e.peer); return; }
    if (e.t === 'error' || e.t === 'unreachable' || e.t === 'lost' || e.t === 'expired') this.hostRelayFailed(e.t === 'error' ? e.code : e.t);
  }
  hostRelayFailed(reason) {
    this.reportRelayFail(reason);
    this.closeRelay();
    this.setState({ mp: { ...this.state.mp, stage: 'host-room', room: '', opening: false, error: this.relayErrorText(reason) } });
  }
  async relayOffer(peer) {
    const relay = this.relay;
    const pending = Object.keys(this.relayPcs || {}).length;
    if (this.state.phase !== 'menu' || this.state.seats.length + pending >= 4) { relay.signal(peer, 'full'); return; }
    const pc = this.newPc();
    this.relayPcs[peer] = pc;
    this.hostPcWatch(pc);
    const ch = pc.createDataChannel('ts');
    ch._pc = pc; ch._via = 'relay';
    ch.onmessage = e => { try { this.onGuestMsg(ch, JSON.parse(e.data)); } catch (err) { } };
    try {
      await pc.setLocalDescription(await pc.createOffer());
      await this.iceDone(pc);
      const code = await this.enc(pc.localDescription);
      if (this.relay === relay && this.relayPcs[peer] === pc) relay.signal(peer, code);
    } catch (e) {
      this.dropRelayPc(peer);
    }
  }
  async relayAnswer(from, data) {
    const pc = (this.relayPcs || {})[from];
    if (!pc || pc.remoteDescription) return;
    let d;
    try { d = await this.dec(data); } catch (e) { return; }
    if (d.type !== 'answer' || this.relayPcs[from] !== pc) return;
    try { await pc.setRemoteDescription(d); } catch (e) { this.dropRelayPc(from); }
  }
  dropRelayPc(peer) {
    const pc = (this.relayPcs || {})[peer];
    if (!pc) return;
    delete this.relayPcs[peer];
    try { pc.onconnectionstatechange = null; pc.close(); } catch (e) { }
  }
```

In `hostPcWatch`, insert as the first lines inside the `if (pc.connectionState !== 'failed') return;` handler body, right after that line:
```js
      const peer = Object.keys(this.relayPcs || {}).find(k => this.relayPcs[k] === pc);
      if (peer != null) { this.dropRelayPc(peer); return; }
```

In `mpMakeCode`, after `const ch = pc.createDataChannel('ts');` add:
```js
      ch._pc = pc; ch._via = 'manual';
```

In `onGuestMsg`'s `hello` branch replace:
```js
      this.guests[idx] = { chan: ch, pc: this.pendingPc };
      this.pendingPc = null;
```
with:
```js
      this.guests[idx] = { chan: ch, pc: ch._pc };
      this.claimPc(ch._pc);
```
and replace:
```js
      this.track('online-connect', { role: 'host' });
      this.setState({ seats, mp: { stage: 'host-lobby', myCode: '', expiresAt: null } });
```
with:
```js
      this.track('online-connect', { role: 'host', via: ch._via });
      this.setState({ seats, mp: { ...this.state.mp, myCode: '', expiresAt: null, connecting: false, error: '' } });
```

In `mpStartGame`, after `this.pendingPc = null;` add `this.closeRelay();`.

In `teardownGuest()`, add as its first line:
```js
    this.closeRelay(); // jede Abbau-Wäg macht au dr Vermittler zue (teardownAll rüeft das au)
```

- [ ] **Step 5: Bundle and run the test**

Run: `scripts/bundle.sh && node scripts/sim/test-relay-flow.mjs | grep -v PASS; echo exit=$?`
Expected: no `FAIL` lines.

- [ ] **Step 6: Full verification and commit**

Run the full verification command. Expected: no `FAIL` (test-invite-link and paste tests unchanged and green).
```bash
git add "source/Tschau Sepp Online.dc.html" index.html scripts/sim/test-relay-flow.mjs
git commit -m "feat(p2p): host opens a room and offers each guest via the relay"
```

---

### Task 3: Guest joins by room code or `#room=` link

**Files:**
- Modify: `source/Tschau Sepp Online.dc.html` (`mpJoin` ~:1810, `readJoinLink` ~:1850, `closeMpPanel`, new methods after `onHostMsg`)
- Modify: `scripts/sim/test-relay-flow.mjs` (insert before the final `process.exit`)

**Interfaces:**
- Consumes (Task 2): `relayAvailable()`, `openRelayWith(onEvent)`, `closeRelay()`, `relayErrorText(reason)`, `reportRelayFail(reason)`, `Component.RELAY_URL`, `Component.RELAY_PREFIX`.
- Produces (used by Task 4): `this.roomCode` (raw input text), `mpJoinPicked()`, `mpJoinRoom()`, `mpJoinManual()`, `roomLinkFor(room)` → string, `answerOffer(offer, via)` → `Promise<string>` (encoded answer); `mp` for stage `join-room`: `{ stage: 'join-room', error?: string }`.

- [ ] **Step 1: Append the failing guest tests**

Insert before `process.exit(failed ? 1 : 0);`, below `// ===== Guest =====`:
```js
async function guestJoining(code = 'tsp 4827') {
  const c = boot('');
  c.openMp();
  await attempt('mpJoinPicked', () => c.mpJoinPicked());
  c.roomCode = code;
  await attempt('mpJoinRoom', () => c.mpJoinRoom());
  return { c, r: relays[0] };
}

{
  // 11) Dr Gascht tippt dr Code (au chli und ohni Strich) und tritt bi.
  const c = boot('');
  c.openMp();
  await attempt('mpJoinPicked', () => c.mpJoinPicked());
  check('join goes to the room-code stage', c.state.mp.stage === 'join-room', JSON.stringify(c.state.mp));
  const { r } = await guestJoining('tsp 4827');
  check('the code is normalized and joined', r && r.sent[0].t === 'join' && r.sent[0].room === 'TSP-4827', JSON.stringify(r && r.sent));
}

{
  // 12) Offer vom Host → Antwort zrugg an Peer 0; nach em Öffne vom Kanal isch dr Vermittler zue.
  const { c, r } = await guestJoining();
  const offer = await c.enc({ type: 'offer', sdp: 'v=0 offer' });
  r.emit({ t: 'signal', from: 0, data: offer });
  await flush();
  const answers = sigTo(r, 0);
  check('the guest answers the host', answers.length === 1 && /^TS[01]\./.test(answers[0].data), JSON.stringify(answers));
  const pc = c.pc;
  r.emit({ t: 'signal', from: 0, data: offer });            // es zwöits Offer
  await flush();
  check('a second offer is ignored', sigTo(r, 0).length === 1 && c.pc === pc);
  const ch = new FakeChan();
  pc.ondatachannel({ channel: ch });
  ch.open();
  check('the relay closes once the channel is open', r.closed);
  check('online-connect says relay', tracked.some(t => t.n === 'online-connect' && t.d.role === 'guest' && t.d.via === 'relay'), JSON.stringify(tracked));
}

{
  // 13) Müll und fremdi Absender wärded nie beantwortet.
  const { r } = await guestJoining();
  r.emit({ t: 'signal', from: 0, data: 'garbage' });
  r.emit({ t: 'signal', from: 3, data: 'TS0.' + Buffer.from('{"t":"offer","s":"x"}').toString('base64') });
  await flush();
  check('garbage or a non-host sender is never answered', sigTo(r, 0).length === 0);
}

{
  // 14) Fehler: kei Raum, voll, Vermittler weg.
  for (const [ev, text] of [[{ t: 'error', code: 'no-room' }, 'kei Spiel'], [{ t: 'error', code: 'full' }, 'voll'], [{ t: 'unreachable' }, 'Vermittler'], [{ t: 'closed' }, 'Gastgeber']]) {
    const { c, r } = await guestJoining();
    r.emit(ev);
    await flush();
    check('guest shows ' + JSON.stringify(ev), c.state.mp.stage === 'join-room' && c.state.mp.error.includes(text), JSON.stringify(c.state.mp));
    check('and the relay is closed for ' + JSON.stringify(ev), r.closed);
  }
  const { c, r } = await guestJoining();
  r.emit({ t: 'signal', from: 0, data: 'full' });
  await flush();
  check('the host saying full shows full', c.state.mp.error && c.state.mp.error.includes('voll'), JSON.stringify(c.state.mp));
}

{
  // 15) En ungültige Code gaht gar nöd zum Vermittler.
  const { c, r } = await guestJoining('hallo');
  check('an invalid code never reaches the relay', !r && c.state.mp.stage === 'join-room' && /TSP-1234/.test(c.state.mp.error), JSON.stringify(c.state.mp));
}

{
  // 16) #room= Link: Code iigfüllt, nüt verbunde; Review Focus 2: au ohni gameRelay bim Boot.
  const c = boot('#room=TSP-4827', false);
  check('a room link opens the room stage', c.state.mp && c.state.mp.stage === 'join-room', JSON.stringify(c.state.mp));
  check('with the code prefilled', c.roomCode === 'TSP-4827', c.roomCode);
  check('and nothing connects by itself', relays.length === 0 && pcs.length === 0);
  globalThis.window.gameRelay = { openRelay: fakeOpenRelay, normalizeRoom }; // relay.js lädt spöter
  await attempt('mpJoinRoom', () => c.mpJoinRoom());
  check('joining later uses the late-loaded relay', relays.length === 1 && relays[0].sent[0].room === 'TSP-4827');
  const bad = boot('#room=%3Cb%3E');
  check('an invalid room link opens an empty field', bad.state.mp.stage === 'join-room' && !bad.roomCode, JSON.stringify(bad.roomCode));
  const old = boot('#join=' + encodeURIComponent('TS1.abc'));
  check('old #join= links still open the manual stage', old.state.mp.stage === 'join-paste' && old.peerCode === 'TS1.abc');
}

{
  // 17) Ohne Server verbinde, und ohni gameRelay bim Klick.
  const { c, r } = await guestJoining();
  c.mpJoinManual();
  check('manual closes the relay and opens the paste field', r.closed && c.state.mp.stage === 'join-paste');
  const n = boot('', false);
  n.openMp();
  n.mpJoinPicked();
  n.roomCode = 'TSP-4827';
  n.mpJoinRoom();
  check('no gameRelay at join → unreachable message', n.state.mp.stage === 'join-room' && n.state.mp.error.includes('Vermittler'), JSON.stringify(n.state.mp));
}

{
  // 18) D Iiladig zeigt uf die glich Sitte mit em Raumcode.
  const c = boot('');
  const link = await attempt('roomLinkFor', () => c.roomLinkFor('TSP-4827'));
  check('the room link', link === 'https://tschau-sepp.freax.games/#room=TSP-4827', link);
}
```

- [ ] **Step 2: Run it to see the new cases fail**

Run: `node scripts/sim/test-relay-flow.mjs | grep FAIL | head`
Expected: failures such as `mpJoinPicked: threw c.mpJoinPicked is not a function`; host cases 1–10 still PASS.

- [ ] **Step 3: Extract `answerOffer` from `mpJoin`**

Replace the whole `async mpJoin() { … }` with:
```js
  async mpJoin() {
    try {
      const d = await this.dec(this.peerCode || '');
      if (d.type !== 'offer') throw new Error('not offer');
      this.setState({ mp: { stage: 'busy', label: 'Antwort-Code wird erstellt…' } });
      const code = await this.answerOffer(d, 'manual');
      this.setState({ mp: { stage: 'join-code', myCode: code, expiresAt: Date.now() + 600000 } });
    } catch (e) {
      this.setState({ mp: { stage: 'join-paste', error: 'Dä Code isch nöd gültig — bitte dr ganz Code iifüege.' } });
    }
  }
  // Query+Setup: baut dr Gascht-pc für es Offer uf und git dr Antwort-Code zrugg.
  // `via` ('relay' | 'manual') gaht nume a d Statistik.
  async answerOffer(offer, via) {
    this.closing = false;
    const pc = this.pc = this.newPc();
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') this.netDrop('D Verbindig het nöd klappet. Probiereds nomol — hinder gwüsse Firmenetz gohts leider nöd.');
    };
    pc.ondatachannel = e => {
      const ch = this.chan = e.channel;
      ch.onopen = () => {
        this.closeRelay();
        const isCustom = !!(this.state.myName && this.state.myNameCustom);
        this.send({ t: 'hello', name: (this.state.myName || this.funnyName()).slice(0, 18), custom: isCustom });
        this.snd('tschau');
        this.track('online-connect', { role: 'guest', via });
        this.setState({ mode: 'guest', mp: { stage: 'guest-wait', lobby: null } });
      };
      ch.onmessage = ev => { try { this.onHostMsg(JSON.parse(ev.data)); } catch (err) { } };
      ch.onclose = () => this.netDrop('D Verbindig isch abbroche.');
    };
    await pc.setRemoteDescription(offer);
    await pc.setLocalDescription(await pc.createAnswer());
    await this.iceDone(pc);
    return this.enc(pc.localDescription);
  }
```

- [ ] **Step 4: Guest relay methods**

Add after `onHostMsg(d) { … }`:
```js
  // Command: «Spiel biitrette» — mit Vermittler zum Raumcode, susch grad zum Code iifüege.
  mpJoinPicked() {
    this.peerCode = '';
    this.setState({ mp: { stage: Component.RELAY_URL ? 'join-room' : 'join-paste' } });
  }
  // Command: «Ohne Server verbinde» bim Biitrette.
  mpJoinManual() {
    this.closeRelay();
    this.peerCode = '';
    this.setState({ mp: { stage: 'join-paste' } });
  }
  // Command: tritt em Raum bi. Was dr Vermittler bringt, wird prüeft wie en iigfüegte Code.
  mpJoinRoom() {
    if (!this.relayAvailable()) { this.guestRelayFailed('unreachable'); return; }
    const room = window.gameRelay.normalizeRoom(this.roomCode || '', Component.RELAY_PREFIX);
    if (!room) { this.setState({ mp: { stage: 'join-room', error: 'Dä Raumcode stimmt nöd — er gseht so us: TSP-1234.' } }); return; }
    this.roomCode = room;
    this.guestOffered = false;
    const relay = this.openRelayWith(e => this.onGuestRelayEvent(e));
    relay.join(room);
    this.setState({ mp: { stage: 'busy', label: 'Frag dr Vermittler…' } });
  }
  onGuestRelayEvent(e) {
    if (e.t === 'joined') { this.setState({ mp: { stage: 'busy', label: 'Warte uf dr Host…' } }); return; }
    if (e.t === 'signal') { this.relayOfferIn(e.from, e.data); return; }
    if (e.t === 'error' || e.t === 'unreachable' || e.t === 'lost' || e.t === 'closed' || e.t === 'expired') this.guestRelayFailed(e.t === 'error' ? e.code : e.t);
  }
  async relayOfferIn(from, data) {
    if (from !== 0 || this.guestOffered) return;
    if (data === 'full') { this.guestRelayFailed('full'); return; }
    let d;
    try { d = await this.dec(data); } catch (e) { return; }
    if (d.type !== 'offer' || this.guestOffered) return;
    this.guestOffered = true;
    const relay = this.relay;
    try {
      const answer = await this.answerOffer(d, 'relay');
      if (relay && this.relay === relay) relay.signal(0, answer);
    } catch (e) {
      this.guestRelayFailed('bad');
    }
  }
  guestRelayFailed(reason) {
    this.reportRelayFail(reason);
    this.closing = true; this.teardownGuest(); this.closing = false;
    this.setState({ mode: 'bot', mp: { stage: 'join-room', error: this.relayErrorText(reason) } });
  }
  // Query: d Iiladigs-URL für en Raum — s Fragment gaht nie an Server.
  roomLinkFor(room) {
    const l = (typeof window !== 'undefined' && window.location) || {};
    return (l.origin || '') + (l.pathname || '') + '#room=' + (room || '');
  }
```

- [ ] **Step 5: `#room=` in `readJoinLink`**

Replace `readJoinLink()` with:
```js
  // Command: es #join= oder #room= im URL uufnäh, s Fragment putze und uf «biitrette» stelle.
  // Verbunde wird erscht, wenn dr Spiler sälber tippt — es Link chunt vo überall.
  // gameRelay cha bim Boot no fähle (relay.js isch es Modul) — drum prüeft erscht mpJoinRoom().
  readJoinLink() {
    const l = (typeof window !== 'undefined' && window.location) || {};
    const m = (l.hash || '').match(/^#(join|room)=(.+)$/);
    if (!m) return;
    let value = '';
    try { value = decodeURIComponent(m[2]); } catch (e) { value = m[2]; }
    try { window.history.replaceState(null, '', (l.pathname || '') + (l.search || '')); } catch (e) { }
    const name = this.state.myName || this.funnyName();
    if (m[1] === 'join') {
      this.peerCode = value;
      this.setState({ myName: name, mp: { stage: 'join-paste' } });
      return;
    }
    const room = value.trim().toUpperCase();
    this.roomCode = /^TSP-\d{4}$/.test(room) ? room : '';
    this.setState({ myName: name, mp: { stage: Component.RELAY_URL ? 'join-room' : 'join-paste' } });
  }
```

- [ ] **Step 6: `closeMpPanel` closes a guest's relay**

In `closeMpPanel()`, the final `else { … }` branch: add `this.closeRelay();` as its first statement:
```js
    else { this.closeRelay(); this.teardownGuest(); try { this.pendingPc && this.pendingPc.close(); } catch (e) { } this.pendingPc = null; }
```

- [ ] **Step 7: Bundle, test, verify, commit**

Run: `scripts/bundle.sh && node scripts/sim/test-relay-flow.mjs | grep -v PASS`
Expected: no `FAIL`. Then the full verification command; expected: no `FAIL` (in particular `test-invite-link.mjs` still green).
```bash
git add "source/Tschau Sepp Online.dc.html" index.html scripts/sim/test-relay-flow.mjs
git commit -m "feat(p2p): guests join by room code or a #room= link"
```

---

### Task 4: Room screens, copy buttons, docs

**Files:**
- Modify: `source/Tschau Sepp Online.dc.html` **and** `index.html` (markup: `mpChoose` intro text; new `host-room` and `join-room` blocks right after the `mpBusy` block) — identical text in both
- Modify: `source/Tschau Sepp Online.dc.html` (renderVals multiplayer section ~:2153; new `copyRoomLink`, `copyRoomCode`, `copyWithFlag` after `copyCode()`)
- Modify: `scripts/sim/test-relay-flow.mjs`, `README.md`, `CHANGELOG.md`

**Interfaces:**
- Consumes: `mp.room`, `mp.opening`, `mp.error`, `this.roomCode`, `mpHostRelay()`, `mpHostManual()`, `mpJoinPicked()`, `mpJoinRoom()`, `mpJoinManual()`, `roomLinkFor(room)`.
- Produces renderVals keys: `mpHostRoom`, `mpRoomJoin`, `mpRoom`, `mpRoomOpening`, `mpRoomReady`, `mpCanReopen`, `mpRoomCode`, `setRoom`, `roomJoinGo`, `reopenRoom`, `hostManual`, `joinManual`, `copyRoomLink`, `copyRoomCode`, `roomLinkLabel`, `roomCodeLabel`; `mpCanStart` now also true in `host-room`; `mpJoinPick` now calls `mpJoinPicked()`.

- [ ] **Step 1: Append failing render tests**

Insert before `process.exit(failed ? 1 : 0);`:
```js
// ===== Aazeig =====
{
  // 19) Host-Raum: Code, Chnöpf, Start.
  const { c } = await hostWithRoom();
  c.state.seats = c.state.seats.concat([{ name: 'B', kind: 'remote', hand: [], said: false, status: 'ok', score: 0, rounds: 0 }]);
  const v = await attempt('renderVals', () => c.renderVals()) || {};
  check('host-room stage is shown', v.mpHostRoom === true && v.mpRoomReady === true && v.mpRoom === 'TSP-4827', JSON.stringify({ a: v.mpHostRoom, b: v.mpRoomReady, r: v.mpRoom }));
  check('start is offered in the room', v.mpCanStart === true);
  check('copy labels', v.roomLinkLabel === 'Link kopiere' && v.roomCodeLabel === 'Code kopiere');
  let written = null;
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: (s) => { written = s; return Promise.resolve(); } } } });
  v.copyRoomLink();
  check('copy link puts the room link on the clipboard', written === 'https://tschau-sepp.freax.games/#room=TSP-4827', written);
  v.copyRoomCode();
  check('copy code puts the bare room code on the clipboard', written === 'TSP-4827', written);
  c.setState({ mp: { stage: 'host-room', room: '', opening: false, error: 'Dr Raum isch abgloffe.' } });
  check('reopen is offered after a failure', c.renderVals().mpCanReopen === true);
}
{
  // 20) Gascht: Raumcode-Fäld zeigt, was abgschickt wird.
  const c = boot('#room=TSP-4827');
  const v = await attempt('renderVals', () => c.renderVals()) || {};
  check('join-room stage is shown', v.mpRoomJoin === true && v.mpRoomCode === 'TSP-4827');
  v.setRoom({ target: { value: 'tsp 1' } });
  check('typing updates the field', c.renderVals().mpRoomCode === 'tsp 1');
}
```

- [ ] **Step 2: Run to see them fail**

Run: `node scripts/sim/test-relay-flow.mjs | grep FAIL | head`
Expected: failures for cases 19–20 (`mpHostRoom` undefined etc.).

- [ ] **Step 3: Copy helpers**

After `copyCode() { … }` add:
```js
  copyRoomLink() { const room = this.state.mp && this.state.mp.room; if (room) this.copyWithFlag(this.roomLinkFor(room), 'copiedLink'); }
  copyRoomCode() { const room = this.state.mp && this.state.mp.room; if (room) this.copyWithFlag(room, 'copied'); }
  // Command: leit `text` is Clipboard und zeigt churz «Kopiert!» am Chnopf mit em Flag `flag`.
  copyWithFlag(text, flag) {
    const done = () => {
      this.setState({ mp: { ...this.state.mp, [flag]: true } });
      this.after(1600, () => { if (this.state.mp) this.setState({ mp: { ...this.state.mp, [flag]: false } }); });
    };
    try { navigator.clipboard.writeText(text).then(done, () => { }); } catch (e) { }
  }
```

- [ ] **Step 4: renderVals**

In the `// multiplayer lobby` block:
- after `mpGuestWait: stage === 'guest-wait',` add:
```js
      mpHostRoom: stage === 'host-room',
      mpRoomJoin: stage === 'join-room',
      mpRoom: (mp && mp.room) || '',
      mpRoomOpening: stage === 'host-room' && !!(mp && mp.opening),
      mpRoomReady: stage === 'host-room' && !!(mp && mp.room),
      mpCanReopen: stage === 'host-room' && !(mp && mp.room) && !(mp && mp.opening),
      mpRoomCode: this.roomCode || '',
      roomLinkLabel: mp && mp.copiedLink ? 'Kopiert!' : 'Link kopiere',
      roomCodeLabel: mp && mp.copied ? 'Kopiert!' : 'Code kopiere',
      copyRoomLink: () => this.copyRoomLink(),
      copyRoomCode: () => this.copyRoomCode(),
      setRoom: (e) => { this.roomCode = e.target.value; this.forceUpdate(); },
      roomJoinGo: () => this.mpJoinRoom(),
      reopenRoom: () => this.mpHostRelay(),
      hostManual: () => this.mpHostManual(),
      joinManual: () => this.mpJoinManual(),
```
- change `mpCanStart: stage === 'host-lobby' && …` to:
```js
      mpCanStart: (stage === 'host-lobby' || stage === 'host-room') && seats.filter(x => x.status === 'ok').length >= 2,
```
- change `mpJoinPick: () => { this.peerCode = ''; this.setState({ mp: { stage: 'join-paste' } }); },` to:
```js
      mpJoinPick: () => this.mpJoinPicked(),
```

Run `scripts/bundle.sh && node scripts/sim/test-relay-flow.mjs | grep -v PASS` — expected no `FAIL`.

- [ ] **Step 5: Markup (both files, identical)**

In the `mpChoose` block replace the intro line text
`Bis zu <b>4 Spieler</b>. Ihr tuuschet Codes us — z.B. per Chat oder Mail. Kei Server, kei Aamäldig: gspielt wird direkt vo Browser zu Browser.`
with
`Bis zu <b>4 Spieler</b>. Dr Host überchunnt en churze Raumcode, d Kollege tippe en ii. Kei Aamäldig — gspielt wird direkt vo Browser zu Browser, dr Server vermittlet nume.`

Directly after the closing `</sc-if>` of the `{{ mpBusy }}` block insert:
```html
          <sc-if value="{{ mpHostRoom }}" hint-placeholder-val="{{ false }}">
            <div style="font-size: 17px; font-weight: 800; color: #4a3416; margin-top: 16px;">Spieler ({{ lobbyCount }}/4):</div>
            <div style="display: flex; flex-direction: column; gap: 8px; margin-top: 8px;">
              <sc-for list="{{ lobbyPlayers }}" as="p" hint-placeholder-count="0">
                <div style="display: flex; align-items: center; gap: 10px; background: #fdf8ea; border: 2px solid #b8923a; border-radius: 10px; padding: 7px 14px;">
                  <span style="width: 9px; height: 9px; border-radius: 50%; background: #4c8a5c;"></span>
                  <span style="font-size: 16px; font-weight: 700; color: #4a3416;">{{ p.name }}</span>
                  <span style="font-size: 13px; font-style: italic; color: #8a7350;">{{ p.tag }}</span>
                </div>
              </sc-for>
            </div>
            <sc-if value="{{ mpRoomOpening }}" hint-placeholder-val="{{ false }}">
              <div style="font-size: 16px; color: #4a3416; margin-top: 16px; font-style: italic; text-align: center;">Frag dr Vermittler…</div>
            </sc-if>
            <sc-if value="{{ mpRoomReady }}" hint-placeholder-val="{{ false }}">
              <div style="font-size: 16px; font-weight: 800; color: #4a3416; margin-top: 16px; text-align: center;">Säg dä Code Dine Kollege:</div>
              <div style="font-family: monospace; font-size: 40px; font-weight: 900; letter-spacing: 4px; color: #7c1f26; text-align: center; margin-top: 6px;">{{ mpRoom }}</div>
              <div style="display: flex; gap: 12px; justify-content: center; margin-top: 8px; flex-wrap: wrap;">
                <button onClick="{{ copyRoomLink }}" style="font-family: inherit; font-size: 15px; font-weight: 700; color: #f6efd9; background: linear-gradient(180deg, #8a5f38, #6b4426); border: 1px solid #3a2512; border-radius: 8px; padding: 7px 18px; cursor: pointer;" style-hover="filter: brightness(1.15);">{{ roomLinkLabel }}</button>
                <button onClick="{{ copyRoomCode }}" style="font-family: inherit; font-size: 15px; font-weight: 700; color: #f6efd9; background: linear-gradient(180deg, #8a5f38, #6b4426); border: 1px solid #3a2512; border-radius: 8px; padding: 7px 18px; cursor: pointer;" style-hover="filter: brightness(1.15);">{{ roomCodeLabel }}</button>
              </div>
            </sc-if>
            <sc-if value="{{ mpCanReopen }}" hint-placeholder-val="{{ false }}">
              <button onClick="{{ reopenRoom }}" style="margin-top: 16px; width: 100%; font-family: inherit; font-size: 17px; font-weight: 800; color: #f6efd9; background: linear-gradient(180deg, #5a7ba6, #3e5a80); border: 2px solid #263a55; border-radius: 12px; padding: 12px 24px; cursor: pointer; box-shadow: 0 4px 10px rgba(0,0,0,0.35);" style-hover="filter: brightness(1.12);">Neue Raum</button>
            </sc-if>
            <sc-if value="{{ mpCanStart }}" hint-placeholder-val="{{ false }}">
              <button onClick="{{ startMp }}" style="margin-top: 18px; width: 100%; font-family: inherit; font-size: 20px; font-weight: 900; color: #f6efd9; background: linear-gradient(180deg, #c23b32, #7c1f26); border: 2px solid #4a1010; border-radius: 12px; padding: 13px 24px; cursor: pointer; box-shadow: 0 4px 10px rgba(0,0,0,0.35);" style-hover="filter: brightness(1.12); transform: translateY(-2px);">Spiel starte — {{ lobbyCount }} Spieler</button>
            </sc-if>
            <button onClick="{{ hostManual }}" style="margin-top: 14px; width: 100%; font-family: inherit; font-size: 15px; font-weight: 700; color: #4a3416; background: #fdf8ea; border: 2px solid #b8923a; border-radius: 10px; padding: 8px 14px; cursor: pointer;" style-hover="filter: brightness(0.95);">Ohne Server verbinde</button>
          </sc-if>

          <sc-if value="{{ mpRoomJoin }}" hint-placeholder-val="{{ false }}">
            <div style="margin-top: 14px;">
              <div style="font-size: 16px; font-weight: 800; color: #4a3416;">Din Name:</div>
              <div style="display: flex; gap: 8px; margin-top: 6px;">
                <input onChange="{{ setName }}" value="{{ myName }}" maxLength="18" style="flex: 1; font-family: inherit; font-size: 17px; font-weight: 700; color: #4a3416; background: #fdf8ea; border: 2px solid #b8923a; border-radius: 10px; padding: 8px 12px;">
                <button onClick="{{ randomName }}" style="font-family: inherit; font-size: 14px; font-weight: 700; color: #4a3416; background: #fdf8ea; border: 2px solid #b8923a; border-radius: 10px; padding: 8px 14px; cursor: pointer;" style-hover="filter: brightness(0.95);">Zuefall</button>
              </div>
            </div>
            <div style="font-size: 16px; font-weight: 800; color: #4a3416; margin-top: 16px;">Raumcode:</div>
            <input value="{{ mpRoomCode }}" onChange="{{ setRoom }}" maxLength="12" placeholder="TSP-1234" autocapitalize="characters" aria-label="Raumcode" style="width: 100%; margin-top: 6px; font-family: monospace; font-size: 24px; font-weight: 800; letter-spacing: 3px; text-align: center; color: #4a3416; background: #fdf8ea; border: 2px solid #b8923a; border-radius: 10px; padding: 8px 12px;">
            <button onClick="{{ roomJoinGo }}" style="margin-top: 10px; width: 100%; font-family: inherit; font-size: 18px; font-weight: 800; color: #f6efd9; background: linear-gradient(180deg, #4c8a5c, #31694a); border: 2px solid #1e4230; border-radius: 12px; padding: 12px 24px; cursor: pointer; box-shadow: 0 4px 10px rgba(0,0,0,0.35);" style-hover="filter: brightness(1.12);">Biitrette</button>
            <button onClick="{{ joinManual }}" style="margin-top: 14px; width: 100%; font-family: inherit; font-size: 15px; font-weight: 700; color: #4a3416; background: #fdf8ea; border: 2px solid #b8923a; border-radius: 10px; padding: 8px 14px; cursor: pointer;" style-hover="filter: brightness(0.95);">Ohne Server verbinde</button>
          </sc-if>
```
Apply the exact same edits to `index.html` (use a small Python replace that asserts each anchor occurs exactly once in each file).

- [ ] **Step 6: Docs**

`README.md`: in the online-play section (search `Online`/`internet`), add:
```markdown
Online games connect with a short **room code** (e.g. `TSP-4827`) or a `#room=` link:
the host opens a room, friends type the code. A small signaling relay only passes the
WebRTC handshake along — the game itself runs browser to browser. „Ohne Server verbinde"
keeps the old way of swapping codes by hand. See `docs/adr/0001-signaling-relay.md`.
```
`CHANGELOG.md` under `## [Unreleased]`:
```markdown
### Added

- Join an online game with a short room code (e.g. `TSP-4827`) or a room link instead of swapping long codes; several friends can join at once. The old code exchange stays as „Ohne Server verbinde"
```

- [ ] **Step 7: Verify and commit**

Run the full verification command and `scripts/check-dc-sync.sh`. Expected: no `FAIL`, `✓ dc-sync`.
```bash
git add "source/Tschau Sepp Online.dc.html" index.html scripts/sim/test-relay-flow.mjs README.md CHANGELOG.md
git commit -m "feat(p2p): room screens for host and guest"
```
