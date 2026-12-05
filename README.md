# Tschau Sepp 🌹🛡️🌰🔔

The classic **Swiss card game** — a Mau-Mau / Uno-style game with authentic
**Jasskarten** (36 cards, suits *Rose · Schilte · Eichle · Schälle*). Play
**solo against the computer** (two AI difficulty levels) or **online with 2–4
players** (serverless peer-to-peer). Coaching/hint system, multi-round scoring,
synthesized sound effects, a title song, and a fully Swiss-German (Schwiizerdütsch) interface.

**▶️ Play it: https://github.freaxnx01.ch/game-tschau-sepp/**

## How to Play

Match the top discard card by **suit** or **rank**. Can't (or won't) play? Draw one —
if it fits you may play it, otherwise pass. First to empty their hand wins the round
and scores the value of the opponent's remaining cards. If those are worth 0, the win
still scores 2 points — the *Zückerli* (on by default, can be switched off in the menu).

| Card | Effect |
| --- | --- |
| **7** | Opponent draws 2 — *stackable* (2 → 4 → 6 …) by answering with another 7 |
| **8** | Opponent is skipped — you play again. You can't finish on an 8 |
| **Under** (Joker) | Playable on anything; you wish for a colour the next card must match |
| **Ass** | Must be "decked": cover it with another Ass, the same suit, or an Under — else draw until you can. You can't finish on a bare Ass |
| **Last card** | Press **Tschau!** *before* playing your second-to-last card, or take 2 penalty cards. The winning card is announced **Sepp!** |

**Scoring:** Ass 11 · Banner 10 · Künig 4 · Ober 3 · Under 2. Rounds and points
accumulate; the starter alternates each round.

**Difficulty:** *Gmüetlich* (easy — plays randomly, sometimes forgets to say Tschau) ·
*Gwieft* (smart — hoards Unders, blocks with 7s, plays for double turns, dumps
high-value cards). Stuck? Hit **Tipp?** for the best move; a coach also flags clearly
suboptimal plays.

## Online Multiplayer (2–4 players)

Play with up to three friends with no backend — signaling is manual copy-paste,
gameplay runs peer-to-peer over WebRTC in a **star topology** with the host as the
authoritative game state:

1. The host clicks **Spiel erstelle** and generates **one offer code per joining player**.
2. Each guest clicks **Spiel biitrette**, pastes the offer, and returns an **answer code**.
3. The host pastes each answer back — connected guests run directly against the host over
   an `RTCDataChannel`, and the host relays game snapshots to everyone.

Everyone picks a **display name** (funny defaults suggested) and sees a **player overview**.
Offer codes are valid for **10 minutes** (a countdown is shown) and can be regenerated. You
can **leave with a confirmation** (the others are notified), and there's a **history of
cards played since your last turn** so you never lose track in a bigger table.

Online games connect with a short **room code** (e.g. `TSP-4827`) or a `#room=` link:
the host opens a room, friends type the code. A small signaling relay only passes the
WebRTC handshake along — the game itself runs browser to browser. „Ohne Server verbinde"
keeps the old way of swapping codes by hand. See `docs/adr/0001-signaling-relay.md`.

Signaling codes travel however you like (chat, email). Connectivity uses Google's public
**STUN** servers only. Note: STUN-only can fail behind strict/symmetric NATs (some
corporate networks) — a TURN server or a tiny signaling service would fix that, but it's
out of scope for this static deployment.

## Tech

- **Single self-contained page.** `index.html` is the complete game — markup, styles,
  game logic, card art, and the component runtime, all inlined into one file. No build
  step, no server, no bundling.
- **No external asset files** apart from the song in `music/`. Every card face, suit symbol, and card back is generated
  at runtime as inline SVG; every sound effect is synthesized with the Web Audio API. Network
  dependencies are limited to the *Vollkorn* web font from Google Fonts (falls back to
  Georgia offline) and, for online play, Google's public STUN servers.

- **Music.** `music/` holds the title song (`tschau-sepp-titel.mp3`, 96 kbit/s,
  loudness-normalized). It loads only when it first plays, after the first click or key
  press, and loops. It plays at full level in the menu, the lobby and the round result and
  drops to about 30 % during a game. „♫ Musig“ in the top bar switches it on or off
  (remembered in the browser); the sound effects have their own switch. Offline it stays
  silent.

## Running Locally

`index.html` is fully self-contained, so you can just open it directly in a browser
(it even works from `file://`) — or, to mirror production, serve it over HTTP:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

## Datenschutz / Privacy

**Deutsch.** Dieses Spiel zählt Besuche und Spielereignisse (Spielstart, Rundenstart,
Rundenende, Online-Verbindung) mit **Umami**, selbst gehostet auf einem Server in
**Deutschland** (`stats.freaxnx01.ch`). Es werden keine Cookies gesetzt und keine
personenbezogenen Daten gespeichert — keine Verbindungscodes. Bei Online-Spielen werden
pro Runde der Punktestand und die automatisch vergebenen Spitznamen (z. B. „Turbo-Sepp“)
übermittelt; selbst eingegebene Namen werden nur als „custom“ gezählt. Die
IP-Adresse wird nicht gespeichert, sondern nur kurzzeitig für die Bestimmung von Land und
Region verwendet. Wird das Skript blockiert (z. B. durch einen Adblocker), läuft das
Spiel unverändert weiter.

**English.** This game counts visits and game events (game start, round start, round end,
online connection) with **Umami**, self-hosted on a server in **Germany**
(`stats.freaxnx01.ch`). No cookies are set and no personal data is stored — no connection
codes. In online games, each round sends the score and the auto-generated nicknames
(e.g. "Turbo-Sepp"); names typed in by players are only counted as "custom". The IP
address is not stored; it is used only transiently to look up country and region. If the script is blocked (e.g. by an ad blocker), the game
runs exactly as before.

## Source & Maintenance

`index.html` is a bundled artifact. The original, editable source lives in `source/`:

- `source/Tschau Sepp Online.dc.html` — an HTML "Design Component": the template plus a
  `Component` logic class in a script tag. It references `./support.js` relatively.
- `source/support.js` — the component runtime (generated from a TypeScript build; do not
  edit by hand).

To change the game, edit the source, open the `.dc.html` locally to test, then
re-generate a self-contained `index.html` (inline `support.js` into the file). Deploying
the two source files side by side (an `index.html` next to `support.js` with the relative
`./support.js` reference intact) also works.

## Provenance & Credits

Designed by **Claude Design** and delivered as a self-contained publish package. The
game logic, rules, AI, artwork, and Swiss-German copy are the designer's; this repo was
assembled by [Claude Code](https://claude.com/claude-code) to publish the handoff on the
web.

Musik: made with Suno (freaxnx01).
