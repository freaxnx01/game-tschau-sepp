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
  const v2 = c.renderVals();
  check('reopen is offered after a failure', v2.mpCanReopen === true);
  check('host-room shows the error text', v2.mpError === 'Dr Raum isch abgloffe.');
}
{
  // 20) Gascht: Raumcode-Fäld zeigt, was abgschickt wird.
  const c = boot('#room=TSP-4827');
  const v = await attempt('renderVals', () => c.renderVals()) || {};
  check('join-room stage is shown', v.mpRoomJoin === true && v.mpRoomCode === 'TSP-4827');
  v.setRoom({ target: { value: 'tsp 1' } });
  check('typing updates the field', c.renderVals().mpRoomCode === 'tsp 1');
  c.setState({ mp: { stage: 'join-room', error: 'Es git kei Spiel mit dem Code.' } });
  check('join-room shows the error text', c.renderVals().mpError === 'Es git kei Spiel mit dem Code.');
}

{
  // 21) Panel zue, während s Offer no verarbeitet wird: nüt blibt hange, kei Fehler-Panel (P4).
  const { c, r } = await guestJoining();
  const offer = await c.enc({ type: 'offer', sdp: 'v=0 offer' });
  r.emit({ t: 'signal', from: 0, data: offer });
  c.closeMpPanel();
  await flush();
  check('closed panel: no open pc lingers', pcs.every(p => p.closed) && (!c.pc || c.pc.closed), JSON.stringify(pcs.map(p => p.closed)));
  check('closed panel: no answer is signalled', sigTo(r, 0).length === 0, JSON.stringify(r.sent));
  check('closed panel: the panel stays closed', c.state.mp === null && c.state.mode === 'bot', JSON.stringify(c.state.mp));
}

{
  // 22) Panel zue, während dr pc no setRemoteDescription macht und dernah abelehnt (P1).
  const SlowPc = class extends FakePc {
    async setRemoteDescription(d) { await new Promise(res => setTimeout(res, 150)); if (this.closed) throw new Error('closed'); this.remoteDescription = d; }
  };
  const { c, r } = await guestJoining();
  const offer = await c.enc({ type: 'offer', sdp: 'v=0 offer' });
  globalThis.RTCPeerConnection = SlowPc;
  r.emit({ t: 'signal', from: 0, data: offer });
  for (let i = 0; i < 50 && !pcs.length; i++) await new Promise(res => setTimeout(res, 10));
  check('the slow pc was created', pcs.length === 1);
  c.closeMpPanel();
  await flush();
  globalThis.RTCPeerConnection = FakePc;
  check('closed panel: a late rejection does not reopen the panel', c.state.mp === null, JSON.stringify(c.state.mp));
  check('closed panel: the slow pc is closed', pcs.every(p => p.closed));
  check('closed panel: no relay-fail counted', !tracked.some(t => t.n === 'relay-fail'), JSON.stringify(tracked));
}

{
  // 23) Ohni gameRelay: «biitrette» gaht zum Code iifüege; mpJoinRoom zellt kei relay-fail.
  const n = boot('', false);
  n.openMp();
  n.mpJoinPicked();
  check('no gameRelay → join goes to the paste stage', n.state.mp.stage === 'join-paste', JSON.stringify(n.state.mp));
  n.roomCode = 'TSP-4827';
  n.mpJoinRoom();
  check('no gameRelay → unreachable text shown', n.state.mp.error && n.state.mp.error.includes('Vermittler'), JSON.stringify(n.state.mp));
  check('no gameRelay → no relay-fail tracked (relay never contacted)', !tracked.some(t => t.n === 'relay-fail'), JSON.stringify(tracked));
}

{
  // 24) Host: en spöte Fehler vo re alte Iiladig schliesst dr pc vom nöiie Raum nöd (relayOffer-catch).
  const { c, r } = await hostWithRoom();
  const origEnc = c.enc.bind(c);
  let release; const gate = new Promise(res => { release = res; });
  c.enc = async (d) => { await gate; throw new Error('late failure'); };
  r.emit({ t: 'guest', peer: 1 });
  await new Promise(res => setTimeout(res, 50));
  const oldPc = c.relayPcs[1];
  // Neue Raum: neue relay-Verbindig und en nöie pc für dä glich Peer
  c.closeRelay();
  c.enc = origEnc;
  c.openRelayWith(() => {});
  const fresh = new FakePc();
  c.relayPcs[1] = fresh;
  release();
  await flush();
  check('a stale offer failure leaves the new room pc alone', c.relayPcs[1] === fresh && !fresh.closed, String(fresh.closed));
}

process.exit(failed ? 1 : 0);
