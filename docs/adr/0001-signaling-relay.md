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
