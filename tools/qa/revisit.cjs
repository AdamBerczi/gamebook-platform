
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
      const r=await p.evaluate(()=>{
        const secs=Object.values(sections.sections);
        const f=secs.find(s=>s.enemies?.length&&!s.repeat_combat&&s.id!==(rules.start_section||1)&&!s.is_ending&&(s.choices||[]).some(c=>!isDefeatChoice(c)));
        const rc=secs.find(s=>s.enemies?.length&&s.repeat_combat);
        const out0={};
        if(rc){loadSection(rc.id);state.flags.defeatedFoes={[rc.id]:true};loadSection(rc.id);out0.repeat={id:rc.id,note:!!document.querySelector('#choices .revisit-note')};}
        const g=secs.find(s=>(s.events||[]).some(e=>e.kind==='ITEM_GAIN'&&!e.optional));
        const out=out0;
        if(f){loadSection(f.id);const first=!!document.querySelector('#choices .revisit-note');state.combat=null;state.flags.defeatedFoes={};state.combat={sectionData:f,enemies:[],phase:'player',log:[]};try{combatVictory()}catch(e){}
          state.combat=null;loadSection(f.id);out.fight={id:f.id,first,again:!!document.querySelector('#choices .revisit-note'),saved:!!state.flags.defeatedFoes[f.id]};}
        if(g){loadSection(g.id);const n=state.character.inventory.reduce((a,i)=>a+(i.qty||1),0);loadSection(g.id);out.item={id:g.id,same:n===state.character.inventory.reduce((a,i)=>a+(i.qty||1),0)};}
        return out;});
      if(r.fight){assert.equal(r.fight.first,false,b.id);assert.equal(r.fight.again,true,b.id+' '+r.fight.id);}
      if(r.repeat)assert.equal(r.repeat.note,false,b.id+' repeat_combat '+r.repeat.id);
      if(r.item)assert.equal(r.item.same,true,b.id+' '+r.item.id);
    }
    console.log('PASS revisit: beaten foes stay gone and items are not given twice in '+books.length+' books');
  }finally{if(browser)await browser.close();server.close();}
  assert.deepEqual(errors,[]);
})().catch(e=>{console.error(e);process.exit(1)});
