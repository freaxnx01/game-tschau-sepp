// Tests für d Titelmusig (#50): lauft im Menü, i dr Lobby und bim Rundä-Resultat
// mit normaler Luutstärki, im laufende Spiel ganz liislig (ca. 30 %). Startet erst
// nach dr erste Bedienig, lädt erst bi Bedarf, Schalter wird im localStorage gmerkt.
import fs from 'node:fs';

const INDEX = process.argv[2] || new URL('../../index.html', import.meta.url).pathname;
const html = fs.readFileSync(INDEX, 'utf8');
const src = html.match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/)[1];

// Fake-Timer: mir rüefed si sälber uf, wänn mer wänd.
let timers = [];
globalThis.setTimeout = (fn) => { timers.push(fn); return timers.length; };
globalThis.clearTimeout = (id) => { if (id) timers[id - 1] = null; };
globalThis.setInterval = () => 0;
const flushTimers = () => { const t = timers; timers = []; t.forEach(fn => fn && fn()); };

function fakeStorage({ throws = false, seed = {} } = {}) {
  const store = { ...seed };
  return {
    getItem(k) { if (throws) throw new Error('denied'); return k in store ? store[k] : null; },
    setItem(k, v) { if (throws) throw new Error('denied'); store[k] = String(v); },
    _dump: () => store,
  };
}

// Web-Audio- und <audio>-Ersatz, wo nume ufzeichnet, was passiert.
let audios = [];
let playRejects = false;
class FakeAudio {
  constructor() { this.paused = true; this.listeners = {}; this.preload = 'auto'; this.loop = false; this.src = ''; audios.push(this); }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  play() { if (playRejects) return Promise.reject(new Error('NotAllowedError')); this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
  fire(t) { (this.listeners[t] || []).forEach(fn => fn()); }
}
class FakeParam {
  constructor() { this.value = 1; this.ramps = []; }
  cancelScheduledValues() {}
  setValueAtTime(v) { this.value = v; }
  linearRampToValueAtTime(v, t) { this.ramps.push({ v, t }); this.value = v; }
}
class FakeCtx {
  constructor() { this.currentTime = 10; this.state = 'running'; this.destination = {}; }
  createGain() { return { gain: new FakeParam(), connect() {} }; }
  createMediaElementSource(el) { this.source = el; return { connect() {} }; }
  createOscillator() { return { frequency: {}, connect() {}, start() {}, stop() {} }; }
  resume() { this.state = 'running'; return Promise.resolve(); }
}
globalThis.Audio = FakeAudio;

const warnings = [];
console.warn = (...a) => warnings.push(a.join(' '));

globalThis.window = {
  innerHeight: 900, innerWidth: 1400, localStorage: fakeStorage(),
  AudioContext: FakeCtx,
  addEventListener() {}, removeEventListener() {},
};
globalThis.document = {
  addEventListener() {}, removeEventListener() {},
  querySelector: (sel) => sel === 'meta[name="tschau-sepp-music"]' ? { content: 'music/tschau-sepp-titel.mp3' } : null,
};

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

let failed = false;
function check(name, cond, detail) {
  if (cond) { console.log('PASS ' + name); return; }
  failed = true;
  console.log('FAIL ' + name + (detail ? ': ' + detail : ''));
}
function attempt(name, fn) {
  try { return fn(); }
  catch (e) { failed = true; console.log('FAIL ' + name + ': threw ' + e.message); return null; }
}
const near = (a, b) => Math.abs(a - b) < 1e-9;

function fresh(storage = fakeStorage()) {
  globalThis.window.localStorage = storage;
  audios = []; timers = []; warnings.length = 0; playRejects = false;
  const c = new Component({ startcharte: '5' });
  c.state = { ...c.state, sound: false, mode: 'bot', mySeat: 0, roundNum: 1 };
  return c;
}

// ---------- musicTarget: d Ziel-Luutstärki pro Bildschirm ----------
attempt('musicTarget', () => {
  const T = Component.musicTarget;
  check('musicTarget_menu_full', T('menu', true) === 1);
  check('musicTarget_roundEnd_full', T('roundEnd', true) === 1);
  check('musicTarget_play_ducked', T('play', true) === Component.MUSIC_DUCK);
  check('musicTarget_wish_ducked', T('wish', true) === Component.MUSIC_DUCK);
  check('musicTarget_duck_is_quiet_not_off', Component.MUSIC_DUCK > 0.2 && Component.MUSIC_DUCK < 0.4, String(Component.MUSIC_DUCK));
  for (const p of ['menu', 'play', 'wish', 'roundEnd']) check('musicTarget_off_' + p + '_silent', T(p, false) === 0);
});

// ---------- Schalter + localStorage ----------
attempt('storage', () => {
  let c = fresh();
  check('music_default_on', c.state.music === true);
  check('storedMusic_nothing_null', c.storedMusic() === null);
  c = fresh(fakeStorage({ seed: { [Component.MUSIC_KEY]: 'off' } }));
  check('storedMusic_off_false', c.storedMusic() === false);
  c = fresh(fakeStorage({ seed: { [Component.MUSIC_KEY]: 'on' } }));
  check('storedMusic_on_true', c.storedMusic() === true);
  c = fresh(fakeStorage({ seed: { [Component.MUSIC_KEY]: 'banana' } }));
  check('storedMusic_garbage_null', c.storedMusic() === null);
  c = fresh(fakeStorage({ throws: true }));
  check('storedMusic_throwing_null', c.storedMusic() === null);

  const st = fakeStorage();
  c = fresh(st);
  c.setMusic(false);
  check('setMusic_off_state', c.state.music === false);
  check('setMusic_off_saved', st._dump()[Component.MUSIC_KEY] === 'off');
  c.setMusic(true);
  check('setMusic_on_saved', st._dump()[Component.MUSIC_KEY] === 'on');

  c = fresh(fakeStorage({ throws: true }));
  c.setMusic(false);
  check('setMusic_throwingStorage_stillApplies', c.state.music === false);
});

// ---------- Erst nach dr erste Bedienig, erst bi Bedarf laade ----------
attempt('lazy', () => {
  const c = fresh();
  c.setState({ phase: 'menu' });
  c.syncMusic();
  check('noGesture_noAudioCreated', audios.length === 0, 'audios=' + audios.length);

  c.unlockMusic();
  check('gesture_createsOneAudio', audios.length === 1);
  const el = audios[0];
  check('audio_preloadNone', el && el.preload === 'none');
  check('audio_loops', el && el.loop === true);
  check('audio_srcFromMeta', el && el.src === 'music/tschau-sepp-titel.mp3', el && el.src);
  check('audio_playing', el && el.paused === false);
  check('menu_fullLevel', near(c.music.gain.gain.value, Component.MUSIC_LEVEL), String(c.music.gain.gain.value));
  const r = c.music.gain.gain.ramps.at(-1);
  check('ramp_takesAboutOneSecond', r && near(r.t - 10, Component.MUSIC_FADE) && Component.MUSIC_FADE >= 0.8 && Component.MUSIC_FADE <= 1.5);

  c.unlockMusic();
  check('secondGesture_noSecondAudio', audios.length === 1);

  c.setState({ phase: 'play' });
  check('play_ducked', near(c.music.gain.gain.value, Component.MUSIC_LEVEL * Component.MUSIC_DUCK), String(c.music.gain.gain.value));
  check('play_stillPlaying', el.paused === false);

  c.setState({ phase: 'roundEnd' });
  check('roundEnd_backUp', near(c.music.gain.gain.value, Component.MUSIC_LEVEL));
  c.setState({ phase: 'menu' });
  check('menu_backUp', near(c.music.gain.gain.value, Component.MUSIC_LEVEL));

  // Uus: abblände, denn pausiere. Sound-Effekt bliibed unberüehrt.
  c.setMusic(false);
  check('off_fadesToZero', near(c.music.gain.gain.value, 0));
  check('off_soundUntouched', c.state.sound === false);
  flushTimers();
  check('off_pausesAfterFade', el.paused === true);

  // Schnell wieder ii: kei veraltete Pause meh.
  c.setMusic(false);
  c.setMusic(true);
  flushTimers();
  check('reOn_playsAgain', el.paused === false);
  check('reOn_sameAudio', audios.length === 1);
});

attempt('storedOff', () => {
  const c = fresh();
  c.setState({ music: false });
  c.unlockMusic();
  check('storedOff_gesture_loadsNothing', audios.length === 0);
  c.setMusic(true);
  check('storedOff_thenOn_loads', audios.length === 1 && audios[0].paused === false);
});

attempt('sfxIndependent', () => {
  const c = fresh();
  c.setState({ sound: true, music: false });
  let beeps = 0;
  c.beep = () => { beeps++; };
  c.snd('play');
  check('musicOff_sfxStillPlay', beeps > 0);
});

// ---------- Luutstärki-Schieber (#55) ----------
attempt('volume', () => {
  const C = Component;
  check('vol_default_is_today', C.MUSIC_VOL_DEFAULT === 100 && fresh().state.musicVol === 100);
  check('clamp_range', C.clampMusicVol(-5) === 0 && C.clampMusicVol(250) === 100 && C.clampMusicVol('40') === 40);
  check('clamp_garbage_default', C.clampMusicVol('abc') === 100 && C.clampMusicVol(undefined) === 100);

  let st = fakeStorage();
  let c = fresh(st);
  check('storedVol_nothing_null', c.storedMusicVol() === null);
  c.setMusicVol('35');
  check('setVol_state', c.state.musicVol === 35);
  check('setVol_saved', st._dump()[C.MUSIC_VOL_KEY] === '35');
  check('storedVol_roundtrip', fresh(fakeStorage({ seed: { [C.MUSIC_VOL_KEY]: '35' } })).storedMusicVol() === 35);
  check('storedVol_throwing_null', fresh(fakeStorage({ throws: true })).storedMusicVol() === null);
  c = fresh(fakeStorage({ throws: true }));
  c.setMusicVol(20);
  check('setVol_throwingStorage_stillApplies', c.state.musicVol === 20);

  // Gain folgt em Schieber, Ducking bliibt druf, Sound-Effekt unberüehrt.
  c = fresh();
  c.setState({ phase: 'menu' });
  c.unlockMusic();
  c.setMusicVol(50);
  check('vol50_menu_gain', near(c.music.gain.gain.value, C.MUSIC_LEVEL * 0.5), String(c.music.gain.gain.value));
  const r = c.music.gain.gain.ramps.at(-1);
  check('vol_change_fast_ramp', r && near(r.t - 10, C.MUSIC_VOL_FADE));
  c.setState({ phase: 'play' });
  check('vol50_play_ducked_on_top', near(c.music.gain.gain.value, C.MUSIC_LEVEL * 0.5 * C.MUSIC_DUCK), String(c.music.gain.gain.value));
  check('vol_play_phase_change_uses_full_fade', near(c.music.gain.gain.ramps.at(-1).t - 10, C.MUSIC_FADE));
  c.setMusicVol(100);
  check('vol100_play_ducked', near(c.music.gain.gain.value, C.MUSIC_LEVEL * C.MUSIC_DUCK));
  check('vol_sfx_untouched', c.state.sound === false);
  c.setMusic(false);
  check('off_still_silent', near(c.music.gain.gain.value, 0));
  c.setMusicVol(80);
  check('off_slider_stays_silent', near(c.music.gain.gain.value, 0));
  c.setMusic(true);
  check('on_again_uses_slider', near(c.music.gain.gain.value, C.MUSIC_LEVEL * 0.8 * C.MUSIC_DUCK));
});

// ---------- Lade-Fähler: still, nume console.warn ----------
attempt('offline', () => {
  const c = fresh();
  playRejects = true;
  c.unlockMusic();
  check('playRejected_noThrow', true);
  audios[0].fire('error');
  check('loadError_warns', warnings.length >= 1, JSON.stringify(warnings));
});

await new Promise(r => queueMicrotask(r));
await Promise.resolve();
if (failed) { console.log('\nmusic tests FAILED'); process.exit(1); }
console.log('\nall music tests passed');
