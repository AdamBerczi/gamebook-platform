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
    state.party = null;
    state.partySetup = (dm === 'party' && !slot) ? { heroes: [] } : null;
    document.body.classList.toggle('party-mode', !!state.partySetup);
    const r = await origLoadBook(book, slot, dm === 'party' ? true : dm);
    if (state.partySetup && $('screen-create').classList.contains('active')) injectCreateHead();
    return r;
  };

  function injectCreateHead() {
    $('party-create-head')?.remove();
    const head = document.createElement('section');
    head.id = 'party-create-head';
    head.className = 'create-section party-create-head';
    head.innerHTML = `<h2 id="party-create-title">1. gyerek hőse</h2>
      <label class="party-name-label">A hős neve
        <input id="party-name" type="text" maxlength="20" placeholder="pl. Panni" autocomplete="off"></label>
      <p class="party-create-note">A tulajdonságokat a gép dobja. Válasszatok fajt, utána jön a másik gyerek.</p>`;
    document.querySelector('.create-wrapper').insertBefore(head, document.querySelector('.create-races'));
    $('btn-start').textContent = '1. hős kész →';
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
    if (setup.heroes.length < 2) {
      state.selectedRace = Object.keys(rules.races)[0];
      $('party-name').value = '';
      $('party-create-title').textContent = '2. gyerek hőse';
      $('btn-start').textContent = 'Kaland kezdése';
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
          localStorage.setItem('hk_party_pace', localStorage.getItem('hk_party_pace') === 'fast' ? 'slow' : 'fast');
          renderPartyBar(); return;
        }
        const b = e.target.closest('[data-hero]');
        if (b) setActiveHero(Number(b.dataset.hero));
      });
    }
    const fight = inFight();
    bar.classList.toggle('locked', fight);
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
      <button type="button" class="party-tool" id="party-trade-btn">⇄ Felszerelés csere</button>
      <button type="button" class="party-tool" id="party-pace-btn" title="A harc tempója">⏱ ${localStorage.getItem('hk_party_pace') === 'fast' ? 'gyors harc' : 'lassú harc'}</button>
    </div>`);
    const badge = $('race-badge');
    if (badge) badge.textContent = `${heroName(state.character)} · ${rules.races[state.character.race]?.label ?? '—'}`;
  }

  const origRenderStats = renderStats;
  renderStats = function () { origRenderStats(); renderPartyBar(); };
  const origBuildSidebar = buildGameSidebar;
  buildGameSidebar = function () { origBuildSidebar(); renderPartyBar(); };


  // ── two inventories side by side: equip and hand items over (drag, or tap + button) ───────────────────

  const SLOTS = { weapon: 'Fegyver', shield: 'Pajzs', armor: 'Páncél', helmet: 'Sisak', ring: 'Gyűrű', amulet: 'Amulett' };
  const isGoldItem = it => /arany|pénz/i.test(it.name);
  function artFor(it) {
    const A = typeof ART === 'object' ? ART : {};
    let k = 'item';
    if (it.slot && A[it.slot === 'weapon' ? 'sword' : it.slot]) k = it.slot === 'weapon' ? 'sword' : it.slot;
    else if (/könyv/i.test(it.name)) k = 'book';
    else if (/gyorsító|varázsital|kék/i.test(it.name)) k = 'speed';
    else if (/kulcs/i.test(it.name)) k = 'key';
    else if (typeof getItemAction === 'function') { const t = getItemAction(it)?.type; k = t === 'potion' ? 'potion' : t === 'gyorsito' ? 'speed' : t === 'food' ? 'food' : 'item'; }
    return A[k] || A.item || '';
  }
  let trade = null;   // { sel: {hero, name} | null }

  function equippedIn(h, it) { return !!it.slot && h.equipped?.[it.slot] === it.name; }

  // moves `qty` of an item from one hero to the other (unequips it first; the receiving hero auto-equips into a free slot)
  function transfer(fromIdx, toIdx, name, qty = 1) {
    const heroes = state.party.heroes, from = heroes[fromIdx], to = heroes[toIdx];
    const it = from.inventory.find(i => i.name === name);
    if (!it || fromIdx === toIdx) return false;
    qty = Math.max(1, Math.min(qty, it.qty ?? 1));
    const def = { ...it, item: it.name, quantity: qty };
    const whole = qty >= (it.qty ?? 1);
    if (whole) {
      withHero(from, () => {
        if (equippedIn(from, it)) unequipItem(it.slot);
        if (!it.slot) revertItemStatBonus(it);
        from.inventory.splice(from.inventory.indexOf(it), 1);
      });
      if (from.layout) delete from.layout[name];
    } else it.qty -= qty;
    withHero(to, () => addItemToInventory(def));
    showItemToast(`${name}${qty > 1 ? ' ×' + qty : ''}: ${heroName(from)} → ${heroName(to)}`, true);
    return true;
  }

  function openTrade() {
    if (!state.party || $('party-trade')) return;
    trade = { sel: null };
    const ov = document.createElement('div');
    ov.id = 'party-trade'; ov.className = 'party-trade';
    document.body.appendChild(ov);
    ov.addEventListener('pointerdown', onTradePointerDown);
    ov.addEventListener('click', onTradeClick);
    renderTrade();
  }
  function closeTrade() {
    $('party-trade')?.remove(); trade = null;
    renderStats(); renderInventory();
  }

  function renderTrade() {
    const ov = $('party-trade');
    if (!ov || !state.party) return;
    const heroes = state.party.heroes;
    const tile = (h, hi, it) => {
      const sel = trade.sel && trade.sel.hero === hi && trade.sel.name === it.name;
      return `<button type="button" class="pt-item${sel ? ' sel' : ''}${equippedIn(h, it) ? ' worn' : ''}" data-hero="${hi}" data-name="${esc(it.name)}">
        <span class="pt-art">${artFor(it)}</span><span class="pt-name">${esc(it.name)}${it.qty > 1 ? ` ×${it.qty}` : ''}</span></button>`;
    };
    const col = (h, hi) => {
      const items = h.inventory.filter(i => !isGoldItem(i));
      const gold = h.inventory.find(isGoldItem)?.qty ?? 0;
      const worn = items.filter(i => equippedIn(h, i)), bag = items.filter(i => !equippedIn(h, i));
      return `<section class="pt-col" data-hero="${hi}">
        <h3>${esc(heroName(h))} <small>${esc(rules.races[h.race]?.label || '')} · ♥ ${Math.max(0, h.current.eletero)}/${h.max.eletero}</small></h3>
        <div class="pt-zone pt-eq" data-zone="eq"><div class="pt-zone-title">Felszerelve</div>
          <div class="pt-grid">${worn.map(i => tile(h, hi, i)).join('') || '<span class="pt-empty">semmi</span>'}</div></div>
        <div class="pt-zone pt-bag" data-zone="bag"><div class="pt-zone-title">Hátizsák</div>
          <div class="pt-grid">${bag.map(i => tile(h, hi, i)).join('') || '<span class="pt-empty">üres</span>'}</div></div>
        <div class="pt-gold">🪙 ${gold} arany
          <button type="button" class="pt-gbtn" data-gold="${hi}" ${gold < 1 ? 'disabled' : ''}>10 → ${esc(heroName(heroes[1 - hi]))}</button></div>
      </section>`;
    };
    let bar = '<span class="pt-hint">Húzd a tárgyat a másik hős oszlopára, vagy koppints rá.</span>';
    if (trade.sel) {
      const h = heroes[trade.sel.hero], it = h.inventory.find(i => i.name === trade.sel.name);
      if (it) {
        const other = heroes[1 - trade.sel.hero];
        bar = `<b>${esc(it.name)}</b>${it.note ? ` <span class="pt-note">${esc(it.note)}</span>` : ''}
          ${it.slot ? `<button type="button" class="btn-secondary" data-act="equip">${equippedIn(h, it) ? 'Levesz' : 'Felszerel'}</button>` : ''}
          <button type="button" class="btn-primary" data-act="give">${it.qty > 1 ? '1 db ' : ''}→ ${esc(heroName(other))}</button>
          ${it.qty > 1 ? `<button type="button" class="btn-secondary" data-act="giveall">mind → ${esc(heroName(other))}</button>` : ''}`;
      }
    }
    ov.innerHTML = `<div class="pt-panel" role="dialog" aria-label="Felszerelés csere">
      <div class="pt-head"><h2>Felszerelés csere</h2><button type="button" class="btn-secondary" data-act="close">Kész</button></div>
      <div class="pt-cols">${col(heroes[0], 0)}${col(heroes[1], 1)}</div>
      <div class="pt-bar">${bar}</div></div>`;
  }

  function onTradeClick(e) {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'close') return closeTrade();
    const heroes = state.party.heroes;
    if (act && trade.sel) {
      const from = trade.sel.hero, h = heroes[from], it = h.inventory.find(i => i.name === trade.sel.name);
      if (!it) { trade.sel = null; return renderTrade(); }
      if (act === 'equip') withHero(h, () => equippedIn(h, it) ? unequipItem(it.slot) : equipItem(it));
      else if (transfer(from, 1 - from, it.name, act === 'giveall' ? it.qty : 1)) { if (!h.inventory.some(i => i.name === it.name)) trade.sel = null; }
      renderStats(); return renderTrade();
    }
    const g = e.target.closest('[data-gold]');
    if (g) { const from = Number(g.dataset.gold); transfer(from, 1 - from, 'Aranypénz', 10); return renderTrade(); }
    if (trade.skipClick) { trade.skipClick = false; return; }
    const t = e.target.closest('.pt-item');
    if (t) { const same = trade.sel && trade.sel.hero === +t.dataset.hero && trade.sel.name === t.dataset.name; trade.sel = same ? null : { hero: +t.dataset.hero, name: t.dataset.name }; renderTrade(); }
  }

  // drag: the item tile follows the finger; dropping on the other hero's column hands it over, on the own
  // "Felszerelve" / "Hátizsák" zone equips / unequips it
  function onTradePointerDown(e) {
    const t = e.target.closest('.pt-item');
    if (!t || e.button > 0) return;
    const hi = +t.dataset.hero, name = t.dataset.name;
    const sx = e.clientX, sy = e.clientY;
    let ghost = null;
    const move = ev => {
      if (!ghost) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 8) return;
        ghost = t.cloneNode(true); ghost.classList.add('pt-ghost'); document.body.appendChild(ghost);
        t.classList.add('drag');
      }
      ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px';
      const over = document.elementsFromPoint(ev.clientX, ev.clientY).find(n => n.classList?.contains('pt-col'));
      document.querySelectorAll('.pt-col').forEach(c => c.classList.toggle('drop', c === over && +c.dataset.hero !== hi));
    };
    const up = ev => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      document.querySelectorAll('.pt-col.drop').forEach(c => c.classList.remove('drop'));
      if (!ghost) return;                       // a plain tap: the click handler selects the item
      ghost.remove();
      if (trade) trade.skipClick = true;
      setTimeout(() => { if (trade) trade.skipClick = false; }, 50);
      if (ev.type !== 'pointerup') return renderTrade();
      const els = document.elementsFromPoint(ev.clientX, ev.clientY);
      const col = els.find(n => n.classList?.contains('pt-col'));
      const h = state.party.heroes[hi], it = h.inventory.find(i => i.name === name);
      if (col && it) {
        const to = +col.dataset.hero;
        if (to !== hi) transfer(hi, to, name, 1);
        else if (it.slot) {
          const zone = els.find(n => n.dataset?.zone)?.dataset.zone;
          if (zone === 'eq' && !equippedIn(h, it)) withHero(h, () => equipItem(it));
          else if (zone === 'bag' && equippedIn(h, it)) withHero(h, () => unequipItem(it.slot));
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
  window.partyBeat = ms => Math.round(ms * (localStorage.getItem(paceKey) === 'fast' ? 0.5 : 1));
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
      banner(`👹 ${esc(enemy?.name || 'Az ellenfél')} támad — kit támad?`, 'enemy');
      actions.innerHTML = `<div class="target-label">Kit támad: ${esc(enemy?.name || 'az ellenfél')}?</div>
        ${live.map(i => `<button type="button" class="btn-roll target-btn" data-hero="${i}">${esc(heroName(heroes[i]))} (${Math.max(0, heroes[i].current.eletero)} ÉL)</button>`).join('')}
        <button type="button" class="btn-roll btn-cpu" data-cpu="1">🎲 Gép dönt</button>`;
      let done = false;
      const finish = idx => {
        if (done) return; done = true;
        actions.onclick = null;
        actions.replaceChildren();
        if (idx === null) {
          idx = runDiceSync(d6G()) % 2 === 1 ? live[0] : live[live.length - 1];
          addCombatLog(`A gép döntött: ${heroName(heroes[idx])} lesz a célpont.`);
        } else addCombatLog(`${enemy?.name || 'Az ellenfél'} célpontja: ${heroName(heroes[idx])}.`);
        set(idx);
        resolve();
      };
      actions.onclick = e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.cpu) finish(null); else if (b.dataset.hero !== undefined) finish(Number(b.dataset.hero));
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
      <div class="combatant enemy-side" id="combatant-enemy-${i}">
        <div class="combatant-name ${e.currentHp <= 0 ? 'dead' : ''}">${esc(e.name)}</div>
        <div class="combatant-hp">
          <div class="combatant-hp-bar-wrap"><div class="combatant-hp-bar enemy-bar" id="enemy-hp-bar-${i}" style="width: ${e.currentHp <= 0 ? 0 : 100}%"></div></div>
          <span id="enemy-hp-val-${i}">${Math.max(0, e.currentHp)} ÉL</span>
        </div>
        <div class="combatant-stat" id="enemy-stat-${i}">Tám: ${e.tamadasi_kepesseg} &nbsp;|&nbsp; Véd: ${e.vedettsegi_szint}${e.damage ? ` &nbsp;|&nbsp; Sebzés: ${esc(String(e.damage).replace(/^(\d+)\s*[-–]\s*\1$/, '$1'))}` : ''}${e._mp ? ` &nbsp;|&nbsp; Varázserő: ${e._mp}` : ''}</div>
        ${enemyRuleNotes(e) ? `<div class="combatant-notes">${esc(enemyRuleNotes(e))}</div>` : ''}
        <div class="enemy-status-badges" id="enemy-status-${i}"></div>
      </div>`).join('');
    block.classList.add('party-combat');
    block.innerHTML = `
      <div class="system-block-title">Harc</div>
      <div class="party-turn" id="party-turn">Kezdeményezés…</div>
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
        <div class="combatant-stat">Tám: ${h.current.tamadasi_kepesseg} | Véd: ${h.current.vedettsegi_szint} | VE: ${h.current['varazserő'] ?? 0}</div>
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
    if (state.flags?.cursedMask || heroRoll < enemyRoll) {
      addCombatLog(`${names} támad először!`);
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
