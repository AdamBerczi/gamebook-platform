const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const root=path.resolve(__dirname,'..','..');
const MIME={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml'};
(async()=>{
  const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost');const f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));if(!f.startsWith(root+path.sep))return res.writeHead(404).end();fs.readFile(f,(e,b)=>{if(e)return res.writeHead(404).end();res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});res.end(b)})});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
  let browser;const errors=[];
  try {
    browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||undefined,headless:true,chromiumSandbox:!(process.env.PW_NO_SANDBOX||process.getuid?.()===0),timeout:15000});
    for(const [width,height] of [[1280,800],[1024,768],[768,1024],[390,680],[320,520]]) {
      const ctx=await browser.newContext({viewport:{width,height},reducedMotion:'reduce'}),p=await ctx.newPage();
      p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.type()==='confirm' ? d.accept() : d.dismiss());await p.route('**/fonts.googleapis.com/**',r=>r.abort());
      await p.goto(origin+'/');await p.locator('[data-book-id="viharuzok"] [data-new-book]').click();
      await p.locator('[data-mode="party:2"]').click();await p.locator('#party-name').fill('Első');await p.locator('#btn-start').click();
      await p.locator('#party-name').fill('Második');await p.locator('#btn-start').click();await p.locator('#choices .choice-btn').first().click();
      await p.evaluate(()=>{addItemToInventory({item:'Aranykulcs'}); addItemToInventory({item:'Teszt tőr',slot:'weapon',damage:'1d6'}); state.party.heroes[0].current.eletero=Math.max(1,state.party.heroes[0].max.eletero-3);});
      const inv=p.locator('[data-hot="inv"]:visible');await inv.click();
      const ov=p.locator('#party-trade');
      await ov.waitFor();assert.equal(await p.locator('#d2-inv-overlay').isVisible(),false);
      await p.waitForFunction(()=>document.querySelectorAll('#party-trade img.gi-figure-raster').length===2 && document.querySelectorAll('#party-trade img.gi-art').length>5 && [...document.querySelectorAll('#party-trade img')].every(i=>i.complete&&i.naturalWidth>0));
      const cols=ov.locator('.pt-col');
      assert.equal(await cols.count(),2);
      assert.equal(await cols.nth(0).locator('[data-name="Aranykulcs"] img.gi-art[data-picture="goldkey"]').count(),1);
      assert.equal(await cols.nth(1).locator('[data-name="Aranykulcs"]').count(),0);
      assert((await cols.nth(0).locator('.pt-gold').innerText()).includes('Ezüst'));
      const layout=await p.evaluate(()=>[...document.querySelectorAll('#party-trade .pt-col')].map(e=>{const panel=e.getBoundingClientRect(),bag=e.querySelector('.gi-bag').getBoundingClientRect(),cells=[...e.querySelectorAll('.gi-cell')],last=cells[9].getBoundingClientRect();return {left:panel.left,top:panel.top,right:panel.right,bagRight:bag.right,lastRight:last.right,bagLeft:bag.left}}));
      for(const row of layout){assert(row.left>=-1&&row.right<=width+1,JSON.stringify(layout));assert(row.lastRight<=row.bagRight+1 && row.bagRight<=row.right+1,JSON.stringify(layout));}
      if(width>760)assert(Math.abs(layout[0].top-layout[1].top)<2);else assert(layout[1].top>layout[0].top);
      if(width===1280||width===390){
        await cols.nth(0).locator('[data-name="Teszt tőr"]').click();
        await ov.locator('[data-act="give"]').click();assert.equal(await p.evaluate(()=>state.party.heroes[0].inventory.some(i=>i.name==='Teszt tőr')),false);
        assert.equal(await p.evaluate(()=>state.party.heroes[1].inventory.some(i=>i.name==='Teszt tőr')),true);
        await cols.nth(1).locator('[data-name="Teszt tőr"]').click();await ov.locator('[data-act="equip"]').click();
        assert.equal(await p.evaluate(()=>state.party.heroes[1].equipped.weapon),'Teszt tőr');
        const silver=await p.evaluate(()=>state.party.heroes.map(h=>h.inventory.find(i=>i.name==='Ezüstpénz')?.qty||0));
        await cols.nth(0).locator('[data-coin="Ezüstpénz"]').click();
        assert.deepEqual(await p.evaluate(()=>state.party.heroes.map(h=>h.inventory.find(i=>i.name==='Ezüstpénz')?.qty||0)),[0,silver[0]+silver[1]]);
      }
      await ov.locator('[data-act="close"]').click();assert.equal(await ov.count(),0);
      await inv.click();await ov.waitFor();await p.keyboard.press('Escape');assert.equal(await ov.count(),0);
      if(width===1280){
        await inv.click();await ov.waitFor();const pot=await p.evaluate(()=>state.party.heroes[0].inventory.find(i=>getItemAction(i)?.type==='potion')?.name);assert(pot);
        await cols.nth(0).locator('.gi-item').filter({has: p.locator('img[data-picture=potion]')}).first().click();
        await ov.locator('[data-act="use"]').click();assert.equal(await ov.count(),0);
        await p.locator('#d2-inv-overlay:visible').waitFor();
        await p.getByRole('button',{name:'Megiszom'}).click();await p.locator('#d2-inv-close').click();
        assert(await p.evaluate(()=>state.party.heroes[0].current.eletero===state.party.heroes[0].max.eletero));
      }
      await p.goto(origin+'/');await p.locator('[data-book-id="viharuzok"] [data-new-book]').click();await p.locator('[data-mode=solo]').click();await p.locator('#btn-start').click();await p.locator('#choices .choice-btn').first().click();
      await p.locator('[data-hot="inv"]:visible').click();await p.locator('#d2-inv-overlay:visible').waitFor();assert.equal(await ov.count(),0);await p.waitForFunction(()=>document.querySelector('#gi-doll img.gi-art')?.naturalWidth>0);
      console.log('PASS '+width+'x'+height+' party inventory artwork, layout, actions and solo routing');await ctx.close();
    }
    assert.deepEqual(errors,[]);console.log('PASS no page errors');
  } finally {await browser?.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
