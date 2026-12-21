// Balance simulation: node sim/simulate.mjs [--json]
// A bot plays the real engine. "active" checks in every 2 s and spends coins greedily;
// "casual" checks in every 60 s; "idle" checks in every 10 min (offline cap not applied: shows pure engine pacing).
import { newState, advance, buy, upgradeList, stampCount, regionProgress, REGION_COUNTRIES, WORLD } from '../js/engine.js';
import { REGIONS } from '../js/data.js';

const weights = { desk: 1.0, speed: 0.85, brochure: 0.9, cap: 2.5 };

function bot(s) {
  // Save for the best-value upgrade (lowest weighted cost), buy when affordable. Repeat.
  for (let k = 0; k < 20; k++) {
    const ups = upgradeList(s).filter((u) => !u.maxed);
    const starved = s.travellers < 1.5 && s.trips.length < s.desks;
    let best = null;
    for (const u of ups) {
      let w = weights[u.id] ?? 1.15; // offices
      if (u.id === 'brochure' && starved) w = 0.3;
      if (u.id === 'cap' && s.travellers >= travellerCapNow(s) - 1) w = 0.8;
      if (u.id === 'desk' && s.travellers < s.desks * 1.2 && s.brochure < s.desks) w = 1.6;
      const score = u.cost * w;
      if (!best || score < best.score) best = { u, score };
    }
    if (!best || !buy(s, best.u.id)) break;
  }
}
function travellerCapNow(s) {
  return 8 + 4 * s.cap;
}

function run(checkEvery, limitH = 12) {
  const s = newState(Date.UTC(2026, 0, 1));
  const ms = { first: null, regions: {}, stamps: {}, all: null };
  const marks = [10, 25, 50, 100, 150];
  let t = 0;
  const limit = limitH * 3600;
  while (t < limit) {
    advance(s, checkEvery);
    t += checkEvery;
    bot(s);
    const n = stampCount(s);
    if (ms.first === null && n >= 1) ms.first = t;
    for (const m of marks) if (ms.stamps[m] === undefined && n >= m) ms.stamps[m] = t;
    REGIONS.forEach((r, i) => {
      if (ms.regions[r] === undefined && regionProgress(s, i).done) ms.regions[r] = t;
    });
    if (n >= WORLD.length) {
      ms.all = t;
      break;
    }
  }
  // fine-grained first stamp (checkEvery granularity can overshoot)
  if (ms.first !== null) {
    const f = newState(Date.UTC(2026, 0, 1));
    let tt = 0;
    while (stampCount(f) < 1 && tt < 60) advance(f, 0.5), (tt += 0.5);
    ms.first = tt;
  }
  const allRegions = Math.max(...Object.values(ms.regions), 0);
  return { ms, desks: s.desks, speed: s.speed, brochure: s.brochure, cap: s.cap, offices: s.offices.length, stamps: stampCount(s), allRegions: Object.keys(ms.regions).length === 6 ? allRegions : null, total: WORLD.length };
}

const fmt = (sec) => (sec == null ? 'n/a' : sec < 120 ? sec.toFixed(1) + ' s' : sec < 7200 ? (sec / 60).toFixed(1) + ' min' : (sec / 3600).toFixed(2) + ' h');
const out = {};
for (const [name, every] of [['active', 2], ['casual', 60], ['idle', 600]]) out[name] = run(every);

if (process.argv.includes('--json')) console.log(JSON.stringify(out, null, 1));
else {
  console.log(`Countries: ${WORLD.length}; per region: ${REGION_COUNTRIES.map((l, i) => REGIONS[i] + '=' + l.length).join(', ')}`);
  for (const [name, r] of Object.entries(out)) {
    console.log(`\n== ${name} player ==`);
    console.log(`first stamp: ${fmt(r.ms.first)}`);
    for (const [m, t] of Object.entries(r.ms.stamps)) console.log(`${m} stamps: ${fmt(t)}`);
    for (const g of REGIONS) console.log(`region ${g}: ${fmt(r.ms.regions[g])}`);
    console.log(`ALL 6 REGIONS: ${fmt(r.allRegions)}  (all ${r.total} stamps: ${fmt(r.ms.all)})`);
    console.log(`final build: desks ${r.desks}, speed ${r.speed}, brochure ${r.brochure}, waiting room ${r.cap}, offices ${r.offices}`);
  }
}
