# Passport Pages

A cozy idle game. Run a tiny travel agency, send travellers around the world and fill a passport with procedurally generated stamps.

Play: serve the folder with any static server (no build step), e.g. `python -m http.server 8801`, then open `http://localhost:8801/`.

## Features
- 165 countries, 6 regions; each country is a stamp (SVG: shape, border pattern, name, date, country outline from `world-atlas@2.0.2` countries-110m via `d3@7.9.0` + `topojson-client@3.1.0`, pinned, from jsDelivr). Simple geometric motifs only, no emblems or official designs. Contested territories and dependencies were left out of the list.
- Resources: coins, travellers, reputation. Upgrades: desks, faster trips, brochures, waiting room, regional offices. Region bonus on completing all stamps of a region.
- Real-time trips plus offline progress capped at 8 hours (from timestamps).
- Flip-through passport book, stamp animation and WebAudio sound (mute toggle). `prefers-reduced-motion` respected.
- Prestige: "Renew passport" resets for a permanent multiplier.
- localStorage save, export/import of a save string.
- English (default) and Turkish; country names via `Intl.DisplayNames`.

"Visa difficulty" is a **fictional game mechanic**. It is not based on real visa policies or any real country's situation. Regions are approximate and for gameplay only.

## Balance results
`node sim/simulate.mjs` plays the real engine (`js/engine.js`) with a greedy bot. Targets: first stamp within 10 s; all 6 regions in roughly 2-4 hours of active play.

| Milestone | Active bot (checks every 2 s) | Casual (every 60 s) |
|---|---|---|
| First stamp | 7.5 s | 7.5 s |
| 10 stamps | 72 s | 2.0 min |
| 50 stamps | 11.5 min | 12 min |
| 100 stamps | 47 min | 49 min |
| 150 stamps | 1.9 h | 1.9 h |
| Oceania / N. America / S. America complete | 1.5 h / 1.9 h / 1.9 h | 1.5 h / 1.9 h / 1.9 h |
| Africa complete | 2.0 h | 2.1 h |
| Europe / Asia complete (all 6 regions) | 2.26 h | 2.30 h |

A bot that checks in only every 10 minutes finishes in about 2.5 h; the game is meant to be forgiving. Human players are less efficient than the bot, so expect roughly 2.5-3.5 h.

## Licence
Code: MIT.

Copyright (c) 2026 Passport Pages contributors

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

Third-party libraries (d3, topojson-client, world-atlas) are loaded from jsDelivr under their own licences (ISC / Natural Earth public domain).
