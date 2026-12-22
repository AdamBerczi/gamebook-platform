// Two-player party mode (the DM plays the book to two kids, each with their own hero).
// Loaded after game.js. game.js keeps one active hero in `state.character`; this file swaps it between the two heroes
// (state.party.heroes) and wraps the global functions it has to change, the way d2r-hud.js does.
//
// Rules of the mode:
//  - each kid creates their own hero (name, race; the stats are rolled by the computer); both get the starting kit
//  - inventories are separate, but quest items count for the whole party (a locked choice opens if either hero has the item)
//  - found items go to the hero whose tab is selected (the hero bar on top); stat changes (damage, healing, rest) hit both
//  - in a fight the heroes act one after the other; the kids throw only their attack roll with real dice (dice pad),
//    initiative, defence, damage and the foes' dice are rolled by the computer. Each foe attack picks one living hero.
//  - a hero at 0 life sits out the rest of the fight and wakes up with 1 life after it; the party loses when both are down
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const heroName = h => h?.name || 'Hős';
  const alive = h => (h?.current?.eletero ?? 0) > 0;
  const inFight = () => !!state.combat && state.combat.phase !== 'ended';
  const EMPTY_SLOTS = () => ({ weapon: null, shield: null, armor: null, helmet: null, ring: null, amulet: null });

  function withHero(h, fn) {
    const prev = state.character;
    state.character = h;
    try { return fn(); } finally { state.character = prev; }
  }

  // ── start: two hero creations ─────────────────────────────────────────────

  const origLoadBook = loadBook;
  loadBook = async function (book, slot = null, dm = false) {
    if (trade) closeTrade();
    state.party = null;
    const wanted = typeof dm === 'string' && /^party/.test(dm) ? Math.min(3, Math.max(1, parseInt(dm.split(':')[1]) || 2)) : 0;   // 'party:N' = N heroes
    state.partySetup = (wanted && !slot) ? { heroes: [], count: wanted } : null;
    document.body.classList.toggle('party-mode', !!state.partySetup);
    const r = await origLoadBook(book, slot, wanted ? true : dm);
    if (state.partySetup && $('screen-create').classList.contains('active')) injectCreateHead();
    return r;
  };

  function injectCreateHead() {
    $('party-create-head')?.remove();
    const head = document.createElement('section');
    head.id = 'party-create-head';
    head.className = 'create-section party-create-head';
    const total = state.partySetup?.count || 2;
    head.innerHTML = `<h2 id="party-create-title">1. gyerek hőse${total > 1 ? ` (${total}-ből)` : ''}</h2>
      <label class="party-name-label">A hős neve
        <input id="party-name" type="text" maxlength="20" placeholder="pl. Panni" autocomplete="off"></label>
      <p class="party-create-note">A tulajdonságokat a gép dobja. Válassz fajt${total > 1 ? ', utána jön a következő gyerek' : ''}.</p>`;
    document.querySelector('.create-wrapper').insertBefore(head, document.querySelector('.create-races'));
    $('btn-start').textContent = total > 1 ? '1. hős kész →' : 'Kaland kezdése';
  }

  const origStartGame = startGame;
  startGame = function () {
    const setup = state.partySetup;
    if (!setup) return origStartGame();
    const m = getModifiedStats();
    const n = setup.heroes.length + 1;
    const name = ($('party-name')?.value || '').trim() || `${n}. hős`;
    setup.heroes.push({
      name, base: { ...m }, current: { ...m }, max: { ...m },
      race: state.selectedRace, inventory: [], equipped: EMPTY_SLOTS(),
    });
    if (setup.heroes.length < setup.count) {
      const next = setup.heroes.length + 1;
      state.selectedRace = Object.keys(rules.races)[0];
      $('party-name').value = '';
      $('party-create-title').textContent = `${next}. gyerek hőse (${setup.count}-ből)`;
      $('btn-start').textContent = next < setup.count ? `${next}. hős kész →` : 'Kaland kezdése';
      runDice(rollStatsG(), () => { buildRaceGrid(); renderStatRolls(); $('screen-create').scrollTo?.({ top: 0 }); document.querySelector('.create-scroll')?.scrollTo({ top: 0 }); });
      return;
    }
    state.party = { heroes: setup.heroes, active: 0 };
    state.character = state.party.heroes[0];
    state.partySetup = null;
    state.currentSection = 1;
    state.history = [];
    state.combat = null;
    state.flags = {};
    $('party-create-head')?.remove();
    $('btn-start').textContent = 'Kaland kezdése';
    $('sidebar-book-title').textContent = bookMeta?.title ?? '—';
    $('mobile-book-title').textContent = bookMeta?.title ?? '—';
    buildGameSidebar();
    showScreen('game');
    showPrologue();
  };

  // ── hero bar ──────────────────────────────────────────────────────────────

  function setActiveHero(i) {
    if (!state.party || inFight()) return;
    state.party.active = i;
    state.character = state.party.heroes[i];
    buildGameSidebar();
    renderPartyBar();
  }

  function renderPartyBar() {
    let bar = $('party-bar');
    if (!state.party) { bar?.remove(); return; }
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'party-bar';
      bar.className = 'party-bar';
      $('main').prepend(bar);
      bar.addEventListener('click', e => {
        if (e.target.closest('#party-trade-btn')) { openTrade(); return; }
        if (e.target.closest('#party-pace-btn')) {
          (window.familyStorage || localStorage).setItem('hk_party_pace', (window.familyStorage || localStorage).getItem('hk_party_pace') === 'fast' ? 'slow' : 'fast');
          renderPartyBar(); return;
        }
        const b = e.target.closest('[data-hero]');
        if (b) setActiveHero(Number(b.dataset.hero));
      });
    }
    const fight = inFight();
    bar.classList.toggle('locked', fight);
    bar.style.setProperty('--n', state.party.heroes.length);
    bar.innerHTML = state.party.heroes.map((h, i) => {
      const hp = Math.max(0, h.current.eletero), max = h.max.eletero || 1;
      const act = fight ? state.party.active === i && state.combat.phase === 'player' : state.party.active === i;
      return `<button type="button" class="party-card${act ? ' active' : ''}${alive(h) ? '' : ' down'}" data-hero="${i}" ${fight ? 'tabindex="-1"' : ''}>
        <span class="party-card-name">${esc(heroName(h))}</span>
        <span class="party-card-race">${esc(rules.races[h.race]?.label || '')}</span>
        <span class="party-card-bar"><span style="width:${Math.max(0, Math.min(100, hp / max * 100))}%"></span></span>
        <span class="party-card-vals">♥ ${hp}/${max} &nbsp; ✦ ${h.current['varazserő'] ?? 0}</span>
      </button>`;
    }).join('');
    bar.insertAdjacentHTML('beforeend', `<div class="party-tools">
      <button type="button" class="party-tool" id="party-trade-btn">⇄ Leltár${state.party.heroes.length > 1 ? " (mindenki)" : ""}</button>
      <button type="button" class="party-tool" id="party-pace-btn" title="A harc tempója">⏱ ${(window.familyStorage || localStorage).getItem('hk_party_pace') === 'fast' ? 'gyors harc' : 'lassú harc'}</button>
    </div>`);
    const badge = $('race-badge');
    if (badge) badge.textContent = `${heroName(state.character)} · ${rules.races[state.character.race]?.label ?? '—'}`;
  }

  const origRenderStats = renderStats;
  renderStats = function () { origRenderStats(); renderPartyBar(); };
  const origBuildSidebar = buildGameSidebar;
  buildGameSidebar = function () { origBuildSidebar(); renderPartyBar(); };


  // ── two inventory screens side by side: the grid inventory (paper doll + backpack grid) once per hero;
  //    drag an item from one hero to the other, or tap it and use the buttons ───────────────────────────

  const SLOT_ORDER = ['helmet', 'amulet', 'weapon', 'armor', 'shield', 'ring'];
  const SLOT_LABEL = { weapon: 'Fegyver', shield: 'Pajzs', armor: 'Páncél', helmet: 'Sisak', ring: 'Gyűrű', amulet: 'Amulett' };
  const STAT_NAME = { eletero: 'Életerő', tamadasi_kepesseg: 'Támadás', vedettsegi_szint: 'Védettség', szerencse: 'Szerencse', 'varazserő': 'Varázserő' };
  const COLS = 10;
  const isCoin = it => it.name === 'Aranypénz' || it.name === 'Ezüstpénz';
  const coinCount = (h, name) => h.inventory.filter(it => it.name === name).reduce((sum, it) => sum + (Number(it.qty) || 0), 0);
  const keyOf = it => (window.giArtKey ? window.giArtKey(it) : 'item');
  const sizeOfItem = it => (window.giSizeOf ? window.giSizeOf(keyOf(it)) : [1, 1]);
  const artOf = it => (typeof ART === 'object' ? (ART[keyOf(it)] || ART.item || '') : '');
  const isMagicItem = it => !!(it.stat_bonus || it.damage_bonus || it.damage_reduction || it.magic || it.hit_drain_enemy_tk || it.spell_halve || it.spell_negate_once);
  const equippedIn = (h, it) => !!it.slot && h.equipped?.[it.slot] === it.name;
  let trade = null;   // { sel: {hero, name} | null, ghost }

  // moves `qty` of an item from one hero to the other (unequips it first); returns the receiving hero's item or null
  function transfer(fromIdx, toIdx, name, qty = 1) {
    const heroes = state.party.heroes, from = heroes[fromIdx], to = heroes[toIdx];
    const it = from.inventory.find(i => i.name === name);
    if (!it || fromIdx === toIdx) return null;
    qty = Math.max(1, Math.min(qty, it.qty ?? 1));
    const def = { ...it, item: it.name, quantity: qty };
    if (qty >= (it.qty ?? 1)) {
      withHero(from, () => {
        if (equippedIn(from, it)) unequipItem(it.slot);
        if (!it.slot) revertItemStatBonus(it);
        from.inventory.splice(from.inventory.indexOf(it), 1);
      });
      if (from.layout) delete from.layout[name];
    } else it.qty -= qty;
    withHero(to, () => addItemToInventory(def));
    return to.inventory.find(i => i.name === name) || null;
  }

  // bag layout of one hero: saved positions first, the rest into the first free place
  function bagLayout(h, skip) {
    h.layout = h.layout || {};
    const occ = new Set(), placed = [];
    const fits = (x, y, w, hh) => { if (x < 0 || y < 0 || x + w > COLS) return false; for (let j = y; j < y + hh; j++) for (let i = x; i < x + w; i++) if (occ.has(j * COLS + i)) return false; return true; };
    const take = (x, y, w, hh) => { for (let j = y; j < y + hh; j++) for (let i = x; i < x + w; i++) occ.add(j * COLS + i); };
    const items = h.inventory.filter(i => !isCoin(i) && !equippedIn(h, i) && i.name !== skip);
    const todo = [];
    for (const it of items) {
      const [w, hh] = sizeOfItem(it), pos = h.layout[it.name];
      if (pos && fits(pos[0], pos[1], w, hh)) { take(pos[0], pos[1], w, hh); placed.push({ it, x: pos[0], y: pos[1], w, h: hh }); } else todo.push({ it, w, h: hh });
    }
    for (const t of todo) {
      let done = false;
      for (let y = 0; !done; y++) for (let x = 0; x < COLS && !done; x++) if (fits(x, y, t.w, t.h)) { take(x, y, t.w, t.h); h.layout[t.it.name] = [x, y]; placed.push({ ...t, x, y }); done = true; }
    }
    return { placed, fits, rows: Math.max(6, ...placed.map(p => p.y + p.h)) };
  }

  function openTrade() {
    if (!state.party || $('party-trade')) return;
    trade = { sel: null, focus: document.activeElement };
    const ov = document.createElement('div');
    ov.id = 'party-trade'; ov.className = 'party-trade';
    document.body.appendChild(ov);
    ov.addEventListener('pointerdown', onTradePointerDown);
    ov.addEventListener('click', onTradeClick);
    ov.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); closeTrade(); } });
    renderTrade();
    ov.querySelector('[data-act=close]')?.focus({ preventScroll: true });
  }
  function closeTrade() {
    const focus = trade?.focus;
    $('party-trade')?.remove(); trade = null;
    focus?.focus?.({ preventScroll: true });
    state.party?.heroes && renderStats();
    renderInventory();
  }

  window.partyInventory = { toggle: () => trade ? closeTrade() : openTrade() };

  function itemEl(h, hi, it) {
    const [w, hh] = sizeOfItem(it);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'gi-item' + (isMagicItem(it) ? ' is-magic' : '') + (trade.sel && trade.sel.hero === hi && trade.sel.name === it.name ? ' is-sel' : '');
    b.dataset.hero = hi; b.dataset.name = it.name;
    b.title = it.name + (it.note ? ' — ' + it.note : '');
    b.setAttribute('aria-label', it.name + (it.qty > 1 ? ` ×${it.qty}` : '') + (equippedIn(h, it) ? ', felszerelve' : ''));
    b.innerHTML = artOf(it);
    // Same raster atlas/classifier and SVG fallback as the solo inventory.
    if (typeof giRaster === 'function') giRaster(giPicture(it, keyOf(it)), b.querySelector('svg'));
    if (it.qty > 1) { const q = document.createElement('span'); q.className = 'gi-q'; q.textContent = it.qty; b.append(q); }
    return b;
  }

  function renderTrade() {
    const ov = $('party-trade');
    if (!ov || !state.party) return;
    const heroes = state.party.heroes;
    const col = (h, hi) => {
      const { placed, rows } = bagLayout(h);
      const gold = coinCount(h, 'Aranypénz'), silver = coinCount(h, 'Ezüstpénz');
      const c = h.current, m = h.max;
      return `<div class="gi-panel gi-main pt-col" data-hero="${hi}" style="--gi-rows:${rows}">
        <div class="gi-name">${esc(heroName(h))}<small>${esc(rules.races[h.race]?.label || '')}</small></div>
        <div class="pt-vitals"><span>Életerő <b>${Math.max(0, c.eletero)}</b> / ${m.eletero}</span><span>Varázserő <b>${c['varazserő'] ?? 0}</b> / ${m['varazserő'] ?? 0}</span>
          <span>Támadás <b>${c.tamadasi_kepesseg}</b></span><span>Védettség <b>${c.vedettsegi_szint}</b></span><span>Szerencse <b>${c.szerencse}</b></span></div>
        <div class="gi-doll" data-hero="${hi}">
          <svg class="gi-fig" viewBox="0 0 200 330" aria-hidden="true"><g fill="#2a2c30" stroke="#000" stroke-width="2"><ellipse cx="100" cy="42" rx="22" ry="28"/><path d="M55 80q45-22 90 0l10 80-20 6-8 60h-54l-8-60-20-6z"/><path d="M62 230h34l-4 90H58zM104 230h34l4 90h-34z"/></g></svg>
          ${SLOT_ORDER.map(s => `<div class="gi-slot" data-slot="${s}" data-hero="${hi}"><em>${SLOT_LABEL[s]}</em></div>`).join('')}
        </div>
        <h3>Hátizsák</h3>
        <div class="gi-bag" data-hero="${hi}">${Array.from({ length: rows * COLS }, (_, n) => `<div class="gi-cell" data-hero="${hi}" data-x="${n % COLS}" data-y="${Math.floor(n / COLS)}"></div>`).join('')}</div>
        <div class="pt-gold"><span>Arany <b>${gold}</b></span>
          ${heroes.map((o, oi) => oi === hi ? '' : `<button type="button" class="pt-gbtn" data-coin="Aranypénz" data-hero="${hi}" data-to="${oi}" ${gold < 1 ? 'disabled' : ''}>${Math.min(gold,10)} arany → ${esc(heroName(o))}</button>`).join('')}
          <span>Ezüst <b>${silver}</b></span>${heroes.map((o, oi) => oi === hi ? '' : `<button type="button" class="pt-gbtn" data-coin="Ezüstpénz" data-hero="${hi}" data-to="${oi}" ${silver < 1 ? 'disabled' : ''}>${Math.min(silver,10)} ezüst → ${esc(heroName(o))}</button>`).join('')}</div>
      </div>`;
    };
    let bar = `<span class="pt-hint">${heroes.length > 1 ? 'Húzd a tárgyat egy másik hős tárhelyére (hátizsák vagy felszerelés), vagy koppints rá.' : 'Koppints egy tárgyra, vagy húzd a helyére.'}</span>`;
    if (trade.sel) {
      const h = heroes[trade.sel.hero], it = h.inventory.find(i => i.name === trade.sel.name);
      if (it) {
        const facts = [it.damage && `Sebzés ${it.damage}`, it.damage_reduction && `Sebzés-csökkentés ${it.damage_reduction}`, it.damage_bonus && `Sebzés +${it.damage_bonus}`,
          ...Object.entries(it.stat_bonus || {}).map(([k, v]) => `${v > 0 ? '+' : ''}${v} ${STAT_NAME[k] || k}`)].filter(Boolean);
        bar = `<b>${esc(it.name)}</b>${it.qty > 1 ? ` ×${it.qty}` : ''} <span class="pt-note">${esc([it.note, ...facts].filter(Boolean).join(' · '))}</span>
          ${it.slot ? `<button type="button" class="btn-secondary" data-act="equip">${equippedIn(h, it) ? 'Levesz' : 'Felszerel'}</button>` : ''}
          ${!it.slot && getItemAction(it) && (!inFight() || state.character === h) ? '<button type="button" class="btn-secondary" data-act="use">Használat</button>' : ''}
          ${heroes.map((o, oi) => oi === trade.sel.hero ? '' : `<button type="button" class="btn-primary" data-act="give" data-to="${oi}">${it.qty > 1 ? '1 db ' : ''}→ ${esc(heroName(o))}</button>
            ${it.qty > 1 ? `<button type="button" class="btn-secondary" data-act="giveall" data-to="${oi}">mind → ${esc(heroName(o))}</button>` : ''}`).join('')}`;
      }
    }
    ov.innerHTML = `<section class="d2-inv party-inv" role="dialog" aria-modal="true" aria-label="A hősök leltára">
      <header class="d2-inv-head"><h2>Leltár — ${esc(heroes.length > 1 ? heroes.slice(0, -1).map(heroName).join(', ') + ' és ' + heroName(heroes[heroes.length - 1]) : heroName(heroes[0]))}</h2><button type="button" class="d2-close" data-act="close" aria-label="Bezárás">×</button></header>
      <div class="pt-cols" style="--n:${heroes.length}">${heroes.map((h, i) => col(h, i)).join('')}</div>
      <div class="pt-bar">${bar}</div></section>`;
    // items into the grid / slots
    heroes.forEach((h, hi) => {
      const root = ov.querySelector(`.pt-col[data-hero="${hi}"]`);
      const { placed } = bagLayout(h);
      const bag = root.querySelector('.gi-bag');
      if (typeof giRaster === 'function') giRaster('figure', root.querySelector('.gi-fig'), 'gi-fig gi-figure-raster');
      for (const p of placed) { const el = itemEl(h, hi, p.it); el.style.cssText = `--x:${p.x};--y:${p.y};--w:${p.w};--h:${p.h}`; bag.append(el); }
      root.querySelectorAll('.gi-slot').forEach(sl => {
        const name = h.equipped?.[sl.dataset.slot], it = name && h.inventory.find(i => i.name === name);
        if (it) { sl.replaceChildren(itemEl(h, hi, it)); sl.classList.add('has'); }
      });
    });
  }

  function onTradeClick(e) {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'close') return closeTrade();
    if (e.target === $('party-trade')) return closeTrade();
    const heroes = state.party.heroes;
    if (act && trade.sel) {
      const from = trade.sel.hero, h = heroes[from], it = h.inventory.find(i => i.name === trade.sel.name);
      if (!it) { trade.sel = null; return renderTrade(); }
      if (act === 'use') {
        if (inFight() && state.character !== h) return;
        if (state.character !== h) setActiveHero(from);
        const idx = h.inventory.indexOf(it);
        closeTrade();
        window.openHeroInventoryItem?.(idx);
        return;
      }
      if (act === 'equip') withHero(h, () => equippedIn(h, it) ? unequipItem(it.slot) : equipItem(it));
      else { const name = it.name, all = act === 'giveall', to = Number(e.target.closest('[data-to]')?.dataset.to); transfer(from, to, name, all ? it.qty : 1); if (!h.inventory.some(i => i.name === name)) trade.sel = null; }
      renderStats(); return renderTrade();
    }
    const g = e.target.closest('[data-coin]');
    if (g) { transfer(Number(g.dataset.hero), Number(g.dataset.to), g.dataset.coin, 10); return renderTrade(); }
    if (trade.skipClick) { trade.skipClick = false; return; }
    const t = e.target.closest('.gi-item');
    if (t) { const same = trade.sel && trade.sel.hero === +t.dataset.hero && trade.sel.name === t.dataset.name; trade.sel = same ? null : { hero: +t.dataset.hero, name: t.dataset.name }; renderTrade(); }
  }

  // drag: the item follows the pointer; targets are a slot or a backpack cell of either hero
  function onTradePointerDown(e) {
    const t = e.target.closest('.gi-item');
    if (!t || e.button > 0) return;
    const hi = +t.dataset.hero, name = t.dataset.name;
    const sx = e.clientX, sy = e.clientY, r = t.getBoundingClientRect();
    let ghost = null, grab = { x: 0, y: 0 }, hl = null;
    const heroes = state.party.heroes, h = heroes[hi], it = h.inventory.find(i => i.name === name);
    if (!it) return;
    const [iw, ih] = sizeOfItem(it);
    const cellUnder = (px, py) => document.elementsFromPoint(px, py).find(n => n.classList?.contains('gi-cell'));
    const c0 = cellUnder(sx, sy), pos0 = h.layout?.[name];
    if (c0 && pos0 && +c0.dataset.hero === hi) grab = { x: +c0.dataset.x - pos0[0], y: +c0.dataset.y - pos0[1] };
    const target = (px, py) => {
      const els = document.elementsFromPoint(px, py);
      const slot = els.find(n => n.classList?.contains('gi-slot'));
      if (slot) return { hero: +slot.dataset.hero, slot: slot.dataset.slot, el: slot, ok: it.slot === slot.dataset.slot };
      const cell = els.find(n => n.classList?.contains('gi-cell'));
      if (!cell) return null;
      const to = +cell.dataset.hero, x = +cell.dataset.x - grab.x, y = +cell.dataset.y - grab.y;
      const lay = bagLayout(heroes[to], to === hi ? name : null);
      return { hero: to, x, y, ok: lay.fits(x, y, iw, ih) && y + ih <= lay.rows, bag: cell.parentElement };
    };
    const clearHl = () => { hl?.remove(); hl = null; document.querySelectorAll('.gi-slot.is-ok,.gi-slot.is-bad').forEach(s => s.classList.remove('is-ok', 'is-bad')); };
    const move = ev => {
      if (!ghost) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 8) return;
        ghost = t.cloneNode(true); ghost.className = 'gi-item gi-ghost'; ghost.style.cssText = `width:${r.width}px;height:${r.height}px;left:0;top:0;z-index:3000`;
        document.body.appendChild(ghost); t.classList.add('is-drag');
      }
      ghost.style.transform = `translate(${ev.clientX - (sx - r.left)}px,${ev.clientY - (sy - r.top)}px)`;
      clearHl();
      const tg = target(ev.clientX, ev.clientY);
      if (!tg) return;
      if (tg.el) { tg.el.classList.add(tg.ok ? 'is-ok' : 'is-bad'); return; }
      hl = document.createElement('div'); hl.className = 'gi-hl ' + (tg.ok ? 'is-ok' : 'is-bad');
      hl.style.cssText = `--x:${Math.max(0, tg.x)};--y:${Math.max(0, tg.y)};--w:${iw};--h:${ih}`;
      tg.bag.append(hl);
    };
    const up = ev => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      clearHl();
      if (!ghost) return;                        // a tap: the click handler selects the item
      ghost.remove();
      if (trade) trade.skipClick = true;
      setTimeout(() => { if (trade) trade.skipClick = false; }, 50);
      const tg = ev.type === 'pointerup' ? target(ev.clientX, ev.clientY) : null;
      if (tg && tg.ok) {
        const to = tg.hero;
        if (to === hi) {
          if (tg.slot) { if (!equippedIn(h, it)) withHero(h, () => equipItem(it)); }
          else { if (equippedIn(h, it)) withHero(h, () => unequipItem(it.slot)); h.layout = h.layout || {}; h.layout[name] = [tg.x, tg.y]; }
        } else {
          const got = transfer(hi, to, name, 1);
          const dest = heroes[to];
          if (got) {
            dest.layout = dest.layout || {};
            if (tg.slot) { if (!equippedIn(dest, got) && got.slot === tg.slot) withHero(dest, () => equipItem(got)); }
            else { if (equippedIn(dest, got)) withHero(dest, () => unequipItem(got.slot)); dest.layout[name] = [tg.x, tg.y]; }
          }
          if (!h.inventory.some(i => i.name === name) && trade.sel?.name === name) trade.sel = null;
        }
      }
      renderStats(); renderTrade();
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  }

  // ── events, items, section entry ──────────────────────────────────────────

  function faintCheck() {
    if (!state.party || partyAllDown()) return;
    for (const h of state.party.heroes) if (!alive(h)) {
      h.current.eletero = 1;
      showItemToast(`${heroName(h)} elájult, de magához tért (1 életerő)`, false);
    }
    renderStats();
    if (state.combat) updatePartyHeroes();
  }

  const origApplyEvents = applyEvents;
  applyEvents = function (data, timing) {
    if (!state.party) return origApplyEvents(data, timing);
    const evs = data.events || [];
    const isStat = ev => ev.kind === 'STAT_CHANGE' || ev.kind === 'REST';
    const active = state.character;
    diceAuto++;
    try {
      for (const h of state.party.heroes) withHero(h, () => origApplyEvents({ ...data, events: evs.filter(isStat) }, timing));
      state.character = active;
      origApplyEvents({ ...data, events: evs.filter(e => !isStat(e)) }, timing);
    } finally { diceAuto--; }
  };

  const origLoadSection = loadSection;
  loadSection = function (id, opts = {}) {
    if (!state.party) return origLoadSection(id, opts);
    const kitForOthers = id === (rules.start_section || 1) && !opts.restore && !state.history.includes(id) && rules.starting_equipment?.length;
    diceAuto++;
    try { origLoadSection(id, opts); } finally { diceAuto--; }
    if (kitForOthers) {
      for (const h of state.party.heroes) if (h !== state.character)
        withHero(h, () => { for (const eq of rules.starting_equipment) addItemToInventory(eq); });
      renderInventory(); renderStats();
    }
    faintCheck();
  };

  // items are lost from whichever hero holds them (quest items are shared)
  const holder = name => state.party.heroes.find(h => h.inventory.some(i => i.name === name)) || state.character;
  const origRemove = removeItemByName;
  removeItemByName = function (name) { return state.party ? withHero(holder(name), () => origRemove(name)) : origRemove(name); };
  const origConsume = consumeItemQuantity;
  consumeItemQuantity = function (name, qty) { return state.party ? withHero(holder(name), () => origConsume(name, qty)) : origConsume(name, qty); };

  // ── combat ────────────────────────────────────────────────────────────────

  // pace of a party fight: the beats in game.js are written for the slow setting; 'fast' halves them
  const paceKey = 'hk_party_pace';
  window.partyBeat = ms => Math.round(ms * ((window.familyStorage || localStorage).getItem(paceKey) === 'fast' ? 0.5 : 1));
  window.partyAnnounce = (html, cls) => banner(html, cls);

  function banner(html, cls = '') {
    const el = $('party-turn');
    if (!el) return;
    el.className = 'party-turn ' + cls;
    el.innerHTML = html;
  }

  function livingHeroes() { return state.party.heroes.map((h, i) => i).filter(i => alive(state.party.heroes[i])); }

  window.heroFell = function () {
    if (!state.party) { combatDeath(); return true; }
    const h = state.character;
    addCombatLog(`${heroName(h)} elesett, kiesik a harcból!`);
    updatePlayerHpBar();
    if (partyAllDown()) { combatDeath(); return true; }
    return false;
  };

  // each foe attack goes against one hero: the DM picks (buttons), or lets the computer decide (a d6: odd first, even second)
  window.partyPickTarget = function (enemy) {
    const heroes = state.party.heroes, live = livingHeroes();
    const combat = state.combat;
    const set = idx => {
      state.party.active = idx;
      state.character = heroes[idx];
      banner(`👹 ${esc(enemy?.name || 'Az ellenfél')} <b>${esc(heroName(heroes[idx]))}</b> ellen támad!`, 'enemy');
      renderStats();
    };
    if (!live.length) return Promise.resolve();
    if (live.length === 1) { set(live[0]); return Promise.resolve(); }
    return new Promise(resolve => {
      const actions = $('combat-actions');
      let done = false;
      const finish = idx => {
        if (done) return; done = true;
        actions.onclick = null;
        actions.replaceChildren();
        if (idx === null) {
          idx = live[(runDiceSync(d6G()) - 1) % live.length];
          addCombatLog(`A gép döntött: ${heroName(heroes[idx])} lesz a célpont.`);
        } else addCombatLog(`${enemy?.name || 'Az ellenfél'} célpontja: ${heroName(heroes[idx])}.`);
        set(idx);
        resolve();
      };
      const decided = jrNext('pick');   // chosen before the tab closed: not asked again
      if (decided) { finish(decided.v); return; }
      banner(`👹 ${esc(enemy?.name || 'Az ellenfél')} támad — kit támad?`, 'enemy');
      actions.innerHTML = `<div class="target-label">Kit támad: ${esc(enemy?.name || 'az ellenfél')}?</div>
        ${live.map(i => `<button type="button" class="btn-roll target-btn" data-hero="${i}">${esc(heroName(heroes[i]))} (${Math.max(0, heroes[i].current.eletero)} ÉL)</button>`).join('')}
        <button type="button" class="btn-roll btn-cpu" data-cpu="1">🎲 Gép dönt</button>`;
      actions.onclick = e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.cpu) { jrPush({ t: 'pick', v: null }); finish(null); }
        else if (b.dataset.hero !== undefined) { jrPush({ t: 'pick', v: Number(b.dataset.hero) }); finish(Number(b.dataset.hero)); }
      };
      // never leave the fight hanging if it ends (or the page changes) while the buttons are up
      const watch = setInterval(() => { if (done) return clearInterval(watch); if (!combatIsCurrent(combat)) { clearInterval(watch); finish(live[0]); } }, 400);
    });
  };

  const origCombatUI = renderCombatUI;
  renderCombatUI = function (block) {
    if (!state.party) return origCombatUI(block);
    const combat = state.combat;
    const enemyRows = combat.enemies.map((e, i) => `
      <div class="combatant enemy-side" id="combatant-enemy-${i}"${e._dormant ? ' style="display:none"' : ''}>
        <div class="combatant-name ${e.currentHp <= 0 ? 'dead' : ''}">${esc(e.name)}</div>
        <div class="combatant-hp">
          <div class="combatant-hp-bar-wrap"><div class="combatant-hp-bar enemy-bar" id="enemy-hp-bar-${i}" style="width: ${e.currentHp <= 0 ? 0 : 100}%"></div></div>
          <span id="enemy-hp-val-${i}">${Math.max(0, e.currentHp)} ÉL</span>
        </div>
        <div class="combatant-stat" id="enemy-stat-${i}">Tám: ${e.tamadasi_kepesseg} &nbsp;&nbsp;|&nbsp;&nbsp; Véd: ${e.vedettsegi_szint}${e.damage ? ` &nbsp;&nbsp;|&nbsp;&nbsp; Sebzés: ${esc(String(e.damage).replace(/^(\d+)\s*[-–]\s*\1$/, '$1'))}` : ''}${e._mp ? ` &nbsp;&nbsp;|&nbsp;&nbsp; Varázserő: ${e._mp}` : ''}</div>
        ${enemyRuleNotes(e) ? `<div class="combatant-notes">${esc(enemyRuleNotes(e))}</div>` : ''}
        <div class="enemy-status-badges" id="enemy-status-${i}"></div>
      </div>`).join('');
    block.classList.add('party-combat');
    block.innerHTML = `
      <div class="system-block-title">Harc</div>
      <div class="party-turn" id="party-turn">Kezdeményezés…</div>
      ${allyRowsHtml(esc)}
      <div class="combat-actions" id="combat-actions"></div>
      <div class="party-fight">
        <div class="party-heroes" id="party-heroes"></div>
        <div class="combat-vs">VS</div>
        <div class="combat-enemies-col">${enemyRows}</div>
      </div>
      <div class="combat-log" id="combat-log"></div>`;
    updatePartyHeroes(true);
    renderPartyBar();
    setTimeout(() => block.scrollIntoView({ block: 'start', behavior: 'smooth' }), 50);
    combatTurnTimer = setTimeout(() => {
      combatTurnTimer = null;
      if (combatIsCurrent(combat) && !combat.phase) rollInitiative();
    }, 900);
  };

  function updatePartyHeroes(first) {
    const box = $('party-heroes');
    if (!box || !state.party) return;
    const fight = state.combat;
    box.innerHTML = state.party.heroes.map((h, i) => {
      const hp = Math.max(0, h.current.eletero), max = h.max.eletero || 1;
      const prev = box.querySelector(`[data-h="${i}"]`)?.dataset.hp;
      return `<div class="combatant party-hero${alive(h) ? '' : ' down'}${state.character === h && fight?.phase === 'player' ? ' acting' : ''}" data-h="${i}" data-hp="${hp}">
        <div class="combatant-name">${esc(heroName(h))}${alive(h) ? '' : ' — kiesett'}</div>
        <div class="combatant-hp"><div class="combatant-hp-bar-wrap"><div class="combatant-hp-bar player-bar" style="width:${Math.max(0, hp / max * 100)}%"></div></div><span>${hp} ÉL</span></div>
        <div class="combatant-stat">Tám: ${h.current.tamadasi_kepesseg} &nbsp;&nbsp;|&nbsp;&nbsp; Véd: ${h.current.vedettsegi_szint} &nbsp;&nbsp;|&nbsp;&nbsp; VE: ${h.current['varazserő'] ?? 0}</div>
      </div>`;
    }).join('');
    // flash + number on a wound
    if (!first && fight?._partyHp) {
      state.party.heroes.forEach((h, i) => {
        const was = fight._partyHp[i], now = Math.max(0, h.current.eletero);
        if (was !== undefined && now < was) {
          const card = box.querySelector(`[data-h="${i}"]`);
          card?.classList.add('hurt');
          const f = document.createElement('span'); f.className = 'party-float'; f.textContent = `−${was - now}`;
          card?.appendChild(f);
        }
      });
    }
    if (fight) fight._partyHp = state.party.heroes.map(h => Math.max(0, h.current.eletero));
  }

  const origUpdateHp = updatePlayerHpBar;
  updatePlayerHpBar = function () { if (state.party) { updatePartyHeroes(); renderPartyBar(); } else origUpdateHp(); };

  const origInitiativeG = rollInitiativeG;
  rollInitiativeG = function* () {
    if (!state.party) return yield* origInitiativeG();
    diceLabel = 'Kezdeményezés';
    const [heroRoll, enemyRoll] = yield* rollDiceG(2, 6);
    const names = livingEnemies().map(e => e.name).join(' & ');
    const combat = state.combat;
    addCombatLog(`Kezdeményezés: a hősök ${heroRoll}, ${names} ${enemyRoll}`);
    banner(`🎲 Kezdeményezés: a hősök <b>${heroRoll}</b>, ${esc(names)} <b>${enemyRoll}</b>`, 'hero');
    yield { pause: partyBeat(1800), combat };
    if (combat.playerFirstRound) { combat.playerFirstRound = false; addCombatLog('A könyv szerint az első csapás a hősöké!'); showPlayerTurn(); return; }
    if (combat.enemyFirstRound) {
      combat.enemyFirstRound = false; combat.enemyStarted = true;
      addCombatLog(`${names} első csapása biztos (a könyv szerint az első körben az övé a kezdeményezés)!`);
      showEnemyTurn(); return;
    }
    const edge = initiativeEdge(allHeroes());
    if (state.flags?.cursedMask || combat.foeFirstAlways || (!edge.wins && heroRoll + edge.bonus < enemyRoll)) {
      addCombatLog(combat.foeFirstAlways ? `${names} minden körben először támad (a könyv szerint)!` : `${names} támad először!`);
      combat.enemyStarted = true; showEnemyTurn();
    } else { addCombatLog('A hősök támadnak először!'); showPlayerTurn(); }
  };

  const origShowPlayerTurn = showPlayerTurn;
  function nextHero() {
    const combat = state.combat;
    while (combat.queue.length) {
      const i = combat.queue.shift();
      const h = state.party.heroes[i];
      if (!alive(h)) continue;
      state.party.active = i;
      state.character = h;
      renderStats();
      origShowPlayerTurn();
      updatePartyHeroes();
      const name = heroName(h);
      banner(`⚔ <b>${esc(name)}</b> következik — dobj támadást!`, 'hero');
      const btn = $('btn-attack');
      if (btn) btn.textContent = `⚔ ${name}: ${state.character.equipped?.weapon || 'támadás'} – dobás`;
      const sp = $('btn-spell');
      if (sp) sp.textContent = `✦ ${name}: varázslat`;
      return true;
    }
    return false;
  }
  window.partyNextHero = nextHero;   // used when a saved fight is continued mid-round
  showPlayerTurn = function () {
    if (!state.party) return origShowPlayerTurn();
    state.combat.queue = livingHeroes();
    if (!nextHero()) { showEnemyTurn(); }
  };

  const origShowEnemyTurn = showEnemyTurn;
  showEnemyTurn = function () {
    if (!state.party) return origShowEnemyTurn();
    const combat = state.combat;
    if (combat?.phase === 'player' && combat.queue?.length && nextHero()) return;
    banner('👹 Az ellenfelek köre…', 'enemy');
    updatePartyHeroes();
    return origShowEnemyTurn();
  };

  const origVictory = combatVictory;
  combatVictory = function () {
    origVictory();
    if (!state.party) return;
    for (const h of state.party.heroes) if (!alive(h)) {
      h.current.eletero = 1;
      addCombatLog(`${heroName(h)} magához tér (1 életerő).`);
    }
    banner('🏆 Győzelem!', 'win');
    updatePartyHeroes(); renderStats();
  };

  // an enemy spell: the targeted hero may answer with a defence spell, then the partner may try too
  const origOffer = offerDefenseSpell;
  offerDefenseSpell = async function (spell, enemy) {
    if (!state.party) return origOffer(spell, enemy);
    const target = state.character;
    const order = [target, ...state.party.heroes.filter(h => h !== target && alive(h))];
    try {
      for (const h of order) {
        state.character = h;
        if (!hasSpellbook() || state.combat?.noMagic || !defenseSpellsAgainst(spell).length) continue;
        banner(`🛡 <b>${esc(heroName(h))}</b>, védekezhetsz ${esc(spell.name)} ellen!`, 'defense');
        addCombatLog(`${heroName(h)} védekezhet varázslattal (${spell.name}).`);
        renderStats();
        if (await origOffer(spell, enemy)) return true;
      }
      return false;
    } finally { state.character = target; renderStats(); }
  };
})();
