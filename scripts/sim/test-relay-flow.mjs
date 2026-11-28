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
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setTimeout(r, 10)); }; // Zit statt setImmediate: d Kompression i enc/dec brucht echt Zit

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
  // 5b) Dr Gascht macht dr Vermittler i ch.onopen zue, grad vor em hello: left chunnt vor hello.
  const { c, r } = await hostWithRoom();
  r.emit({ t: 'guest', peer: 1 });
  await flush();
  const pc = c.relayPcs[1];
  pc.chan.open();
  r.emit({ t: 'left', peer: 1 });
  check('an open pc survives left before hello', !pc.closed && c.relayPcs[1] === pc);
  pc.chan.recv({ t: 'hello', name: 'Eichle-Elvira', custom: false });
  check('the late hello still seats the guest', c.state.seats.length === 2);
  check('and the pc is no longer pending', !pc.closed && !c.relayPcs[1]);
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
