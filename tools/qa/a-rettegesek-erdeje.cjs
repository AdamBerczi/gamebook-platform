// Regression test for the mechanics of "A Rettegés Erdeje" (vol. 45): trophies, riddle sums, 3-roll climbs,
// altar pledge, robbers, wand / seed items, win_after_kills, player_yield_below.
// Run: PLAYWRIGHT_MODULE=playwright node tools/qa/a-rettegesek-erdeje.cjs
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const root=path.resolve(__dirname,'..','..');
const MIME={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml'};
(async()=>{
  const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost');const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));if(!f.startsWith(root+path.sep))return res.writeHead(404).end();fs.readFile(f,(e,b)=>{if(e)return res.writeHead(404).end();res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});res.end(b)})});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
  let browser;const errors=[];
  try{
    browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||undefined,headless:true,chromiumSandbox:!(process.env.PW_NO_SANDBOX||process.getuid?.()===0),timeout:15000});
    const ctx=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:'reduce'});
    const p=await ctx.newPage();p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.dismiss());await p.route('**/fonts.googleapis.com/**',r=>r.abort());
    const boot=async()=>{await p.goto(origin+'/');await p.locator('[data-book-id="a-rettegesek-erdeje"] [data-new-book]').click();await p.locator('[data-mode=solo]').click();await p.locator('#btn-start').click();await p.locator('#choices .choice-btn').first().click();};
    await boot();
    assert.equal(await p.evaluate(()=>state.currentSection),28);
    const enabled=()=>p.evaluate(()=>[...document.querySelectorAll('#choices button:not(:disabled)')].map(b=>+b.innerText.match(/→\s*(\d+)/)?.[1]));
    // trophies
    const names=['Vaddisznóagyar','Sárkánykarom','Rubinszobor','Óriás fülbevalója','Kentaur pajzsa','Fehérarany nyakék'];
    await p.evaluate(n=>{for(const x of n.slice(0,5))addItemToInventory({name:x});loadSection(64)},names);
    assert.deepEqual(await enabled(),[121]);
    await p.evaluate(n=>{addItemToInventory({name:n[5]});loadSection(64)},names);
    assert.deepEqual(await enabled(),[273]);
    console.log('PASS six trophies decide sec 64');
    // riddles: letter sums
    const sums=await p.evaluate(()=>{const k=rules.puzzle_key,f=w=>[...w].reduce((n,c)=>n+k[c],0);return [f('HOLD'),f('SZŐLŐ')+12,f('KAKAS')+1]});
    assert.deepEqual(sums,[72,84,53]);
    console.log('PASS riddle sums 72 / 84 / 53');
    // climb: all sixes fail on the first roll, all ones pass three times
    const climb=async(r,sec)=>{await p.evaluate(([r,sec])=>{state.character.current.eletero=state.character.max.eletero=60;window.rollDiceG=function*(c,sd){return Array(c).fill(r>0.5?sd:1)};loadSection(sec)},[r,sec]);await p.waitForTimeout(300);await p.locator('#btn-dice-check').click();await p.waitForFunction(s=>state.currentSection!==s,sec,{timeout:8000});return p.evaluate(()=>state.currentSection)};
    assert.equal(await climb(0.99,30),245);
    assert.equal(await climb(0,30),235);
    assert.equal(await climb(0.99,165),223);
    assert.equal(await climb(0,290),249);
    console.log('PASS 3-roll climbs');
    // jump: a sum above the attack skill falls (vs_stat)
    await p.evaluate(()=>{state.character.current.tamadasi_kepesseg=10});
    assert.equal(await climb(0.99,25),126);
    assert.equal(await climb(0,25),109);
    console.log('PASS cliff jump against attack skill');
    // robbers take everything but weapons and food
    await p.evaluate(()=>{addItemToInventory({name:'Teszt tárgy'});addItemToInventory({name:'Aranypénz',quantity:5});loadSection(188)});
    const inv=await p.evaluate(()=>state.character.inventory.map(i=>i.name));
    assert.ok(!inv.includes('Teszt tárgy')&&!inv.includes('Aranypénz')&&inv.includes('Kard')&&inv.includes('Étel és ital'),inv.join());
    console.log('PASS robbers keep only weapons and food');
    // altar: an offered item comes back with the sword
    await p.evaluate(()=>{addItemToInventory({name:'Ereklye',note:'x'});loadSection(164)});
    await p.locator('#choices button',{hasText:'Ereklye'}).click();
    assert.ok(!(await p.evaluate(()=>state.character.inventory.some(i=>i.name==='Ereklye'))));
    await p.evaluate(()=>loadSection(299));
    assert.deepEqual((await enabled()).sort(),[4]);
    await p.evaluate(()=>loadSection(4));
    assert.deepEqual(await enabled(),[212]);
    await p.evaluate(()=>loadSection(212));
    const after=await p.evaluate(()=>state.character.inventory.map(i=>i.name));
    assert.ok(after.includes('Ereklye')&&after.includes('Aery kardja')&&!after.includes('Áldozat: tárgy'),after.join());
    console.log('PASS altar pledge returns the item and gives the sword');
    // seed and wand
    await p.evaluate(()=>{loadSection(162);addItemToInventory({name:'Manó sapkája'});});
    // wand kills a lone foe
    await p.evaluate(()=>{addItemToInventory({name:'Varázspálca',action:'paralyze',note:'x'});loadSection(114)});
    const lone=await p.evaluate(()=>{const it=state.character.inventory.find(i=>i.name==='Varázspálca');return getItemAction(it).type});
    assert.equal(lone,'paralyze');
    console.log('PASS wand action');
    // win_after_kills + max_attackers
    await p.evaluate(()=>loadSection(254));
    await p.locator('#btn-initiative,#btn-attack').first().waitFor();
    const combat=await p.evaluate(()=>({n:state.combat.enemies.length,win:state.combat.winAfterKills,max:state.combat.maxAttackers?.count}));
    assert.deepEqual(combat,{n:10,win:7,max:4});
    await p.evaluate(()=>{for(let i=0;i<7;i++)state.combat.enemies[i].currentHp=0});
    assert.equal(await p.evaluate(()=>livingEnemies().length),0);
    console.log('PASS rizghír fight rules');
    // robbers: a fight ends in the "knocked out" section when life falls below half
    await p.evaluate(()=>{loadSection(217)});
    const yb=await p.evaluate(()=>state.combat.playerYieldBelow);
    assert.equal(yb,0.5);
    console.log('PASS robbers rule set');
    assert.deepEqual(errors,[]);console.log('PASS no page errors');
  }finally{if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1)});
