# Gamebook Platform — Project Memory

A reusable platform for playing Hungarian "Harcos Képzelet" gamebooks in a web browser.
Designed for personal use and as a learning project. Built step by step — ask before large decisions.

---

## Project Goals

- Personal use + learning Claude / vibe coding
- Reusable pipeline: drop in a new PDF → OCR it → play it in browser
- MVP first: playable game, no images, no fancy features
- Clean architecture — 30-40 books may eventually be added

---

## Books

**Mágusok Tornya** (vol. 22) — Jonathan Graves, 1997
- 300 numbered sections (all 300 present)
- Stats: Életerő, Támadási képesség, Védettségi szint, Szerencse, Varázserő
- Race system: Ember (baseline), Felfödi ember, Óriás, Manó, Tünder
- 11 attack spells, 12 defense spells; 16-entry weapon damage table

**A Démon Szeme** (vol. 23) — Anthony Parker, 1998
- 300 numbered sections (all 300 recovered — 06_recover_sections.py + manual patches)
- Same 5 stats, different races: Ember, Barbár, Oggun, Ork, Tündér
- No spell system; different damage table entries
- Two-column OCR layout caused many sections to be merged/dropped — fixed with custom recovery pipeline
- `pipeline/06_recover_sections.py` — splits merged OCR blocks using nav-choice cluster detection
- `pipeline/patch_missing_sections.py` — manually patches 6 sections from screenshots (41, 42, 83, 89, 225, 257)
- `pipeline/07_extract_events.py` — uses Claude Haiku to extract structured events from each section

**Viharűzők** (vol. 24) — David H. Levinhood, 1999
- 300 numbered sections; single-column OCR, clean parse
- Same 5 stats, races: Ember, Félelf, Ork, Törpe (Ork has `varazserő_halve: true`)
- No spell system; formula-based damage table (`rules.damage_table[].formula`)
- **Cipher puzzle mechanic**: 13 sections have `has_puzzle: true` — player clicks letter buttons, game sums values from `rules.puzzle_key`, navigates to that section number; 3 sections use `puzzle_multiplier: 2`
- 95/300 sections have structured events (07_extract_events.py); sec 275 has SHOP event
- 32/49 combat sections have parsed enemy stat blocks

**A Fekete Lovag** (vol. 47) — Alex R. Wermin, 2002
- 300 numbered sections, all 300 reachable; every printed "lapozz a N" has a matching choice (checked by script)
- Read straight from the scan (spreads rendered at ~1560px wide), transcribed to `sections_text.txt`-style text, then `10_apply_rescan.py` + `11_curate_a_fekete_lovag.py` (hand-curated events, dice checks, item rules)
- Same 5 stats but **extra bonus dice** (stats roll 6d6+10 / 4d6+6 / 4d6+6 / 1d6+6 / 6d6+6) and a chainmail (+6 VS, destroyed in sec 160); races Barbár, Oggun, Ork (VE halved), Tündér (+ Ember baseline)
- Spell system with its own 11 attack / 12 defense spells (Tűzlehelet, Villámcsapás, Erősítés/Gyengítés, Empátia Pajzs…)
- Book mechanics needing engine support: `no_magic` foes, `mirror_player` (sec 285 Black Knight copies the player's stats), `player_combat_penalty` (secs 22, 216), `damage_reduction` items (Karpánt), choice `requires` with quantity (3 Éjfekete kő in sec 135) and `requires_absent`
- Known open point: the book only lets the player pick up **two** Éjfekete kő (secs 126, 148) but sec 135 asks for three — see PR notes; the third stone was not found in the scans
- Simplifications: ogre #2's opening magic, Zybal-bogár extra attack on max damage, and the Rondellan tail (−2 TK/VS every 2nd round, simulated as −1 TK per hit) are not simulated exactly

**Megmérgezve** (vol. 26) — David H. Levinhood, 1998
- 300 numbered sections; 297 reachable from section 1 (secs 48, 171, 206 are an orphan trio that nothing in the printed book links to — the twin of 106 / 25 / 188; left as printed)
- Text of secs 1–261 comes from the PDF's embedded OCR (checked with a Hungarian spell-checker, ő/ű and hyphenation fixed); secs 262–300 were read straight from the scan. Source PDF is NOT in the repo.
- Same 5 stats as Mágusok Tornya (4d6+10 / 2d6+6 / 2d6+6 / 1d6+6 / 4d6+6), races Barbár, Oggun, Ork, Tündér (+ Ember), spell tables identical to A Fekete Lovag
- **Poison clock**: every night costs 12 HP and one day (`DAY_PASS` event, `state.flags.days`); after three days secs 175/196 route to the death sections (choice `min_days` / `max_days`)
- Riddle sec 182 (chest word ZHATAR → 110); puzzle table identical to Viharűzők / A Fekete Lovag
- Engine additions (all generic): choice `requires_hp: alive|dead` + automatic death when life runs out outside combat; `DAY_PASS`; event `unless_flag`; dice_check `max` / `trials` / `retry` / `fail_damage` / `go` / `fail`; combat rules `only_magic`, `yield_at_hp`, `enemy_magic` (caster foes with spell points), `enemy_first_round`; items `magic` and `damage_bonus`; combat defeat links ("Ha veszítettél …") now open the printed defeat section
- Simplifications: foe spells always hit and special effects count as a 6-point hit (no defensive spells vs. foes); paid answers (5 / 10 / 25 aranyat per question) and the dice gambling games (secs 152, 289) are text only; the torch delay in sec 38 and the sec 200 bonus attack are not simulated; the loot in secs 141 / 252 is added in full ("ha valamit megtartasz")

**Halálvadász** (vol. 40) — Alex R. Wermin, Cherubion 2001
- 300 numbered sections, 300/300 reachable counting the two riddle answers (sec 32 TÜKÖR → 124, sec 89 missing letters of "Yvassath gron svaaasth" → 115; 115 → 21 → 125)
- Read straight from the scan (Tesseract was far too noisy), transcribed, `10_apply_rescan.py` + `13_curate_halalvadasz.py`; ruleset = Megmérgezve's printed rules, but the prologue's Green-Cloak gifts replace the kit: sword 3-18, light armour (VS +5), antler helmet (VS +4, TK +3, VE +10), necklace, headband, 2-charge wristguard (lizardman form, item quantity = charges), extra 4d6 healing potion
- Mechanics: Pszionata woman (`mental_drain`: even d6 = every stat but luck −1 for good, immune to magic), charpix + rider multi-foe, three-lizardman fights, golem race (sec 207, `chase.race`), lever puzzle (secs 6/74/153/178/297), the sec 166 permanent halving of life, the altar blessing (sec 175)
- Simplifications: the Borostyángyík's spell reflection and regeneration section chain are text only, "Zvarabdra always starts" is only the first round, sequential charpix / lizardman fights (sec 138) run as one multi-foe fight

**Rémkirály** (vol. 41) — Alex R. Wermin, Cherubion 2001
- 300 numbered sections, 300/300 reachable; sec 104 is a random jump (`random_jump`: 3d6, even → 104 − sum, odd → 104 + sum); sec 96 prints no route for being caught
- `14_curate_remkiraly.py`: cursed dagger (sec 42, `DRAIN_START`: 1 life per new paragraph), the knight's key and the Repülés ring gate choices, genie wishes (secs 13/120/200/229), spell-casting foes (`enemy_magic`), `only_magic` golems, magic-immune skeleton warriors, sand horror (`fixed_weapon_damage` 1), regenerating werewolf, sec 81 stripped state (VS set to 6, restored in sec 93)
- Printed link errors corrected (checked on the scan): secs 15 and 75 print win/defeat the wrong way round (15: win 115, defeat 232; 75: win 9, defeat 112, where 115 and 9 are the deaths), so the targets are swapped in `14_curate_remkiraly.py`. Secs 184 and 195 print a non-lethal defeat (wake up at the gate / rescued): choice `survive_defeat: 1` continues at 269 / 168 with 1 life point instead of the defeat screen (generic engine field, used by `showDefeat`)
- Simplifications: spider poison (secs 23/142) not simulated, the Lícs casts every round (printed: every second), genie wishes are repeatable, +3 luck is not capped at 12

**A Halálontúli Király** (vol. 44) — Wallace G. Archer, Cherubion 2002
- 300 numbered sections, 300/300 reachable counting the riddle answers (sec 299 HOLD → 72; secs 3 and 77 HARB DORAE → 153)
- Prologue raises the base rolls (ÉP +3d6, TK +2d6+6, VS +1d6+10, VE +1d6+10 — applied as permanent events of sec 1), special armour absorbing 2 per physical wound (`damage_reduction`), sword 2-12 (if either initial die is 6, add another 2d6 once)
- `15_curate_a_halalontuli_kiraly.py`: bridge race (sec 167, `chase.race` with `fall_rate`), magic puddles (secs 179/201, `mirror_sign` −1), dice checks with 3d6/5d6/6d6 sums, magic-immune foes, caster foes
- Printed oddities left as printed: sec 260 offers only two of its three mirror choices, sec 262 ends with 281 where the identical sec 126 has 218
- Simplifications: giant-spider 2-point permanent bite loss, exploding magic items (6/35/59/132/157/178/298), gem recharge costs and the luck test +2 of sec 150 are text only

**A jégmező harcosa** (vol. 38) — William McGregor, Cherubion 2000
- 300 numbered sections, 300/300 reachable by printed links (no riddles in this book); read straight from the scan, transcribed, `10_apply_rescan.py` + `18_curate_a_jegmezo_harcosa.py`
- Rules pages are identical to Megmérgezve's (stat rolls 4d6+10 / 2d6+6 / 2d6+6 / 1d6+6 / 4d6+6, races Barbár, Oggun, Ork, Tündér (+ Ember), spell tables, damage table, kit: sword 1-6, 12 HP potion, 20 gold + 5 silver), so `rules.json` is Megmérgezve's with the Hóbarbár prologue. The printed "roll a 1 on a life die: roll it again once" rule is not implemented
- Mechanics: the bone staff (`Csontbot (zafír nélkül)` → `Csontbot (zafírral)`) and the sapphire gate the "Ha nálad van a bot" branches; fire ring (`Tűz gyűrűje`) gates the hot-spring branches (secs 52/197/272); horns / whistle gate the final sec 161 (`requires_any`); map, cubs, owl beak, the shaman's advice are items; six printed defeats are survivable (`survive_defeat`: secs 9, 34, 54, 185, 216, 264); life losses use the book's damage table formulas (3-18 = d6*3 …)
- Simplifications: history branches that are not about an item ("ha már jártál …") stay as open choices; Kargor's healing potion, the demon wolf's TK−2 bite, the Smaragd piton's poison (folded into 2-7 damage), the owl chief's spell (sec 140), the free arrows of secs 124/258, the giants of sec 58 attacking one at a time and the breastplate's ice blast are not simulated; four warriors (secs 124/258/264) are two slots with double HP; the Szellem (secs 157/246) costs 1 life per hit instead of a random permanent stat point; sec 233's three crossbow shots are one 3d6+3 loss; the falls of sec 248 cost life only on the first visit; 5d6 gold is the average 17; the luck potion has no action
- Printed oddities left as printed: the hero fights with a "csatabárd" but the kit lists a sword; secs 8 and 20 are the same text with different choices; sec 161 asks for the giants' horn "or" the Owls' whistle while the book hands out the horn at the Owls (160) and the whistle at the giants (189); sec 300 says "the horn and the whistle"; sec 283 prints "lapozz a 54-re" (not "az 54-re")

**Őserők ura** (vol. 52) — Winston Northenlight, Cherubion 2004
- 300 numbered sections, 300/300 reachable (the four realm exits and the sphinx pages 6…120 are reached through the realm-code product, see below); read straight from the scan (spreads at ~1594 px), transcribed, `10_apply_rescan.py` + `19_curate_oserok_ura.py`. `pipeline/17_audit_item_choices.py --report` must stay at 0 changes.
- Rules pages equal Megmérgezve's (4d6+10 / 2d6+6 / 2d6+6 / 1d6+6 / 4d6+6; races Barbár, Oggun, Ork, Tündér (+ Ember); attack and defence spell tables, damage table). Start kit differs: 7 × Étel és ital and one Gyógyital (12), **no weapon** (bare hands = 1 point, `rules.combat.unarmed_damage_range`) and **no spellbook** (a lizard stole it, sec 300 hands it back).
- The mage apprentice masters four realms: Víz (code 2, sec 200), Föld (3, 210), Levegő (4, 220), Tűz (5, 230). Exit sections 46 / 279 / 280 / 118 carry `realm_code`; the engine stores the codes in `state.flags.realms` and offers only the product of all finished codes (2, 3, 4, 5, 6, 8, 10 … 120). The data lists every possible product as a choice so the section map stays complete; sec 120 → 95 (final quiz, Levegő = 268 → 300).
- Spells are learned, not owned: `rules.learned_spells` + inventory items with `spell: true` (Fagysugár and Jégfal sec 257, Nagy Tüdő sec 203, Fullasztás sec 160, Tűzlehelet sec 63, Tűztükör sec 284; Föld has none). Only known spells appear in the spell picker, spellbook and defence prompts; branches such as "Ha ismered a Fagysugár varázslatot" use `requires`.
- Generic engine additions made for it: choice `before_combat` (offered above a fight, hidden after the win: item/spell branches and "flee" lines), ITEM_GAIN `optional: true` (button, sec 116 Szelek Ura's dagger), ITEM_LOSE `choose_one_of` (pick the magic item to throw into the moat, sec 88), item `luck_cycle` (the horseshoe: every 5th Luck test rolled, first three succeed, fourth fails, auto results cost no luck), `periodic_attack` option `temp: true` (stat loss until the fight ends, sec 172), extra choices after a luck test's success/failure pair stay as buttons (sec 124), curation field `keep_open` (skipped by the item-branch audit).
- Simplifications: spell branches cost no Varázserő; mid-fight flee lines (secs 17, 141, 172, 197) are offered before the fight only and the free foe attack is not simulated; the Jéglény (sec 251) is a plain fight (its immunity to everything but Tűzlehelet / Tűztükör is not simulated); the wasted spell before the Tűzdémon (secs 69 / 147) costs nothing and only forbids further spells; sec 139 has no "only one of the two items" rule (printed branches are both / neither).
- Printed oddities left as printed: sec 191 says "Nagy Levegő" (= Nagy Tüdő); the giant penguin has 14/6/12 in sec 17 but 34/6/22 in sec 197; the wendigor 22/12/8 in sec 70 but 28/22/16 in sec 108; secs 9/56/191 print the left-door link without "Ha" (added as a choice); the printed quiz of sec 99 / 256 is plain choices.

**A Sárkány vére** (vol. 53) — Garry Hamilton, Cherubion 2005
- **302** numbered sections (301 / 302 are printed patch sections); the game **starts at section 24** (`rules.start_section`, the prologue ends "Lapozz a 24-re!") and the victory ending is 157 (`rules.final_section`). 302/302 reachable counting the sec 21 riddle
- Read straight from the scan, transcribed, `10_apply_rescan.py` + `20_curate_a_sarkany_vere.py`; rules = the standard Cherubion set (4d6+10 / 2d6+6 / 2d6+6 / 1d6+6, no races, no spells); kit 7 days of food, 12 HP potion, 15 gold, winged amulet; the book prints no weapon, so a plain sword (1-6) is assumed
- Mechanics: three keys (Jégkulcs / Homokkőkulcs / Ezüstkulcs) and the sec 106 door; the key order puzzle (sec 239: jég, ezüst, homokkő → 179, other orders cost 8 life or end in 295); the riddle of sec 21 ("count the letters of the witch's name, times five": Kilenc → 30; `puzzle_answer` + `puzzle_unit_value` 1 + `puzzle_multiplier` 5); feather / flask / ointment / medal / carpet / falcon potion item branches; the Harcos nő's ward (−3 per wound), the shaman and ice giant yielding at 15 / 6 HP
- Generic engine additions: `rules.start_section`, `rules.final_section`, saves up to section 999, puzzle navigation bounded by `total_sections`, section `puzzle_unit_value` (every letter counts the same), combat rule `survive_rounds` (victory once the player has lived through N rounds); `generate_section_map.py` starts its search at `rules.start_section`; the inverse of the three-key requirement is explicit (`requires_not_all`)
- Simplifications: the winged amulet's three returns and the sec 104 flask check are text only, sec 241's three luck tests are text only, the "three keys" death route of secs 87 / 276 stays an open choice when the keys are held, cheese and the healing potions of secs 226 / 275 are notes

**Achievements (Dec 2026, `achievements.js` + `achievements.css`, loaded after party.js)** — every book has `books/<id>/achievements.json` with exactly **7** book-specific trophies (no death screens, no counters, no "% of sections" types). Entry: `{id, title, desc, icon, spoiler, when}`; `when` keys (all must hold): `visit` (section or list, from `state.history`), `item` (name, list, or `{name, qty}`, carried by any hero), `win` (a fight was just won against a foe whose name contains the text), `finish` (current section is `rules.final_section`). `spoiler: true` entries show as "???" until unlocked. Unlocks live in `localStorage.hk_achievements` (`{bookId: {achId: timestamp}}`), checked after `loadSection`, `addItemToInventory` and `combatVictory` (wrapped, game.js untouched). UI: toast, a floating 🏆 button in the game screen (the D2R theme hides the sidebar buttons), a `🏆 n/7` chip on each book card. A new book needs its own `achievements.json` (7 entries; item and enemy names must match the data exactly).

**A mágus küldetése** (vol. 25) — William MacGregor, Cherubion 1998
- 300 numbered sections, 300/300 reachable counting the sec 116 riddle (GÖDÖR: G2+Ö22+D3+Ö22+R8 = 57, "add hozzá 100-at" = sec 157, the Lovag fight; fail 129). Read straight from the scan, transcribed, `10_apply_rescan.py` + `21_curate_a_magus_kuldetese.py`. `pipeline/17_audit_item_choices.py --report` is at 0 changes.
- Rules pages equal Megmérgezve's (4d6+10 with the "reroll a 1 once" rule / 2d6+6 / 2d6+6 / 1d6+6 / 4d6+6; races Barbár, Oggun, Ork, Tündér (+ Ember); spell tables, damage table, kit with 5 torches). The riddle key table is this book's own (H = 7, Ó = 19; the book's worked example "H 26, Ó 29" contradicts it and is left as printed).
- The hero is Elmérna, a female mage apprentice. Skills ("jártasságok": Vakharc, Rejtőzés, Tündér nyelv ismerete, Csapdakeresés, Nyomolvasás) and story state the Kalandlap would hold ("Követted a kopaszt", "Elmondtad a templomban a házat", "Jártál az őrszobán", "Kérdeztél a rablókról", "Kővé dermedtél", "A harmadik pap megszökött", "Migafren megölte a harmadik papot") are note items that only gate branches.
- Generic engine addition: section field `puzzle_offset` (riddle target = letter sum × multiplier + offset; `generate_section_map.py` follows it). Game.html `game.js` version bumped.
- Companions are not simulated in combat: Migafren (bone horn `Csontkürt`, four blows: sec 23, then secs 34 / 194 each consume one, sec 128 breaks it) and Dorina (secs 92 / 93 / 119 / 228) only open their printed branches; sec 34 is two kobolds instead of the pack, sec 175 (tiger vs priest) is a 1d6 check, sec 194 has no fight.
- Simplifications: six kobolds fighting four at a time = four slots with 36 / 36 / 18 / 18 life; the Lovag (attacks every second round) has halved damage; Légy does not destroy magic items; giant spider luck-on-hit = 2d6 = 7 kills; "Jégpajzs" (secs 8 / 31 / 282) is the table's Jégfal (6 VE), Krill Pajzsa (sec 271) 4 VE, no activation roll; sec 69's three throws are one 1d6 check; sec 263's door-or-sword is a 50 % check; the Óriáserő ital, the sec 145 weapon price and the Gyógyital doses have no own action; the luck potion (sec 71) is drunk at the spot only.
- Printed oddities left as printed: "lapozz 98-ra / 105-re / 238-ra / 232-re" without article (secs 39 / 11 / 64 / 126, `10_apply_rescan.py` accepts it now), "a 58-ra" / "a 52-re" / "az 265-re", secs 14 and 18 are near-duplicates, sec 60 asks for "1-3 koboldot kockadobással", sec 93 repeats the sec 16 chase luck test.

**Sólyomlovag** (vol. 30) — William MacGregor, Cherubion 1999
- 300 numbered sections, 299/300 reachable by printed links; **sec 100 ("Legyőzöd az emlékfalót") has no incoming link in the printed book** (secs 97 / 287 send the win to 162), left as printed. Read straight from the scan, transcribed, `10_apply_rescan.py` + `22_curate_solyomlovag.py`. `rules.json` is Megmérgezve's (same rolls, races, spells, damage table, kit; sword 1-6) with this book's prologue.
- Story: the sword Yvorl teleports the hero to Mytherón / Miterónia to hunt the snake mage Aspis; companions (Huarr, the three fire-camp adventurers) are marker items (`Huarr (társ)`, `Három kalandor (társak)`, `Tábortűznél találkoztál velük`, `Ujjatlan férfi (megismerted)`, `Katonákkal már harcoltál`, `Égő mécses`, `Sárkány pecsét`) used by the printed "ha veled van / ha már találkoztál" branches (secs 3, 73, 84, 158, 171, 213, 237, 244, 251, 290).
- Generic engine addition: `dice_check.add_stat` (stat key added to the roll, e.g. 2d6 + támadási képesség against a printed defence): secs 74 / 89 / 101 "harci dobás" (threshold = defence + 1).
- Simplifications: companions do not fight (sec 286 uses the hero's share of 2 soldiers, sec 195 simulates only the ogre); the Emlékfaló is a plain 25 HP fight (per-round luck tests not simulated; losing = amnesia ending 43); the sec 28 priest's sparks are a d6+4 first-round loss; the Árnyék (sec 120) has doubled HP instead of halved sword damage and drains 2 TK per hit; sec 263's TK −5 is permanent (healing does not undo it); luck / invisibility potions and the fire-damage ring are notes; secs 49, 134 stay open choices.
- Printed oddities left as printed: "az 104-re" / "a 54-re" grammar slips; sec 74 gives the ghost hand "támadási képesség 15" (used as its defence); sec 136's failed luck test leads to 7; sec 189 and 227 describe the wand differently.

**Kínok Kínja** (vol. 46) — William McGregor, Cherubion 2002
- **305** numbered sections (301-305 are printed after the "300"); starts at 1, victory ending 305; 304/305 reachable by printed links — **sec 159 is a copy of sec 157 and nothing in the printed book links to it**, left as printed. Read straight from the scan (spreads at ~1560 px), transcribed, `10_apply_rescan.py` + `26_curate_kinok_kinja.py`. `pipeline/17_audit_item_choices.py --report` is at 0 changes. `tools/qa/kinok-kinja.cjs` is its regression test.
- Rules pages equal Megmérgezve's (4d6+10 with "reroll a 1 once" / 2d6+6 / 2d6+6 / 1d6+6 / 4d6+6; races Barbár, Oggun, Ork, Tündér (+ Ember); spell and damage tables; kit 5 torches, 7 days of food, 12 HP potion, spellbook, sword 1-6, 20 gold + 5 silver). The rules chapter prints the letter cipher table, but no section uses a riddle (`rules.puzzle_key` is Viharűzők's identical table). Bare hands = 1 point (`rules.combat.unarmed_damage_range`).
- Story: a druid apprentice sails for the Jidor islands to find Le Fleuer's sword; ring of the dwarf (`Sárkánygyűrű`), the little chest (`Ládika`, absorbs magic while open; its owner's advice `A ládika gazdájának tanácsa` decides sec 114 / 234), the transformation potion as markers (`Sötét tünde alak`, `Átalakító ital (azonnal megittad)`), strength belt (`Óriáserő öve`, damage_bonus 5), guard cloak, dead-guard marker.
- **Stripped states**: secs 64 / 116 / 118 / 146 / 156 / 263 / 265 / 268 take everything but the chest and leave a dagger (2-4); sec 204 takes everything; sec 289 gives the dagger.
- Generic engine additions (all data fields): combat rules `player_attacks_twice`, `player_damage_range` {range}, `penalty_after_first_attack` {stats, reason}, `first_hit_absorbed`, `mirror_images` {count}; `periodic_attack` option `parity` ('even'/'odd', a d6 decides; with `temp: true` + `stats: {eletero: N}` the life comes back after the fight); dice check `against_stat` + `add` (2d6 + 15 against the player's own VS); any event may carry `unless_item: [names]` (skipped when a hero carries one of them).
- Simplifications: the Langle ring's two further uses (4-24), the insect statue ally (sec 162), the dwarf's magic dagger (+3 underground, melts at once), the cone for the cabinet of sec 217, sec 103's confiscation, the dwarf's absorbed magic (secs 21 / 168) are text only; the Lélekör (sec 250) casts only spells and flees when its 35 magic points are gone; sec 252 at 0 life ends the run (no potion rescue through sec 20); the half-orc riders of sec 278 are four; the ghost costs 2 life and 1 maximum life per hit; sec 246's mental attack is read as temporary.
- Printed oddities left as printed: sec 111 sends "accept" to 185 (a sacrificial-altar death); secs 8 / 30, 157 / 159 and 24 / 137 / 232 / 160 / 277 / 285 are near-duplicates; the sec 21 / 168 dwarf and the "unknown dagger" of sec 12 follow the printed numbers.

**Kristálykoponya** (vol. 39) — Alex R. Wermin, Cherubion 2001 ("A Káosz világa")
- 300 numbered sections, 300/300 reachable counting the riddles. Read straight from the scan, transcribed, `10_apply_rescan.py` + `24_curate_kristalykoponya.py`. The PDF has no front cover, so `images/cover.jpg` is the crop of the back cover (blurb + series logo). Rules pages equal Megmérgezve's (4d6+10 / 2d6+6 / 2d6+6 / 1d6+6 / 4d6+6; races Barbár, Oggun, Ork, Tündér (+ Ember); spell tables, damage table, puzzle key); the prologue replaces the sword with a mace (2-7) and hands out the notched wand (`Rovátkolt pálca`, text-only: breaking it ends in prison = death sections 80 / 222 / 245 / 295).
- Story: Khittara desert, the guide is dead, the hero has to find the Kristálykoponya (golden golem + `Gólemek Könyve`, sec 287 → 244 → 300). Riddles: the Rémkirály (secs 130 / 206) asks three questions at once (`puzzle_answer` is a list: Hold → 72, felhő → 109, árnyék → 147), each section hands out a crystal ball (`Kristálygömb (2/1/3)`), three balls → sec 20 → 213; sec 75 Shimosusi (nine letters, `puzzle_offset` 1) = 150, sec 160 AARAUNNUARA = 204. Wrong answers: 6 → 79 (Varázserő burned for good) / 189 (`Rémkirály átka`, every luck test fails) / 56 (death).
- Altar of sec 21: three missing parts (crocodile woman's `Deformált kőkoponya`, Yamahrin's `Egyszarvú kőkoponya`, the heavy `Szarvas koponya szobor` of sec 201: TK/VS −3 and +1 initiative while carried; sec 43 takes them off the hero). 3 parts → 99 (ÉP +1d6+3, VE +6, TK/VS +3 for good, luck to max), exactly two → 190, one → 238, none → 291; the same statue is the offering for the dark being (secs 31 / 107 / 236). The book names only the crocodile woman and Yamahrin as sources of parts; reading the statue as the third part is the only way sec 99 can be reached.
- Items: homokszín köpeny (VS +10) / homlokpánt (VE +10) / `Elefántcsont pálca` (10 charges, fireball 15) from the chest of sec 280 (costs a torch; the key touched barehanded, sec 84, withers the hand: ÉP −6, TK −5, VS −4 for good), 2 × `Gyógyital (15 ÉP)` (sec 226), `Beszéd a Holtakkal (varázslat)` (sec 234; secs 47 → 7 / 173), `Lebegés varázsital` (sec 220, used in 247), `Elűzetés (tekercs)` (sec 145, read in 193), `Törpe láncing` (sec 158, VS +10, −2 per wound), `Varázskard` 5-10 that always wins initiative (sec 90), the cursed sword 3-18 (secs 141 / 160, optional pickup that drops every other weapon), sec 191 (both balance pans emptied) wipes the whole kit except the spellbook and one torch.
- Foes: Yamahrin (55/33/44, 3-18 + a 2-12 horn every second round), crocodile woman, witch (40 MP then claws; sec 163 also −6 life and VS halved for the fight), the invisible wizard (50 MP, then staff 3-6; the "hit him blind" check of secs 185 / 297 is a match-two-rolls dice check, −5 life per try), Behemót, Szörnylovas, Iszaplakó (immune to attack spells), nomads, six skeletons. The Rémkirály himself is no fight.
- Generic engine additions: ITEM_LOSE `all_except`; item fields `luck_fails`, `initiative_wins`, `initiative_bonus` (`initiativeEdge()`, solo and party), `wand` {name, damage} (item quantity = charges, 🔥 button in the combat actions, fixed damage, no roll, magic-immune foes waste it); optional pickups with `drops_other_weapons`; STAT_CHANGE `floor`; choice `go_back` (target = the section visited before this one); puzzle sections also render their own `choices`; dice_check `match` + `cost_each`; `periodic_attack` damage may be a printed range; `player_combat_penalty` `halve` list; `generate_section_map.py` takes a list in `puzzle_answer`.
- Simplifications: the crocodile woman's "varázserő 20" is unused (the text only has her bite); the gate spells of secs 7 / 169 / 299 cost 4 Varázserő when the hero still has it (never below 0); sec 11's "ha sikerült idetolnod olyan tárgyat" and the benches of sec 44 stay open choices; the Elűzetés scroll is used up when read; in party fights the first-strike items count when any hero carries them.
- Printed oddities left as printed: secs 23 / 139 list "északra … keletre … és északra"; secs 130 / 206 print the third riddle cut off (`Harmadik találós kérdésem: „`), the third answer (árnyék) comes from sec 56; sec 3 offers a "nyugati" door to 176; sec 5 mentions "az őr eltüntetése" without a guard; sec 13 (killing the guard) is a death page; the rules page's worked example for the cipher (H 26 + Ó 29) contradicts the key table (Ó = 19).
**A Rettegés Erdeje** (vol. 45) — Garry Hamilton, Cherubion 2002
- 300 numbered sections, 300/300 reachable counting the three riddle answers and the prologue (the prologue links 28 = walk on and 112 = attack the guards, a death page nothing else links to). The game **starts at section 28** (`rules.start_section`), the ending is 176 (`rules.final_section`). Read straight from the scan, transcribed, `10_apply_rescan.py` + `25_curate_a_rettegesek_erdeje.py`; `pipeline/17_audit_item_choices.py --report` is at 0 changes. Work files: project files `gamebook-45/`.
- Rules pages = Megmérgezve's (4d6+10 with "reroll a 1 once" / 2d6+6 / 2d6+6 / 1d6+6 / 4d6+6; races Barbár, Oggun, Ork, Tündér (+ Ember); riddle key table identical). The prince keeps the spellbook, so the kit has **no spellbook** (sword 1-6, 5 torches, 7 days of food, a 12 HP potion, 20 gold, 5 silver, small gear).
- Story: six trophies (Vaddisznóagyar, Sárkánykarom, Rubinszobor, Óriás fülbevalója, Kentaur pajzsa, Fehérarany nyakék) are checked in sec 64 (all six → 273 → 176, else 121 death). Riddles: sec 155 HOLD (letter sum 72; `puzzle_answer`), sec 72 SZŐLŐ + 12 = 84 (`puzzle_offset`), sec 84 KAKAS + 1 = 53; failure 196 (death).
- Altar of Aery: an item offered in sec 164 comes back with the sword in sec 212 (`ITEM_LOSE choose_any` + `pledge` + `marker`, `ITEM_RESTORE`); a blood drop (sec 95) leads to sec 20 (sword, full life, `Aery áldása` −2 per foe wound); the two green eyes (sec 261) lead to sec 87 (−15 life, −5 attack / defence for good); marker items (`Áldozat: tárgy`, `Áldozat: vércsepp`, `Aery kegye`) drive secs 299 / 4 / 181 / 88.
- Generic engine additions: dice check `vs_stat` (3d6 not above the stat) and `climb` {fails: [choice idx…], go} (up to three 3d6 rolls, the first sum above the stat picks the route, secs 30 / 165 / 219 / 290); luck test choice field `luck_fail_from` (the failed test's route depends on the previous section, sec 113); ITEM_LOSE `all_except` (robbers: `@weapon` keeps weapons, secs 97 / 107 / 188), `choose_any` / `pledge` / `marker`; event `ITEM_RESTORE`; items `combat_buff` {stats, foe_damage_cut} (Vasfű magja, one fight) and action `paralyze` (Varázspálca, kills a lone foe); combat rules `win_after_kills` {count} (rizghírek secs 197 / 254, with `max_attackers` 4) and `player_yield_below` {fraction} (robbers sec 217: the fight ends below half of the maximum life, `survive_defeat: 'keep'` continues with the life you have); an enemy `damage` may be a dice formula ("2d6", "3d6", "2d6+2"). QA: `node tools/qa/a-rettegesek-erdeje.cjs`.
- Simplifications: the female centaur (sec 243) yields at 9 life and sec 24 goes on with her at 9 life plus the young centaur; sec 70's −3 attack / −2 defence "until healed" counts for that fight only; the Varázspálca also works in any fight with one foe (printed: only against the boar / "one use"); the Vasfű magja lasts one fight (printed: ten minutes); the −2 wound reduction of sec 20 is a separate item.
- Printed oddities left as printed: sec 225 prints two of its links without "Ha" (59 jump, 267 back); sec 281 "lapoz", sec 143 "143-ba", sec 260 "244-re" without article (fixed in the transcript); sec 90 says "Vylonba"; secs 20 and 212 are near-duplicates (only 20 gives the −2 wound reduction); sec 84 "adj még 1-et"; the dragon, zombie and giant print both a range and a dice formula (formula rolled as printed).

**Engine additions for these three books** (all generic, no styling or layout touched): combat rules `mental_drain` (psionic strike: even d6 = every stat but luck −1 for good) and `fixed_weapon_damage`; `chase.race` (round-by-round race with `target`, `lead`, `gap`, `fall_rate`, `escaped_idx`); section `random_jump` (3d6, even → base − sum, odd → base + sum); events `DRAIN_START` / `DRAIN_STOP` (life lost on every new paragraph, e.g. a cursed dagger); `STAT_CHANGE` options `set_to` and `mirror_sign`; combat defeat links also match "legyőztek".


**Audit fixes (items and monster rules, Dec 2026)** — `pipeline/16_audit_rules.py` (idempotent, run after the curation scripts 10–15 because those rebuild their books) adds the missing rules to Mágusok Tornya, Viharűzők, A Démon Szeme, A Fekete Lovag, Megmérgezve, Halálvadász, Rémkirály and A Halálontúli Király. Report: project files `audit/items-and-monsters-audit-2026-12-21.md`.
- New generic combat rules (`COMBAT` event `special_rules`): `auto_hit` {amount}, `periodic_attack` {every, damage, stats, needs_hit}, `death_roll` {total}, `max_hit_drain` {stat, amount}, `attack_damages` {list}, `permanent_part` {amount}, `consecutive_hits_to_lose` {count}, `poison_on_hit` {id, amount}, `first_after_hit`, `extra_attack_on_max`, `reflect_spells`, `skip_first_round`, `first_round_bonus` {roll, damage_mult}, `player_first_round`, `player_damage_penalty` {amount}, `player_stunned` {rounds, vs_penalty}; `enemy_magic` takes `rounds: 'odd'|'even'`.
- **Foe rules from the text (Dec 22, `pipeline/23_audit_foe_rules.py`, idempotent, run after 16/17):** new generic `COMBAT` rules `ally_damage` {every, amount | roll, name} (companions wound the foe), `attacks_you_on` {die, min} (solo only: otherwise the foe attacks your companions), `enemy_first_attack` {tk, damage_mult}, `charged_attack` {name, damage, charges} (first N attacks use that damage, e.g. spells that need a hit roll), `luck_on_hit` {stat, amount} (every hit forces a luck test, a failure costs the stat until the fight ends), `attacks_last` (all foes attack last = the player strikes first), `enemy_regenerate` {per_round}, `enemy_magic` {also_weapon}; enemies may carry a `note` (shown in the combat window). All of them run in solo and party play (computer rolls in party fights).
- **Text hiding (render time only, `stripEnemyStats` / `stripShopList` in game.js):** shop price lists, foe stat blocks, plain damage sentences and every foe-ability sentence whose rule kinds are *all* backed by a COMBAT rule of the section (`ENEMY_RULE_CLASSES`) are removed from the section text, because the combat window (`enemyRuleNotes`) shows them. Parentheses that only repeat a player penalty are removed when the section has a `player_*_penalty` rule (the combat log lists it). A rule that has no data rule stays in the text on purpose.
- **Round two (Dec 22, same script, `printed_rules_round_two`):** generic `COMBAT` rules `attacks_every` {every, tk_bonus, only_with_allies}, `rear_attack` {tk}, `max_attackers` {count, rotate}, `heal_at_half` (potion turn), `vs_after_hit` {vs}, `luck_gauntlet` {fail_goto} (a luck test every round once the foe has grabbed you; failure leaves the fight to `fail_goto`; the choice is flagged `combat_fail_only` and hidden on victory), `destroys_magic_item`, `bonus_damage_on_hit` {parity, damage, name}, `scripted_spell` {round, mp, caster}. Used in A mágus küldetése 155/157/211/82/286, Sólyomlovag 97/287/197, A jégmező harcosa 58/70/279/140/150/163.
- **Round three (Dec 22, `printed_rules_round_three`):** generic `COMBAT` rules `foe_first_always` (the foe wins every initiative: Halálvadász 205/251), `joins_round` {round} (reinforcements; they arrive after the previous enemy phase, or at once when nobody else is left) + `skip_first_round` {reason} (A mágus küldetése 94), `ranged_arrows` {arrows} (the archer of A mágus küldetése 25/91/191 shoots one arrow per round and cannot be targeted until they are gone, then fights with the sword the next round; the player waits when he is the only foe), `random_stat_drain` {stats, amount, death_at_zero} (jégmező 157/246 Szellem: d6 picks life / attack / defence, a stat at 0 = death, hit damage 0-0), `spell_immunity` {except} + `foe_spell_attack` {spell, defense_halves} (Őserők ura 251 Jéglény: only Tűzlehelet / Tűztükör work, its blow is a Fagysugár that Tűztükör halves), `ally_fighters` {allies, turns_hostile} + `targets_ally` + `dormant` (Sólyomlovag 195: Pallosos ember and Varázsló hit the Ogár with their own stats, the Ogár hits the Varázsló while he lives; when he falls the Pallosos ember becomes a foe with his remaining life; the fight is won when every active foe is dead). Allies show in a "Szövetségeseid" panel (`allyRowsHtml`, solo and party).
- **Readings chosen for unclear text (easy to change in `23_audit_foe_rules.py`):** Őserők ura 251 uses the stat block 2-12 as the Jéglény's damage (the text says its spells do d6); the archer of A mágus küldetése is out of reach while he has arrows (the book says he fires from a rooftop) and descends the moment the last arrow is shot.
- **Still only in the text (no engine rule):** Sólyomlovag 28 (spell with a luck branch); Őserők ura 70 (player event) and Viharűzők 241 (cursed bracer, item effect) stay visible on purpose; A mágus küldetése 139/183, 147, 118/182/198, 284 (potion buff), 208; Halálvadász 251/205 are done.
- New item fields: `hit_drain_enemy_tk`, `spell_halve`, `spell_negate_once`, `no_auto_equip`, `action: 'bloodburn'`; `slot: 'ring'` exists. `damage_bonus` / `damage_reduction` count only for carried non-slot items and worn slot items (`activeItems()`).
- `REST` restores to base plus the bonuses of worn items (`wornStatBonus`). The sec 1 starting kit passes every item field. `calcDamage` clamps table results to the printed range.
- The combat UI has no flee button, so `no_flee` is moot. The Élőhalott öregember / Halálhozó of A Démon Szeme and the Viharűzők casters use the book's attack-spell table (the books print no list). Printed but not simulated: Mágusok Tornya Varázsgyűrű / Karpánt / Kötél / Ló have no mechanical effect in the text either; Viharűzők sec 211 Őrdémon "nagyon gyors" has no precise rule.

**Item-branch audit (Dec 2026)** — `pipeline/17_audit_item_choices.py` (idempotent, run last, after 10–16) makes the printed "Ha van nálad X / Ha nincs" branches exclusive in all books. Generic choice fields: `requires_any`, `requires_mp`, `requires_mp_lack`, and `requires_absent` entries may be `{item, qty}`. `renderChoices` hides a locked item branch when its itemless twin is printed next to it. Added items: Fekete üvegcse (A Halálontúli Király secs 251/293). Not covered: A Fekete Lovag sec 88 (horse is story state, not an item), A Halálontúli Király secs 59/157 (count of magic items), Viharűzők sec 99 (Semlegesítés is not in that book's spell list).


**DM mode (Dec 2026)** — new-book button asks solo / Mesélő (DM) mode (`state.dm`, saved in the slot as `dm`). The DM reads, the kids choose and roll real dice, the DM taps them in on an on-screen dice pad (`openDicePad`), "Gép dob" lets the computer roll. A button turns the page 180° (`body.dm-flipped`) so the kids opposite can read the HUD; the pad un-flips while open.
- **Dice rule for engine code:** every roll goes through the generators `rollDiceG` / `d6G` / `roll2d6G` / `rollFormulaG` / `rollDamageG` / `rollFormulaDetailedG` / `calcDamageG` (`yield*`), driven by `runDice(gen)` from a click handler or timer (`runDiceP` inside async code). Outside DM mode a generator finishes synchronously with a computer roll, so solo play is unchanged. Set `diceLabel` first to name the roll on the pad. Never add `Math.random()` dice.
- The sync wrappers `rollDamage` / `rollFormula` / `calcDamage` / `rollDice` use a browser `prompt()` in DM mode. They are only for places that cannot wait (STAT_CHANGE formulas on entering a section, combat set-up rolls).

**Party mode (Dec 2026, `party.js` + `party.css`, loaded after game.js)** — new-book dialog offers solo, the old DM mode (screen flip) and "Mesélő + gyerekek (csapat)" with **1, 2 or 3 heroes** (`data-mode="party:N"`, `loadBook(book, null, 'party:N')`, `state.partySetup.count`). The DM (iPad, no flipping) plays the book to the kids with their own heroes. Everything below works for N = 1..3: hero bar (`--n` columns), foe target buttons per living hero (computer pick = d6 over the living list), N-column inventory / trade screen (give buttons per other hero, `data-to`), counterspell offers to the target then every other hero; saves with 1..3 heroes load (old 2-hero saves too). The 1-hero party overlaps the old DM mode (there the kids roll all dice and the page flips); both are kept for now.
- `state.party = {heroes:[char, char], active}`; `state.character` always points at the active hero, so all old code keeps working. `allHeroes()` / `partyAllDown()` live in game.js; party.js swaps `state.character` (`withHero`) and wraps globals the way d2r-hud.js does (`loadBook`, `startGame`, `applyEvents`, `loadSection`, `renderCombatUI`, `showPlayerTurn`, `showEnemyTurn`, `rollInitiativeG`, `combatVictory`, `offerDefenseSpell`, `renderStats`, `updatePlayerHpBar`...). Saved in the slot as `party` (`character` = the active hero). Solo and plain DM mode are unchanged (`state.party` is null).
- Creation: both heroes enter a name + race, stats are rolled by the computer (`state.partySetup`, `diceAuto`). Both get the starting kit at section 1. Inventories are separate; choices with `requires` / `requires_absent` count the whole party (quest items shared); found items go to the hero whose tab is selected in the hero bar (`#party-bar`, sticky on top); stat changes / REST hit both heroes; at 0 life outside a fight a hero wakes up with 1.
- Dice: in a party fight the computer rolls everything except the attack roll, which the DM types in on the dice pad (`kidsRoll` one-shot flag; `computerRolls` rule in `rollDiceG`). Outside fights only the book's tests (luck, dice checks, puzzles) use the pad, section-entry stat rolls are computer rolls (`diceAuto`).
- Fight: initiative is automatic (heroes vs foes); heroes act in turn (banner `#party-turn` names who is up), then every foe attack picks one living hero with a computer d6 (`partyPickTarget`). Foe spells: the targeted hero may cast a defence spell, then the partner may too. A hero at 0 life (`heroFell`) is out until the fight ends and wakes with 1 life; the party loses (`combatDeath`) when both are down. Foe stats are as printed.
- Follow-ups: the hero bar has "⇄ Felszerelés csere" (two inventories side by side, drag a tile to the other hero's column or tap + button; equip / unequip; gold 10 at a time; `transfer()`), and a pace toggle (`hk_party_pace` slow/fast, `partyBeat(ms)`). Fight beats: `partyAnnounce(html, cls)` writes the big banner and `yield {pause, combat}` (generators, handled in `runDice`) / `combatPause(ms)` (async) wait between roll → hit/miss → damage; solo never pauses. The DM decides who a foe attacks (`partyPickTarget(enemy)` shows hero buttons + "Gép dönt") and types the foe's attack roll and spell-table roll on the dice pad (`kidsRoll` before the roll; "Gép dob" = computer); damage stays automatic.
- Simplifications: gold is per hero (events and shops use the selected hero), a few combat set-up rules (`player_combat_penalty`, `player_pre_damage`, stun) hit only the hero who was active when the fight began, section 1 events other than stat changes are given to hero 1 only.

---

## Project Structure

```
/gamebook-platform
  /pipeline
    01_pdf_to_images.py       ← PDF → PNG pages
    02_ocr_pages.py           ← PNG → raw text (Claude Vision)
    03_parse_sections.py      ← raw text → sections.json (generic)
    04_clean_text.py          ← Hungarian spellcheck pass (Claude Haiku)
    05_correct_sections.py    ← OCR correction pass (Claude Sonnet)
    06_recover_sections.py    ← two-column OCR gap recovery (a-demon-szeme specific)
    07_extract_events.py      ← structured events extraction (Claude Haiku)
    patch_missing_sections.py ← manual patch of 6 OCR-absent sections
    diagnose_choices.py       ← read-only: diff in-text "lapozz a N" refs vs parsed choices; reachability
    12_curate_megmergezve.py  ← hand-curated Megmérgezve events/dice/items (run after 10_apply_rescan.py)
    curate_lib.py             ← helpers for the three curation scripts below
    13_curate_halalvadasz.py, 14_curate_remkiraly.py, 15_curate_a_halalontuli_kiraly.py  ← hand-curated events/dice/items
    repair_choices.py         ← dry-run repair of dropped/mis-numbered links (NOT yet applied — see Session 12)
  /books
    index.json                ← multi-book manifest
    /magusok-tornya
      sections.json, rules.json, cover.png, parse_config.json
    /a-demon-szeme
      sections.json, rules.json, cover.png, parse_config.json
    /viharuzok
      sections.json, rules.json, cover.png, parse_config.json, puzzle_key.txt
  index.html       ← single-page app shell (all screens + modals)
  game.js          ← all game logic
  party.js, party.css ← two-player party mode (wraps game.js globals)
  style.css        ← all styles
  manifest.json, icon-192.png, icon-512.png  ← PWA
  CLAUDE.md        ← this file
```

---

## Tech Stack

- **Python** — OCR pipeline scripts
- **Vanilla HTML/JS/CSS** — frontend (no framework)
- **JSON** — data format between pipeline and frontend
- **Claude Vision API** (`claude-haiku-4-5-20251001`) — OCR of scanned pages
- **Claude Sonnet API** (`claude-sonnet-4-6`) — Hungarian OCR correction pass (pipeline/05)
- **PWA** — installable on iOS home screen
- **localStorage** — save/load game slots (key: `hk_saves`, max 10 slots)
- **Cloudflare Pages** — hosting (repo root = site root, no build step)

### Python libraries
- `pymupdf` (fitz) — renders PDF pages to PNG
- `anthropic` — Claude API client
- `Pillow` — generates PWA icons and book cover art

### Environment
- Windows 11, PowerShell
- `ANTHROPIC_API_KEY` set in both Windows User environment variables AND `C:\Users\adamb\.claude\settings.json`
- The settings.json entry means Claude Code sessions can run API scripts directly (no fresh terminal needed)

---

## User Background

- Basic Python and C from years ago, learning fast
- Wants explanations of decisions, not just generated code
- Step-by-step approach preferred

---

## How to Run Locally

```powershell
cd D:\Code\gamebook-platform
python -m http.server 8000
# then open http://localhost:8000/
```

## Hosting (Cloudflare Pages)

- Repo root is the site root — `index.html` is at `/`
- No build step: output directory = `/`
- Two emails allowlisted in Cloudflare Access
- After any code change: `git push` → Cloudflare auto-deploys

---

## Pipeline Scripts (run in order for a new book)

```powershell
python pipeline\01_pdf_to_images.py [book-id]    # PDF → PNG pages
python pipeline\02_ocr_pages.py     [book-id]    # PNG → raw text (Claude Vision)
python pipeline\04_clean_text.py    [book-id]    # raw text → cleaned text (Claude Haiku)
python pipeline\03_parse_sections.py [book-id]   # cleaned text → sections.json
python pipeline\05_correct_sections.py [book-id] # sections.json → OCR-corrected (Claude Sonnet)
python pipeline\07_extract_events.py [book-id]   # adds events array to all sections (Claude Haiku)
```

All scripts default to `magusok-tornya` if no book ID given. All are resumable (skip already-done work).

Scripts 05 and 07 require `ANTHROPIC_API_KEY` and must run from a **fresh terminal** (not Claude Code session).

For two-column OCR books like a-demon-szeme, also run:
```powershell
python pipeline\06_recover_sections.py a-demon-szeme   # recovers sections from merged OCR gaps
python pipeline\patch_missing_sections.py               # applies hard-coded patches from screenshots
```

## Text quality editing workflow

Each book has a `books/<book-id>/sections_text.txt` file — a single editable file containing the prologue and all 300 section texts, separated by `=== NNN ===` headers. Use this to review and fix OCR quality without touching the JSON directly.

```powershell
# Export current texts from sections.json → sections_text.txt
python pipeline\export_texts.py [book-id]

# Edit books/<book-id>/sections_text.txt in any text editor
# (Ctrl+F for a section number, fix OCR artifacts, save)

# Import changes back into sections.json (text field only; choices/events untouched)
python pipeline\import_texts.py [book-id]

# Regenerate section_map.json to verify reachability
python pipeline\generate_section_map.py [book-id]
```

- `000_ELŐZMÉNYEK` block → updates `prologue` field in `rules.json`
- All other blocks → update `text` field in `sections.json`
- `sections_text.txt` is committed to git so text quality improvements are tracked
- `books/*/texts/` (old per-file approach) is gitignored

---

## GitHub

Repository: https://github.com/AdamBerczi/gamebook-platform

`sections.json`, `rules.json`, and `sections_text.txt` **are** committed so anyone can clone and play without running the pipeline.

PDF, raw pages, OCR text are **gitignored** (copyright + regeneratable).

---

## Features Implemented

### Frontend
- **Main menu**: book grid loaded from `books/index.json`; shows cover art, series/volume, description; click to load book
- **Character creation**: race selection grid + stat rolling; ← Vissza returns to menu; book title/author shown dynamically
- Prologue screen ("Előzmények") between character creation and section 1
- Game screen: sidebar (desktop) + collapsible drawer (mobile)
- Sidebar: HP/MP bars, all 5 stats, inventory list, race badge, new game button
- Mobile: sticky HP in topbar, slide-up stats drawer
- PWA manifest + tower icons (icon-192.png, icon-512.png) for iOS home screen

### Defense spells (added with the bug-fix PR)
- When an `enemy_magic` foe casts a spell, a prompt offers the matching defense spell (`protects_against`; Semlegesítés stops anything but Halálvarázs). VE is spent either way; it works on a d6 within `activation_roll`. Élet Vize also heals 5 against Halálvarázs.
- Healing spells carry `heal` in `rules.json` (Élet Vize 20, Gyógyító Kéz 15): cast from the spellbook outside combat.
- Spellbook item is named `Varázskönyv` (old saves with `Varázskőnyv` are migrated on load).

### Combat defeat links and dev mode
- A choice can carry `defeat: true` to mark the printed "if you lost" link; otherwise it is recognised by wording (veszít / legyőztek / téged győztek le). Marked in A Démon Szeme secs 2/187/211 and Mágusok Tornya secs 152/268.
- Developer mode (section jump) was removed entirely (code, buttons, CSS, HUD slot).

### Equipment slots
- Slots: weapon, shield, armor, helmet, ring, amulet (doll on the inventory screen). Most book data has no `slot`: `inferItemSlot` derives it from the item name (`SLOT_NAME_RULES`); old saves are migrated on load (`migrateItemSlots`). The item panel's Felszerel / Lerak button equips and unequips. Combat attack button shows the equipped weapon's name; the HUD bottom bar has no combat Kard / Varázslat buttons.

### Quickbar, DM mode, visited choices (Dec 22)
- The bottom-bar belt holds potions and rations (inventory order, 4 slots, no numerals / hotkeys); one tap uses the item through its panel button, or opens the inventory on it when it cannot be used now. The numerals were removed from `hud_art.py` and from the realism art (`d2r-realism.js belt()`).
- The old single-DM mode (kids roll every die, DM types them in) is no longer offered in the "Hogyan játszotok?" dialog; solo and 1-3 hero party remain. The engine path stays, so an old save with `dm: true` still loads and plays in that mode.
- The "Látogatott utak" switch is gone; visited choices are always marked.

### Spellbook viewer
- Sidebar button opens modal with Támadó / Védő tabs
- Each spell shows: name, VE cost (badge), damage, full description
- Unaffordable spells are dimmed (opacity) based on current varázserő

### Spell selection (combat)
- In combat, clicking ✦ Varázslat shows a scrollable spell picker list
- All 11 attack spells shown; unaffordable ones are grayed out and disabled
- Click a spell → confirm screen with description → Elsütés! or ← Vissza
- Multi-enemy: target selection step inserted after confirm
- Replaces the old random 2d6 roll mechanic

### Save system (ruthless: one run per book, saved after every step)
- **No manual saves and no retries.** The running adventure is written by `persistLive()` after every step: it is scheduled (`scheduleLive()`, a microtask, so it runs before the browser paints) from `renderStats`, `renderInventory`, `addCombatLog`, `renderSection`, `showPlayerTurn` / `showEnemyTurn` and `lockNav`. Closing or crashing the tab therefore resumes exactly there; there is no earlier point to return to. `saveGame()` and `autoSave()` are aliases of `persistLive()`.
- Storage: one slot per book in `hk_saves` (cloud-synced through `familyStorage`) plus a synchronous per-account journal `hk_live:<account>:<book>` in the browser (`getSaves()` takes the newer one), so a tab closed before the cloud request finishes loses nothing. Slots carry `runId`, `pendingNav` and `combat`.
- **A foe's action is journaled** (`jrBegin` / `jrNext` / `jrPush` in game.js, `combat._jr`): when a foe starts to act, the save becomes the state from just before it plus a log of every input made since (dice via `rollDiceG`, the DM's `partyPickTarget`, the defence-spell decision `cast` / `def`, `jrandom` picks). Resuming replays that log, so a hit that was rolled cannot be dodged by closing the tab and a pending defence prompt comes back. **Engine rule:** any new input or random pick inside a foe's turn must go through the dice generators or `jrandom` / `jrPush`, never raw `Math.random()` or a prompt that is not journaled. `tools/qa/saves.cjs` covers it (solo, 2 and 3 heroes, both defence cases).
- **A fight is saved and resumed as it stood**: `serializeCombat()` stores `state.combat` as plain data; `resumeCombatBlock()` rebuilds it (player turn, enemy turn, a half-finished enemy phase via `combat._attacked` / `_curRolled`, a won fight via `phase: 'ended'`). Temporary fight bonuses and penalties are kept out of the saved stats and put back on resume. Party fights restore the hero queue (`window.partyNextHero`).
- A dice result that decides the way is stored the moment it is shown (`lockNav(target)`: luck test, chase, random jump, dice check), so a roll can never be rolled again; resuming with `pendingNav` goes straight to the target.
- **Death is final**: `showDefeat` (not a printed `survive_defeat`) and `renderEnding` call `endRun()`, which deletes the save, the journal and the cloud slot and remembers the `runId` in `hk_dead:<account>` so an old tab or a late cloud write cannot bring it back. In party mode only the whole party falling is death. There is no load button on defeat or ending screens.
- "Mentés és kilépés" (`saveAndExit()`, HUD bar and sidebar) writes once more and returns to the book list, where "Folytatás" resumes. Starting a new game over an existing save asks first; the old run is buried when the new run's first step is written.
- Saves from older versions (no `runId`, no `combat`) continue at the section as before and are upgraded on the next step. `tools/qa/saves.cjs` is the regression test.
- **Completed books**: reaching the final section stores the book id in `hk_completed`; the menu card is greyed with a ✓ badge.

### Luck test system
- Detects `has_luck_test` sections, shows 2d6 roll UI
- Luck −1 on use (win or lose)
- Routes to choices[0] (success) or choices[1] (failure)

### Combat system (single and multi-foe)
- Initiative: 1d6 each, player vs the group
- **Multi-foe rule**: ALL living enemies attack every round; player picks ONE target per round
- Attack: 2d6 + attack skill vs enemy defense
- Damage: looked up from `rules.damage_table` by range string
- HP bars for player and each enemy; dead enemies get strikethrough
- Target selection buttons when multiple enemies alive (shows current HP)
- Victory routes to section choices; death → new game prompt

### Magic combat system
- Available when player has Varázskönyv and varázserő > 0
- Roll 2d6 → pick attack spell → show spell card (name, cost, damage, description) → confirm
- Fixed damage spells: apply directly
- Special spells: Vakság (−5 enemy attack), Fullasztás (enemy skips turns, tracked per-enemy),
  Ártó Szem (−5 enemy defense), Erős Karok (+4 player attack), Kettős Csapás (2× damage 4 rounds),
  Halálvarázs (instant kill), Ködpatkány (12 dmg simplified)
- Spell target selection when multiple enemies alive
- MP deducted on cast; "no MP" path falls back to sword

### Interactive inventory
- Items with actions show a pill label in sidebar (dob / iszik / eszik)
- **Weapons** (damage note "X-Y veszteséget okoz"): roll damage button, result from damage table
- **Potions** (note "N életerőpontot gyógyít"): Megiszom button heals HP, removes when qty=0, disabled if full
- **Food/rations** ("Étel és ital"): "Rest & eat" mechanic — consumes 1 day, restores +4 Varázserő
- **Speed potion** ("Gyorsító ital"): combat-only button; sets `combat.speedPotion = true`; grants a second attack each round for that combat
- **Stat-bonus items** (Amulett, shop armor/potions with `stat_bonus` field): bonuses applied immediately on acquisition; reverted when item is removed/traded

### Shop system (platform-generic)
- Sections with `has_shop: true` and a `shop: { items: [...] }` block render a 🏪 Bolt UI above the choices
- Each shop item: `{ item, note, effect, price, currency, unique, stat_bonus }` 
- Buy button deducts gold, adds item to inventory, applies any `stat_bonus` immediately
- `unique: true` items show "Megvan" once owned and disable the buy button
- Gold balance shown live in shop header; updates after each purchase

### Quest item requirements (platform-generic)
- Choices with `requires: ["Item name"]` are **disabled + locked** (🔒 badge) if the player lacks the item
- Locked choices are still visible so the player knows what they're missing
- Multiple items can be required: `requires: ["A", "B"]` — all must be present

### Item exchange (platform-generic)
- Sections with `takes_items: ["Name"]` automatically remove those items on first visit (reverts any stat bonuses)
- Sections with `gives_items: [{item, note, effect, stat_bonus}]` automatically add those items on first visit
- First-visit detection: `state.history.filter(x => x === id).length === 1`
- Exchanges only fire once; revisiting the section does nothing

### Stat bonus items (platform-generic)
- Items can carry `stat_bonus: { stat_key: value }` (both in rules.json starting_equipment and shop items)
- `applyItemStatBonus(item)` — adds values to `current` and `max` stats
- `revertItemStatBonus(item)` — subtracts values; called when item is removed or fully consumed
- `addItemToInventory(itemDef)` — canonical function for adding items (handles qty stacking, stat bonus, renderInventory)
- `removeItemByName(name)` — canonical function for removing items (handles stat revert)

### Structured events system (platform-generic, added Session 9/10)
Each section's `events` array holds typed event objects processed by `applyEvents(sectionData, timing)`:

| Kind | When | Effect |
|------|------|--------|
| `STAT_CHANGE` | on_enter (first visit) | `player[stat] += amount` or rolls formula; shows toast |
| `ITEM_GAIN` | on_enter (first visit) | adds items to inventory |
| `ITEM_LOSE` | on_enter (first visit) | removes items from inventory |
| `GOLD_CHANGE` | on_enter (first visit) | adds/deducts gold |
| `REST` | on_enter (first visit) | restores listed stats to `state.character.base` values |
| `COMBAT` | combat init | reads `special_rules` array (see below) |
| `SHOP` | on_enter | renders shop UI (same as `has_shop`/`shop` fields but sourced from events) |

`COMBAT` special rules (stamped onto enemy objects at combat start by `renderCombatBlock`):
- `enemy_regenerate` → `enemy._regenerate = N` — heals N HP after each player hit
- `multi_attack` → `enemy._multiAttack = N` — attacks N times per round
- `stat_drain` → `enemy._statDrain = {stat, amount}` — permanently reduces player stat on each hit
- `player_pre_damage` → applies HP/stat loss to player before combat begins (once per section)
- `no_flee` → sets `state.combat.noFlee = true`

Combat rule application:
- `resolvePlayerAttackOn`: after dealing damage, checks `enemy._regenerate` and heals
- `resolveAllEnemiesAttack`: wraps single attack in `for (let atk = 0; atk < (enemy._multiAttack||1); atk++)` loop; applies `_statDrain` after each successful hit

`calcDamage(damageRange)` — handles all damage edge cases:
- Normalises en-dash/em-dash/box-drawing chars to hyphen
- Looks up formula in `rules.damage_table`; falls back to uniform N–M roll for unknown ranges
- If damageRange is null/missing → rolls 1d6

### Cipher puzzle mechanic (platform-generic, added Session 15)
- Sections with `has_puzzle: true` skip normal choices and render a full-page cipher key UI
- `rules.puzzle_key`: flat `{"A": 10, "Á": 22, ...}` dict mapping each Hungarian letter to its value
- Player clicks letter buttons to build their answer; running sum shown in real time
- When sum is a valid section number, a navigation button appears (→ that section)
- `puzzle_fail_target`: shown as a permanent "Ha nem tudod a választ → N" button
- `puzzle_multiplier`: optional integer (default 1); if 2, display shows `rawSum × 2 = target` and navigates to doubled value
- `renderPuzzleBlock(container, data)` — renders the UI; reads `rules.puzzle_key`, `data.puzzle_fail_target`, `data.puzzle_multiplier`
- Viharűzők has 13 puzzle sections; secs 78, 97, 195 use multiplier 2

### D2R theme (game.html)
- `d2r.css` (theme: braided iron frames, grey stone, Cinzel/Kurale/EB Garamond from Google Fonts), `d2r-frames.css` + `d2r-art.js` (generated by `python tools/d2r/hud_art.py`: frame/stone images, stone orb HUD with angel and demon statues, paper-doll figure), `d2r-hud.js` (wiring)
- `d2r-hud.js` does not change game.js: it wraps the globals `renderStats`, `renderInventory`, `renderSection`, `renderCombatBlock`, `updatePlayerHpBar`, `updateEnemyHpBar`, and its HUD buttons click the old (hidden) buttons (`#btn-spellbook`, `#btn-save-load`, `#btn-new-game`, `#btn-dev-mode-*`, combat `#btn-attack` / `#btn-initiative` / `#btn-enemy-turn` / `#btn-spell`)
- The inventory window moves `#inventory-list` and `#hud-item-panel` into a framed dialog; game.js still renders them by id. Belt slots show the first four potions
- To turn the theme off, remove the five `d2r` lines from game.html

### Grid inventory (Dec 2026, `d2r-grid.js` + `d2r-grid.css`)
- Replaces the body of the D2R inventory window (the old doll/list markup is rebuilt on load; game.js is untouched). Attributes panel (stats with worn-item bonus, damage, damage reduction, gold), paper doll with the six equipment slots, 10-column grid backpack (rows grow as needed) with multi-cell items (sword 1×3, armor 2×3, shield/helmet/book 2×2, food 2×1, amulet/key 1×2, everything else 1×1). Item art is inline SVG (`ART`, ids prefixed `gi-`), picked from slot / name / `getItemAction`.
- Item positions live in `state.character.layout` (`{itemName: [x, y]}`, saved with the character, auto-placed when missing). Equipped items show only in their slot; gold shows only as a number. Dropping on a slot calls `equipItem`, dragging out of a slot calls `unequipItem`; `#inventory-list` stays (hidden) as the source of item actions and `#hud-item-panel` is the detail/action panel in the attributes column.
- Input: mouse drag, touch drag, tap an item then tap a cell/slot, right click = equip/unequip, hover tooltip (D2 colors, blue = item has a bonus). Works with `body.dm-flipped`: drag ghost and tooltip live under `<html>` and are rotated by hand, targets are found with `elementsFromPoint`.
- Not in the grid window: the belt (the HUD already shows the first four potions), a second ring slot (`equipped.ring` is a single slot).

### Mobile layout fix (Session 10)
- `#screen-menu` and `#screen-create` changed from `min-height: 100dvh` to `height: 100dvh; overflow-y: auto` — screens scroll internally as fixed-height viewports
- `#btn-start` (character creation "Kaland kezdése") gets `position: sticky; bottom: 1rem` on mobile (≤720px) — always visible regardless of scroll position

---

## Data: sections.json

Full schema per section:
```json
{
  "id": 1,
  "text": "...",
  "choices": [{ "text": "...", "target": 42, "requires": ["Item name"] }],
  "enemies": [{ "name": "...", "eletero": 20, "tamadasi_kepesseg": 15, "vedettsegi_szint": 14, "damage": "1-6" }],
  "is_ending": false,
  "has_combat": false,
  "has_luck_test": false,
  "events": [],
  "has_shop": true,
  "shop": { "items": [{ "item": "...", "note": "...", "price": 10, "currency": "arany", "unique": true, "stat_bonus": {} }] },
  "takes_items": ["Item name"],
  "gives_items": [{ "item": "...", "note": "...", "qty": 1, "stat_bonus": {} }],
  "gold_cost": 5,
  "has_puzzle": true,
  "puzzle_fail_target": 209,
  "puzzle_multiplier": 2
}
```

### magusok-tornya sections.json
- 300/300 sections
- 18 sections with enemy stat blocks; section 4 is the only multi-foe section
- Section 246 has garbled OCR mid-text — needs manual PDF check
- Section 67: shop; Section 131: item exchange (Amulett → Tengeri kagyló + Sziromkesztyű)
- `events: []` on all sections (not yet extracted — run `07_extract_events.py magusok-tornya` when needed)

### a-demon-szeme sections.json
- 300/300 sections
- 82 of 300 sections have non-empty `events` arrays (extracted by `07_extract_events.py`)
- **Session 11 OCR rebuild**: replaced all text with clean new OCR source (`D:\Code\OCR\23 - A démon szeme.txt`)
  - 147 sections: fully clean new OCR text (correct text, choices, enemies from new parse)
  - 13 sections: backup text kept (new parse had two-column mixing artifacts with >5 choices)
  - 140 sections: backup text kept (new OCR two-column mixing prevented new parse from finding these)
  - Section 1 choices now correctly route to [122, 207, **294**] (was wrongly 89 in old pipeline)
  - Two-column pages are the remaining source of errors; ~140 sections may have wrong section numbers
  - `pipeline/08_split_ocr_to_pages.py` — splits new OCR file into per-page raw-text files
  - `pipeline/09_merge_sections.py` — merges new parse + backup, preserves events, rejects mixed sections
- Key verified events:
  - Sec 5 & 195: Alakváltó `enemy_regenerate` +2 HP after each player hit
  - Sec 45 & 46: Sopa lovag `multi_attack` (2×/round) + `stat_drain` (TK)
  - Sec 83: `player_pre_damage` −7 HP (ambush knockdown before combat)
  - Sec 104: REST + GOLD_CHANGE −1 (meal costs)
- Known data quirks:
  - Sec 55: large permanent stat bonuses (+5 TK, +3 HP, +4 Szerencse) from ancient writing — legitimate
  - Sec 81: `stat_drain` target "fekete lovag" won't match actual enemy "Goreel fejvadász" — harmless
  - Sec 36/37: uses unknown types `enemy_first_always` / `initiative_always_loses` (cursed mask) — ignored by engine
  - Secs 114/284: `player_stat_penalty` (temporary −5 TK/VS) is now applied as a combat-only penalty, same as `player_combat_penalty`

### viharuzok sections.json
- 300/300 sections, 95/300 have non-empty `events` arrays
- 13 sections have `has_puzzle: true` + `puzzle_fail_target`; secs 78, 97, 195 also have `puzzle_multiplier: 2`
- Sec 275 has SHOP event (5 items); rendered by game.js reading `events[].kind === 'SHOP'`
- OCR quirks: `védetsségi/védeusegi szini` for `védettségi szint`; Greek chars in luck phrases; `sérülési képesség` for `támadási képesség`
- `parse_config.json` has extended `luck_test_phrases` to catch OCR variants

## Data: rules.json

- 5 stats with roll formulas
- 5 races: Ember (baseline, no modifiers), Felfödi ember, Óriás, Manó, Tünder
- Starting equipment (8 items): Varázskard (2-7), Gyógyító ital ×2 (15 HP), Gyorsító ital, Varázsgyűrű, Amulett (+3 all stats / −2 dmg), Étel és ital, Varázskönyv, Aranypénz ×200
- Amulett has `stat_bonus: {eletero:3, tamadasi_kepesseg:3, vedettsegi_szint:3, szerencse:3, varazserő:3}`
- Combat rules, luck test rules
- 16-entry damage table
- 11 attack spells, 12 defense spells

### viharuzok rules.json
- 5 stats, 4 races: Ember, Félelf, Ork (`varazserő_halve: true`), Törpe
- No spell system; damage table uses `formula` field (not lookup table) — `calcDamage` falls back to uniform roll
- `puzzle_key`: flat `{"A": 10, "Á": 22, ...}` — 34 Hungarian letters with unique values
- Starting equipment: Kard, Gyógyító ital ×2, Étel és ital, Aranypénz ×100

---

## Known Issues / Future Work

### magusok-tornya
- Section 246: text garbled mid-sentence from OCR artifact — needs manual fix from PDF
- Some `has_combat` sections (27 total) still lack extracted enemy stats — unusual formats
- Magic defense spells not yet implemented (enemy mages don't appear in extracted data)
- `05_correct_sections.py` created but not yet run on this book
- `07_extract_events.py` not yet run on this book

### a-demon-szeme
- **31 sections still unreachable** (Session 14 batch3 fixes corrected ~50 merge artifacts but introduced some new unreachables; net result worse than Session 13 baseline of 19, but data is more accurate).
  - Current unreachable: 26, 33, 43, 47, 55, 64, 81, 83, 87, 96, 107, 113, 124, 127, 129, 147, 155, 168, 176, 198, 210, 228, 234, 236, 239, 248, 252, 263, 271, 290, 300
  - Run `python pipeline/generate_section_map.py a-demon-szeme` to regenerate `section_map.json`.
  - Secs 107, 155, 176 are a linked cluster: 176 routes to 107 (win) / 155 (lose), but nothing routes to 176.
  - Secs 33, 43, 81, 83, 113, 168, 176, 228, 263 form a sub-cluster rooted at 113 (nothing routes to 113).
  - Secs 127, 248 reachable only via sec 239 (luck test), which itself has no incoming edges — needs screenshot.
  - Secs 210, 271, 87 form a chain reachable only via sec 129 or 107 (both unreachable).
  - **Sections needing screenshots to fix**: 129 (predecessor unknown), 239 (desert luck test, predecessor unknown), 136 (riddle — success target unknown).
  - **Combat missing enemy stats**: secs 25, 159.
- **Flee button not blocked** when `state.combat.noFlee = true` — flag is set but UI doesn't gate the button yet
- Unknown event types to implement:
  - `enemy_first_always` / `initiative_always_loses` (sec 36/37) — cursed mask forces player to always lose initiative
  - `player_stat_penalty` (sec 284) — temporary −5 TK/VS during one specific combat
- Sec 81: `stat_drain` target "fekete lovag" should be "Goreel fejvadász" — harmless now but worth fixing

### viharuzok
- 181 sections unreachable per section_map.json — expected, since puzzle destinations are computed at runtime and not in static `choices[]`; true reachability is higher
- 17 combat sections still lack parsed enemy stats (unusual OCR formats)
- `07_extract_events.py` only run once; some events may be missing (secs 43, 103, 126, 152, 298 got `[]` due to greedy JSON regex on trailing prose)
- `05_correct_sections.py` not yet run on this book

### General
- `05_correct_sections.py` (OCR Sonnet correction) not yet run on any book
- Inventory item quantities on books other than magusok-tornya may need checking

---

## Adding a Second Book (checklist)

1. Place PDF in `books/<book-id>/<book-id>.pdf`
2. Write `books/<book-id>/parse_config.json` (copy magusok-tornya's as template)
3. Run the 5 pipeline scripts with the new book-id
4. Write `books/<book-id>/rules.json` for that book's stat/race/spell system
5. Generate `books/<book-id>/cover.png` (copy and adapt the Pillow script used for magusok-tornya)
6. Add an entry to `books/index.json` with all fields (id, title, author, year, series, volume, cover, sections, rules, description)
7. Everything else (combat, magic, luck, inventory, save/load, menus) carries over automatically

---

## Session Log

### Session 1 — Project Setup
- Created folder structure, moved PDF, wrote CLAUDE.md

### Session 2 — OCR Pipeline
- Wrote `01_pdf_to_images.py` and `02_ocr_pages.py`
- Chose Claude Vision over Tesseract for Hungarian diacritics
- Set ANTHROPIC_API_KEY in Windows User environment permanently

### Session 3 — Section Parser
- Wrote `03_parse_sections.py` (generic, driven by parse_config.json)
- Wrote `books/magusok-tornya/parse_config.json`
- 299/300 sections parsed

### Session 4 — Rules Extraction
- Hand-crafted `rules.json` from OCR of pages 3-12
- Stats, races, combat, luck, damage table, 11 attack spells, 12 defense spells

### Session 5 — Frontend + Combat/Luck Systems
- Built full frontend: character creation, prologue, game screen
- Luck test system integrated
- Combat system integrated
- Wrote `04_clean_text.py` for Hungarian spellcheck pass

### Session 6 — Text Cleanup + GitHub
- Ran 04_clean_text.py on all 94 pages
- Re-ran parser: 18 enemies extracted (up from 8)
- Pushed to GitHub

### Session 7 — Magic, Icons, Multi-foe, Inventory, QA
- Added magic combat system (spell rolling, target selection, special effects)
- Created PWA icons (tower silhouette, icon-192/512.png)
- Added interactive inventory (weapon damage roll, potion drink, food/rest mechanic)
- Implemented multi-foe combat (all enemies attack each round, target selection)
- QA pass: fixed section 67 choice texts, added section 267 from scanned photo,
  fixed false-positive ')' choices in sections 147/204/257, fixed missing choice in 211
- Added Ember (human) baseline race with no modifiers to rules.json

### Session 8 — Main Menu, Spellbook, Spell Picker, Save/Load, Cloudflare fix
- Fixed Cloudflare Pages hosting: moved all frontend files from `frontend/` to repo root
- Created `books/index.json` multi-book manifest
- Generated `books/magusok-tornya/cover.png` (400×560px, Pillow)
- Created `pipeline/05_correct_sections.py` — Claude Sonnet OCR correction script
- Rewrote `index.html`: added `#screen-menu`, spellbook modal, save/load modal, sidebar action buttons
- Rewrote `game.js`: menu system, dynamic book loading, spellbook viewer, spell picker (player choice),
  save/load with localStorage, back-to-menu navigation
- Updated `style.css`: all new UI components (book cards, modals, spell picker, save slots)

### Session 9 — Second Book: A Démon Szeme (vol. 23)
- Added all 300 sections via custom two-column OCR recovery pipeline (`06_recover_sections.py`)
- Manual patches for 6 OCR-absent sections from screenshots (`patch_missing_sections.py`)
- Fixed `calcDamage()`: handles null damage, en-dash normalisation, unknown ranges (uniform roll)
- Added structured events system: `applyEvents()`, `getCombatEvents()`, `COMBAT` special rules
- Implemented `enemy_regenerate`, `multi_attack`, `stat_drain`, `player_pre_damage`, `no_flee` in combat engine
- Wrote and ran `07_extract_events.py` — 82/300 sections got non-empty events
- Key combat rules verified: Alakváltó regeneration (sec 5/195), Sopa lovag double-attack (sec 45/46)

### Session 10 — Mobile button fix + events deployment
- Deployed enriched a-demon-szeme sections.json (all 300 events) to Cloudflare Pages
- Fixed mobile "Kaland kezdése" not reachable: character creation content (1203px) overflowed 812px viewport
  - `#screen-create` and `#screen-menu`: changed `min-height: 100dvh` → `height: 100dvh; overflow-y: auto`
  - `#btn-start` on mobile: `position: sticky; bottom: 1rem` so button is always visible
- Fix confirmed in preview; committed and pushed

### Session 11 — OCR text rebuild for A Démon Szeme
- User provided better OCR file: `D:\Code\OCR\23 - A démon szeme.txt` (94 pages, sections start at page 13)
- Split OCR into per-page files with `08_split_ocr_to_pages.py`; re-ran `03_parse_sections.py` → 160/300 sections (two-column pages cause missing headers)
- Built `09_merge_sections.py`: merges new parse (160 clean) + old backup (300 sections from git)
  - Rejects new-parse data where >5 choices (two-column mixing artifact) — 13 sections reverted to backup
  - Preserves events from backup for sections overwritten by new parse
- Final result: 300 sections, 147 with fully clean new OCR text, 82 with events, section 1→294 routing fixed

### Session 12 — A Démon Szeme reachability audit (data quality)
- Built `pipeline/diagnose_choices.py` (read-only): extracts every "lapozz a N" nav reference from each
  section's prose and diffs it against parsed `choices[].target`; reports missing/extra links + reachability.
- Findings: 300/300 sections present, 0 dangling targets, but **29 sections unreachable from section 1**.
  - 28 sections reference a section in their text that has no matching choice (parser dropped it).
  - Only 2 sections have *extra* choice targets (197, 271) — both genuine corruption, not regex noise.
- Diagnosed two distinct causes:
  - **Clean dropped links / wrong digits** (safely fixable): e.g. sec 197 targets 144/212 should be 74/257;
    sec 9 lost its link to 178.
  - **Two-column OCR merges** (NOT auto-fixable): sec 122/133/175/218/239/271 are several unrelated sections
    mashed into one blob, so their "missing" links belong to neighbouring sections. Verified by reading the
    raw text (multiple section headers + unrelated combats inside one section).
- Engine routing confirmed in game.js: luck test is index-based (`choices[0]`=success/`choices[1]`=failure,
  line 788) so order matters there; combat victory filters choices by text ("veszít" dropped, line 1416) so
  appended order is harmless. Only luck-test sec 239 would be order-sensitive — and it's a merge blob anyway.
- Wrote `pipeline/repair_choices.py` (dry-run; ADD missing links + RETARGET 197, SKIP 271/239) but **applied
  nothing** — bulk-adding links on merged sections would wire players to wrong sections.
- **Decision:** pause automated repair; user to secure clean (single-column or higher-quality) source pages,
  then re-OCR via the already-configured `two_column` prompt and re-parse/merge. See Known Issues → a-demon-szeme.
- No data files changed this session; only two diagnostic scripts added under `pipeline/`.

### Session 13 — A Démon Szeme screenshot-guided data repair
- User provided PDF (PDF24 OCR) and screenshots of 22 problem sections.
- PDF analysis: text layer usable but many section headers misread by PDF24; confirmed several
  missing nav targets by cross-referencing the PDF's "lapozz" refs against diagnose output.
- Applied 28 choice repairs across 20 sections in two batches:
  - Batch 1 (PDF+diagnosis confirmed): secs 6, 9, 66, 120, 122, 133, 197, 209, 218, 239, 248, 271
  - Batch 2 (screenshots): secs 37, 38, 43, 53, 92, 101, 108, 144, 150, 175, 227, 233
- Key fixes: sec 197 OCR digit error (144→74, 212→257); sec 239 merge-blob stripped to
  correct [290, 127] luck-test; secs 122/133/271 text replaced with clean versions from screenshots;
  secs 108/227 got missing Pikkelyes rém enemy stat blocks (HP 30, TK 23, VS 26, dmg 2-12).
- Screenshot verification confirmed several sections already had correct choices (sec 73, 159, 162
  were merge-noise false alarms from diagnose); sec 175 confirmed death ending (removed fake choices).
- Result: 271 → 281 reachable sections (29 → 19 unreachable). Side effect: sec 107 became
  unreachable after removing sec 175's fake choice; real path is through sec 176 (also unreachable).
- Added `pipeline/generate_section_map.py` — generates `section_map.json` for any book with
  reachability, incoming/outgoing edges, flags, and issue index. Run after every data change.
  Generated initial maps for both books and committed them.

### Session 15 — Third Book: Viharűzők (vol. 24) + Cipher Puzzle Mechanic
- Added Viharűzők: OCR pipeline already run; committed sections.json, rules.json, cover.png, parse_config.json
- Rewrote rules.json from scratch: `stats` and `races` as objects keyed by ID (game.js uses `Object.entries()`); formula-based damage table; `puzzle_key` dict
- Fixed enemy regex in `03_parse_sections.py` to handle OCR variants (`védetsségi/védeusegi szini`, `sérülési képesség`); improved 24→32 out of 49 combat sections
- Extended `luck_test_phrases` in parse_config.json to catch OCR-garbled luck phrases (Greek chars)
- Extended `07_extract_events.py`: added SHOP event kind to system prompt; fixed JSON extraction (regex to strip trailing prose); added UTF-8 stdout reconfigure for Windows console
- Extended game.js shop rendering to read SHOP events from `events[]` array (backward-compatible with `has_shop`/`shop` fields)
- Implemented cipher puzzle mechanic (`renderPuzzleBlock`): letter grid, running sum, nav button when sum is a valid section
- Added `puzzle_multiplier` support: secs 78, 97, 195 show `rawSum × 2 = target`
- Marked 13 puzzle sections in sections.json (`has_puzzle`, `puzzle_fail_target`, `puzzle_multiplier`)
- Fixed prologue: replaced wrong sec-1 text in rules.json with correct "Előzmények" from page 22
- Added viharuzok entry to `books/index.json`

### Session 14 — A Démon Szeme bulk merge fix (batch 3, secs 36–300)
- Added `pipeline/analyze_merges.py` — automated merge-detection script flagging ENDING_WITH_CHOICES,
  COMBAT_NO_ENEMIES, MANY_CHOICES, DUPLICATE_TARGETS, DEATH_IN_TEXT, DEATH_AND_CHOICES across secs 36–300.
- Ran analyzer: 99 sections flagged with merge artifacts.
- Wrote and applied `pipeline/fix_sections_batch3.py` — comprehensive batch fix across ~50 sections:
  - Group A: cleared `has_combat` on 22 sections that had no actual combat
  - Group B: fixed 4 luck-test sections (`has_luck_test`, correct choice order)
  - Group C: truncated 13 death sections at "Kalandod véget ért!" and cleared choices
  - Group D: cleared `is_ending` on 5 sections wrongly marked as endings
  - Group E: corrected choices on ~30 sections with merge-artifact extra/wrong targets
  - Group F: added enemy stat blocks for Alakváltó (sec 51/195), Fekete lovag (sec 187),
    Élőhalott öregember (sec 209), Ayrabdir (sec 259), Óriáspók (sec 264/285)
- Post-fix regressions found and resolved:
  - Sec 272 still had `is_ending=True` — cleared separately
  - Secs 140, 163, 189, 277 had spurious `has_luck_test=True` from 07_extract_events — cleared
  - Sec 68 was incorrectly converted to a death ending — reverted to navigation section with choices [284, 197]
    (the death text was merged content; the crossing-success narrative is the real sec 68 text)
  - Sec 9 missing link to sec 178 (pre-existing Session 12 omission) — added [178, 146]
- Reachability: 269/300 reachable (up from 256 after initial batch3; net −8 vs Session 13 baseline of 281).
  Remaining 31 unreachable sections documented above under Known Issues.

**Dec 22 follow-up integrity:** the scan-verified base HP reroll-once metadata and additional starting equipment for #22, #23, #24, #26, #44, #47 are documented in AGENTS.md. #44 Ordinis sword's extra roll and armor's direct spell absorption are implemented. Dragon §24 now grants the kit, §106 correctly handles partial keys, falcon ownership and both weapon rewards follow the text, and refusal choices stay available. Jégmező §§48/100 restored, fire-ring requires wearing it, beak pickup optional. Őserők §124 takes the feather route without a luck roll. Démon mask can be used via inventory with dynamic return. Save protection, transient bonuses, current-HP healing and exact gold/silver inventory handling are regression-tested via tools/qa/integrity.cjs. Printed 6–16 / 2d6+2 discrepancy and third black stone remain documented without invented corrections; the remaining five original rules chapters were not independently checked.

**Engine fields added by Codex (Dec 22, PR 41/45)** — all generic data fields, read in `game.js`:
- Rules: stat `reroll_ones_first: N` (the first N dice that roll a 1 are rerolled once, `rollFormulaG`); `rules.start_section` decides where the starting kit is granted.
- Choices: `requires_equipped` / `requires_unequipped` (item must be worn / not worn; the choices refresh when gear changes), `requires_not_all` (hidden when the player owns every listed item; inverse of `requires`), `consume_any` (spends one of the listed items when the choice is taken), `bypass_luck` (on a luck-test section, with `requires`: the choice replaces the roll when the item is held), `keep_open` (voluntary refusal, skipped by the item-branch audit).
- Items: `use_section` (inventory "Használom" button jumps to that section, return is dynamic via history), `magic_damage_reduction` (absorbs foe spell damage), `bonus_damage_on_six` (weapon rolls 2d6, a 6 on either die adds another 2d6 once). Saves restore these fields from the book data.
- Coins are matched by exact item name (`Aranypénz`, `Ezüstpénz`), never by substring. Ending and defeat screens never overwrite a save (`isTerminalSaveSection`).
- QA: `node tools/qa/integrity.cjs` and `node tools/qa/party-inventory.cjs` (Playwright; set `PLAYWRIGHT_MODULE` / `BROWSER_PATH`; the sandbox is switched off automatically when running as root, or with `PW_NO_SANDBOX=1`).

**Loop-back protection (Dec 22)** — a won fight is stored in `state.flags.defeatedFoes[sectionId]` (`combatVictory`); on a revisit `renderSection` shows a note plus the victory choices instead of the fight (section field `repeat_combat: true` opts out). Item / gold / stat events were already first-visit only; a revisit now toasts "Itt már jártál". Fled fights are not marked. `tools/qa/revisit.cjs`. Intake rule in AGENTS.md.
