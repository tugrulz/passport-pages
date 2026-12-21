import { REGIONS } from './data.js';
import * as E from './engine.js';
import { t, setLang, getLang, STR, countryName, fmtNum, fmtDur, fmtStampDate } from './i18n.js';
import { stampSVG } from './stamp.js';
import * as A from './audio.js';

const $ = (id) => document.getElementById(id);
const SAVE_KEY = 'passportPages.save.v1';
const SET_KEY = 'passportPages.settings.v1';
const REDUCED = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const PER_PAGE = 6;

// ---- settings / state --------------------------------------------------------
let settings = { lang: 'en', muted: false };
try { Object.assign(settings, JSON.parse(localStorage.getItem(SET_KEY) || '{}')); } catch { /* ignore */ }
setLang(settings.lang);
A.setMuted(settings.muted);

let S;
let lastTick = Date.now();
let startStamps = 0, startCoins = 0;
const fresh = new Map(); // iso -> time of stamping (for animation)
let page = 0;
let outlines = {}; // iso -> {d, t}
let book = [];

function saveSettings() { try { localStorage.setItem(SET_KEY, JSON.stringify(settings)); } catch { /* ignore */ } }
function persist() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ state: S, savedAt: Date.now() })); } catch { /* storage full or blocked */ }
}
function encodeSave() { return 'PP1:' + btoa(unescape(encodeURIComponent(JSON.stringify({ state: S, savedAt: Date.now() })))); }
function decodeSave(str) {
  str = str.trim();
  if (!str.startsWith('PP1:')) throw new Error('prefix');
  return JSON.parse(decodeURIComponent(escape(atob(str.slice(4)))));
}

function loadObj(obj, now) {
  const savedAt = Math.min(Number.isFinite(obj.savedAt) ? obj.savedAt : now, now);
  const s = E.sanitize(obj.state, savedAt);
  s.clock = Math.min(s.clock, now);
  const away = Math.max(0, Math.min((now - savedAt) / 1000, E.OFFLINE_CAP_S));
  const before = { coins: s.coins, stamps: E.stampCount(s) };
  if (away > 0) E.advance(s, away);
  // line the simulated clock up with the wall clock again (matters when the cap cut time off)
  const shift = now - s.clock;
  s.clock += shift;
  for (const tr of s.trips) { tr.start += shift; tr.end += shift; }
  return { s, away, gainedCoins: s.coins - before.coins, gainedStamps: E.stampCount(s) - before.stamps, rawAway: (now - savedAt) / 1000 };
}

function init() {
  const now = Date.now();
  let res = null;
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) res = loadObj(JSON.parse(raw), now);
  } catch { res = null; }
  if (res) {
    S = res.s;
    if (res.away > 60) {
      $('w-title').textContent = t('welcomeBack');
      $('w-text').textContent = t('away', fmtDur(res.rawAway)) + ' ' + t('gained', fmtNum(res.gainedCoins), res.gainedStamps);
      $('w-cap').textContent = res.rawAway > E.OFFLINE_CAP_S ? t('awayCap') : '';
      $('dlg-welcome').showModal();
    }
  } else S = E.newState(now);
  lastTick = now;
  startStamps = E.stampCount(S);
  buildBook();
  applyLang();
  const lastStamp = Object.entries(S.stamps).sort((a, b) => b[1].t - a[1].t)[0];
  if (lastStamp) page = pageOf(lastStamp[0]);
  loadGeo();
  renderAll();
  setInterval(tick, 250);
  setInterval(persist, 10000);
  addEventListener('pagehide', persist);
  document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); else tick(); });
}

// ---- geography (outlines from world-atlas) -----------------------------------------
async function loadGeo() {
  if (!window.d3 || !window.topojson) return;
  try {
    const topo = await (await fetch('https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json')).json();
    const fc = window.topojson.feature(topo, topo.objects.countries);
    for (const f of fc.features) {
      const num = String(f.id || '').padStart(3, '0');
      const c = E.WORLD.find((x) => x.num === num);
      if (!c) continue;
      const [lon] = window.d3.geoCentroid(f);
      const proj = window.d3.geoNaturalEarth1().rotate([-lon, 0]).scale(100).translate([0, 0]);
      const path = window.d3.geoPath(proj);
      const d = path(f);
      const [[x0, y0], [x1, y1]] = path.bounds(f);
      if (!d || !isFinite(x0 + x1 + y0 + y1)) continue;
      const bw = Math.max(x1 - x0, 1e-3), bh = Math.max(y1 - y0, 1e-3);
      outlines[c.iso] = {
        d,
        t: (w, h) => {
          const k = Math.min(w / bw, h / bh);
          return `translate(${(w / 2 - (k * (x0 + x1)) / 2).toFixed(2)} ${(h / 2 - (k * (y0 + y1)) / 2).toFixed(2)}) scale(${k.toFixed(4)})`;
        },
      };
    }
    stampCache.clear();
    renderPage();
  } catch { /* offline: stamps simply draw without outlines */ }
}

// ---- book ---------------------------------------------------------------------------
function buildBook() {
  book = [];
  E.REGION_COUNTRIES.forEach((list, r) => {
    const sorted = [...list].sort((a, b) => countryName(a).localeCompare(countryName(b), getLang()));
    for (let i = 0; i < sorted.length; i += PER_PAGE) book.push({ region: r, list: sorted.slice(i, i + PER_PAGE), idx: i / PER_PAGE, of: Math.ceil(sorted.length / PER_PAGE) });
  });
}
const pageOf = (iso) => Math.max(0, book.findIndex((p) => p.list.some((c) => c.iso === iso)));
const stampCache = new Map();
function stampHTML(c) {
  const st = S.stamps[c.iso];
  const key = c.iso + getLang() + st.t + (outlines[c.iso] ? 1 : 0);
  let h = stampCache.get(key);
  if (!h) { h = stampSVG(c, countryName(c), fmtStampDate(st.t), outlines[c.iso], 'p'); stampCache.set(key, h); }
  return h;
}
const pips = (n) => '●'.repeat(n) + '○'.repeat(5 - n);

function renderPage(dir) {
  const el = $('page'), p = book[page];
  const rp = E.regionProgress(S, p.region);
  const now = Date.now();
  let html = `<div class="hd"><h3>${STR[getLang()].regions[p.region]}</h3><span>${t('stampsOf', rp.got, rp.total)}</span></div><div class="grid">`;
  for (const c of p.list) {
    const name = countryName(c);
    if (S.stamps[c.iso]) {
      const isNew = fresh.has(c.iso) && now - fresh.get(c.iso) < 1500 && !REDUCED();
      const rot = (((parseInt(c.num, 10) * 7) % 13) - 6);
      html += `<figure class="slot${isNew ? ' stamp-in' : ''}" style="--rot:${rot}deg"><div class="stampwrap" style="transform:rotate(${rot}deg)">${stampHTML(c)}</div><figcaption class="sr">${t('stampAlt', name)}. ${t('stamped', fmtStampDate(S.stamps[c.iso].t))}</figcaption></figure>`;
    } else {
      const lock = S.rep < E.CFG.repNeeded[c.diff - 1];
      html += `<figure class="slot empty" aria-label="${t('emptyAlt', name)}"><b>${name}</b><span class="pips" aria-hidden="true">${pips(c.diff)}</span><span>${lock ? '&#128274; ' + t('locked', E.CFG.repNeeded[c.diff - 1]) : t('visa', c.diff)}</span></figure>`;
    }
  }
  el.innerHTML = html + '</div>';
  el.classList.remove('flip-next', 'flip-prev', 'thump');
  if (dir && !REDUCED()) { void el.offsetWidth; el.classList.add(dir > 0 ? 'flip-next' : 'flip-prev'); }
  $('pginfo').textContent = t('page', page + 1, book.length);
  $('prev').disabled = page === 0;
  $('next').disabled = page === book.length - 1;
  $('jump').value = String(p.region);
}
function goPage(n, quiet) {
  n = Math.max(0, Math.min(book.length - 1, n));
  if (n === page) return;
  const dir = n > page ? 1 : -1;
  page = n;
  renderPage(dir);
  if (!quiet) A.sfx.flip();
}

// ---- UI rendering ---------------------------------------------------------------------
const cache = {};
function setText(id, v) { const el = $(id); if (cache[id] !== v) { el.textContent = v; cache[id] = v; } }

function applyLang() {
  const L = STR[getLang()];
  document.title = L.title;
  $('ttl').textContent = L.title;
  $('tag').textContent = L.tagline;
  document.querySelectorAll('[data-i]').forEach((el) => (el.textContent = t(el.dataset.i)));
  $('btn-lang').textContent = getLang() === 'en' ? 'TR' : 'EN';
  $('btn-lang').setAttribute('aria-label', L.language + ': ' + (getLang() === 'en' ? 'Türkçe' : 'English'));
  $('btn-help').setAttribute('aria-label', L.help);
  $('prev').setAttribute('aria-label', L.prev);
  $('next').setAttribute('aria-label', L.next);
  $('h-title').textContent = L.helpTitle;
  $('h-body').innerHTML = L.helpBody.map((x) => `<p>${x}</p>`).join('');
  $('h-fiction').textContent = L.fiction;
  $('renew-text').textContent = L.renewText;
  $('focus').innerHTML = `<option value="-1">${L.focusAuto}</option>` + L.regions.map((n, i) => `<option value="${i}">${n}</option>`).join('');
  $('focus').value = String(S.focus);
  $('jump').innerHTML = L.regions.map((n, i) => `<option value="${i}">${n}</option>`).join('');
  updateSoundBtn();
  buildBook();
  for (const k of Object.keys(cache)) delete cache[k];
  upSig = ''; rgSig = ''; deskSig = '';
}
function updateSoundBtn() {
  const b = $('btn-sound');
  b.innerHTML = settings.muted ? '&#128263;' : '&#128266;';
  b.setAttribute('aria-pressed', String(!settings.muted));
  b.setAttribute('aria-label', settings.muted ? t('soundOff') : t('soundOn'));
}

let deskSig = '';
function renderDesks() {
  const sig = S.desks + getLang();
  if (sig !== deskSig) {
    deskSig = sig;
    let h = '';
    for (let i = 0; i < S.desks; i++)
      h += `<div class="desk"><div class="t"><span id="dk${i}">-</span><span class="n" id="dn${i}"></span></div><div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="${t('desks')} ${i + 1}" id="db${i}"><i id="dp${i}"></i></div></div>`;
    $('desks').innerHTML = h;
    for (const k of Object.keys(cache)) if (/^d[knbp]\d/.test(k)) delete cache[k];
  }
  for (let i = 0; i < S.desks; i++) {
    const tr = S.trips[i];
    if (tr) {
      const c = E.BY_ISO[tr.iso];
      const pct = Math.min(100, Math.max(0, ((S.clock - tr.start) / (tr.end - tr.start)) * 100));
      setText('dk' + i, (tr.first ? t('tripTo', countryName(c)) : t('souvenir', countryName(c))));
      setText('dn' + i, pips(c.diff) + ' ' + fmtDur((tr.end - S.clock) / 1000));
      $('dp' + i).style.width = pct.toFixed(1) + '%';
      $('db' + i).setAttribute('aria-valuenow', String(Math.round(pct)));
    } else {
      setText('dk' + i, t('idle')); setText('dn' + i, '');
      $('dp' + i).style.width = '0%'; $('db' + i).setAttribute('aria-valuenow', '0');
    }
  }
}

let upSig = '';
function upText(u) {
  const L = STR[getLang()];
  if (u.id === 'desk') return [L.u_desk, L.u_desk_d];
  if (u.id === 'speed') return [L.u_speed, L.u_speed_d];
  if (u.id === 'brochure') return [L.u_brochure, L.u_brochure_d];
  if (u.id === 'cap') return [L.u_cap, L.u_cap_d];
  return [t('u_office', L.regions[u.region]), L.u_office_d];
}
function renderUps() {
  const ups = E.upgradeList(S);
  const sig = ups.map((u) => u.id + u.level + u.cost + u.affordable).join('|') + getLang();
  if (sig === upSig) return;
  upSig = sig;
  $('ups').innerHTML = ups.map((u) => {
    const [n, d] = upText(u);
    const lv = u.id.startsWith('office') ? '' : ' <small>(' + t('level', u.level) + ')</small>';
    const cost = u.maxed ? t('maxed') : fmtNum(u.cost);
    return `<button type="button" class="up${u.maxed ? ' max' : ''}" data-up="${u.id}" aria-disabled="${!u.affordable}"><span class="nm">${n}${lv}</span><span class="co">${u.maxed ? '' : '&#9679; '}${cost}</span><span class="ds">${d}</span></button>`;
  }).join('');
}

let rgSig = '';
function renderRegions() {
  const L = STR[getLang()];
  const sig = REGIONS.map((_, i) => E.regionProgress(S, i).got).join(',') + S.regionsDone.join('') + getLang();
  if (sig === rgSig) return;
  rgSig = sig;
  $('regions').innerHTML = REGIONS.map((_, i) => {
    const p = E.regionProgress(S, i), done = S.regionsDone.includes(i);
    return `<div class="rg${done ? ' done' : ''}"><div class="t"><span>${L.regions[i]}</span><span>${t('stampsOf', p.got, p.total)}</span></div><div class="bar" aria-hidden="true"><i style="width:${(p.got / p.total) * 100}%"></i></div><small>${done ? L.bonusDone : L.bonus + ': x1.2, +10 ' + L.rep.toLowerCase()}</small></div>`;
  }).join('');
}

function renderMenu() {
  const p = E.renewPreview(S);
  setText('renew-info', p.can ? t('renewGain', p.gain, p.newMult.toFixed(2)) : t('renewNeed', E.CFG.renewMinStamps));
  const b = $('btn-renew');
  b.textContent = t('renew');
  b.disabled = !p.can;
  setText('stars-info', t('stars') + ': ' + S.stars + ' - ' + t('mult', E.prestigeMult(S).toFixed(2)));
  setText('stats', t('trips') + ': ' + S.stats.trips + ' | ' + t('lifetime') + ': ' + S.totalStamps);
}

function renderTop() {
  setText('r-coins', fmtNum(S.coins));
  setText('r-trav', Math.floor(S.travellers) + ' / ' + E.travellerCap(S));
  setText('r-rep', String(S.rep));
}

function renderAll() { renderTop(); renderDesks(); renderUps(); renderRegions(); renderMenu(); renderPage(); }

// ---- toasts ---------------------------------------------------------------------------------
function toast(msg, actionLabel, action) {
  const box = $('toasts');
  const el = document.createElement('div');
  el.className = 'toast';
  const sp = document.createElement('span'); sp.textContent = msg; el.append(sp);
  if (actionLabel) { const b = document.createElement('button'); b.type = 'button'; b.textContent = actionLabel; b.onclick = () => { action(); el.remove(); }; el.append(b); }
  box.append(el);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => el.remove(), 6000);
}

function handleEvents(events, live) {
  let sound = false;
  for (const ev of events) {
    if (ev.type === 'stamp') {
      const c = E.BY_ISO[ev.iso];
      fresh.set(ev.iso, Date.now());
      if (live) {
        toast(t('newStamp', countryName(c)), t('tabPassport'), () => { showTab('passport'); goPage(pageOf(ev.iso)); });
        renderPage();
        if (book[page].list.some((x) => x.iso === ev.iso)) {
          const pg = $('page'); if (!REDUCED()) { setTimeout(() => { pg.classList.remove('thump'); void pg.offsetWidth; pg.classList.add('thump'); }, 160); }
          A.sfx.stamp();
        } else A.sfx.stamp();
        sound = true;
      }
    } else if (ev.type === 'region' && live) {
      toast(t('regionDone', STR[getLang()].regions[ev.region]));
      A.sfx.region();
    } else if (ev.type === 'trip' && live && !sound) A.sfx.coin();
  }
}

// ---- main loop ---------------------------------------------------------------------------------
function tick() {
  const now = Date.now();
  let dt = (now - lastTick) / 1000;
  lastTick = now;
  if (dt < 0) dt = 0;
  const big = dt > 5;
  const events = E.advance(S, Math.min(dt, E.OFFLINE_CAP_S));
  if (events.length) {
    handleEvents(events, !big);
    if (big) renderPage();
    renderMenu();
  }
  renderTop(); renderDesks(); renderUps(); renderRegions();
}

// ---- tabs ---------------------------------------------------------------------------------------
function showTab(name) {
  document.querySelectorAll('.tabs button').forEach((b) => {
    const on = b.dataset.tab === name;
    b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
  });
  document.querySelectorAll('.panel').forEach((p) => (p.hidden = p.id !== 'tab-' + name));
  if (name === 'passport') renderPage();
}

// ---- wiring ---------------------------------------------------------------------------------------
document.addEventListener('pointerdown', () => A.unlock(), { once: false });
document.addEventListener('keydown', () => A.unlock());
document.querySelectorAll('.tabs button').forEach((b) => {
  b.addEventListener('click', () => { A.sfx.click(); showTab(b.dataset.tab); });
  b.addEventListener('keydown', (e) => {
    const tabs = [...document.querySelectorAll('.tabs button')];
    const i = tabs.indexOf(b);
    let n = -1;
    if (e.key === 'ArrowRight') n = (i + 1) % tabs.length; else if (e.key === 'ArrowLeft') n = (i + tabs.length - 1) % tabs.length;
    if (n >= 0) { e.preventDefault(); showTab(tabs[n].dataset.tab); tabs[n].focus(); }
  });
});
$('ups').addEventListener('click', (e) => {
  const b = e.target.closest('[data-up]');
  if (!b || b.getAttribute('aria-disabled') === 'true') return;
  if (E.buy(S, b.dataset.up)) { A.sfx.buy(); upSig = ''; deskSig = ''; renderAll(); persist(); }
});
$('focus').addEventListener('change', (e) => { S.focus = parseInt(e.target.value, 10); });
$('prev').onclick = () => goPage(page - 1);
$('next').onclick = () => goPage(page + 1);
$('jump').onchange = (e) => { const r = parseInt(e.target.value, 10); goPage(book.findIndex((p) => p.region === r)); };
$('btn-lang').onclick = () => { settings.lang = getLang() === 'en' ? 'tr' : 'en'; setLang(settings.lang); saveSettings(); stampCache.clear(); applyLang(); renderAll(); };
$('btn-sound').onclick = () => { A.unlock(); settings.muted = !settings.muted; A.setMuted(settings.muted); saveSettings(); updateSoundBtn(); A.sfx.click(); };
$('btn-help').onclick = () => $('dlg-help').showModal();
$('btn-savenow').onclick = () => { persist(); toast(t('ok')); };

$('btn-renew').onclick = () => {
  const p = E.renewPreview(S);
  $('rn-text').textContent = t('renewText') + ' ' + t('renewGain', p.gain, p.newMult.toFixed(2));
  $('rn-ok').textContent = t('renewConfirm');
  $('dlg-renew').showModal();
};
$('rn-cancel').onclick = () => $('dlg-renew').close();
$('rn-ok').onclick = () => {
  $('dlg-renew').close();
  if (E.renew(S)) { fresh.clear(); page = 0; A.sfx.region(); deskSig = ''; applyLang(); renderAll(); persist(); }
};

let saveMode = '';
function openSave(mode) {
  saveMode = mode;
  $('sv-title').textContent = mode === 'export' ? t('export') : t('import');
  $('sv-hint').textContent = mode === 'export' ? t('exportHint') : t('importHint');
  $('sv-act').textContent = mode === 'export' ? t('copy') : t('import');
  $('sv-msg').textContent = '';
  const ta = $('sv-text');
  ta.value = mode === 'export' ? encodeSave() : '';
  ta.readOnly = mode === 'export';
  $('dlg-save').showModal();
  if (mode === 'export') ta.select();
}
$('btn-export').onclick = () => openSave('export');
$('btn-import').onclick = () => openSave('import');
$('sv-close').onclick = () => $('dlg-save').close();
$('sv-act').onclick = async () => {
  const ta = $('sv-text');
  if (saveMode === 'export') {
    try { await navigator.clipboard.writeText(ta.value); } catch { ta.select(); document.execCommand && document.execCommand('copy'); }
    $('sv-msg').textContent = t('copied');
  } else {
    try {
      const res = loadObj(decodeSave(ta.value), Date.now());
      S = res.s; lastTick = Date.now(); fresh.clear(); page = 0;
      persist(); applyLang(); renderAll();
      $('sv-msg').textContent = t('imported');
    } catch { $('sv-msg').textContent = t('importBad'); }
  }
};
$('btn-reset').onclick = () => {
  if (!confirm(t('resetConfirm'))) return;
  S = E.newState(Date.now()); fresh.clear(); page = 0; lastTick = Date.now();
  persist(); applyLang(); renderAll();
};

init();
window.__pp = { get S() { return S; }, E };
