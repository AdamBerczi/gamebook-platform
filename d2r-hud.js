// D2R-style HUD and inventory for game.html.
// Adds the stone orb panel (art from d2r-art.js), a paper-doll inventory window and small combat
// effects on top of game.js without changing it: it wraps a few of game.js's global render
// functions and forwards clicks to the existing (now hidden) buttons.
(function () {
  'use strict';
  const ART = window.D2R_ART;
  if (!ART || typeof renderStats !== 'function') return;

  const $ = id => document.getElementById(id);
  const mobileMQ = matchMedia('(max-width: 720px)');
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ITEM_PATHS = typeof HUD_ITEM_PATHS === 'object' ? HUD_ITEM_PATHS : {};

  let hud, invOverlay, lastFocus = null;
  const prev = { hp: null, enemy: {} };

  // ── Build ────────────────────────────────────────────────────────────────

  function buildHud() {
    const screen = $('screen-game');
    if (!screen) return;
    document.body.classList.add('d2r-on');
    document.body.insertAdjacentHTML('afterbegin', ART.defs);

    hud = document.createElement('div');
    hud.id = 'd2-hud';
    hud.setAttribute('role', 'toolbar');
    hud.setAttribute('aria-label', 'Karakter');
    for (const view of ['d', 'm']) {
      const box = document.createElement('div');
      box.className = `d2-hud-box d2-view-${view}`;
      box.innerHTML = view === 'd' ? ART.desktop : ART.mobile;
      const [vw, vh] = ART.vb[view];
      box.style.aspectRatio = `${vw} / ${vh}`;
      for (const h of ART.hot.filter(h => h.view === view)) box.append(makeHot(h, vw, vh));
      hud.append(box);
    }
    screen.append(hud);
    buildInventory();
  }

  function makeHot(h, vw, vh) {
    const info = h.mode === 'info';
    const el = document.createElement(info ? 'div' : 'button');
    if (!info) el.type = 'button';
    el.className = `d2-hot d2-mode-${h.mode}`;
    el.dataset.hot = h.id;
    el.style.left = (h.x / vw * 100) + '%';
    el.style.top = (h.y / vh * 100) + '%';
    el.style.width = (h.w / vw * 100) + '%';
    el.style.height = (h.h / vh * 100) + '%';
    el.title = h.label;
    el.setAttribute('aria-label', h.label);
    if (info) el.setAttribute('role', 'img');
    else el.addEventListener('click', () => onHot(h.id, el));
    return el;
  }

  function buildInventory() {
    invOverlay = document.createElement('div');
    invOverlay.id = 'd2-inv-overlay';
    invOverlay.hidden = true;
    invOverlay.innerHTML = `
      <section class="d2-inv" role="dialog" aria-modal="true" aria-labelledby="d2-inv-title">
        <header class="d2-inv-head">
          <h2 id="d2-inv-title">Leltár</h2>
          <button type="button" class="d2-close" id="d2-inv-close" aria-label="Bezárás">×</button>
        </header>
        <div class="d2-inv-body">
          <div class="d2-doll">
            <svg class="d2-doll-figure" viewBox="0 0 200 470" aria-hidden="true" focusable="false"><use href="#d2-knight" fill="url(#d2steel)" stroke="#000"/></svg>
            <button type="button" class="d2-eq" data-slot="amulet"><span class="d2-eq-icon"></span><span class="d2-eq-name"></span></button>
            <button type="button" class="d2-eq" data-slot="ring"><span class="d2-eq-icon"></span><span class="d2-eq-name"></span></button>
            <button type="button" class="d2-eq" data-slot="helmet"><span class="d2-eq-icon"></span><span class="d2-eq-name"></span></button>
            <button type="button" class="d2-eq" data-slot="weapon"><span class="d2-eq-icon"></span><span class="d2-eq-name"></span></button>
            <button type="button" class="d2-eq" data-slot="armor"><span class="d2-eq-icon"></span><span class="d2-eq-name"></span></button>
            <button type="button" class="d2-eq" data-slot="shield"><span class="d2-eq-icon"></span><span class="d2-eq-name"></span></button>
          </div>
          <div class="d2-bag">
            <h3>Hátizsák</h3>
            <div class="d2-bag-grid" id="d2-bag-grid"></div>
            <div class="d2-purse"><span>Arany</span><b id="d2-gold">0</b></div>
            <div class="d2-tip" id="d2-tip"></div>
          </div>
        </div>
      </section>`;
    document.body.append(invOverlay);
    // game.js keeps rendering into these two elements by id, wherever they live
    const list = $('inventory-list'), panel = $('hud-item-panel');
    if (list) $('d2-bag-grid').append(list);
    if (panel) $('d2-tip').append(panel);

    $('d2-inv-close').addEventListener('click', closeInventory);
    invOverlay.addEventListener('click', e => { if (e.target === invOverlay) closeInventory(); });
    invOverlay.addEventListener('keydown', e => { if (e.key === 'Escape') closeInventory(); });
    invOverlay.querySelectorAll('.d2-eq').forEach(b => b.addEventListener('click', () => {
      const idx = equippedIndex(b.dataset.slot);
      if (idx >= 0) selectItem(idx);
    }));
  }

  // ── Actions ──────────────────────────────────────────────────────────────

  function clickId(id) { const el = $(id); if (el) el.click(); return !!el; }

  function onHot(id, el) {
    if (id === 'inv') { if (state.party && window.partyInventory) return window.partyInventory.toggle(); return toggleInventory(); }
    if (id === 'spell' || id === 'spell2') return clickId('btn-spellbook');
    if (id === 'new') return clickId('btn-new-game');
    if (id === 'luck') return;
    if (id.startsWith('belt')) {
      const idx = Number(el.dataset.itemIndex);
      if (Number.isInteger(idx)) useBeltItem(idx);
    }
  }

  // Quickbar: one tap drinks the potion / eats the ration through the item's own panel button.
  // If the item cannot be used right now (full life, speed potion outside a fight) the inventory opens on it instead.
  function useBeltItem(idx) {
    // party fights switch the active hero without redrawing the bag: make sure the list belongs to the hero on the belt
    if (typeof renderInventory === 'function') renderInventory();
    const btn = document.querySelector(`#inventory-list button[data-item-index="${idx}"]`);
    if (!btn) return;
    if (btn.getAttribute('aria-expanded') !== 'true') btn.click();
    const use = $('hud-item-panel')?.querySelector('.item-panel-btn:not(:disabled)');
    if (use) { use.click(); return; }
    openInventory(); selectItem(idx);
  }

  function openInventory() {
    if (!invOverlay.hidden) return;
    lastFocus = document.activeElement;
    invOverlay.hidden = false;
    updateInventoryWindow();
    $('d2-inv-close').focus({ preventScroll: true });
  }
  function closeInventory() {
    if (invOverlay.hidden) return;
    invOverlay.hidden = true;
    lastFocus?.focus?.({ preventScroll: true });
  }
  function toggleInventory() { invOverlay.hidden ? openInventory() : closeInventory(); }

  // Item-use shortcuts in party mode call the same existing inventory action panel.
  window.openHeroInventoryItem = idx => { openInventory(); selectItem(idx); };

  function selectItem(idx) {
    const btn = document.querySelector(`#inventory-list button[data-item-index="${idx}"]`);
    if (btn && btn.getAttribute('aria-expanded') !== 'true') btn.click();
    btn?.focus({ preventScroll: true });
  }

  // ── State → HUD ──────────────────────────────────────────────────────────

  const ch = () => (typeof state === 'object' && state && state.character) || null;

  function equippedIndex(slot) {
    const c = ch(); const name = c?.equipped?.[slot];
    return name ? c.inventory.findIndex(i => i.name === name) : -1;
  }

  function itemType(item) {
    const action = typeof getItemAction === 'function' ? getItemAction(item) : null;
    if (['weapon', 'shield', 'armor', 'helmet', 'ring', 'amulet'].includes(item.slot)) return item.slot;
    if (['potion', 'gyorsito'].includes(action?.type)) return 'potion';
    if (action?.type === 'food') return 'food';
    if (['Aranypénz','Ezüstpénz'].includes(item.name)) return 'gold';
    if (/kulcs/i.test(item.name)) return 'key';
    return 'item';
  }

  function iconSvg(type) {
    const d = ITEM_PATHS[type] || ITEM_PATHS.item || '';
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  }

  function setText(id, txt) { const el = $(id); if (el && el.textContent !== txt) el.textContent = txt; }

  function setOrb(key, cur, max) {
    const f = max > 0 && Number.isFinite(cur) ? Math.min(1, Math.max(0, cur / max)) : 0;
    const emptyH = (1 - f) * 140;
    for (const v of ['d', 'm']) {
      $(`d2-${key}-${v}-empty`)?.setAttribute('height', emptyH.toFixed(1));
      $(`d2-${key}-${v}-men`)?.setAttribute('transform', `translate(0,${emptyH.toFixed(1)})`);
      setText(`d2-${key}-${v}-txt`, Number.isFinite(cur) ? `${cur}/${max}` : '');
    }
    hud.querySelectorAll(`[data-hot="${key}"]`).forEach(el => {
      const label = `${key === 'hp' ? 'Életerő' : 'Varázserő'}: ${Number.isFinite(cur) ? cur : '—'} / ${Number.isFinite(max) ? max : '—'}`;
      el.title = label; el.setAttribute('aria-label', label);
    });
  }

  function inCombat() {
    if (!$('combat-block') || typeof state !== 'object' || !state.combat) return false;
    const alive = state.combat.enemies?.some(e => e.currentHp > 0);
    return alive && (state.character.current?.eletero ?? 0) > 0;
  }

  function update() {
    const c = ch();
    if (!hud || !c) return;
    const cur = c.current || {}, max = c.max || {};
    const hp = Number(cur.eletero), mp = Number(cur['varazserő']);
    setOrb('hp', hp, Number(max.eletero));
    setOrb('mp', mp, Number(max['varazserő']));

    // hit flash on the life orb
    if (prev.hp !== null && Number.isFinite(hp) && hp < prev.hp) pulse('d2-hurt');
    prev.hp = Number.isFinite(hp) ? hp : prev.hp;

    const v = k => cur[k] ?? '—';
    const stats = `TÁM ${v('tamadasi_kepesseg')} · VÉD ${v('vedettsegi_szint')} · SZER ${v('szerencse')}`;
    setText('d2-stats-d', stats);
    const race = typeof rules === 'object' && rules?.races?.[c.race]?.label;
    setText('d2-stats-m', (race ? race + ' · ' : '') + stats);
    const sec = typeof state === 'object' ? state.currentSection : null;
    const title = (typeof bookMeta === 'object' && bookMeta?.title) || '';
    setText('d2-title-d', title ? `${title}${sec ? ' · ' + sec + '.' : ''}` : '');
    hud.querySelectorAll('[data-hot="luck"]').forEach(el => { el.title = `Szerencse: ${v('szerencse')}`; });

    // progress: share of the book's sections visited
    const total = (typeof sections === 'object' && sections?.sections) ? Object.keys(sections.sections).length : 0;
    const seen = new Set(state.history || []).size;
    const prog = $('d2-prog');
    if (prog && total) {
      prog.setAttribute('width', (Number(prog.dataset.max) * Math.min(1, seen / total)).toFixed(1));
      hud.querySelectorAll('[data-hot="prog"]').forEach(el => {
        el.title = `Felfedezett szakaszok: ${seen} / ${total}`; el.setAttribute('aria-label', el.title);
      });
    }

    // combat mode
    const combat = inCombat();
    hud.classList.toggle('d2-cb', combat);

    updateBelt();
    if (!invOverlay.hidden) updateInventoryWindow();
  }

  function updateBelt() {
    const c = ch();
    const potions = [];   // quickbar: potions and rations, in inventory order
    (c.inventory || []).forEach((item, idx) => { if (['potion', 'food'].includes(itemType(item))) potions.push({ item, idx }); });
    for (const view of ['d', 'm']) {
      for (let i = 0; i < 4; i++) {
        const el = hud.querySelector(`.d2-view-${view} [data-hot="belt${i}"]`);
        if (!el) continue;
        const p = potions[i];
        const key = p ? `${p.idx}:${p.item.name}:${p.item.qty}` : '';
        if (el.dataset.key === key) continue;
        el.dataset.key = key;
        if (!p) {
          el.innerHTML = ''; delete el.dataset.itemIndex; el.classList.add('d2-empty');
          el.title = `Gyorssáv ${i + 1}`; el.setAttribute('aria-label', `Gyorssáv ${i + 1}: üres`);
          continue;
        }
        el.classList.remove('d2-empty');
        el.dataset.itemIndex = p.idx;
        const ration = itemType(p.item) === 'food';
        const blue = /gyorsító|varázs/i.test(p.item.name);
        el.innerHTML = (ration
          ? `<svg class="d2-potion d2-ration" viewBox="0 0 24 24" aria-hidden="true"><path d="${ITEM_PATHS.food || ''}"/></svg>`
          : `<svg class="d2-potion ${blue ? 'is-blue' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 3h5v2h-1v4.2l4.6 6.6A3.4 3.4 0 0 1 15.3 21H8.7a3.4 3.4 0 0 1-2.8-5.2L10.5 9.2V5h-1z"/><path class="liq" d="M7 15.5h10l.9 1.3A2.3 2.3 0 0 1 15.9 20H8.1a2.3 2.3 0 0 1-2-3.2z"/></svg>`)
          + (p.item.qty > 1 ? `<span class="d2-qty">${p.item.qty}</span>` : '');
        const label = p.item.name + (p.item.qty > 1 ? ` ×${p.item.qty}` : '');
        el.title = label; el.setAttribute('aria-label', `Gyorssáv ${i + 1}: ${label}`);
      }
    }
  }

  function updateInventoryWindow() {
    const c = ch();
    if (!c) return;
    invOverlay.querySelectorAll('.d2-eq').forEach(b => {
      const slot = b.dataset.slot;
      const idx = equippedIndex(slot);
      const item = idx >= 0 ? c.inventory[idx] : null;
      const label = { weapon: 'Fegyver', armor: 'Páncél', shield: 'Pajzs', helmet: 'Sisak', ring: 'Gyűrű', amulet: 'Amulett' }[slot];
      const key = item ? item.name : '';
      if (b.dataset.key === key) return;
      b.dataset.key = key;
      b.classList.toggle('is-empty', !item);
      b.querySelector('.d2-eq-icon').innerHTML = iconSvg(slot);
      b.querySelector('.d2-eq-name').textContent = item ? item.name : label;
      b.title = item ? `${label}: ${item.name}${item.damage ? ' (' + item.damage + ')' : ''}` : `${label}: üres`;
      b.setAttribute('aria-label', b.title);
      b.disabled = !item;
    });
    const gold = (c.inventory || []).filter(i => /arany|pénz/i.test(i.name)).reduce((s, i) => s + (Number(i.qty) || 0), 0);
    setText('d2-gold', String(gold));
  }

  function pulse(cls) {
    hud.classList.remove(cls);
    void hud.offsetWidth;
    hud.classList.add(cls);
    setTimeout(() => hud.classList.remove(cls), 600);
  }

  // ── Combat effects: shake and floating numbers when a bar drops ─────────

  function floatDamage(target, amount) {
    if (!target || !(amount > 0)) return;
    target.classList.remove('d2-shake');
    void target.offsetWidth;
    target.classList.add('d2-shake');
    const n = document.createElement('span');
    n.className = 'd2-float';
    n.textContent = `−${amount}`;
    target.append(n);
    setTimeout(() => { n.remove(); target.classList.remove('d2-shake'); }, 1100);
  }

  function wrap(name, after) {
    const orig = window[name];
    if (typeof orig !== 'function') return;
    window[name] = function (...args) {
      const res = orig.apply(this, args);
      try { after(...args); } catch (e) { console.error('[d2r]', e); }
      return res;
    };
  }

  // ── Hook into game.js ────────────────────────────────────────────────────

  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; update(); });
  }

  function init() {
    buildHud();
    wrap('renderStats', schedule);
    wrap('renderInventory', schedule);
    wrap('renderSection', () => { prev.enemy = {}; schedule(); });
    wrap('updatePlayerHpBar', () => {
      const hp = state.character.current.eletero;
      const box = document.querySelector('#combat-block .player-side');
      if (box && box.dataset.hp !== undefined && hp < Number(box.dataset.hp)) floatDamage(box, Number(box.dataset.hp) - hp);
      if (box) box.dataset.hp = hp;
      schedule();
    });
    wrap('updateEnemyHpBar', idx => {
      const e = state.combat?.enemies?.[idx];
      if (!e) return;
      const before = prev.enemy[idx] ?? e.eletero;
      const now = Math.max(0, e.currentHp);
      if (now < before) floatDamage($(`combatant-enemy-${idx}`), before - now);
      prev.enemy[idx] = now;
    });
    wrap('renderCombatBlock', () => {
      prev.enemy = {};
      const box = document.querySelector('#combat-block .player-side');
      if (box) box.dataset.hp = state.character.current.eletero;
      schedule();
    });
    // Combat buttons are swapped in and out by innerHTML: keep the HUD's mode in step
    const choices = $('choices');
    if (choices) new MutationObserver(schedule).observe(choices, { childList: true, subtree: true });
    mobileMQ.addEventListener('change', schedule);
    schedule();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
