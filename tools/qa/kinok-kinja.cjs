// Regression test for Kínok Kínja (vol. 46): item branches, the stripped states and the new generic combat rules.
// Run: PLAYWRIGHT_MODULE=playwright PW_NO_SANDBOX=1 node tools/qa/kinok-kinja.cjs
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const root=path.resolve(__dirname,'..','..');
const MIME={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml'};
(async()=>{
  const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost');const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));if(!f.startsWith(root+path.sep))return res.writeHead(404).end();fs.readFile(f,(e,b)=>{if(e)return res.writeHead(404).end();res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});res.end(b)})});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
  const errors=[];let browser;
  try{
    browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||undefined,headless:true,chromiumSandbox:!(process.env.PW_NO_SANDBOX||process.getuid?.()===0),timeout:15000});
    const ctx=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:'reduce'});
    const p=await ctx.newPage();p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.type()==='confirm'?d.accept():d.dismiss());await p.route('**/fonts.googleapis.com/**',r=>r.abort());
    const boot=async()=>{await p.goto(origin+'/game.html');await p.locator('[data-book-id="kinok-kinja"] [data-new-book]').click();await p.locator('[data-mode="solo"]').click();await p.locator('#btn-start').click();await p.locator('#choices .choice-btn').first().click();};
    const opts=()=>p.evaluate(()=>[...document.querySelectorAll('#choices button:not(:disabled)')].map(b=>+b.innerText.match(/→\s*(\d+)/)?.[1]));
    const names=()=>p.evaluate(()=>state.character.inventory.map(i=>i.name).sort());
    const give=(...n)=>p.evaluate(ns=>{for(const x of ns)addItemToInventory(typeof x==='string'?{name:x,note:''}:x)},n);
    const clear=()=>p.evaluate(()=>{state.character.inventory=[];state.character.equipped={};renderInventory()});
    const go=id=>p.evaluate(i=>loadSection(i),id);

    await boot();
    assert.equal(await p.evaluate(()=>state.currentSection),1);
    assert.equal(await p.evaluate(()=>state.character.base.eletero>=14),true);
    // ── item branches
    await clear();await go(37);assert.deepEqual(await opts(),[213]);
    await clear();await give('Sárkánygyűrű');await go(37);assert.deepEqual(await opts(),[190]);
    await clear();await go(147);assert.deepEqual(await opts(),[62]);
    await clear();await give('Ládika');await go(147);assert.deepEqual(await opts(),[256]);
    await clear();await go(114);assert.deepEqual(await opts(),[56]);
    await clear();await give('A ládika gazdájának tanácsa');await go(114);assert.deepEqual(await opts(),[299]);
    await clear();await go(226);assert.deepEqual(await opts(),[123]);
    await clear();await give('Óriáserő öve');await go(226);assert.deepEqual(await opts(),[17]);
    await clear();await go(274);assert.deepEqual(await opts(),[15]);
    await clear();await give('Őr köpenye');await go(274);assert.deepEqual(await opts(),[262]);
    await clear();await go(127);assert.ok(!(await opts()).includes(50));
    await clear();await give('Sötét tünde alak');await go(127);assert.ok((await opts()).includes(50));
    await clear();await give('Sötét tünde alak');await go(194);assert.ok(!(await opts()).includes(54)&&(await opts()).includes(245));
    await clear();await give('Sötét tünde alak','Átalakító ital (azonnal megittad)');await go(194);assert.ok((await opts()).includes(54)&&!(await opts()).includes(245));
    console.log('PASS item branches (ring, chest, advice, belt, cloak, potion form)');
    // ── items handed out
    await clear();await go(8);assert.ok((await names()).includes('Sárkánygyűrű'));await go(43);assert.ok(!(await names()).includes('Sárkánygyűrű'));
    await clear();await go(201);await p.evaluate(()=>{});assert.ok((await names()).includes('Óriáserő öve'));
    assert.equal(await p.evaluate(()=>sumActive('damage_bonus')),5);
    await clear();await go(152);assert.ok((await names()).includes('Hosszúkard'));
    await clear();await give({name:'Kard',slot:'weapon',damage:'1-6'});await go(283);assert.ok(!(await names()).includes('Hosszúkard'));
    console.log('PASS item gains, loss, belt damage bonus, longsword only without a sword');
    // ── stripped state
    await p.evaluate(()=>{state.history=[1];});await go(1);
    await clear();await give('Kard','Fáklya','Étel és ital','Gyógyital','Varázskönyv','Aranypénz','Ezüstpénz','Ládika','Sárkánygyűrű');
    await p.evaluate(()=>{state.history=[1,99]});await go(64);
    assert.deepEqual(await names(),['Ládika','Tőr']);
    assert.equal(await p.evaluate(()=>state.character.equipped.weapon),'Tőr');
    await clear();await give('Kard','Ládika');await go(204);assert.deepEqual(await names(),['Tőr']);
    console.log('PASS stripped states keep only the chest (and the dagger)');
    // ── life and death outside combat
    await clear();await go(20);assert.equal(await p.evaluate(()=>document.getElementById('screen-game').classList.contains('defeat-screen')),true);
    await boot();await clear();await give({name:'Gyógyital',qty:1,note:'12 életerőpontot gyógyít'});await p.evaluate(()=>{state.character.current.eletero=5});await go(20);assert.deepEqual(await opts(),[103]);
    await go(103);assert.ok(!(await names()).includes('Gyógyital'));assert.equal(await p.evaluate(()=>state.character.current.eletero),17);
    console.log('PASS sec 20: no potion = death, potion = rescue');
    // ── new combat rules
    await boot();
    const combatOf=async id=>{await go(id);return p.evaluate(()=>{const c=state.combat;return {n:c.enemies.length,twice:c.speedPotion,range:c.playerDamageRange,afterFirst:!!c.afterFirstPenalty,pen:{...c.tempPenalties},e0:{abs:c.enemies[0]._firstHitAbsorbed,mirror:c.enemies[0]._mirrorImages,mp:c.enemies[0]._mp,fixed:c.enemies[0]._fixedWeaponDamage,per:c.enemies[0]._periodic?.parity,skip:c.enemies[0]._skipFirstRound,multi:c.enemies[0]._multiAttack,dm:c.enemies[0]._attackDamages},maxAtt:c.maxAttackers?.count||0,first:c.playerFirstRound,enemyFirst:c.enemyFirstRound}})};
    let c=await combatOf(36);assert.equal(c.twice,true);assert.equal(c.range,'1-2');
    c=await combatOf(212);assert.equal(c.twice,true);assert.equal(c.range,'2-4');assert.equal(c.e0.multi,2);
    c=await combatOf(23);assert.equal(c.afterFirst,true);assert.equal(c.n,2);
    c=await combatOf(227);assert.equal(c.pen.tamadasi_kepesseg,4);
    c=await combatOf(40);assert.equal(c.e0.abs,true);
    c=await combatOf(250);assert.equal(c.e0.mirror,4);assert.equal(c.e0.mp,35);
    c=await combatOf(75);assert.equal(c.n,4);assert.equal(c.e0.fixed,19);
    c=await combatOf(228);assert.equal(c.first,true);assert.equal(c.e0.skip,true);
    c=await combatOf(246);assert.equal(c.e0.per,'even');
    c=await combatOf(294);assert.equal(c.e0.multi,6);assert.deepEqual(c.e0.dm,['1-6','1-6','1-3','3-9','2-8','1-6']);
    c=await combatOf(284);assert.equal(c.pen.vedettsegi_szint,2);
    c=await combatOf(278);assert.equal(c.n,4);assert.equal(c.maxAtt,2);
    c=await combatOf(14);assert.equal(c.enemyFirst,true);
    c=await combatOf(19);assert.deepEqual(c.e0.dm,['1-6','1-6','2-12']);
    console.log('PASS combat rules are stamped on the foes');
    // ── rule behaviour: first hit absorbed, mirror images, darkness after the first attack
    await go(40);
    const r=await p.evaluate(()=>{state.character.current.tamadasi_kepesseg=60;const e=state.combat.enemies[0];const orig=Math.random;Math.random=()=>0.99;
      runDiceSync(resolvePlayerAttackOnG(0));const afterFirst=e.currentHp;runDiceSync(resolvePlayerAttackOnG(0));Math.random=orig;return {full:e.eletero,afterFirst,afterSecond:e.currentHp}});
    assert.equal(r.afterFirst,r.full);assert.ok(r.afterSecond<r.full);
    await go(23);
    const d=await p.evaluate(()=>{const base=state.character.current.tamadasi_kepesseg;const orig=Math.random;Math.random=()=>0.01;runDiceSync(resolvePlayerAttackOnG(0));Math.random=orig;return {base,now:state.character.current.tamadasi_kepesseg}});
    assert.equal(d.now,d.base-4);
    await go(1);assert.equal(await p.evaluate(()=>state.character.current.tamadasi_kepesseg),d.base,'penalty is reverted when the section is left');
    await go(250);
    const m=await p.evaluate(()=>{state.character.current.tamadasi_kepesseg=60;const e=state.combat.enemies[0];const orig=Math.random;let seq=[0.99,0.5,0.01];let i=0;Math.random=()=>seq[i++]??0.5;
      runDiceSync(resolvePlayerAttackOnG(0));const img=e._mirrorImages;Math.random=orig;return {img,hp:e.currentHp,full:e.eletero}});
    assert.equal(m.hp,m.full);assert.equal(m.img,3);
    console.log('PASS first hit absorbed, darkness after the first attack, mirror image bursts');
    // ── dice checks
    await boot();await go(229);assert.equal(await p.evaluate(()=>!!document.getElementById('btn-dice-check')),true);
    await go(34);assert.equal(await p.evaluate(()=>!!document.getElementById('btn-dice-check')),true);
    await go(143);assert.equal(await p.evaluate(()=>!!document.getElementById('btn-dice-check')),true);
    const roll=async(id,setup,rnd)=>{await boot();await p.evaluate(setup);await go(id);await p.evaluate(v=>{const o=Math.random;window.__o=o;Math.random=()=>v},rnd);await p.locator('#btn-dice-check').click();await p.waitForTimeout(1800);await p.evaluate(()=>{Math.random=window.__o});return p.evaluate(()=>state.currentSection)};
    assert.equal(await roll(229,()=>{state.character.current.vedettsegi_szint=10},0.01),47);          // 2+15 = 17 > 10: the bolt hits
    assert.equal(await roll(229,()=>{state.character.current.vedettsegi_szint=18},0.01),191);         // 17 is not above 18: it misses
    assert.equal(await roll(143,()=>{state.character.current.tamadasi_kepesseg=12},0.99),210);        // 12 + 12 = 24 > 21
    assert.equal(await roll(143,()=>{state.character.current.tamadasi_kepesseg=8},0.01),268);         // 2 + 8 = 10
    assert.equal(await roll(34,()=>{},0.99),150);                                                     // d6 = 6 is even
    assert.equal(await roll(34,()=>{},0.01),89);                                                      // d6 = 1 is odd
    console.log('PASS dice check sections render and decide');
    assert.deepEqual(errors,[]);await ctx.close();
    console.log('PASS no page errors');
  }finally{if(browser)await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
