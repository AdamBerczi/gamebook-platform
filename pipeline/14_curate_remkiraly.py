"""
14_curate_remkiraly.py

Hand-curated game data for "Rémkirály" (Harcos Képzelet #41). Run AFTER
10_apply_rescan.py has rebuilt text / choices / enemies from the transcript:

    python pipeline/10_apply_rescan.py remkiraly transcript.txt --apply
    python pipeline/14_curate_remkiraly.py
    python pipeline/generate_section_map.py remkiraly

Safe to re-run. Simplifications (listed in the PR): the Lícs casts every round
instead of every second round, the poison of the giant spider (secs 23 / 142)
and the stripped-equipment loss of sec 81 are not simulated, the genie's wishes
can be repeated, and the +3 luck of sec 120 is not capped at 12.
"""
from curate_lib import Book, foe

b = Book("remkiraly")
hp, stat, gain, lose, combat = b.hp, b.stat, b.gain, b.lose, b.combat

# ── Link repairs for printed links the generic parser can't read ─────────────
b.add_choice(21, "Mivel a másik folyosót már végigjártad, kénytelen vagy belemenni az alkuba,", 6)

# ── Sec 104: random jump (3d6: even → 104 − sum, odd → 104 + sum) ────────────
b.sec(104)["random_jump"] = {
    "base": 104, "formula": "3d6",
    "description": "Dobj három kockával! Páros összegnél ennyit vonj le a 104-ből, páratlannál add hozzá, és lapozz oda."}

# ── Items ────────────────────────────────────────────────────────────────────
KEY = "Kulcs (a lovagtól)"
RING = "Repülés gyűrű"
b.events(5, gain({"item": KEY, "note": "A haldokló lovag kulcsa"}))
for n in (18, 47, 294):
    b.requires(n, 69, req=[KEY])
    b.requires(n, 191, absent=[KEY])
b.requires(237, 74, req=[KEY])
b.requires(237, 186, absent=[KEY])
b.requires(65, 4, req=[KEY])
b.requires(65, 139, absent=[KEY])
b.events(72, gain({"item": RING, "note": "Szárnyat véstek rá: a Repülés varázsgyűrűje"}))
for n, t in ((84, 123), (220, 178), (142, 76), (252, 90)):
    b.requires(n, t, req=[RING])
b.requires(84, 192, absent=[RING])
b.requires(220, 127, absent=[RING])
for n in (20, 110):
    b.requires(n, 77, req=[RING])
    b.requires(n, 175, req=[RING])
    b.requires(n, 248, absent=[RING])
b.events(175, lose(RING))
b.events(246, gain({"item": "Kék medalion", "note": "+10 varázserő, amíg viseled", "stat_bonus": {"varazserő": 10}}))
b.events(29, b.gold(-1))
b.events(286, b.rest_to_base("eletero", "szerencse", "varazserő"))

# The cursed dagger: every new numbered paragraph costs 1 life from now on
b.events(42, hp(-1, reason="a tőr megvágja a csuklód"),
         gain({"item": "Elátkozott tőr", "note": "Minden új bekezdésnél 1 életerőt iszik a véredből"}),
         {"kind": "DRAIN_START", "timing": "on_enter", "id": "tor", "amount": 1,
          "message": "Az átkozott tőr mostantól minden bekezdésnél 1 életerőt vesz el"})

# The genie's wishes (sec 207 menu)
b.events(13, stat("vedettsegi_szint", reason="a dzsinn kívánsága", permanent=True, formula="1d6+5"))
b.events(120, stat("szerencse", 3, "a dzsinn kívánsága", permanent=True))
b.events(200, stat("varazserő", reason="a dzsinn kívánsága", permanent=True, formula="2d6"))
b.events(229, stat("tamadasi_kepesseg", reason="a dzsinn kívánsága", permanent=True, formula="1d6+3"))

# ── Life lost outside combat ─────────────────────────────────────────────────
for n, loss, why in ((15, -8, "a lícs ökle"), (223, -12, "a lándzsa")):
    b.events(n, hp(loss, reason=why))
for n in (94, 275):
    b.events(n, hp(formula="-2d6", reason="a kilincs szikrája"))
for n in (127, 265):
    b.events(n, hp(formula="-4d6", reason="becsapódás"))
b.events(213, hp(formula="-3d6", reason="esés"))
b.events(204, hp(-3, reason="a csapda"), stat("tamadasi_kepesseg", -3, "megsebesült kéz"))
b.events(81, stat("vedettsegi_szint", reason="elvették a ruhád és a felszerelésed", set_to=6))
b.events(93, b.rest_to_base("vedettsegi_szint"))

# ── Foes ─────────────────────────────────────────────────────────────────────
b.set_enemies(188, foe("Első zombi", 13, 16, 10, "1-6"), foe("Második zombi", 13, 16, 10, "1-6"))
for n in (23,):
    b.sec(n)["enemies"][0]["damage"] = "3-3"
for n in (194, 299):
    b.sec(n)["enemies"][0]["damage"] = "5-5"
for n in (208, 255, 258, 261):
    b.sec(n)["enemies"][0]["damage"] = "1-6"       # never used: the wizard fights with spells until it teleports away

# ── Combat special rules ─────────────────────────────────────────────────────
b.events(15, combat({"type": "enemy_magic", "mp": 30, "target": "Lícs"}))
for n in (33, 145, 264):
    b.events(n, combat({"type": "enemy_magic", "mp": 23, "target": "Burnuszos idegen"}))
for n in (208, 255, 258, 261):
    b.events(n, combat({"type": "enemy_magic", "mp": 37, "flee_when_empty": True, "target": "Varázsló"}))
b.events(258, combat({"type": "enemy_first_round"}))
b.events(75, combat({"type": "permanent_damage", "target": "Kísértet"}))
for n in (126, 134, 223):
    b.events(n, combat({"type": "no_magic"}))                 # the skeleton warrior is immune to all magic
for n in (66, 98, 101, 162):
    b.events(n, combat({"type": "only_magic", "target": "Gólem"}))
for n in (194, 299):
    b.events(n, combat({"type": "fixed_weapon_damage", "amount": 1, "target": "Homokrém"}))
b.events(299, combat({"type": "enemy_first_round"}))
b.events(236, combat({"type": "enemy_regenerate", "amount": 5, "target": "Farkasember"}))

# ── Defeat links ─────────────────────────────────────────────────────────────
# Secs 15 and 75 print their win / defeat links the wrong way round (checked on the scan: 15 win -> 115,
# defeat -> 232; 75 win -> 9, defeat -> 112). 115 and 9 are the death passages and 232 / 112 read as victories,
# so the targets are swapped here. Secs 184 and 195 print a defeat that is NOT death (the player wakes up /
# is rescued): `survive_defeat` makes the engine continue there with that many life points instead of ending.
for n, win, lose in ((15, 232, 115), (75, 112, 9)):
    sec = b.sec(n)
    sec["choices"][0]["target"], sec["choices"][1]["target"] = win, lose
    sec["choices"][1]["defeat"] = True
    head, _, _ = sec["text"].rpartition("\nHa győztél,")
    sec["text"] = head + f"\nHa győztél, lapozz a {win}-re!\nHa téged győztek le, lapozz a {lose}-re!"
for n in (184, 195):
    b.sec(n)["choices"][1]["survive_defeat"] = 1

b.save()
