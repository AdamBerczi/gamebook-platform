// Achievements (trófeák). Each book has books/<id>/achievements.json with 7 entries:
//   { id, title, desc, icon, spoiler, when }
// `when` keys (all of them must hold):
//   visit: N | [N, ...]   one of these sections is in state.history
//   item:  "Name" | ["A", "B"] | [{name, qty}]   every item is carried by some hero
//   win:   "Enemy"        a fight was just won against a foe whose name contains this text
//   finish: true          the book's final section is the current one
// Unlocks are stored per book in account-scoped cloud storage (hk_achievements; localhost fallback). Spoiler entries show as "???" until unlocked.
// Like party.js and d2r-hud.js this file wraps game.js globals and changes none of them.
(function () {
  'use strict';
  if (typeof loadSection !== 'function') return;

  const KEY = 'hk_achievements';
  const defsCache = {};            // bookId -> Promise<array>

  function readStore() {
    try { const s = JSON.parse((window.familyStorage || localStorage).getItem(KEY) || '{}'); return s && typeof s === 'object' && !Array.isArray(s) ? s : {}; }
    catch (e) { return {}; }
  }
  function writeStore(s) { try { (window.familyStorage || localStorage).setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage full or blocked */ } }
  const unlockedFor = id => readStore()[id] || {};

  function loadDefs(bookId) {
    if (!bookId) return Promise.resolve([]);
    if (!defsCache[bookId]) {
      defsCache[bookId] = fetch(`books/${bookId}/achievements.json`)
        .then(r => r.ok ? r.json() : { achievements: [] })
        .then(j => Array.isArray(j.achievements) ? j.achievements : [])
        .catch(() => []);
    }
    return defsCache[bookId];
  }

  // ── Conditions ──────────────────────────────────────────────────────────

  const heroes = () => (typeof allHeroes === 'function' ? allHeroes() : [state.character]).filter(Boolean);
  function owned(name) {
    return heroes().reduce((n, h) => n + (h.inventory || []).filter(i => i.name === name).reduce((m, i) => m + (i.qty ?? 1), 0), 0);
  }
  const asList = v => (Array.isArray(v) ? v : [v]);

  function holds(when, ctx) {
    for (const [k, v] of Object.entries(when)) {
      if (k === 'visit') {
        if (!asList(v).some(n => state.history.includes(Number(n)))) return false;
      } else if (k === 'item') {
        if (!asList(v).every(x => owned(typeof x === 'string' ? x : x.name) >= (typeof x === 'string' ? 1 : (x.qty || 1)))) return false;
      } else if (k === 'win') {
        if (!ctx.won || !ctx.won.some(n => n.toLowerCase().includes(String(v).toLowerCase()))) return false;
      } else if (k === 'finish') {
        const fin = rules?.final_section || FINAL_SECTION;
        if (state.currentSection !== fin) return false;
      } else return false; // unknown condition: never unlock
    }
    return true;
  }

  async function check(ctx = {}) {
    const id = bookMeta?.id;
    if (!id || !state?.character) return;
    const defs = await loadDefs(id);
    const store = readStore();
    const have = store[id] || (store[id] = {});
    const fresh = defs.filter(a => !have[a.id] && a.when && holds(a.when, ctx));
    if (!fresh.length) return;
    const now = Date.now();
    fresh.forEach(a => { have[a.id] = now; });
    writeStore(store);
    fresh.forEach((a, i) => setTimeout(() => toast(a), i * 900));
    refreshChips();
  }

  // ── Toast ───────────────────────────────────────────────────────────────

  function toast(a) {
    let box = document.getElementById('ach-toasts');
    if (!box) {
      box = document.createElement('div');
      box.id = 'ach-toasts';
      box.setAttribute('aria-live', 'polite');
      document.body.appendChild(box);
    }
    const el = document.createElement('div');
    el.className = 'ach-toast';
    el.innerHTML = `<span class="ach-toast-icon"></span><span><b class="ach-toast-kicker">Trófea</b><span class="ach-toast-title"></span></span>`;
    el.querySelector('.ach-toast-icon').textContent = a.icon || '★';
    el.querySelector('.ach-toast-title').textContent = a.title;
    box.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 500); }, 5200);
  }

  // ── Trophy list ─────────────────────────────────────────────────────────

  let modal;
  function ensureModal() {
    if (modal) return modal;
    modal = document.createElement('div');
    modal.className = 'modal-overlay hidden';
    modal.id = 'ach-modal';
    modal.innerHTML = `<div class="modal-panel"><div class="modal-header"><h2 class="modal-title" id="ach-title">Trófeák</h2>
      <button class="modal-close" type="button" aria-label="Bezár">✕</button></div><div class="modal-body" id="ach-body"></div></div>`;
    document.body.appendChild(modal);
    modal.addEventListener('click', e => { if (e.target === modal || e.target.closest('.modal-close')) modal.classList.add('hidden'); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') modal.classList.add('hidden'); });
    return modal;
  }

  async function openList(bookId, bookTitle) {
    const m = ensureModal();
    const defs = await loadDefs(bookId);
    const have = unlockedFor(bookId);
    const got = defs.filter(a => have[a.id]).length;
    m.querySelector('#ach-title').textContent = `Trófeák · ${bookTitle || ''} (${got}/${defs.length})`;
    const body = m.querySelector('#ach-body');
    body.innerHTML = '';
    if (!defs.length) body.textContent = 'Ehhez a könyvhöz még nincsenek trófeák.';
    for (const a of defs) {
      const done = !!have[a.id];
      const hidden = a.spoiler && !done;
      const row = document.createElement('div');
      row.className = 'ach-row' + (done ? ' done' : '');
      row.innerHTML = '<span class="ach-icon"></span><div><div class="ach-name"></div><div class="ach-desc"></div></div>';
      row.querySelector('.ach-icon').textContent = done ? (a.icon || '★') : (hidden ? '?' : '🔒');
      row.querySelector('.ach-name').textContent = hidden ? '???' : a.title;
      row.querySelector('.ach-desc').textContent = hidden ? 'Történeti spoiler, megszerzés után derül ki.'
        : a.desc + (done ? ' · ' + new Date(have[a.id]).toLocaleDateString('hu-HU') : '');
      body.appendChild(row);
    }
    m.classList.remove('hidden');
  }

  // ── Buttons: in-game and on book cards ──────────────────────────────────

  // The D2R theme hides the old sidebar buttons, so the in-game entry is a small floating button.
  function addGameButton() {
    if (document.getElementById('btn-achievements')) return;
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'btn-achievements'; b.className = 'ach-fab';
    b.title = 'Trófeák'; b.setAttribute('aria-label', 'Trófeák'); b.textContent = '🏆';
    b.addEventListener('click', () => bookMeta && openList(bookMeta.id, bookMeta.title));
    document.body.appendChild(b);
  }

  async function refreshChips() {
    for (const card of document.querySelectorAll('#book-grid .book-card')) {
      const id = card.dataset.bookId;
      const actions = card.querySelector('.book-card-actions');
      if (!id || !actions) continue;
      const defs = await loadDefs(id);
      if (!defs.length) continue;
      let chip = actions.querySelector('[data-ach]');
      if (!chip) {
        chip = document.createElement('button');
        chip.type = 'button'; chip.dataset.ach = '1';
        chip.className = 'btn-ghost book-card-btn ach-chip';
        const title = card.querySelector('.book-card-title')?.textContent;
        chip.addEventListener('click', () => openList(id, title));
        actions.appendChild(chip);
      }
      const have = unlockedFor(id);
      chip.textContent = `🏆 ${defs.filter(a => have[a.id]).length}/${defs.length}`;
    }
  }

  // ── Hooks ───────────────────────────────────────────────────────────────

  const origLoad = loadSection;
  loadSection = function (id, opts) { const r = origLoad.apply(this, arguments); check(); return r; };

  const origAdd = addItemToInventory;
  addItemToInventory = function () { const r = origAdd.apply(this, arguments); check(); return r; };

  const origVictory = combatVictory;
  combatVictory = function () {
    const won = (state.combat?.enemies || []).map(e => e.name || '');
    try { return origVictory.apply(this, arguments); } finally { check({ won }); }
  };

  function init() {
    addGameButton();
    const grid = document.getElementById('book-grid');
    if (grid) new MutationObserver(() => refreshChips()).observe(grid, { childList: true });
    refreshChips();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
