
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
    const p=await ctx.newPage();p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.type()==='confirm' ? d.accept() : d.dismiss());await p.route('**/fonts.googleapis.com/**',r=>r.abort());
    async function boot(id,mode='solo'){
      await p.goto(origin+'/');await p.locator('[data-book-id="'+id+'"] [data-new-book]').click();
      await p.locator('[data-mode="'+(mode==='party'?'party:2':mode)+'"]').click();await p.locator('#btn-start').click();
      if(mode==='party')await p.locator('#btn-start').click();
      await p.locator('#choices .choice-btn').first().click();await p.locator('.br-art').first().waitFor({state:'attached'});
    }
    const books=JSON.parse(fs.readFileSync(root+'/books/index.json')).books;
    for(const b of books){
      await boot(b.id);
      const stats=await p.evaluate(()=>({section:state.currentSection,start:rules.start_section||1,missing:rules.starting_equipment.filter(eq=>!state.character.inventory.some(i=>i.name===eq.item&&i.qty>=(eq.quantity??1))).map(i=>i.item),magic:state.character.current['varazserő']}));
      assert.equal(stats.section,stats.start,b.id);assert.deepEqual(stats.missing,[],b.id);if(b.id==='a-sarkany-vere')assert.equal(stats.magic,undefined);
    }
    console.log('PASS all '+books.length+' starting kits');
    await boot('magusok-tornya'); await p.evaluate(()=>showScreen('menu')); await p.locator('[data-book-id="a-sarkany-vere"] [data-new-book]').click();await p.locator('[data-mode=solo]').click();await p.locator('#btn-start').click();await p.locator('#choices .choice-btn').first().click();assert.equal(await p.evaluate(()=>state.character.current['varazserő']),undefined);console.log('PASS stat reset across in-page book switch');
    await boot('a-sarkany-vere');
    const keyTest=await p.evaluate(()=>{let out=[];for(let mask=0;mask<8;mask++){state.character.inventory=[];for(let i=0;i<3;i++)if(mask&(1<<i))addItemToInventory({item:['Jégkulcs','Homokkőkulcs','Ezüstkulcs'][i]});loadSection(106);out.push([...document.querySelectorAll('#choices button:not(:disabled)')].map(b=>Number(b.innerText.match(/→\s*(\d+)/)?.[1])))}return out});
    assert.deepEqual(keyTest,Array.from({length:8},(_,m)=>[m===7?270:206]));
    const save=await p.evaluate(()=>{loadSection(298);let a=autoSave();let before=latestBookSave(bookMeta.id).section;loadSection(17);return [a,before,autoSave(),saveGame(),latestBookSave(bookMeta.id)?.section??null]});
    assert.deepEqual(save,[true,298,false,false,null]);
    console.log('PASS eight key combinations; an ending deletes the save and nothing writes it back');
    await boot('a-sarkany-vere');
    assert.equal(await p.evaluate(()=>calcDamage('4')),4);
    const laterKit=await p.evaluate(()=>{state.character.inventory=[];loadSection(1);return state.character.inventory.length});
    assert.equal(laterKit,0);
    const falcon=await p.evaluate(()=>{loadSection(68);const atWoman=state.character.inventory.some(i=>i.name==='Sebesült sólyom');loadSection(40);const sword=state.character.inventory.find(i=>i.name==='Harcos nő kardja')?.damage;loadSection(160);loadSection(215);return {atWoman,sword,options:[...document.querySelectorAll('#choices button:not(:disabled)')].map(b=>+b.innerText.match(/→\s*(\d+)/)?.[1])}});
    assert.deepEqual(falcon,{atWoman:false,sword:'3-8',options:[52]});
    await boot('a-sarkany-vere');
    const trade=await p.evaluate(()=>{loadSection(176);return [...document.querySelectorAll('#choices button:not(:disabled)')].map(b=>+b.innerText.match(/→\s*(\d+)/)?.[1])});
    assert.deepEqual(trade,[296]);
    const refusal=await p.evaluate(()=>{addItemToInventory({item:'Griff tolla'});loadSection(23);return [...document.querySelectorAll('#choices button:not(:disabled)')].map(b=>+b.innerText.match(/→\s*(\d+)/)?.[1])});
    assert(refusal.includes(104)&&refusal.includes(171));
    await p.evaluate(()=>loadSection(28));
    assert(await p.locator('#choices .choice-btn:not(:disabled)').count()===2);await p.locator('#choices .choice-btn').filter({hasText:'141'}).click();
    assert.equal(await p.evaluate(()=>state.character.inventory.some(i=>i.name==='Gyógyital')),false);
    assert(await p.evaluate(()=>state.character.inventory.some(i=>i.name==='Sebesült sólyom')));
    console.log('PASS dragon fixed damage, no late kit, falcon, trade and refusal choices');
    await boot('viharuzok');
    await p.locator('.d2-view-d [data-hot="inv"]:visible').click();
    await p.evaluate(()=>addItemToInventory({item:'Aranykulcs'}));
    await p.locator('#gi-bag [aria-label="Aranykulcs"]').waitFor();let coins=await p.locator('#gi-stats .gi-gold').allTextContents();
    assert.deepEqual(coins,['Arany20','Ezüst5']);
    // Actual quick taps on a bag weapon and empty equipment slot; no 500ms block.
    await p.evaluate(()=>unequipItem('weapon'));await p.locator('#gi-bag [aria-label="Kard"]').waitFor();await p.locator('#gi-bag [aria-label="Kard"]').click();await p.locator('#gi-doll [data-slot="weapon"]').click();
    assert.equal(await p.evaluate(()=>state.character.equipped.weapon),'Kard');
    await p.locator('#d2-inv-close').click();
    console.log('PASS exact gold/silver rows, visible golden key, rapid tap equip');
    await boot('a-jegmezo-harcosa');
    const opts=await p.evaluate(()=>{loadSection(48);let a=[...document.querySelectorAll('#choices button:not(:disabled)')].map(b=>+b.innerText.match(/→\s*(\d+)/)?.[1]);loadSection(100);let b=[...document.querySelectorAll('#choices button:not(:disabled)')].map(b=>+b.innerText.match(/→\s*(\d+)/)?.[1]);loadSection(262);loadSection(52);let before=[...document.querySelectorAll('#choices button:not(:disabled)')].map(b=>+b.innerText.match(/→\s*(\d+)/)?.[1]);equipItem(state.character.inventory.find(x=>x.name==='Tűz gyűrűje'));let worn=[...document.querySelectorAll('#choices button:not(:disabled)')].map(b=>+b.innerText.match(/→\s*(\d+)/)?.[1]);unequipItem('ring');let unworn=[...document.querySelectorAll('#choices button:not(:disabled)')].map(b=>+b.innerText.match(/→\s*(\d+)/)?.[1]);loadSection(259);return {a,b,before,worn,unworn,beak:state.character.inventory.some(i=>i.name==='Bagolycsőr')}});
    assert(opts.a.includes(279)&&opts.b.includes(208));assert.deepEqual(opts.before,[91]);assert.deepEqual(opts.worn,[179]);assert.deepEqual(opts.unworn,[91]);assert.equal(opts.beak,false);
    await p.getByRole('button',{name:'Elveszem: Bagolycsőr'}).click();assert.equal(await p.locator('#choices .choice-btn:not(:disabled)').count(),1);assert.match(await p.locator('#choices .choice-btn:not(:disabled)').innerText(),/291/);
    console.log('PASS missing routes, must wear fire ring, optional pickup and live choice refresh');
    await boot('oserok-ura');await p.evaluate(()=>{addItemToInventory({item:'Madártoll'});loadSection(124)});
    assert.equal(await p.locator('#btn-luck-roll').count(),0);await p.locator('#choices .choice-btn:not(:disabled)').click();assert.equal(await p.evaluate(()=>state.currentSection),162);
    await boot('oserok-ura');await p.evaluate(()=>loadSection(124));assert.equal(await p.locator('#btn-luck-roll').count(),1);await p.locator('#btn-luck-roll').click();await p.evaluate(()=>loadSection(162));await p.waitForTimeout(1400);assert.equal(await p.evaluate(()=>state.currentSection),162);
    console.log('PASS conditional luck bypass, stale delayed navigation guarded');
    await boot('a-demon-szeme');await p.evaluate(()=>{loadSection(101);loadSection(160)});await p.locator('.d2-view-d [data-hot="inv"]:visible').click();await p.locator('#gi-bag [aria-label="Arany maszk"]').click();await p.getByRole('button',{name:'Használom'}).click();assert.equal(await p.evaluate(()=>state.currentSection),151);assert(await p.evaluate(()=>state.flags.cursedMask));assert.equal(await p.evaluate(()=>state.character.inventory.some(i=>i.name==='Arany maszk')),false);await p.locator('#choices .choice-btn').click();assert.equal(await p.evaluate(()=>state.currentSection),160);
    console.log('PASS mask use and printed return route');
    await boot('magusok-tornya');let tmp=await p.evaluate(()=>{const base=state.character.current.tamadasi_kepesseg;state.character.current.tamadasi_kepesseg+=4;state.combat={playerAttackBonus:4,strongArmAttacksLeft:5,tempPenalties:{},penaltyOwner:state.character};autoSave();const saved=latestBookSave(bookMeta.id).character.current.tamadasi_kepesseg;revertCombatPenalties();return {base,saved,after:state.character.current.tamadasi_kepesseg}});assert.equal(tmp.base,tmp.saved);assert.equal(tmp.base,tmp.after);
    await p.evaluate(()=>{state.combat=null;state.character.max.eletero=50;state.character.current.eletero=25;});await p.locator('.d2-view-d [data-hot="inv"]:visible').click();await p.locator('#gi-bag [aria-label^="Gyógyító ital"]').click();const hp=await p.evaluate(()=>{state.character.current.eletero-=4;return state.character.current.eletero});await p.getByRole('button',{name:'Megiszom'}).click();assert.equal(await p.evaluate(()=>state.character.current.eletero),Math.min(await p.evaluate(()=>state.character.max.eletero),hp+15));await p.locator('#d2-inv-close').click();
    console.log('PASS temporary attack bonus normalization and current-HP potion');
    await boot('a-fekete-lovag');let rolls=await p.evaluate(()=>{let q=[0,0,.2,.3,0,0,.9,.9];const orig=Math.random;Math.random=()=>q.shift()??0;const actual=runDiceSync(rollFormulaG('6d6 + 10',4));Math.random=orig;return actual});assert.equal(rolls,28);
    await boot('a-halalontuli-kiraly');let damage=await p.evaluate(()=>{let q=[.99,0,.99,.99];const orig=Math.random;Math.random=()=>q.shift()??0;const total=runDiceSync(rollPlayerWeaponDamageG());Math.random=orig;return total});assert.equal(damage,19);assert.equal(await p.evaluate(()=>sumActive('magic_damage_reduction')),2);
    console.log('PASS scan-verified base HP rerolls, bonus sword roll and magic armor');
    await boot('a-sarkany-vere','party');assert(await p.evaluate(()=>state.party.heroes.every(h=>rules.starting_equipment.every(i=>h.inventory.some(x=>x.name===i.item&&x.qty>=(i.quantity??1))))));
    console.log('PASS party launch regression only (both kits at configured start)');
    assert.deepEqual(errors,[]);await ctx.close();
    console.log('PASS no page errors');
  }finally{await browser?.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
