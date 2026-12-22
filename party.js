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
    const badge = $('race-badge');
    if (badge) badge.textContent = `${heroName(state.character)} · ${rules.races[state.character.race]?.label ?? '—'}`;
  }

  const origRenderStats = renderStats;
  renderStats = function () { origRenderStats(); renderPartyBar(); };
  const origBuildSidebar = buildGameSidebar;
  buildGameSidebar = function () { origBuildSidebar(); renderPartyBar(); };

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

  // each foe attack goes against one living hero; with two living heroes a computer d6 decides (odd: first, even: second)
  window.partyPickTarget = function () {
    const heroes = state.party.heroes, live = livingHeroes();
    if (!live.length) return;
    let idx = live[0];
    if (live.length > 1) {
      const r = runDiceSync(d6G());
      idx = r % 2 === 1 ? 0 : 1;
      addCombatLog(`Az ellenfél ${heroName(heroes[idx])} felé fordul.`);
    }
    state.party.active = idx;
    state.character = heroes[idx];
    banner(`👹 Az ellenfél <b>${esc(heroName(heroes[idx]))}</b> ellen támad!`, 'enemy');
    renderStats();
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
      <div class="party-fight">
        <div class="party-heroes" id="party-heroes"></div>
        <div class="combat-vs">VS</div>
        <div class="combat-enemies-col">${enemyRows}</div>
      </div>
      <div class="combat-log" id="combat-log"></div>
      <div class="combat-actions" id="combat-actions"></div>`;
    updatePartyHeroes(true);
    renderPartyBar();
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
