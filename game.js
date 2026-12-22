const BOOKS_INDEX_URL = '/books/index.json';
const SAVES_KEY       = 'hk_saves';

// ── STATE ──────────────────────────────────────────────────────────────────

let rules    = null;
let sections = null;
let bookMeta = null;   // current book entry from index.json

let state = {
  currentSection: 1,
  selectedRace:   'ember',
  character: {
    base: {}, current: {}, max: {},
    race: null,
    inventory: [],
    equipped: { weapon: null, shield: null, armor: null, helmet: null, ring: null, amulet: null },
  },
  history: [],
  combat: null,
  flags: {},
  party: null,   // two-player party mode (see party.js)
  runId: null,        // identity of the running adventure (saves of dead runs never come back)
  pendingNav: null,   // a dice result already shown: the section it leads to (resumed without rolling again)
  resumeCombat: null, // fight snapshot to rebuild when a saved game is continued
};

// ── DICE ───────────────────────────────────────────────────────────────────

// Every game dice roll goes through the generator functions rollDiceG / rollFormulaG / rollDamageG / calcDamageG.
// Outside DM mode they finish at once with a computer roll. In DM mode (state.dm) they yield a request: the DM taps in
// what the kids rolled with real dice on the on-screen dice pad (or lets the computer roll) and the game goes on.
// runDice() drives such a generator; the plain functions below (rollDice, rollDamage, ...) are for the few places
// that cannot wait (events on entering a section, fight set-up) and ask with a browser prompt() in DM mode.
let diceLabel = '';
let kidsRoll = false;      // party mode: the next roll is one the kids throw with real dice (the attack roll)
let diceAuto = 0;          // party mode: while > 0 every roll outside combat is made by the computer
let dmInstantCancels = 0;

// ── PARTY MODE helpers (the party code lives in party.js) ──
// state.party = { heroes: [character, character], active: 0 }; state.character always points at the active hero.
function allHeroes() { return state.party ? state.party.heroes : [state.character]; }
function esc(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function combatPause(ms) { return new Promise(r => setTimeout(r, state.party ? partyBeat(ms) : ms)); }
function partyAllDown() { return allHeroes().every(h => (h.current?.eletero ?? 0) <= 0); }

function randomDice(count, sides) {
  return Array.from({ length: count }, () => Math.floor(Math.random() * sides) + 1);
}

// ── FOE-TURN JOURNAL ──────────────────────────────────────────────────────────
// While a foe acts, the save is the state from before its action plus a log of every input made since (dice,
// the DM's target pick, the defence decision, random picks). Resuming replays that log, so a closed tab can
// neither dodge a hit that was already rolled nor re-roll it.
function jrNext(type) {
  const jr = state.combat?._jr;
  if (!jr || !jr.replay.length || jr.replay[0].t !== type) return undefined;
  const e = jr.replay.shift();
  jr.log.push(e);
  return e;
}
function jrPush(entry) {
  const jr = state.combat?._jr;
  if (jr) { jr.replay.length = 0; jr.log.push(entry); }
}
function jrandom(n) {
  const rep = jrNext('r');
  if (rep) return rep.v;
  const v = Math.floor(Math.random() * n);
  jrPush({ t: 'r', v });
  return v;
}
function jrBegin(combat) {
  combat._jr = null;
  const snap = JSON.parse(JSON.stringify(buildSlot()));
  combat._jr = { snap, log: [], replay: combat._jrReplay || [] };
  combat._jrReplay = null;
}
function jrEnd(combat) { if (combat) combat._jr = null; }

function* rollDiceG(count, sides) {
  if (count <= 0) return [];
  const rep = jrNext('d');
  if (rep) { kidsRoll = false; diceLabel = ''; return [...rep.v]; }
  const dice = yield* rollDiceRawG(count, sides);
  jrPush({ t: 'd', v: [...dice] });
  return dice;
}
function* rollDiceRawG(count, sides) {
  if (state.combat?.phase === 'enemy') state.combat._curRolled = true;   // this foe's attack is now being decided
  const fromKids = kidsRoll;
  kidsRoll = false;
  // Party mode: only the kids' attack roll is thrown with real dice; the computer does everything else in a fight
  const computerRolls = (state.party || state.partySetup) && !fromKids && (state.combat || diceAuto > 0 || state.partySetup);
  if (state.dm && !computerRolls) {
    const label = diceLabel;
    diceLabel = '';
    const typed = yield { count, sides, label };
    if (typed) return typed;
  }
  return randomDice(count, sides);
}
function sumOf(arr) { return arr.reduce((a, b) => a + b, 0); }

function* d6G()  { return (yield* rollDiceG(1, 6))[0]; }
function* roll2d6G() { return sumOf(yield* rollDiceG(2, 6)); }

function* rollFormulaG(formula, rerollOnesFirst = 0) {
  const m = formula.match(/(\d+)d(\d+)\s*([+-]\s*\d+)?/);
  if (!m) return 0;
  const [, count, sides, modifier] = m;
  const dice = yield* rollDiceG(parseInt(count), parseInt(sides));
  for (let i=0; i<Math.min(dice.length,rerollOnesFirst); i++) if (dice[i] === 1) { diceLabel = "1-es dobás újradobása"; dice[i] = (yield* rollDiceG(1,parseInt(sides)))[0]; }
  let total = sumOf(dice);
  if (modifier) total += parseInt(modifier.replace(/\s/g, ''));
  return total;
}

// Runs a dice generator. Without DM mode it completes before returning. In DM mode it waits for the dice pad.
function runDice(gen, onDone) {
  const step = input => {
    const r = gen.next(input);
    if (r.done) { if (onDone) onDone(r.value); return; }
    if (r.value?.pause) {   // party mode: a beat in the fight so the DM can tell what happens
      const c = r.value.combat;
      setTimeout(() => { if (!c || combatIsCurrent(c)) step(); }, r.value.pause);
      return;
    }
    openDicePad(r.value, step);
  };
  step();
}
function runDiceP(gen) { return new Promise(resolve => runDice(gen, resolve)); }

// Same, but blocking: the browser prompt() asks for the dice (used where the caller cannot wait)
function runDiceSync(gen) {
  let r = gen.next();
  while (!r.done) r = gen.next(r.value.pause ? undefined : askPhysicalDice(r.value.count, r.value.sides, r.value.label));
  return r.value;
}

function askPhysicalDice(count, sides, label) {
  const what = label || 'Dobás';
  const hint = count === 1 ? `1 db ${sides}-oldalú kocka` : `${count} db ${sides}-oldalú kocka`;
  let note = '';
  for (;;) {
    const t0 = performance.now();
    const answer = window.prompt(`${what}\n${note}Írd be a dobott értéket (${hint}${count > 1 ? ', pl. ' + Array.from({ length: count }, (_, i) => 1 + (i * 2) % sides).join(' ') : ''}).\nÜresen hagyva a gép dob.`, '');
    // Safari can tick "stop showing dialogs" after a few prompts; then prompt() returns null at once and the
    // computer would roll silently. A person needs well over 150 ms to cancel, so tell the DM.
    if (answer === null && performance.now() - t0 < 150 && ++dmInstantCancels >= 2 && dmInstantCancels % 3 === 2)
      showItemToast('A böngésző úgy tűnik letiltotta a felugró ablakokat, ezért a gép dob. Töltsd újra az oldalt, hogy visszatérjen a kockabeírás.', false);
    if (answer === null || answer.trim() === '') return null;
    const text = answer.trim();
    const nums = (/[^\d]/.test(text) || sides >= 10 ? text.split(/[^\d]+/).filter(Boolean) : text.split('')).map(Number);
    if (nums.length === count && nums.every(n => n >= 1 && n <= sides)) return nums;
    note = `Hibás érték: ${count} db 1-${sides} közötti számot várok. `;
  }
}

// ── Dice pad: the DM types in what the kids rolled ──
let dicePadOpen = null;
function openDicePad(req, done) {
  const { count, sides, label } = req;
  const wasFlipped = document.body.classList.contains('dm-flipped');
  if (wasFlipped) setDmFlipped(false);          // the pad is for the DM, so it must read the right way up
  const values = [];
  const overlay = document.createElement('div');
  overlay.className = 'dice-pad-overlay';
  overlay.innerHTML = `
    <div class="dice-pad" role="dialog" aria-modal="true" aria-label="Kockadobás beírása">
      <div class="dice-pad-title"></div>
      <div class="dice-pad-sub"></div>
      <div class="dice-pad-slots"></div>
      <div class="dice-pad-keys"></div>
      <div class="dice-pad-actions">
        <button type="button" class="btn-secondary" data-act="back">⌫ Töröl</button>
        <button type="button" class="btn-secondary" data-act="computer">🎲 Gép dob</button>
        <button type="button" class="btn-primary" data-act="ok" disabled>Kész</button>
      </div>
    </div>`;
  const $ = sel => overlay.querySelector(sel);
  $('.dice-pad-title').textContent = label || 'Dobás';
  $('.dice-pad-sub').textContent = `${count} db ${sides}-oldalú kocka`;
  const small = sides <= 12;
  $('.dice-pad-keys').innerHTML = small
    ? Array.from({ length: sides }, (_, i) => `<button type="button" class="dice-key" data-v="${i + 1}">${i + 1}</button>`).join('')
    : `<input type="number" class="dice-num" inputmode="numeric" min="1" max="${sides}" placeholder="1-${sides}"><button type="button" class="dice-key" data-add="1">Hozzáad</button>`;
  const total = () => values.length ? ` = ${sumOf(values)}` : '';
  const refresh = () => {
    $('.dice-pad-slots').innerHTML = Array.from({ length: count }, (_, i) =>
      `<span class="dice-slot${i === values.length ? ' next' : ''}${i < values.length ? ' filled' : ''}">${i < values.length ? values[i] : ''}</span>`).join('') +
      (count > 1 ? `<span class="dice-total">${total()}</span>` : '');
    $('[data-act=ok]').disabled = values.length !== count;
    $('[data-act=back]').disabled = values.length === 0;
    overlay.querySelectorAll('.dice-key[data-v]').forEach(b => { b.disabled = values.length >= count; });
  };
  const finish = result => {
    overlay.remove();
    dicePadOpen = null;
    if (wasFlipped) setDmFlipped(true);
    done(result);
  };
  overlay.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.v && values.length < count) values.push(parseInt(b.dataset.v));
    else if (b.dataset.add) {
      const inp = $('.dice-num'), v = parseInt(inp.value);
      if (v >= 1 && v <= sides && values.length < count) { values.push(v); inp.value = ''; }
    } else if (b.dataset.act === 'back') values.pop();
    else if (b.dataset.act === 'computer') { finish(null); return; }
    else if (b.dataset.act === 'ok' && values.length === count) { finish([...values]); return; }
    refresh();
  });
  document.body.appendChild(overlay);
  dicePadOpen = overlay;
  refresh();
}

// Blocking versions for callers that cannot wait (prompt() in DM mode)
function rollDice(count, sides) { return runDiceSync(rollDiceG(count, sides)); }
function d6()  { return runDiceSync(d6G()); }
function d6x(n){ return sumOf(rollDice(n, 6)); }
function roll2d6() { return runDiceSync(roll2d6G()); }
function rollFormula(formula) { return runDiceSync(rollFormulaG(formula)); }
function rollDamage(formula) { return runDiceSync(rollDamageG(formula)); }

function* rollDamageG(formula) {
  formula = formula.trim();
  // max(Xd6, Yd6) — advantage roll: take the higher result
  const maxMatch = formula.match(/^max\(([^,]+),\s*([^)]+)\)$/i);
  if (maxMatch) { const a = yield* rollDamageG(maxMatch[1]); const b = yield* rollDamageG(maxMatch[2]); return Math.max(a, b); }
  if (formula.includes('*')) {
    const [f, mul] = formula.split('*');
    return (yield* rollDamageG(f)) * parseInt(mul);
  }
  if (formula.includes('/')) {
    const [f, div] = formula.split('/');
    const parts = div.split('+');
    const base  = Math.round((yield* rollDamageG(f)) / parseInt(parts[0]));
    return base + (parts[1] ? parseInt(parts[1]) : 0);
  }
  // Sum of signed terms: dice (NdM or dM) and plain numbers, e.g. "2d6+2", "d6+d6-1", "1d10-2"
  let total = 0, found = false;
  for (const [, sign, count, sides, num] of formula.matchAll(/([+-]?)\s*(?:(\d*)d(\d+)|(\d+))/g)) {
    found = true;
    let part = num !== undefined ? parseInt(num) : 0;
    if (sides !== undefined)
      part += sumOf(yield* rollDiceG(parseInt(count || '1'), parseInt(sides)));
    total += sign === '-' ? -part : part;
  }
  return found ? total : 0;
}

function damageFormulaForRange(range) {
  if (!range || !rules) return null;
  const entry = rules.damage_table.find(r => r.range === range);
  return entry ? entry.formula : null;
}

// ── MAIN MENU ──────────────────────────────────────────────────────────────

async function init() {
  try {
    const resp = await fetch(BOOKS_INDEX_URL);
    const index = await resp.json();
    buildBookMenu(index.books);
  } catch (e) {
    document.getElementById('book-grid').innerHTML =
      '<p style="color:var(--text-muted);padding:1rem">Hiba: nem sikerült betölteni a könyvlistát.</p>';
  }
  showScreen('menu');
}

function buildBookMenu(books) {
  const grid = document.getElementById('book-grid');
  grid.innerHTML = '';
  books = [...books].sort((a, b) => (a.volume || 0) - (b.volume || 0));
  books.forEach(book => {
    const card = document.createElement('div');
    card.className = 'book-card';
    card.dataset.bookId = book.id;
    card.innerHTML = `
      <div class="book-card-cover">
        <img src="${book.cover}" alt="${book.title}" loading="lazy">
        <span class="book-card-done" hidden title="Kijátszott könyv" aria-label="Kijátszott könyv">✓</span>
      </div>
      <div class="book-card-info">
        <div class="book-card-series">${book.series} · ${book.volume}. kötet</div>
        <div class="book-card-title">${book.title}</div>
        <div class="book-card-author">${book.author}, ${book.year}</div>
        <div class="book-card-desc">${book.description}</div>
        <div class="book-card-actions">
          <button type="button" class="btn-primary book-card-btn" data-continue hidden>Folytatás</button>
          <button type="button" class="btn-primary book-card-btn" data-new-book>Kaland kezdése</button>
        </div>
      </div>
    `;
    card.querySelector('[data-new-book]').addEventListener('click', () => chooseGameMode(book));
    card.querySelector('[data-continue]').addEventListener('click', () => {
      const slot = latestBookSave(book.id);
      if (slot) loadBook(book, slot);
      else refreshBookActions();
    });
    grid.appendChild(card);
  });
  refreshBookActions();
}

let bookLoading = false;
async function loadBook(book, slot = null, dm = false) {
  if (bookLoading) return;
  bookLoading = true;
  showLoading(true);
  try {
    const bust = `?v=${Date.now()}`;
    const [rulesResp, sectionsResp] = await Promise.all([
      fetch(book.rules + bust),
      fetch(book.sections + bust),
    ]);
    if (!rulesResp.ok || !sectionsResp.ok) throw new Error('Book request failed');
    const [nextRules, nextSections] = await Promise.all([rulesResp.json(), sectionsResp.json()]);
    if (!nextRules?.races || !nextSections?.sections) throw new Error('Book data missing');
    if (slot && !nextSections.sections[String(slot.section)]) {
      alert('Ez a mentés már nem nyitható meg ennél a könyvnél.');
      return;
    }
    bookMeta = book;
    rules = nextRules;
    sections = nextSections;
  } catch (e) {
    alert('Hiba: nem sikerült betölteni a könyv adatait.');
    return;
  } finally {
    bookLoading = false;
    showLoading(false);
  }
  setDmMode(slot ? !!slot.dm : dm);
  state.runId = slot?.runId || null;
  state.pendingNav = null;
  if (slot) { loadSave(slot); return; }

  // Update create screen labels
  document.getElementById('create-subtitle').textContent = `${book.series} · ${book.volume}. kötet`;
  document.getElementById('create-title').textContent    = book.title;
  document.getElementById('create-author').textContent   = book.author;

  state.selectedRace = Object.keys(rules.races)[0];
  buildCharacterCreation();
  showScreen('create');
}

// ── DM MODE ─────────────────────────────────────────────────────────────────
// The DM reads the book to the kids, who choose the way. The kids roll real dice and the DM types the result in
// (see rollDice). A button turns the whole screen upside down so the kids, who sit opposite, can read the
// character sheet and the inventory.

function setDmMode(on) {
  state.dm = !!on;
  document.body.classList.toggle('dm-mode', state.dm);
  if (!state.dm) setDmFlipped(false);
}

function setDmFlipped(on) {
  document.body.classList.toggle('dm-flipped', !!on && state.dm);
  const btn = document.getElementById('dm-flip');
  if (btn) btn.setAttribute('aria-pressed', document.body.classList.contains('dm-flipped') ? 'true' : 'false');
}

function chooseGameMode(book) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay dm-choose';
  overlay.innerHTML = `
    <div class="modal-panel">
      <div class="modal-header"><h2 class="modal-title">Hogyan játszotok?</h2></div>
      <div class="modal-body">
        <button type="button" class="btn-primary dm-choice" data-mode="solo">Egyedül (normál játék)</button>
        <p class="dm-choice-note">A gép dobál, te döntesz.</p>
        <p class="dm-choice-note"><b>Mesélő + gyerekek (csapat):</b> hány hős játszik? Mindenkinek saját hőse van, felváltva dobnak támadást, a többit (kezdeményezés, védekezés, sebzés) a gép számolja. Mindenkinek van varázskönyve és ellenvarázslata.</p>
        <div class="party-count-row">
          <button type="button" class="btn-primary dm-choice" data-mode="party:1">1 hős</button>
          <button type="button" class="btn-primary dm-choice" data-mode="party:2">2 hős</button>
          <button type="button" class="btn-primary dm-choice" data-mode="party:3">3 hős</button>
        </div>
        <button type="button" class="btn-ghost dm-choice" data-mode="cancel">Mégse</button>
      </div>
    </div>`;
  overlay.addEventListener('click', e => {
    const mode = e.target.closest?.('[data-mode]')?.dataset.mode;
    if (!mode && e.target !== overlay) return;
    overlay.remove();
    if (!mode || mode === 'cancel') return;
    if (latestBookSave(book.id) && !confirm('Új játék indításakor a könyv meglévő mentése véglegesen elvész. Folytatod?')) return;
    if (mode === 'solo') loadBook(book, null, false);
    else if (mode.startsWith('party')) loadBook(book, null, mode);
  });
  document.body.appendChild(overlay);
}

document.addEventListener('click', e => {
  if (e.target.closest?.('#dm-flip')) setDmFlipped(!document.body.classList.contains('dm-flipped'));
});

// ── CHARACTER CREATION ──────────────────────────────────────────────────────

const STAT_LABELS = {
  eletero:           'Életerő',
  tamadasi_kepesseg: 'Támadás',
  vedettsegi_szint:  'Védettség',
  szerencse:         'Szerencse',
  varazserő:         'Varázserő',
};

let rolledStats = {};

function* rollStatsG() {
  rolledStats = {};
  for (const [key, stat] of Object.entries(rules.stats)) {
    diceLabel = `Karakter: ${STAT_LABELS[key] || key} (${stat.roll})`;
    rolledStats[key] = yield* rollFormulaG(stat.roll, stat.reroll_ones_first || 0);
  }
}

function buildCharacterCreation() {
  runDice(rollStatsG(), () => {
    buildRaceGrid();
    renderStatRolls();
    wireCreationButtons();
  });
}

function buildRaceGrid() {
  const grid = document.getElementById('race-grid');
  grid.replaceChildren();
  for (const [key, race] of Object.entries(rules.races)) {
    const mods = Object.entries(race.modifiers || {})
      .map(([stat, value]) => `${STAT_LABELS[stat] || stat} ${value > 0 ? '+' : ''}${value}`);
    if (race.varazserő_halve) mods.push('Varázserő ÷2');
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'race-card';
    card.dataset.race = key;
    card.setAttribute('aria-controls', 'race-summary');
    const name = document.createElement('span');
    name.className = 'race-card-name';
    name.textContent = race.label;
    const details = document.createElement('span');
    details.className = 'race-card-mods';
    details.textContent = mods.join(' · ') || 'Nincs módosító';
    card.append(name, details);
    card.addEventListener('click', () => selectRace(key));
    grid.appendChild(card);
  }
  updateRaceSelection();
}

function updateRaceSelection() {
  document.querySelectorAll('.race-card').forEach(card => {
    const selected = card.dataset.race === state.selectedRace;
    card.classList.toggle('selected', selected);
    card.setAttribute('aria-pressed', String(selected));
  });
  document.getElementById('race-summary').textContent = rules.races[state.selectedRace]?.description || '';
}

function selectRace(key) {
  state.selectedRace = key;
  updateRaceSelection();
  renderStatRolls();
}

function getModifiedStats() {
  const race = rules.races[state.selectedRace] || {};
  const mods = race.modifiers || {};
  const out  = {};
  for (const key of Object.keys(rolledStats)) {
    let val = rolledStats[key] + (mods[key] || 0);
    if (race.varazserő_halve && key === 'varazserő') val = Math.floor(val / 2);
    out[key] = val;
  }
  return out;
}

function renderStatRolls() {
  const grid = document.getElementById('stats-roll-grid');
  const race = rules.races[state.selectedRace] || {};
  const mods = race.modifiers || {};
  grid.innerHTML = '';
  for (const [key, label] of Object.entries(STAT_LABELS)) {
    const base  = rolledStats[key] || 0;
    const mod   = mods[key] || 0;
    let final   = base + mod;
    let modHtml = '';
    if (race.varazserő_halve && key === 'varazserő') {
      final = Math.floor(final / 2);
      modHtml = `<span class="stat-roll-mod neg">÷2</span>`;
    } else if (mod !== 0) {
      const cls = mod > 0 ? 'pos' : 'neg';
      modHtml = `<span class="stat-roll-mod ${cls}">${mod > 0 ? '+' : ''}${mod}</span>`;
    }
    const item = document.createElement('div');
    item.className = 'stat-roll-item';
    item.innerHTML = `<span class="stat-roll-label">${label}</span>
                      <span class="stat-roll-value">${final}${modHtml}</span>`;
    grid.appendChild(item);
  }
}

function wireCreationButtons() {
  // Re-wire (remove old listeners by replacing elements)
  const reroll = document.getElementById('btn-reroll');
  const start  = document.getElementById('btn-start');
  const back   = document.getElementById('btn-back-to-menu');
  reroll.onclick = () => runDice(rollStatsG(), renderStatRolls);
  start.onclick  = startGame;
  back.onclick   = () => showScreen('menu');
}

function startGame() {
  const modified = getModifiedStats();
  state.character.base    = { ...modified };
  state.character.current = { ...modified };
  state.character.max     = { ...modified };
  state.character.race      = state.selectedRace;
  state.character.inventory = [];   // filled on first visit to the configured start
  state.character.equipped  = { weapon: null, shield: null, armor: null, helmet: null, ring: null, amulet: null };

  state.currentSection = 1;
  state.history = [];
  state.combat  = null;
  state.flags   = {};

  document.getElementById('sidebar-book-title').textContent = bookMeta?.title ?? '—';
  document.getElementById('mobile-book-title').textContent  = bookMeta?.title ?? '—';

  buildGameSidebar();
  showScreen('game');
  showPrologue();
}

function buildStartingInventory() {
  return rules.starting_equipment.map(item => ({
    name:       item.item,
    qty:        item.quantity  ?? 1,
    unit:       item.unit      ?? null,
    note:       item.note      ?? item.effect ?? null,
    stat_bonus: item.stat_bonus ?? null,
    slot:       inferItemSlot(item.item, item.slot),
    damage:     item.damage    ?? null,
  }));
}

// ── PROLOGUE ─────────────────────────────────────────────────────────────────

const PROLOGUE_TEXT = `Előzmények

Jó nevű tolvaj vagy, ám az utóbbi időben egyre jobban izgat a mágia titokzatossága és hatalma. Tisztában vagy vele, hogy egy varázsló inasának hosszú éveket kell eltöltenie tanulással. Van egy egyszerűbb út is: a Mágusok Tornya, ahol szinte napok alatt elsajátíthatnád azt a tudáshalmazt, ami a mágia irányításához szükséges.

Hosszas gondolkodás után úgy döntesz, hogy inasnak szegődsz el Bairbas varázslóhoz, aki állítólag már járt a Mágusok Tornyában. Talán sikerül kihúznod belőle, te miként léphetnél oda be.

Hónapokat töltesz a varázslónál, közben óvatos kérdéseket teszel fel mesterédnek, aki semmit sem sejt céljaidról. Megtudod, hogy a varázsló a dolgozószobájában őriz egy könyvet, ami számos kérdésre választ ad.

Amikor a mestered nincs otthon, beosonsz a dolgozószobájába. A Tudások Könyvét kinyitva találod az asztalon, s amikor kimondod a kérdésed, a pergamenlapokon megjelenik a válasz: a Braildont-szigeten van egy üvegkulcs, aminek a segítségével bejuthatsz a Mágusok Tornyába.

Itt az alkalom, gondolod magadban.`;

function showPrologue() {
  resetCombatControls();
  document.getElementById("screen-game").classList.remove("defeat-screen");
  const wrap    = document.getElementById('section-wrap');
  const numEl   = document.getElementById('section-number');
  const textEl  = document.getElementById('section-text');
  const choices = document.getElementById('choices');

  numEl.textContent  = 'Előzmények';
  textEl.textContent = rules.prologue || PROLOGUE_TEXT;
  choices.innerHTML  = '';

  const btn = document.createElement('button');
  btn.className = 'choice-btn';
  const startSec = rules?.start_section || 1;
  btn.innerHTML = `<span>Kaland kezdése</span><span class="choice-arrow">→ ${startSec}</span>`;
  btn.addEventListener('click', () => loadSection(startSec));
  choices.appendChild(btn);

  wrap.classList.add('visible');
  document.getElementById('main').scrollTo({ top: 0 });
}

// ── GAME SIDEBAR ──────────────────────────────────────────────────────────────

function buildGameSidebar() {
  const race = rules.races[state.character.race];
  document.getElementById('race-badge').textContent = race?.label ?? '—';
  renderInventory();
  renderStats();
}

function renderStats() {
  scheduleLive();
  const c = state.character.current;
  const m = state.character.max;

  for (const key of Object.keys(STAT_LABELS)) {
    const el = document.getElementById(`val-${key}`);
    if (el) el.textContent = c[key] ?? '—';
  }

  for (const [key, desktopId, mobileId] of [
    ['eletero', 'health-orb', 'mobile-hp'],
    ['varazserő', 'mana-orb', 'mobile-mana']
  ]) {
    const current = Number(c[key]);
    const maximum = Number(m[key]);
    const fill = maximum > 0 && Number.isFinite(current) ? Math.min(100, Math.max(0, current / maximum * 100)) : 0;
    for (const display of [document.getElementById(desktopId), document.getElementById(mobileId)]) {
      if (!display) continue;
      if (display.id === mobileId) display.textContent = c[key] ?? '—';
      display.style.setProperty('--health-fill', `${fill}%`);
      display.setAttribute('aria-label', `${STAT_LABELS[key]}: ${c[key] ?? '—'} / ${m[key] ?? '—'}`);
    }
  }

  renderDrawerStats();
}

function renderDrawerStats() {
  const drawer = document.getElementById('drawer-stats');
  if (!drawer) return;
  const c = state.character.current;
  drawer.innerHTML = Object.entries(STAT_LABELS).map(([key, label]) => `
    <div class="drawer-stat-row">
      <span class="drawer-stat-label">${label}</span>
      <span class="drawer-stat-value">${c[key] ?? '—'}</span>
    </div>
  `).join('');
}

function getItemTooltip(item) {
  const parts = [];
  if (item.note) parts.push(item.note);
  const noteText = item.note || '';
  const bonusInNote = item.stat_bonus && Object.values(item.stat_bonus).every(v => noteText.includes(`${v > 0 ? '+' : ''}${v}`));
  if (item.stat_bonus && !bonusInNote) {
    const STAT_NAMES = { eletero: 'Életerő', tamadasi_kepesseg: 'Támadás', vedettsegi_szint: 'Védettség', szerencse: 'Szerencse', 'varazserő': 'Varázserő' };
    parts.push(Object.entries(item.stat_bonus).map(([k, v]) => `+${v} ${STAT_NAMES[k] ?? k}`).join(', '));
  }
  return parts.join(' · ') || null;
}

// Original line icons; item data is never interpolated into SVG or HTML.
const HUD_ITEM_PATHS = {
  ring: 'M12 9a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm-3-3 1.5-3h3L15 6l-3 3zm3 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
  amulet: 'M12 3v4m-5 0h10M7 7l3 7h4l3-7M12 14v3m0 0 3 2-3 2-3-2z',
  weapon: 'm14 4 6-1-1 6-9 9-4-4zm-9 9 6 6m-4-1-3 3-1-1 3-3',
  shield: 'M12 3 4 6v5c0 5 4 8 8 10 4-2 8-5 8-10V6zm0 4v9m-4-5h8',
  helmet: 'M5 14a7 7 0 0 1 14 0v2H5zm0 2v3h4v-3m6 0v3h4v-3M12 7v4',
  armor: 'm8 4 4 3 4-3 5 4-3 5-2-1v8H8v-8l-2 1-3-5z',
  potion: 'M9 3h6m-5 0v6l-5 7a3 3 0 0 0 2 5h10a3 3 0 0 0 2-5l-5-7V3M7 15h10',
  food: 'M5 7c1-3 7-5 10-2l5 4c3 2 0 8-3 9l-8 2c-4 0-7-5-5-9zm4 1 3 3m1-5 3 3',
  gold: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0zm-8-4v8m-3-4h6',
  key: 'M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0zm-1 3 8 8m-4-4 2-2m0 4 2-2',
  item: 'm12 3 8 6-3 10H7L4 9zm-8 6h16M12 3l4 6-4 10L8 9z'
};

function renderInventory() {
  scheduleLive();
  const list = document.getElementById('inventory-list');
  const panel = document.getElementById('hud-item-panel');
  if (!list || !panel) return;
  const selected = list.querySelector('[aria-expanded="true"]');
  const restore = selected && (panel.contains(document.activeElement) || list.contains(document.activeElement));
  list.replaceChildren();
  panel.replaceChildren();
  panel.classList.add('hidden');
  delete panel.dataset.itemIndex;
  if (!state.character.inventory.length) {
    const empty = document.createElement('li');
    empty.className = 'hud-inventory-empty';
    empty.textContent = 'Nincs felszerelés';
    list.append(empty);
  }

  state.character.inventory.forEach((item, idx) => {
    const action = getItemAction(item);
    const isEquipped = item.slot && state.character.equipped?.[item.slot] === item.name;
    const type = ['weapon', 'shield', 'armor', 'helmet', 'ring', 'amulet'].includes(item.slot) ? item.slot
      : ['potion', 'gyorsito'].includes(action?.type) ? 'potion'
      : action?.type === 'food' || action?.type === 'eat' ? 'food'
      : ['Aranypénz','Ezüstpénz'].includes(item.name) ? 'gold' : /kulcs/i.test(item.name) ? 'key' : 'item';
    const li = document.createElement('li');
    li.className = 'hud-item';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'hud-slot' + (isEquipped ? ' is-equipped' : '');
    button.dataset.itemIndex = idx;
    button.dataset.itemType = type;
    button.title = item.name;
    button.setAttribute('aria-label', item.name + (item.qty > 1 ? ` ×${item.qty}` : '') + (isEquipped ? ', felszerelve' : ''));
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', panel.id);
    button.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${HUD_ITEM_PATHS[type]}"/></svg>`;
    if (item.qty > 1 || isEquipped) {
      const badge = document.createElement('span');
      badge.className = 'hud-slot-badge';
      badge.setAttribute('aria-hidden', 'true');
      badge.textContent = (isEquipped ? '✓' : '') + (item.qty > 1 ? `×${item.qty}` : '');
      button.append(badge);
    }
    button.addEventListener('click', () => toggleItemPanel(idx, item, action, button));
    li.append(button);
    list.append(li);
  });
  if (restore) {
    const buttons = list.querySelectorAll('button');
    buttons[Math.min(Number(selected.dataset.itemIndex), buttons.length - 1)]?.focus({ preventScroll: true });
  }
}

// ── INVENTORY ACTIONS ─────────────────────────────────────────────────────────

function getItemAction(item) {
  if (item.use_section) return { type: 'section', target: item.use_section };
  if (item.slot) return { type: 'equip', slot: item.slot };
  if (item.action === 'bloodburn') return { type: 'bloodburn', hint: 'áldoz' };
  if (item.combat_buff) return { type: 'combat_buff', hint: 'használ' };
  if (item.action === 'paralyze') return { type: 'paralyze', hint: 'használ' };
  const note = item.note || '';
  const healMatch = note.match(/(\d+d6|\d+)\s*életerőpontot?\s*gyógyít/i);
  if (healMatch) return { type: 'potion', heal: healMatch[1], hint: 'iszik' };
  if (/maximális értékre állítja vissza/i.test(note)) return { type: 'potion', heal: 'max', hint: 'iszik' };
  const name = item.name.toLowerCase();
  if (name.includes('gyorsító')) return { type: 'gyorsito', hint: 'iszik' };
  if (name.includes('étel') || name.includes('élelem') || name.includes('kenyér') || name.includes('ennivaló'))
    return { type: 'food', hint: 'eszik' };
  return null;
}

function toggleItemPanel(idx, item, action, button) {
  const panel = document.getElementById('hud-item-panel');
  const wasOpen = panel.dataset.itemIndex === String(idx);
  document.querySelectorAll('#inventory-list button[aria-expanded="true"]').forEach(el => el.setAttribute('aria-expanded', 'false'));
  panel.classList.toggle('hidden', wasOpen);
  panel.replaceChildren();
  if (wasOpen) {
    delete panel.dataset.itemIndex;
    return;
  }
  panel.dataset.itemIndex = idx;
  button.setAttribute('aria-expanded', 'true');
  if (action) renderItemPanel(panel, item, action, idx);
  const title = document.createElement('strong');
  title.className = 'hud-item-title';
  title.textContent = item.name;
  panel.prepend(title);
  const note = getItemTooltip(item);
  if (note) {
    const caption = document.createElement('span');
    caption.className = 'item-panel-label';
    caption.textContent = note;
    title.after(caption);
  }
  if (matchMedia('(max-width: 720px)').matches) panel.scrollIntoView({ block: 'nearest' });
}

function renderItemPanel(panel, item, action, idx) {
  if (action.type === 'section') {
    const btn = document.createElement('button'); btn.className = 'item-panel-btn'; btn.textContent = 'Használom';
    btn.disabled = Boolean(state.combat && state.combat.phase !== 'ended') || !state.history.length;
    btn.onclick = () => { if (!state.character.inventory.includes(item) || btn.disabled) return; document.getElementById('d2-inv-close')?.click(); loadSection(action.target); };
    panel.replaceChildren(btn); return;
  }
  if (action.type === 'equip') {
    const isEquipped = state.character.equipped?.[action.slot] === item.name;
    const slotLabel  = { weapon: 'Fegyver', shield: 'Pajzs', armor: 'Páncél', helmet: 'Sisak', ring: 'Gyűrű', amulet: 'Amulett' }[action.slot] ?? action.slot;
    // the stat bonus is already listed once under the item name (getItemTooltip), so it is not repeated here
    panel.innerHTML = `
      <div class="item-panel-label">${slotLabel}${item.damage ? ' · Sebzés: ' + item.damage : ''}</div>
      <button class="item-panel-btn ${isEquipped ? 'btn-unequip' : ''}" id="item-equip-${idx}">
        ${isEquipped ? '✓ Felszerelve — Lerak' : 'Felszerel'}
      </button>
    `;
    panel.querySelector(`#item-equip-${idx}`).addEventListener('click', () => {
      if (isEquipped) unequipItem(action.slot);
      else equipItem(item);
    });
    return;
  }
  if (action.type === 'potion') {
    const cur  = state.character.current.eletero;
    const max  = state.character.max.eletero;
    const full = cur >= max;
    panel.innerHTML = `
      <div class="item-panel-label">${action.heal === 'max' ? 'Életerő teljes visszaállítása' : '+' + action.heal + ' Életerő'} (max: ${max})</div>
      <button class="item-panel-btn" id="item-drink-${idx}" ${full ? 'disabled' : ''}>
        ${full ? 'Életerőd már teljes' : 'Megiszom'}
      </button>
    `;
    document.getElementById(`item-drink-${idx}`).addEventListener('click', () => runDice((function* () {
      const owner = state.character;
      if (!owner.inventory.includes(item) || owner.current.eletero <= 0 || owner.current.eletero >= owner.max.eletero) return;
      diceLabel = `${item.name}: gyógyítás (${action.heal})`;
      const healAmount = action.heal === 'max' ? max
        : /d/.test(String(action.heal)) ? yield* rollDamageG(String(action.heal))
        : parseInt(action.heal);
      if (state.character !== owner || !owner.inventory.includes(item) || owner.current.eletero <= 0) return;
      owner.current.eletero = Math.min(owner.max.eletero, owner.current.eletero + healAmount);
      consumeItem(owner.inventory.indexOf(item));
      updatePlayerHpBar();
    })()));
  } else if (action.type === 'bloodburn') {
    // Vérégetés: only at 0 varázserő — each life point given buys one temporary varázserő point
    const ve = state.character.current['varazserő'];
    const hp = state.character.current.eletero;
    panel.innerHTML = `
      <div class="item-panel-label">Csak 0 varázserőnél: 1 életerő → +1 varázserő (ideiglenesen)</div>
      <button class="item-panel-btn" id="item-blood-${idx}" ${ve > 0 && !state.flags.bloodBurning || hp <= 1 ? 'disabled' : ''}>
        ${hp <= 1 ? 'Nincs mit feláldozni' : ve > 0 && !state.flags.bloodBurning ? 'Még van varázserőd' : 'Feláldozok 1 életerőt'}
      </button>
    `;
    document.getElementById(`item-blood-${idx}`).addEventListener('click', () => {
      state.flags.bloodBurning = true;
      state.character.current.eletero -= 1;
      state.character.current['varazserő'] += 1;
      renderStats(); updatePlayerHpBar();
      renderItemPanel(panel, item, action, idx);
    });
  } else if (action.type === 'combat_buff') {
    // combat_buff { stats: {stat: +n}, foe_damage_cut: n }: a potion or seed that lasts one fight (the printed "ten minutes")
    const inCombat = !!state.combat && state.combat.phase !== 'ended';
    const b = item.combat_buff;
    const label = Object.entries(b.stats || {}).map(([k, v]) => `${{ tamadasi_kepesseg: 'támadási képesség', vedettsegi_szint: 'védettségi szint' }[k] || k} +${v}`).join(', ') + (b.foe_damage_cut ? `, az ellenfelek sebzése −${b.foe_damage_cut}` : '');
    panel.innerHTML = `
      <div class="item-panel-label">Egy harc idejére: ${label}</div>
      <button class="item-panel-btn" id="item-buff-${idx}" ${!inCombat ? 'disabled' : ''}>${inCombat ? 'Használom' : 'Csak harcban használható'}</button>
    `;
    document.getElementById(`item-buff-${idx}`).addEventListener('click', () => {
      const c = state.combat;
      if (!c || c.phase === 'ended' || !state.character.inventory.includes(item)) return;
      for (const [stat, v] of Object.entries(b.stats || {})) {
        state.character.current[stat] = (state.character.current[stat] || 0) + v;
        c.tempPenalties[stat] = (c.tempPenalties[stat] || 0) - v;   // reverted with the other temporary changes when the fight ends
      }
      c.foeDamageCut = (c.foeDamageCut || 0) + (b.foe_damage_cut || 0);
      consumeItem(idx);
      renderStats();
      addCombatLog(`✦ ${item.name}: ${label} (a harc végéig).`);
    });
  } else if (action.type === 'paralyze') {
    // action 'paralyze': one use, freezes a lone foe for ten minutes: it dies on the next stroke
    const c = state.combat;
    const inCombat = !!c && c.phase !== 'ended';
    const lone = inCombat && livingEnemies().length === 1;
    panel.innerHTML = `
      <div class="item-panel-label">Egyetlen ellenfelet mozdulatlanná tesz (egyszer használható)</div>
      <button class="item-panel-btn" id="item-wand-${idx}" ${lone ? '' : 'disabled'}>${!inCombat ? 'Csak harcban használható' : lone ? 'Suhintok vele' : 'Csak egyetlen ellenféllel szemben'}</button>
    `;
    document.getElementById(`item-wand-${idx}`).addEventListener('click', () => {
      const cc = state.combat;
      if (!cc || cc.phase === 'ended' || !state.character.inventory.includes(item)) return;
      const foes = livingEnemies();
      if (foes.length !== 1) return;
      const foe = cc.enemies[foes[0].idx];
      foe.currentHp = 0;
      addCombatLog(`✦ ${item.name}: ${foe.name} mozdulatlanná dermed, és egyetlen szúrással végzel vele.`);
      markEnemyDead(foes[0].idx);
      consumeItem(idx);
      combatVictory();
    });
  } else if (action.type === 'gyorsito') {
    const inCombat = !!state.combat;
    const alreadyActive = inCombat && state.combat.speedPotion;
    panel.innerHTML = `
      <div class="item-panel-label">Körönként két támadás ebben a harcban</div>
      <button class="item-panel-btn" id="item-gyorsito-${idx}" ${!inCombat || alreadyActive ? 'disabled' : ''}>
        ${!inCombat ? 'Csak harcban használható' : alreadyActive ? 'Már aktív' : 'Beiszom'}
      </button>
    `;
    document.getElementById(`item-gyorsito-${idx}`).addEventListener('click', () => {
      state.combat.speedPotion = true;
      consumeItem(idx);
      addCombatLog('⚡ Gyorsító ital: mostantól körönként kétszer támadhatsz!');
    });
  } else if (action.type === 'food') {
    const mpCur = state.character.current['varazserő'];
    const mpMax = state.character.max['varazserő'];
    const full  = mpCur >= mpMax;
    panel.innerHTML = `
      <div class="item-panel-label">Pihenés és étkezés — +4 Varázserő</div>
      <button class="item-panel-btn" id="item-eat-${idx}" ${full ? 'disabled' : ''}>
        ${full ? 'Varázserőd már teljes' : `Elfogyaszt (marad: ${item.qty - 1} nap)`}
      </button>
    `;
    document.getElementById(`item-eat-${idx}`).addEventListener('click', () => {
      state.character.current['varazserő'] = Math.min(mpMax, mpCur + 4);
      consumeItem(idx);
    });
  }
}

function consumeItem(idx) {
  const item = state.character.inventory[idx];
  item.qty--;
  if (item.qty <= 0) {
    if (item.slot && state.character.equipped[item.slot] === item.name) {
      revertItemStatBonus(item);
      state.character.equipped[item.slot] = null;
    } else if (!item.slot) {
      revertItemStatBonus(item);
    }
    state.character.inventory.splice(idx, 1);
  }
  renderStats();
  renderInventory();
}

// ── Item stat bonus helpers ───────────────────────────────────────────────────

function applyItemStatBonus(item) {
  if (!item.stat_bonus) return;
  for (const [stat, val] of Object.entries(item.stat_bonus)) {
    state.character.current[stat] = (state.character.current[stat] || 0) + val;
    state.character.max[stat]     = (state.character.max[stat]     || 0) + val;
  }
}

function revertItemStatBonus(item) {
  if (!item.stat_bonus) return;
  for (const [stat, val] of Object.entries(item.stat_bonus)) {
    state.character.current[stat] = (state.character.current[stat] || 0) - val;
    state.character.max[stat]     = (state.character.max[stat]     || 0) - val;
  }
}

function getEquippedWeaponDamage() {
  const name = state.character.equipped?.weapon;
  if (!name) return rules?.combat?.unarmed_damage_range || '1-6';  // books that print "bare hands: 1 point" set this
  const w = state.character.inventory.find(i => i.name === name);
  return w?.damage ?? '1-6';
}

function equipItem(item) {
  const slot = item.slot;
  if (!slot || !state.character.equipped) return;
  const currentName = state.character.equipped[slot];
  if (currentName === item.name) return;
  if (currentName) {
    const old = state.character.inventory.find(i => i.name === currentName);
    if (old) revertItemStatBonus(old);
  }
  state.character.equipped[slot] = item.name;
  applyItemStatBonus(item);
  renderInventory();
  renderStats();
  refreshWornChoices();
}

function unequipItem(slot) {
  if (!state.character.equipped) return;
  const currentName = state.character.equipped[slot];
  if (!currentName) return;
  const current = state.character.inventory.find(i => i.name === currentName);
  if (current) revertItemStatBonus(current);
  state.character.equipped[slot] = null;
  renderInventory();
  renderStats();
  refreshWornChoices();
}

function refreshWornChoices() {
  const data = sections?.sections?.[state.currentSection];
  if (state.history.length && !state.combat && data?.choices?.some(c=>c.requires_equipped || c.requires_unequipped) && !data.has_luck_test && !data.has_dice_check && !data.has_puzzle && !data.has_chase) renderSection(data);
}

// Most book data has no explicit slot: recognise wearable items by name (first match wins).
const HELMET_NAME_RE = /sisak|sapka|kalap(?!ács)|sisakrostély/i;
const SLOT_NAME_RULES = [
  ['helmet', HELMET_NAME_RE],
  ['ring',   /gyűrű/i],
  ['amulet', /^amulett|nyaklánc|medál/i],
  ['shield', /pajzs/i],
  ['armor',  /páncél|vért/i],
];
function inferItemSlot(name, slot) {
  if (slot) return slot;
  const n = name || '';
  return SLOT_NAME_RULES.find(([, re]) => re.test(n))?.[0] ?? null;
}
// Extra item fields beyond name/qty/note/stat_bonus/slot/damage that the engine reads
const ITEM_EXTRA_KEYS = ['damage_reduction', 'magic', 'damage_bonus', 'hit_drain_enemy_tk',
  'spell_halve', 'spell_negate_once', 'no_auto_equip', 'action', 'spell', 'luck_cycle', 'luck_fails', 'initiative_wins', 'initiative_bonus', 'wand', 'use_section', 'magic_damage_reduction', 'bonus_damage_on_six', 'combat_buff'];

// Items whose effect is always on: everything that is not a slot item, plus slot items that are worn
function activeItems() {
  const eq = state.character.equipped || {};
  return state.character.inventory.filter(i => !i.slot || eq[i.slot] === i.name);
}
function sumActive(key) { return activeItems().reduce((n, i) => n + (i[key] || 0), 0); }

// Sum of the stat bonuses that worn / carried items currently give (REST events restore to base + this)
function wornStatBonus(stat) {
  return activeItems().reduce((n, i) => n + (i.stat_bonus?.[stat] || 0), 0);
}

function addItemToInventory(itemDef) {
  const itemName = itemDef.item ?? itemDef.name; // ITEM_GAIN events use 'name', shop/gives_items use 'item'
  const existing = state.character.inventory.find(i => i.name === itemName);
  if (existing && !itemDef.unique) {
    existing.qty += itemDef.quantity ?? 1;
  } else if (!existing) {
    const newItem = {
      name:       itemName,
      qty:        itemDef.quantity  ?? 1,
      unit:       itemDef.unit      ?? null,
      note:       itemDef.note      ?? itemDef.effect ?? null,
      stat_bonus: itemDef.stat_bonus ?? null,
      slot:       inferItemSlot(itemName, itemDef.slot),
      damage:     itemDef.damage    ?? null,
    };
    for (const k of ITEM_EXTRA_KEYS) if (itemDef[k] !== undefined && itemDef[k] !== null) newItem[k] = itemDef[k];
    state.character.inventory.push(newItem);
    if (newItem.slot) {
      // Equippable items: auto-equip if slot is free, otherwise just add to inventory unequipped
      if (!state.character.equipped[newItem.slot] && !newItem.no_auto_equip) {
        state.character.equipped[newItem.slot] = itemName;
        applyItemStatBonus(newItem);
      } else if (state.character.equipped[newItem.slot] !== itemName) {
        showItemToast(`${itemName}: vedd fel az eszköztárban`, true);
      }
    } else {
      // Non-equippable items: apply stat_bonus immediately on pickup (Amulett etc.)
      if (newItem.stat_bonus) applyItemStatBonus(newItem);
    }
  }
  showItemToast(itemName, true);
  renderInventory();
  renderStats();
}

function removeItemByName(name) {
  const idx = state.character.inventory.findIndex(i => i.name === name);
  if (idx === -1) return;
  const item = state.character.inventory[idx];
  if (item.slot && state.character.equipped[item.slot] === name) {
    // Equipped item: revert its bonus and clear the slot
    revertItemStatBonus(item);
    state.character.equipped[item.slot] = null;
  } else if (!item.slot) {
    // Non-equippable: revert bonus applied on pickup
    revertItemStatBonus(item);
  }
  state.character.inventory.splice(idx, 1);
  showItemToast(name, false);
  renderInventory();
  renderStats();
}

function consumeItemQuantity(name, qty) {
  const item = state.character.inventory.find(i => i.name === name);
  if (!item) return;
  item.qty = Math.max(0, item.qty - qty);
  showItemToast(`${name} −${qty}`, false);
  if (item.qty <= 0) {
    if (item.slot) {
      if (state.character.equipped[item.slot] === name) {
        revertItemStatBonus(item);
        state.character.equipped[item.slot] = null;
      }
    } else {
      revertItemStatBonus(item);
    }
    state.character.inventory = state.character.inventory.filter(i => i.name !== name);
  }
  renderInventory();
  renderStats();
}

// ── SECTION LOADING ───────────────────────────────────────────────────────────

// opts.restore: re-show the current section after loading a save (no history entry, no costs, no events)
function loadSection(id, opts = {}) {
  if (document.getElementById('screen-game').classList.contains('defeat-screen')) return;
  const restore = !!opts.restore;
  const data = sections.sections[String(id)];
  revertCombatPenalties();
  state.combat = null;
  if (state.flags) state.flags.bloodBurning = false;
  if (!data) { showSectionError(id); return; }
  state.pendingNav = null;
  state.currentSection = id;
  if (id === (rules?.final_section || FINAL_SECTION)) markBookCompleted(bookMeta?.id);
  if (!restore) state.history.push(id);
  const firstVisit = !restore && state.history.filter(x => x === id).length === 1;
  if (firstVisit && data.gold_cost) deductGold(data.gold_cost);

  // Per-paragraph life drains (DRAIN_START): every new numbered paragraph costs life
  const drainTotal = Object.values(state.flags?.drains || {}).reduce((n, v) => n + v, 0);
  if (!restore && drainTotal > 0 && state.history.length > 1) {
    for (const h of allHeroes()) h.current.eletero -= drainTotal;
    showItemToast(`Életerő −${drainTotal} (átok / méreg)`, false);
  }

  // First-visit item exchanges (takes_items / gives_items)
  if (firstVisit) {
    // The first numbered section can differ from 1. Never grant a second kit at §1 later.
    if (id === (rules.start_section || 1) && rules.starting_equipment?.length) {
      for (const eq of rules.starting_equipment) addItemToInventory(eq);
    }
    if (data.takes_items?.length) {
      for (const name of data.takes_items) removeItemByName(name);
    }
    if (data.gives_items?.length) {
      for (const gi of data.gives_items) addItemToInventory(gi);
    }
  }

  // Process on_enter events (first-visit only for item/gold/stat changes)
  if (firstVisit) applyEvents(data, 'on_enter');
  else if (!restore && ((data.gives_items?.length) || (data.events || []).some(e => (e.kind === 'ITEM_GAIN' || e.kind === 'GOLD_CHANGE') && !e.optional && (e.amount || 0) >= 0 && (e.timing || 'on_enter') === 'on_enter'))) {
    showItemToast('Itt már jártál — amit lehetett, már magadhoz vetted', false);   // loop-back: nothing is given twice
  }

  renderSection(data);
  renderStats();
  document.getElementById('main').scrollTo({ top: 0, behavior: 'smooth' });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── EVENT SYSTEM ──────────────────────────────────────────────────────────────

function applyEvents(sectionData, timing) {
  const events = sectionData.events || [];
  const player = state.character.current;

  for (const ev of events) {
    // unless_flag: skip the event when that flag is already set (e.g. the day was already counted)
    if (ev.unless_flag && state.flags[ev.unless_flag]) continue;
    // unless_item: skip the event when any hero carries one of these items ("ha nincs fegyvered", "ha nincs nálad gyógyital")
    if (ev.unless_item?.some(n => allHeroes().some(h => h.inventory.some(i => i.name === n && (i.qty ?? 1) > 0)))) continue;
    if (ev.kind === 'DAY_PASS' && (ev.timing || 'on_enter') === timing) {
      state.flags.days = (state.flags.days || 0) + 1;
      showItemToast(`Eltelt egy nap (${state.flags.days}. nap telt el)`, false);
    } else if (ev.kind === 'STAT_CHANGE' && (ev.timing || 'on_enter') === timing) {
      // Formula sign: no leading '-' means gain, leading '-' means loss
      if (ev.formula) diceLabel = `Dobás: ${ev.formula.replace(/^-/, '')}`;
      let delta = ev.formula
        ? (ev.formula.startsWith('-') ? -rollDamage(ev.formula.slice(1)) : rollDamage(ev.formula))
        : (ev.amount || 0);
      // set_to: the stat drops (or rises) to exactly this value
      if (ev.set_to !== undefined) delta = ev.set_to - (player[ev.stat] || 0);
      // fraction: e.g. -0.5 loses half of the current value; mirror_stat loses the same amount of another stat
      if (ev.fraction) delta = Math.trunc((player[ev.stat] || 0) * ev.fraction);
      // floor: the stat never drops below this value (e.g. Varázserő cannot go negative)
      if (ev.floor !== undefined && delta < 0) delta = Math.max(delta, ev.floor - (player[ev.stat] || 0));
      if (delta === 0) continue;
      // mirror_stat: another stat changes by the same amount (mirror_sign -1: by the opposite amount)
      const mirrorDelta = ev.mirror_stat ? delta * (ev.mirror_sign ?? 1) : 0;
      if (ev.mirror_stat) {
        player[ev.mirror_stat] = (player[ev.mirror_stat] || 0) + mirrorDelta;
        if (ev.permanent) {
          state.character.base[ev.mirror_stat] = (state.character.base[ev.mirror_stat] || 0) + mirrorDelta;
          state.character.max[ev.mirror_stat]  = (state.character.max[ev.mirror_stat]  || 0) + mirrorDelta;
        }
      }
      player[ev.stat] = (player[ev.stat] || 0) + delta;
      // Healing never goes above the maximum (permanent gains raise the maximum below)
      if (delta > 0 && !ev.permanent && state.character.max[ev.stat] !== undefined)
        player[ev.stat] = Math.min(player[ev.stat], state.character.max[ev.stat]);
      // Permanent flag: also raise base and max (e.g. ancient spell permanent HP boost)
      if (ev.permanent) {
        state.character.base[ev.stat] = (state.character.base[ev.stat] || 0) + delta;
        state.character.max[ev.stat]  = (state.character.max[ev.stat]  || 0) + delta;
      }
      const label = delta < 0 ? `${delta}` : `+${delta}`;
      const statNames = {
        eletero: 'Életerő', tamadasi_kepesseg: 'Támadási képesség',
        vedettsegi_szint: 'Védettségi szint', szerencse: 'Szerencse', varazserő: 'Varázserő',
      };
      const permNote = ev.permanent ? ' – véglegesen' : '';
      showItemToast(`${statNames[ev.stat] || ev.stat} ${label}${permNote}${ev.reason ? ' (' + ev.reason + ')' : ''}`, delta > 0);
    } else if (ev.kind === 'ITEM_GAIN' && (ev.timing || 'on_enter') === timing) {
      if (ev.optional) continue; // offered as a button instead (renderOptionalPickups)
      for (const item of (ev.items || [])) addItemToInventory(item);
    } else if (ev.kind === 'ITEM_LOSE' && (ev.timing || 'on_enter') === timing) {
      // all_except: everything the hero carries vanishes but the listed items (a name keeps all of it, { name, quantity } keeps that many)
      if (ev.all_except) {
        const keep = ev.all_except.map(k => typeof k === 'string' ? { name: k, quantity: Infinity } : { name: k.name, quantity: k.quantity ?? Infinity });
        for (const it of [...state.character.inventory]) {
          if (ev.all_except.includes('@weapon') && (it.slot === 'weapon' || it.damage)) continue;   // '@weapon' keeps every weapon
          const k = keep.find(x => x.name === it.name);
          const extra = k ? (it.qty ?? 1) - k.quantity : (it.qty ?? 1);
          if (!(extra > 0)) continue;
          if (k) consumeItemQuantity(it.name, extra); else removeItemByName(it.name);
        }
      }
      for (const entry of (ev.items || [])) {
        if (typeof entry === 'string') removeItemByName(entry);
        else consumeItemQuantity(entry.name, entry.quantity ?? 1);
      }
    } else if (ev.kind === 'ITEM_RESTORE' && (ev.timing || 'on_enter') === timing) {
      // the item that was offered at an altar (ITEM_LOSE choose_any with `pledge`) comes back
      const pledged = state.flags.pledged;
      if (pledged) { addItemToInventory({ ...pledged, quantity: pledged.qty }); state.flags.pledged = null; }
    } else if (ev.kind === 'GOLD_CHANGE' && (ev.timing || 'on_enter') === timing) {
      if (ev.fraction) {
        // e.g. fraction: 0.5 → lose half of the current gold (rounded down)
        const gold = state.character.inventory.find(i => i.name === 'Aranypénz');
        const loss = Math.floor((gold?.qty || 0) * ev.fraction);
        if (loss > 0) deductGold(loss);
      } else if (ev.amount < 0) deductGold(-ev.amount);
      else {
        const gold = state.character.inventory.find(i => i.name === 'Aranypénz');
        if (gold) gold.qty += ev.amount;
        renderInventory();
      }
    } else if (ev.kind === 'REST') {
      for (const stat of (ev.restores || [])) {
        // base excludes item bonuses, so add back what worn / carried items give right now
        if (state.character.base[stat] !== undefined) player[stat] = state.character.base[stat] + wornStatBonus(stat);
      }
    } else if (ev.kind === 'DRAIN_START' && (ev.timing || 'on_enter') === timing) {
      // from now on every new paragraph costs `amount` life points (cursed dagger, poison…)
      state.flags.drains = { ...(state.flags.drains || {}), [ev.id]: ev.amount };
      if (ev.message) showItemToast(ev.message, false);
    } else if (ev.kind === 'DRAIN_STOP' && (ev.timing || 'on_enter') === timing) {
      if (state.flags.drains) delete state.flags.drains[ev.id];
    } else if (ev.kind === 'FLAG_SET' && (ev.timing || 'on_enter') === timing) {
      state.flags[ev.flag] = ev.value;
      if (ev.message) showItemToast(ev.message, false);
    }
  }
}

function getCombatEvents(sectionData) {
  return (sectionData?.events || []).find(e => e.kind === 'COMBAT') || null;
}

function deductGold(amount) {
  if (!(amount > 0)) return;
  const gold = state.character.inventory.find(i => i.name === 'Aranypénz');
  if (!gold) return;
  const actual = Math.min(amount, gold.qty);
  gold.qty -= actual;
  if (gold.qty <= 0) state.character.inventory = state.character.inventory.filter(i => i.name !== 'Aranypénz');
  showGoldToast(actual, gold.qty >= 0 ? gold.qty : 0);
  renderInventory();
}

function showGoldToast(spent, remaining) {
  const existing = document.getElementById('gold-toast');
  if (existing) existing.remove();
  const toast = document.createElement('div');
  toast.id = 'gold-toast';
  toast.className = 'gold-toast';
  toast.innerHTML = `<span class="gold-toast-icon">🪙</span> −${spent} arany <span class="gold-toast-remain">(marad: ${remaining})</span>`;
  document.getElementById('main').appendChild(toast);
  setTimeout(() => toast.classList.add('gold-toast-show'), 10);
  setTimeout(() => { toast.classList.remove('gold-toast-show'); setTimeout(() => toast.remove(), 400); }, 3000);
}

let _itemToastQueue = [];
function showItemToast(name, gained) {
  _itemToastQueue.push({ name, gained });
  if (_itemToastQueue.length > 1) return; // already draining
  drainItemToastQueue();
}
function drainItemToastQueue() {
  if (!_itemToastQueue.length) return;
  const { name, gained } = _itemToastQueue[0];
  const existing = document.getElementById('item-toast');
  if (existing) existing.remove();
  const toast = document.createElement('div');
  toast.id = 'item-toast';
  toast.className = 'item-toast ' + (gained ? 'item-toast-gain' : 'item-toast-loss');
  toast.innerHTML = `${gained ? '＋' : '－'} ${name}`;
  document.getElementById('main').appendChild(toast);
  setTimeout(() => toast.classList.add('item-toast-show'), 10);
  setTimeout(() => {
    toast.classList.remove('item-toast-show');
    setTimeout(() => { toast.remove(); _itemToastQueue.shift(); drainItemToastQueue(); }, 350);
  }, 1800);
}

// The printed "Ha ..., lapozz a N-re!" lines at the end of a section duplicate the choice buttons.
// Strip them at render time only (stored text stays intact). A line is removed only when it starts
// with the text of a choice that points to the same number, so riddles, "ha nem tudod a választ"
// lines and prose that merely mentions "lapozz" keep their information.
function stripChoiceLines(text, choices) {
  if (!text || !choices?.length) return text;
  const lines = text.split('\n');
  const norm = t => (t || '').replace(/\s+/g, ' ').trim();
  let end = lines.length;
  while (end > 0) {
    const line = norm(lines[end - 1]);
    if (!line) { end--; continue; }
    const num = line.match(/lapozz.*?(\d+)/i);
    // a bare "Lapozz a N-re!" belongs to a choice without its own text (its button reads "Lapozz a N. szakaszra")
    const bare = num && /^lapozz( vissza)?( előre)? az? \d+-\p{L}+!*$/iu.test(line);
    const hit = num && choices.some(c => c.target === Number(num[1]) &&
      (norm(c.text) ? line.startsWith(norm(c.text)) : bare));
    if (!hit) break;
    end--;
  }
  // Sections that consist only of choice lines keep them: the bare buttons ('Ha nem,') would lose their context
  const kept = lines.slice(0, end).join('\n').replace(/\s+$/, '');
  return kept.trim() ? kept : text;
}


// Duplicate information is hidden at render time only (stored text stays intact):
// - a shop's item list ("Kötél – 1 arany") lives in the shop window, not in the section text
// - a foe's stat block ("Griffon: életerő 27, támadási képesség 24, védettségi szint 29.") and its plain damage
//   sentence live in the combat window. Sentences that carry special rules (regeneration, poison, spells…) stay.
function stripShopList(text, data) {
  const shopEvent = (data.events || []).find(e => e.kind === 'SHOP');
  const items = shopEvent ? shopEvent.items : data.shop?.items;
  const priced = (items || []).filter(i => i.price > 0);
  if (!text || !priced.length) return text;
  const prices = new Set(priced.map(i => Number(i.price)));
  const lines = text.split('\n');
  const listLine = l => { const m = l.trim().match(/^[^\n]{2,80}?\s[–-]\s(\d+)\s+arany[.;]?$/i); return m && prices.has(Number(m[1])); };
  const kept = lines.filter(l => !listLine(l));
  // only strip when the list is really there (at least two lines), otherwise leave the prose alone
  return lines.length - kept.length >= 2 ? kept.join('\n').replace(/\n{3,}/g, '\n\n').trim() : text;
}

// Rule-type classes that the combat window shows (enemyRuleNotes). A foe-ability sentence is only hidden from
// the text when every kind of rule it mentions is covered by a rule of that class in the section's COMBAT event.
const ENEMY_RULE_CLASSES = [
  [/maradand|szív(ja)? el|nem gyógyítható|csökkent/i, ['stat_drain', 'permanent_damage', 'permanent_part', 'max_hit_drain', 'periodic_attack', 'mental_drain', 'luck_on_hit', 'random_stat_drain']],
  [/mági|varázs(?:lat|er|ol|lás)/i,                   ['enemy_magic', 'no_magic', 'reflect_spells', 'only_magic', 'fixed_weapon_damage', 'charged_attack', 'scripted_spell', 'foe_spell_attack', 'spell_immunity', 'ally_fighters']],
  [/regenerál|gyógyul/i,                              ['enemy_regenerate']],
  [/második kör|automatikus|újra ő támad|kör végén|minden körben(?![^.]*(?:varázsl|mági))|kétkörönként/i, ['periodic_attack', 'extra_attack_on_max', 'auto_hit', 'multi_attack', 'enemy_magic_rounds', 'ally_damage', 'attacks_last', 'regen_round', 'attacks_every', 'luck_gauntlet', 'scripted_spell', 'foe_first_always']],
  [/minden körben[^.]*(?:varázsl|mági)/i,             ['enemy_magic']],
  [/elsőként|először|első kör|első csap|első támad|kezdeményez|utoljára/i, ['first_after_hit', 'enemy_first_round', 'player_first_round', 'enemy_magic', 'enemy_first_attack', 'charged_attack', 'player_pre_damage', 'attacks_last', 'foe_first_always', 'skip_first_round']],
  [/meghalsz/i,                                       ['death_roll']],
  [/mérgező|mérgez|bekezdés/i,                        ['poison_on_hit']],
  [/vonj le(?![^.]*regenerál)|vonnod|sebezték|sebez rajta/i, ['player_damage_penalty', 'ally_damage']],
  [/szerencseprób/i,                                  ['luck_on_hit', 'luck_gauntlet']],
  [/hátad mögül|hátulról/i,                           ['enemy_note', 'rear_attack', 'attacks_every']],
  [/nem egyedül/i,                                    ['attacks_every']],
  [/egy körben csak az egyik|a másik körben a másik/i, ['max_attackers']],
  [/üvegcs|visszagyógyul|a fele életerej|kimarad/i,    ['heal_at_half']],
  [/szerencse?pr[oó]b[aá]?t? kell dobnod|védettség első értéke|25 életerőpont/i, ['luck_gauntlet']],
  [/tönkre|megszűnik a mágikus|melyik tárgyat/i,       ['destroys_magic_item']],
  [/hatoldalú|páros|páratlan|méreg hatás/i,           ['bonus_damage_on_hit', 'mental_drain']],
  [/főnök/i,                                          ['scripted_spell']],
  [/kire támad|társaidat/i,                           ['attacks_you_on']],
  [/mindig először|minden körben először/i,            ['foe_first_always']],
  [/segítségére siet|csatlakoz/i,                      ['joins_round']],
  [/nyílvessz|nyíl\b|(?:^|\s)íj(?:\s|$)|tetejéről|kötélen/i,      ['ranged_arrows']],
  [/nullára csökken/i,                                 ['random_stat_drain']],
  [/immúnis|ártalmatlanul/i,                           ['spell_immunity', 'no_magic', 'only_magic']],
  [/fagysugár|tűztükör/i,                              ['foe_spell_attack', 'spell_immunity']],
  [/mindenképpen a|varázslót támad|ogárt támad|elbájol/i, ['targets_ally', 'ally_fighters']],
  [/kétszer|háromszor|négyszer|két feje|\d\s*,\s*\d+\s*[-–]\s*\d+|\d\s*\/\s*\d/i, ['multi_attack', 'attack_damages']],
];

// Rules about the player's own penalties in a fight (shown as ⚠ lines in the combat log)
const PLAYER_PENALTY_TYPES = ['player_combat_penalty', 'player_stat_penalty', 'player_damage_penalty', 'player_stunned'];

function stripEnemyStats(text, enemies, ruleTypes) {
  if (!text || !enemies?.length) return text;
  const types = new Set(ruleTypes || []);
  if (enemies.some(e => e.note)) types.add('enemy_note');
  // "Name: [(note)] életerő 20, támadási képesség 20, védettségi szint 12[, varázserő 16]." (spelling variants of the OCR included)
  const statBlock = /(^|(?<=[.!?…»”"]\s)|(?<=\n))[A-ZÁÉÍÓÖŐÚÜŰ][^.:\n]{0,70}:\s*(?:\([^)]*\)[,\s]*)?(?:életerő|ÉLETERŐ|Életerő)\p{L}*\s*:?\s*\d+[^.\n]*?véd\p{L}*\s*szint\p{L}*\s*:?\s*\d+[^.\n]*\.[ \t]*/gu;
  text = text.replace(statBlock, (m, pre) => pre || '');
  const hasPlayerPenalty = PLAYER_PENALTY_TYPES.some(t => types.has(t));
  // Parentheses that only repeat a penalty the combat log already lists ("(támadási szinted 10 ponttal csökken)")
  if (hasPlayerPenalty) {
    text = text.replace(/[ \t]*\((?=[^()]*(?:támad|védett))(?=[^()]*(?:csökken|rosszabb|vonj le|vonnod|adj hozzá|hozzáadsz))[^()]*\)/giu, '');
  }
  // Foe-ability sentences (damage, regeneration, immunity, spell use…). The combat window shows the damage
  // range and a note per rule, so these are hidden when it can show everything the sentence says.
  const damageOk = enemies.every(e => e.damage);
  const ability = new RegExp([
    String.raw`\d+(?:\s*[-–]\s*\d+)?\s*(?:\([^)]*\)\s*)?(?:életerő\p{L}*|ÉP)\s+(?:\p{L}+\s+)?(?:veszteség\p{L}*\s+)?(?:okoz|sebez|szív)`,
    String.raw`(?:okoz|sebez)\p{L}*\s+\d`,
    String.raw`veszteség\p{L}*\s+\d+(?:\s*[-–]\s*\d+)?\s*(?:életerő|ÉP)`,
    String.raw`\d+(?:\s*[-–]\s*\d+)?(?:,\s*\d+(?:\s*[-–]\s*\d+)?)*\s+veszteség\p{L}*\s+okoz`,
    String.raw`veszteség(?:e|ük)?\s+\d`,
    String.raw`regenerál|gyógyul|immúnis|fizikai sebzés|kétkörönként|hátad mögül|(?:vonj le|vonnod)[^.]*(?:okozott|sebez)|okozott[^.]*vonj le|sebezték`,
    String.raw`\d+(?:\s*[-–]\s*\d+)?\s+egyenként\s+életerő|főértéked[^.]*csökken|szerencsepróbát kell tenni|szédelegni`,
    String.raw`m[áa]gi[áa]j?[áa]?val (?:támad|harcol)|előbb mágiával|varázserej\p{L}* (?:fogja )?használ|varázsereje segítségével`,
    String.raw`első támadásakor|mindenképpen utoljára|kire támad|ártó kéz|varázslataikat használják|támadó dobás szükséges`,
    String.raw`mentális csapás|minden körben először|páratlan szám, nem történik|vissza sem tud támadni|siet a segítségére|épület tetejéről|nyílvesszője|sikeres támadásával maradandóan|nullára csökken|Fagysugár jellegű|igazi haszna csak|ártalmatlanul süt|mindenképpen a varázslót|Döntsd el kockadobással|Amikor elfogy, a fickó|a pallosos alak rád fog támadni`,
    String.raw`páratlan,? akkor|méreg hatásától|egy körben csak az egyik|a másik körben a másik|nem egyedül|üvegcs|visszagyógyul|szerencse?pr[oó]b[aá]?t? kell dobnod|védettség első értéke|tönkreteszi|melyik tárgyat tette tönkre|hatoldalú kockával|a főnök[^.]*varázsl|csak minden második körben`,
  ].join('|'), 'iu');
  const playerEvent = /veszít(?:esz|ek)|vonj le magadtól|lapozz|\?/iu;
  // a sentence may hold whole parenthetical groups, even with full stops inside them
  const out = text.replace(/\([^)]{0,400}?[.!?]+\)[ \t]*|(?:\([^)]{0,400}\)?|[^.!?\n(])*?[.!?]+[)”"]?[ \t]*/gu, sent => {
    // a short sentence that only states the penalty already listed in the combat log ("…ezért a támadási értékedből le kell vonnod 2-t!")
    if (hasPlayerPenalty && sent.length < 170 && /(?:támad\p{L}*|védett\p{L}*)[^.!?]*?(?:csökken|rosszabb|vonnod|vonj le)/iu.test(sent) && !playerEvent.test(sent)) return '';
    // explanations in parentheses ("(…akkor bekezdésenként veszítesz 5 ÉP-t…)") belong to the rule they follow
    const bare = sent.replace(/\([^)]*\)?/g, '').trim();
    const core = bare.length > 15 ? bare : sent;
    const playerEv = playerEvent.test(core) && !(types.has('bonus_damage_on_hit') && /méreg/.test(core)) && !(types.has('player_pre_damage') && /első körében|első körben/.test(core));
    if (!damageOk || playerEv || !ability.test(sent)) return sent;
    const covered = ENEMY_RULE_CLASSES.every(([re, kinds]) => !re.test(core) || kinds.some(k => types.has(k)));
    return covered ? '' : sent;
  });
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Rule types of a section's COMBAT event, plus a few derived ones that the text-hiding classes ask for
function combatRuleTypes(data) {
  return (getCombatEvents(data)?.special_rules || []).flatMap(r => {
    const t = [r.type];
    if (r.type === 'enemy_magic' && r.rounds) t.push('enemy_magic_rounds');
    if (r.type === 'enemy_regenerate' && r.per_round) t.push('regen_round');
    return t;
  });
}

function renderSection(data) {
  scheduleLive();
  // Realm codes (Őserők ura): the section stores its code, and the one printed way out is the product of
  // every code collected so far. The data lists all possible products as choices; only the right one is shown.
  if (data.realm_code) {
    state.flags.realms = { ...(state.flags.realms || {}), [data.id]: data.realm_code };
    const product = Object.values(state.flags.realms).reduce((a, b) => a * b, 1);
    const printed = (data.choices || []).find(c => c.target === product);
    data = { ...data, choices: [{ ...(printed || {}), text: printed?.text || null, target: product }] };
  }
  resetCombatControls();
  document.getElementById("screen-game").classList.remove("defeat-screen");
  const wrap      = document.getElementById('section-wrap');
  const numEl     = document.getElementById('section-number');
  const textEl    = document.getElementById('section-text');
  const choicesEl = document.getElementById('choices');

  numEl.textContent   = `${data.id}. szakasz`;
  textEl.textContent  = data.text;
  choicesEl.innerHTML = '';
  loadSectionIllustration(data.id);

  if (partyAllDown()) { showDefeat(data, Boolean(data.enemies?.length)); return; }
  if (data.is_ending) { renderEnding(choicesEl); wrap.classList.add('visible'); return; }
  // combat: the victory/defeat buttons repeat the printed 'Ha győztél, lapozz a N-re!' lines, so hide them too
  // Loop-back protection: foes already beaten in this run do not come back (data.repeat_combat: true = the printed text really means a new fight)
  if (data.enemies?.length > 0 && state.flags.defeatedFoes?.[data.id] && !data.repeat_combat && !state.resumeCombat) {
    textEl.textContent = stripEnemyStats(stripChoiceLines(data.text, data.choices), data.enemies, combatRuleTypes(data));
    const note = document.createElement('div');
    note.className = 'revisit-note';
    note.textContent = '⚔ Az ellenségeket, akik itt várakoztak, már legyőzted — a hely most csendes és üres.';
    choicesEl.appendChild(note);
    const open = (data.choices || []).filter(c => !isDefeatChoice(c) && !c.before_combat && !c.combat_fail_only);
    renderChoices(choicesEl, open.length ? open : (data.choices || []));
    wrap.classList.add('visible'); return; }
  if (data.enemies?.length > 0) { textEl.textContent = stripEnemyStats(stripChoiceLines(data.text, data.choices), data.enemies, combatRuleTypes(data));
    // choices marked before_combat ("Ha van nálad X, ezt teszed helyette") are offered above the fight instead of after the win
    renderChoices(choicesEl, (data.choices || []).filter(c => c.before_combat));
    renderCombatBlock(choicesEl, data); wrap.classList.add('visible'); return; }
  if (data.random_jump) { renderRandomJumpBlock(choicesEl, data); wrap.classList.add('visible'); return; }
  if (data.has_dice_check && data.choices.length >= 2) { renderDiceCheckBlock(choicesEl, data); wrap.classList.add('visible'); return; }
  if (data.has_chase    && data.choices.length >= 2) { renderChaseBlock(choicesEl, data);    wrap.classList.add('visible'); return; }
  if (data.has_luck_test && data.choices.length >= 2) { renderLuckTestBlock(choicesEl, data); wrap.classList.add('visible'); return; }
  if (data.has_puzzle) { renderPuzzleBlock(choicesEl, data); if (data.choices?.length) renderChoices(choicesEl, data.choices); wrap.classList.add('visible'); return; }
  if (data.has_return) { renderReturnBlock(choicesEl); wrap.classList.add('visible'); return; }
  const shopEvent = (data.events || []).find(e => e.kind === 'SHOP');
  if (data.has_shop || shopEvent) {
    const shopData = shopEvent ? { items: shopEvent.items } : data.shop;
    renderShopBlock(choicesEl, { ...data, shop: shopData, has_shop: true });
  }
  textEl.textContent = stripChoiceLines(data.text, data.choices);
  if (data.has_shop || shopEvent) textEl.textContent = stripShopList(textEl.textContent, data);
  if (!renderItemSacrifice(choicesEl, data)) {
    renderOptionalPickups(choicesEl, data);
    renderChoices(choicesEl, data.choices);
  }
  wrap.classList.add('visible');
}

function loadSectionIllustration(id) {
  const wrap = document.getElementById('section-illustration');
  const img  = document.getElementById('section-illustration-img');
  if (!wrap || !img || !bookMeta?.images) return;
  wrap.classList.add('hidden');
  img.src = '';
  img.onload  = () => wrap.classList.remove('hidden');
  img.onerror = () => wrap.classList.add('hidden');
  img.src = `${bookMeta.images}/${id}.jpg`;
}

// ── VISITED-SECTION MARKING ──────────────────────────────────────────────────
// Choices that lead to an already visited section get a tooltip and a dimmed
// style (class .choice-visited). The mode can be switched off; it is remembered.
function visitedModeOn() { return true; }   // visited choices are always marked (the switch button was removed)

function updateVisitedChoice(btn, on) {
  btn.classList.toggle('choice-visited', on);
  if (on) btn.title = btn.dataset.visitedTitle;
  else btn.removeAttribute('title');
  const marker = btn.querySelector('.visited-marker');
  if (marker) marker.hidden = !on;
}

function markIfVisited(btn, target) {
  const n = state.history.filter(x => Number(x) === Number(target)).length;
  if (n === 0) return;
  btn.dataset.visitedTitle = n > 1 ? 'Már jártál itt (' + n + '×)' : 'Már jártál itt';
  const arrow = btn.querySelector('.choice-arrow');
  if (arrow) {
    const marker = document.createElement('span');
    marker.className = 'visited-marker';
    marker.textContent = '✓ ';
    arrow.prepend(marker);
  }
  updateVisitedChoice(btn, visitedModeOn());
}

function updateVisitedModeButton() {
  const on = visitedModeOn();
  document.querySelectorAll('[data-visited-title]').forEach(btn => updateVisitedChoice(btn, on));
}

// ITEM_LOSE events with `choose_one_of: [names]` ("dobd az árokba valamelyik varázstárgyadat"): the player picks which
// owned item to give up; the section's choices appear afterwards. Returns true while the pick is pending.
function renderItemSacrifice(container, data) {
  const ev = (data.events || []).find(e => e.kind === 'ITEM_LOSE' && (e.choose_one_of || e.choose_any));
  if (!ev) return false;
  const done = (state.flags.sacrificed = state.flags.sacrificed || {});
  if (done[data.id]) return false;
  // choose_any: every carried item except the coins can be offered ("áldozz fel valamelyik tárgyadat")
  const owned = ev.choose_any
    ? state.character.inventory.filter(i => !/^(Aranypénz|Ezüstpénz)$/.test(i.name)).map(i => i.name)
    : ev.choose_one_of.filter(n => state.character.inventory.some(i => i.name === n));
  if (!owned.length) return false;
  const box = document.createElement('div');
  box.className = 'system-block';
  box.innerHTML = `<div class="system-block-title">${ev.prompt || 'Melyik tárgyadat adod fel?'}</div>`;
  owned.forEach(name => {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'btn-secondary'; btn.textContent = name;
    btn.addEventListener('click', () => {
      done[data.id] = true;
      // pledge: remember the offered item (it comes back with ITEM_RESTORE); marker: a note item that tells what was offered
      if (ev.pledge) state.flags.pledged = { ...state.character.inventory.find(i => i.name === name) };
      removeItemByName(name);
      if (ev.marker) addItemToInventory({ name: ev.marker, note: 'Az áldozatod jele (a könyv szerint nem kell a kalandlapra)', no_auto_equip: true });
      showItemToast(name, false);
      box.remove();
      renderChoices(container, data.choices);
    });
    box.appendChild(btn);
  });
  container.appendChild(box);
  return true;
}

// ITEM_GAIN events with `optional: true` ("ha gondolod, elveheted") are buttons: the player may leave the item
function renderOptionalPickups(container, data) {
  const picked = (state.flags.pickups = state.flags.pickups || {});
  for (const ev of (data.events || [])) {
    if (ev.kind !== 'ITEM_GAIN' || !ev.optional) continue;
    for (const item of (ev.items || [])) {
      const key = `${data.id}:${item.name}`;
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'btn-secondary';
      btn.textContent = picked[key] ? `${item.name} nálad van` : `Elveszem: ${item.name}`;
      btn.disabled = !!picked[key];
      btn.addEventListener('click', () => {
        picked[key] = true;
        // drops_other_weapons: the item must be the only weapon the hero owns (a cursed blade turns on its owner otherwise)
        if (item.drops_other_weapons) for (const it of [...state.character.inventory]) if (it.slot === 'weapon' && it.name !== item.name) removeItemByName(it.name);
        addItemToInventory(item); renderSection(data);
      });
      container.appendChild(btn);
    }
  }
}

function renderChoices(container, choices) {
  choices.forEach(choice => {
    const btn   = document.createElement('button');
    // go_back: "lapozz vissza oda, ahonnan idejöttél": the target is the section visited before this one
    if (choice.go_back) {
      const prev = state.history.length >= 2 ? state.history[state.history.length - 2] : choice.target;
      choice = { ...choice, target: prev };
    }
    const label = choice.text || `Lapozz a ${choice.target}. szakaszra`;
    // requires: item names, or { item, qty } when several copies are needed
    const reqs  = choice.requires ?? [];
    const ownedQty = name => allHeroes().reduce((n, h) => n + (h.inventory.find(i => i.name === name)?.qty ?? 0), 0);   // quest items are shared in a party
    const missing = reqs.filter(r => {
      const name = typeof r === 'string' ? r : r.item;
      const need = typeof r === 'string' ? 1 : (r.qty ?? 1);
      return ownedQty(name) < need;
    }).map(r => typeof r === 'string' ? r : (r.qty > 1 ? `${r.item} ×${r.qty}` : r.item));
    // requires_any: one of the listed items is enough ("ha van nálad valamilyen kulcs")
    const anyReqs = choice.requires_any ?? [];
    if (anyReqs.length && !anyReqs.some(n => ownedQty(n) > 0)) missing.push(anyReqs.join(' / '));
    // Explicit worn-item branches and the inverse of an all-of requirement.
    const worn = name => allHeroes().some(h => Object.values(h.equipped || {}).includes(name));
    const wornReqs = choice.requires_equipped ?? [];
    missing.push(...wornReqs.filter(n => !worn(n)));
    if ((choice.requires_unequipped ?? []).some(worn)) return;
    const lackAll = choice.requires_not_all ?? [];
    if (lackAll.length && lackAll.every(r => ownedQty(typeof r === 'string' ? r : r.item) >= (typeof r === 'string' ? 1 : (r.qty ?? 1)))) return;
    // requires_mp: needs this much Varázserő ("ha van elég varázspontod")
    const mpNow = Math.max(...allHeroes().map(h => h.current?.['varazserő'] ?? 0));
    if (choice.requires_mp !== undefined && mpNow < choice.requires_mp) missing.push(`${choice.requires_mp} Varázserő`);
    // requires_absent: the itemless branch ("Ha nincs ...") is only offered while the player does NOT own
    // these items. A name means "owns any"; { item, qty } means "owns at least qty".
    const blocking = (choice.requires_absent ?? []).filter(r => {
      const name = typeof r === 'string' ? r : r.item;
      const need = typeof r === 'string' ? 1 : (r.qty ?? 1);
      return ownedQty(name) >= need;
    });
    if (blocking.length > 0) return;
    // requires_mp_lack: itemless twin of requires_mp, offered only while Varázserő is below the cost
    if (choice.requires_mp_lack !== undefined && mpNow >= choice.requires_mp_lack) return;
    // requires_hp: 'alive' / 'dead' — branches printed for "ha életben maradtál / ha nulla alá csökkent az életerőd"
    const hpNow = Math.max(...allHeroes().map(h => h.current?.eletero ?? 1));
    if (choice.requires_hp === 'alive' && hpNow <= 0) return;
    if (choice.requires_hp === 'dead' && hpNow > 0) return;
    // min_days / max_days: choices that depend on how many days have passed (poison clock)
    const daysNow = state.flags?.days || 0;
    if (choice.min_days !== undefined && daysNow < choice.min_days) return;
    if (choice.max_days !== undefined && daysNow > choice.max_days) return;
    // A locked "Ha van nálad X" branch is dropped when the book prints an itemless twin next to it:
    // the player without X just sees the itemless way on.
    if (missing.length > 0 && choices.some(o => o !== choice && (
        (o.requires_mp_lack !== undefined && choice.requires_mp !== undefined) ||
        [...(o.requires_absent ?? []), ...(o.requires_not_all ?? []), ...(o.requires_unequipped ?? [])].some(a => [...reqs, ...anyReqs, ...wornReqs].some(r => (typeof r === 'string' ? r : r.item) === (typeof a === 'string' ? a : a.item)))
      ))) return;
    const locked  = missing.length > 0;

    btn.className = 'choice-btn' + (locked ? ' choice-locked' : '');
    if (locked) {
      btn.disabled = true;
      btn.innerHTML = `<span>${label}</span><span class="choice-arrow choice-lock-tag">🔒 ${missing.join(', ')}</span>`;
    } else {
      btn.innerHTML = `<span>${label}</span><span class="choice-arrow">→ ${choice.target}</span>`;
      btn.addEventListener('click', () => { if (choice.consume_any?.length) { const owned = choice.consume_any.find(n => allHeroes().some(h => h.inventory.some(i => i.name === n && i.qty > 0))); if (!owned) return; consumeItemQuantity(owned, 1); } loadSection(choice.target); });
      markIfVisited(btn, choice.target);
    }
    container.appendChild(btn);
  });
}

// ── PUZZLE / CIPHER MECHANIC ─────────────────────────────────────────────────

// Hungarian alphabet order for the clickable grid
const HU_ALPHA_ORDER = ['A','Á','B','C','D','E','É','F','G','H','I','Í','J','K','L','M','N','O','Ó','Ö','Ő','P','Q','R','S','T','U','Ú','Ü','Ű','V','W','X','Y','Z'];

function renderPuzzleBlock(container, data) {
  let key          = rules?.puzzle_key || {};
  // puzzle_unit_value: every letter counts the same (e.g. "count the letters of the name")
  if (data.puzzle_unit_value !== undefined) key = Object.fromEntries(Object.keys(key).map(l => [l, data.puzzle_unit_value]));
  const failTarget = data.puzzle_fail_target ?? null;
  const multiplier = data.puzzle_multiplier ?? 1;
  const offset     = data.puzzle_offset ?? 0;      // "add 100 to the sum"
  const prevSection = state.history.length >= 2 ? state.history[state.history.length - 2] : null;

  const block = document.createElement('div');
  block.className = 'system-block puzzle-block';
  container.appendChild(block);

  // Letter buttons sorted by Hungarian alphabet
  const sortedLetters = HU_ALPHA_ORDER.filter(l => key[l] !== undefined);
  const gridBtns = sortedLetters.map(l =>
    `<button class="puzzle-key-btn" data-letter="${l}" data-value="${key[l]}">
       <span class="puzzle-key-letter">${l}</span>
       <span class="puzzle-key-value">${key[l]}</span>
     </button>`
  ).join('');

  block.innerHTML = `
    <div class="system-block-title">Rejtvénykulcs — kattints a betűkre</div>
    <div class="puzzle-key-grid">${gridBtns}</div>
    <div class="puzzle-entered-row">
      <span class="puzzle-entered-label">Beírt betűk:</span>
      <span id="puzzle-letters" class="puzzle-letters"></span>
      <button id="puzzle-backspace" class="puzzle-backspace-btn" title="Törlés">⌫</button>
    </div>
    <div class="puzzle-sum-row">Összeg: <span id="puzzle-sum" class="puzzle-sum-value">0</span></div>
    <div id="puzzle-nav-btns" class="puzzle-nav-btns"></div>
  `;

  const lettersEl = block.querySelector('#puzzle-letters');
  const sumEl     = block.querySelector('#puzzle-sum');
  const navDiv    = block.querySelector('#puzzle-nav-btns');
  let entered = []; // [{letter, value}, ...]

  function refresh() {
    const rawSum = entered.reduce((s, e) => s + e.value, 0);
    const target = entered.length ? rawSum * multiplier + offset : 0;

    // Show entered letters with their values
    lettersEl.innerHTML = entered.map(e =>
      `<span class="puzzle-entered-chip">${e.letter}<sub>${e.value}</sub></span>`
    ).join('');

    sumEl.textContent = multiplier > 1 ? `${rawSum} × ${multiplier}${offset ? ` + ${offset}` : ''} = ${target}`
      : offset && entered.length ? `${rawSum} + ${offset} = ${target}` : rawSum;
    navDiv.innerHTML  = '';

    // Navigate button — only when target is a valid in-book section
    if (target >= 1 && target <= (sections.total_sections || 300) && sections.sections[String(target)]) {
      const btn = document.createElement('button');
      btn.className = 'choice-btn';
      btn.innerHTML = `<span>Lapozz a ${target}. szakaszra!</span><span class="choice-arrow">→ ${target}</span>`;
      btn.addEventListener('click', () => loadSection(target));
      markIfVisited(btn, target);
      navDiv.appendChild(btn);
    }

    // Specific fail target if the section defines one
    if (failTarget) {
      const failBtn = document.createElement('button');
      failBtn.className = 'choice-btn puzzle-fail-btn';
      failBtn.innerHTML = `<span>Ha nem tudod a választ</span><span class="choice-arrow">→ ${failTarget}</span>`;
      failBtn.addEventListener('click', () => loadSection(failTarget));
      markIfVisited(failBtn, failTarget);
      navDiv.appendChild(failBtn);
    }

    // Always-visible fallback: go back to previous section
    if (prevSection) {
      const backBtn = document.createElement('button');
      backBtn.className = 'choice-btn puzzle-back-btn';
      backBtn.innerHTML = `<span>Vissza az előző szakaszra</span><span class="choice-arrow">→ ${prevSection}</span>`;
      backBtn.addEventListener('click', () => loadSection(prevSection));
      navDiv.appendChild(backBtn);
    }
  }

  // Letter button clicks
  block.querySelectorAll('.puzzle-key-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      entered.push({ letter: btn.dataset.letter, value: parseInt(btn.dataset.value) });
      refresh();
    });
  });

  // Backspace
  block.querySelector('#puzzle-backspace').addEventListener('click', () => {
    entered.pop();
    refresh();
  });

  refresh();
}

// ── RETURN-TO-ORIGIN MECHANIC ─────────────────────────────────────────────────

function renderReturnBlock(container) {
  const prevSection = state.history.length >= 2 ? state.history[state.history.length - 2] : null;
  if (!prevSection) return;

  const btn = document.createElement('button');
  btn.className = 'choice-btn';
  btn.innerHTML = `<span>Lapozz vissza ahonnan idelapoztál</span><span class="choice-arrow">→ ${prevSection}</span>`;
  btn.addEventListener('click', () => loadSection(prevSection));
  container.appendChild(btn);
}

// ── SHOP SYSTEM ──────────────────────────────────────────────────────────────

function renderShopBlock(container, data) {
  const block = document.createElement('div');
  block.className = 'system-block shop-block';
  block.id = 'shop-block';
  container.appendChild(block);
  refreshShopBlock(block, data.shop.items);
}

function refreshShopBlock(block, items) {
  const gold = state.character.inventory.find(i => i.name === 'Aranypénz');
  const goldAmt = gold?.qty ?? 0;
  block.innerHTML = `
    <div class="shop-header">
      <span class="shop-title">🏪 Bolt</span>
      <span class="shop-gold">🪙 ${goldAmt} arany</span>
    </div>
    <div class="shop-items-grid"></div>
  `;
  const grid = block.querySelector('.shop-items-grid');
  items.forEach((shopItem, idx) => {
    const owned    = shopItem.unique && state.character.inventory.some(i => i.name === shopItem.item);
    const canAfford = goldAmt >= shopItem.price;
    const desc = shopItem.note ?? shopItem.effect ?? '';
    const row = document.createElement('div');
    row.className = 'shop-item-row';
    row.innerHTML = `
      <div class="shop-item-info">
        <span class="shop-item-name">${shopItem.item}</span>
        ${desc ? `<span class="shop-item-desc">${desc}</span>` : ''}
      </div>
      <div class="shop-item-buy">
        <span class="shop-item-price">🪙 ${shopItem.price}</span>
        <button class="shop-buy-btn" data-idx="${idx}"
          ${owned || !canAfford ? 'disabled' : ''}>
          ${owned ? 'Megvan' : !canAfford ? 'Kevés arany' : 'Megvesz'}
        </button>
      </div>
    `;
    grid.appendChild(row);
  });
  grid.querySelectorAll('.shop-buy-btn:not([disabled])').forEach(btn => {
    btn.addEventListener('click', () => {
      buyShopItem(items[parseInt(btn.dataset.idx)]);
      refreshShopBlock(block, items);
    });
  });
}

function buyShopItem(shopItem) {
  deductGold(shopItem.price);
  addItemToInventory({
    item:       shopItem.item,
    quantity:   shopItem.quantity ?? 1,
    note:       shopItem.note   ?? null,
    effect:     shopItem.effect ?? null,
    stat_bonus: shopItem.stat_bonus ?? null,
    unique:     shopItem.unique ?? false,
    slot:       shopItem.slot   ?? null,
    damage:     shopItem.damage ?? null,
    ...Object.fromEntries(ITEM_EXTRA_KEYS.filter(k => shopItem[k] != null).map(k => [k, shopItem[k]])),
  });
}

function renderEnding(container) {
  const endDiv = document.createElement('div');
  endDiv.className = 'choice-btn dead-end';
  endDiv.textContent = 'A kaland véget ért.';
  container.appendChild(endDiv);
  const btn = document.createElement('button');
  btn.className = 'btn-secondary';
  btn.style.marginTop = '1rem';
  btn.textContent = 'Új kaland kezdése';
  btn.addEventListener('click', () => showScreen('menu'));
  endRun();   // the adventure is over: the save is deleted
  container.appendChild(btn);
}

function showSectionError(id) {
  const wrap = document.getElementById('section-wrap');
  document.getElementById('section-number').textContent = `${id}. szakasz`;
  document.getElementById('section-text').textContent   = `Ez a szakasz (${id}) hiányzik az adatokból.`;
  document.getElementById('choices').innerHTML = '';
  wrap.classList.add('visible');
}

// ── DICE ANIMATION ────────────────────────────────────────────────────────────

// Roll "NdM(+K)" die by die so each die can be shown; anything fancier becomes one total tile.
function* rollFormulaDetailedG(formula) {
  const m = (formula || '1d6').trim().match(/^(\d*)d(\d+)\s*([+-]\s*\d+)?$/i);
  if (!m) return { dice: [], total: yield* rollDamageG(formula || '1d6'), sides: 6 };
  const count = parseInt(m[1] || '1'), sides = parseInt(m[2]);
  const dice = yield* rollDiceG(count, sides);
  const mod = m[3] ? parseInt(m[3].replace(/\s/g, '')) : 0;
  return { dice, mod, sides, total: dice.reduce((a, b) => a + b, 0) + mod };
}

// Shows tumbling dice in `resultEl`, settles them one after another on `tiles[i].value`, then calls done().
// tiles: [{ value, max, label }]; max is the highest number the tile cycles through while rolling.
function animateDice(resultEl, tiles, done) {
  resultEl.classList.remove('hidden');
  resultEl.classList.add('dice-tray');
  resultEl.innerHTML = tiles.map(t =>
    `<span class="die rolling">${t.label ? `<small>${t.label}</small>` : ''}<b>?</b></span>`).join('');
  const els = [...resultEl.querySelectorAll('.die')];
  const reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const settle = i => { els[i].classList.remove('rolling'); els[i].querySelector('b').textContent = tiles[i].value; };
  if (reduced) { tiles.forEach((_, i) => settle(i)); done(); return; }
  const start = performance.now();
  const timer = setInterval(() => {
    const t = performance.now() - start;
    let allDone = true;
    tiles.forEach((tile, i) => {
      if (!els[i].classList.contains('rolling')) return;
      if (t >= 700 + i * 180) { settle(i); return; }
      allDone = false;
      els[i].querySelector('b').textContent = Math.floor(Math.random() * (tile.max || 6)) + 1;
    });
    if (allDone) { clearInterval(timer); done(); }
  }, 70);
}

// Appends the short result line under the dice
function showRollOutcome(resultEl, vs, passed, okText = 'Sikeres!', failText = 'Sikertelen') {
  resultEl.insertAdjacentHTML('beforeend',
    `${vs ? `<span class="roll-vs">${vs}</span>` : ''}<span class="roll-outcome ${passed ? 'success' : 'failure'}">${passed ? okText : failText}</span>`);
}

// A dice result that decides where the story goes is stored the moment it is shown. Closing the tab during the
// short pause before the page turns resumes at that destination, so a bad roll can never be rolled again.
function lockNav(target) {
  if (target === undefined || target === null) return;
  state.pendingNav = target;
  scheduleLive();
}

// ── LUCK TEST ─────────────────────────────────────────────────────────────────

function renderLuckTestBlock(container, data) {
  // Some printed tests are skipped entirely when the character has a bypass item.
  const bypass = (data.choices || []).slice(2).filter(c => c.bypass_luck && (c.requires || []).every(n => allHeroes().some(h => h.inventory.some(i => i.name === n && i.qty > 0))));
  if (bypass.length) { renderChoices(container, bypass); return; }
  const block = document.createElement('div');
  block.className = 'system-block luck-block';
  block.innerHTML = `
    <div class="system-block-title">Szerencsepróba</div>
    <div class="luck-current">Jelenlegi szerencse: <strong id="luck-display">${state.character.current.szerencse}</strong></div>
    <button class="btn-roll" id="btn-luck-roll">Dobás (2d6)</button>
    <div class="roll-result hidden" id="luck-result"></div>
  `;
  container.appendChild(block);
  // choices after the success / failure pair (e.g. "Ha van nálad egy madártoll, lapozz a 162-re") stay available as buttons
  const extraLuckChoices = (data.choices || []).slice(2).filter(c => !c.bypass_luck && c.luck_fail_from === undefined);
  if (extraLuckChoices.length) renderChoices(container, extraLuckChoices);
  document.getElementById('btn-luck-roll').addEventListener('click', () => runDice((function* () {
    if (!block.isConnected) return;
    document.getElementById('btn-luck-roll').disabled = true;
    container.querySelectorAll('.choice-btn').forEach(b => b.disabled = true);
    const stillCurrent = () => block.isConnected && state.currentSection === data.id && document.getElementById('screen-game').classList.contains('active');
    // Item with luck_cycle: N (a lucky horseshoe): only every Nth test is rolled; before that the first N-3 succeed
    // automatically and the one before the rolled test fails automatically. Auto results cost no luck.
    // Item with luck_fails (a curse): every luck test is failed automatically and costs no luck.
    const curse = state.character.inventory.find(i => i.luck_fails);
    if (curse) {
      const resultEl = document.getElementById('luck-result');
      resultEl.classList.remove('hidden');
      showRollOutcome(resultEl, curse.name, false, '', `${curse.name}: a próba automatikusan balul sül el.`);
      const curseTarget = data.choices[1];
      lockNav(curseTarget?.target);
      setTimeout(() => {
        if (!stillCurrent()) return;
        block.remove();
        if (curseTarget) loadSection(curseTarget.target);
      }, 1300);
      return;
    }
    const cycleItem = state.character.inventory.find(i => i.luck_cycle);
    if (cycleItem) {
      const step = (state.flags.luckTests || 0) % cycleItem.luck_cycle;
      state.flags.luckTests = (state.flags.luckTests || 0) + 1;
      if (step !== cycleItem.luck_cycle - 1) {
        const auto = step < cycleItem.luck_cycle - 2;
        const resultEl = document.getElementById('luck-result');
        resultEl.classList.remove('hidden');
        showRollOutcome(resultEl, cycleItem.name, auto, `${cycleItem.name}: a próba automatikusan sikerül.`, `${cycleItem.name}: a próba automatikusan balul sül el.`);
        const autoTarget = auto ? data.choices[0] : data.choices[1];
        lockNav(autoTarget?.target);
        setTimeout(() => {
          if (!stillCurrent()) return;
          block.remove();
          if (autoTarget) loadSection(autoTarget.target);
        }, 1300);
        return;
      }
    }
    diceLabel = 'Szerencsepróba';
    const dice   = yield* rollDiceG(2, 6);
    const roll   = dice[0] + dice[1];
    const luck   = state.character.current.szerencse;
    const passed = roll <= luck;
    const resultEl = document.getElementById('luck-result');
    // luck (and the choice) are only applied once the dice have settled
    animateDice(resultEl, dice.map(v => ({ value: v, max: 6 })), () => {
      if (!stillCurrent()) return;
      state.character.current.szerencse = Math.max(0, luck - 1);
      renderStats();
      showRollOutcome(resultEl, `${roll} vs ${luck}`, passed);
      // luck_fail_from: a failed test leads somewhere that depends on the paragraph you came from (the way you were heading)
      const cameFrom = state.history[state.history.length - 2];
      const failChoice = (data.choices || []).slice(1).find(c => c.luck_fail_from !== undefined && c.luck_fail_from === cameFrom) || data.choices[1];
      const luckTarget = passed ? data.choices[0] : failChoice;
      lockNav(luckTarget?.target);
      setTimeout(() => {
        if (!stillCurrent()) return;
        block.remove();
        if (luckTarget) loadSection(luckTarget.target);
        else renderChoices(container, data.choices);
      }, 1300);
    });
  })()));
}

// ── CHASE / ESCAPE MECHANIC ───────────────────────────────────────────────────

function renderChaseBlock(container, data) {
  const chase      = data.chase || {};
  const pRolls     = chase.player_rolls || 10;
  const eRolls     = chase.enemy_rolls  || 10;
  const sides      = chase.dice_sides   || 6;
  const enemyLabel = chase.enemy_label  || 'ellenfél';

  const block = document.createElement('div');
  block.className = 'system-block luck-block';
  block.innerHTML = `
    <div class="system-block-title">Menekülési próba</div>
    <button class="btn-roll" id="btn-chase-roll">Dobás (${pRolls}d${sides})</button>
    <div class="roll-result hidden" id="chase-result"></div>
  `;
  container.appendChild(block);

  // race: round-by-round run over a distance (chase.race = { target, lead, gap, fall_rate }):
  //   the player starts `lead` metres on, every round both sides roll a d6; the chaser (if `gap` is set) catches the
  //   player when its total reaches player total + gap; with `fall_rate` the ground behind the player vanishes
  //   that many metres a round. Escape = reaching `target`. choices[escaped_idx] is the success route (default 1).
  if (chase.race) {
    const race = chase.race;
    const escIdx = chase.escaped_idx ?? 1;
    block.querySelector('#btn-chase-roll').textContent = 'Futás!';
    block.querySelector('#btn-chase-roll').addEventListener('click', () => runDice((function* () {
      let pos = race.lead || 0, chaser = 0, rounds = 0, escaped = null;
      const lines = [];
      while (escaped === null && rounds < 100) {
        rounds++;
        diceLabel = `Futás, ${rounds}. kör (te)`;
        const pr = yield* d6G();
        pos += pr;
        let line = `${rounds}. kör: +${pr} (${pos} m)`;
        if (race.gap !== undefined) {
          diceLabel = `Futás, ${rounds}. kör (üldöződ)`;
          const cr = yield* d6G();
          chaser += cr;
          line += `, üldöződ +${cr} (${chaser})`;
        }
        lines.push(line);
        const distance = race.lead_counts === false ? pos - (race.lead || 0) : pos;
        if (distance >= race.target) escaped = true;
        else if (race.gap !== undefined && chaser >= (pos - (race.lead || 0)) + race.gap) escaped = false;
        else if (race.fall_rate && race.fall_rate * rounds >= pos) escaped = false;
      }
      const resultEl = block.querySelector('#chase-result');
      resultEl.classList.remove('hidden');
      resultEl.innerHTML = lines.map(l => `<div>${l}</div>`).join('') +
        `<span class="roll-outcome ${escaped ? 'success' : 'failure'}">${escaped ? 'Sikerült!' : 'Nem sikerült!'}</span>`;
      block.querySelector('#btn-chase-roll').disabled = true;
      const raceTarget = data.choices[escaped ? escIdx : (escIdx === 0 ? 1 : 0)];
      lockNav(raceTarget?.target);
      setTimeout(() => { if (raceTarget) loadSection(raceTarget.target); }, 2600);
    })()));
    return;
  }

  block.querySelector('#btn-chase-roll').addEventListener('click', () => runDice((function* () {
    let playerTotal = 0, enemyTotal = 0;
    diceLabel = 'Menekülés (te)';
    playerTotal = sumOf(yield* rollDiceG(pRolls, sides));
    diceLabel = 'Menekülés (ellenfél)';
    enemyTotal  = sumOf(yield* rollDiceG(eRolls, sides));
    const escaped = enemyTotal <= playerTotal;

    const resultEl = block.querySelector('#chase-result');
    block.querySelector('#btn-chase-roll').disabled = true;
    animateDice(resultEl, [
      { value: playerTotal, max: pRolls * sides, label: 'te' },
      { value: enemyTotal,  max: eRolls * sides, label: enemyLabel },
    ], () => {
      showRollOutcome(resultEl, '', escaped, 'Sikerült elmenekülnöd!', 'Utolért!');
      // choices[0] = caught, choices[1] = escaped
      const chaseTarget = escaped ? data.choices[1] : data.choices[0];
      lockNav(chaseTarget?.target);
      setTimeout(() => { if (chaseTarget) loadSection(chaseTarget.target); }, 1300);
    });
  })()));
}

// ── RANDOM JUMP (printed "roll 3d6: even → subtract from this paragraph, odd → add") ─────────────

function renderRandomJumpBlock(container, data) {
  const rj = data.random_jump;
  const block = document.createElement('div');
  block.className = 'system-block luck-block';
  block.innerHTML = `
    <div class="system-block-title">Kockadobás</div>
    <button class="btn-roll" id="btn-random-jump">Dobás (${rj.formula})</button>
    <div class="roll-result hidden" id="random-jump-result"></div>
  `;
  container.appendChild(block);
  block.querySelector('#btn-random-jump').addEventListener('click', () => runDice((function* () {
    const btn = block.querySelector('#btn-random-jump');
    btn.disabled = true;
    diceLabel = `Ugrás (${rj.formula})`;
    const r = yield* rollFormulaDetailedG(rj.formula);
    const sum = r.total;
    const target = sum % 2 === 0 ? rj.base - sum : rj.base + sum;
    const resultEl = block.querySelector('#random-jump-result');
    const tiles = r.dice.length ? r.dice.map(v => ({ value: v, max: r.sides })) : [{ value: sum, max: 18 }];
    animateDice(resultEl, tiles, () => {
      resultEl.insertAdjacentHTML('beforeend', `<span class="roll-vs">= ${sum}, ${sum % 2 === 0 ? 'páros: ' + rj.base + ' − ' + sum : 'páratlan: ' + rj.base + ' + ' + sum}</span><span class="roll-outcome success">→ ${target}</span>`);
      lockNav(target);
      setTimeout(() => loadSection(target), 1500);
    });
  })()));
}

// ── DICE CHECK MECHANIC ───────────────────────────────────────────────────────

function renderDiceCheckBlock(container, data) {
  const check = data.dice_check || {};
  // go / fail: indexes of the choices used for success / failure (default 0 / 1).
  // Other choices stay available as normal buttons (e.g. "do not even try").
  const goIdx   = check.go ?? 0;
  const failIdx = check.fail ?? 1;
  const trials  = check.trials || 1;
  const block = document.createElement('div');
  block.className = 'system-block luck-block';
  block.innerHTML = `
    <div class="system-block-title">Kockadobás</div>
    <button class="btn-roll" id="btn-dice-check">Dobás (${check.formula || '1d6'}${trials > 1 ? ' × ' + trials : ''})</button>
    <div class="roll-result hidden" id="dice-check-result"></div>
  `;
  container.appendChild(block);

  const isPass = result => {
    // parity: 'even' or 'odd' passes on that parity; max: pass on result <= max; otherwise result >= threshold
    if (check.parity) return (result % 2 === 0) === (check.parity === 'even');
    // against_stat: "harci dobás a saját védettségi szinted ellen": the roll (+ add) must beat the player's own stat
    if (check.against_stat) return result > (state.character.current[check.against_stat] || 0);
    if (check.max !== undefined) return result <= check.max;
    // vs_stat: "roll three dice, a sum higher than your attack skill fails" — passes on a sum up to the stat
    if (check.vs_stat) return result <= (state.character.current[check.vs_stat] || 0);
    return result >= (check.threshold ?? 4);
  };
  const vsLabel = check.parity
    ? (check.parity === 'even' ? 'páros?' : 'páratlan?')
    : check.against_stat ? `> a saját ${STAT_LABELS[check.against_stat] || check.against_stat} (${state.character.current[check.against_stat] || 0})`
    : (check.max !== undefined ? `≤ ${check.max}` : (check.vs_stat ? `≤ ${state.character.current[check.vs_stat] || 0}` : `≥ ${check.threshold ?? 4}`));
  const goTo = idx => { const c = data.choices[idx]; if (c) loadSection(c.target); };
  const lockTo = idx => lockNav(data.choices[idx]?.target);
  const hurt = () => {
    if (!check.fail_damage) return;
    state.character.current.eletero -= check.fail_damage;
    renderStats();
    showItemToast(`Életerő −${check.fail_damage}`, false);
  };

  block.querySelector('#btn-dice-check').addEventListener('click', () => runDice((function* () {
    const btn = block.querySelector('#btn-dice-check');
    const resultEl = block.querySelector('#dice-check-result');
    btn.disabled = true;
    const formula = check.formula || '1d6';
    const tileOf = r => ({ value: r.total, max: r.dice.length ? r.sides * r.dice.length + (r.mod || 0) : 18 });

    if (check.climb) {
      // climb: up to N rolls against a stat; the first sum above it sends you to that attempt's section, N passes win
      const stat = state.character.current[check.vs_stat] || 0;
      const rolls = [];
      let failAt = -1;
      for (let t = 0; t < check.climb.fails.length; t++) {
        diceLabel = `${t + 1}. kísérlet (${formula}), legfeljebb ${stat}`;
        const r = yield* rollFormulaDetailedG(formula);
        rolls.push(r);
        if (r.total > stat) { failAt = t; break; }
      }
      const idx = failAt < 0 ? check.climb.go : check.climb.fails[failAt];
      animateDice(resultEl, rolls.map(tileOf), () => {
        const els = [...resultEl.querySelectorAll('.die')];
        rolls.forEach((r, i) => els[i]?.classList.add(r.total <= stat ? 'die-ok' : 'die-bad'));
        showRollOutcome(resultEl, `≤ ${stat}`, failAt < 0, 'Sikeres!', `${failAt + 1}. kísérletre elbuktál`);
        lockTo(idx);
        setTimeout(() => goTo(idx), 1500);
      });
      return;
    }

    if (trials > 1) {
      // Several rolls, each failure costs life; the route is the same in the end
      const rolls = [];
      for (let t = 0; t < trials; t++) {
        diceLabel = `Próba (${formula})${trials > 1 ? `, ${t + 1}. dobás` : ''}`;
        rolls.push(yield* rollFormulaDetailedG(formula));
      }
      animateDice(resultEl, rolls.map(tileOf), () => {
        const els = [...resultEl.querySelectorAll('.die')];
        rolls.forEach((r, i) => {
          const ok = isPass(r.total);
          if (!ok) hurt();
          els[i].classList.add(ok ? 'die-ok' : 'die-bad');
        });
        const fails = rolls.filter(r => !isPass(r.total)).length;
        showRollOutcome(resultEl, '', fails === 0, 'Sikeres!', `−${fails * (check.fail_damage || 0)} ÉL`);
        if (state.character.current.eletero > 0) lockTo(goIdx);
        setTimeout(() => {
          if (state.character.current.eletero <= 0) { renderSection(data); return; }
          goTo(goIdx);
        }, 1500);
      });
      return;
    }

    if (check.match) {
      // "match" check: roll twice, the check succeeds when both totals are equal; cost_each life points are paid before every attempt
      if (check.cost_each) {
        state.character.current.eletero -= check.cost_each;
        renderStats();
        showItemToast(`Életerő −${check.cost_each}`, false);
      }
      diceLabel = 'Első dobás';
      const first = yield* rollFormulaDetailedG(formula);
      diceLabel = 'Második dobás';
      const second = yield* rollFormulaDetailedG(formula);
      const hit = first.total === second.total;
      animateDice(resultEl, [{ value: first.total, max: tileOf(first).max, label: '1.' }, { value: second.total, max: tileOf(second).max, label: '2.' }], () => {
        showRollOutcome(resultEl, `${first.total} / ${second.total}`, hit, check.hit_text || 'Egyezik!', check.miss_text || 'Nem egyezik.');
        if (hit && state.character.current.eletero > 0) { lockTo(goIdx); setTimeout(() => goTo(goIdx), 1400); return; }
        setTimeout(() => {
          if (state.character.current.eletero <= 0) { renderSection(data); return; }
          btn.disabled = false;
          btn.textContent = 'Újra dobok';
        }, 1200);
      });
      return;
    }

    diceLabel = `Próba (${formula})`;
    const r = yield* rollFormulaDetailedG(formula);
    // add_stat: a "harci dobás" (attack roll against a printed defence): the player's stat is added to the roll
    const statBonus = (check.add_stat ? (state.character.current[check.add_stat] || 0) : 0) + (check.add || 0);   // add: a printed fixed bonus ("15-ös támadóérték")
    const result = r.total + statBonus;
    const passed = isPass(result);
    // show the individual dice, plus the total when there is more than one die or a modifier
    const tiles = r.dice.length ? r.dice.map(v => ({ value: v, max: r.sides })) : [];
    if (!r.dice.length || r.dice.length > 1 || r.mod || statBonus) tiles.push({ value: result, max: tileOf(r).max + statBonus, label: tiles.length ? (statBonus ? `össz. (+${statBonus})` : 'össz.') : '' });
    animateDice(resultEl, tiles, () => {
      showRollOutcome(resultEl, vsLabel, passed);
      if (!passed && check.retry) {
        // Failed rolls cost life, but the roll may be repeated until it works or life runs out
        hurt();
        setTimeout(() => {
          if (state.character.current.eletero <= 0) { goTo(failIdx); return; }
          btn.disabled = false;
          btn.textContent = 'Újra dobok';
        }, 1200);
        return;
      }
      lockTo(passed ? goIdx : failIdx);
      setTimeout(() => goTo(passed ? goIdx : failIdx), 1400);
    });
  })()));

  // Choices that are not the success / failure route remain normal buttons
  const usedIdx = check.climb ? [check.climb.go, ...check.climb.fails] : [goIdx, failIdx];
  const extra = (data.choices || []).filter((c, i) => !usedIdx.includes(i));
  if (extra.length) renderChoices(container, extra);
}

// ── COMBAT SYSTEM ─────────────────────────────────────────────────────────────

// Rebuilds the fight of a continued game exactly as it stood (no roll is made again).
function resumeCombatBlock(container, data, snap) {
  const { sectionId, ownerIdx, logLines, ...rest } = snap;
  const combat = { ...rest, logLines: [...(logLines || [])], sectionData: data, penaltyOwner: allHeroes()[ownerIdx] || state.character };
  state.combat = combat;
  const block = document.createElement('div');
  block.className = 'system-block combat-block';
  block.id = 'combat-block';
  container.appendChild(block);
  renderCombatUI(block);
  const log = document.getElementById('combat-log');
  for (const msg of combat.logLines) {
    const line = document.createElement('div');
    line.className = 'log-line';
    line.textContent = msg;
    log?.appendChild(line);
  }
  if (log) log.scrollTop = log.scrollHeight;
  renderStats();
  const phase = combat.phase;
  if (!phase) return;                                   // initiative not rolled yet: the fresh UI is already right
  if (phase === 'ended') { resetCombatControls(); showVictoryChoices(); return; }
  clearTimeout(combatTurnTimer); combatTurnTimer = null;
  if (phase === 'player' && !combat._stunAck) {
    if (state.party && typeof window.partyNextHero === 'function') {
      combat.queue = [state.party.active, ...(combat.queue || []).filter(i => i !== state.party.active)];
      window.partyNextHero();
    } else showPlayerTurn();
    return;
  }
  // the foe's turn: whatever was already rolled stays rolled, the rest of the round carries on
  combat._stunAck = false;
  if (phase === 'enemy' || phase === 'enemy-wait') {
    if (phase === 'enemy') {
      combat._resumedEnemy = true;
      if (combat._cur != null && combat._curRolled && !(combat._attacked || []).includes(combat._cur)) (combat._attacked = combat._attacked || []).push(combat._cur);
      combat._cur = null;
    }
  }
  combat.queue = [];
  combat.phase = 'player';
  showEnemyTurn();
}

function renderCombatBlock(container, data) {
  if (state.resumeCombat) { const snap = state.resumeCombat; state.resumeCombat = null; resumeCombatBlock(container, data, snap); return; }
  const combatEv = getCombatEvents(data);
  const specialRules = combatEv?.special_rules || [];

  // Stamp special rules onto each enemy object by name
  const enemies = data.enemies.map(e => {
    const obj = { ...e, currentHp: e.eletero };
    for (const rule of specialRules) {
      if (rule.target && rule.target !== e.name) continue;
      if (rule.type === 'enemy_regenerate')  { if (rule.per_round) obj._regenRound = rule.amount; else obj._regenerate = rule.amount; } // per_round: heals every round instead of after each hit taken
      if (rule.type === 'ally_damage')       obj._allyDamage = rule;           // companions wound it: every N rounds it loses `amount` (or a `roll`) life points
      if (rule.type === 'attacks_you_on')    obj._attacksYouOn = rule;         // solo: it attacks you only when a die roll reaches `min` (otherwise your companions)
      if (rule.type === 'enemy_first_attack') obj._firstAttack = rule;         // its very first attack uses `tk` and multiplies the damage by `damage_mult`
      if (rule.type === 'charged_attack')    obj._charged = { name: rule.name || 'Különleges támadás', damage: rule.damage, left: rule.charges }; // the first N attacks use this damage (e.g. spells), then the normal weapon
      if (rule.type === 'luck_on_hit')       obj._luckOnHit = rule;            // every hit it lands forces a luck test; failing costs a stat for the rest of the fight
      if (rule.type === 'attacks_last')      obj._attacksLast = true;          // strikes after the other foes each round
      if (rule.type === 'attacks_every')     obj._attacksEvery = rule;         // attacks only every Nth round (optionally only while other foes live, with a TK bonus from behind)
      if (rule.type === 'heal_at_half')      obj._healAtHalf = true;           // at half life it drinks a vial (loses a turn) and returns to full life, unless killed meanwhile
      if (rule.type === 'vs_after_hit')      obj._vsAfterHit = rule.vs;        // after your first hit it is stuck: its defence drops to `vs`
      if (rule.type === 'bonus_damage_on_hit') obj._bonusOnHit = rule;         // each hit it lands: a d6 decides (parity) whether extra damage (poison…) follows
      if (rule.type === 'destroys_magic_item') obj._destroysMagic = true;      // each hit it lands wipes the magic out of one of your items
      if (rule.type === 'multi_attack')      obj._multiAttack = rule.count;
      if (rule.type === 'stat_drain')        obj._statDrain = { stat: rule.stat, amount: rule.amount };
      if (rule.type === 'mental_drain')      obj._mentalDrain = true;         // psionic strike instead of a weapon attack: d6 even = every stat but luck -1 for good
      if (rule.type === 'permanent_damage')  obj._permanentDamage = true;
      if (rule.type === 'fixed_weapon_damage') obj._fixedWeaponDamage = rule.amount; // weapon hits always do exactly this much (spells unaffected)
      if (rule.type === 'only_magic')        obj._onlyMagic = true;           // hurt only by spells or a magic weapon
      if (rule.type === 'survive_rounds')    obj._surviveRounds = rule.rounds; // the fight ends in victory once the player has lived through this many rounds
      if (rule.type === 'yield_at_hp')       obj._yieldHp = rule.hp;          // gives up at or below this many HP
      if (rule.type === 'enemy_magic')       { obj._magicAlso = !!rule.also_weapon; obj._mp = rule.mp; obj._fleeNoMp = !!rule.flee_when_empty; obj._magicRounds = rule.rounds || null; } // rounds: 'odd' | 'even' = casts only on those rounds
      if (rule.type === 'auto_hit')          obj._autoHit = rule.amount;       // every round it hurts you for exactly this much, no attack roll
      if (rule.type === 'periodic_attack')   obj._periodic = rule;             // extra strike every N rounds (damage / stat loss, optional attack roll)
      if (rule.type === 'death_roll')        obj._deathRoll = rule.total;      // each hit: 2d6 equal to total = instant death
      if (rule.type === 'max_hit_drain')     obj._maxHitDrain = { stat: rule.stat, amount: rule.amount }; // a maximum damage roll costs a stat point for good
      if (rule.type === 'attack_damages')    obj._attackDamages = rule.list;   // per-attack damage ranges of a multi-attack foe
      if (rule.type === 'permanent_part')    obj._permanentPart = rule.amount; // that much of every wound is permanent
      if (rule.type === 'consecutive_hits_to_lose') obj._consecLose = rule.count; // N hits in a row end the fight in defeat
      if (rule.type === 'poison_on_hit')     obj._poison = rule;               // first hit starts a per-paragraph life drain
      if (rule.type === 'first_after_hit')   obj._firstAfterHit = true;        // once it has hurt you it strikes first
      if (rule.type === 'extra_attack_on_max') obj._extraOnMax = true;         // a maximum damage roll gives it another attack
      if (rule.type === 'reflect_spells')    obj._reflectSpells = true;        // d6 1-3: your spell hits you instead
      if (rule.type === 'skip_first_round')  { obj._skipFirstRound = true; if (rule.reason) obj._skipReason = rule.reason; } // does not attack in round one
      if (rule.type === 'joins_round')       obj._joinRound = rule.round;      // reinforcement: takes no part before this round (fights once the fighters of the earlier rounds are done)
      if (rule.type === 'ranged_arrows')     obj._arrows = rule.arrows;        // shoots from a rooftop: cannot be reached until the arrows run out, then fights hand to hand
      if (rule.type === 'random_stat_drain') obj._randStatDrain = rule;        // every hit permanently drains one stat chosen by a die; death_at_zero: a stat at 0 means death
      if (rule.type === 'spell_immunity')    obj._spellImmuneExcept = rule.except || [];  // every attack spell except the listed ones is wasted on it
      if (rule.type === 'targets_ally')      obj._targetsAlly = rule.ally;     // strikes that ally while it lives instead of you
      if (rule.type === 'foe_spell_attack')  obj._spellAttack = rule;          // its blow is a named spell: a defence spell may answer it (defense_halves: halves instead of stopping)
      if (rule.type === 'dormant')           obj._dormant = true;              // stays out of the fight until an ally turns on you
      if (rule.type === 'first_round_bonus') obj._firstRoundBonus = rule;      // your first strike on it: +roll, damage x mult
      if (rule.type === 'first_hit_absorbed') obj._firstHitAbsorbed = true;    // your first successful hit does nothing (a magic cloak moves it out of the way)
      if (rule.type === 'mirror_images')     obj._mirrorImages = rule.count;   // N decoys: each hit lands on one of N+1 figures (d(N+1) = 1 is the real one), a decoy bursts
      if (rule.type === 'mirror_player') {
        // The foe has the player's current stats and fights with the same weapon
        const pc = state.character.current;
        obj.eletero = obj.currentHp = pc.eletero;
        obj.tamadasi_kepesseg = pc.tamadasi_kepesseg;
        obj.vedettsegi_szint  = pc.vedettsegi_szint;
        const weaponName = state.character.equipped?.weapon;
        const weapon = state.character.inventory.find(i => i.name === weaponName);
        obj.damage = weapon?.damage ?? '1-6';
      }
    }
    return obj;
  });

  state.combat = {
    enemies,
    sectionData:         data,
    playerAttackBonus:   0,
    strongArmAttacksLeft: 0,
    speedPotion:         specialRules.some(r => r.type === 'player_attacks_twice'),   // you strike twice a round (bare hands, book rule)
    playerDamageRange:   specialRules.find(r => r.type === 'player_damage_range')?.range || null,   // your hits do this printed range whatever you hold
    afterFirstPenalty:   specialRules.find(r => r.type === 'penalty_after_first_attack') || null,   // from your second attack on: stat penalty until the fight ends
    penaltyOwner: state.character,
    noFlee: specialRules.some(r => r.type === 'no_flee'),
    noMagic: specialRules.some(r => r.type === 'no_magic'),
    enemyFirstRound: specialRules.some(r => r.type === 'enemy_first_round'),
    foeFirstAlways: specialRules.some(r => r.type === 'foe_first_always'),
    allies: (specialRules.find(r => r.type === 'ally_fighters')?.allies || []).map(a => ({ ...a, currentHp: a.eletero, _mp: a.varazsero || 0 })),
    allyHostile: specialRules.find(r => r.type === 'ally_fighters')?.turns_hostile || null,
    maxAttackers: specialRules.find(r => r.type === 'max_attackers') || null,
    rearAttack: specialRules.find(r => r.type === 'rear_attack') || null,
    gauntlet: specialRules.find(r => r.type === 'luck_gauntlet') || null,
    scriptedSpells: specialRules.filter(r => r.type === 'scripted_spell').map(r => ({ ...r, done: false })),
    playerFirstRound: specialRules.some(r => r.type === 'player_first_round') || (enemies.length > 0 && enemies.every(e => e._attacksLast)),
    winAfterKills: specialRules.find(r => r.type === 'win_after_kills')?.count || 0,              // the fight is won as soon as this many foes are dead
    playerYieldBelow: specialRules.find(r => r.type === 'player_yield_below')?.fraction || 0,     // the fight ends in defeat when your life falls below this fraction of the maximum
    playerDamagePenalty: specialRules.filter(r => r.type === 'player_damage_penalty').reduce((n, r) => n + (r.amount || 0), 0),
    round: 0,
    playerAttackCount: 0,
    enemyStarted: false,
    tempPenalties: {},
  };
  // player_stunned: you cannot attack for a few rounds (VS is lowered meanwhile)
  for (const rule of specialRules) {
    if (rule.type !== 'player_stunned') continue;
    state.combat.stunRounds = rollDamage(String(rule.rounds || 'd6'));
    if (rule.vs_penalty) {
      state.character.current.vedettsegi_szint -= rule.vs_penalty;
      state.combat.tempPenalties.vedettsegi_szint = (state.combat.tempPenalties.vedettsegi_szint || 0) + rule.vs_penalty;
      state.combat.stunVsPenalty = rule.vs_penalty;
    }
    state.combat._preDamageLog = state.combat._preDamageLog || [];
    state.combat._preDamageLog.push(`⚠ ${rule.reason || 'Nem tudsz támadni'}: ${state.combat.stunRounds} körig`);
  }

  // player_combat_penalty: temporary stat penalties that last until the combat ends
  for (const rule of specialRules) {
    // player_stat_penalty { stat, amount } is the single-stat spelling of player_combat_penalty (amount may be written negative)
    let penaltyStats = rule.type === 'player_stat_penalty' ? { [rule.stat]: Math.abs(rule.amount || 0) } : rule.stats;
    // halve: stats that are cut to half (rounded down loss) for the fight, e.g. a spell that halves the defence
    if (rule.halve) penaltyStats = { ...(penaltyStats || {}), ...Object.fromEntries(rule.halve.map(st => [st, Math.ceil((state.character.current[st] || 0) / 2)])) };
    if (rule.type === 'player_combat_penalty' || rule.type === 'player_stat_penalty') {
      for (const [stat, amount] of Object.entries(penaltyStats || {})) {
        state.character.current[stat] = (state.character.current[stat] || 0) - amount;
        state.combat.tempPenalties[stat] = (state.combat.tempPenalties[stat] || 0) + amount;
      }
      state.combat._preDamageLog = state.combat._preDamageLog || [];
      state.combat._preDamageLog.push(`⚠ ${rule.reason || 'Hátrányos körülmények'}: ${Object.entries(penaltyStats).map(([k, v]) => `${STAT_LABELS[k] || k} −${v}`).join(', ')} a harc idejére`);
    }
  }

  // Apply player_pre_damage before combat starts
  for (const rule of specialRules) {
    if (rule.type === 'player_pre_damage') {
      // applied once per section: a loaded save of this fight must not hurt the player again
      state.flags.preDamageDone = state.flags.preDamageDone || {};
      if (state.flags.preDamageDone[data.id]) continue;
      state.flags.preDamageDone[data.id] = true;
      const player = state.character.current;
      const delta = rule.formula
        ? rollDamage(rule.formula.replace(/^-/, '')) * -1
        : (rule.amount || 0);
      player[rule.stat || 'eletero'] += delta;
      const msg = `⚡ ${rule.reason || 'Előzetes sérülés'}: ${delta} életerő`;
      // Will appear in combat log once the UI is rendered
      state.combat._preDamageLog = (state.combat._preDamageLog || []);
      state.combat._preDamageLog.push(msg);
    }
  }
  const block = document.createElement('div');
  block.className = 'system-block combat-block';
  block.id = 'combat-block';
  container.appendChild(block);
  if (partyAllDown()) { showDefeat(data, true); return; }
  renderCombatUI(block);
  // Flush pre-damage messages into the combat log after UI exists
  for (const msg of (state.combat._preDamageLog || [])) addCombatLog(msg);
  renderStats();
}

// Short list of the special rules stamped on a foe, so the combat window shows everything the text used to say
function enemyRuleNotes(e) {
  const n = [];
  const st = k => STAT_LABELS[k] || k;
  if (state.combat?.noMagic) n.push('mágiára immúnis');
  if (e._onlyMagic) n.push('csak varázslat vagy mágikus fegyver sebzi');
  if (e._mp && e._magicAlso) n.push(`minden körben varázslatot is mond (${e._mp} VE), mellette fegyverrel is támad`);
  else if (e._mp) n.push(`varázserővel támad (${e._mp} VE)${e._magicRounds ? ' csak ' + (e._magicRounds === 'odd' ? 'páratlan' : 'páros') + ' körökben, egyébként fegyverrel' : ', amíg el nem fogy, utána fegyverrel'}${e._fleeNoMp ? ' vagy elmenekül' : ''}`);
  if (e._regenerate) n.push(`minden találat után ${e._regenerate} ÉP-t regenerál`);
  if (e._regenRound) n.push(`minden körben ${e._regenRound} ÉP-t gyógyul`);
  if (e._allyDamage) { const a = e._allyDamage; n.push(`${a.every > 1 ? 'minden ' + a.every + '. körben' : 'minden körben'} a társaid ${a.roll ? '(' + a.roll + ')' : a.amount} ÉP-t sebeznek rajta`); }
  if (e._attacksYouOn && !state.party) n.push(`csak ${e._attacksYouOn.min || 5}-től felfelé (d${e._attacksYouOn.die || 6}) téged támad, különben a társaidat`);
  if (e._firstAttack) n.push(`első támadása: ${e._firstAttack.tk !== undefined ? 'Tám ' + e._firstAttack.tk : ''}${e._firstAttack.damage_mult ? ', ' + e._firstAttack.damage_mult + '× sebzés' : ''}`.replace(': ,', ':'));
  if (e._charged && e._charged.left > 0) n.push(`előbb ${e._charged.left}× ${e._charged.name} (${e._charged.damage}), utána a fegyvere`);
  if (e._luckOnHit) n.push(`minden találata után szerencsepróba: ha elvéted, ${STAT_LABELS[e._luckOnHit.stat || 'tamadasi_kepesseg'] || e._luckOnHit.stat} −${e._luckOnHit.amount || 1} a harc végéig`);
  if (e._attacksLast) n.push('mindig a kör végén támad');
  if (e._attacksEvery) { const a = e._attacksEvery; n.push(`csak minden ${a.every || 2}. körben támad${a.only_with_allies ? ', ha nem egyedül harcol (hátulról, Tám +' + (a.tk_bonus || 0) + ')' : ''}`); }
  if (e._healAtHalf) n.push('félig legyőzve felhajt egy üvegcsét (kimarad egy körből), és teljesen visszagyógyul');
  if (e._vsAfterHit !== undefined) n.push(`az első találat után megragad: Véd ${e._vsAfterHit}`);
  if (e._bonusOnHit) n.push(`minden találata után d6: ${e._bonusOnHit.parity === 'even' ? 'páros' : 'páratlan'} esetén további ${e._bonusOnHit.damage} sebzés (${e._bonusOnHit.name || 'méreg'})`);
  if (e._destroysMagic) n.push('minden találata egy mágikus tárgyad erejét elveszi');
  if (state.combat?.rearAttack && state.combat.enemies.length > 1 && e === state.combat.enemies[0]) n.push(`minden körben egyikük hátulról támad (Tám +${state.combat.rearAttack.tk || 0})`);
  if (state.combat?.maxAttackers && e === state.combat.enemies[0]) n.push(`egy körben csak ${state.combat.maxAttackers.count || 1} ellenfél fér hozzád${state.combat.maxAttackers.rotate ? ', felváltva' : ''}`);
  if (state.combat?.gauntlet && e === state.combat.enemies[0]) n.push('miután megragadt, minden körben szerencsepróba — egy kudarc véget vet a harcnak');
  for (const sp of state.combat?.scriptedSpells || []) if (e === state.combat.enemies[0]) n.push(`${sp.caster || 'a főnök'} a(z) ${sp.round}. körben varázslatot mond rád (${sp.mp} VE)`);
  if (e.note) n.push(e.note);
  if (state.combat?.speedPotion && state.combat.sectionData && getCombatEvents(state.combat.sectionData)?.special_rules?.some(r => r.type === 'player_attacks_twice')) n.push('te körönként kétszer támadsz');
  if (state.combat?.playerDamageRange) n.push(`a te találataid ${state.combat.playerDamageRange} sebzést okoznak`);
  if (state.combat?.afterFirstPenalty && !state.combat._afterFirstDone) n.push('az első támadásod után: ' + Object.entries(state.combat.afterFirstPenalty.stats || {}).map(([k, v]) => `${STAT_LABELS[k] || k} −${v}`).join(', '));
  if (state.combat?.playerDamagePenalty) n.push(`az általad okozott sebzésből ${state.combat.playerDamagePenalty} pont levonódik`);
  if (e._multiAttack > 1) n.push(`körönként ${e._multiAttack}× támad`);
  if (e._statDrain) n.push(`minden találata ${e._statDrain.amount || 1} ponttal csökkenti a(z) ${st(e._statDrain.stat)} értékedet`);
  if (e._permanentDamage) n.push('sebzése maradandó');
  if (e._permanentPart) n.push(`minden seb ${e._permanentPart} pontja maradandó`);
  if (e._maxHitDrain) n.push(`maximális sebzésnél ${e._maxHitDrain.amount} pont ${st(e._maxHitDrain.stat)} vész el maradandóan`);
  if (e._mentalDrain) n.push('pszionikus csapás: páros dobásnál minden főértéked (a szerencse kivételével) 1-gyel csökken maradandóan');
  if (e._deathRoll) n.push(`minden találatnál 2d6 = ${e._deathRoll} esetén azonnal meghalsz`);
  if (e._periodic) {
    const p = e._periodic;
    const eff = Object.entries(p.stats || {}).map(([k, v]) => `${st(k)} −${v} maradandóan`).join(', ');
    n.push(`minden ${p.every}. körben${p.parity ? ' (páros dobásnál)' : ''} ${p.name ? p.name + ': ' : ''}extra támadás${p.damage ? ' (' + p.damage + ')' : ''}${eff ? ', találatnál ' + eff : ''}${p.needs_hit === false ? ', automatikusan talál' : ''}`);
  }
  if (e._autoHit) n.push(`körönként automatikusan sebez (${e._autoHit})`);
  if (e._firstHitAbsorbed && !e._firstHitDone) n.push('az első sikeres találatod nem sebzi: a varázsköpenye elmozdítja');
  if (e._mirrorImages > 0) n.push(`${e._mirrorImages} tükörképe van: a találatod 1/${e._mirrorImages + 1} eséllyel éri magát a lényt, különben egy tükörkép pukkan szét`);
  if (e._firstAfterHit) n.push('ha egyszer megsebzett, mindig ő támad először');
  if (e._extraOnMax) n.push('maximális sebzésnél újra támad');
  if (e._reflectSpells) n.push('a rá mondott varázslatot 1-3 dobásnál visszaveri');
  if (e._poison) n.push(`mérgező: ${e._poison.message || 'bekezdésenként életerőt veszítesz'}`);
  if (e._skipFirstRound) n.push(e._skipReason ? 'az első körben nem tud visszatámadni' : 'az első körben nem támad');
  if (e._joinRound && !e._joined) n.push(`a(z) ${e._joinRound}. körben csatlakozik a harchoz`);
  if (e._arrows > 0) n.push(`épület tetejéről lő, amíg van nyílvesszője (${e._arrows} db); addig nem érheted el, utána leereszkedik és kardjával harcol`);
  if (e._randStatDrain) { const r = e._randStatDrain; n.push(`minden találata maradandóan ${r.amount || 1} ponttal csökkenti egy értékedet (d6 dönt: ${(r.stats || ['eletero', 'tamadasi_kepesseg', 'vedettsegi_szint']).map(st).join(' / ')})${r.death_at_zero ? ' — ha bármelyik nullára csökken, meghaltál' : ''}`); }
  if (e._spellImmuneExcept) n.push(`minden támadó varázslat hatástalan rajta, kivéve: ${e._spellImmuneExcept.join(', ') || '—'}`);
  if (e._spellAttack) n.push(`támadása ${e._spellAttack.spell} varázslat${e._spellAttack.defense_halves ? ' — a védő varázslat felezi a sebzését' : ''}`);
  if (e._targetsAlly) n.push(`míg ${e._targetsAlly} él, őt támadja, nem téged`);
  if (e._dormant) n.push('szövetségesből ellenséggé válik, ha a másik szövetséges elesik');
  if (state.combat?.foeFirstAlways && e === state.combat.enemies[0]) n.push('minden körben először támad (nem a kezdeményezés dönt)');
  if (e._consecLose) n.push(`${e._consecLose} egymás utáni találata a harc elvesztését jelenti`);
  if (e._fixedWeaponDamage) n.push(`fegyverrel mindig ${e._fixedWeaponDamage} sebzést szenved`);
  if (e._yieldHp) n.push(`${e._yieldHp} ÉP alatt megadja magát`);
  return n.join(' · ');
}

function renderCombatUI(block) {
  const combat = state.combat;
  const player = state.character.current;
  const enemyRows = combat.enemies.map((e, i) => `
    <div class="combatant enemy-side" id="combatant-enemy-${i}"${e._dormant ? ' style="display:none"' : ''}>
      <div class="combatant-name ${e.currentHp <= 0 ? 'dead' : ''}">${e.name}</div>
      <div class="combatant-hp">
        <div class="combatant-hp-bar-wrap">
          <div class="combatant-hp-bar enemy-bar" id="enemy-hp-bar-${i}"
            style="width: ${e.currentHp <= 0 ? 0 : 100}%"></div>
        </div>
        <span id="enemy-hp-val-${i}">${Math.max(0, e.currentHp)} ÉL</span>
      </div>
      <div class="combatant-stat" id="enemy-stat-${i}">Tám: ${e.tamadasi_kepesseg} &nbsp;|&nbsp; Véd: ${e.vedettsegi_szint}${e.damage ? ` &nbsp;|&nbsp; Sebzés: ${String(e.damage).replace(/^(\d+)\s*[-–]\s*\1$/, "$1")}` : ''}${e._mp ? ` &nbsp;|&nbsp; Varázserő: ${e._mp}` : ''}</div>
      ${enemyRuleNotes(e) ? `<div class="combatant-notes">${enemyRuleNotes(e)}</div>` : ''}
      <div class="enemy-status-badges" id="enemy-status-${i}"></div>
    </div>
  `).join('');

  block.innerHTML = `
    <div class="system-block-title">Harc</div>
    ${allyRowsHtml()}
    <div class="combat-layout">
      <div class="combatant player-side">
        <div class="combatant-name">Te</div>
        <div class="combatant-hp">
          <div class="combatant-hp-bar-wrap">
            <div class="combatant-hp-bar player-bar" id="player-hp-bar"
              style="width: ${Math.max(0,(player.eletero/state.character.max.eletero)*100)}%"></div>
          </div>
          <span id="player-hp-val">${player.eletero} ÉL</span>
        </div>
        <div class="combatant-stat">Tám: ${player.tamadasi_kepesseg} &nbsp;|&nbsp; Véd: ${player.vedettsegi_szint}</div>
      </div>
      <div class="combat-vs">VS</div>
      <div class="combat-enemies-col">${enemyRows}</div>
    </div>
    <div class="combat-log" id="combat-log"></div>
    <div class="combat-actions" id="combat-actions">
      <button class="btn-roll" id="btn-initiative">Kezdeményezés dobása</button>
    </div>
  `;
  document.getElementById('btn-initiative').addEventListener('click', rollInitiative);
}

function livingEnemies() {
  const c = state.combat;
  if (c.winAfterKills && c.enemies.filter(e => e.currentHp <= 0).length >= c.winAfterKills) return [];
  const all = c.enemies.map((e, i) => ({ ...e, idx: i })).filter(e => e.currentHp > 0 && !e._dormant);
  const active = all.filter(e => !e._joinRound || e._joined);
  if (!active.length && all.length) {
    // nobody is left of the first fighters: the reinforcements are on the spot at once
    for (const e of all) { c.enemies[e.idx]._joined = true; addCombatLog(`${e.name} is csatlakozik a harchoz!`); }
    return all.map(e => ({ ...c.enemies[e.idx], idx: e.idx }));
  }
  return active;
}
// Foes the player can strike now (an archer on a rooftop is out of reach while he still has arrows)
function reachableEnemies() { return livingEnemies().filter(e => !(e._arrows > 0)); }

function rollInitiative() { runDice(rollInitiativeG()); }
// Items that bend the initiative roll: initiative_wins (a blade that always strikes first) and initiative_bonus (+N to the roll).
// They count while carried, or while worn for items with a slot.
function initiativeEdge(heroes) {
  const out = { wins: false, bonus: 0 };
  for (const h of heroes) for (const i of h.inventory || []) {
    if (!i.initiative_wins && !i.initiative_bonus) continue;
    if (i.slot && (h.equipped || {})[i.slot] !== i.name) continue;
    if (i.initiative_wins) out.wins = true;
    out.bonus += i.initiative_bonus || 0;
  }
  return out;
}
function* rollInitiativeG() {
  diceLabel = 'Kezdeményezés (te, ellenfél)';
  const [playerRoll, enemyRoll] = yield* rollDiceG(2, 6);
  const names = livingEnemies().map(e => e.name).join(' & ');
  addCombatLog(`Kezdeményezés: te ${playerRoll}, ${names} ${enemyRoll}`);
  if (state.combat.playerFirstRound) {
    state.combat.playerFirstRound = false;
    addCombatLog('A könyv szerint az első csapás a tiéd!');
    showPlayerTurn();
    return;
  }
  if (state.combat.enemyFirstRound) {
    // The book gives the foe the first strike in the opening round only
    state.combat.enemyFirstRound = false;
    state.combat.enemyStarted = true;
    addCombatLog(`${names} első csapása biztos (a könyv szerint az első körben az övé a kezdeményezés)!`);
    showEnemyTurn();
    return;
  }
  const edge = initiativeEdge([state.character]);
  if (state.flags?.cursedMask || state.combat.foeFirstAlways || (!edge.wins && playerRoll + edge.bonus < enemyRoll)) {
    if (state.flags?.cursedMask) addCombatLog('Az átkozott maszk miatt az ellenfeled kezd!');
    else if (state.combat.foeFirstAlways) addCombatLog(`${names} minden körben először támad (a könyv szerint)!`);
    else addCombatLog(`${names} támad először!`);
    state.combat.enemyStarted = true;
    showEnemyTurn();
  } else {
    addCombatLog(edge.wins ? 'A varázsfegyver miatt te támadsz először!' : 'Te támadsz először!');
    showPlayerTurn();
  }
}

function showPlayerTurn() {
  scheduleLive();
  hideCombatSpellbar();
  state.combat.phase = 'player';
  if ((state.combat.stunRounds || 0) > 0) {
    const c = state.combat;
    c.stunRounds--;
    c._stunAck = true;
    addCombatLog(`Nem tudsz támadni (még ${c.stunRounds} kör)…`);
    if (c.stunRounds === 0 && c.stunVsPenalty) {
      state.character.current.vedettsegi_szint += c.stunVsPenalty;
      c.tempPenalties.vedettsegi_szint -= c.stunVsPenalty;
      c.stunVsPenalty = 0;
      renderStats();
      addCombatLog('Kiszabadultál, a védettséged visszaállt.');
    }
    document.getElementById('combat-actions').replaceChildren();
    combatTurnTimer = setTimeout(() => { combatTurnTimer = null; if (combatIsCurrent(c)) showEnemyTurn(); }, 700);
    return;
  }
  const actions     = document.getElementById('combat-actions');
  const alive       = reachableEnemies();
  const multiTarget = alive.length > 1;
  if (!alive.length && livingEnemies().length) {
    const c = state.combat;
    addCombatLog(`${livingEnemies().map(x => x.name).join(', ')} nem érhető el — kivárod a támadását.`);
    actions.replaceChildren();
    combatTurnTimer = setTimeout(() => { combatTurnTimer = null; if (combatIsCurrent(c)) showEnemyTurn(); }, 900);
    return;
  }

  // A wand (item field wand: { name, damage }, quantity = charges) fires a fixed-damage spell without costing Varázserő or an attack roll
  const wand = state.character.inventory.find(i => i.wand && i.qty > 0);
  if (canCastSpell() || wand) {
    actions.innerHTML = `
      <div class="combat-action-row">
        <button class="btn-roll" id="btn-attack"></button>
        ${canCastSpell() ? '<button class="btn-roll btn-magic" id="btn-spell">✦ Varázslat</button>' : ''}
        ${wand ? `<button class="btn-roll btn-magic" id="btn-wand">🔥 ${wand.wand.name || wand.name} (${wand.qty})</button>` : ''}
      </div>`;
    document.getElementById('btn-spell')?.addEventListener('click', () => showSpellPicker(multiTarget));
    document.getElementById('btn-wand')?.addEventListener('click', () =>
      multiTarget ? showTargetButtons('wand') : resolveWandShot(alive[0].idx));
  } else {
    actions.innerHTML = `<button class="btn-roll" id="btn-attack"></button>`;
  }
  // The attack button carries the name of the equipped weapon
  const attackBtn = document.getElementById('btn-attack');
  attackBtn.textContent = `⚔ ${state.character.equipped?.weapon || 'Támadás'}`;
  attackBtn.addEventListener('click', () =>
    multiTarget ? showTargetButtons('sword') : resolvePlayerAttackOn(alive[0].idx));
}

function showTargetButtons(mode) {
  const actions = document.getElementById('combat-actions');
  const alive   = reachableEnemies();
  hideCombatSpellbar();
  const label   = mode === 'spell' ? 'Kire sütsz varázslatot?' : mode === 'wand' ? 'Kire lősz?' : 'Kit támadsz?';
  actions.innerHTML = `
    <div class="target-label">${label}</div>
    ${alive.map(e => `
      <button class="btn-roll target-btn" data-idx="${e.idx}">${e.name} (${e.currentHp} ÉL)</button>
    `).join('')}
  `;
  actions.querySelectorAll('.target-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.idx);
      if (mode === 'wand') {
        resolveWandShot(idx);
      } else if (mode === 'spell') {
        const { spell, cost } = state.combat._pendingSpell;
        delete state.combat._pendingSpell;
        resolveSpellDamage(spell, cost, idx);
      } else if (mode === 'sword2') {
        resolvePlayerAttackOn(idx, true);
      } else {
        resolvePlayerAttackOn(idx);
      }
    });
  });
}

let combatTurnTimer = null;
let cancelDefensePrompt = null;
const combatIsCurrent = combat => Boolean(combat && state.combat === combat &&
  document.getElementById('screen-game').classList.contains('active'));

function hideCombatSpellbar() {
  const bar = document.getElementById('combat-spellbar');
  bar.classList.add('hidden');
  bar.replaceChildren();
}

function resetCombatControls() {
  clearTimeout(combatTurnTimer);
  combatTurnTimer = null;
  cancelDefensePrompt?.();
  hideCombatSpellbar();
}

function showEnemyTurn() {
  scheduleLive();
  const combat = state.combat;
  if (!combatIsCurrent(combat) || ['enemy-wait','enemy','ended'].includes(combat.phase)) return;
  combat.phase = 'enemy-wait';
  hideCombatSpellbar();
  const actions = document.getElementById('combat-actions');
  const status = document.createElement('p');
  status.className = 'combat-turn-status';
  status.setAttribute('role','status');
  status.textContent = 'Az ellenfél támadásra készül…';
  actions.replaceChildren(status);
  clearTimeout(combatTurnTimer);
  combatTurnTimer = setTimeout(() => {
    combatTurnTimer = null;
    if (combatIsCurrent(combat) && combat.phase === 'enemy-wait') resolveAllEnemiesAttack();
  }, state.party ? partyBeat(1000) : 420);
}

// ── MAGIC SYSTEM ──────────────────────────────────────────────────────────────

// 'Varázskőnyv' was the old (misspelled) item name in earlier saves
function hasSpellbook() {
  if (rules?.learned_spells) return state.character.inventory.some(i => i.spell);
  return state.character.inventory.some(i => i.name === 'Varázskönyv' || i.name === 'Varázskőnyv');
}

// Books where spells are learned one by one (rules.learned_spells): every spell is an inventory item with
// `spell: true` and the spell's name; only those spells can be cast. Other books know every listed spell.
function knownSpells(list) {
  if (!rules?.learned_spells) return list;
  return list.filter(sp => state.character.inventory.some(i => i.spell && i.name === sp.name));
}

function canCastSpell() {
  const hasBook = hasSpellbook();
  return hasBook && state.character.current['varazserő'] > 0 && !state.combat?.noMagic;
}

// ── DEFENSE SPELLS ────────────────────────────────────────────────────────────

// Defense spells that can answer an incoming enemy spell (`protects_against` = its name; Semlegesítés stops any but Halálvarázs)
function defenseSpellsAgainst(spell) {
  const mp = state.character.current['varazserő'];
  const incoming = spellKey(spell.name);
  return knownSpells(rules.defense_spells || []).filter(d => {
    const against = spellKey(d.protects_against);
    return mp >= d.cost && (against === incoming ||
      (incoming === 'erositesgyengites' && against === 'gyengites') ||
      (spellKey(d.name) === 'semlegesites' && incoming !== 'halalvarazs'));
  });
}

// Casting a defense spell: VE is spent whether or not it works; it works on a d6 within `activation_roll` (e.g. "1-4")
function* castDefenseSpellG(def) {
  const player = state.character.current;
  player['varazserő'] = Math.max(0, player['varazserő'] - def.cost);
  diceLabel = `${def.name} (aktiválás)`;
  const roll = yield* d6G();
  const limit = parseInt(String(def.activation_roll || '1-6').split('-')[1]) || 6;
  renderStats();
  return { roll, limit, ok: roll <= limit };
}

// Asks the player whether to answer an enemy spell with a defense spell. Resolves true when the spell was stopped.
function* defenseCastG(def, spell, combat) {
  const result = yield* castDefenseSpellG(def);
  addCombatLog(def.name + ': ' + result.roll + ' / ' + result.limit + ' · ' +
    (result.ok ? 'a varázslat hatástalan!' : 'nem sikerült.'));
  if (result.ok && def.heal && spell.name === 'Halálvarázs') {
    const player = state.character.current;
    player.eletero = Math.min(state.character.max.eletero, player.eletero + 5);
    addCombatLog('Élet Vize: +5 életerő.');
    renderStats(); updatePlayerHpBar();
  }
  return result.ok;
}

function offerDefenseSpell(spell, enemy) {
  if (!hasSpellbook() || state.combat?.noMagic) return Promise.resolve(false);
  const options = defenseSpellsAgainst(spell);
  if (!options.length) return Promise.resolve(false);
  const combat = state.combat;
  // a decision that was already made before the tab closed is not asked (or rolled) again
  const decided = jrNext('def');
  if (decided) return Promise.resolve(decided.v);
  const cast = jrNext('cast');
  const castDef = cast && options.find(o => o.name === cast.name);
  if (castDef) return runDiceP((function* () {
    const ok = yield* defenseCastG(castDef, spell, combat);
    if (!jrNext('def')) jrPush({ t: 'def', v: ok });
    return ok;
  })());
  const actions = document.getElementById('combat-actions');
  return new Promise(resolve => {
    const finish = ok => {
      cancelDefensePrompt = null;
      hideCombatSpellbar();
      if (combatIsCurrent(combat)) actions.replaceChildren();
      resolve(ok);
    };
    cancelDefensePrompt = () => finish(false);
    document.getElementById('d2-inv-close')?.click();
    document.getElementById('btn-close-drawer')?.click();
    closeModal('spellbook-modal');
    const jump = document.createElement('button');
    jump.type = 'button'; jump.className = 'btn-secondary';
    jump.textContent = 'Védekező varázslat választása';
    jump.addEventListener('click', focusDefensePicker);
    actions.replaceChildren(jump);
    openCombatSpellbar(options, {
      title: enemy.name + ': ' + spell.name + '!',
      defense: true,
      cancelLabel: 'Nem védekezem',
      onCancel: () => { jrPush({ t: 'def', v: false }); finish(false); },
      onConfirm: def => {
        jrPush({ t: 'cast', name: def.name });   // the choice is stored before the dice are thrown
        runDice((function* () {
          if (!combatIsCurrent(combat)) { finish(false); return; }
          const ok = yield* defenseCastG(def, spell, combat);
          jrPush({ t: 'def', v: ok });
          finish(ok);
        })());
      }
    });
  });
}

// Healing defense spells (Élet Vize, Gyógyító Kéz) cast outside of combat, from the spellbook
function castHealingSpell(def) { runDice(castHealingSpellG(def)); }
function* castHealingSpellG(def) {
  const p = state.character.current;
  const r = yield* castDefenseSpellG(def);
  if (r.ok) {
    p.eletero = Math.min(state.character.max.eletero, p.eletero + def.heal);
    showItemToast(`${def.name}: +${def.heal} életerő`, true);
  } else {
    showItemToast(`${def.name} nem sikerült (dobás ${r.roll}, sikerhez ≤ ${r.limit})`, false);
  }
  renderStats();
  renderSpellbookTab('defense');
}

// Player picks which spell to cast (replaces the old random 2d6 roll)
const SPELL_VISUALS = {
  "gyilkosrem": [
    "doom",
    "M4 20v-6l3-7 5-4 5 4 3 7v6l-4-3-4 4-4-4z M8 12l2 1m4 0 2-1"
  ],
  "varazsnyil": [
    "rune",
    "M3 21 20 4m-7 0h7v7M4 14l6 6M2 17l5 5"
  ],
  "savgomb": [
    "ward",
    "M12 2c2 5 7 9 7 14a7 7 0 1 1-14 0c0-5 5-9 7-14z M8 16h1m4 2h2m-5-6h1"
  ],
  "lathatatlanharcos": [
    "veil",
    "M4 20 19 5m-6 0h6v6M4 15l5 5M3 7h6M2 11h4m10 5h5"
  ],
  "fagysugar": [
    "frost",
    "M12 2v20M3 7l18 10M3 17 21 7M8 3l4 4 4-4M8 21l4-4 4 4"
  ],
  "halalvarazs": [
    "doom",
    "M5 10c0-9 14-9 14 0v5l-3 2v4H8v-4l-3-2z M8 11h2m4 0h2m-5 6v4m3-4v4"
  ],
  "fullasztas": [
    "veil",
    "M3 4c7 0 4 7 9 7s2-7 9-7M3 20c7 0 4-7 9-7s2 7 9 7M3 7v10m18-10v10"
  ],
  "tuzlehelet": [
    "fire",
    "M2 14h6l6-9 1 6 6-4-2 7 3 1-9 4H5m-3-2h6"
  ],
  "villamcsapas": [
    "rune",
    "M13 2 4 14h7l-1 8 10-13h-7z"
  ],
  "erositesgyengites": [
    "steel",
    "M3 7h8m-4-4v8m6 6h8m-19 4L22 3"
  ],
  "empatiapajzs": [
    "ward",
    "M12 21C9 17 4 13 4 9a4 4 0 0 1 8-2 4 4 0 0 1 8 2c0 4-5 8-8 12z M3 13h5l2-4 4 7 2-3h5"
  ],
  "kodpatkany": [
    "veil",
    "M3 15c4-7 10-8 15-3l3 3-5 3H8c-3 0-5 2-5 3M11 10a2 2 0 1 1 4 0m3 4h1M3 8h5"
  ],
  "energialovedek": [
    "rune",
    "M4 20 15 9m-8 3 9-7m-3 13 7-9 M20 3l2 3-3 2-2-3z"
  ],
  "tuzcsapas": [
    "fire",
    "M13 2c1 6-5 7-5 11 0-2-2-3-2-4-7 11 10 18 13 8 2-6-3-7-3-11 0 3-2 4-3 5 1-3 1-6 0-9z"
  ],
  "vaksag": [
    "veil",
    "M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z M4 3l16 18"
  ],
  "rothasztas": [
    "ward",
    "M5 4c10 0 15 6 13 11-2 6-12 5-13-11z M6 6l12 15M9 10l5-3m-2 7 6-2m-7 2-4 2"
  ],
  "artoszem": [
    "doom",
    "M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z M12 7l2 5-2 5-2-5z"
  ],
  "eroskarok": [
    "steel",
    "M4 18l3-7 4 2 3-7 4-2 3 4-3 3-2 7-5 3z M9 15h4"
  ],
  "kettoscsapas": [
    "steel",
    "M3 3l13 13m-2 2 5-5m-2 4 4 4M21 3 8 16m2 2-5-5m2 4-4 4"
  ],
  "elzaras": [
    "ward",
    "M4 22V4h16v18M8 22V8h8v14m-6-8h4"
  ],
  "krillpajzsa": [
    "ward",
    "M12 3l8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6z M8 8h8m-8 4h8m-6 4h4"
  ],
  "brunhordoja": [
    "ward",
    "M7 3h10l3 5v8l-3 5H7l-3-5V8z M5 8h14M5 16h14M10 4l-1 16m5-16 1 16"
  ],
  "lathatatlanpajzs": [
    "veil",
    "M4 6l8-3 8 3v3m0 4v2l-4 4m-4 2-6-5m-2-3V9M2 3l20 18"
  ],
  "tuztukor": [
    "fire",
    "M4 3h16v18H4z M12 17c-4-2-4-5-1-8 0 2 1 2 2 1l2-3c3 4 1 8-3 10z"
  ],
  "eletvize": [
    "frost",
    "M12 2c2 5 7 9 7 14a7 7 0 1 1-14 0c0-5 5-9 7-14z M12 10v8m-4-4h8"
  ],
  "nagytudo": [
    "veil",
    "M11 3v10c-1 4-4 7-8 6V12l4-6 2 1m4-4v10c1 4 4 7 8 6V12l-4-6-2 1"
  ],
  "jegfal": [
    "frost",
    "M3 21V8l3-5 3 5 3-3 3 4 3-7 3 6v13z M3 15h18m-12-7v13m6-12v12"
  ],
  "serthetetlenseg": [
    "ward",
    "M12 2l8 3v6c0 5-4 8-8 11-4-3-8-6-8-11V5z M12 7l4 5-4 5-4-5z"
  ],
  "erosites": [
    "steel",
    "M4 18l8-8 8 8M4 12l8-8 8 8"
  ],
  "semlegesites": [
    "rune",
    "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0zM5 19 19 5"
  ],
  "eluzes": [
    "ward",
    "M3 5h8v14H3m6-7h12m-5-5 5 5-5 5"
  ],
  "bubaj": [
    "veil",
    "M3 5c4 1 5 2 9 2s5-1 9-2v7c-2 4-6 6-9 7-3-1-7-3-9-7z M6 11l3 2m6 0 3-2"
  ],
  "szelvaras": [
    "veil",
    "M3 7h13c4 0 4-5 1-5M2 12h18c3 0 3 5 0 5M5 17h8c4 0 4 5 0 5"
  ],
  "energiapajzs": [
    "rune",
    "M12 3l8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6z M8 13l4-5v4h4l-4 5"
  ],
  "jegpajzs": [
    "frost",
    "M12 2l8 6-3 10-5 4-5-4-3-10z M4 8h16m-8-6v20M7 18l10-10"
  ],
  "ymdarszeme": [
    "veil",
    "M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z M12 8v8m-4-4h8M12 2v2m0 16v2"
  ],
  "gyogyitokez": [
    "ward",
    "M5 12V8h3v4-7h3v7-9h3v9-7h3v7l3-3 2 2-5 9H8z M12 14v4m-2-2h4"
  ],
  "lathatatlansag": [
    "veil",
    "M9 8a3 3 0 1 1 6 0m-8 12v-3m2-2 2-2h3m2 2 2 2v3M3 3l18 18"
  ],
  "gyongeseg": [
    "steel",
    "M4 7l8 8 8-8M4 13l8 8 8-8"
  ],
  "halalvarazselleni": [
    "doom",
    "M12 2l8 3v6c0 5-4 8-8 11-4-3-8-6-8-11V5z M5 17 18 6m-9 3h6m-6 5h6"
  ],
  "fagyvedelem": [
    "frost",
    "M3 5l9-3 9 3v12l-9 5-9-5z M12 6v12m-5-9 10 6M7 15l10-6"
  ]
};
function spellKey(name) {
  const key = String(name || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z]/g, '');
  return key === 'varazsnyl' ? 'varazsnyil' : key;
}
function spellVisual(spell) {
  return SPELL_VISUALS[spellKey(spell.name)] || ['rune', 'M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z'];
}
function spellIcon(spell) {
  const [look, path] = spellVisual(spell);
  return '<span class="spell-art spell-quick-' + look + '" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="' + path + '"/></svg></span>';
}

function openCombatSpellbar(spells, { title, defense = false, onConfirm, onCancel, cancelLabel = 'Vissza' }) {
  const bar = document.getElementById('combat-spellbar');
  const combat = state.combat;
  const mp = state.character.current['varazserő'];
  const heading = document.createElement('h2');
  heading.textContent = title + ' · ' + mp + ' VE';
  const details = document.createElement('p');
  details.className = 'spell-quick-details';
  details.id = 'combat-spell-details';
  details.setAttribute('aria-live','polite');
  const defaultHint = 'Válassz egy ikont a hatás és a költség megtekintéséhez.';
  details.textContent = defaultHint;
  const row = document.createElement('div');
  row.className = 'spell-quick-row';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label','Varázslatok');
  const controls = document.createElement('div');
  controls.className = 'spell-quick-controls';
  const cancel = document.createElement('button');
  cancel.type = 'button'; cancel.className = 'btn-secondary'; cancel.textContent = cancelLabel;
  cancel.addEventListener('click', onCancel);
  const confirm = document.createElement('button');
  confirm.type = 'button'; confirm.className = 'btn-primary'; confirm.id = 'btn-cast-confirm';
  confirm.textContent = defense ? 'Védekezés' : 'Elsütés';
  confirm.disabled = true;
  let selected = null;
  let choiceButton = null;
  spells.forEach(spell => {
    const cost = spell.cost === 'mind' ? mp : Number(spell.cost);
    const available = Number.isFinite(cost) && mp >= (spell.cost === 'mind' ? (spell.cost_min ?? 1) : cost);
    const summary = defense ? (spell.protects_against + ' ellen · dobás: ' + (spell.activation_roll || '1–6')) :
      (spell.damage != null ? 'Sebzés: ' + spell.damage : '');
    const tip = [spell.name + ' · ' + cost + ' VE', summary, spell.description, available ? '' : 'Nincs elég varázserő.'].filter(Boolean).join(' — ');
    const [look] = spellVisual(spell);
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'spell-quick-icon spell-quick-' + look;
    btn.classList.toggle('unaffordable', !available);
    btn.setAttribute('aria-label', spell.name + ', ' + cost + ' VE');
    btn.setAttribute('aria-describedby', details.id);
    btn.setAttribute('aria-pressed','false');
    btn.innerHTML = spellIcon(spell);
    const value = document.createElement('span'); value.textContent = cost + ' VE';
    btn.append(value);
    btn.addEventListener('click', () => {
      choiceButton?.setAttribute('aria-pressed','false');
      choiceButton = btn; btn.setAttribute('aria-pressed','true');
      selected = {spell, cost, available, tip};
      confirm.disabled = !available;
      details.textContent = tip;
    });
    row.append(btn);
  });
  confirm.addEventListener('click', () => {
    if (!selected?.available || !combatIsCurrent(combat)) return;
    confirm.disabled = true;
    onConfirm(selected.spell, selected.cost);
  });
  controls.append(cancel, confirm);
  bar.replaceChildren(heading, row, details, controls);
  bar.classList.remove('hidden');
  (row.firstElementChild || cancel).focus({preventScroll:true});
  bar.scrollIntoView({block:'end', behavior:'instant'});
}

function showSpellPicker(multiTarget) {
  if (state.combat?.phase !== 'player') return;
  const spellButton = document.getElementById('btn-spell');
  openCombatSpellbar(knownSpells(rules.attack_spells || []), {
    title: 'Támadó varázslatok',
    onCancel: () => { hideCombatSpellbar(); spellButton?.focus({preventScroll:true}); },
    onConfirm: (spell, cost) => {
      hideCombatSpellbar();
      if (multiTarget && reachableEnemies().length > 1) {
        state.combat._pendingSpell = {spell, cost};
        showTargetButtons('spell');
      } else {
        const target = reachableEnemies()[0];
        if (target) resolveSpellDamage(spell, cost, target.idx);
      }
    }
  });
}

function resolveSpellDamage(spell, cost, targetIdx) { runDice(resolveSpellDamageG(spell, cost, targetIdx)); }
// One charge of a wand: the item's quantity counts the charges and it vanishes when the last one is used
function resolveWandShot(targetIdx) {
  const wand = state.character.inventory.find(i => i.wand && i.qty > 0);
  if (!wand) return;
  const shot = { name: wand.wand.name || wand.name, damage: wand.wand.damage, cost: 0 };
  consumeItemQuantity(wand.name, 1);
  runDice(resolveSpellDamageG(shot, 0, targetIdx));
}
function* resolveSpellDamageG(spell, cost, targetIdx) {
  document.getElementById('combat-actions').replaceChildren();
  const enemy  = state.combat.enemies[targetIdx];
  const player = state.character.current;
  player['varazserő'] = Math.max(0, player['varazserő'] - cost);
  renderStats();

  if (enemy._reflectSpells) {
    diceLabel = `${enemy.name}: varázsvisszaverés`;
    const rr = yield* d6G();
    addCombatLog(`${enemy.name} visszaverheti a varázslatot: dobás ${rr} (1-3: rád fordul).`);
    if (rr <= 3) {
      const back = parseInt(spell.damage) || 6;
      player.eletero -= back;
      addCombatLog(`${spell.name} visszaszáll rád: −${back} ÉL.`);
      renderStats(); updatePlayerHpBar();
      if (player.eletero <= 0 && heroFell()) return;
      showEnemyTurn();
      return;
    }
  }
  if (enemy._spellImmuneExcept && !enemy._spellImmuneExcept.includes(spell.name)) {
    addCombatLog(`${spell.name}: ártalmatlanul süt el ${enemy.name} ellen (${spell.cost} VE elveszett).`);
    showEnemyTurn();
    return;
  }
  let dmg = 0;
  const numericDmg = parseInt(spell.damage);
  if (!isNaN(numericDmg)) {
    dmg = numericDmg;
    addCombatLog(`${spell.name}: ${dmg} pont sebzés!`);
  } else {
    dmg = applySpellEffect(spell, enemy, player, targetIdx);
    if (dmg > 0) addCombatLog(`${spell.name}: ${dmg} pont sebzés.`);
  }

  enemy.currentHp -= dmg;
  updateEnemyHpBar(targetIdx);
  if (state.party) { partyAnnounce(`✨ ${esc(state.character.name)}: ${esc(spell.name)}! ${esc(enemy.name)} <b>−${dmg} életerő</b> &nbsp;(marad: ${Math.max(0, enemy.currentHp)} / ${enemy.eletero})`, 'dmg'); yield { pause: partyBeat(2200), combat: state.combat }; }

  if (enemy.currentHp <= 0) {
    addCombatLog(`${enemy.name} elesett!`);
    markEnemyDead(targetIdx);
    if (livingEnemies().length === 0) { combatVictory(); return; }
  }
  showEnemyTurn();
}

function applySpellEffect(spell, enemy, player, targetIdx) {
  switch (spell.name) {

    // DoT: 3 dmg/round for 4 rounds — ticks at the START of each enemy phase
    case 'Ködpatkány':
      enemy.fogRatRounds = 4;
      addCombatLog(`Ködpatkány materializálódik! ${enemy.name} körönként 3 ÉL veszteséget szenved el 4 körön át.`);
      updateEnemyStatusBadges(targetIdx);
      return 0;

    // −5 attack for 3 of the enemy's attacks, then reverts
    case 'Vakság':
      enemy._blindAttackMalus = 5;
      enemy.tamadasi_kepesseg = Math.max(0, enemy.tamadasi_kepesseg - 5);
      enemy.blindedRounds = 3;
      addCombatLog(`${enemy.name} megvakult! Támadása −5, elveszíti a kezdeményezést. (3 körig tart)`);
      updateEnemyStatusBadges(targetIdx);
      updateEnemyStatLine(targetIdx);
      return 0;

    // Skip 2 turns entirely
    case 'Fullasztás':
      enemy.skipTurns = (enemy.skipTurns || 0) + 2;
      addCombatLog(`${enemy.name} fuldokol! Kihagyja a következő 2 körét.`);
      updateEnemyStatusBadges(targetIdx);
      return 0;

    // −5 defense for 2 of the enemy's attacks, then reverts
    case 'Ártó Szem':
      enemy._artóSzemDefMalus = 5;
      enemy.vedettsegi_szint = Math.max(0, enemy.vedettsegi_szint - 5);
      enemy.artóSzemRounds = 2;
      addCombatLog(`${enemy.name} megremeg! Védelme −5, elveszíti a kezdeményezést. (2 körig tart)`);
      updateEnemyStatusBadges(targetIdx);
      updateEnemyStatLine(targetIdx);
      return 0;

    // +4 player attack for 5 of the player's sword attacks, then reverts
    case 'Erős Karok':
      // Cancel any previous Erős Karok first
      player.tamadasi_kepesseg -= state.combat.playerAttackBonus;
      state.combat.playerAttackBonus = 4;
      state.combat.strongArmAttacksLeft = 5;
      player.tamadasi_kepesseg += 4;
      addCombatLog(`Izmaid felpumpálódnak! +4 támadóerő a következő 5 csapásra.`);
      renderStats();
      return 0;

    // Target takes double damage from sword for 4 rounds
    case 'Kettős Csapás':
      enemy.doubleDamageRounds = 4;
      addCombatLog(`${enemy.name} ${enemy.doubleDamageRounds} körön át duplán veszi a sebzést!`);
      updateEnemyStatusBadges(targetIdx);
      return 0;

    // Instant kill — doesn't work on undead
    case 'Halálvarázs':
      if (enemy.undead) {
        addCombatLog(`A Halálvarázs nem hat ${enemy.name}-re (holtán-túli lény)!`);
        return 0;
      }
      addCombatLog(`${enemy.name} teste rendkívüli gyorsasággal elöregszik és összeomlik!`);
      return enemy.currentHp + 999;

    // Savgömb: elveszíti életerőpontjai felét
    case 'Savgömb': {
      const savDmg = Math.floor(enemy.currentHp / 2);
      addCombatLog(`Savgömb felrobban! ${enemy.name} elveszíti életerőpontjai felét (${savDmg} pont).`);
      return savDmg;
    }

    // Láthatatlan Harcos: automatikusan 5 pont sebzés körönként 5 körön át → DoT
    case 'Láthatatlan Harcos':
      enemy.fogRatRounds = 5;
      enemy._fogRatDmg   = 5;
      addCombatLog(`Láthatatlan Harcos materializálódik! ${enemy.name} körönként 5 ÉL veszteséget szenved el 5 körön át.`);
      updateEnemyStatusBadges(targetIdx);
      return 0;

    // Tűzlehelet: 2 körön át fele annyi sebzés, ahány ÉL van a varázslónak → egyszerűsítve: ÉL/4
    case 'Tűzlehelet': {
      const fireDmg = Math.max(1, Math.floor(player.eletero / 4));
      addCombatLog(`Tűzlehelet! ${enemy.name} ${fireDmg} pont tűzsebzést szenved el.`);
      return fireDmg;
    }

    // Erősítés/Gyengítés: +4 játékos támadás ÉS −4 ellenfél támadás, 5 körig
    case 'Erősítés/Gyengítés':
      player.tamadasi_kepesseg -= state.combat.playerAttackBonus;
      state.combat.playerAttackBonus = 4;
      state.combat.strongArmAttacksLeft = 5;
      player.tamadasi_kepesseg += 4;
      enemy._blindAttackMalus = (enemy._blindAttackMalus || 0) + 4;
      enemy.tamadasi_kepesseg = Math.max(0, enemy.tamadasi_kepesseg - 4);
      enemy.blindedRounds = Math.max(enemy.blindedRounds || 0, 5);
      addCombatLog(`Erősítés: +4 támadóerőd. Gyengítés: ${enemy.name} −4 támadás 5 körig.`);
      renderStats();
      updateEnemyStatLine(targetIdx);
      return 0;

    // Empátia Pajzs: a következő 3 körben az ellenfél visszakap fél sebzést
    case 'Empátia Pajzs':
      state.combat.empátiaPajzsRounds = 3;
      addCombatLog(`Empátia Pajzs aktív! A következő 3 körben az ellenfél sebzésének felét visszaszenvedi.`);
      return 0;

    default:
      return 0;
  }
}

// Re-render the Tám/Véd stat line under an enemy combatant
function updateEnemyStatLine(idx) {
  const e  = state.combat.enemies[idx];
  const el = document.getElementById(`enemy-stat-${idx}`);
  if (el) el.innerHTML = `Tám: ${e.tamadasi_kepesseg} &nbsp;|&nbsp; Véd: ${e.vedettsegi_szint}${e.damage ? ` &nbsp;|&nbsp; Sebzés: ${String(e.damage).replace(/^(\d+)\s*[-–]\s*\1$/, "$1")}` : ''}${e._mp ? ` &nbsp;|&nbsp; Varázserő: ${e._mp}` : ''}`;
}

// Render coloured status badges (Ködpatkány, Vakság, Ártó Szem, Kettős Csapás, Fullasztás)
function updateEnemyStatusBadges(idx) {
  const e   = state.combat.enemies[idx];
  const el  = document.getElementById(`enemy-status-${idx}`);
  if (!el) return;
  const badges = [];
  if (e.fogRatRounds   > 0) badges.push(`<span class="status-badge badge-dot">🐀 Ködpatkány ×${e.fogRatRounds}</span>`);
  if (e.blindedRounds  > 0) badges.push(`<span class="status-badge badge-debuff">👁 Vak ×${e.blindedRounds}</span>`);
  if (e.artóSzemRounds > 0) badges.push(`<span class="status-badge badge-debuff">🎯 Ártó Szem ×${e.artóSzemRounds}</span>`);
  if (e.doubleDamageRounds > 0) badges.push(`<span class="status-badge badge-amp">⚡ 2× sebzés ×${e.doubleDamageRounds}</span>`);
  if ((e.skipTurns     || 0) > 0) badges.push(`<span class="status-badge badge-stun">💨 Fullaszt ×${e.skipTurns}</span>`);
  el.innerHTML = badges.join('');
}

function resolvePlayerAttackOn(targetIdx, secondAttack = false) { runDice(resolvePlayerAttackOnG(targetIdx, secondAttack)); }
function* resolvePlayerAttackOnG(targetIdx, secondAttack = false) {
  const combat = state.combat;
  const enemy  = combat.enemies[targetIdx];
  diceLabel = state.party ? `${state.character.name} támad: ${enemy.name} (védettség ${enemy.vedettsegi_szint})` : 'Támadás (te)';
  kidsRoll = !!state.party;
  const roll   = yield* roll2d6G();
  const player = state.character.current;
  const firstStrike = combat.playerAttackCount === 0 && enemy._firstRoundBonus ? enemy._firstRoundBonus : null;
  combat.playerAttackCount++;
  const power  = roll + player.tamadasi_kepesseg + (firstStrike?.roll || 0);
  // penalty_after_first_attack: after your first blow a darkness / curse falls on you (this roll is not affected)
  if (combat.afterFirstPenalty && !combat._afterFirstDone) {
    combat._afterFirstDone = true;
    const pen = combat.afterFirstPenalty;
    for (const [stat, amount] of Object.entries(pen.stats || {})) {
      player[stat] = (player[stat] || 0) - amount;
      combat.tempPenalties[stat] = (combat.tempPenalties[stat] || 0) + amount;
    }
    addCombatLog(`⚠ ${pen.reason || 'Hátrányos körülmények'}: ${Object.entries(pen.stats || {}).map(([k, v]) => `${STAT_LABELS[k] || k} −${v}`).join(', ')} a harc végéig`);
    renderStats();
  }

  addCombatLog(`Támadás ${enemy.name} ellen: ${roll} + ${player.tamadasi_kepesseg} = ${power} vs ${enemy.vedettsegi_szint}`);
  if (state.party) { partyAnnounce(`⚔ ${esc(state.character.name)} dobott: ${roll} + ${player.tamadasi_kepesseg} = <b>${power}</b> &nbsp;↔&nbsp; ${esc(enemy.name)} védettsége <b>${enemy.vedettsegi_szint}</b>`, 'hero'); yield { pause: partyBeat(1700), combat }; }

  // Consume one Erős Karok charge per attack (hit or miss)
  if (combat.strongArmAttacksLeft > 0) {
    combat.strongArmAttacksLeft--;
    if (combat.strongArmAttacksLeft === 0) {
      player.tamadasi_kepesseg -= combat.playerAttackBonus;
      combat.playerAttackBonus = 0;
      addCombatLog(`Az Erős Karok hatása lejárt. Támadóerőd visszaállt.`);
      renderStats();
    }
  }

  if (power > enemy.vedettsegi_szint) {
    if (state.party) { partyAnnounce(`🎯 ${esc(state.character.name)} <b>TALÁLT!</b> ${esc(enemy.name)} megsebesült!`, 'hit'); yield { pause: partyBeat(1200), combat }; }
    diceLabel = 'Sebzés (te)';
    let dmg = combat.playerDamageRange ? yield* calcDamageG(combat.playerDamageRange) : yield* rollPlayerWeaponDamageG();
    // Items with damage_bonus (e.g. a bracer) add to every weapon hit
    dmg = Math.max(0, dmg + sumActive('damage_bonus') - (combat.playerDamagePenalty || 0));
    if (firstStrike?.damage_mult) { dmg *= firstStrike.damage_mult; addCombatLog(`Meglepett ellenfél: a találat ${firstStrike.damage_mult}-szeres!`); }
    if (enemy._fixedWeaponDamage !== undefined) dmg = enemy._fixedWeaponDamage;
    if (enemy._firstHitAbsorbed && !enemy._firstHitDone) {
      enemy._firstHitDone = true; dmg = 0;
      addCombatLog(`Az első találat nem sebzi ${enemy.name}-t: a varázsköpenye elmozdítja, egy méterrel arrébb bukkan fel!`);
    }
    if (enemy._mirrorImages > 0 && dmg > 0) {
      diceLabel = 'Melyik alakot találtad el?';
      const pick = (yield* rollDiceG(1, enemy._mirrorImages + 1))[0];
      if (pick !== 1) {
        enemy._mirrorImages--; dmg = 0;
        addCombatLog(`Csak egy tükörképet találtál el, az szétpukkan (marad: ${enemy._mirrorImages}).`);
      } else addCombatLog(`Magát a lényt találtad el: ${enemy.name}!`);
    }
    if (enemy._onlyMagic) {
      const wpn = state.character.inventory.find(i => i.name === state.character.equipped?.weapon);
      if (!wpn?.magic) { dmg = 0; addCombatLog(`${enemy.name} közönséges fegyverrel nem sebezhető!`); }
    }
    // Per-enemy Kettős Csapás: only sword damage is doubled (not spells)
    if ((enemy.doubleDamageRounds || 0) > 0) {
      dmg *= 2;
      enemy.doubleDamageRounds--;
      updateEnemyStatusBadges(targetIdx);
      addCombatLog(`Kettős Csapás! ${dmg} pont (${enemy.doubleDamageRounds > 0 ? 'még ' + enemy.doubleDamageRounds + ' kör' : 'lejárt'})`);
    }
    enemy.currentHp -= dmg;
    addCombatLog(`Találat! ${enemy.name} ${dmg} életerőt veszít. (marad: ${Math.max(0, enemy.currentHp)})`);
    // weapons that wear the foe down (Lovag pallosa): every hit costs it attack skill for good
    const wpnDrain = state.character.inventory.find(i => i.name === state.character.equipped?.weapon)?.hit_drain_enemy_tk;
    if (wpnDrain && dmg > 0) {
      enemy.tamadasi_kepesseg = Math.max(0, enemy.tamadasi_kepesseg - wpnDrain);
      addCombatLog(`${enemy.name} támadási képessége −${wpnDrain} (marad: ${enemy.tamadasi_kepesseg}).`);
      if (typeof updateEnemyStatLine === 'function') updateEnemyStatLine(targetIdx);
    }
    if (enemy._yieldHp !== undefined && enemy.currentHp > 0 && enemy.currentHp <= enemy._yieldHp) {
      addCombatLog(`${enemy.name} már alig áll a lábán, és megadja magát!`);
      enemy.currentHp = 0;
    }
    // Regeneration: enemy heals after each hit it receives
    if ((enemy._regenerate || 0) > 0 && enemy.currentHp > 0) {
      enemy.currentHp = Math.min(enemy.eletero, enemy.currentHp + enemy._regenerate);
      addCombatLog(`${enemy.name} regenerálódik: +${enemy._regenerate} ÉL (marad: ${enemy.currentHp})`);
    }
    // vs_after_hit: your first hit sticks it to you, its defence drops
    if (enemy._vsAfterHit !== undefined && !enemy._stuck && dmg > 0) {
      enemy._stuck = true;
      enemy.vedettsegi_szint = enemy._vsAfterHit;
      addCombatLog(`${enemy.name} megragad: a védettsége ${enemy.vedettsegi_szint}-ra csökken.`);
      if (typeof updateEnemyStatLine === 'function') updateEnemyStatLine(targetIdx);
    }
    // heal_at_half: at half life it takes out a vial; it will drink it in its next turn
    if (enemy._healAtHalf && !enemy._healUsed && !enemy._drinking && enemy.currentHp > 0 && enemy.currentHp <= enemy.eletero / 2) {
      enemy._drinking = true;
      addCombatLog(`${enemy.name} egy üvegcsét vesz elő — ha a következő támadásából kimaradó körben túléli, teljesen visszagyógyul!`);
    }
    updateEnemyHpBar(targetIdx);
    if (state.party) { partyAnnounce(`💢 ${esc(enemy.name)} <b>−${dmg} életerő</b> &nbsp;(marad: ${Math.max(0, enemy.currentHp)} / ${enemy.eletero})`, 'dmg'); yield { pause: partyBeat(2200), combat }; }
    if (enemy.currentHp <= 0) {
      addCombatLog(`${enemy.name} elesett!`);
      markEnemyDead(targetIdx);
      if (livingEnemies().length === 0) { combatVictory(); return; }
    }
  } else {
    addCombatLog(`Elhibáztad: ${enemy.name}.`);
    if (state.party) { partyAnnounce(`💨 ${esc(state.character.name)} <b>elhibázta</b> — ${esc(enemy.name)} kitért!`, 'miss'); yield { pause: partyBeat(1600), combat }; }
  }

  // Gyorsító ital: second swing this round (only once per round)
  const stillAlive = reachableEnemies();
  if (combat.speedPotion && !secondAttack && stillAlive.length > 0) {
    addCombatLog('⚡ Gyorsító ital: második csapás!');
    document.getElementById('combat-actions').replaceChildren();
    combatTurnTimer = setTimeout(() => {
      combatTurnTimer = null;
      if (!combatIsCurrent(combat)) return;
      if (stillAlive.length > 1) {
        showTargetButtons('sword2');
      } else {
        resolvePlayerAttackOn(stillAlive[0].idx, true);
      }
    }, 800);
  } else {
    showEnemyTurn();
  }
}

async function resolveAllEnemiesAttack() {
  const combat = state.combat;
  if (!combatIsCurrent(combat) || combat.phase !== 'enemy-wait') return;
  combat.phase = 'enemy';
  const resumed = !!combat._resumedEnemy;   // continuing an enemy phase that a closed tab interrupted: nothing is rolled twice
  combat._resumedEnemy = false;
  if (!resumed) { combat.round = (combat.round || 0) + 1; combat._attacked = []; combat._dotDone = false; combat._allyDone = false; combat._postLoop = false; combat._cur = null; }
  combat._attacked = combat._attacked || [];
  let player = state.character.current;
  const alive  = livingEnemies();
  document.getElementById('combat-actions').innerHTML = '';

  // ── Ködpatkány DoT: ticks once per round before enemies attack ──
  for (const e of (combat._dotDone ? [] : alive)) {
    const enemy = combat.enemies[e.idx];
    if ((enemy.fogRatRounds || 0) > 0) {
      await combatPause(400);
      if (!combatIsCurrent(combat)) return;
      const dot = enemy._fogRatDmg || 3;
      enemy.currentHp -= dot;
      enemy.fogRatRounds--;
      updateEnemyHpBar(e.idx);
      updateEnemyStatusBadges(e.idx);
      const dotName = enemy._fogRatDmg === 5 ? '⚔️ Láthatatlan Harcos' : '🐀 Ködpatkány';
      addCombatLog(`${dotName}: ${enemy.name} ${dot} ÉL veszteség. (még ${enemy.fogRatRounds} kör)`);
      if (enemy.currentHp <= 0) {
        addCombatLog(`${enemy.name} elesett!`);
        markEnemyDead(e.idx);
      }
    }
  }

  combat._dotDone = true;
  // Check if all died from DoT
  if (livingEnemies().length === 0) { combatVictory(); return; }
  // allies (the book's fighters at your side) strike first, then the foes answer
  if (combat.allies?.some(a => a.currentHp > 0) && !combat._allyDone) {
    combat._allyDone = true;   // saved with the fight: a resumed round does not let the allies strike twice
    await allyPhase();
    if (!combatIsCurrent(combat)) return;
    if (livingEnemies().length === 0) { combatVictory(); return; }
  }

  // ── Each living enemy attacks (attacks_last foes come after the others) ──
  if (!resumed) {   // (a resumed enemy phase already did these: nothing is rolled or drawn twice)
  // luck_gauntlet: once the foe is stuck to you, every round starts with a luck test; one failure ends the fight (Emlékfaló)
  if (combat.gauntlet && combat.enemies.some(x => x._stuck && x.currentHp > 0)) {
    const g = combat.gauntlet;
    diceLabel = 'Szerencsepróba (minden körben)';
    const gr = await runDiceP(roll2d6G());
    if (!combatIsCurrent(combat)) return;
    const luckNow = player.szerencse || 0;
    player.szerencse = Math.max(0, luckNow - 1);
    renderStats();
    if (gr <= luckNow) addCombatLog(`Szerencsepróba (${gr} vs ${luckNow}): sikerült.`);
    else {
      addCombatLog(`Szerencsepróba (${gr} vs ${luckNow}): nem sikerült!`);
      leaveCombatTo(g.fail_goto);
      return;
    }
  }
  // rear_attack: while two or more foes live, one of them (chosen at random each round) strikes from behind with a bonus
  combat.rearIdx = null;
  if (combat.rearAttack && livingEnemies().length >= 2) {
    const liv = livingEnemies();
    combat.rearIdx = liv[Math.floor(Math.random() * liv.length)].idx;
    addCombatLog(`${combat.enemies[combat.rearIdx].name} hátulról támad (+${combat.rearAttack.tk || 0} Tám)!`);
  }
  }
  // max_attackers: only N foes reach you per round (rotate: they take turns)
  let attackers = livingEnemies().sort((x, y) => (combat.enemies[x.idx]._attacksLast ? 1 : 0) - (combat.enemies[y.idx]._attacksLast ? 1 : 0));
  const ma = combat.maxAttackers;
  if (ma && attackers.length > (ma.count || 1)) {
    const n = ma.count || 1;
    const start = ma.rotate ? ((combat.round - 1) * n) % attackers.length : 0;
    attackers = Array.from({ length: n }, (_, k) => attackers[(start + k) % attackers.length]);
    addCombatLog(`Egyszerre csak ${n} ellenfél fér hozzád: ${attackers.map(a => a.name).join(', ')}.`);
  }
  const markAttacked = () => { if (combat._cur != null && !combat._attacked.includes(combat._cur)) combat._attacked.push(combat._cur); combat._cur = null; jrEnd(combat); };
  for (const e of (combat._postLoop ? [] : attackers)) {
    markAttacked();
    if (combat._attacked.includes(e.idx)) continue;
    combat._cur = e.idx; combat._curRolled = false;
    const enemy = combat.enemies[e.idx];
    if (enemy.currentHp <= 0) continue;
    jrBegin(combat);   // from here the save is this moment plus whatever gets decided
    await combatPause(600);
    if (!combatIsCurrent(combat)) return;

    // targets_ally: while that ally lives the foe fights it, not you
    if (enemy._targetsAlly) {
      const al = (combat.allies || []).find(a => a.name === enemy._targetsAlly && a.currentHp > 0);
      if (al) { await foeHitsAlly(enemy, al); if (!combatIsCurrent(combat)) return; continue; }
    }

    if (state.party) { await partyPickTarget(enemy); if (!combatIsCurrent(combat)) return; player = state.character.current; }

    // Fullasztás: skip turn
    if ((enemy.skipTurns || 0) > 0) {
      enemy.skipTurns--;
      updateEnemyStatusBadges(e.idx);
      addCombatLog(`${enemy.name} fuldokol — kihagyja a kört! (még ${enemy.skipTurns})`);
      continue;
    }
    // heal_at_half: the vial takes the turn; he is healed only if he survived that turn
    if (enemy._drinking) {
      enemy._drinking = false; enemy._healUsed = true;
      enemy.currentHp = enemy.eletero;
      addCombatLog(`${enemy.name} felhajtja az üvegcsét: teljesen visszagyógyul (${enemy.currentHp} ÉL).`);
      updateEnemyHpBar(e.idx);
      continue;
    }

    // attacks_you_on: when you fight alongside companions, a die decides whom the foe attacks (solo play only; party heroes are the companions)
    if (enemy._attacksYouOn && !state.party) {
      const { die = 6, min = 5 } = enemy._attacksYouOn;
      diceLabel = `${enemy.name}: kit támad? (d${die}, ${min}+ = téged)`;
      const target = await runDiceP(d6G());
      if (target < min) { addCombatLog(`${enemy.name} (${target}) a társaidat támadja, rád nem.`); continue; }
      addCombatLog(`${enemy.name} (${target}) téged támad!`);
    }

    // attacks_every: attacks only every Nth round (optionally only while other foes live, then also from behind with a TK bonus)
    const ae = enemy._attacksEvery;
    let aeBonus = 0;
    if (ae && (!ae.only_with_allies || livingEnemies().length > 1)) {
      if (combat.round % (ae.every || 2) !== 0) { addCombatLog(`${enemy.name} most nem támad (csak minden ${ae.every || 2}. körben).`); continue; }
      aeBonus = ae.tk_bonus || 0;
    }

    // skip_first_round: e.g. a beggar who still has to get up
    if (enemy._skipFirstRound && combat.round === 1) {
      addCombatLog(enemy._skipReason || `${enemy.name} még feltápászkodik, az első körben nem támad.`);
      continue;
    }

    // enemy_magic: a caster attacks with a random attack spell while it has spell points
    if (enemy._mp !== undefined) {
      const castNow = !enemy._magicRounds || (enemy._magicRounds === 'odd' ? combat.round % 2 === 1 : combat.round % 2 === 0);
      if (enemy._mp > 0 && castNow) {
        let spell = null;
        for (let tries = 0; tries < 4 && !spell; tries++) {
          diceLabel = state.party ? `${enemy.name} varázsol ${state.character.name} ellen (2d6 a varázslat táblához)` : `${enemy.name} varázslata`;
          kidsRoll = !!state.party;   // party mode: the DM throws the foe's dice
          const castRoll = await runDiceP(roll2d6G());
          const s = (rules.attack_spells || []).find(x => x.roll === castRoll);
          const cost = s ? (s.cost === 'mind' ? (s.cost_min ?? enemy._mp) : s.cost) : 99;
          if (s && cost <= enemy._mp) spell = { ...s, cost: s.cost === 'mind' ? enemy._mp : s.cost };
        }
        if (spell) {
          enemy._mp -= spell.cost;
          addCombatLog(`${enemy.name} ${spell.name} varázslatot mond rád!`);
          // Fekete ékköves nyaklánc: cancels one spell cast at you
          let blocked = false;
          const ward = state.character.inventory.find(i => i.spell_negate_once);
          if (ward) {
            addCombatLog(`${ward.name}: a varázslat hatástalan, a tárgy elhasználódott.`);
            removeItemByName(ward.name);
            blocked = true;
          } else {
            blocked = await offerDefenseSpell(spell, enemy);
            if (!combatIsCurrent(combat)) return;
          }
          if (!blocked) {
            let dmg = parseInt(spell.damage) || 6; // special effects are simplified to a 6-point hit
            // Ékköves homlokpánt: life-draining spells do half damage (rounded up)
            if (activeItems().some(i => i.spell_halve)) { dmg = Math.ceil(dmg / 2); addCombatLog(`Ékköves homlokpánt: a varázslat hatása felére csökken.`); }
            const spellAbsorb = sumActive('magic_damage_reduction');
            if (spellAbsorb) { dmg = Math.max(0, dmg - spellAbsorb); addCombatLog(`Varázssebzés-csökkentés: −${spellAbsorb}.`); }
            player.eletero -= dmg;
            addCombatLog(`${enemy.name} ${spell.name} varázslatot küld rád: −${dmg} ÉL (neki ${enemy._mp} VE marad).`);
            renderStats(); updatePlayerHpBar();
            if (state.party) { partyAnnounce(`✨ ${enemy.name} varázslata: ${esc(state.character.name)} <b>−${dmg} életerő</b> &nbsp;(marad: ${Math.max(0, player.eletero)})`, 'dmg'); await combatPause(2000); if (!combatIsCurrent(combat)) return; }
            if (player.eletero <= 0 && heroFell()) return;
          }
          // also_weapon: the foe casts AND strikes with its weapon in the same round
          if (!enemy._magicAlso) continue;
        } else enemy._mp = 0;
      }
      if (enemy._mp <= 0 && enemy._fleeNoMp) {
        addCombatLog(`${enemy.name} varázspontjai elfogytak, menekülőre fogja.`);
        enemy.currentHp = 0;
        markEnemyDead(e.idx);
        if (livingEnemies().length === 0) { combatVictory(); return; }
        continue;
      }
    }

    // mental_drain: the foe strikes the mind each round; on an even d6 every stat except luck drops by 1 permanently
    if (enemy._mentalDrain) {
      diceLabel = `${enemy.name}: elmetámadás`;
      const mroll = await runDiceP(d6G());
      if (mroll % 2 === 0) {
        for (const k of ['eletero', 'tamadasi_kepesseg', 'vedettsegi_szint', 'varazserő']) {
          player[k] = Math.max(0, (player[k] || 0) - 1);
          if (state.character.max?.[k] !== undefined) state.character.max[k] = Math.max(0, state.character.max[k] - 1);
        }
        addCombatLog(`${enemy.name} mentális csapása (${mroll}): minden főértéked (a szerencse kivételével) −1, maradandóan.`);
        renderStats(); updatePlayerHpBar();
        if (player.eletero <= 0 && heroFell()) return;
      } else {
        addCombatLog(`${enemy.name} mentális csapása (${mroll}): nem történik semmi.`);
      }
      continue;
    }

    // multi_attack: enemy attacks N times per round
    let attackCount = enemy._multiAttack || 1;
    if (attackCount > 1) addCombatLog(`${enemy.name} ${attackCount} csapást mér!`);

    for (let atk = 0; atk < attackCount; atk++) {
      if (state.party && (atk > 0 || player.eletero <= 0) && livingEnemies().length && !partyAllDown()) { await partyPickTarget(enemy); if (!combatIsCurrent(combat)) return; player = state.character.current; }
      if (livingEnemies().length === 0 || player.eletero <= 0) break;
      await combatPause(atk > 0 ? 500 : 0);
      if (!combatIsCurrent(combat)) return;

      // enemy_first_attack: its opening strike has other stats; charged_attack: the first N strikes use a special damage (spells…)
      const firstAtk = enemy._firstAttack && !enemy._firstAttackUsed ? enemy._firstAttack : null;
      const atkTk = (firstAtk?.tk ?? enemy.tamadasi_kepesseg) + aeBonus + (combat.rearIdx === e.idx ? (combat.rearAttack?.tk || 0) : 0);
      if (enemy._arrows > 0) {
        enemy._arrows--;
        addCombatLog(`${enemy.name} lő egy nyílvesszőt (${enemy._arrows} maradt).${enemy._arrows === 0 ? ' Ez volt az utolsó: leereszkedik, és a következő körtől rövidkarddal harcol.' : ''}`);
      }
      const charged = enemy._charged && enemy._charged.left > 0 ? enemy._charged : null;
      if (charged) { charged.left--; addCombatLog(`${enemy.name}: ${charged.name} (${charged.left} maradt).`); }
      let roll = 0, power = 0;
      if (enemy._autoHit === undefined) {
        diceLabel = state.party ? `${enemy.name} támad: ${state.character.name} (védettség ${player.vedettsegi_szint})` : `${enemy.name} támadása`;
        kidsRoll = !!state.party;   // party mode: the DM throws the foe's attack
        roll  = await runDiceP(roll2d6G());
        power = roll + atkTk;
        addCombatLog(`${enemy.name}: ${roll} + ${atkTk} = ${power} vs ${player.vedettsegi_szint}`);
        if (state.party) { partyAnnounce(`👹 ${enemy.name} dob: ${roll} + ${atkTk} = <b>${power}</b> &nbsp;↔&nbsp; ${esc(state.character.name)} védettsége <b>${player.vedettsegi_szint}</b>`, 'enemy'); await combatPause(1600); if (!combatIsCurrent(combat)) return; }
      } else {
        power = Infinity;
        addCombatLog(`${enemy.name} automatikusan sebez.`);
      }

      if (firstAtk) enemy._firstAttackUsed = true;
      if (power > player.vedettsegi_szint) {
        if (state.party) { partyAnnounce(`💥 ${enemy.name} <b>TALÁLT</b> — ${esc(state.character.name)} megsebesült!`, 'enemy'); await combatPause(1100); if (!combatIsCurrent(combat)) return; }
        // foe_spell_attack: the blow is a named spell; a matching defence spell stops it (or halves it, defense_halves)
        let spellHalved = false;
        if (enemy._spellAttack) {
          addCombatLog(`${enemy.name} ${enemy._spellAttack.spell} varázslatot küld rád!`);
          const stopped = await offerDefenseSpell({ name: enemy._spellAttack.spell }, enemy);
          if (!combatIsCurrent(combat)) return;
          if (stopped && enemy._spellAttack.defense_halves) spellHalved = true;
          else if (stopped) continue;
        }
        const attackRange = charged ? charged.damage : (enemy._attackDamages?.[atk] ?? enemy.damage);
        diceLabel = `${enemy.name} sebzése`;
        let dmg = enemy._autoHit !== undefined ? enemy._autoHit : await runDiceP(calcDamageG(attackRange));
        if (spellHalved) { dmg = Math.ceil(dmg / 2); addCombatLog('A védekező varázslat felére csökkenti a sebzést.'); }
        if (firstAtk?.damage_mult && dmg > 0) { dmg *= firstAtk.damage_mult; addCombatLog(`Első támadás: a sebzés ${firstAtk.damage_mult}-szeres!`); }
        const rawDmg = dmg;
        const rangeHi = parseInt(String(attackRange || '').replace(/[–—]/g, '-').split('-')[1]);
        // Items with damage_reduction (e.g. Karpánt) absorb part of every hit
        const absorb = sumActive('damage_reduction') + (combat.foeDamageCut || 0);
        if (absorb > 0 && dmg > 0) {
          dmg = Math.max(0, dmg - absorb);
          const absorbers = [...activeItems().filter(i => i.damage_reduction).map(i => i.name), ...(combat.foeDamageCut ? ['a használt ital'] : [])].join(', ');
          addCombatLog(`${absorbers}: ${absorb} pont sebzés elnyelve.`);
        }
        const hasAmulett = state.character.inventory.some(i => i.name === 'Amulett');
        if (hasAmulett && dmg > 0) {
          dmg = Math.max(0, dmg - 2);
          addCombatLog(`Amulett: 2 pont sebzés elnyelve.`);
        }
        player.eletero -= dmg;
        if (enemy._permanentDamage) {
          state.character.max.eletero = Math.max(0, (state.character.max.eletero || 0) - dmg);
          addCombatLog(`Találat! ${dmg} életerőt veszítesz — MARADANDÓAN! (max: ${state.character.max.eletero})`);
        } else {
          addCombatLog(`Találat! ${dmg} életerőt veszítesz. (marad: ${Math.max(0, player.eletero)})`);
        }
        enemy._hitStreak = (enemy._hitStreak || 0) + 1;
        // luck_on_hit: every hit it lands forces a luck test; failing costs a stat for the rest of the fight
        if (enemy._luckOnHit && player.eletero > 0) {
          const lk = enemy._luckOnHit;
          diceLabel = `${enemy.name}: szerencsepróba`;
          const lr = await runDiceP(roll2d6G());
          const luckNow = player.szerencse || 0;
          player.szerencse = Math.max(0, luckNow - 1);
          if (lr <= luckNow) addCombatLog(`Szerencsepróba (${lr} vs ${luckNow}): sikerült.`);
          else {
            const st = lk.stat || 'tamadasi_kepesseg', amt = lk.amount || 1;
            player[st] = Math.max(0, (player[st] || 0) - amt);
            combat.tempPenalties[st] = (combat.tempPenalties[st] || 0) + amt;
            addCombatLog(`Szerencsepróba (${lr} vs ${luckNow}): nem sikerült — ${STAT_LABELS[st] || st} −${amt} a harc végéig.`);
          }
          renderStats();
        }
        if (enemy._permanentPart) {
          const lost = Math.min(dmg, enemy._permanentPart);
          state.character.max.eletero = Math.max(0, (state.character.max.eletero || 0) - lost);
          addCombatLog(`${lost} pont a sebből maradandó (max: ${state.character.max.eletero}).`);
        }
        if (enemy._maxHitDrain && rawDmg === rangeHi) {
          const { stat, amount } = enemy._maxHitDrain;
          player[stat] = Math.max(0, (player[stat] || 0) - amount);
          state.character.base[stat] = Math.max(0, (state.character.base[stat] || 0) - amount);
          addCombatLog(`Maximális sebzés: ${STAT_LABELS[stat] || stat} −${amount}, maradandóan.`);
        }
        if (enemy._extraOnMax && rawDmg === rangeHi && player.eletero > 0) {
          attackCount++;
          addCombatLog(`${enemy.name} maximális sebzést ért el, újra támad!`);
        }
        if (enemy._poison && !(state.flags.drains || {})[enemy._poison.id]) {
          state.flags.drains = { ...(state.flags.drains || {}), [enemy._poison.id]: enemy._poison.amount };
          showItemToast(enemy._poison.message || `Méreg: minden új bekezdésnél −${enemy._poison.amount} ÉL`, false);
          addCombatLog(`${enemy.name} megmart: megmérgeztél (−${enemy._poison.amount} ÉL minden új bekezdésnél, amíg nem találsz ellenszert).`);
        }
        // bonus_damage_on_hit: a d6 after each hit decides whether extra damage (venom…) follows
        if (enemy._bonusOnHit && player.eletero > 0) {
          const b = enemy._bonusOnHit;
          diceLabel = `${enemy.name}: ${b.name || 'méreg'}`;
          const br = await runDiceP(d6G());
          if ((b.parity === 'even' ? br % 2 === 0 : br % 2 === 1)) {
            const bd = await runDiceP(calcDamageG(b.damage));
            player.eletero -= bd;
            addCombatLog(`${b.name || 'Méreg'} (${br}): további −${bd} ÉL.`);
            renderStats(); updatePlayerHpBar();
            if (player.eletero <= 0 && heroFell()) return;
          } else addCombatLog(`${b.name || 'Méreg'} (${br}): nem hat.`);
        }
        // destroys_magic_item: every hit wipes the magic out of one of your items
        if (enemy._destroysMagic) destroyRandomMagicItem(enemy);
        if (enemy._firstAfterHit && !combat.enemyStarted && !combat._flipped) {
          combat._flipPending = combat._flipped = true;
          addCombatLog(`${enemy.name} mérge lelassít: mostantól ő támad először.`);
        }
        if (enemy._deathRoll) {
          diceLabel = `${enemy.name}: marás`;
          const dr = await runDiceP(roll2d6G());
          addCombatLog(`${enemy.name} marása: dobás ${dr}${dr === enemy._deathRoll ? ' — azonnali halál!' : ''}`);
          if (dr === enemy._deathRoll) { player.eletero = 0; renderStats(); updatePlayerHpBar(); if (heroFell()) return; }
        }
        if (enemy._consecLose && enemy._hitStreak >= enemy._consecLose) {
          addCombatLog(`${enemy.name}: ${enemy._hitStreak} találat egymás után — vége.`);
          showDefeat(combat.sectionData, true);
          return;
        }
        // stat_drain: successful hit drains a player stat permanently
        if (enemy._statDrain) {
          const { stat, amount } = enemy._statDrain;
          player[stat] = Math.max(0, (player[stat] || 0) - amount);
          const statNames = { tamadasi_kepesseg: 'Támadási képesség', vedettsegi_szint: 'Védettségi szint', szerencse: 'Szerencse' };
          addCombatLog(`${enemy.name}: ${statNames[stat] || stat} −${amount} (marad: ${player[stat]})`);
        }
        // random_stat_drain: a d6 picks which stat loses a point for good; a stat at 0 means death
        if (enemy._randStatDrain && player.eletero > 0) {
          const rs = enemy._randStatDrain, list = rs.stats || ['eletero', 'tamadasi_kepesseg', 'vedettsegi_szint'], amt = rs.amount || 1;
          diceLabel = `${enemy.name}: melyik érték csökken?`;
          const sr = await runDiceP(d6G());
          const k = list[Math.min(list.length - 1, Math.floor((sr - 1) * list.length / 6))];
          player[k] = Math.max(0, (player[k] || 0) - amt);
          if (state.character.max?.[k] !== undefined) state.character.max[k] = Math.max(0, state.character.max[k] - amt);
          if (state.character.base?.[k] !== undefined) state.character.base[k] = Math.max(0, state.character.base[k] - amt);
          addCombatLog(`${enemy.name}: ${STAT_LABELS[k] || k} −${amt}, maradandóan (marad: ${player[k]}).`);
          if (rs.death_at_zero && player[k] <= 0) { addCombatLog(`${STAT_LABELS[k] || k} nullára csökkent — meghaltál!`); player.eletero = 0; }
        }
        renderStats();
        updatePlayerHpBar();
        if (state.party) { partyAnnounce(`❤ ${esc(state.character.name)} <b>−${dmg} életerő</b> &nbsp;(marad: ${Math.max(0, player.eletero)})`, 'dmg'); await combatPause(2000); if (!combatIsCurrent(combat)) return; }
        if (player.eletero <= 0 && heroFell()) return;
        // Empátia Pajzs: reflect half damage back to attacker
        if ((state.combat.empátiaPajzsRounds || 0) > 0) {
          const reflect = Math.floor(dmg / 2);
          enemy.currentHp -= reflect;
          state.combat.empátiaPajzsRounds--;
          addCombatLog(`🛡 Empátia Pajzs: ${reflect} pont visszaverve ${enemy.name}-re. (még ${state.combat.empátiaPajzsRounds} kör)`);
          updateEnemyHpBar(e.idx);
          if (enemy.currentHp <= 0) {
            addCombatLog(`${enemy.name} elesett!`);
            markEnemyDead(e.idx);
            if (livingEnemies().length === 0) { combatVictory(); return; }
          }
        }
      } else {
        enemy._hitStreak = 0;
        addCombatLog(`${enemy.name} elvétette a csapást.`);
        if (state.party) { partyAnnounce(`🛡 ${enemy.name} <b>mellé ütött</b> — ${esc(state.character.name)} kivédte!`, 'miss'); await combatPause(1500); if (!combatIsCurrent(combat)) return; }
      }
    }

    // enemy_regenerate with per_round: it heals every round, hit or not
    if (enemy._regenRound && enemy.currentHp > 0 && enemy.currentHp < enemy.eletero) {
      enemy.currentHp = Math.min(enemy.eletero, enemy.currentHp + enemy._regenRound);
      addCombatLog(`${enemy.name} regenerálódik: +${enemy._regenRound} ÉL (marad: ${enemy.currentHp})`);
      updateEnemyHpBar(e.idx);
    }

    // periodic_attack: a second weapon (tail, spike…) strikes every N rounds
    const per = enemy._periodic;
    if (per && combat.round % (per.every || 2) === 0 && player.eletero > 0 && enemy.currentHp > 0) {
      let hits = true;
      if (per.parity) {   // a die decides: only an even (or odd) roll triggers the effect
        diceLabel = `${per.name || 'Különleges támadás'}`;
        const pd = (await runDiceP(rollDiceG(1, 6)))[0];
        hits = (pd % 2 === 0) === (per.parity === 'even');
        addCombatLog(`${per.name || 'Különleges támadás'}: dobás ${pd} (${hits ? 'hatott' : 'nem hatott'})`);
      }
      if (per.needs_hit) {
        diceLabel = `${per.name || 'Különleges támadás'}`;
        const pr = await runDiceP(roll2d6G());
        hits = pr + enemy.tamadasi_kepesseg > player.vedettsegi_szint;
        addCombatLog(`${per.name || 'Különleges támadás'}: ${pr} + ${enemy.tamadasi_kepesseg} vs ${player.vedettsegi_szint}`);
      }
      if (hits) {
        if (per.damage) {
          // damage is a number, or a printed range ("2-12") that is rolled on the damage table
          diceLabel = `${per.name || 'Különleges támadás'}: sebzés`;
          const pdmg = typeof per.damage === 'string' ? await runDiceP(calcDamageG(per.damage)) : per.damage;
          player.eletero -= pdmg;
          addCombatLog(`${per.name || 'Különleges támadás'}: −${pdmg} ÉL.`);
        }
        for (const [st, amt] of Object.entries(per.stats || {})) {
          if (per.temp) {
            // temporary: comes back when the fight ends (revertCombatPenalties)
            player[st] = Math.max(0, (player[st] || 0) - amt);
            combat.tempPenalties[st] = (combat.tempPenalties[st] || 0) + amt;
            addCombatLog(`${STAT_LABELS[st] || st} −${amt} a harc végéig.`);
            continue;
          }
          player[st] = Math.max(0, (player[st] || 0) - amt);
          state.character.base[st] = Math.max(0, (state.character.base[st] || 0) - amt);
          addCombatLog(`${STAT_LABELS[st] || st} −${amt}, maradandóan.`);
        }
        renderStats(); updatePlayerHpBar();
        if (player.eletero <= 0 && heroFell()) return;
      } else addCombatLog(`${per.name || 'A különleges támadás'} elhibázta.`);
    }

    // ── Tick timed debuffs after each enemy attack ──
    // Vakság: expires after 3 of the enemy's attacks
    if ((enemy.blindedRounds || 0) > 0) {
      enemy.blindedRounds--;
      if (enemy.blindedRounds === 0) {
        enemy.tamadasi_kepesseg += (enemy._blindAttackMalus || 5);
        enemy._blindAttackMalus = 0;
        addCombatLog(`${enemy.name} látása visszatér. Támadóereje visszaállt.`);
        updateEnemyStatLine(e.idx);
      }
      updateEnemyStatusBadges(e.idx);
    }
    // Ártó Szem: expires after 2 of the enemy's attacks
    if ((enemy.artóSzemRounds || 0) > 0) {
      enemy.artóSzemRounds--;
      if (enemy.artóSzemRounds === 0) {
        enemy.vedettsegi_szint += (enemy._artóSzemDefMalus || 5);
        enemy._artóSzemDefMalus = 0;
        addCombatLog(`${enemy.name} védelme visszaállt.`);
        updateEnemyStatLine(e.idx);
      }
      updateEnemyStatusBadges(e.idx);
    }
  }

  markAttacked();
  combat._postLoop = true;
  // scripted_spell: a bystander (the boss…) casts one spell at you in a given round
  for (const sp of combat.scriptedSpells || []) {
    if (sp.done || combat.round < sp.round) continue;
    sp.done = true;
    await scriptedSpellCast(sp);
    if (!combatIsCurrent(combat)) return;
    if (state.character.current.eletero <= 0 && heroFell()) return;
  }

  // ally_damage: companions (or another monster) wound the foe every N rounds
  for (const e of livingEnemies()) {
    const enemy = combat.enemies[e.idx];
    const ad = enemy._allyDamage;
    if (!ad || combat.round % (ad.every || 1) !== 0) continue;
    diceLabel = `${enemy.name}: a társaid sebzése`;
    const amt = ad.roll ? await runDiceP(rollDamageG(ad.roll)) : (ad.amount || 0);
    if (!combatIsCurrent(combat)) return;
    enemy.currentHp -= amt;
    addCombatLog(`${ad.name || 'A társaid'} sebzése: ${enemy.name} −${amt} ÉL (marad: ${Math.max(0, enemy.currentHp)}).`);
    updateEnemyHpBar(e.idx);
    if (enemy.currentHp <= 0) {
      addCombatLog(`${enemy.name} elesett!`);
      markEnemyDead(e.idx);
      if (livingEnemies().length === 0) { combatVictory(); return; }
    }
  }

  if (combat.playerYieldBelow && !state.party && state.character.current.eletero > 0
      && state.character.current.eletero < state.character.max.eletero * combat.playerYieldBelow) {
    addCombatLog('Életerőd a felére csökkent: a harc véget ér.');
    await combatPause(600);
    if (!combatIsCurrent(combat)) return;
    combatDeath();
    return;
  }
  await combatPause(400);
  if (!combatIsCurrent(combat)) return;
  if (livingEnemies().some(le => combat.enemies[le.idx]._surviveRounds && combat.round >= combat.enemies[le.idx]._surviveRounds)) {
    addCombatLog('Túlélted a harcot!');
    combatVictory();
    return;
  }
  if (combat._flipPending) {
    combat._flipPending = false;
    combat.enemyStarted = true;
    combat.phase = 'player';
    showEnemyTurn();
    return;
  }
  // joins_round: reinforcements arrive for the next round
  for (const en of combat.enemies) {
    if (en._joinRound && !en._joined && !en._dormant && en.currentHp > 0 && combat.round + 1 >= en._joinRound) { en._joined = true; addCombatLog(`${en.name} csatlakozik a harchoz!`); }
  }
  showPlayerTurn();
}

// Fighters at your side (Sólyomlovag 195): they hit the foe each round with their own stats; when one dies another may turn on you
async function allyPhase() {
  const combat = state.combat;
  for (const al of combat.allies) {
    if (al.currentHp <= 0) continue;
    const foes = livingEnemies();
    if (!foes.length) return;
    const foe = combat.enemies[(foes.find(f => f.name === al.attacks) || foes[0]).idx];
    await combatPause(500);
    if (!combatIsCurrent(combat)) return;
    let dmg = 0, how = '';
    if (al._mp > 0) {
      for (let tries = 0; tries < 5 && !dmg; tries++) {
        diceLabel = `${al.name} varázslata`;
        const cr = await runDiceP(roll2d6G());
        const s = (rules.attack_spells || []).find(x => x.roll === cr);
        const cost = s && s.cost !== 'mind' ? s.cost : 99;
        if (s && !isNaN(parseInt(s.damage)) && cost <= al._mp) { al._mp -= cost; dmg = parseInt(s.damage); how = `${s.name} (${al._mp} VE marad)`; }
      }
    }
    if (dmg) {
      addCombatLog(`${al.name} ${how}: ${foe.name} −${dmg} ÉL.`);
    } else {
      diceLabel = `${al.name} támadása`;
      const r = await runDiceP(roll2d6G());
      const power = r + al.tamadasi_kepesseg;
      addCombatLog(`${al.name}: ${r} + ${al.tamadasi_kepesseg} = ${power} vs ${foe.vedettsegi_szint}`);
      if (power <= foe.vedettsegi_szint) { addCombatLog(`${al.name} elvétette a csapást.`); continue; }
      diceLabel = `${al.name} sebzése`;
      dmg = await runDiceP(calcDamageG(al.damage));
      addCombatLog(`${al.name} találata: ${foe.name} −${dmg} ÉL.`);
    }
    foe.currentHp -= dmg;
    const fi = combat.enemies.indexOf(foe);
    updateEnemyHpBar(fi);
    if (foe.currentHp <= 0) { addCombatLog(`${foe.name} elesett!`); markEnemyDead(fi); if (!livingEnemies().length) return; }
  }
}

async function foeHitsAlly(enemy, al) {
  const combat = state.combat;
  diceLabel = `${enemy.name} támadása (${al.name})`;
  const r = await runDiceP(roll2d6G());
  const power = r + enemy.tamadasi_kepesseg;
  addCombatLog(`${enemy.name} ${al.name} ellen: ${r} + ${enemy.tamadasi_kepesseg} = ${power} vs ${al.vedettsegi_szint}`);
  if (power <= al.vedettsegi_szint) { addCombatLog(`${al.name} kitért.`); return; }
  diceLabel = `${enemy.name} sebzése`;
  const dmg = await runDiceP(calcDamageG(enemy.damage));
  al.currentHp -= dmg;
  addCombatLog(`${enemy.name} találata: ${al.name} −${dmg} ÉL (marad: ${Math.max(0, al.currentHp)}).`);
  updateAllyHpBar(combat.allies.indexOf(al));
  if (al.currentHp <= 0) {
    addCombatLog(`${al.name} elesett!`);
    const h = combat.allyHostile;
    if (h && h.when_dead === al.name) {
      const idx = combat.enemies.findIndex(x => x.name === h.ally);
      const mate = combat.allies.find(a => a.name === h.ally);
      if (idx >= 0 && mate && mate.currentHp > 0) {
        const hostile = combat.enemies[idx];
        hostile._dormant = false;
        hostile.currentHp = mate.currentHp;
        mate.currentHp = 0;
        updateAllyHpBar(combat.allies.indexOf(mate));
        const row = document.getElementById(`combatant-enemy-${idx}`);
        if (row) row.style.display = '';
        updateEnemyHpBar(idx);
        addCombatLog(`${hostile.name} ellened fordul, és az ogár védelmére kel!`);
      }
    }
  }
}

function updateAllyHpBar(i) {
  const a = state.combat.allies[i];
  if (!a) return;
  const bar = document.getElementById(`ally-hp-bar-${i}`), val = document.getElementById(`ally-hp-val-${i}`);
  if (bar) bar.style.width = Math.max(0, a.currentHp / a.eletero * 100) + '%';
  if (val) val.textContent = `${Math.max(0, a.currentHp)} ÉL`;
  document.querySelector(`#combatant-ally-${i} .combatant-name`)?.classList.toggle('dead', a.currentHp <= 0);
}

function allyRowsHtml(escape = s => s) {
  const al = state.combat.allies || [];
  if (!al.length) return '';
  return `<div class="combat-allies"><div class="combat-allies-title">Szövetségeseid</div>${al.map((a, i) => `
    <div class="combatant ally-side" id="combatant-ally-${i}">
      <div class="combatant-name ${a.currentHp <= 0 ? 'dead' : ''}">${escape(a.name)}</div>
      <div class="combatant-hp"><div class="combatant-hp-bar-wrap"><div class="combatant-hp-bar player-bar" id="ally-hp-bar-${i}" style="width:${Math.max(0, a.currentHp / a.eletero * 100)}%"></div></div><span id="ally-hp-val-${i}">${Math.max(0, a.currentHp)} ÉL</span></div>
      <div class="combatant-stat">Tám: ${a.tamadasi_kepesseg} &nbsp;|&nbsp; Véd: ${a.vedettsegi_szint} &nbsp;|&nbsp; Sebzés: ${escape(String(a.damage))}${a.varazsero ? ` &nbsp;|&nbsp; Varázserő: ${a.varazsero}` : ''}</div>
      ${a.note ? `<div class="combatant-notes">${escape(a.note)}</div>` : ''}
    </div>`).join('')}</div>`;
}

// A caster that is not one of the foes (jégmező harcosa 140: the boss) throws one random attack spell at you
async function scriptedSpellCast(sp) {
  const combat = state.combat;
  const player = state.character.current;
  const caster = sp.caster || 'Az ellenfél';
  let spell = null;
  for (let tries = 0; tries < 4 && !spell; tries++) {
    diceLabel = `${caster} varázslata`;
    const castRoll = await runDiceP(roll2d6G());
    const s = (rules.attack_spells || []).find(x => x.roll === castRoll);
    const cost = s ? (s.cost === 'mind' ? (s.cost_min ?? sp.mp) : s.cost) : 99;
    if (s && cost <= sp.mp) spell = { ...s, cost: s.cost === 'mind' ? sp.mp : s.cost };
  }
  if (!spell) { addCombatLog(`${caster} varázslata nem sikerül.`); return; }
  addCombatLog(`${caster} ${spell.name} varázslatot mond rád!`);
  const ward = state.character.inventory.find(i => i.spell_negate_once);
  if (ward) { addCombatLog(`${ward.name}: a varázslat hatástalan, a tárgy elhasználódott.`); removeItemByName(ward.name); return; }
  if (await offerDefenseSpell(spell, { name: caster })) return;
  if (!combatIsCurrent(combat)) return;
  let dmg = parseInt(spell.damage) || 6;
  if (activeItems().some(i => i.spell_halve)) dmg = Math.ceil(dmg / 2);
  dmg = Math.max(0, dmg - sumActive('magic_damage_reduction'));
  player.eletero -= dmg;
  addCombatLog(`${caster} ${spell.name} varázslatot küld rád: −${dmg} ÉL.`);
  renderStats(); updatePlayerHpBar();
}

// destroys_magic_item: the magic of one random magical item of the active hero is gone for good
function destroyRandomMagicItem(enemy) {
  const inv = state.character.inventory;
  const magical = i => !i.spent_magic && (i.magic || i.damage_bonus || i.damage_reduction || i.stat_bonus || /varázs|mágikus/i.test(`${i.name} ${i.note || ''}`));
  const cand = inv.filter(magical);
  if (!cand.length) { addCombatLog(`${enemy.name}: nincs már mágikus tárgyad, amit tönkretehetne.`); return; }
  const item = cand[jrandom(cand.length)];
  if (item.stat_bonus) { revertItemStatBonus(item); item.stat_bonus = null; }
  item.magic = false; item.damage_bonus = 0; item.damage_reduction = 0; item.spent_magic = true;
  item.note = `${item.note ? item.note + ' ' : ''}(a mágikus ereje megszűnt)`;
  addCombatLog(`${enemy.name} tönkreteszi a(z) ${item.name} mágikus erejét!`);
  renderInventory?.(); renderStats();
}

// Ends the fight at once and continues in another section (luck_gauntlet failure)
function leaveCombatTo(target) {
  const combat = state.combat;
  if (combat) combat.phase = 'ended';
  revertCombatPenalties();
  resetCombatControls();
  renderStats();
  loadSection(target);
}

function* rollPlayerWeaponDamageG() {
  const weapon = state.character.inventory.find(i => i.name === state.character.equipped?.weapon);
  if (!weapon?.bonus_damage_on_six) return yield* calcDamageG(getEquippedWeaponDamage());
  const first = yield* rollDiceG(2, 6);
  let total = sumOf(first);
  if (first.includes(6)) { diceLabel = 'Sebzés (bónusz)'; total += sumOf(yield* rollDiceG(2, 6)); }
  return total;
}

function* calcDamageG(damageRange) {
  if (damageRange == null || damageRange === '') return yield* rollDamageG('d6');
  if (/^\d+$/.test(String(damageRange).trim())) return Number(damageRange);
  // OCR often produces en-dash, em-dash, or box-drawing chars instead of hyphen
  const range = String(damageRange).replace(/[–—─―─-╿]/g, '-').trim();
  // a printed dice formula ("2d6", "2d6+2") is rolled as it stands
  if (/^\d*d\d+([+-]\d+)?$/i.test(range)) return yield* rollDamageG(range);
  const formula = damageFormulaForRange(range);
  if (formula) {
    // a printed N-M range never rolls outside N..M (the table's rounding can give 0 for 1-2)
    const b = range.match(/^(\d+)-(\d+)$/);
    const v = yield* rollDamageG(formula);
    return b ? Math.min(parseInt(b[2]), Math.max(parseInt(b[1]), v)) : v;
  }
  // Range not in damage table: roll uniformly within stated N-M bounds
  const m = range.match(/^(\d+)-(\d+)$/);
  if (m) {
    const lo = parseInt(m[1]), hi = parseInt(m[2]);
    diceLabel = diceLabel || 'Sebzés';
    return lo - 1 + (yield* rollDiceG(1, hi - lo + 1))[0];
  }
  return yield* rollDamageG('d6');
}

function calcDamage(damageRange) { return runDiceSync(calcDamageG(damageRange)); }

function updateEnemyHpBar(idx) {
  const enemy = state.combat.enemies[idx];
  const pct   = Math.max(0, (enemy.currentHp / enemy.eletero) * 100);
  const bar   = document.getElementById(`enemy-hp-bar-${idx}`);
  const val   = document.getElementById(`enemy-hp-val-${idx}`);
  if (bar) bar.style.width = pct + '%';
  if (val) val.textContent = `${Math.max(0, enemy.currentHp)} ÉL`;
}

function markEnemyDead(idx) {
  const nameEl = document.querySelector(`#combatant-enemy-${idx} .combatant-name`);
  if (nameEl) nameEl.classList.add('dead');
  updateEnemyHpBar(idx);
}

function updatePlayerHpBar() {
  const player = state.character.current;
  const pct    = Math.max(0, (player.eletero / state.character.max.eletero) * 100);
  const bar    = document.getElementById('player-hp-bar');
  const val    = document.getElementById('player-hp-val');
  if (bar) bar.style.width = pct + '%';
  if (val) val.textContent = `${Math.max(0, player.eletero)} ÉL`;
}

function addCombatLog(msg) {
  if (state.combat) { (state.combat.logLines = state.combat.logLines || []).push(msg); if (state.combat.logLines.length > 80) state.combat.logLines.shift(); scheduleLive(); }
  const log = document.getElementById('combat-log');
  if (!log) return;
  const line = document.createElement('div');
  line.className = 'log-line';
  line.textContent = msg;
  log.appendChild(line);
  log.scrollTop = log.scrollHeight;
}

// Temporary combat-only penalties (e.g. fighting on a tree) end with the fight, however it ends
function revertCombatPenalties() {
  const owner = state.combat?.penaltyOwner || state.character;
  for (const [stat, amount] of Object.entries(state.combat?.tempPenalties || {}))
    owner.current[stat] = (owner.current[stat] || 0) + amount;
  if (state.combat) {
    state.combat.tempPenalties = {};
    if (!state.party && state.combat.playerAttackBonus) {
      owner.current.tamadasi_kepesseg -= state.combat.playerAttackBonus;
      state.combat.playerAttackBonus = 0;
      state.combat.strongArmAttacksLeft = 0;
    }
  }
}

// Explicit metadata wins over older wording-based defeat detection.
function isDefeatChoice(c) {
  return c.defeat === true || c.survive_defeat !== undefined || c.requires_hp === 'dead' || /téged győztek le|veszít|legyőztek|meghaltál/i.test(c.text || '');
}

function combatVictory() {
  jrEnd(state.combat);
  resetCombatControls();
  state.combat.phase = 'ended';
  if (state.combat.sectionData?.id != null) (state.flags.defeatedFoes = state.flags.defeatedFoes || {})[state.combat.sectionData.id] = true;
  addCombatLog('Győzelem!');
  // Temporary combat-only penalties (e.g. fighting on a tree) end with the fight
  revertCombatPenalties();
  renderStats();
  showVictoryChoices();
}

function showVictoryChoices() {
  const actions = document.getElementById('combat-actions');
  actions.innerHTML = '';
  const data = state.combat.sectionData;
  const victoryChoices = data.choices.filter(c => !isDefeatChoice(c) && !c.before_combat && !c.combat_fail_only);
  renderChoices(actions, victoryChoices.length > 0 ? victoryChoices : data.choices);
}

function combatDeath() {
  showDefeat(state.combat?.sectionData || sections.sections[String(state.currentSection)], true);
}

// Defeat may reuse a live chapter when the book has no unique death passage.
// Keep the narration, but never show printed instructions for surviving routes.
function defeatNarration(text) {
  return (text || '').split('\n').map(line => line
    .split(/(?<=[.!?…])\s+(?=\p{Lu})/u)
    .map(sentence => {
      const instruction = /\blapozz\b[^.!?…]*?\d/iu.exec(sentence);
      if (!instruction) return sentence;
      const prefix = sentence.slice(0, instruction.index);
      return /[,;:]\s*$/.test(prefix) && !/^\s*ha\b/iu.test(prefix)
        ? prefix.trim().replace(/[,;:]$/, '.') : '';
    }).filter(Boolean).join(" ")).join("\n").trim();
}

function showDefeat(data, combatLoss = false) {
  resetCombatControls();
  revertCombatPenalties();
  state.combat = null;
  // A printed defeat that is not death (knocked out, rescued): `survive_defeat: N` continues at the target with N life points
  const survive = combatLoss ? (data?.choices || []).find(c => c.survive_defeat !== undefined) : null;
  if (survive && sections.sections[String(survive.target)]) {
    // survive_defeat 'keep': the life points you had stay (at least 1)
    for (const h of allHeroes()) h.current.eletero = survive.survive_defeat === 'keep' ? Math.max(1, h.current.eletero) : Math.max(1, Number(survive.survive_defeat) || 1);
    renderStats();
    loadSection(survive.target);
    return;
  }
  for (const h of allHeroes()) h.current.eletero = Math.min(0, h.current.eletero);
  const choices = data?.choices || [];
  const explicit = choices.filter(c => c.requires_hp === 'dead' || c.defeat === true);
  const defeat = explicit.length ? explicit : (combatLoss ? choices.filter(isDefeatChoice) : []);
  const destinations = [...new Set(defeat.map(choice => String(choice.target)))];
  const target = destinations.length === 1 ? sections.sections[destinations[0]] : null;
  const chapter = target || data;
  if (target && target.id !== state.currentSection) {
    state.currentSection = target.id;
    state.history.push(target.id);
  }
  const screen = document.getElementById('screen-game');
  screen.classList.add('defeat-screen');
  document.getElementById('d2-inv-close')?.click();
  document.getElementById('btn-close-drawer')?.click();
  closeModal('spellbook-modal');
  const wrap = document.getElementById('section-wrap');
  const title = document.getElementById('section-number');
  title.textContent = 'A kaland véget ért';
  title.tabIndex = -1;
  document.getElementById('section-text').textContent = defeatNarration(chapter?.text) || 'Életerőd elfogyott.';
  loadSectionIllustration(chapter?.id);
  const actions = document.getElementById('choices');
  actions.replaceChildren();
  const back = document.createElement('button');
  back.type = 'button'; back.id = 'btn-defeat-menu'; back.className = 'btn-secondary';
  back.textContent = 'Vissza a könyvekhez';
  back.addEventListener('click', () => showScreen('menu'));
  endRun();   // a death is final: the save is deleted
  actions.append(back);
  wrap.classList.add('visible');
  renderStats();
  document.getElementById('main').scrollTo({top:0});
  window.scrollTo({top:0});
  title.focus({preventScroll:true});
}

// ── SPELLBOOK MODAL ───────────────────────────────────────────────────────────

function focusDefensePicker() {
  if (!cancelDefensePrompt) return false;
  const bar = document.getElementById('combat-spellbar');
  bar.scrollIntoView({block:'end', behavior:'instant'});
  (bar.querySelector('[aria-pressed=true]') || bar.querySelector('.spell-quick-icon'))?.focus({preventScroll:true});
  return true;
}

function showSpellbookModal() {
  if (focusDefensePicker()) return;
  renderSpellbookTab('attack');
  document.getElementById('spellbook-modal').classList.remove('hidden');
}

function renderSpellbookTab(tab) {
  const body   = document.getElementById('spellbook-body');
  const spells = knownSpells((tab === 'attack' ? rules?.attack_spells : rules?.defense_spells) || []);
  const mp     = state.character.current?.['varazserő'] ?? Infinity;

  const hint = tab === 'defense' && spells.length ? '<p class="spellbook-hint">Védekező varázslatot az ellenfél varázslatára válaszul használhatsz. A megfelelő varázslatok ekkor jelennek meg. A gyógyító varázslatok harcon kívül innen használhatók.</p>' : '';
  body.innerHTML = hint + (spells.length ? spells.map(spell => {
    const cost      = spell.cost === 'mind' ? 'Összes VE' : `${spell.cost} VE`;
    const canAfford = spell.cost === 'mind'
      ? mp >= (spell.cost_min ?? 0)
      : mp >= spell.cost;

    if (tab === 'attack') {
      const dmgLabel = isNaN(parseInt(spell.damage)) ? 'különleges' : `${spell.damage} pont sebzés`;
      return `
        <div class="spellbook-entry ${canAfford ? '' : 'unaffordable'}">
          <div class="spellbook-entry-header">
            <span class="spellbook-name-icon">${spellIcon(spell)}<span class="spellbook-spell-name">${spell.name}</span></span>
            <span class="spellbook-spell-cost">${cost}</span>
          </div>
          <div class="spellbook-spell-damage">${dmgLabel}</div>
          <div class="spellbook-spell-desc">${spell.description ?? ""}</div>
        </div>`;
    } else {
      return `
        <div class="spellbook-entry ${canAfford ? '' : 'unaffordable'}">
          <div class="spellbook-entry-header">
            <span class="spellbook-name-icon">${spellIcon(spell)}<span class="spellbook-spell-name">${spell.name}</span></span>
            <span class="spellbook-spell-cost">${cost}</span>
          </div>
          <div class="spellbook-spell-damage">Véd: ${spell.protects_against} &nbsp;·&nbsp; Dobás: ${spell.activation_roll || '1-6'}</div>
          <div class="spellbook-spell-desc">${spell.description ?? ""}</div>
          ${spell.heal ? `<button class="item-panel-btn" data-heal="${spell.name}" ${canAfford && hasSpellbook() && !state.combat && state.character.current.eletero < state.character.max.eletero ? '' : 'disabled'}>Gyógyítás (+${spell.heal} ÉL)</button>` : ''}
        </div>`;
    }
  }).join('') : '<p class="spellbook-hint">Ehhez a kötethez nincsenek ilyen varázslatok.</p>');
  body.scrollTop = 0;

  body.querySelectorAll('[data-heal]').forEach(btn => btn.addEventListener('click', () =>
    castHealingSpell(rules.defense_spells.find(s => s.name === btn.dataset.heal))));

  // Update tab active state
  document.querySelectorAll('.modal-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.tab === tab);
  });
}

// ── SAVE / LOAD SYSTEM ────────────────────────────────────────────────────────

const COMPLETED_KEY = 'hk_completed';
const FINAL_SECTION = 300;

function isValidSave(slot) {
  return slot && typeof slot === 'object' && Number.isInteger(slot.section) && slot.section >= 1 && slot.section <= 999 &&
    slot.character?.current && Array.isArray(slot.character.inventory) && Array.isArray(slot.history);
}

// ── The run is saved after every step (see persistLive), so there is nothing to redo after closing the tab.
// Per-account journal next to the cloud save: it is written synchronously, so the very last step survives
// a tab that is closed before the cloud request finishes. Dead runs are remembered and never come back.
const LIVE_PREFIX = 'hk_live:';
const DEAD_PREFIX = 'hk_dead:';
function liveAccount() { return window.familyCloud?.account || 'local'; }
function walKey(bookId) { return `${LIVE_PREFIX}${liveAccount()}:${bookId}`; }
function readWal(bookId) {
  try { const w = JSON.parse(localStorage.getItem(walKey(bookId)) || 'null'); return isValidSave(w) && w.bookId === bookId ? w : null; } catch { return null; }
}
function writeWal(slot) { try { localStorage.setItem(walKey(slot.bookId), JSON.stringify(slot)); } catch {} }
function removeWal(bookId) { try { localStorage.removeItem(walKey(bookId)); } catch {} }
function deadRuns() {
  try { const a = JSON.parse(localStorage.getItem(DEAD_PREFIX + liveAccount()) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; }
}
function buryRun(runId) {
  if (!runId) return;
  const a = deadRuns();
  if (!a.includes(runId)) { a.push(runId); try { localStorage.setItem(DEAD_PREFIX + liveAccount(), JSON.stringify(a.slice(-80))); } catch {} }
}
function newRunId() { return (crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`); }

// One save per book: when older versions left several saves for a book, only the newest is kept.
function getSaves() {
  try {
    const store = window.familyStorage || localStorage;
    const raw = JSON.parse(store.getItem(SAVES_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    const dead = new Set(deadRuns());
    const newest = new Map();
    const consider = slot => {
      if (!isValidSave(slot) || typeof slot.bookId !== 'string' || (slot.runId && dead.has(slot.runId))) return;
      const prev = newest.get(slot.bookId);
      if (!prev || (Number(slot.timestamp) || 0) > (Number(prev.timestamp) || 0)) newest.set(slot.bookId, slot);
    };
    for (const slot of raw) consider(slot);
    const prefix = `${LIVE_PREFIX}${liveAccount()}:`;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(prefix)) consider(readWal(k.slice(prefix.length)));
    }
    const saves = [...newest.values()].sort((a, b) => (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0));
    if (saves.length < raw.length && !store.getItem(SAVES_KEY + '_backup'))
      try { store.setItem(SAVES_KEY + '_backup', store.getItem(SAVES_KEY)); } catch {} // reads remain available even if backup quota is full
    return saves;
  } catch { return []; }
}

function latestBookSave(bookId, saves = getSaves()) {
  const slot = saves.find(s => s.bookId === bookId);
  return isValidSave(slot) ? slot : null;
}

function getCompletedBooks() {
  try {
    const list = JSON.parse((window.familyStorage || localStorage).getItem(COMPLETED_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

function markBookCompleted(bookId) {
  const list = getCompletedBooks();
  if (!bookId || list.includes(bookId)) return;
  list.push(bookId);
  (window.familyStorage || localStorage).setItem(COMPLETED_KEY, JSON.stringify(list));
  refreshBookActions();
}

function refreshBookActions() {
  const saves = getSaves();
  const completed = getCompletedBooks();
  document.querySelectorAll('#book-grid [data-book-id]').forEach(card => {
    const hasSave = Boolean(latestBookSave(card.dataset.bookId, saves));
    const resume = card.querySelector('[data-continue]');
    const start = card.querySelector('[data-new-book]');
    resume.hidden = !hasSave;
    start.textContent = hasSave ? 'Új játék' : 'Kaland kezdése';
    start.classList.toggle('btn-secondary', hasSave);
    start.classList.toggle('btn-primary', !hasSave);
    start.classList.toggle('book-card-btn', !hasSave);
    const done = completed.includes(card.dataset.bookId);
    card.classList.toggle('completed', done);
    card.querySelector('.book-card-done').hidden = !done;
  });
}

function putSaves(saves) {
  const oldRaw = (window.familyStorage || localStorage).getItem(SAVES_KEY);
  if (oldRaw && !(window.familyStorage || localStorage).getItem(SAVES_KEY + '_backup')) {
    const old = JSON.parse(oldRaw);
    if (Array.isArray(old) && old.length > getSaves().length) (window.familyStorage || localStorage).setItem(SAVES_KEY + '_backup', oldRaw);
  }
  (window.familyStorage || localStorage).setItem(SAVES_KEY, JSON.stringify(saves));
  refreshBookActions();
}

// ── LIVE SAVE ─────────────────────────────────────────────────────────────────
// There is no manual save. The running adventure is written after every step (a section, a roll, a fight round,
// an item), synchronously and before the browser paints the result, so closing or crashing the tab can never
// bring back an earlier moment. Continuing resumes exactly there, a fight in progress included.
// A death (or an ending) deletes the save for good; "Mentés és kilépés" just leaves after writing it once more.
let liveQueued = false;
let liveSuspended = false;
function scheduleLive() {
  if (liveQueued || liveSuspended) return;
  liveQueued = true;
  queueMicrotask(() => { liveQueued = false; persistLive(); });
}

function isTerminalSaveSection() {
  return document.getElementById('screen-game').classList.contains('defeat-screen') ||
    Boolean(state.history.length && sections?.sections?.[String(state.currentSection)]?.is_ending);
}
function fightActive() { return !!state.combat && state.combat.phase !== 'ended'; }

// Fight snapshot: plain data only (the section and the hero that carries the penalties are stored as references).
function serializeCombat() {
  const c = state.combat;
  if (!c) return null;
  const owner = Math.max(0, allHeroes().indexOf(c.penaltyOwner || state.character));
  const { sectionData, penaltyOwner, _jr, _jrReplay, ...rest } = c;
  try { return { ...JSON.parse(JSON.stringify(rest)), sectionId: state.currentSection, ownerIdx: owner }; } catch { return null; }
}

function buildSlot() {
  const jr = state.combat?._jr;
  if (jr) return { ...JSON.parse(JSON.stringify(jr.snap)), timestamp: Date.now(), foeLog: JSON.parse(JSON.stringify(jr.log)) };
  const slot = {
    name:      'Mentés',
    bookId:    bookMeta.id,
    bookTitle: bookMeta.title ?? '—',
    section:   state.currentSection,
    timestamp: Date.now(),
    character: JSON.parse(JSON.stringify(state.character)),
    history:   [...state.history],
    flags:     { ...state.flags },
    dm:        !!state.dm,
    party:     state.party ? JSON.parse(JSON.stringify(state.party)) : null,
    runId:     state.runId,
    pendingNav: state.pendingNav || null,
    combat:    serializeCombat(),
  };
  // Temporary fight changes are stored with the fight (not in the stats) and put back when it is resumed.
  if (slot.combat) {
    const target = slot.party?.heroes?.[slot.combat.ownerIdx] || slot.character;
    for (const [stat, amount] of Object.entries(state.combat.tempPenalties || {}))
      target.current[stat] = (target.current[stat] || 0) + amount;
    if (!state.party && state.combat.playerAttackBonus) target.current.tamadasi_kepesseg -= state.combat.playerAttackBonus;
    if (slot.party) slot.character = JSON.parse(JSON.stringify(slot.party.heroes[slot.party.active]));
  }
  return slot;
}

function persistLive() {
  if (liveSuspended) return false;
  const screen = document.getElementById('screen-game');
  if (!screen?.classList.contains('active') || screen.classList.contains('defeat-screen')) return false;
  if (!state.character || !bookMeta || !sections || !state.history.length || isTerminalSaveSection()) return false;
  if (!state.runId) state.runId = newRunId();
  if (deadRuns().includes(state.runId)) return false;
  const saves = getSaves();
  const previous = saves.find(s => s.bookId === bookMeta.id);
  if (previous?.runId && previous.runId !== state.runId) buryRun(previous.runId);   // a new game replaced that run
  const slot = buildSlot();
  writeWal(slot);
  try {
    putSaves([slot, ...saves.filter(s => s.bookId !== slot.bookId)]);
  } catch { return false; }
  return true;
}
// Kept for the callers and tests that use the old names.
function saveGame() { return persistLive(); }
function autoSave() { return persistLive(); }

// The adventure is over (death or ending): the save disappears from this device and from the cloud.
function endRun() {
  if (!bookMeta) return;
  buryRun(state.runId);
  state.runId = null;
  state.pendingNav = null;
  removeWal(bookMeta.id);
  try { putSaves(getSaves().filter(s => s.bookId !== bookMeta.id)); } catch {}
}

function saveAndExit() {
  persistLive();
  showScreen('menu');
}

// Saves made before an item got a slot (helmet, ring, amulet, shield, armour): the item already counts
// its bonus, so just move it into the slot (or, if the slot is taken, take its bonus off as a spare).
function migrateItemSlots(character) {
  for (const slot of ['weapon', 'shield', 'armor', 'helmet', 'ring', 'amulet'])
    if (!(slot in character.equipped)) character.equipped[slot] = null;
  for (const it of character.inventory) {
    if (it.slot) continue;
    const slot = inferItemSlot(it.name, null);
    if (!slot) continue;
    it.slot = slot;
    if (!character.equipped[slot]) character.equipped[slot] = it.name;
    else revertItemStatBonusOn(character, it);
  }
}
function revertItemStatBonusOn(character, item) {
  // an unworn spare helmet should not keep granting its bonus
  for (const [k, v] of Object.entries(item.stat_bonus || {})) {
    if (character.current?.[k] != null) character.current[k] -= v;
    if (character.max?.[k] != null) character.max[k] -= v;
  }
}

function loadSave(slot) {
  if (!rules || !sections || slot.bookId !== bookMeta?.id || !sections.sections[String(slot.section)]) {
    alert('Ehhez a mentéshez először válaszd ki a megfelelő könyvet!');
    return;
  }
  liveSuspended = true;   // nothing is written while the saved state is being put back together
  state.runId         = slot.runId || newRunId();
  state.pendingNav    = null;
  state.character     = JSON.parse(JSON.stringify(slot.character));
  state.party         = [1, 2, 3].includes(slot.party?.heroes?.length) ? JSON.parse(JSON.stringify(slot.party)) : null;
  if (state.party) { state.party.active = state.party.heroes[state.party.active] ? state.party.active : 0; state.character = state.party.heroes[state.party.active]; }
  document.body.classList.toggle('party-mode', !!state.party);
  if (!state.character.equipped) state.character.equipped = { weapon: null, shield: null, armor: null, helmet: null, ring: null, amulet: null };
  for (const h of allHeroes()) { if (!h.equipped) h.equipped = { weapon: null, shield: null, armor: null, helmet: null, ring: null, amulet: null }; migrateItemSlots(h); }
  state.history       = [...slot.history];
  state.currentSection = slot.section;
  state.combat        = null;
  state.flags         = { ...(slot.flags || {}) };
  // Saves made before the spelling fix call the spellbook 'Varázskőnyv'
  const metadataItems = [...(rules.starting_equipment || []), ...Object.values(sections.sections).flatMap(s => s.events || []).filter(e => e.kind === 'ITEM_GAIN').flatMap(e => e.items || [])].filter(i => i.use_section || i.bonus_damage_on_six || i.magic_damage_reduction);
  for (const h of allHeroes()) for (const it of h.inventory) {
    if (it.name === 'Varázskőnyv') it.name = 'Varázskönyv';
    const metadata = metadataItems.find(i => (i.name || i.item) === it.name);
    if (metadata) for (const k of ['use_section','bonus_damage_on_six','magic_damage_reduction']) if (metadata[k] !== undefined && it[k] === undefined) it[k] = metadata[k];
  }

  if (slot.section === (rules?.final_section || FINAL_SECTION)) markBookCompleted(bookMeta.id);
  buildGameSidebar();
  showScreen('game');
  document.getElementById('sidebar-book-title').textContent = bookMeta.title;
  document.getElementById('mobile-book-title').textContent = bookMeta.title;
  // Resume without repeating entry effects. Repair only a demonstrably empty legacy initial save
  // from a non-1 start; later progress must never silently receive a second kit.
  if (rules.start_section && rules.start_section !== 1 && state.history.length === 1 && state.history[0] === rules.start_section && slot.section === rules.start_section && allHeroes().every(h=>!h.inventory.length) && !state.party) {
    for (const eq of rules.starting_equipment || []) addItemToInventory(eq);
  }
  state.resumeCombat = slot.combat && sections.sections[String(slot.section)]?.enemies?.length ? slot.combat : null;
  if (state.resumeCombat && slot.foeLog?.length) state.resumeCombat._jrReplay = slot.foeLog;   // a foe's action that was under way is replayed, not re-rolled
  if (state.resumeCombat) {   // the fight's temporary changes were stored apart from the stats: put them back
    const hero = allHeroes()[state.resumeCombat.ownerIdx] || state.character;
    for (const [stat, amount] of Object.entries(state.resumeCombat.tempPenalties || {})) hero.current[stat] = (hero.current[stat] || 0) - amount;
    if (!state.party && state.resumeCombat.playerAttackBonus) hero.current.tamadasi_kepesseg += state.resumeCombat.playerAttackBonus;
  }
  liveSuspended = false;
  if (!state.history.length && slot.section === 1) showPrologue();
  else if (slot.pendingNav && sections.sections[String(slot.pendingNav)]) { state.resumeCombat = null; loadSection(slot.pendingNav); }   // a result was already shown: go on, never roll again
  else renderSection(sections.sections[String(slot.section)]);
  state.resumeCombat = null;
  renderStats();
  document.getElementById('main').scrollTo({ top: 0 });
  window.scrollTo({ top: 0 });
}

// ── MODALS ────────────────────────────────────────────────────────────────────

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

function initModals() {
  // Spellbook
  document.getElementById('btn-spellbook').addEventListener('click', showSpellbookModal);
  document.getElementById('btn-close-spellbook').addEventListener('click', () => closeModal('spellbook-modal'));
  document.querySelectorAll('.modal-tab').forEach(tab => {
    tab.addEventListener('click', () => renderSpellbookTab(tab.dataset.tab));
  });

  // Close modals on overlay click
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', e => {
      if (e.target === overlay) overlay.classList.add('hidden');
    });
  });
}

// ── MOBILE DRAWER ─────────────────────────────────────────────────────────────

function initDrawer() {
  const toggle  = document.getElementById('btn-stats-toggle');
  const overlay = document.getElementById('drawer-overlay');
  const drawer  = document.getElementById('mobile-drawer');
  const loadout = document.getElementById('game-loadout');
  const mobileSlot = document.getElementById('drawer-loadout');
  const homeSlot = document.getElementById('game-loadout-home');
  const mobile = matchMedia('(max-width: 720px)');
  const closeButton = document.getElementById('btn-close-drawer');
  const open = () => {
    drawer.inert = false;
    overlay.classList.add('visible');
    drawer.classList.add('open');
    toggle.setAttribute('aria-expanded', 'true');
    closeButton.focus({ preventScroll: true });
  };
  const close = (restoreFocus = false) => {
    drawer.inert = true;
    overlay.classList.remove('visible');
    drawer.classList.remove('open');
    toggle.setAttribute('aria-expanded', 'false');
    if (restoreFocus) toggle.focus({ preventScroll: true });
  };
  const placeLoadout = () => {
    if (mobile.matches) mobileSlot.append(loadout);
    else { close(); homeSlot.after(loadout); }
  };
  placeLoadout();
  mobile.addEventListener('change', placeLoadout);
  toggle.addEventListener('click', open);
  overlay.addEventListener('click', () => close(true));
  closeButton.addEventListener('click', () => close(true));
  drawer.addEventListener('keydown', e => {
    if (e.key === 'Escape') close(true);
  });
  for (const id of ['btn-spellbook']) {
    document.getElementById(id).addEventListener('click', () => {
      if (mobile.matches) close();
    });
  }
}

// ── UI HELPERS ────────────────────────────────────────────────────────────────

function showScreen(name) {
  if (name !== 'game') {
    resetCombatControls();
    revertCombatPenalties();
    state.combat = null;
    document.getElementById('screen-game').classList.remove('defeat-screen');
  }
  if (name === 'menu') setDmMode(false);
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(`screen-${name}`).classList.add('active');
  if (name === 'menu') refreshBookActions();
}

function showLoading(on) {
  document.getElementById('loading').classList.toggle('visible', on);
}

// ── INIT ──────────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', async () => {
  if (window.initFamily && !(await window.initFamily())) return;
  document.getElementById('btn-new-game')?.addEventListener('click', saveAndExit);
  // Every step is already saved as it happens; this is a last safety net when the tab is hidden or closed.
  const saveOnHide = () => { persistLive(); };
  window.addEventListener('pagehide', saveOnHide);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveOnHide(); });
  window.addEventListener('storage', event => {
    if (event.key === SAVES_KEY || event.key === null) refreshBookActions();
  });
  initDrawer();
  initModals();
  init();
});
