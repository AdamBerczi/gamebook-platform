// Ruthless-save regression: the run is stored after every step, a death deletes it, nothing can be rolled twice.
// Run like the other QA scripts: PLAYWRIGHT_MODULE=playwright node tools/qa/saves.cjs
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
    const ctx=await browser.newContext({viewport:{width:1280,height:800}});
    const fresh=async()=>{const p=await ctx.newPage();p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());await p.route('**/fonts.googleapis.com/**',r=>r.abort());await p.route('**/fonts.gstatic.com/**',r=>r.abort());await p.goto(origin+'/game.html');await p.waitForSelector('.book-card');return p;};
    const pad=async p=>{for(let k=0;k<30;k++){const c=await p.$('.dice-pad-overlay [data-act=computer]');if(!c)break;await c.click();await p.waitForTimeout(100);}};
    const start=async(p,book,mode)=>{
      await p.click(`[data-book-id="${book}"] [data-new-book]`);await p.click(`[data-mode="${mode}"]`);await p.waitForTimeout(300);await pad(p);
      const n=mode.startsWith('party')?+mode.split(':')[1]:1;
      for(let i=0;i<n;i++){if(mode.startsWith('party'))await p.fill('#party-name','Hős'+(i+1));await pad(p);await p.click('#btn-start');await pad(p);await p.waitForTimeout(900);await pad(p);}
      await p.click('#screen-game button:has-text("Kaland kezdése")');await p.waitForTimeout(500);await pad(p);
    };
    const resume=async(p,book)=>{await p.click(`[data-book-id="${book}"] [data-continue]`);await p.waitForTimeout(1300);await pad(p);};
    const snap=p=>p.evaluate(()=>({sec:state.currentSection,heroes:allHeroes().map(h=>({cur:h.current,inv:h.inventory.map(i=>i.name+'x'+(i.qty||1))})),en:state.combat?.enemies?.map(e=>e.currentHp)||null,phase:state.combat?.phase??null}));
    const BOOK='viharuzok';

    for(const mode of ['solo','party:2']){
      let p=await fresh();await start(p,BOOK,mode);
      await p.evaluate(()=>{allHeroes().forEach((h,i)=>h.inventory.push({name:'Teszt tárgy '+i,qty:1}));loadSection(141);});await p.waitForTimeout(400);await pad(p);
      let before=await snap(p);await p.close();p=await fresh();await resume(p,BOOK);
      assert.deepEqual(await snap(p),before);
      // a won fight stays won
      await p.evaluate(()=>{loadSection(12);});await p.waitForTimeout(1200);await pad(p);
      await p.evaluate(()=>{state.combat.enemies.forEach(e=>e.currentHp=0);combatVictory();});await p.waitForTimeout(300);
      before=await snap(p);await p.close();p=await fresh();await resume(p,BOOK);
      assert.equal((await snap(p)).phase,'ended');assert.deepEqual((await snap(p)).heroes[0].cur,before.heroes[0].cur);
      // fight: close the tab at every stable point and continue, the numbers never move backwards
      await p.evaluate(()=>loadSection(12));await p.waitForTimeout(1300);await pad(p);
      for(let round=0;round<6;round++){
        for(let k=0;k<8;k++){await pad(p);const i=await p.$('#btn-initiative');if(i){await i.click().catch(()=>{});await p.waitForTimeout(400);continue;}const a=await p.$('#btn-attack');if(a){await a.click().catch(()=>{});await p.waitForTimeout(250);await pad(p);const t=await p.$('.target-btn');if(t)await t.click().catch(()=>{});if(mode.startsWith('party')){await p.waitForTimeout(4500);await pad(p);}}await p.waitForTimeout(450);}
        const over=await p.evaluate(()=>!state.combat||state.combat.phase==='ended'||document.querySelector('#screen-game').classList.contains('defeat-screen'));
        if(over)break;
        before=await snap(p);await p.close();p=await fresh();await resume(p,BOOK);
        const after=await snap(p);
        if(after.sec!==before.sec)assert.ok(before.heroes.every(h=>h.cur.eletero<=12),'only a hit that was already rolled may end the fight when the tab is reopened');else{
        after.heroes.forEach((h,i)=>assert.ok(h.cur.eletero<=before.heroes[i].cur.eletero+1,'life never goes back up by closing the tab'));
        after.en.forEach((hp,i)=>assert.ok(hp<=before.en[i],'a foe never heals by closing the tab '+JSON.stringify({mode,round,before:before.en,after:after.en,bph:before.phase,aph:after.phase,bh:before.heroes.map(h=>h.cur.eletero),ah:after.heroes.map(h=>h.cur.eletero)})));
      }}
      console.log('PASS resume mid-section, mid-fight and after a won fight ('+mode+')');
      await p.evaluate(()=>endRun());await p.close();
    }

    { // a dice result that decides the way is stored when it is shown
      let p=await fresh();await start(p,BOOK,'solo');
      const luckSec=await p.evaluate(()=>Object.values(sections.sections).find(s=>s.has_luck_test&&s.choices.length>=2&&!s.enemies?.length&&!s.has_chase)?.id);
      await p.evaluate(id=>loadSection(id),luckSec);await p.waitForTimeout(400);await p.click('#btn-luck-roll');
      await p.waitForFunction(()=>state.pendingNav!==null);const pend=await p.evaluate(()=>state.pendingNav);
      await p.close();p=await fresh();await resume(p,BOOK);
      assert.equal(await p.evaluate(()=>state.currentSection),pend);assert.equal(await p.$('#btn-luck-roll'),null);
      console.log('PASS luck roll cannot be rolled again after closing the tab');
      // Mentés és kilépés keeps the run, a death deletes it for good, a stale tab cannot bring it back
      await p.evaluate(()=>loadSection(12));await p.waitForTimeout(1000);
      await p.click('#d2-hud .d2-view-d [data-hot=new]');
      assert.equal(await p.evaluate(()=>document.querySelector('[data-book-id="viharuzok"] [data-continue]').hidden),false);
      await resume(p,BOOK);
      const stale=await fresh();await resume(stale,BOOK);
      await p.evaluate(()=>{allHeroes().forEach(h=>h.current.eletero=0);renderSection(sections.sections[String(state.currentSection)]);});await p.waitForTimeout(400);
      assert.deepEqual(await p.evaluate(()=>({saves:getSaves().length,wal:Object.keys(localStorage).filter(k=>k.startsWith('hk_live:')).length,load:[...document.querySelectorAll('button')].some(b=>/Mentés betöltése/.test(b.textContent))})),{saves:0,wal:0,load:false});
      await stale.evaluate(()=>renderStats());await stale.waitForTimeout(300);
      assert.equal(await stale.evaluate(()=>getSaves().length),0);
      await p.close();const q=await fresh();assert.equal(await q.evaluate(()=>document.querySelector('[data-book-id="viharuzok"] [data-continue]').hidden),true);
      console.log('PASS save and exit, permanent death, stale tab cannot resurrect the run');await q.close();await stale.close();
    }

    { // a foe's action that was under way when the tab closed is replayed, never re-rolled or dodged
      const clearWal=c=>{localStorage.removeItem('hk_saves');Object.keys(localStorage).filter(x=>x.startsWith('hk_live:')).forEach(x=>localStorage.removeItem(x));localStorage.setItem(c.k,c.v);};
      const force=(p,v)=>p.evaluate(v=>{window.__force=v;window.randomDice=(c,s)=>Array.from({length:c},()=>state.combat?.phase==='enemy'?window.__force:Math.floor(Math.random()*s)+1);},v);
      const hook=(p,re)=>p.evaluate(src=>{const re=new RegExp(src);window.__cap=null;const o=window.addCombatLog;window.addCombatLog=function(t){o.apply(this,arguments);if(!window.__cap&&re.test(String(t))){persistLive();const k=Object.keys(localStorage).find(x=>x.startsWith('hk_live:')&&x.endsWith(':'+bookMeta.id));window.__cap={k,v:localStorage.getItem(k)};}};},re.source);
      const drive=async(p,pickHero,mode)=>{for(let n=0;n<80;n++){if(await p.evaluate(()=>!!window.__cap))return true;await pad(p);
        const i=await p.$('#btn-initiative');if(i){await i.click().catch(()=>{});await p.waitForTimeout(300);continue;}
        const h=await p.$(`#combat-actions .target-btn[data-hero="${pickHero}"]`)||await p.$('#combat-actions [data-hero]');if(h){await h.click().catch(()=>{});await p.waitForTimeout(200);continue;}
        const a=await p.$('#btn-attack');if(a){await a.click().catch(()=>{});await p.waitForTimeout(250);await pad(p);const t=await p.$('#combat-actions .target-btn:not([data-hero])');if(t)await t.click().catch(()=>{});await p.waitForTimeout(mode.startsWith('party')?4500:0);await pad(p);}
        await p.waitForTimeout(300);}return false;};
      const settle=async p=>{for(let n=0;n<120;n++){await pad(p);if(await p.evaluate(()=>!state.combat||(!state.combat._jr&&(state.combat.logLines||[]).some(l=>/^(?!Támadás).*: \d+ \+ \d+ = \d+ vs \d+/.test(l))&&(state.combat.logLines||[]).some(l=>/Találat!|elvétette/.test(l)))))break;await p.waitForTimeout(500);}await p.waitForTimeout(300);};
      const outcome=p=>p.evaluate(()=>{const L=state.combat?.logLines||[];const a=L.findIndex(l=>/^(?!Támadás).*: \d+ \+ \d+ = \d+ vs/.test(l));const b=L.findIndex((l,i)=>i>a&&/Találat! \d+ életerőt veszítesz|elvétette/.test(l));return {log:L,foe:a<0?L:L.slice(a,b<0?undefined:b+1),heroes:allHeroes().map(h=>[h.current.eletero,h.current['varazserő']])};});
      const resumeFrom=async(cap,f,book)=>{const p=await fresh();await p.evaluate(clearWal,cap);await p.reload();await p.waitForSelector('.book-card');await force(p,f);await resume(p,book);return p;};
      for(const mode of (process.env.QA_MODES||'solo,party:2,party:3').split(',')){
        let p=await fresh();await start(p,'viharuzok',mode);await p.evaluate(()=>loadSection(12));await p.waitForTimeout(1200);await pad(p);
        await force(p,1);await hook(p,/Találat! \d+ életerőt veszítesz|elvétette a csapást/);assert.ok(await drive(p,1,mode),'a foe attack was rolled ('+mode+')');
        const cap=await p.evaluate(()=>window.__cap);await settle(p);const done=await outcome(p);await p.close();
        const q=await resumeFrom(cap,6,'viharuzok');await settle(q);const again=await outcome(q);delete again.log;delete done.log;
        if(JSON.stringify(again)!==JSON.stringify(done))console.log('DUMP',JSON.stringify({done,again,foeLog:JSON.parse(cap.v).foeLog},null,1));assert.deepEqual(again,done,'the foe attack that was rolled is applied exactly as rolled ('+mode+')');
        console.log('PASS a rolled foe attack is replayed, not dodged or re-rolled ('+mode+')');await q.close();
      }
      for(const [label,re,expectPrompt] of [['pending prompt',/varázslatot mond rád/,true],['cast already thrown',/Elűzés: \d+ \/ \d+/,false]]){
        const p=await fresh();await start(p,'megmergezve','solo');await p.evaluate(()=>loadSection(29));await p.waitForTimeout(1200);
        await p.evaluate(()=>{const c=state.character;c.current['varazserő']=30;c.max['varazserő']=30;});
        await force(p,1);await hook(p,re);
        for(let n=0;n<60&&!(await p.evaluate(()=>!!window.__cap));n++){await pad(p);const i=await p.$('#btn-initiative');if(i){await i.click();await p.waitForTimeout(300);continue;}
          const a=await p.$('#btn-attack');if(a){await a.click();await p.waitForTimeout(300);}
          if(!expectPrompt&&await p.evaluate(()=>!!document.querySelector('#combat-spellbar [aria-label^="Elűzés"]'))){await p.evaluate(()=>{document.querySelector('#combat-spellbar [aria-label^="Elűzés"]').click();document.getElementById('btn-cast-confirm').click();});await p.waitForTimeout(400);await pad(p);}
          await p.waitForTimeout(300);}
        assert.ok(await p.evaluate(()=>!!window.__cap),'the foe cast a spell and was answered ('+label+')');
        await p.waitForTimeout(300);const cap=await p.evaluate(()=>window.__cap);await p.close();
        const q=await resumeFrom(cap,6,'megmergezve');await q.waitForTimeout(800);await pad(q);
        const prompt2=await q.evaluate(()=>[...document.querySelectorAll('#combat-actions button')].some(b=>/Védekező varázslat választása/.test(b.textContent)));
        const o2=await outcome(q);
        if(expectPrompt){assert.equal(prompt2,true,'the pending defence prompt comes back');assert.ok(o2.log.some(l=>/Gyilkos Rém varázslatot mond rád/.test(l)),'the spell cast at you stays the same');}
        else{assert.equal(prompt2,false);assert.ok(o2.log.some(l=>/Elűzés: 1 \/ \d+/.test(l)),'the defence roll is the one already thrown');}
        console.log('PASS defence spell: '+label);await q.close();
      }
    }

    { // saves written before this version still continue
      const p=await fresh();
      await p.evaluate(()=>localStorage.setItem('hk_saves',JSON.stringify([{name:'Mentés',bookId:'magusok-tornya',bookTitle:'x',section:5,timestamp:1,character:{current:{eletero:10,tamadasi_kepesseg:9,vedettsegi_szint:9,szerencse:7,'varazserő':8},max:{eletero:20,tamadasi_kepesseg:9,vedettsegi_szint:9,szerencse:7,'varazserő':8},base:{eletero:20},inventory:[],equipped:{weapon:null,shield:null,armor:null,helmet:null,ring:null,amulet:null}},history:[1,5],flags:{}}])));
      await p.reload();await p.waitForSelector('.book-card');await resume(p,'magusok-tornya');
      assert.deepEqual(await p.evaluate(()=>[state.currentSection,state.character.current.eletero]),[5,10]);
      console.log('PASS pre-existing saves continue');
    }
    assert.deepEqual(errors,[]);console.log('PASS no page errors');
  }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1)});
