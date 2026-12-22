// Diablo 2 style grid inventory: attributes panel, paper doll, grid backpack with multi-cell items,
// drag-and-drop or tap-to-move, hover tooltips. Loaded after d2r-hud.js; game.js is not changed.
// The old #inventory-list (hidden) stays the source for item actions, #hud-item-panel is shown as the detail panel.
// Layout per item name lives in state.character.layout (saved with the character).
const S=(w,h,body)=>`<svg viewBox="0 0 ${w*100} ${h*100}" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
const DEFS=`<svg width="0" height="0" style="position:absolute"><defs>
<linearGradient id="gi-steel" x1="0" x2="1"><stop offset="0" stop-color="#2b2e33"/><stop offset=".3" stop-color="#8a8e94"/><stop offset=".5" stop-color="#c2c4c6"/><stop offset=".7" stop-color="#6c7076"/><stop offset="1" stop-color="#24262a"/></linearGradient>
<linearGradient id="gi-steelv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9a9da2"/><stop offset=".35" stop-color="#5d6065"/><stop offset="1" stop-color="#1e2023"/></linearGradient>
<linearGradient id="gi-dark" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3c40"/><stop offset="1" stop-color="#0e0f11"/></linearGradient>
<linearGradient id="gi-gold" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#d9bf78"/><stop offset=".45" stop-color="#8d6e2a"/><stop offset="1" stop-color="#3f2d0c"/></linearGradient>
<linearGradient id="gi-leather" x1="0" x2="1"><stop offset="0" stop-color="#4a3020"/><stop offset=".5" stop-color="#2f1e12"/><stop offset="1" stop-color="#1a0f08"/></linearGradient>
<linearGradient id="gi-cloth" x1="0" x2="1"><stop offset="0" stop-color="#4a1a14"/><stop offset="1" stop-color="#220a08"/></linearGradient>
<radialGradient id="gi-red" cx=".38" cy=".38" r=".7"><stop offset="0" stop-color="#d4503f"/><stop offset=".45" stop-color="#7d1710"/><stop offset="1" stop-color="#200503"/></radialGradient>
<radialGradient id="gi-blue" cx=".38" cy=".38" r=".7"><stop offset="0" stop-color="#6f86d8"/><stop offset=".45" stop-color="#1f2f84"/><stop offset="1" stop-color="#060824"/></radialGradient>
<radialGradient id="gi-blackgem" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#8a8a96"/><stop offset=".45" stop-color="#26262e"/><stop offset="1" stop-color="#020203"/></radialGradient>
<radialGradient id="gi-gem" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#a9b8ff"/><stop offset=".5" stop-color="#2c3aa8"/><stop offset="1" stop-color="#080b3a"/></radialGradient>
<filter id="gi-metal" x="-5%" y="-5%" width="110%" height="110%">
 <feTurbulence type="fractalNoise" baseFrequency=".55 .06" numOctaves="3" seed="4" result="n"/>
 <feColorMatrix in="n" type="matrix" values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .9 -.15" result="g"/>
 <feComposite in="SourceGraphic" in2="g" operator="arithmetic" k1="0" k2="1" k3="-.1" k4="0" result="grain"/>
 <feComposite in="grain" in2="SourceGraphic" operator="in" result="grain2"/>
 <feGaussianBlur in="SourceAlpha" stdDeviation="2.2" result="b"/>
 <feSpecularLighting in="b" surfaceScale="4" specularConstant=".9" specularExponent="22" lighting-color="#fff2d8" result="s"><feDistantLight azimuth="235" elevation="42"/></feSpecularLighting>
 <feComposite in="s" in2="SourceAlpha" operator="in" result="s2"/>
 <feComposite in="grain2" in2="s2" operator="arithmetic" k1="0" k2="1" k3=".55" k4="0"/>
</filter>
<filter id="gi-leatherf" x="-5%" y="-5%" width="110%" height="110%">
 <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="3" seed="8" result="n"/>
 <feColorMatrix in="n" type="matrix" values="0 0 0 0 .4 0 0 0 0 .3 0 0 0 0 .2 0 0 0 .8 -.1" result="g"/>
 <feComposite in="SourceGraphic" in2="g" operator="arithmetic" k1="0" k2="1" k3=".35" k4="0" result="t"/>
 <feComposite in="t" in2="SourceAlpha" operator="in"/>
</filter>
<filter id="gi-glass" x="-20%" y="-20%" width="140%" height="140%">
 <feGaussianBlur in="SourceAlpha" stdDeviation="3" result="b"/>
 <feSpecularLighting in="b" surfaceScale="5" specularConstant="1.1" specularExponent="30" lighting-color="#fff" result="s"><fePointLight x="30" y="25" z="60"/></feSpecularLighting>
 <feComposite in="s" in2="SourceAlpha" operator="in" result="s2"/>
 <feComposite in="SourceGraphic" in2="s2" operator="arithmetic" k1="0" k2="1" k3=".8" k4="0"/>
</filter>
</defs></svg>`;
const M='filter="url(#gi-metal)"',L='filter="url(#gi-leatherf)"',G='filter="url(#gi-glass)"';
const rivet=(x,y)=>`<circle cx="${x}" cy="${y}" r="3.2" fill="#3a3c40" stroke="#000" stroke-width="1"/><circle cx="${x-1}" cy="${y-1}" r="1.2" fill="#c8cacc"/>`;
const ART={
sword:S(1,3,`<g ${M}><path d="M50 6l9 28 3 120H38l3-120z" fill="url(#gi-steel)" stroke="#050505" stroke-width="2.5"/><path d="M50 12v140" stroke="#000" stroke-opacity=".45" stroke-width="3"/><path d="M52 14v136" stroke="#fff" stroke-opacity=".25" stroke-width="1.2"/><path d="M12 158q38-12 76 0l-4 10q-34-8-68 0z" fill="url(#gi-gold)" stroke="#050505" stroke-width="2.5"/></g><g ${L}><rect x="43" y="168" width="14" height="78" rx="2" fill="url(#gi-leather)" stroke="#050505" stroke-width="2.5"/></g><path d="M43 180l14 5M43 194l14 5M43 208l14 5M43 222l14 5" stroke="#000" stroke-opacity=".6" stroke-width="2"/><circle cx="50" cy="258" r="11" fill="url(#gi-gold)" stroke="#050505" stroke-width="2.5" ${M}/><path d="M44 40l-3 112M57 40l2 112" stroke="#000" stroke-opacity=".25" stroke-width="1"/><circle cx="50" cy="164" r="3.5" fill="#5b6fd6" opacity=".9"/>`),
shield:S(2,2,`<g ${M}><path d="M100 12l76 22c4 70-14 120-76 164C38 154 20 104 24 34z" fill="url(#gi-steelv)" stroke="#050505" stroke-width="3.5"/><path d="M100 26l62 18c2 56-12 100-62 136C50 144 36 100 38 44z" fill="url(#gi-dark)" stroke="#050505" stroke-width="2.5"/><path d="M100 26v154" stroke="#000" stroke-opacity=".5" stroke-width="3"/><path d="M38 80q62 16 124 0" stroke="#000" stroke-opacity=".4" stroke-width="2" fill="none"/></g><circle cx="100" cy="92" r="16" fill="url(#gi-gold)" stroke="#050505" stroke-width="2.5" ${M}/>${rivet(54,50)}${rivet(146,50)}${rivet(48,102)}${rivet(152,102)}${rivet(100,162)}<path d="M30 40q-4 60 30 120" stroke="#fff" stroke-opacity=".12" stroke-width="3" fill="none"/>`),
armor:S(2,3,`<g ${M}><path d="M50 38l50-18 50 18 36 24-14 52-24-8v138H52V106l-24 8L14 62z" fill="url(#gi-steelv)" stroke="#050505" stroke-width="3.5"/><path d="M60 40q40 30 80 0l10 22q-50 36-100 0z" fill="url(#gi-dark)" stroke="#050505" stroke-width="2"/><path d="M62 118h76M62 150h76M60 182h80M60 214h80M60 246h80" stroke="#000" stroke-opacity=".5" stroke-width="3"/><path d="M62 119h76M62 151h76M60 183h80M60 215h80" stroke="#fff" stroke-opacity=".18" stroke-width="1"/><path d="M100 62v196" stroke="#000" stroke-opacity=".55" stroke-width="3"/></g><path d="M52 262h96v10H52z" fill="url(#gi-leather)" stroke="#050505" stroke-width="2" ${L}/><circle cx="100" cy="132" r="9" fill="url(#gi-gold)" stroke="#050505" stroke-width="2" ${M}/>${rivet(40,70)}${rivet(160,70)}${rivet(70,106)}${rivet(130,106)}`),
helmet:S(2,2,`<g ${M}><path d="M38 134V92C38 46 66 18 100 18s62 28 62 74v42l-18 32H56z" fill="url(#gi-steelv)" stroke="#050505" stroke-width="3.5"/><path d="M52 98h96v20H52z" fill="#030304" stroke="#050505" stroke-width="2.5"/><path d="M100 18v80M100 118v46" stroke="#000" stroke-opacity=".5" stroke-width="3"/><path d="M52 126h96M56 144h88" stroke="#000" stroke-opacity=".35" stroke-width="2"/><path d="M62 76q38-30 76 0" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="3"/></g>${rivet(58,92)}${rivet(142,92)}<path d="M80 120v24M100 120v24M120 120v24" stroke="#000" stroke-width="3"/>`),
potion:S(1,1,`<g ${G}><path d="M42 20h16v22l17 22c8 15-3 30-19 30H44C28 94 17 79 25 64l17-22z" fill="url(#gi-red)" stroke="#050505" stroke-width="2.5"/></g><path d="M30 66q20 10 40 0" stroke="#e4604e" stroke-opacity=".5" stroke-width="2" fill="none"/><g ${L}><rect x="39" y="8" width="22" height="13" rx="3" fill="url(#gi-leather)" stroke="#050505" stroke-width="2"/></g><path d="M34 60q-6 14 2 22" stroke="#fff" stroke-opacity=".5" stroke-width="3" fill="none" stroke-linecap="round"/>`),
speed:S(1,1,`<g ${G}><path d="M42 20h16v22l17 22c8 15-3 30-19 30H44C28 94 17 79 25 64l17-22z" fill="url(#gi-blue)" stroke="#050505" stroke-width="2.5"/></g><path d="M30 66q20 10 40 0" stroke="#7f95ff" stroke-opacity=".5" stroke-width="2" fill="none"/><g ${L}><rect x="39" y="8" width="22" height="13" rx="3" fill="url(#gi-leather)" stroke="#050505" stroke-width="2"/></g><path d="M34 60q-6 14 2 22" stroke="#fff" stroke-opacity=".5" stroke-width="3" fill="none" stroke-linecap="round"/>`),
book:S(2,2,`<g ${L}><path d="M34 28h132v148H34z" fill="#2c1530" stroke="#050505" stroke-width="3"/><path d="M34 28l-8 8v148l8-8z" fill="#1a0b1d" stroke="#050505" stroke-width="2"/></g><path d="M34 168h132v8H34z" fill="#c9bf9e" stroke="#050505" stroke-width="2"/><g ${M}><rect x="46" y="40" width="108" height="124" fill="none" stroke="url(#gi-gold)" stroke-width="4"/><circle cx="100" cy="102" r="28" fill="none" stroke="url(#gi-gold)" stroke-width="3.5"/><path d="M100 76l8 20 22 2-17 14 6 21-19-12-19 12 6-21-17-14 22-2z" fill="url(#gi-gold)"/><path d="M34 60h12M34 140h12M154 60h12M154 140h12" stroke="url(#gi-gold)" stroke-width="8"/></g>`),
ring:S(1,1,`<g ${M}><circle cx="50" cy="60" r="25" fill="none" stroke="url(#gi-gold)" stroke-width="11"/><circle cx="50" cy="60" r="25" fill="none" stroke="#050505" stroke-width="1.5"/></g><g ${G}><path d="M40 30l10-15 10 15-10 9z" fill="url(#gi-gem)" stroke="#050505" stroke-width="2"/></g>`),
amulet:S(1,2,`<path d="M16 6Q50 124 84 6" fill="none" stroke="#050505" stroke-width="6"/><path d="M16 6Q50 124 84 6" fill="none" stroke="url(#gi-gold)" stroke-width="3.5" stroke-dasharray="5 2"/><g ${M}><path d="M50 104l22 24-22 28-22-28z" fill="url(#gi-gold)" stroke="#050505" stroke-width="2.5"/></g><g ${G}><circle cx="50" cy="130" r="11" fill="url(#gi-gem)" stroke="#050505" stroke-width="2"/></g>`),
blackamulet:S(1,2,`<path d="M16 6Q50 124 84 6" fill="none" stroke="#050505" stroke-width="6"/><path d="M16 6Q50 124 84 6" fill="none" stroke="url(#gi-gold)" stroke-width="3.5" stroke-dasharray="5 2"/><g ${M}><path d="M50 104l22 24-22 28-22-28z" fill="url(#gi-gold)" stroke="#050505" stroke-width="2.5"/></g><g ${G}><circle cx="50" cy="130" r="11" fill="url(#gi-blackgem)" stroke="#050505" stroke-width="2"/></g>`),
food:S(2,1,`<g ${L}><path d="M26 62c2-30 40-44 74-36 36-8 70 4 74 36-4 22-40 28-74 26-38 2-72-6-74-26z" fill="#6b4a26" stroke="#050505" stroke-width="2.5"/></g><path d="M56 38l12 24m22-30l10 26m24-24l8 24m18-18l6 18" stroke="#2f1d0c" stroke-width="3.5" stroke-linecap="round"/><path d="M40 52q30-14 60-12" stroke="#c9a468" stroke-opacity=".35" stroke-width="3" fill="none"/>`)
};

ART.key = S(1, 2, `<g ${M}><circle cx="50" cy="34" r="20" fill="none" stroke="url(#gi-gold)" stroke-width="10"/><path d="M50 54v110" stroke="url(#gi-gold)" stroke-width="10"/><path d="M50 128h20M50 150h16" stroke="url(#gi-gold)" stroke-width="9"/></g>`);
ART.item = S(1, 1, `<g ${L}><path d="M30 34h40l10 14v34q0 12-12 12H32q-12 0-12-12V48z" fill="url(#gi-leather)" stroke="#050505" stroke-width="2.5"/></g><path d="M34 34q16 10 32 0" stroke="#000" stroke-width="3" fill="none"/><circle cx="50" cy="54" r="5" fill="url(#gi-gold)" stroke="#050505" stroke-width="1.5"/>`);

// Astra-designed visual classification; artKey remains the unmodified layout
// and tooltip classifier. Every variant keeps the original item footprint.
function giPicture(it, key) {
  const n = String(it.name ?? '').normalize('NFC').toLowerCase();
  if (/puszta ?kéz|puszta ?ököl|fegyvertelen/.test(n)) return 'fist';
  if (/arany.?kulcs/.test(n)) return 'goldkey';
  if (/jég.?kulcs/.test(n)) return 'icekey';
  if (/homokkő.?kulcs/.test(n)) return 'sandkey';
  if (/ezüst.?kulcs/.test(n)) return 'silverkey';
  if (/maszk/.test(n)) return 'mask';
  if (/madártoll|toll(?:$|[ (])/.test(n)) return 'feather';
  if (/fáklya/.test(n)) return 'torch';
  if (/tekercs|pergamen/.test(n)) return 'scroll';
  if (key === 'sword' || key === 'item') {
    if (/tőr|kés(?:$|[ (])/.test(n)) return 'dagger';
    if (/szably|handzsár|görbe ?kard/.test(n)) return 'saber';
    if (/bárd|balta|fejsze|szekerce/.test(n)) return 'axe';
    if (/buzogány|pöröly|kalapács|furkósbot/.test(n)) return 'mace';
    if (/lándzsa|dárda|kopja|szigony/.test(n)) return 'spear';
    if (/kard|pallos/.test(n)) return 'sword';
  }
  if (key === 'armor' || (key === 'item' && /páncél|vért$|sodronying|láncing/.test(n))) {
    if (/lánc|sodrony|dróting/.test(n)) return 'mail';
    if (/bőr|könnyű vért/.test(n)) return 'leather';
    return 'armor';
  }
  if (key === 'item') {
    if (/sisak/.test(n)) return 'helmet';
    if (/pajzs/.test(n)) return 'shield';
    if (/gyűrű/.test(n)) return 'ring';
    if (/amulett|medál|nyaklánc|talizmán/.test(n)) return 'amulet';
    if (/gyógyital|gyógyító ital|elixír/.test(n)) return 'potion';
    if (/élelem|étel|kenyér|elemózsia/.test(n)) return 'food';
  }
  return key;
}

const GI_RASTER_KEYS = new Set(['sword','dagger','saber','axe','mace','spear','fist','mail','leather','armor','helmet','shield','ring','amulet','book','potion','speed','food','goldkey','key','item','figure','torch','mask','feather','scroll']);
function giRaster(picture, fallback, className = 'gi-art') {
  const file = ['icekey','sandkey','silverkey'].includes(picture) ? 'key' : picture;
  if (!fallback || !GI_RASTER_KEYS.has(file)) return;
  const image = document.createElement('img');
  image.className = className;
  image.alt = '';
  image.setAttribute('aria-hidden', 'true');
  image.dataset.picture = picture;
  image.draggable = false;
  // Retain original SVG on failures or slow loads. This changes presentation only.
  const show = () => { if (image.naturalWidth > 0 && fallback.parentNode) fallback.replaceWith(image); };
  image.addEventListener('load', show, { once: true });
  image.src = `inventory-art/${file}.png?v=forge1`;
  if (image.complete) show();
}

function initGridInventory() {
  'use strict';
  const $ = id => document.getElementById(id);
  const overlay = $('d2-inv-overlay');
  if (!overlay || typeof state !== 'object' || $('gi-bag')) return;
  const MIN_ROWS = 6, COLS = 10;
  const SLOT_LABEL = { weapon: 'Fegyver', shield: 'Pajzs', armor: 'Páncél', helmet: 'Sisak', ring: 'Gyűrű', amulet: 'Amulett' };
  const STAT_SHORT = { eletero: 'Életerő', tamadasi_kepesseg: 'Támadási képesség', vedettsegi_szint: 'Védettségi szint', szerencse: 'Szerencse', 'varazserő': 'Varázserő' };
  const coinType = it => it.name === 'Aranypénz' ? 'gold' : it.name === 'Ezüstpénz' ? 'silver' : null;
  const isCoin = it => Boolean(coinType(it));
  let rows = MIN_ROWS, drag = null, tipEl = null, hlEl = null, busy = false;

  document.body.insertAdjacentHTML('afterbegin', DEFS);

  // ── Item properties ──────────────────────────────────────────────────────
  function artKey(it) {
    if (it.slot === 'weapon') return 'sword';
    if (/ékköves nyaklánc/i.test(it.name)) return 'blackamulet';   // the black gem of A Démon Szeme sec 268
    if (['shield', 'armor', 'helmet', 'ring', 'amulet'].includes(it.slot)) return it.slot;
    if (/könyv/i.test(it.name)) return 'book';
    if (/gyorsító|varázsital|kék/i.test(it.name)) return 'speed';
    if (typeof getItemAction === 'function') {
      const t = getItemAction(it)?.type;
      if (t === 'potion') return 'potion';
      if (t === 'gyorsito') return 'speed';
      if (t === 'food') return 'food';
    }
    if (/kulcs/i.test(it.name)) return 'key';
    return 'item';
  }
  const SIZES = { blackamulet: [1, 2], sword: [1, 3], shield: [2, 2], armor: [2, 3], helmet: [2, 2], book: [2, 2], food: [2, 1], key: [1, 2], amulet: [1, 2], ring: [1, 1], potion: [1, 1], speed: [1, 1], item: [1, 1] };
  const sizeOf = k => SIZES[k] || [1, 1];
  const isMagic = it => !!(it.stat_bonus || it.damage_bonus || it.damage_reduction || it.magic || it.hit_drain_enemy_tk || it.spell_halve || it.spell_negate_once);
  const isEquipped = it => !!it.slot && state.character.equipped?.[it.slot] === it.name;

  function tooltipLines(it) {
    const lines = [];
    if (it.damage) lines.push(['w', `Sebzés: ${it.damage}`]);
    if (it.damage_reduction) lines.push(['m', `Sebzés-csökkentés: ${it.damage_reduction}`]);
    if (it.damage_bonus) lines.push(['m', `Sebzés: +${it.damage_bonus}`]);
    if (it.stat_bonus) for (const [k, v] of Object.entries(it.stat_bonus)) lines.push([v < 0 ? 'r' : 'm', `${v > 0 ? '+' : ''}${v} ${STAT_SHORT[k] || k}`]);
    if (it.note && !/veszteséget okoz/i.test(it.note)) lines.push(['', it.note]);
    else if (it.note && !it.damage) lines.push(['w', it.note]);
    if (it.qty > 1) lines.push(['', `Mennyiség: ${it.qty}`]);
    return lines;
  }
  function buildTip(it) {
    const box = document.createElement('div');
    const add = (cls, txt) => { const d = document.createElement('div'); if (cls) d.className = cls; d.textContent = txt; box.append(d); return d; };
    add('gi-tn ' + (isMagic(it) ? 'is-magic' : ''), it.name);
    const kind = it.slot ? SLOT_LABEL[it.slot] : (artKey(it) === 'potion' || artKey(it) === 'speed') ? 'Fogyóeszköz' : artKey(it) === 'food' ? 'Étel' : 'Tárgy';
    add('gi-tt', kind);
    const ls = tooltipLines(it);
    if (ls.length) { const s = document.createElement('div'); s.className = 'gi-ts'; box.append(s); }
    for (const [c, t] of ls) add('gi-l' + (c ? ' ' + c : ''), t);
    const s = document.createElement('div'); s.className = 'gi-ts'; box.append(s);
    add('gi-tt', it.slot ? (isEquipped(it) ? 'Felszerelve · jobb klikk: levesz' : 'Jobb klikk: felszerel') : 'Kattints a használathoz');
    return box;
  }

  // ── Layout ───────────────────────────────────────────────────────────────
  function layout() {
    const c = state.character;
    c.layout = c.layout || {};
    const bagItems = [];
    c.inventory.forEach((it, idx) => { if (!isCoin(it) && !isEquipped(it)) bagItems.push({ it, idx }); });
    const occ = new Set();
    const fits = (x, y, w, h) => { if (x < 0 || y < 0 || x + w > COLS) return false; for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (occ.has(j * COLS + i)) return false; return true; };
    const take = (x, y, w, h) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) occ.add(j * COLS + i); };
    const placed = [];
    const todo = [];
    for (const b of bagItems) {
      const [w, h] = sizeOf(artKey(b.it));
      const p = c.layout[b.it.name];
      if (p && fits(p[0], p[1], w, h)) { take(p[0], p[1], w, h); placed.push({ ...b, x: p[0], y: p[1], w, h }); } else todo.push({ ...b, w, h });
    }
    for (const b of todo) {
      let done = false;
      for (let y = 0; !done; y++) for (let x = 0; x < COLS && !done; x++) if (fits(x, y, b.w, b.h)) { take(x, y, b.w, b.h); c.layout[b.it.name] = [x, y]; placed.push({ ...b, x, y }); done = true; }
    }
    for (const k of Object.keys(c.layout)) if (!c.inventory.some(i => i.name === k)) delete c.layout[k];
    rows = Math.max(MIN_ROWS, ...placed.map(p => p.y + p.h));
    return { placed, fits, occ };
  }

  // ── DOM ──────────────────────────────────────────────────────────────────
  function build() {
    const body = overlay.querySelector('.d2-inv-body');
    const oldList = $('inventory-list'), panel = $('hud-item-panel');
    body.className = 'gi-body';
    body.innerHTML = `
      <aside class="gi-panel gi-stats" aria-label="Attribútumok"><h3>Attribútumok</h3><div id="gi-stats"></div></aside>
      <div class="gi-panel gi-main">
        <div class="gi-doll" id="gi-doll">
          <svg class="gi-fig" viewBox="0 0 200 330" aria-hidden="true"><g fill="#2a2c30" stroke="#000" stroke-width="2"><ellipse cx="100" cy="42" rx="22" ry="28"/><path d="M55 80q45-22 90 0l10 80-20 6-8 60h-54l-8-60-20-6z"/><path d="M62 230h34l-4 90H58zM104 230h34l4 90h-34z"/></g></svg>
          ${['helmet', 'amulet', 'weapon', 'armor', 'shield', 'ring'].map(s => `<div class="gi-slot" data-slot="${s}"><em>${SLOT_LABEL[s]}</em></div>`).join('')}
        </div>
        <h3>Hátizsák</h3>
        <div class="gi-bag" id="gi-bag" role="group" aria-label="Hátizsák"></div>
        <div class="gi-hint">Húzd a tárgyat, vagy koppints rá, majd a helyére.</div>
        <div class="d2-tip gi-detail" id="gi-detail"></div>
        <div id="gi-hidden" hidden></div>
      </div>`;
    giRaster('figure', $('gi-doll').querySelector('.gi-fig'), 'gi-fig gi-figure-raster');
    if (oldList) $('gi-hidden').append(oldList);
    if (panel) $('gi-detail').append(panel);
    tipEl = document.createElement('div'); tipEl.className = 'gi-tip'; tipEl.hidden = true; document.documentElement.append(tipEl);
    $('gi-doll').addEventListener('click', e => { const s = e.target.closest('.gi-slot'); if (s && !e.target.closest('.gi-item')) dropOn(s); });
    $('gi-bag').addEventListener('click', e => { const c = e.target.closest('.gi-cell'); if (c) dropOn(c); });
  }

  function selectedIndex() { const p = $('hud-item-panel'); return p && !p.classList.contains('hidden') && p.dataset.itemIndex !== undefined ? Number(p.dataset.itemIndex) : -1; }
  function select(idx) { if (typeof selectItem === 'function') selectItem(idx); else document.querySelector(`#inventory-list button[data-item-index="${idx}"]`)?.click(); }

  function mkItem(it, idx) {
    const key = artKey(it);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'gi-item' + (isMagic(it) ? ' is-magic' : '') + (selectedIndex() === idx ? ' is-sel' : '');
    b.dataset.idx = idx;
    b.innerHTML = ART[key] || ART.item;
    giRaster(giPicture(it, key), b.querySelector('svg'));
    if (it.qty > 1) { const q = document.createElement('span'); q.className = 'gi-q'; q.textContent = it.qty; b.append(q); }
    b.setAttribute('aria-label', it.name + (it.qty > 1 ? ` ×${it.qty}` : '') + (isEquipped(it) ? ', felszerelve' : ''));
    b.addEventListener('pointerdown', e => startDrag(e, idx, b));
    // Only suppress the item’s own bubbling synthetic click, not the next intentional tap.
    b.addEventListener('click', e => e.stopPropagation());
    b.addEventListener('contextmenu', e => { e.preventDefault(); quick(idx); });
    b.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') showTip(e, it); });
    b.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') moveTip(e); });
    b.addEventListener('pointerleave', hideTip);
    b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(idx); } });
    return b;
  }

  function render() {
    if (busy || drag) return;
    const c = state.character;
    if (!c || !$('gi-bag')) return;
    const { placed } = layout();
    const bag = $('gi-bag');
    bag.style.setProperty('--gi-rows', rows);
    bag.replaceChildren();
    for (let y = 0; y < rows; y++) for (let x = 0; x < COLS; x++) {
      const cell = document.createElement('div'); cell.className = 'gi-cell'; cell.dataset.x = x; cell.dataset.y = y; bag.append(cell);
    }
    for (const p of placed) {
      const el = mkItem(p.it, p.idx);
      el.style.cssText = `--x:${p.x};--y:${p.y};--w:${p.w};--h:${p.h}`;
      bag.append(el);
    }
    document.querySelectorAll('#gi-doll .gi-slot').forEach(s => {
      s.replaceChildren(...[]);
      const name = c.equipped?.[s.dataset.slot];
      const idx = name ? c.inventory.findIndex(i => i.name === name) : -1;
      s.classList.toggle('has', idx >= 0);
      if (idx >= 0) s.append(mkItem(c.inventory[idx], idx));
      else { const em = document.createElement('em'); em.textContent = SLOT_LABEL[s.dataset.slot]; s.append(em); }
    });
    renderStatsPanel();
  }

  function renderStatsPanel() {
    const c = state.character, host = $('gi-stats');
    if (!c || !host) return;
    const cur = c.current || {}, max = c.max || {};
    const stats = (typeof rules === 'object' && rules?.stats) || {};
    const bonus = k => (typeof wornStatBonus === 'function' ? wornStatBonus(k) : 0);
    const race = typeof rules === 'object' && rules?.races?.[c.race]?.label;
    const coinCount = type => c.inventory.filter(i => coinType(i) === type).reduce((s, i) => s + (Number(i.qty) || 0), 0);
    const gold = coinCount('gold'), silver = coinCount('silver');
    const dmgRed = typeof sumActive === 'function' ? sumActive('damage_reduction') : 0;
    const dmg = typeof getEquippedWeaponDamage === 'function' ? getEquippedWeaponDamage() : '';
    const eq = Object.values(c.equipped || {}).filter(Boolean).length;
    host.replaceChildren();
    const el = (tag, cls, txt, parent = host) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; parent.append(e); return e; };
    const nm = el('div', 'gi-name', race || 'Hős');
    el('small', '', (typeof bookMeta === 'object' && bookMeta?.title) || '', nm);
    const big = (key, cls) => {
      if (!(Number(max[key]) > 0)) return;
      const d = el('div', 'gi-big ' + cls);
      el('span', 'gi-bl', stats[key]?.label || STAT_SHORT[key] || key, d);
      const v = el('span', 'gi-bv', '', d); el('b', '', String(cur[key] ?? '—'), v); v.append(` / ${max[key]}`);
    };
    big('eletero', 'hp'); big('varazserő', 'mp');
    const rowsEl = el('dl', 'gi-rows');
    for (const k of Object.keys(stats)) {
      if (k === 'eletero' || k === 'varazserő') continue;
      const r = el('div', '', undefined, rowsEl);
      el('dt', '', stats[k].label || k, r);
      const dd = el('dd', bonus(k) ? 'up' : '', String(cur[k] ?? '—'), r);
      if (bonus(k)) el('i', '', ` (${bonus(k) > 0 ? '+' : ''}${bonus(k)})`, dd);
    }
    el('hr');
    const r2 = el('dl', 'gi-rows small');
    for (const [l, v, cls] of [['Sebzés (fegyver)', dmg || '—', 'up'], ['Sebzés-csökkentés', String(dmgRed || 0), ''], ['Felszerelt tárgyak', String(eq), '']]) {
      const r = el('div', '', undefined, r2); el('dt', '', l, r); el('dd', cls, v, r);
    }
    el('hr');
    const g = el('div', 'gi-gold'); el('span', '', 'Arany', g); el('b', '', String(gold), g);
    const s = el('div', 'gi-gold'); el('span', '', 'Ezüst', s); el('b', '', String(silver), s);
  }

  // ── Tooltip ──────────────────────────────────────────────────────────────
  // DM mode (body.dm-flipped) turns the page 180°: floating layers live outside the body and are turned by hand
  const flipped = () => document.body.classList.contains('dm-flipped');
  const flipFix = el => el.classList.toggle('is-flipped', flipped());
  function showTip(e, it) { if (drag) return; flipFix(tipEl); tipEl.replaceChildren(buildTip(it)); tipEl.hidden = false; moveTip(e); }
  function moveTip(e) {
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    let x = e.clientX + 18, y = e.clientY + 14;
    if (x + w > innerWidth - 8) x = e.clientX - w - 18;
    if (y + h > innerHeight - 8) y = innerHeight - h - 8;
    tipEl.style.left = Math.max(4, x) + 'px'; tipEl.style.top = Math.max(4, y) + 'px';
  }
  function hideTip() { if (tipEl) tipEl.hidden = true; }

  // ── Moving items ─────────────────────────────────────────────────────────
  function refresh() { busy = false; if (typeof renderStats === 'function') renderStats(); if (typeof renderInventory === 'function') renderInventory(); render(); }
  function sizeFor(idx) { return sizeOf(artKey(state.character.inventory[idx])); }

  function moveTo(idx, target) {
    const c = state.character, it = c.inventory[idx];
    if (!it) return false;
    if (target.slot) {
      if (it.slot !== target.slot) { toast(`Ez nem ${SLOT_LABEL[target.slot].toLowerCase()}.`); return false; }
      if (isEquipped(it)) return false;
      const prev = c.equipped[it.slot];
      const from = c.layout?.[it.name];
      busy = true;
      equipItem(it);
      if (prev && from) c.layout[prev] = from;
      refresh();
      return true;
    }
    const [w, h] = sizeFor(idx);
    const { fits, occ } = layout();
    if (!isEquipped(it)) { const old = c.layout[it.name]; if (old) for (let j = old[1]; j < old[1] + h; j++) for (let i = old[0]; i < old[0] + w; i++) occ.delete(j * COLS + i); }
    if (rowsOK(target.y, h) === false) return false;
    if (!fits(target.x, target.y, w, h)) { toast('Nem fér oda.'); return false; }
    const wasEq = isEquipped(it);
    busy = true;
    if (wasEq) unequipItem(it.slot);
    c.layout[it.name] = [target.x, target.y];
    refresh();
    return true;
  }
  const rowsOK = (y, h) => y + h <= rows + 3;

  function dropOn(el) {
    const idx = selectedIndex();
    if (idx < 0) return;
    const ok = el.dataset.slot ? moveTo(idx, { slot: el.dataset.slot }) : moveTo(idx, { x: +el.dataset.x, y: +el.dataset.y });
    void ok;
  }

  function quick(idx) {
    hideTip();
    const it = state.character.inventory[idx];
    if (!it?.slot) { select(idx); return; }
    busy = true;
    if (isEquipped(it)) unequipItem(it.slot); else equipItem(it);
    refresh();
  }

  function toast(t) { if (typeof showItemToast === 'function') showItemToast(t, false); }

  function startDrag(e, idx, el) {
    if (e.button !== 0) return;
    drag = null;
    const startX = e.clientX, startY = e.clientY;
    const r = el.getBoundingClientRect();
    const [w, h] = sizeFor(idx);
    const cellEl = document.elementsFromPoint(e.clientX, e.clientY).find(n => n.classList?.contains('gi-cell'));
    const grab = cellEl ? { x: +cellEl.dataset.x - (state.character.layout?.[state.character.inventory[idx].name]?.[0] ?? +cellEl.dataset.x), y: +cellEl.dataset.y - (state.character.layout?.[state.character.inventory[idx].name]?.[1] ?? +cellEl.dataset.y) } : { x: 0, y: 0 };
    let started = false, pointerId = e.pointerId;
    const onMove = ev => {
      if (!started) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 7) return;
        started = true; hideTip();
        const g = el.cloneNode(true); g.className = 'gi-item gi-ghost'; g.style.cssText = `width:${r.width}px;height:${r.height}px;left:0;top:0`; flipFix(g); document.documentElement.append(g);
        drag = { idx, g, dx: startX - r.left, dy: startY - r.top, w, h };
        el.classList.add('is-drag');
      }
      drag.g.style.transform = `translate(${ev.clientX - drag.dx}px,${ev.clientY - drag.dy}px)` + (flipped() ? ' rotate(180deg)' : '');
      const t = targetAt(ev.clientX, ev.clientY, grab);
      drag.t = t; paintTarget(t);
    };
    const onUp = ev => {
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp);
      if (!started) { // a tap: select, or move the selected item here
        if (ev.type === 'pointerup') { select(idx); }
        return;
      }
      const d = drag; d.g.remove(); clearTarget(); drag = null;
      if (d.t && d.t.ok && ev.type === 'pointerup') { const ok = moveTo(idx, d.t.slot ? { slot: d.t.slot } : { x: d.t.x, y: d.t.y }); if (!ok) render(); } else render();
    };
    window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onUp);
  }

  function targetAt(px, py, grab) {
    const els = document.elementsFromPoint(px, py);
    const slot = els.find(n => n.classList?.contains('gi-slot'));
    const it = state.character.inventory[drag.idx];
    if (slot) return { slot: slot.dataset.slot, el: slot, ok: it.slot === slot.dataset.slot };
    const cell = els.find(n => n.classList?.contains('gi-cell'));
    if (!cell) return null;
    const x = +cell.dataset.x - grab.x, y = +cell.dataset.y - grab.y;
    const { fits, occ } = layout();
    const old = state.character.layout[it.name];
    if (old && !isEquipped(it)) for (let j = old[1]; j < old[1] + drag.h; j++) for (let i = old[0]; i < old[0] + drag.w; i++) occ.delete(j * COLS + i);
    return { x, y, ok: fits(x, y, drag.w, drag.h) && y + drag.h <= rows };
  }
  function paintTarget(t) {
    clearTarget();
    if (!t) return;
    if (t.el) { t.el.classList.add(t.ok ? 'is-ok' : 'is-bad'); return; }
    const bag = $('gi-bag');
    hlEl = document.createElement('div'); hlEl.className = 'gi-hl ' + (t.ok ? 'is-ok' : 'is-bad');
    hlEl.style.cssText = `--x:${Math.max(0, t.x)};--y:${Math.max(0, t.y)};--w:${drag.w};--h:${drag.h}`;
    bag.append(hlEl);
  }
  function clearTarget() { hlEl?.remove(); hlEl = null; document.querySelectorAll('.gi-slot.is-ok,.gi-slot.is-bad').forEach(s => s.classList.remove('is-ok', 'is-bad')); }

  // ── Hooks ────────────────────────────────────────────────────────────────
  function wrap(name) {
    const orig = window[name];
    if (typeof orig !== 'function') return;
    window[name] = function (...a) { const r = orig.apply(this, a); try { requestAnimationFrame(render); } catch (e) { console.error('[gi]', e); } return r; };
  }
  window.giArtKey = artKey; window.giSizeOf = sizeOf;   // used by party.js (two-hero inventory screen)
  build();
  wrap('renderInventory'); wrap('renderStats');
  new MutationObserver(() => { if (!overlay.hidden) render(); else hideTip(); }).observe(overlay, { attributes: true, attributeFilter: ['hidden'] });
  // Tapping an item (no hover on a tablet) pins its full tooltip above the action buttons
  function syncSelection() {
    const sel = selectedIndex();
    document.querySelectorAll('#gi-bag .gi-item,#gi-doll .gi-item').forEach(b => b.classList.toggle('is-sel', Number(b.dataset.idx) === sel));
    $('gi-detail')?.querySelector('.gi-tipcard')?.remove();
    const it = sel >= 0 ? state.character.inventory[sel] : null;
    if (it && $('hud-item-panel')) { const card = buildTip(it); card.className = 'gi-tipcard'; $('gi-detail').prepend(card); }
  }
  new MutationObserver(syncSelection)
    .observe($('hud-item-panel') || overlay, { attributes: true, attributeFilter: ['class', 'data-item-index'] });
  if (!overlay.hidden) render();
}
// d2r-hud.js builds the overlay on DOMContentLoaded; this listener is registered after its own
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initGridInventory);
else initGridInventory();
