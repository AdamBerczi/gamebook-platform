# AGENTS.md — working on the Gamebook platform

Read `CLAUDE.md` first for the project background, the data schema and the per-book notes. This file is the checklist for agents (Claude, Codex or anyone else). It records how a new book gets in and what must be checked before the work is called done. Where `CLAUDE.md` and the code disagree, the code wins, and `CLAUDE.md` should be corrected in the same PR.

## Ground rules

- Default branch is `master`. Work on a branch and open a PR. Do not merge or deploy without Adam's go-ahead.
- Never commit scans, PDFs, raw page images or raw OCR output (copyright). Covers are the only exception: crop the cover from the scan and save it as `books/<id>/images/cover.jpg`.
- No frontend build step. Run the Node/Playwright checks below and the guarded Worker deployment flow at the end.
- Keep engine changes generic (data fields, not book names). Do not touch styling or layout in a book-import PR.
- `index.html` redirects to `game.html`. The real page is `game.html`, and the D2R theme lives in `d2r*.css` / `d2r*.js`. `game.js` is the engine, and the HUD files wrap its globals, so a rename in `game.js` can break `d2r-hud.js`.
- Bump the `?v=` cache-busting strings in `game.html` when you change JS or CSS.

## Book intake flow

### 1. Get a readable source
- Source PDFs are scans (no text layer, one PDF page = two book pages). Put them in the project files folder, never in git.
- Tesseract is not good enough (2–4% word errors, lost line edges). The old Haiku page OCR merged sections. What worked is to render each spread at about 1560 px wide (`pdftoppm -r 170 -jpeg`), read it directly and type a transcript.
- If the PDF has an embedded text layer (Megmérgezve), it can save work, but it must be spell-checked with hunspell `hu_HU`, with ő/ű and hyphenation fixed. Compare a sample against the scan. Drive's reader only gives the first 80 pages.
- Transcript format: every section starts with its number alone on a line (`42.`), then the text, then choice lines as printed (`Ha ..., lapozz a 42-re!`). Keep the prologue ("Előzmények") in a separate file.
- Keep transcripts and notes in the project files folder (`/mnt/project-files/<work-dir>/`) so they outlive the session.

### 2. Validate the transcript before building
Write or reuse a small validator (header regex, "lapozz a/az N-re/ra" grammar, reachability). It must show:
- 300 headers, in order, none missing, none duplicated.
- No grammar errors in the `lapozz` lines. The printed book has typos (for example "a 55-re"). Keep what is printed and list the oddities.
- Reachability from section 1 (see the next section for what counts as an edge).
- Unlinked sections, which are usually a missed header or a mis-read digit. Re-read the scan before assuming the book is wrong.

### 3. Build the book
1. Create `books/<id>/rules.json`. Copy the nearest sibling book and change `book_id`, prologue, starting equipment, race list and rolls. The format is: `stats` and `races` as objects keyed by id, the `damage_table`, `attack_spells` / `defense_spells`, and `puzzle_key` where there is a cipher.
2. Compare the rules pages of the book with the copied `rules.json` (stat rolls, race modifiers, damage table, spell costs). Spell costs and damage tables differ between volumes, so do not assume. Record every difference.
3. `python pipeline/10_apply_rescan.py <id> <transcript> [--apply]` rebuilds text, choices, enemies and flags and keeps hand-made data. Run it as a dry run first.
4. Write a curation script `pipeline/NN_curate_<id>.py` (use `curate_lib.py`). It adds what a transcript cannot carry: events (stat/item/gold changes), dice checks, item requirements on choices, riddle answers (`puzzle_answer`), combat special rules and shop blocks. It must reset its own curated data first, so it can be re-run.
5. Re-run `python pipeline/16_audit_rules.py` and `python pipeline/23_audit_foe_rules.py` after the curation scripts (both are idempotent, and the curation scripts rebuild their books). Foe sentences are hidden from the section text only when a COMBAT rule backs them, so a rule you add shows up in the combat window and leaves the text; one you leave out stays in the text.
   Then run `python pipeline/17_audit_item_choices.py` (also idempotent, last of all): it makes the printed item branches exclusive (see "Item branches" below).
6. `python pipeline/export_texts.py <id>` writes `books/<id>/sections_text.txt`, and `python pipeline/generate_section_map.py <id>` writes `section_map.json`. Commit both.
7. Add the cover (`books/<id>/images/cover.jpg`) and an entry in `books/index.json` with every field (id, title, author, year, series, volume, cover, sections, rules, description).
8. Add a short entry for the book to `CLAUDE.md` (sections, stats, races, mechanics, simplifications) and update the book list.

Do not use `07_extract_events.py` (Haiku) as the final source of events. Its output was mostly hallucinated on Viharűzők. Hand-curate events from the clean text.

### Loop-back rule (every book, automatic)
Books that send the player back to an earlier section must not repeat rewards or fights. The engine already handles it generically, so intake only has to check the data:
- Item, gold, stat and `gives_items` / `takes_items` events fire on the **first visit only** (`loadSection`); a revisit shows the toast "Itt már jártál". Optional pickups are remembered per section and item (`state.flags.pickups`). Never give items through a choice or an `optional` button without a key.
- A won fight is remembered in `state.flags.defeatedFoes[sectionId]` (set in `combatVictory`, saved with the run). On a revisit the section shows a "legyőzted az ellenségeket" note and the printed victory choices, no fight. Fleeing is not a win.
- If the printed text of a section really means a **new** fight on every visit, set `repeat_combat: true` on that section in the curation script. Likewise repeatable gains (shops, genie wishes) must be modelled as shops/choices, not first-visit events.
- For every new book, list sections that can be reached twice (`generate_section_map.py` incoming edges from later sections) and read the ones with a fight or a gain. QA: `node tools/qa/revisit.cjs`.

### 4. Things to check in the printed rules and text
These are the problems that were found after earlier imports. Check each one for every new book.

**Rules**
- Stat roll formulas, including bonus dice (A Fekete Lovag, A Halálontúli Király use extra dice on top of the base rolls).
- Race modifiers and special flags (for example the Ork's halved VE).
- Initiative rule, damage table (check that every range in the table is rolled correctly. Formulas such as `d6+d6-1` must parse), and the weapon damage of the starting kit.
- Spell costs, damage and the attack/defense lists. They differ per volume. Check the spell and item names for typos (e.g. "Varázskönyv", not "Varázskőnyv").
- Prologue gifts that replace the normal kit, and armour that absorbs damage (`damage_reduction`).

**Items**
- Every `requires`, `requires_absent`, `ITEM_GAIN` and `ITEM_LOSE` name must match an item the player can really get, spelled identically. Read the choices that say "Ha van nálad …": each needs a `requires`, or it is open to everyone.
- Quantities (3 stones needed, 2 can be found) must add up. If the book contradicts itself, leave it as printed and flag it.
- Weapons need a damage value and a `slot`. Items with effects (`damage_bonus`, `damage_reduction`, `magic`, charges) must carry those fields, and the sec 1 starting kit must pass every field.
- Bonuses that come from worn items must survive `REST` and removal. Armour counts only when worn or carried as the item defines.

**Item branches ("Ha van nálad X … / Ha nincs …")**
- Every choice that the printed text ties to an item needs `requires` (all of them), `requires_any` ("valamilyen kulcs": one is enough) or `requires_mp` (enough Varázserő for a spell). Its itemless twin ("Ha nincs", "Ha egyik sincs nálad", "Ha nem tudsz") needs `requires_absent` (hidden while the player owns any listed item; `{item, qty}` = owns at least qty) or `requires_mp_lack`. The engine then offers only the branch that fits the inventory, and drops the locked "van nálad" branch when its itemless twin is printed next to it.
- `pipeline/17_audit_item_choices.py` pairs "Ha nincs" with the `requires` choices next to it automatically and holds an explicit table for the choices that had no `requires` at all. Add the new book's gaps to that table, or set the fields in the curation script, then run it with `--report` to see what it would still change.
- Check script: for every section, list choices whose text matches `van nálad|nincs|egyik sincs|viselsz|használod` and that carry none of those fields. Each must be explained (a count of magic items, a story state such as the horse of A Fekete Lovag sec 88, or a plain "no more questions"). Every item name must exist as an `ITEM_GAIN` / start item, otherwise the branch can never open: look for "fekete üvegcse"-type items that the text hands out but the data never gives.

**Monsters and combat**
- Every combat section has a stat block (ÉP, TK, VS, damage). A missing damage value silently falls back to 1d6.
- Read the full text of each fight for rules that the data does not carry: regeneration, multiple attacks, drain, magic immunity, first-round bonuses, "wins after N hits", poison, spell reflection. Put them in `special_rules` with a `target` that matches the enemy name exactly. If the engine cannot express a rule, say so under "Simplifications" in `CLAUDE.md`, and do not leave it silent.
- Defeat routes: mark the printed "if you lost" choice with `defeat: true`, because wording-based detection misses many phrasings. Death outside combat uses `requires_hp: 'dead'`.
- Defeat is terminal in the engine (`showDefeat`): any choice with `defeat: true`, `requires_hp: 'dead'` or wording like "legyőztek" / "veszít" ends the adventure and hides the target's choices. So for every combat, read where the defeat link goes. If the player survives there (knocked out and wakes up, rescued, captured), the link must not be marked as a defeat and its text must not contain those words. Script check: list every combat choice that `isDefeatChoice` matches whose target section has choices of its own. For a survivable defeat use `survive_defeat: N` on the choice (continues with N life points). Check also that the win and defeat targets are not swapped in the print: the defeat target of a death is an ending, the win target is not (Rémkirály 15 and 75 were printed swapped).

**Links and mechanics**
- Reachability counting riddle answers: each answer summed with `rules.puzzle_key` must land on a section that confirms it. Store it as `puzzle_answer` so `generate_section_map.py` follows it. Expect 300/300. Any exception must be explained (an orphan section that the printed book never links to).
- Text-only references ("lapozz a 151-re" at any time) need a real choice, or the section can never be reached in the UI.
- Random jumps, chases, dice checks (`dice_check` options), luck tests (exactly two choices, success first) and shops (`price`, `currency`, weapons with `damage` and `slot`).
- Sections that the book wants repeated (payments, nights, poison) versus first-visit-only events. The engine runs events on the first visit only, so check loops.

### 5. Checks that must pass
```bash
node --check game.js && node --check d2r-hud.js
node tools/d2r/check_art.cjs
python -m py_compile pipeline/*.py
python -c "import json,glob; [json.load(open(f,encoding='utf-8')) for f in glob.glob('books/**/*.json', recursive=True)]"
python pipeline/generate_section_map.py <id>      # 300/300 reachable, riddles counted
python -m http.server 8000                         # then open /game.html
```
Then play the new book through the real UI with a headless Chromium bot (Playwright is preinstalled in cloud sessions). Click "Kaland kezdése" on the book card, start the game and click through 200–300 random steps (combat, luck tests, dice, puzzles, deaths). It must produce no `pageerror`, no stuck screen and no console error other than the known 404 for section illustrations. Also run one older book to check nothing regressed.

Finally, check by hand that:
- the book card shows the cover, series and volume,
- the character creation rolls and races match the rules pages,
- section 1 and the prologue read well,
- one combat, one luck test, one shop or dice section (if any) and a death screen work.

### 6. PR notes
State plainly in the PR body: which books, how the text was read (scan or text layer), the reachability result, the printed oddities left as printed, the open questions for Adam, and the mechanics that are simplified or text-only. Do not claim a check that was not run.

## Reviewing a contributor's changes (what to look at)
- A change to a combat, defeat or save path needs a bot run on at least two books, and one with `requires_hp: 'dead'` (Megmérgezve).
- Defeat is terminal (`showDefeat`). Check that it still reaches the printed death section and offers a way out. Known gaps: there is no "load save" button on the defeat screen, and a non-lethal defeat link (the player survives in the target section) is cut off, because the engine treats every defeat link as death (Rémkirály 184 and 195 reproduced in the browser).
- Whenever the HUD generator or controls change, update the matching contract in `d2r-realism.js` and run `node tools/d2r/check_art.cjs`. Verify the actual rendered `.br-art` HUD on desktop and mobile, not just working controls: an outdated contract silently displays the old artwork.
- Visited-choice marking, spell belt and the HUD must not change game rules. If a UI PR touches `game.js`, read the diff for rule changes.
- Known remaining items (from `audit/bug-report-2026-12-21.md` and `audit/items-and-monsters-audit-2026-12-21.md`, kept in the project files): save/load re-running entry effects, first-visit-only events on loops, text-only mechanics, the open "Éjfekete kő" question. Re-check these before assuming they are fixed.

## December 22 single-player integrity audit

The independent Astra review and disposable Edge regression tests cover 11 books / 3,302 sections. Re-run the regression suite after touching the engine (install Playwright locally or point PLAYWRIGHT_MODULE and BROWSER_PATH to an installed Playwright/Chromium):

```bash
node tools/qa/integrity.cjs
node tools/qa/saves.cjs
node tools/d2r/check_art.cjs
```

- Starting gear and roll rules belong to the **printed rules chapter AND the introduction**. A prologue replacement supersedes overlapping normal gear; do not omit other listed equipment. Grant the kit once at `rules.start_section || 1` (which can be §24); never assume §1. A previously saved empty character at the original non-1 first section can be repaired unambiguously, but never silently add another kit to later saves.
- Source checked on Dec 22 (original PDF spread page numbers): Mágusok Tornya #22 p4, A Démon Szeme #23 p4, Viharűzők #24 p3, Megmérgezve #26 p3, A Halálontúli Király #44 p5, A Fekete Lovag #47 p5: the first four base HP dice that roll 1 are rerolled once (`reroll_ones_first: 4`). Fekete Lovag bonus rolls (p14 left) do not reroll; the other 5 books' original rules pages were not independently verified. Gear pages: #22 p8R/9L (+4 torches, 5 silver alongside §1 replacement gear); #23 p8R/9L (5 silver + named mundane supplies); #24 p7R/8L; #26 p7R/8L; #44 p9R/10L; #47 p9R/10L (facövekek, tűzszerszám, sátor, kötél, zsineg). #44 p13R/14L confirms armor absorbs 2 physical/magic hit damage and sword's additional 2d6 once if either initial die is 6. #47 p12R explicitly prints the impossible 6–16 range and 2d6+2 expression; preserve published expression, flag discrepancy, do not invent a different rule.
- Distinguish `requires_not_all` (inverse of owning **all** listed items) from `requires_absent` (none listed). Voluntary refusal choices get `keep_open: true`, not absence predicates. Worn-only protection uses `requires_equipped` / `requires_unequipped`; optional events use `optional: true`. `consume_any` spends one item of the listed types on choice; `bypass_luck` chooses an available extra branch without starting an unnecessary roll.
- Saves are ruthless (see CLAUDE.md "Save system"): every step is stored before it is shown, a death or an ending deletes the save (`endRun`), and a roll that decides the way is stored with `lockNav` before the page turns. Never add a code path that restarts a fight or a roll from an older snapshot, and never write a save for a dead run. Temporary combat bonuses/penalties are stored with the fight, not in the saved stats, and a delayed roll may navigate only from its own still-connected section. Potion effects use HP when actually consumed. Currency uses exact item IDs, never a substring such as arany (a golden key is not a coin).
- A Démon Szeme §101's mask is an inventory-use link to §151, not a mandatory reader choice; return is dynamic via history. Fekete Lovag §135 still requires 3 stones; only two genuine printed-transcript grants exist (§126/148), no invented third. Victory is structurally reachable by another route; scan completeness and exact printed placement of the third stone remain unresolved. Megmérgezve's 3 documented orphan sections remain as printed. No scans or raw OCR included in git.

## Two-hero inventory
The bottom HUD inventory hotspot opens both heroes' grids in party mode (side by side on desktop/tablet, stacked on narrow screens); solo mode uses its existing inventory. Both use the same forge raster artwork and classifier, including the character art and SVG fallback. Exact gold and silver currency counters never hide quest keys. Keep equip and transfer bound to the selected hero, and keep the original item-use and visited-choice controls reachable. Run `node tools/qa/party-inventory.cjs` with the same Playwright and browser settings as the integrity suite.

## Family accounts (staged migration; don't remove Access prematurely)

The Worker in `family-worker.mjs` must run before **all** static assets, with
`FAMILY_DB` bound to the dedicated Gamebook D1 database. Apply
`family-schema.sql` before deploying. Set `FAMILY_PEPPER` to an independent
cryptographically random 32+ byte secret using Wrangler/Cloudflare secrets; never
commit it. Do not rotate without a planned password migration. The password
KDF is HMAC-peppered PBKDF2-SHA256 with a unique random salt and 100,000 native
iterations (Cloudflare runtime ceiling); passwords must be 12–128 characters.
Check the deployed KDF under the actual Workers CPU plan. Sessions are hashed
random bearer tokens, Secure/HttpOnly/SameSite Strict and expire after 14 days;
database guards, throttles, same-origin checks, and per-account CAS revisions
protect the application and saves.

Owner setup is only available while the existing Gamebook Cloudflare Access
app authenticates the real owner. Set `ACCESS_TEAM` (issuer URL),
`ACCESS_AUD` (the **Gamebook** application's exact audience), and
`OWNER_EMAIL` in worker settings (not the repo). The setup route validates the
signed JWT against Cloudflare's published rotating keys, issuer, audience,
expiry, email and optional nbf; the database permits only one owner. Owner
creates their chosen username/password in the login form. Never send a password
in chat or accept a guessed audience. If Access verification is unavailable,
stop the migration or use a secure, expiring, single-use enrollment code
inserted into `invites` by the administrator (hash SHA-256, never log plaintext).
No public self-registration. Log in with the owner password before removing the
old Access app. Verify direct unsigned book/asset/API requests are denied by the
Worker itself after a **staged test**; do not remove other Access apps. Test
owner/member sign-in and logout, separate saves, stale-tab conflicts, mobile,
and independent device reload. Preserve the existing URL to avoid orphaning
local browser saves. Owner can explicitly import legacy local progress into an
empty account, leaving original keys intact. No automatic transfer to other
accounts. A conflicting cloud revision is never overwritten; local recovery
journals can be exported and a matching-revision journal can be retried from
the menu. An administrator may disable family access without deleting saves.
Family invite codes expire in seven days, are single-use, and should be shared
only with the intended family member. No email addresses or credentials are
stored in the repository.

Local QA: `node tools/qa/family-auth.cjs` (Node 26 SQLite adapter + Playwright;
requires local Playwright and browser like integrity tests). It uses disposable
synthetic users, no real data, checks owner JWT validation, access controls,
invitation, CSRF, account isolation, stale revision, member disable/revoke,
and mobile login/switch. This does not substitute for the live Worker test:
local workerd could not start on Onyx (`spawn UNKNOWN`); verify on actual
Cloudflare before switching off Access. Existing static QA can run on loopback.


## Guarded production releases (Dec 22 incident)
Cloudflare Workers Builds used `npx wrangler deploy` for master and
`npx wrangler versions upload` for non-production branches. Branch uploads
without runtime secrets became the latest uploaded version; Wrangler inherits
from that version, not necessarily the active production version. Rollback
changes the active version but not the latest uploaded one. Merely setting
`keep_vars` is insufficient; it preserves plain variables, not lost secret
bindings. Non-production branch builds are now disabled for this Worker.
Production deploy command: `node tools/deploy-gamebook.mjs` (pinned Wrangler).
It runs the realistic HUD art contract (a regression must block release), verifies the active version, uploads without promotion, inspects the exact
candidate for all four required secret bindings and the correct D1/ASSETS
bindings, then promotes only that candidate. `[secrets].required` also rejects
uploads that lack required secrets. Never run unguarded `wrangler deploy`.
If a preview or deploy strips secrets, restore the latest good deployment
without rotating the pepper. The supported Cloudflare Workers Version API
can inherit secret bindings from a specific known-good version UUID without
handling plaintext. Verify the repaired candidate before promotion; the
existing D1 database stays intact. The four names (never values) are in
wrangler.toml. Test the guard with `node tools/deploy-gamebook.mjs --self-test`;
`--check-version UUID` checks an uploaded version without deploying.
Achievements use familyStorage and cloud progress under hk_achievements,
not shared browser localStorage. Old browser achievements remain untouched;
do not silently import them into another account.
## Dec 22, 2026 release log (Budapest)
- #23, #24: fixed spellbook width and unique icons; spell detail on click/tap,
  defensive reactions/counterspells; import/QA checklist.
- #25–29 consolidated in #30: shop and enemy stat rules, one local save slot
  per book with backup, corrected Rémkirály printed links, exclusive choices,
  HUD hotspots/slots. #31 restored the original realistic Diablo-inspired HUD.
- #32, #33, #38: added A jégmező harcosa (#38), A Sárkány vére (#53),
  Őserők ura (#52). #34, #35, #39: DM mode with physical dice, 180-degree
  rotation for family play, on-screen dice entry rather than browser prompts.
- #36, #37, #43: realistic grid inventory, equipment slots, drag/drop,
  attributes, tap-pinned tooltips, tablet sizing and original forged item
  artwork. #40, #42, #44, #45: two-player party, independent equipment,
  trade/currencies, DM enemy targeting, fight pace, paired Diablo II-style
  inventory panels on desktop/mobile. #47 added three-player support.
- #41: source-checked kit and stat rolls, rule/event/choice fixes and terminal
  death/save protection. See the source audit above for unresolved printed
  contradictions; do not silently invent solutions.
- #48: invite-only account login, role-based access, D1 cloud progress,
  per-account saves/completions, optimistic revisions and recovery journals.
  Owner activated and confirmed able to play. Keep original origin so legacy
  saves can be explicitly imported after sign-in. Family members each choose
  their own username/password via a single-use invitation. The owner uses
  Családtag meghívása / Családtagok to grant/revoke access; existing owner
  chooses Kijelentkezés to switch. Never ask for a password or invite code
  in an issue, PR or chat; do not commit them. Old Access remains active
  until Adam approves the separate cutover after testing. No Home changes.
- #53 (combined #46, #49–52): added A mágus küldetése (#25) and Sólyomlovag
  (#30), for 13 books total; auto-saving on section traversal, finished
  combat and exit/visibility events, Mentés és kilépés replaces manual
  saves. Seven achievements per book, with hidden/spoiler reveal.
- Deployment incident: two git production deployments lacked four runtime
  secrets. Original values restored via exact-version inheritance, not
  regeneration; original D1 database and owner/password untouched. PR 53
  restored with the preserved bindings, Adam confirmed access. Subsequent
  production changes must use the guarded deployment flow above.
- Follow-up: achievement unlocks now use account-scoped cloud progress;
  desktop/mobile art compatibility permits the new save-and-exit control
  with no manual save/quick-save hotspot. Regression fixtures updated for
  the new-game overwrite confirmation and autosave API.

Open follow-ups: three-player/party audits identified actor-selection and
hazard edge cases and same-target summon stacking; do not claim those are
fixed until separately tested. Remove the old Gamebook-only Cloudflare
Access app after Adam explicitly confirms the final cutover; verify direct
book/API access is denied unauthenticated. The repository is public; no
secret values, source scans or private progress belong in commits.
- Foe turns are journaled (`jrBegin`/`jrNext`/`jrPush`/`jrandom`): every die, DM pick, defence decision or random choice made while a foe acts must go through them, or a closed tab could dodge or re-roll it (CLAUDE.md, Save system; `tools/qa/saves.cjs`).

## Corvus linking integration candidate (feature disabled)
- Corvus app entry uses /auth/corvus/start, with exact broker callback https://gamebook.corvuslabs.hu/auth/corvus/callback. No redirects, domain routes, or access policy changes are authorized by adding this code.
- Configuration defaults CORVUS_ENABLED=0. Existing four secrets, FAMILY_DB, ASSETS, worker-first protection, and Access policy remain unchanged. Never bind actual AUTH or populate AUTH_APP_SECRET until approved and deployment metadata verified. Enabled guard requires exact app/auth origins, secret and corvus-auth-prod service. Before promotion of an enabled candidate or --check-version, read only sqlite_master schema metadata from gamebook-family-auth and compare all four Corvus tables and three indexes to the reviewed additive migration (including mapping uniqueness); missing/mismatched schema blocks release. Add AUTH_APP_SECRET to [secrets].required only as part of explicitly approved enable release.
- Run additive migrations/0002_corvus_link.sql in synthetic D1 first; test twice (idempotent), then only approved production migration after backup/recovery rehearsal. Do not copy or reset any existing accounts, password hashes, progress rows, invites or saves. A lookup links opaque central user ID to existing immutable local user ID, one-to-one, not email or username. No automatic registration. Existing account disablement revokes local SSO sessions too.
- Before linking, complete old hostname cloud sync and export pending local recovery journals. The owner/member must sign in personally with their existing Gamebook username/password on the approved new hostname (host-only cookies do not cross origins), select Corvus linking, complete the central Google login and confirm the explicit link. The final same-origin confirmation validates the original live family session and fresh central entitlement/role before inserting the mapping. Browser-local recovery keys are not silently migrated. Existing legacy login remains available intentionally; if a revoked or conflicting central cookie exists, use explicit browser sign-out/reset and then sign in again. A broker logout failure after confirmed local cookie/session deletion is reported separately as global sign-out unconfirmed; the browser exits the game and notifies sibling tabs, with a warning that other Corvus applications may remain signed in.
- Existing saves remain addressed by the same local ID and CAS revision; no data transfer or overwrite. No extra production access or domain cutover until independently verified and separately approved. Keep existing Access on original and new hostname until actual security gates pass. Active session references are not logged.
- Anonymous Corvus sign-in prepares no D1 rows: a 5-minute HMAC-signed state/PKCE cookie rotates on start, and the broker one-use code is consumed exactly once. Authenticated link flows and pending confirmation tickets are admitted atomically with a 128 global and 3-per-local-account live cap; only the same browser session can rotate/consume its own matching ticket, and expiry cleanup does not delete unrelated live tickets. Callback accepts exactly code and state; other query parameters, duplicate parameters or request bodies are rejected.
- Local candidate checks: node --experimental-sqlite tools/qa/corvus-link.mjs and node --experimental-sqlite tools/deploy-gamebook.mjs --self-test. Re-run all original gameplay, save, party, art, family, source fidelity and direct file tests. Real Google/Worker proof and explicit user approval are mandatory for live linking.

## Corvus production Gamebook owner pilot (2026-12-23)
- Owner approved activation of exact `https://gamebook.corvuslabs.hu`; old workers.dev address and its original Access challenge remain intact. All book/data assets remain Worker-first and family-authenticated. Production Corvus feature enabled for the explicit owner; no other Corvus production account was granted Gamebook access. Old password and existing account ID/progress are preserved; never request passwords in chat or auto-match emails.
- Migration 0002 adds only four tables and three indexes to the existing family DB. Pre-existing user/save counts and latest revision were unchanged. Linking is a separate user action: existing original password login on the new host, then Link Corvus, then explicit confirmation. Do not change the default game launch until verified; avoid migrating browser-local recovery or changing original Access without approval.
- Require all original four secret names plus AUTH_APP_SECRET and the exact production AUTH binding; guard checks schema and bindings before every promotion. On Windows the fixed sqlite_master query is explicitly quoted as one CLI argument. Never commit actual secret values or account information.


## Corvus OAuth-only member provisioning candidate
- This supersedes older dual-proof instructions for the canonical host: only Corvus OAuth is accepted at gamebook.corvuslabs.hu. The original host remains a separate legacy login fallback; current owner mapping and saves stay untouched.
- A whitelisted broker member must have the explicit gamebook entitlement; portal-only users cannot provision. The callback validates the live member entitlement again and atomically creates a new local member ID and one-to-one mapping in a D1 batch. It never searches by name or email, links an existing legacy profile, copies progress, or replaces disabled/mismatched mappings.
- Fresh members start with empty progress; the reserved non-password marker cannot match the legacy PBKDF2 hash and is explicitly rejected by both legacy password and legacy session authorization. Opaque random display handles avoid storing identity-provider personal details. No schema migration beyond existing 0002 is needed.
- Deploy reviewed app code and verify guard, then grant the gamebook entitlement for explicitly approved members through the broker only. Do not grant owner role or copy owner data. First login is the individual's action; verify separate empty/synthetic progress, two simultaneous sign-ins, direct asset/API and revoked sessions. If rolling back, remove member entitlement first; retain mappings and saves.
- Deployment tests: node --experimental-sqlite tools/qa/corvus-link.mjs tests concurrent first login, rollback, account isolation and legacy rejection; node --experimental-sqlite tools/deploy-gamebook.mjs --self-test checks existing schema and secrets. Neither command contacts production.
