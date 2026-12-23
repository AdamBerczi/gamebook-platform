const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{DatabaseSync}=require('node:sqlite'),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright-core'),{createHash,randomBytes}=require('node:crypto');
(async()=>{
 const worker=(await import('../../family-worker.mjs')).default;
 const root=path.resolve(__dirname,'../..'), db=new DatabaseSync(':memory:');db.exec(fs.readFileSync(path.join(root,'family-schema.sql'),'utf8'));
 const mock={prepare(sql){return {bind(...args){const s=db.prepare(sql);return {first:async()=>s.get(...args)||null,all:async()=>({results:s.all(...args)}),run:async()=>({meta:{changes:Number(s.run(...args).changes)}}),_run:()=>({meta:{changes:Number(s.run(...args).changes)}})};}}},async batch(queries){db.exec('BEGIN');try{const a=queries.map(q=>q._run());db.exec('COMMIT');return a;}catch(e){db.exec('ROLLBACK');throw e;}}};
 const code=randomBytes(32).toString('hex'),hash=x=>createHash('sha256').update(x).digest('hex');
 
 const mimes={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.mjs':'text/javascript'};
 const env={FAMILY_DB:mock,FAMILY_PEPPER:'test-pepper-not-production-long-enough-1234567',ASSETS:{async fetch(req){const p=new URL(req.url).pathname;const f=path.resolve(root,'.'+p);if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return new Response('missing',{status:404});return new Response(fs.readFileSync(f),{headers:{'content-type':mimes[path.extname(f)]||'application/octet-stream'}});}}};
 // Verify the exact owner bootstrap identity with a synthetic RSA key; no production token is read.
 env.ACCESS_TEAM='https://test.cloudflareaccess.com';env.ACCESS_AUD='gamebook-aud';env.OWNER_EMAIL='owner@example.invalid';
 const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
 const jwk=await crypto.subtle.exportKey('jwk',keys.publicKey);jwk.kid='test-key';
 const oldFetch=global.fetch;
 global.fetch=async (input,opts)=>String(input)===env.ACCESS_TEAM+'/cdn-cgi/access/certs'?new Response(JSON.stringify({keys:[jwk]}),{status:200}):oldFetch(input,opts);
 const base64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
 async function jwt(overrides={}){const h=base64({alg:'RS256',kid:'test-key'}),p=base64({iss:env.ACCESS_TEAM,aud:[env.ACCESS_AUD],exp:Math.floor(Date.now()/1000)+600,email:env.OWNER_EMAIL,...overrides});const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,Buffer.from(h+'.'+p));return h+'.'+p+'.'+Buffer.from(sig).toString('base64url');}
 const setupRequest=(token,method='GET',data)=>new Request('https://test-app.example.invalid/api/owner-setup',{method,headers:{'cf-access-jwt-assertion':token,origin:'https://test-app.example.invalid','content-type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});
 assert.equal((await worker.fetch(setupRequest(await jwt({aud:['other']})),env)).status,403);
 assert.equal((await worker.fetch(setupRequest(await jwt({email:'other@example.invalid'})),env)).status,403);
 assert.equal((await worker.fetch(setupRequest(await jwt({exp:1})),env)).status,403);
 assert.equal((await worker.fetch(setupRequest('forged'),env)).status,403);
 const legit=await jwt();assert.equal((await worker.fetch(setupRequest(legit),env)).status,200);
 const bootstrap=await worker.fetch(setupRequest(legit,'POST',{username:'owner',password:'long-test-password'}),env);assert.equal(bootstrap.status,200);
 assert.equal((await worker.fetch(setupRequest(legit),env)).status,404);global.fetch=oldFetch;
 console.log('Owner setup: valid signature, exact issuer/audience/email, expiry, one-time PASS');
 const server=http.createServer(async(req,res)=>{const chunks=[];for await(const c of req)chunks.push(c);const body=Buffer.concat(chunks);const rr=new Request('http://'+req.headers.host+req.url,{method:req.method,headers:req.headers,...(body.length?{body}:{})});const result=await worker.fetch(rr,env);res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const call=async(p,{method='GET',cookie='',data,origin=base}={})=>fetch(base+p,{method,headers:{...(cookie?{cookie}:{}),...(method!=='GET'?{origin,'content-type':'application/json'}:{})},...(data?{body:JSON.stringify(data)}:{}),redirect:'manual'});
 const post=async(p,data,cookie)=>call(p,{method:'POST',data,cookie});
 const getCookie=r=>r.headers.get('set-cookie').split(';')[0];
 let browser;
 try{
 for(const p of ['/books/index.json','/books/a-demon-szeme/rules.json','/game.js','/family-worker.mjs','/api/progress','/books%2findex.json'])assert.equal((await call(p)).status,401,p);
 assert.equal((await call('/game.html')).status,302);
 assert.equal((await call('/login')).status,200);
 assert.equal((await post('/api/enroll',{username:'owner',password:'long-test-password',code:'0'.repeat(64)})).status,403);
 assert.equal((await call('/api/login',{method:'POST',origin:'https://wrong.example',data:{username:'owner',password:'long-test-password'}})).status,403);
 const owner=await post('/api/login',{username:'owner',password:'long-test-password'});assert.equal(owner.status,200);const o=await owner.json(),oc=getCookie(owner);
 assert.equal((await post('/api/enroll',{username:'owner',password:'long-test-password',code})).status,403);
 assert.equal((await post('/api/login',{username:'owner',password:'incorrect-password'})).status,401);
 let inv=await post('/api/invites',{account:o.id,username:'family'},oc);assert.equal(inv.status,200);const i=await inv.json();
 const member=await post('/api/enroll',{username:'family',password:'family-test-password',code:i.code});assert.equal(member.status,200);const m=await member.json(),mc=getCookie(member);
 assert.notEqual(o.id,m.id);assert.equal((await post('/api/invites',{account:m.id,username:'other'},mc)).status,403);
 const put=(cookie,account,revision,data)=>call('/api/progress',{method:'PUT',cookie,data:{account,revision,data}});
 const data={hk_achievements:{'a-demon-szeme':{szablya:123}},hk_completed:['a-demon-szeme'],hk_saves:[{bookId:'a-demon-szeme',section:1,character:{current:{eletero:20},inventory:[]},history:[],timestamp:1}]};
 assert.equal((await put(oc,o.id,0,data)).status,200);
 assert.equal((await put(oc,o.id,0,{hk_completed:[]})).status,409);
 assert.equal((await put(mc,o.id,1,{})).status,409);
 let other=await call('/api/progress',{cookie:mc});assert.deepEqual((await other.json()).data,{});
 assert.equal((await put(mc,m.id,0,{hk_completed:['megmergezve'],hk_achievements:{megmergezve:{alakvaltó:456}}})).status,200);
 let original=await call('/api/progress',{cookie:oc});assert.deepEqual((await original.json()).data,data);
 assert.equal((await call('/books/index.json',{cookie:oc})).status,200);
 assert.equal((await call('/api/members',{cookie:mc})).status,403);assert.equal((await call('/api/members',{cookie:oc})).status,200);assert.equal((await post('/api/members',{account:o.id,id:m.id,disabled:true},oc)).status,200);assert.equal((await call('/api/progress',{cookie:mc})).status,401);assert.equal((await post('/api/members',{account:o.id,id:m.id,disabled:false},oc)).status,200);const relog=await post('/api/login',{username:'family',password:'family-test-password'});assert.equal(relog.status,200);assert.equal((await post('/api/logout',{account:m.id},getCookie(relog))).status,200);
 assert.equal((await call('/api/progress',{cookie:mc})).status,401);
 console.log('API: auth, direct assets, invite reuse, CSRF, per-account save and conflict, logout PASS');
 browser=await chromium.launch({executablePath:process.env.BROWSER_PATH,headless:true});const context=await browser.newContext({viewport:{width:390,height:700}});const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/login');await page.locator('[name=username]').fill('owner');await page.locator('[name=password]').fill('long-test-password');await page.locator('#submit').click();await page.waitForURL('**/game.html');await page.waitForSelector('#book-grid [data-book-id]');assert.equal(await page.locator('#family-status').textContent(),'Felhő csatlakoztatva');assert.equal(await page.locator('[data-book-id="a-demon-szeme"] [data-continue]').isVisible(),true);assert.equal(await page.locator('[data-book-id="a-demon-szeme"] .book-card-done').isVisible(),true);
 await page.getByRole('button',{name:'Kijelentkezés'}).click();await page.waitForURL('**/login');await page.locator('[name=username]').fill('family');await page.locator('[name=password]').fill('family-test-password');await page.locator('#submit').click();await page.waitForURL('**/game.html');await page.waitForSelector('#book-grid [data-book-id]');assert.equal(await page.locator('[data-book-id="a-demon-szeme"] [data-continue]').isVisible(),false);assert.equal(await page.locator('[data-book-id="megmergezve"] .book-card-done').isVisible(),true);assert.deepEqual(errors,[]);
 console.log('Mobile browser: real login, owner save visible, shared-device switch, separate member completion PASS');
 // Simulate server-confirmed local sign-out while the upstream broker remains unreachable.
 const sibling=await context.newPage();await sibling.goto(base+'/game.html');await sibling.waitForSelector('#book-grid [data-book-id]');
 await page.route('**/api/logout',async route=>{
   const local=await route.fetch();assert.equal(local.status(),200);
   await route.fulfill({response:local,json:{ok:true,local_logout:true,global_logout:'unconfirmed'}});
 });
 await page.getByRole('button',{name:'Kijelentkezés'}).click();
 await Promise.all([page.waitForURL('**/login?logout=global-unconfirmed'),sibling.waitForURL('**/login?logout=global-unconfirmed')]);
 for(const tab of [page,sibling]){assert.match(await tab.locator('#msg').textContent(),/globális kijelentkezése nem igazolt/);assert.equal(await tab.locator('#book-grid').count(),0);}
 const logoutCheck=await context.request.get(base+'/api/progress');assert.equal(logoutCheck.status(),401);
 console.log('Browser partial broker logout: local session cleared, warning on both tabs, no game remains PASS');
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exit(1)});


