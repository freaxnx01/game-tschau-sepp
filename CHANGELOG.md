# Changelog

All notable changes to this project are documented here, following
[Keep a Changelog](https://keepachangelog.com) and
[Semantic Versioning](https://semver.org).

## [Unreleased]

## [0.9.0] - 2027-01-01

### Added

- A **music volume** slider next to „♫ Musig“ sets how loud the title music is, from 0 to 100 %. It starts at the current level, is remembered across visits, is hidden while the music is off, and the quieter level during a running game still applies on top. Sound effects are not affected
- Title music, made with Suno: it plays in the menu and the lobby, gets quiet during a game and comes back up for the round result. „♫ Musig“ in the top bar switches it off and on, remembered across visits; the sound effects stay on their own switch

### Fixed

- A quick double tap could lay two cards at once. That also let the computer play an Ass after the turn had already passed to you, so it never covered it. The table now waits for the turn to pass before taking another card
- After playing an Under and picking a suit, a player could quickly lay a second card of that suit in the same turn. The turn now passes straight on after the wish

## [0.8.0] - 2026-11-28

### Added

- Join an online game with a short room code (e.g. `TSP-4827`) or a room link instead of swapping long codes; several friends can join at once. The old code exchange stays as „Ohne Server verbinde"

### Changed

- Visits on the game's own address **tschau-sepp.freax.games** are counted in the stats too, ahead of the move there.
- Visits on the upcoming short address **freax.games** are counted in the stats too, so nothing is lost when the GamesHub moves there.

## [0.7.0] - 2026-10-16

### Added

- Hover over the version number to see when the game was last updated, in your own time zone, and how long ago
- Zückerli: winning a round while the opponents hold 0 points still scores 2 points. Applies in every mode, on by default, switchable in the menu and remembered across visits

### Fixed

- The guest can paste the host's code by hand again — the join field reset itself after every keystroke since the invite link

## [0.6.0] - 2026-09-29

### Added

- Host an online game by sharing a link instead of a code: the guest opens it and the offer is already filled in, one tap from joining (#41)
- Fullscreen toggle (⛶) in the game navigation

### Fixed

- A round now ends the moment a forced 7-penalty draw makes the chain unwinnable — when the drawer holds no 7 and the winner is the very next seat, they no longer get to shed a card first, which used to cost the winner points (#33)
- Bots may now stack a 7 they drew as a penalty, exactly as a human can — a bot used to concede the round even when it had just drawn one (#33)
- The Gmüetlich bot no longer plays an Ass it cannot cover, which used to leave it drawing its way out of a hole it dug itself (#36)
- Clicking the draw pile while a penalty is being dealt out no longer counts: an 8 played as your last card, a forgotten «Tschau» or a bare Ass used to hand you two cards instead of one — and with the Ass the obligation to cover it vanished entirely (#32)

## [0.5.0] - 2026-09-17

### Added

- CPU vs CPU spectator mode — watch Gmüetlich play Gwieft with both hands face-up, from the start menu (#1)

## [0.4.0] - 2026-09-17

### Added

- Local hotseat multiplayer — two humans on one device, with a full-screen reveal gate between turns so neither sees the other's hand (#2)
- Choose how many cards each player starts with — 5 or 7 — from the start menu; the choice is remembered (#7)
- CI runs the `scripts/sim` test suites and the 36-card invariant harness on every pull request (#22)

### Changed

- React is now served from the repo instead of unpkg, so the game loads offline and without a third-party round trip (#8)

### Fixed

- A 7 drawn as a forced penalty can now be played to continue the chain — drawing is no longer treated as conceding the round (#27)

## [0.3.0] - 2026-09-10

### Added

- Debug dialog: Ctrl+Click the "Debug" button to pop it into its own window, live-updating alongside the main game (#9)
- Reshuffling the discard pile now shows a "♻ Ablagestapel neu gmischt" toast, including for the P2P guest (#13)
- Debug journal records draws (who, how many) and reshuffles (#13)

### Changed

- Reshuffling the discard pile now sends the most recently played cards to the bottom of the new draw pile, so they are no longer dealt straight back out (#13)

### Fixed

- The "Nöd optimal" tip no longer recommends a move that strands an unplayable card, such as playing an 8 and keeping a bare Ass (#17)
- Debug dialog closes on ESC, along with the Rules and confirm-leave dialogs (#9)
- Debug "Cards" tab tooltip now names who discarded a card (#9)
- Covering an Ass now draws one card per click instead of force-drawing until a cover appears, so you can look at each card and decide whether to spend a cover you already hold (e.g. the Under)
- An unservable 7-penalty (exhausted draw pile) no longer leaves the pending winner holding an empty hand with the round unresolved (#16)

## [0.2.0] - 2026-07-28

### Added

- Track per-round play journal and debug modal state

- Add debug modal shell with journal/cards tabs

- Render play journal in debug modal

- Render full-deck card-location grid in debug modal

- Add dedication line to Eric on start menu


### Documentation

- Add debug-mode design spec; capture dedication text in TODO

- Fix dedication text grammar in TODO

- Add debug-mode implementation plan

- Add debug mode and seven-chain message fix

- Add notes.md with Swiss Jass deck composition


### Fixed

- Add missing per-release version header to changelog template

- Show seven-chain count alongside draw-penalty count

- Reset debugOpen on menu return, add rank headers to card grid

- Enlarge card grid for readability

- Scale card grid modal with viewport width

- Guard playCard against cards not in the player's hand

## [0.1.1] - 2026-07-24

### Added

- Track whether player's name was manually typed


### Changed

- Extract NAME_POOL, add uniqueFunnyName() helper


### Documentation

- Add 'Widmung für Eric'; check off version-in-UI (done)

- P2P unique nicknames design (issue #4)

- P2P unique nicknames implementation plan (issue #4)


### Fixed

- Dedup auto-picked P2P nicknames on join (#4)

- Reset myNameCustom on openMp auto-fill; cap uniqueFunnyName suffix length

## [0.1.0] - 2026-07-18

### Added

- Add More Games / Source footer nav

- Link version badge to CHANGELOG on GitHub


### Fixed

- Hint no longer flags Ace-then-cover combos, defer win on finishing 7

- Center the draw/discard pair instead of stranding discard on the right

- Show draw pile card back when reshuffle keeps it drawable

