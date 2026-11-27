# Online games by room code via the signaling relay — design

Date: 2026-11-27 · Status: approved in chat

Port of game-rhyflitzer's room-code relay (#1198, squash `f914df8`) to Tschau Sepp.
Rhyflitzer's ADR 0001 (`docs/adr/0001-own-signaling-relay.md`) and its wire contract
(`docs/relay-protocol.md`) are the source of truth for the relay itself; this spec only
covers what changes in this game.

## Goal

A guest joins an online game by typing one short room code (`TSP-4827`) or opening a
`#room=TSP-4827` link, instead of swapping WebRTC offer/answer codes by hand. The relay at
`wss://relay.freaxnx01.ch/` (repo `freaxnx01/p2p-relay`, live since 2026-11-25) only
carries the existing offer/answer strings. Once a data channel is open, game traffic is
peer-to-peer exactly as today. Game messages, host authority and the 2–4 player limit do
not change.

**Success:** host opens a room and sees a code; up to 3 guests join with that code (also
concurrently) and land in the existing lobby; the manual code exchange still works and is
always one tap away.

## Decisions

| # | Decision |
|---|---|
| D1 | Relay is signaling only. Nothing switches automatically between relay and manual. |
| D2 | Manual exchange stays, always visible as „Ohne Server verbinde". |
| D3 | `RELAY_URL = 'wss://relay.freaxnx01.ch/'`, `RELAY_GAME = 'tschau-sepp'`, `RELAY_PREFIX = 'TSP'`. Empty URL disables the relay. |
| D4 | Invite link carries the room code: `#room=TSP-4827`. Old `#join=<offer>` links keep working (manual join stage). The manual lobby keeps its `#join=` link. |
| D5 | `relayclient.js` is copied byte-for-byte from game-rhyflitzer `f914df8` and never edited here. `relay.js` (module) exposes `window.gameRelay = { openRelay, normalizeRoom }`, mirroring `window.gameAnalytics`. No `gameRelay` → only the manual route is offered. |
| D6 | All UI text in Swiss German, like the rest of the game. |
| D7 | No room codes or names in analytics. |

## UX and flow

**Host** — „Mit Kollege über s Internet spiele" → „Spiel eröffne":

- Opens a room immediately („Frag dr Vermittler…"), then shows the code large
  (**`TSP-4827`**, „Säg dä Code Dine Kollege") with „Link kopiere" (`…/#room=TSP-4827`) and
  „Code kopiere".
- Each joining guest is offered automatically; up to 3 guests, concurrently. Seat list and
  „Spiel starte" as today.
- „Ohne Server verbinde" (always visible) closes the room and switches to today's manual
  lobby.

**Guest** — „Spiel biitrette":

- „Raumcode:" field + „Biitrette". Input is forgiving via `normalizeRoom`
  (`tsp4827`, `4827` → `TSP-4827`).
- „Ohne Server verbinde" → today's paste field.
- `#room=TSP-4827` opens this stage with the code prefilled; nothing connects until
  „Biitrette" (same rule as `#join=`). The fragment is cleared via `history.replaceState`.

**Errors** (each with „Ohne Server verbinde" beside it):

| Cause | Text |
|---|---|
| relay unreachable / lost | „Dr Vermittler isch grad nöd erreichbar." |
| `no-room` | „Es git kei Spiel mit dem Code." |
| `full` (relay or host) | „S Spiel isch scho voll (max. 4 Spiler)." |
| `expired` (60 min lobby) | host: „Dr Raum isch abgloffe" + „Neue Raum" |
| `closed` (host left) | guest: „Dr Gastgeber het dr Raum zuegmacht." |

**Relay lifetime:** guest closes its relay socket in `ch.onopen`; host closes it at
„Spiel starte", on „Ohne Server verbinde", and in every teardown path.

## Code structure

New files (static, no build):

- `relayclient.js` — verbatim copy, header comment names the source commit.
- `relay.js` — `<script type="module">` importing `openRelay`, `normalizeRoom` and setting
  `window.gameRelay`.

dc logic (`source/Tschau Sepp Online.dc.html` → `scripts/bundle.sh`):

- Constants per D3.
- **Host `mpHostRelay()`**: `openRelay(...)`, `create(3)`; `created` → `mp.room`;
  `guest{peer}` → new `pc` + data channel, offer → `enc()` → `signal(peer, code)`,
  kept in `this.relayPcs[peer]`; `signal{from}` → `dec()` must yield an `answer` and
  `from` must be in `relayPcs` → `setRemoteDescription`; `left{peer}` → close that
  pending `pc`.
- **Guest `mpJoinRoom()`**: `join(room)`; first `signal` → `dec()` must yield an `offer`
  → same answer path as `mpJoin()` → `signal(0, answer)`. Later offers are ignored.
- **Shared**: `newPc`, `iceDone`, `enc`/`dec`, `onGuestMsg`, `hello`. `onGuestMsg`'s
  `hello` takes the pc from `ch._pc` instead of the single `pendingPc`, so several
  guests can connect at once; the manual path sets `ch._pc` the same way.
- New `mp.stage` values `host-room` and `join-room`; `host-lobby` / `join-paste` become the
  manual route. „Spiel eröffne" goes to `host-room` when `gameRelay` and `RELAY_URL` exist,
  else to `host-lobby`.
- `readJoinLink()` also handles `#room=`.
- `teardownAll`, `resetToMenu`, `closeMpPanel`, `mpStartGame` also close the relay.

Markup: two new stages and the „Ohne Server verbinde" buttons — hand-edited into both
`source/…dc.html` and `index.html` (bundle.sh does not sync markup). `relay.js` is loaded
in both files' `<head>`.

Docs: `docs/adr/0001-signaling-relay.md` (short, refers to Rhyflitzer ADR 0001, records
D3/D5), `AGENT-NOTES.md` (don't edit `relayclient.js`; every relay payload goes through
`dec()`), README, CHANGELOG.

## Validation

- `relayclient.js` rebuilds each frame field by field (`parseFrame`).
- Every `signal.data` goes through `dec()`. Host accepts only `answer` from a peer it
  created a pc for; guest accepts exactly one `offer`. Everything else is dropped and
  counted in the relay's `bad`.
- Room codes go through `normalizeRoom` and must match `^TSP-\d{4}$` before any `join`.
  An invalid `#room=` value opens the empty input.

## Analytics

- `online-connect` gains `via: 'relay' | 'manual'`.
- New `relay-fail` `{ reason: 'unreachable' | 'no-room' | 'full' | 'expired' | 'lost' }`.

## Testing

`scripts/sim/`, picked up by CI's existing `test-*.mjs` loop:

- `test-relayclient.mjs` — Rhyflitzer's `tests/relayclient.test.mjs` cases adapted to this
  runner (FakeWs).
- `test-relay-flow.mjs` — dc logic against a FakeRelay (via `window.gameRelay`) and a fake
  `RTCPeerConnection`:
  - host gets a room code;
  - guest join → host signals an offer; the answer reaches that peer's pc;
  - two guests concurrently;
  - garbage / wrong type / unknown peer never answered;
  - unreachable relay → manual route offered;
  - `no-room` / `full` messages;
  - `#room=` prefills and does not connect; invalid `#room=` → empty input;
  - old `#join=` still opens the manual stage;
  - relay closed after `ch.onopen` (guest) and at „Spiel starte" (host);
  - no `gameRelay` → „Spiel eröffne" goes to the manual lobby.
- Existing tests (invite link, paste) stay green unchanged.

Not testable here: a real WebRTC handshake through the relay. Per this repo's practice the
release ships on sim-suite evidence.

## Out of scope

- Changes to the relay server or protocol.
- Automatic fallback from relay to manual.
- Reconnect after a dropped game connection.
