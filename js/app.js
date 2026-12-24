'use strict';

/* =====================================================================
   DARTS MATCH, hart van de app
   Best of 5 legs, 501, dubbel uit. Alles wordt bewaard in localStorage.
   Flow: ploegen kiezen -> wie begint? -> match. De startende ploeg wisselt elke leg.
   ===================================================================== */

/* ==== LOGIC START ==== */
const START_SCORE = 501;
const LEGS_TO_WIN = 3;
// Scores die met 3 pijlen niet gegooid kunnen worden
const IMPOSSIBLE = new Set([163, 166, 169, 172, 173, 175, 176, 178, 179]);

// Pijlen in volgorde van voorkeur (voor de checkout-suggestie)
const ANY = [];
const FIN = [];
(function buildDarts() {
  const seen = new Set();
  const add = (l, v) => { if (!seen.has(v)) { seen.add(v); ANY.push({ l: String(l), v }); } };
  for (let n = 20; n >= 15; n--) add('T' + n, 3 * n);
  add('Bull', 50);
  for (let n = 20; n >= 1; n--) add(n, n);
  add(25, 25);
  for (let n = 14; n >= 1; n--) add('T' + n, 3 * n);
  for (let n = 20; n >= 1; n--) add('D' + n, 2 * n);
  [20, 16, 18, 8, 10, 12, 14, 6, 4, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1]
    .forEach((n) => FIN.push({ l: 'D' + n, v: 2 * n }));
  FIN.push({ l: 'Bull', v: 50 });
})();

// Voorkeur voor de laatste pijl: D20, D16, D18, D8 ... en pas als het echt niet anders kan D1, D3, ...
const FIN_RANK = new Map(FIN.map((d, i) => [d.l, i]));

// Kost van een pijl die NIET de laatste is: liefst T20..T18 of een enkel, T17-T15, T14 en lager en Bull zijn minder gewenst,
// een dubbel als voorbereidende pijl is een noodoplossing.
function setupCost(l) {
  if (l[0] === 'D') return 100;
  if (l === 'Bull') return 4;
  if (l[0] === 'T') return +l.slice(1) >= 18 ? 0 : (+l.slice(1) >= 15 ? 2 : 3);
  return 0;
}

/**
 * Beste route om n uit te gooien met precies k pijlen, als { r: route, c: kost }.
 * De eindpijl weegt het zwaarst (liefst D20, D16, D18), daarna een nette voorbereiding.
 * Bij gelijke kost wint de eerste in ANY (T20, T19, ...).
 */
function bestRoute(n, k) {
  if (k === 1) {
    const d = FIN.find((x) => x.v === n);
    return d ? { r: [d.l], c: FIN_RANK.get(d.l) } : null;
  }
  let best = null;
  for (const d of ANY) {
    if (n - d.v < 2) continue;
    const x = bestRoute(n - d.v, k - 1);
    if (!x) continue;
    const c = setupCost(d.l) + x.c;
    if (!best || c < best.c) best = { r: [d.l, ...x.r], c };
  }
  return best;
}

function findRoute(n, k) {
  const x = bestRoute(n, k);
  return x ? x.r : null;
}

// MIN[n] = minimaal aantal pijlen om n uit te gooien (op een dubbel). Niet aanwezig = niet uit te gooien.
const MIN = {};
const ROUTE = {};
for (let n = 2; n <= 170; n++) {
  for (let k = 1; k <= 3; k++) {
    const r = findRoute(n, k);
    if (r) { MIN[n] = k; ROUTE[n] = r; break; }
  }
}

function checkScore(sc) {
  if (!Number.isInteger(sc) || sc < 0) return 'Ongeldige score';
  if (sc > 180) return 'Maximaal 180 per beurt';
  if (IMPOSSIBLE.has(sc)) return sc + ' kan niet met 3 pijlen';
  return null;
}

/**
 * Speelt een leg opnieuw af vanaf 501.
 * leg = { starter: 0|1, t: [[scores A], [scores B]], co: {p, idx, before, darts} | null }
 * Zo klopt alles altijd, ook na het aanpassen van een eerdere worp.
 */
function legState(leg) {
  const rem = [START_SCORE, START_SCORE];
  const log = [[], []];
  let fin = null;
  const s = leg.starter;
  const order = [s, 1 - s];
  const rounds = Math.max(leg.t[0].length, leg.t[1].length);

  outer:
  for (let r = 0; r < rounds; r++) {
    for (const p of order) {
      if (r >= leg.t[p].length) break outer;
      const score = leg.t[p][r];
      const before = rem[p];
      const after = before - score;
      let bust = false;
      if (after < 0 || after === 1) bust = true;
      else if (after === 0 && !MIN[before]) bust = true;
      if (!bust) rem[p] = after;
      log[p].push({ score, before, after: bust ? before : after, bust });
      if (!bust && after === 0) { fin = { player: p, idx: r, before }; break outer; }
    }
  }
  const counts = [log[0].length, log[1].length];
  const next = fin ? null : (counts[s] <= counts[1 - s] ? s : 1 - s);
  return { rem, log, fin, next, counts };
}

// Aantal gegooide pijlen van een speler in een leg
function legDarts(leg, st, p) {
  const n = st.log[p].length;
  if (!n) return 0;
  if (st.fin && st.fin.player === p) return (n - 1) * 3 + (leg.co ? leg.co.darts : 3);
  return n * 3;
}

// 3-darts gemiddelde van een speler in een leg (null als er nog niet gegooid is)
function legAvg(leg, st, p) {
  const darts = legDarts(leg, st, p);
  return darts ? (START_SCORE - st.rem[p]) / darts * 3 : null;
}

// 3-darts gemiddelde over alle afgewerkte legs van de match
function matchAvg(m, p) {
  let scored = 0, darts = 0;
  for (const leg of m.legs) {
    const st = legState(leg);
    if (!st.fin) continue;
    scored += START_SCORE - st.rem[p];
    darts += legDarts(leg, st, p);
  }
  return darts ? scored / darts * 3 : null;
}

const fmtAvg = (a) => (a === null ? '-' : a.toFixed(1));

function wins(m) {
  const w = [0, 0];
  for (const leg of m.legs) {
    const st = legState(leg);
    if (st.fin) w[st.fin.player]++;
  }
  return w;
}
/* ==== LOGIC END ==== */


/* ---------- Hulpjes ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICON_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const ICON_CHEV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';
const ICON_EDIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';

/* ---------- Opslag ---------- */
const STORE_KEY = 'darts.match.v1';
const LAST_TEAMS_KEY = 'darts.last-teams.v1';

function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (s && s.match && Array.isArray(s.match.teams) && s.match.teams.length === 2 &&
        Array.isArray(s.match.legs) && s.match.legs.length &&
        s.match.legs.every((l) => l && Array.isArray(l.t) && l.t.length === 2)) {
      return s;
    }
    if (s && s.screen === 'starter' && !s.match && s.draft &&
        Array.isArray(s.draft.teams) && s.draft.teams.length === 2 &&
        (s.draft.starter === null || s.draft.starter === 0 || s.draft.starter === 1)) {
      return { screen: 'starter', match: null, draft: s.draft };
    }
  } catch (e) { /* negeren */ }
  return { screen: 'setup', match: null, draft: null };
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* negeren */ }
}

/* Meest gegooide scores, over alle matchen heen */
const FREQ_KEY = 'darts.freq.v1';
const SCORE_HISTORY_MAX = 20;
const QUICK_MAX = 5;
const QUICK_MIN_COUNT = 2;

function loadFreq() {
  try {
    const f = JSON.parse(localStorage.getItem(FREQ_KEY));
    if (Array.isArray(f) && f.length <= SCORE_HISTORY_MAX &&
        f.every((score) => Number.isInteger(score) && score >= 0 && score <= 180)) return f;
    if (f !== null) localStorage.removeItem(FREQ_KEY);
  } catch (e) {
    try { localStorage.removeItem(FREQ_KEY); } catch (ignore) { /* negeren */ }
  }
  return [];
}
const scoreHistory = loadFreq();

function bumpFreq(score, delta) {
  if (delta > 0) {
    scoreHistory.push(score);
    if (scoreHistory.length > SCORE_HISTORY_MAX) scoreHistory.shift();
  } else if (delta < 0) {
    const i = scoreHistory.lastIndexOf(score);
    if (i !== -1) scoreHistory.splice(i, 1);
  }
  try { localStorage.setItem(FREQ_KEY, JSON.stringify(scoreHistory)); } catch (e) { /* negeren */ }
}

// Top 5 meest gegooide scores, van laag naar hoog zodat de knoppen op een vaste plek blijven
function quickScores() {
  const counts = new Map();
  for (const score of scoreHistory) counts.set(score, (counts.get(score) || 0) + 1);
  return Array.from(counts, ([s, n]) => ({ s, n }))
    .filter((x) => x.n >= QUICK_MIN_COUNT && !checkScore(x.s))
    .sort((a, b) => b.n - a.n || b.s - a.s)
    .slice(0, QUICK_MAX)
    .map((x) => x.s)
    .sort((a, b) => a - b);
}

function renderQuick() {
  const el = $('#quick');
  if (!el) return;
  const q = quickScores();
  el.classList.toggle('hidden', !q.length);
  el.innerHTML = q.map((v) => `<button data-action="quick" data-s="${v}">${v}</button>`).join('');
}

const state = loadState();
let teams = [];
let previousTeams = null;
const main = { val: '' };
const ui = { sheet: null, edit: null, darts: null };
let prevRem = [null, null];
let toastTimer = null;

const curLeg = () => state.match.legs[state.match.legs.length - 1];

/* ---------- Schermen ---------- */
function show(screen) {
  state.screen = screen;
  for (const id of ['setup', 'starter', 'game', 'summary']) $('#' + id).classList.toggle('hidden', id !== screen);
  if (screen === 'setup') refreshSelects();
  if (screen === 'starter') renderStarter();
  if (screen === 'game') { prevRem = [null, null]; updateGame(); playersEnter(); requestWake(); }
  if (screen === 'summary') renderSummary();
  save();
}

function playersEnter() {
  const el = $('#players');
  el.classList.remove('enter');
  void el.offsetWidth;
  el.classList.add('enter');
  setTimeout(() => el.classList.remove('enter'), 600);
}

/* ---------- Setup ---------- */
async function loadTeams() {
  try {
    const r = await fetch('json/teams.json', { cache: 'no-cache' });
    const d = await r.json();
    teams = (Array.isArray(d) ? d : d.teams) || [];
  } catch (e) {
    teams = [];
  }
  if (!teams.length) $('#setupNote').textContent = 'Geen ploegen gevonden in json/teams.json';
}

function loadPreviousTeams() {
  try {
    const saved = JSON.parse(localStorage.getItem(LAST_TEAMS_KEY));
    if (Array.isArray(saved) && saved.length === 2 &&
        saved.every((team) => typeof team === 'string') &&
        saved[0] !== saved[1] && saved.every((team) => teams.includes(team))) {
      return saved;
    }
    if (saved !== null) localStorage.removeItem(LAST_TEAMS_KEY);
  } catch (e) {
    console.warn('Vorige ploegkeuze kon niet worden geladen', e);
  }
  return null;
}

function rememberTeams(teamPair) {
  previousTeams = teamPair.slice();
  try {
    localStorage.setItem(LAST_TEAMS_KEY, JSON.stringify(previousTeams));
  } catch (e) {
    console.warn('Vorige ploegkeuze kon niet worden bewaard', e);
  }
}

function optionsHTML(sel, other) {
  return '<option value="" disabled ' + (sel ? '' : 'selected') + '>Kies een ploeg</option>' +
    teams.map((t) =>
      `<option value="${esc(t)}"${t === sel ? ' selected' : ''}${t === other ? ' disabled' : ''}>${esc(t)}</option>`
    ).join('');
}

function refreshSelects() {
  const selA = $('#selA'), selB = $('#selB');
  const a = selA.value || (previousTeams && previousTeams[0]) || '';
  const b = selB.value || (previousTeams && previousTeams[1]) || '';
  selA.innerHTML = optionsHTML(a, b);
  selB.innerHTML = optionsHTML(b, a);
  selA.classList.toggle('has-value', !!selA.value);
  selB.classList.toggle('has-value', !!selB.value);
  $('#btnStart').disabled = !(selA.value && selB.value);
}

function newLeg(starter) { return { starter, t: [[], []], co: null }; }

/* Stap 1 -> 2: ploegen vastleggen en naar "wie begint?" */
function toStarter() {
  const a = $('#selA').value, b = $('#selB').value;
  if (!a || !b || a === b) return;
  const prev = state.draft;
  const same = prev && prev.teams[0] === a && prev.teams[1] === b;
  state.draft = { teams: [a, b], starter: same ? prev.starter : null };
  show('starter');
}

/* Terug naar de ploegen, met de gekozen ploegen nog ingevuld */
function backToSetup() {
  const d = state.draft;
  show('setup');
  if (d) {
    $('#selA').value = d.teams[0];
    $('#selB').value = d.teams[1];
    refreshSelects();
  }
}

function pickStarter(p) {
  if (!state.draft || (p !== 0 && p !== 1)) return;
  state.draft.starter = p;
  renderStarter();
  save();
}

function renderStarter() {
  const d = state.draft;
  if (!d) return;
  const s = d.starter;
  for (const p of [0, 1]) {
    $('#soName' + p).textContent = d.teams[p];
    const btn = $('#starter .starter-opt.t' + p);
    btn.classList.toggle('selected', s === p);
    btn.setAttribute('aria-pressed', s === p ? 'true' : 'false');
  }
  $('#btnBegin').disabled = s === null;
  $('#starterNote').textContent = s === null
    ? 'Daarna wisselen de ploegen elke leg af'
    : `${d.teams[s]} begint leg 1, 3 en 5. ${d.teams[1 - s]} begint leg 2 en 4.`;
}

/* Stap 2 -> match */
function startMatch() {
  const d = state.draft;
  if (!d || (d.starter !== 0 && d.starter !== 1)) return;
  rememberTeams(d.teams);
  state.match = { teams: d.teams.slice(), first: d.starter, legs: [newLeg(d.starter)] };
  state.draft = null;
  main.val = '';
  setVal(main, '');
  show('game');
}

/* ---------- Invoer ---------- */
function setVal(ctx, v) {
  ctx.val = v;
  const el = ctx === main ? $('#entryVal') : ctx.el;
  el.textContent = v === '' ? '0' : v;
  el.classList.toggle('empty', v === '');
}

function press(ctx, action, k) {
  if (action === 'del') setVal(ctx, ctx.val.slice(0, -1));
  else if (action === 'key' && ctx.val.length < 3) setVal(ctx, ctx.val === '0' ? k : ctx.val + k);
}

function shake(el) {
  if (!el) return;
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2000);
}

function showScoreAnimation(player, score, checkout) {
  const card = $('#p' + player);
  const effect = $('.score-fx', card);
  const animationId = Number(effect.dataset.animationId || 0) + 1;
  effect.dataset.animationId = String(animationId);
  effect.classList.remove('show', 'celebrate', 'no-score', 'checkout');
  effect.textContent = '';

  const label = document.createElement('span');
  label.className = 'score-fx-label';
  label.textContent = checkout ? 'Checkout' : score === 0 ? 'No Score' : String(score);
  effect.appendChild(label);

  if (checkout) {
    effect.classList.add('checkout');
  } else if (score === 180) {
    effect.classList.add('celebrate');
    for (let i = 0; i < 12; i++) effect.appendChild(document.createElement('i'));
  } else if (score === 0) {
    effect.classList.add('no-score');
  }

  card.classList.add('score-animating');
  void effect.offsetWidth;
  effect.classList.add('show');

  setTimeout(() => {
    if (effect.dataset.animationId !== String(animationId)) return;
    effect.classList.remove('show', 'celebrate', 'no-score', 'checkout');
    effect.textContent = '';
    card.classList.remove('score-animating');
  }, checkout ? 650 : score === 180 ? 1500 : 1150);
}

function submitMain() {
  submitScore(main.val === '' ? 0 : parseInt(main.val, 10));
}

// Eén score invoeren (getypt of via een snelknop)
function submitScore(sc) {
  const leg = curLeg();
  const st = legState(leg);
  if (st.fin) return;
  const err = checkScore(sc);
  if (err) { toast(err); shake($('#entry')); return; }
  const p = st.next;
  setVal(main, '');
  commit(leg, () => { leg.t[p].push(sc); }, {
    watch: { p, i: 'last' }, matchEnd: true, freq: [[sc, 1]], animation: { player: p, score: sc }
  });
}

/**
 * Past een leg aan, herberekent alles en vraagt bij een checkout het aantal pijlen
 * (alleen als dat meer dan 1 mogelijkheid heeft).
 */
function commit(leg, mutate, opts = {}) {
  const snap = JSON.parse(JSON.stringify(leg));
  mutate();
  const st = legState(leg);
  // Worpen na het einde van de leg (kan na een bewerking) vallen weg
  leg.t[0].length = st.counts[0];
  leg.t[1].length = st.counts[1];

  const finish = () => afterCommit(leg, opts);

  if (!st.fin) { leg.co = null; return finish(); }

  const { player: p, idx, before } = st.fin;
  const min = MIN[before];
  const keep = leg.co && leg.co.p === p && leg.co.idx === idx &&
               leg.co.before === before && leg.co.darts >= min;
  if (keep) return finish();

  if (min === 3) {
    leg.co = { p, idx, before, darts: 3 };
    return finish();
  }

  askDarts(state.match.teams[p], before, min,
    (d) => { leg.co = { p, idx, before, darts: d }; finish(); },
    () => {
      leg.t = snap.t;
      leg.co = snap.co;
      save(); updateGame();
      if (ui.sheet) fillSheet();
    });
}

function afterCommit(leg, opts) {
  if (opts.freq) { opts.freq.forEach(([sc, d]) => bumpFreq(sc, d)); renderQuick(); }
  save();
  updateGame();
  const st = legState(leg);
  if (opts.animation) {
    const checkout = st.fin && st.fin.player === opts.animation.player;
    showScoreAnimation(opts.animation.player, opts.animation.score, checkout);
  }
  if (ui.sheet) fillSheet();

  if (opts.watch) {
    const arr = st.log[opts.watch.p];
    const x = arr[opts.watch.i === 'last' ? arr.length - 1 : opts.watch.i];
    if (x && x.bust) toast('Bust: deze worp telt niet mee');
  }

  const matchOver = () => wins(state.match).some((x) => x >= LEGS_TO_WIN);
  if (opts.matchEnd && st.fin && matchOver()) {
    setTimeout(() => {
      if (state.screen === 'game' && matchOver() && legState(curLeg()).fin) show('summary');
    }, 650);
  }
}

function undo() {
  const leg = curLeg();
  const s = leg.starter, o = 1 - s;
  const ns = leg.t[s].length, no = leg.t[o].length;
  if (ns + no === 0) { toast('Nog geen worpen in deze leg'); return; }
  const p = ns > no ? s : o;
  const removed = leg.t[p].pop();
  leg.co = null;
  bumpFreq(removed, -1);
  save();
  updateGame();
}

function nextLeg() {
  const m = state.match;
  if (!legState(curLeg()).fin) return;
  m.legs.push(newLeg(((m.first || 0) + m.legs.length) % 2));
  setVal(main, '');
  save();
  updateGame();
  playersEnter();
}

/* ---------- Spelscherm ---------- */
function updateGame() {
  const m = state.match;
  if (!m) return;
  const leg = curLeg();
  const st = legState(leg);
  const w = wins(m);
  const over = w.some((x) => x >= LEGS_TO_WIN);

  $('#legNo').textContent = 'Leg ' + m.legs.length;
  renderQuick();

  for (const p of [0, 1]) {
    const card = $('#p' + p);
    card.classList.toggle('active', st.next === p);
    card.classList.toggle('won', !!st.fin && st.fin.player === p);
    $('.p-name', card).textContent = m.teams[p];
    $('.badge', card).classList.toggle('hidden', leg.starter !== p);

    const pips = $('.pips', card);
    pips.setAttribute('aria-label', w[p] + ' gewonnen legs');
    pips.innerHTML = Array.from({ length: LEGS_TO_WIN }, (_, i) => `<i class="${i < w[p] ? 'on' : ''}"></i>`).join('');

    const r = st.rem[p];
    const remEl = $('.p-rem', card);
    remEl.textContent = r;
    if (prevRem[p] !== r) {
      if (prevRem[p] !== null) {
        remEl.classList.remove('pop');
        void remEl.offsetWidth;
        remEl.classList.add('pop');
      }
      prevRem[p] = r;
    }

    const lg = st.log[p];
    const last = lg.length ? lg[lg.length - 1] : null;
    const darts = legDarts(leg, st, p);
    const avg = darts ? ((START_SCORE - r) / darts * 3).toFixed(1) : null;
    $('.p-side', card).innerHTML =
      `<span>Laatst <b${last && last.bust ? ' class="bust"' : ''}>${last ? (last.bust ? 'Bust' : last.score) : '-'}</b></span>` +
      `<span>Gem. <b>${avg ?? '-'}</b></span>`;

    $('.p-hint', card).textContent = (!st.fin && r <= 170 && ROUTE[r]) ? ROUTE[r].join('  ') : '';
  }

  // Toetsenbord of "volgende leg"
  $('#inputPanel').classList.toggle('hidden', !!st.fin);
  $('#donePanel').classList.toggle('hidden', !st.fin);

  if (st.next !== null) {
    const entry = $('#entry');
    entry.classList.remove('t0', 't1');
    entry.classList.add('t' + st.next);
    const qk = $('#quick');
    qk.classList.remove('t0', 't1');
    qk.classList.add('t' + st.next);
    $('#entryLabel').textContent = m.teams[st.next];
  }

  if (st.fin) {
    const p = st.fin.player;
    const dp = $('#donePanel');
    dp.classList.remove('t0', 't1');
    dp.classList.add('t' + p);
    $('#doneText').innerHTML =
      `Leg ${m.legs.length} is voor <b>${esc(m.teams[p])}</b>` +
      `<span>Checkout ${st.fin.before} met ${leg.co ? leg.co.darts : 3} ${leg.co && leg.co.darts === 1 ? 'pijl' : 'pijlen'}</span>`;
    const btn = $('#doneBtn');
    btn.dataset.action = over ? 'tosummary' : 'nextleg';
    btn.textContent = over ? 'Naar overzicht' : 'Volgende leg';
  }
}

/* ---------- Lagen (sheets en dialogen) ---------- */
function openLayer(kind, html, { center = false, dismiss = true } = {}) {
  const el = document.createElement('div');
  el.className = 'layer' + (center ? ' center' : '');
  el.dataset.kind = kind;
  if (dismiss) el.dataset.dismiss = '1';
  el.innerHTML = `<div class="panel">${html}</div>`;
  $('#layers').appendChild(el);
  return el;
}

function closeLayer(el) {
  if (!el || !el.isConnected) return;
  if (ui.sheet && ui.sheet.layer === el) ui.sheet = null;
  if (ui.edit && ui.edit.layer === el) ui.edit = null;
  if (ui.darts && ui.darts.layer === el) ui.darts = null;
  el.classList.add('out');
  setTimeout(() => el.remove(), 150);
}

function closeAllLayers() {
  ui.sheet = ui.edit = ui.darts = null;
  $('#layers').innerHTML = '';
}

function keypadHTML() {
  const k = (n) => `<button data-action="key" data-k="${n}">${n}</button>`;
  return '<div class="keypad">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(k).join('') +
    '<button class="del" data-action="del" aria-label="Wis"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1Z"/><path d="m17 9-6 6M11 9l6 6"/></svg></button>' +
    k(0) +
    '<button class="ok" data-action="ok" aria-label="Bevestig"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 5 5L20 7"/></svg></button>' +
    '</div>';
}

/* Aantal pijlen bij checkout */
function askDarts(name, before, min, onPick, onCancel) {
  let opts = '';
  for (let d = min; d <= 3; d++) {
    opts += `<button class="opt" data-action="darts" data-d="${d}">${d}<small>${d === 1 ? 'pijl' : 'pijlen'}</small></button>`;
  }
  const layer = openLayer('darts',
    `<h2>Checkout ${before}</h2>
     <p class="sub">Hoeveel pijlen had ${esc(name)} nodig?</p>
     <div class="opts">${opts}</div>
     <button class="text-btn" data-action="dartscancel">Annuleer worp</button>`,
    { center: true, dismiss: false });
  ui.darts = { layer, onPick, onCancel };
}

/* Alle worpen van een ploeg in deze leg */
function sheetHTML(p) {
  const m = state.match;
  const leg = curLeg();
  const st = legState(leg);
  const log = st.log[p];

  const rows = log.map((x, i) => {
    const isCo = st.fin && st.fin.player === p && st.fin.idx === i;
    const sc = x.bust ? `<s>${x.score}</s>Bust` : String(x.score);
    const rs = isCo
      ? `0<small>${leg.co ? leg.co.darts : 3} ${leg.co && leg.co.darts === 1 ? 'pijl' : 'pijlen'}</small>`
      : String(x.after);
    return `<button class="h-row" data-action="edit" data-p="${p}" data-i="${i}">
      <span class="idx">${i + 1}</span>
      <span class="sc${x.bust ? ' bust' : ''}">${sc}</span>
      <span class="rs">${rs}</span>
      ${ICON_EDIT}
    </button>`;
  }).join('');

  return `
    <div class="sheet-h t${p}">
      <b>${esc(m.teams[p])}</b>
      <span class="muted">Leg ${m.legs.length}</span>
      <button class="icon-btn" data-action="closelayer" aria-label="Sluiten">${ICON_X}</button>
    </div>
    ${log.length ? `
      <div class="h-head"><span>#</span><span>Score</span><span>Rest</span><span></span></div>
      <div class="h-list">${rows}</div>
      <p class="h-tip">Tik op een worp om de score aan te passen</p>`
      : '<div class="h-empty">Nog geen worpen in deze leg</div>'}
  `;
}

function openHistory(p) {
  const layer = openLayer('sheet', '');
  ui.sheet = { layer, p };
  fillSheet();
}

function fillSheet() {
  const s = ui.sheet;
  if (!s) return;
  const panel = $('.panel', s.layer);
  const old = $('.h-list', panel);
  const top = old ? old.scrollTop : 0;
  panel.innerHTML = sheetHTML(s.p);
  const nl = $('.h-list', panel);
  if (nl) nl.scrollTop = top;
}

/* Een worp aanpassen */
function openEdit(p, i) {
  const m = state.match;
  const st = legState(curLeg());
  const x = st.log[p][i];
  if (!x) return;
  const layer = openLayer('edit', `
    <div class="sheet-h t${p}">
      <b>Worp ${i + 1}</b>
      <span class="muted">${esc(m.teams[p])}, was ${x.score}</span>
      <button class="icon-btn" data-action="closelayer" aria-label="Sluiten">${ICON_X}</button>
    </div>
    <div class="entry t${p}" id="editEntry">
      <span class="entry-label">Nieuwe score</span>
      <span class="entry-val empty" id="editVal">0</span>
    </div>
    ${keypadHTML()}
  `);
  ui.edit = { layer, p, i, val: '', el: $('#editVal', layer) };
}

function submitEdit() {
  const e = ui.edit;
  if (!e) return;
  if (e.val === '') { shake($('#editEntry')); return; }
  const sc = parseInt(e.val, 10);
  const err = checkScore(sc);
  if (err) { toast(err); shake($('#editEntry')); return; }
  const { p, i, layer } = e;
  const leg = curLeg();
  const old = leg.t[p][i];
  closeLayer(layer);
  commit(leg, () => { leg.t[p][i] = sc; }, { watch: { p, i }, freq: [[old, -1], [sc, 1]] });
}

/* Reset */
function confirmReset() {
  openLayer('confirm', `
    <h2>Match resetten?</h2>
    <p class="sub">Alle scores van deze match gaan verloren. Je gaat terug naar het kiezen van de ploegen.</p>
    <div class="btn-row">
      <button class="btn secondary" data-action="closelayer">Annuleer</button>
      <button class="btn danger" data-action="doreset">Reset</button>
    </div>`, { center: true });
}

function doReset() {
  closeAllLayers();
  if (state.match) rememberTeams(state.match.teams);
  state.match = null;
  state.draft = null;
  $('#selA').value = '';
  $('#selB').value = '';
  main.val = '';
  show('setup');
}

/* ---------- Overzicht ---------- */
function renderSummary() {
  const m = state.match;
  const w = wins(m);
  const over = w.some((x) => x >= LEGS_TO_WIN);
  const winner = over ? (w[0] > w[1] ? 0 : 1) : null;

  const side = (p) => `
    <div class="side t${p}">
      <div class="nm">${esc(m.teams[p])}</div>
      <div class="big">${w[p]}</div>
      <div class="avg">Gem. <b>${fmtAvg(matchAvg(m, p))}</b></div>
      ${winner === p ? '<span class="badge">Winnaar</span>' : ''}
    </div>`;

  let html = `<div class="hero">${side(0)}<div class="dash">-</div>${side(1)}</div>`;

  m.legs.forEach((leg, i) => {
    const st = legState(leg);
    if (!st.fin) return;
    const rows = [0, 1].map((p) => `
      <div class="leg-r t${p}${st.fin.player === p ? ' win' : ''}">
        <span class="n">${esc(m.teams[p])}</span>
        <span class="v">${st.rem[p]}</span>
        <span class="d">${legDarts(leg, st, p)}</span>
        <span class="a">${fmtAvg(legAvg(leg, st, p))}</span>
      </div>`).join('');
    html += `
      <button class="leg" data-action="legdetail" data-i="${i}">
        <div class="leg-h">
          <span class="ttl">Leg ${i + 1}<span>start: ${esc(m.teams[leg.starter])}</span></span>
          <span class="num">Rest</span>
          <span class="num">Pijlen</span>
          <span class="num">Gem.</span>
        </div>
        ${rows}
        <div class="leg-more">Bekijk alle worpen ${ICON_CHEV}</div>
      </button>`;
  });

  $('#sumScroll').innerHTML = html;
  $('#sumScroll').scrollTop = 0;
}

/* Gedetailleerd overzicht van een leg: alle worpen van beide ploegen (alleen lezen) */
function legDetailHTML(i) {
  const m = state.match;
  const leg = m.legs[i];
  const st = legState(leg);
  const rounds = Math.max(st.log[0].length, st.log[1].length);

  const cells = (p, r) => {
    const x = st.log[p][r];
    if (!x) return '<span class="sc dim">-</span><span class="rs dim">-</span>';
    const isCo = st.fin && st.fin.player === p && st.fin.idx === r;
    const sc = x.bust ? `<s>${x.score}</s><small class="bust">Bust</small>` : String(x.score);
    const rs = isCo
      ? `0<small>${leg.co ? leg.co.darts : 3} ${leg.co && leg.co.darts === 1 ? 'pijl' : 'pijlen'}</small>`
      : String(x.after);
    return `<span class="sc${x.bust ? ' bust' : ''}${isCo ? ' co' : ''}">${sc}</span><span class="rs${isCo ? ' co' : ''}">${rs}</span>`;
  };

  let rows = '';
  for (let r = 0; r < rounds; r++) {
    rows += `<div class="d-row"><span class="idx">${r + 1}</span>${cells(0, r)}${cells(1, r)}</div>`;
  }

  const foot = `<div class="d-row d-foot"><span class="idx"></span>` +
    [0, 1].map((p) => `<span class="sc t${p}">Gem. ${fmtAvg(legAvg(leg, st, p))}</span><span class="rs">${legDarts(leg, st, p)} <small>pijlen</small></span>`).join('') +
    '</div>';

  return `
    <div class="sheet-h">
      <b>Leg ${i + 1}</b>
      <span class="muted">start: ${esc(m.teams[leg.starter])}</span>
      <button class="icon-btn" data-action="closelayer" aria-label="Sluiten">${ICON_X}</button>
    </div>
    <div class="d-head">
      <span></span>
      <span class="t0">${esc(m.teams[0])}</span>
      <span class="t1">${esc(m.teams[1])}</span>
    </div>
    <div class="d-head d-sub">
      <span>#</span><span>Gegooid</span><span>Rest</span><span>Gegooid</span><span>Rest</span>
    </div>
    <div class="h-list d-list">${rows}</div>
    ${foot}`;
}

function openLegDetail(i) {
  if (!state.match || !state.match.legs[i]) return;
  openLayer('legdetail', legDetailHTML(i));
}

/* ---------- Scherm aan houden tijdens de match ---------- */
let wake = null;
async function requestWake() {
  try {
    if ('wakeLock' in navigator && !wake) {
      wake = await navigator.wakeLock.request('screen');
      wake.addEventListener('release', () => { wake = null; });
    }
  } catch (e) { /* niet ondersteund of geweigerd */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.screen === 'game') requestWake();
});

/* ---------- Events ---------- */
document.addEventListener('click', (e) => {
  // Klik op de donkere achtergrond sluit een sheet/dialoog
  if (e.target.classList && e.target.classList.contains('layer')) {
    if (e.target.dataset.dismiss) closeLayer(e.target);
    return;
  }

  const b = e.target.closest('[data-action]');
  if (!b) return;
  const a = b.dataset.action;
  const layer = b.closest('.layer');

  switch (a) {
    case 'key':
    case 'del':
    case 'ok': {
      const inEdit = layer && layer.dataset.kind === 'edit' && ui.edit;
      if (a === 'ok') { inEdit ? submitEdit() : submitMain(); }
      else press(inEdit ? ui.edit : main, a, b.dataset.k);
      break;
    }
    case 'quick': submitScore(+b.dataset.s); break;
    case 'tostarter': toStarter(); break;
    case 'pickstarter': pickStarter(+b.dataset.p); break;
    case 'backsetup': backToSetup(); break;
    case 'start': startMatch(); break;
    case 'undo': undo(); break;
    case 'reset':
    case 'newmatch': confirmReset(); break;
    case 'doreset': doReset(); break;
    case 'history': openHistory(+b.dataset.p); break;
    case 'legdetail': openLegDetail(+b.dataset.i); break;
    case 'edit': openEdit(+b.dataset.p, +b.dataset.i); break;
    case 'closelayer': closeLayer(layer); break;
    case 'nextleg': nextLeg(); break;
    case 'tosummary': show('summary'); break;
    case 'back': show('game'); break;
    case 'darts': {
      const u = ui.darts;
      if (!u) break;
      closeLayer(u.layer);
      u.onPick(+b.dataset.d);
      break;
    }
    case 'dartscancel': {
      const u = ui.darts;
      if (!u) break;
      closeLayer(u.layer);
      u.onCancel();
      break;
    }
  }
});

$('#selA').addEventListener('change', refreshSelects);
$('#selB').addEventListener('change', refreshSelects);

/* ---------- Start ---------- */
async function showUpdateNotice() {
  if (!('caches' in window)) return;
  try {
    const cacheName = (await caches.keys()).find((name) => /^darts-v\d+$/.test(name));
    if (!cacheName) return;
    const cache = await caches.open(cacheName);
    const noticeUrl = new URL('__update-notice__', document.baseURI).href;
    if (!await cache.match(noticeUrl)) return;
    await cache.delete(noticeUrl);
    toast(`App bijgewerkt naar versie ${cacheName.slice('darts-'.length)}.`);
  } catch (e) {
    console.warn('Updatebericht kon niet worden getoond', e);
  }
}

async function init() {
  await loadTeams();
  previousTeams = loadPreviousTeams();
  const draftOk = state.draft && state.draft.teams.every((t) => teams.includes(t));
  if (state.match && (state.screen === 'game' || state.screen === 'summary')) show(state.screen);
  else if (state.screen === 'starter' && draftOk) show('starter');
  else { state.match = null; state.draft = null; show('setup'); }

  showUpdateNotice();

  if ('serviceWorker' in navigator) {
    const hadController = !!navigator.serviceWorker.controller;
    if (hadController) {
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (navigator.serviceWorker.controller && main.val === '' && !ui.sheet && !ui.edit && !ui.darts) {
          location.reload();
        }
      }, { once: true });
    }
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
      .then((registration) => registration.update())
      .catch((e) => console.warn('Service-workerupdate kon niet worden gecontroleerd', e));
  }
}
init();
