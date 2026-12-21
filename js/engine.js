// Passport Pages - pure game engine (no DOM, no Date.now). Shared by the browser UI and the node balance simulation.
import { COUNTRIES, REGIONS } from './data.js';

export const OFFLINE_CAP_S = 8 * 3600;
export const SAVE_VERSION = 1;

export const CFG = {
  // index = visa difficulty - 1 (fictional mechanic)
  diff: [
    { time: 7, reward: 3, travellers: 1 },
    { time: 60, reward: 6, travellers: 1 },
    { time: 160, reward: 14, travellers: 2 },
    { time: 360, reward: 36, travellers: 2 },
    { time: 900, reward: 90, travellers: 3 },
  ],
  repNeeded: [0, 6, 20, 50, 100], // reputation required to take trips of difficulty 1..5
  firstVisitMult: 4,
  startTravellers: 3,
  baseTravellerRate: 0.25,
  brochureRate: 0.1,
  baseCap: 8,
  capPerLevel: 4,
  maxDesks: 10,
  maxSpeed: 20,
  speedPerLevel: 0.08,
  repCoinBonus: 0.01,
  regionBonusCoins: 1.2, // per completed region
  regionBonusRep: 10,
  officeSpeed: 1.3,
  officeCoins: 1.25,
  starValue: 0.06,
  renewMinStamps: 40,
  cost: {
    desk: (n) => 200 * Math.pow(2.7, n - 1), // n = desks owned
    speed: (n) => 130 * Math.pow(1.8, n),
    brochure: (n) => 75 * Math.pow(1.75, n),
    cap: (n) => 30 * Math.pow(1.7, n),
    office: (i) => 1200 * Math.pow(3.3, i), // i = number of offices already owned
  },
};

export const WORLD = COUNTRIES;
export const BY_ISO = Object.fromEntries(WORLD.map((c) => [c.iso, c]));
export const REGION_COUNTRIES = REGIONS.map((_, i) => WORLD.filter((c) => c.region === i));

export function newState(clock) {
  return {
    v: SAVE_VERSION,
    clock, // ms epoch of the simulated "now"
    coins: 0,
    travellers: CFG.startTravellers,
    rep: 0,
    desks: 1,
    speed: 0,
    brochure: 0,
    cap: 0,
    offices: [], // region indices
    stamps: {}, // iso -> {t: ms, n: visits}
    regionsDone: [], // region indices with bonus claimed
    trips: [], // {iso, start, end, reward, first}
    focus: -1, // -1 = auto
    stars: 0,
    renewals: 0,
    totalStamps: 0, // lifetime stamps (all passports)
    tAcc: 0, // fractional traveller accumulator
    stats: { trips: 0, coinsEarned: 0, played: 0 },
  };
}

// ---- derived values -------------------------------------------------------
export const prestigeMult = (s) => 1 + CFG.starValue * s.stars;
export const stampCount = (s) => Object.keys(s.stamps).length;
export const travellerRate = (s) =>
  (CFG.baseTravellerRate + CFG.brochureRate * s.brochure) * Math.sqrt(prestigeMult(s));
export const travellerCap = (s) => CFG.baseCap + CFG.capPerLevel * s.cap;
export const speedMult = (s) => (1 + CFG.speedPerLevel * s.speed) * Math.sqrt(prestigeMult(s));
export const hasOffice = (s, r) => s.offices.includes(r);
export const globalCoinMult = (s) =>
  prestigeMult(s) * (1 + CFG.repCoinBonus * s.rep) * Math.pow(CFG.regionBonusCoins, s.regionsDone.length);

export function tripTime(s, c) {
  const sp = speedMult(s) * (hasOffice(s, c.region) ? CFG.officeSpeed : 1);
  return CFG.diff[c.diff - 1].time / sp;
}
export function tripReward(s, c, first) {
  const m = globalCoinMult(s) * (hasOffice(s, c.region) ? CFG.officeCoins : 1);
  return CFG.diff[c.diff - 1].reward * m * (first ? CFG.firstVisitMult : 1);
}
export const tripCost = (c) => CFG.diff[c.diff - 1].travellers;
export const allowed = (s, c) => s.rep >= CFG.repNeeded[c.diff - 1];

export function regionProgress(s, r) {
  const list = REGION_COUNTRIES[r];
  const got = list.filter((c) => s.stamps[c.iso]).length;
  return { got, total: list.length, done: got === list.length };
}

// ---- dispatching ------------------------------------------------------------
function pickDestination(s, travellersLeft) {
  const busy = new Set(s.trips.map((t) => t.iso));
  const ok = (c) => allowed(s, c) && tripCost(c) <= travellersLeft && !busy.has(c.iso);
  const fresh = WORLD.filter((c) => !s.stamps[c.iso] && ok(c));
  if (fresh.length) {
    const pool = s.focus >= 0 && fresh.some((c) => c.region === s.focus) ? fresh.filter((c) => c.region === s.focus) : fresh;
    // prefer lowest difficulty so rep unlocks the harder ones; stable order by list index
    let best = pool[0];
    for (const c of pool) if (c.diff < best.diff) best = c;
    return best;
  }
  // everything reachable is stamped: run souvenir trips for coins (best coins per second)
  let best = null,
    bestV = -1;
  for (const c of WORLD) {
    if (!s.stamps[c.iso] || !ok(c)) continue;
    const v = tripReward(s, c, false) / tripTime(s, c) / tripCost(c);
    if (v > bestV) (bestV = v), (best = c);
  }
  return best;
}

function dispatch(s) {
  let guard = 0;
  while (s.trips.length < s.desks && guard++ < 20) {
    const c = pickDestination(s, s.travellers);
    if (!c) break;
    const first = !s.stamps[c.iso];
    s.travellers -= tripCost(c);
    const d = tripTime(s, c);
    s.trips.push({ iso: c.iso, start: s.clock, end: s.clock + d * 1000, reward: tripReward(s, c, first), first });
  }
}

// ---- stepping -----------------------------------------------------------------
// events: array pushed with {type:'stamp'|'region'|'trip', ...}
function completeTrips(s, events) {
  for (let i = s.trips.length - 1; i >= 0; i--) {
    const t = s.trips[i];
    if (t.end > s.clock + 1e-6) continue;
    s.trips.splice(i, 1);
    const c = BY_ISO[t.iso];
    s.coins += t.reward;
    s.stats.coinsEarned += t.reward;
    s.stats.trips++;
    const prev = s.stamps[t.iso];
    if (!prev) {
      s.stamps[t.iso] = { t: t.end, n: 1 };
      s.totalStamps++;
      s.rep += c.diff;
      events.push({ type: 'stamp', iso: t.iso, reward: t.reward, t: t.end });
      const rp = regionProgress(s, c.region);
      if (rp.done && !s.regionsDone.includes(c.region)) {
        s.regionsDone.push(c.region);
        s.rep += CFG.regionBonusRep;
        events.push({ type: 'region', region: c.region });
      }
    } else {
      prev.n++;
      events.push({ type: 'trip', iso: t.iso, reward: t.reward });
    }
  }
}

// Advance the simulation by `sec` seconds (sub-stepped; safe for large values).
export function advance(s, sec, events = []) {
  let left = sec;
  const STEP = 0.5;
  while (left > 1e-9) {
    const dt = Math.min(STEP, left);
    left -= dt;
    s.clock += dt * 1000;
    s.stats.played += dt;
    const cap = travellerCap(s);
    if (s.travellers < cap) {
      s.tAcc += travellerRate(s) * dt;
      const whole = Math.floor(s.tAcc);
      if (whole > 0) {
        s.tAcc -= whole;
        s.travellers = Math.min(cap, s.travellers + whole);
      }
    } else s.tAcc = 0;
    completeTrips(s, events);
    dispatch(s);
  }
  return events;
}

// ---- upgrades ---------------------------------------------------------------------
export function upgradeList(s) {
  const list = [
    { id: 'desk', level: s.desks, max: CFG.maxDesks, cost: CFG.cost.desk(s.desks) },
    { id: 'speed', level: s.speed, max: CFG.maxSpeed, cost: CFG.cost.speed(s.speed) },
    { id: 'brochure', level: s.brochure, max: 30, cost: CFG.cost.brochure(s.brochure) },
    { id: 'cap', level: s.cap, max: 15, cost: CFG.cost.cap(s.cap) },
  ];
  for (let r = 0; r < REGIONS.length; r++) {
    list.push({
      id: 'office' + r,
      region: r,
      level: hasOffice(s, r) ? 1 : 0,
      max: 1,
      cost: CFG.cost.office(s.offices.length),
    });
  }
  for (const u of list) {
    u.maxed = u.level >= u.max;
    u.cost = Math.ceil(u.cost);
    u.affordable = !u.maxed && s.coins >= u.cost;
  }
  return list;
}

export function buy(s, id) {
  const u = upgradeList(s).find((x) => x.id === id);
  if (!u || u.maxed || s.coins < u.cost) return false;
  s.coins -= u.cost;
  if (id === 'desk') s.desks++;
  else if (id === 'speed') s.speed++;
  else if (id === 'brochure') s.brochure++;
  else if (id === 'cap') s.cap++;
  else s.offices.push(u.region);
  dispatch(s);
  return true;
}

// ---- prestige -----------------------------------------------------------------------
export function renewPreview(s) {
  const gain = Math.floor(stampCount(s) / 6) + 3 * s.regionsDone.length;
  return { gain, can: stampCount(s) >= CFG.renewMinStamps, newMult: 1 + CFG.starValue * (s.stars + gain) };
}
export function renew(s) {
  const p = renewPreview(s);
  if (!p.can) return false;
  const keep = { clock: s.clock, stars: s.stars + p.gain, renewals: s.renewals + 1, totalStamps: s.totalStamps, lang: s.lang };
  const fresh = newState(s.clock);
  Object.assign(s, fresh, keep);
  dispatch(s);
  return true;
}

// ---- save / load ----------------------------------------------------------------------
const num = (x, lo, hi, d = 0) => (Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
export function sanitize(raw, clock) {
  if (!raw || typeof raw !== 'object' || raw.v !== SAVE_VERSION) throw new Error('bad save');
  const s = newState(clock);
  s.clock = num(raw.clock, 0, 4e12, clock);
  s.coins = num(raw.coins, 0, 1e18);
  s.travellers = num(raw.travellers, 0, 1e6, CFG.startTravellers);
  s.rep = num(raw.rep, 0, 1e6);
  s.desks = Math.round(num(raw.desks, 1, CFG.maxDesks, 1));
  s.speed = Math.round(num(raw.speed, 0, CFG.maxSpeed));
  s.brochure = Math.round(num(raw.brochure, 0, 30));
  s.cap = Math.round(num(raw.cap, 0, 15));
  s.offices = (Array.isArray(raw.offices) ? raw.offices : []).filter((r, i, a) => Number.isInteger(r) && r >= 0 && r < 6 && a.indexOf(r) === i);
  s.regionsDone = (Array.isArray(raw.regionsDone) ? raw.regionsDone : []).filter((r, i, a) => Number.isInteger(r) && r >= 0 && r < 6 && a.indexOf(r) === i);
  if (raw.stamps && typeof raw.stamps === 'object')
    for (const [k, v] of Object.entries(raw.stamps))
      if (BY_ISO[k] && v && typeof v === 'object') s.stamps[k] = { t: num(v.t, 0, 4e12, s.clock), n: Math.round(num(v.n, 1, 1e9, 1)) };
  s.trips = (Array.isArray(raw.trips) ? raw.trips : [])
    .filter((t) => t && BY_ISO[t.iso])
    .slice(0, s.desks)
    .map((t) => ({ iso: t.iso, start: num(t.start, 0, 4e12, s.clock), end: num(t.end, 0, 4e12, s.clock), reward: num(t.reward, 0, 1e15), first: !!t.first }));
  s.focus = Math.round(num(raw.focus, -1, 5, -1));
  s.stars = Math.round(num(raw.stars, 0, 1e6));
  s.renewals = Math.round(num(raw.renewals, 0, 1e6));
  s.totalStamps = Math.round(num(raw.totalStamps, 0, 1e9));
  s.tAcc = num(raw.tAcc, 0, 1);
  s.stats = { trips: Math.round(num(raw.stats && raw.stats.trips, 0, 1e12)), coinsEarned: num(raw.stats && raw.stats.coinsEarned, 0, 1e18), played: num(raw.stats && raw.stats.played, 0, 1e12) };
  return s;
}
