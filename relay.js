// relay.js — macht relayclient.js (es ES-Modul, 1:1 vo game-rhyflitzer) für d dc-Logik
// (klassischs Script) erreichbar, wie analytics.js `window.gameAnalytics`.
// Fählt das Objekt (alte Browser, blockiert), bietet s Spiel nume dr Wäg ohni Server aa.
import { openRelay, normalizeRoom } from './relayclient.js';

window.gameRelay = { openRelay, normalizeRoom };
