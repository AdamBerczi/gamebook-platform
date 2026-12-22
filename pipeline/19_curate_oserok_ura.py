"""
19_curate_oserok_ura.py

Hand-curated game data for "Őserők ura" (Harcos Képzelet #52, Winston Northenlight, Cherubion 2004).
Run AFTER 10_apply_rescan.py has rebuilt text / choices from the transcript:

    python pipeline/10_apply_rescan.py oserok-ura transcript.txt --apply
    python pipeline/19_curate_oserok_ura.py
    python pipeline/16_audit_rules.py
    python pipeline/generate_section_map.py oserok-ura

Safe to re-run. The book plays like this: the player is a mage apprentice without a spellbook (a lizard stole it)
who has to master four realms (Víz 2, Föld 3, Levegő 4, Tűz 5). Every realm hands out its spells (Fagysugár +
Jégfal, Nagy Tüdő + Fullasztás, Tűzlehelet + Tűztükör) as scrolls. rules.learned_spells makes every spell an
inventory item (`spell: true`) that must be found first. After a realm the player turns to the PRODUCT of the codes
of all finished realms (the sphinx pages 2..120); the exit sections carry `realm_code` and the engine picks the page.

Simplifications (also listed in the PR / CLAUDE.md):
 * spell choices ("Ha ismered a Fagysugár varázslatot…") cost no Varázserő; casting spells inside fights uses the book's table;
 * flee options printed for mid-fight (secs 17, 141, 172, 197) are offered before the fight starts only;
 * the Jéglény (sec 251) is a plain fight: its immunity to every spell except Tűzlehelet / Tűztükör is not simulated;
 * the Tűzdémon fights after a failed spell (secs 69 / 147) just forbid further spells; the wasted cast costs no Varázserő;
 * giant-penguin free attack when fleeing and the bleeding of the piranha swims (secs 129 / 236, instant death) are as printed;
 * the Szelek Ura's dagger (sec 116) can be taken or left; taking it triggers the wasp fight of sec 166;
 * the lucky horseshoe's Luck test cycle is simulated with `luck_cycle` (auto results cost no luck).
"""
import itertools
from curate_lib import Book, foe

b = Book("oserok-ura")
hp, stat, gain, lose, combat = b.hp, b.stat, b.gain, b.lose, b.combat

# ── Item and spell names ─────────────────────────────────────────────────────
def spell(name, note):
    return {"name": name, "note": note, "spell": True}

FAGY, JEGFAL = "Fagysugár", "Jégfal"
TUDO, FULL = "Nagy Tüdő", "Fullasztás"
LEHELET, TUKOR = "Tűzlehelet", "Tűztükör"
SPELL_DEFS = {
    FAGY: spell(FAGY, "Varázslat: jégpáncélba fagyasztja az áldozatot (6 VE, 12 veszteség)"),
    JEGFAL: spell(JEGFAL, "Varázslat: a Tűzlehelet ellenszere (6 VE)"),
    TUDO: spell(TUDO, "Varázslat: semlegesíti a Fullasztást, hosszú lélegzetvételnyi levegő (8 VE)"),
    FULL: spell(FULL, "Varázslat: az áldozat nem kap levegőt, elveszti a kezdeményezést két támadásig (8 VE)"),
    LEHELET: spell(LEHELET, "Varázslat: két körön át tüzet lehelsz (9 VE)"),
    TUKOR: spell(TUKOR, "Varázslat: elnyeli a Fagysugarat (7 VE)"),
}
MALAKIAN = "Malakian (pegazustoll)"
BALL = "Fémpatkó"
BONE = "Csontgolyó"
FEATHER = "Madártoll"
POWDER = "Robbanó varázspor"
TAIL = "Gyíkfarok"
SZELEK_DAGGER = "Szelek Urának tőre"
STEEL = "Acéltőr"
BONEKNIFE = "Csontkés"
SPEAR = "Csontfejű lándzsa"
COAT = "Prémkabát"
MAGIC_ITEMS = [MALAKIAN, BALL, BONE, FEATHER, POWDER]   # "valamilyen varázstárgy" (sec 281)

def weapon(name, dmg, note):
    return {"name": name, "note": f"{dmg} veszteséget okoz ({note})", "slot": "weapon", "damage": dmg}

# ── Spells found in the realms ───────────────────────────────────────────────
b.events(257, gain(SPELL_DEFS[FAGY], SPELL_DEFS[JEGFAL]), lose(COAT), b.rest_to_base("eletero"))
b.events(203, gain(SPELL_DEFS[TUDO]))
b.events(160, gain(SPELL_DEFS[FULL]))
b.events(63, gain(SPELL_DEFS[LEHELET]))
b.events(284, gain(SPELL_DEFS[TUKOR]))

# ── Realm exits: full heal, spell scrolls stay, the realm code is multiplied (engine: realm_code) ───
REALMS = {46: 2, 279: 3, 280: 4, 118: 5}
SUFFIX = {2: 're', 3: 'ra', 4: 're', 5: 're', 6: 'ra', 8: 'ra', 10: 're', 12: 're', 15: 're', 20: 'ra', 24: 're',
          30: 'ra', 40: 're', 60: 'ra', 120: 'ra'}
for n, code in REALMS.items():
    b.events(n, b.rest_to_base("eletero", "varazserő"))
    if n == 46:
        b.events(n, lose(COAT))
    others = [c for m, c in REALMS.items() if m != n]
    products = sorted({code * eval("*".join(map(str, sub)) or "1") for r in range(len(others) + 1)
                       for sub in itertools.combinations(others, r)})
    sec = b.sec(n)
    sec["realm_code"] = code
    # the printed line ("Amennyiben ez volt az első őselem… lapozz a 2-re!") is not a "Ha" choice, so list every product
    sec["choices"] = [{"text": f"Lapozz a {p}-{SUFFIX[p]}!", "target": p} for p in products]
    # printed text only names the first realm; the other products follow the rule "multiply the codes"

# ── Items ────────────────────────────────────────────────────────────────────
b.events(237, gain(weapon(STEEL, "1-2", "szükséges dobás: d6/3")))
b.events(83, gain(weapon(BONEKNIFE, "1-2", "szükséges dobás: d6/3"),
                  {"name": COAT, "note": "A férfi meleg ruházata: prémkabát, csizma"}))
b.events(90, gain(weapon(SPEAR, "1-3", "szükséges dobás: d6/2")))
b.events(127, gain({"name": COAT, "note": "Fehér prémkabát wendigor prémjéből"}))
b.events(27, lose(SPEAR), hp(-1, reason="beverted a vállad"))
dagger_pick = gain(weapon(SZELEK_DAGGER, "1-3", "szükséges dobás: d6/2"))
dagger_pick["optional"] = True
b.events(116, dagger_pick)
b.events(140, gain({"name": MALAKIAN, "note": "Beszélő pegazustoll, mágikus tárgy"}))
b.events(238, gain({"name": BALL, "note": "Szerencsepatkó (Ball Hátsó): csak minden ötödik szerencseprobát kell megdobnod",
                    "luck_cycle": 5}))
for n in (144, 176):
    b.events(n, gain({"name": BONE, "note": "Unikornis szarvából készült csontgolyó, mágikus tárgy"}))
b.events(263, gain({"name": FEATHER, "quantity": 2, "note": "Mágikus madárszörny-toll, legfeljebb kettő vihető el"}), hp(-3))
b.events(180, gain({"name": POWDER, "note": "Tűzben robbanó varázspor a skorpió alakú tégelyben"}))
b.events(152, gain({"name": TAIL, "note": "A gyík leszakadt farka"}))
b.events(88, {"kind": "ITEM_LOSE", "timing": "on_enter", "choose_one_of": MAGIC_ITEMS,
              "prompt": "Melyik varázstárgyadat dobod az árokba?"})
b.events(226, lose(POWDER), hp(-5))

# ── Life losses printed in the text ──────────────────────────────────────────
for n, amt in {38: -1, 56: -1, 64: -2, 70: -3, 92: -1, 96: -1, 101: -1, 104: -2, 121: -2, 126: -2, 178: -1,
               191: -1, 193: -1, 204: -4, 245: -2, 253: -1, 261: -3, 293: -2}.items():
    b.events(n, hp(amt))
b.events(299, b.rest_to_base("eletero"))

# The printed 'Balra is látsz egy ajtót… lapozz a 209-re!' line does not start with "Ha", so the parser skipped it
for n in (9, 56, 191):
    b.add_choice(n, "Ha a bal oldali, fuldokló embert ábrázoló ajtón próbálsz kisurranni, elrohanva a lény mellett, lapozz a 209-re!", 209)

# ── Spell / item branches ("Ha ismered a …", "Ha van nálad …") ───────────────
b.requires(21, 166, req=[SZELEK_DAGGER])
b.requires(21, 256, absent=[SZELEK_DAGGER])
b.requires(47, 29, req=[BONE])
b.requires(47, 190, absent=[BONE])
b.requires(139, 267, req=[BONE, MALAKIAN])
for n in (56, 191):
    b.requires(n, 9, req=[TUDO])
b.requires(85, 284, req=[LEHELET])
b.requires(85, 103, req=[JEGFAL])
b.requires(103, 284, req=[LEHELET])
b.requires(81, 293, req=[TUDO])
for n in (94, 106, 269):
    b.requires(n, 188, req=[TUDO])
    b.requires(n, 75, req=[FULL])
b.requires(111, 182, req=[FEATHER])
b.requires(154, 146, req=[LEHELET])
b.requires(146, 65, req=[SPEAR])
b.requires(65, 242, req=[LEHELET])
b.requires(234, 168, req=[TAIL])
b.requires(234, 271, absent=[TAIL])
b.requires(238, 57, req=[MALAKIAN])
b.requires(238, 278, absent=[MALAKIAN])
b.requires(295, 187, req=[JEGFAL])
b.requires(247, 187, req=[JEGFAL])
for n in (16, 255, 298):
    b.requires(n, 52, req=[FAGY])
    b.requires(n, 167, req=[FULL])
    if n != 255:
        b.requires(n, 255, req=[POWDER])
b.choice(281, 88)["requires_any"] = MAGIC_ITEMS
b.choice(198, 69)["requires_any"] = [FAGY, JEGFAL]
b.requires(198, 147, req=[FULL])
for n in (69, 147, 198):
    b.requires(n, 226, req=[POWDER])

# "Ha nincs … vagy nem akarod" / "Ha nincs szerencséd" are not item twins: 17_audit_item_choices.py leaves them open
for n, t in ((111, 14), (124, 222), (281, 124)):
    b.choice(n, t)["keep_open"] = True

# ── Luck tests (the generic parser only flags the 'szerencseprób' wording) ───
for n in (36, 50, 61, 98, 115, 142, 153, 180, 229, 261):
    s = b.sec(n)
    s["has_luck_test"] = True
# sec 124: the printed order is "feather branch, luck test"; luck pair first, the feather branch stays an extra button
s124 = b.sec(124)
order = {41: 0, 222: 1, 162: 2}
s124["choices"].sort(key=lambda c: order[c["target"]])
s124["has_luck_test"] = True
b.requires(124, 162, req=[FEATHER])
b.choice(124, 162)["bypass_luck"] = True
for n in (36, 50, 115, 142, 153, 180, 229, 261, 61, 98):
    assert len(b.sec(n)["choices"]) == 2, n

# ── Combats ──────────────────────────────────────────────────────────────────
b.set_enemies(166, foe("Lódarázs", 13, 16, 12, "2-4"), foe("Lódarázs (2.)", 13, 16, 12, "2-4"))
b.set_enemies(172, foe("Szelek Ura", 19, 12, 12, "1-3"))
b.events(172, combat({"type": "periodic_attack", "every": 2, "stats": {"tamadasi_kepesseg": 1}, "temp": True,
                      "name": "A Szelek Ura büdös szele", "target": "Szelek Ura"}))
b.events(69, combat({"type": "no_magic"}))
b.events(147, combat({"type": "no_magic"}))

# printed escape routes mid-fight are offered before the fight; branch choices likewise
b.add_choice(17, "Ha harc közben (vagy akár már az elején) el akarsz menekülni, lapozz a 150-re!", 150)
b.add_choice(172, "Ha menekülsz a terem bal oldalán levő ajtón, lapozz a 294-re!", 294)
for n, t in {17: 150, 197: 150, 172: 294}.items():
    b.choice(n, t)["before_combat"] = True
b.add_choice(141, "Ha átveted magad a fészek peremén, a mélybe, lapozz a 111-re!", 111)
b.choice(141, 111)["before_combat"] = True
for n, t in {69: 226, 147: 226, 198: 69}.items():
    b.choice(n, t)["before_combat"] = True
for n, t in ((198, 147), (198, 226)):
    b.choice(n, t)["before_combat"] = True

# every combat defeat leads to the generic death page
for n, s in b.S.items():
    if s.get("has_combat"):
        for c in s["choices"]:
            if c["target"] == 289:
                c["defeat"] = True
# sec 226: survive the blast or not
b.choice(226, 276)["requires_hp"] = "alive"
b.choice(226, 289)["requires_hp"] = "dead"

# ── Endings ──────────────────────────────────────────────────────────────────
s289 = b.sec(289)
s289["is_ending"] = True
s289["choices"] = []

b.save()
