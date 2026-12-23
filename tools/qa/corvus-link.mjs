import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';import {randomBytes,createHash} from 'node:crypto';import worker from '../../family-worker.mjs';
const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync('family-schema.sql','utf8'));
const legacyA=randomBytes(32).toString('hex'),legacyB=randomBytes(32).toString('hex'),roleA='owner',roleB='member';
const sha=s=>createHash('sha256').update(s).digest('hex'),rand=()=>randomBytes(32).toString('base64url');
function user(id,username,role,t){sqlite.prepare('INSERT INTO users (id,username,salt,password_hash,role,created_at) VALUES (?,?,?,?,?,?)').run(id,username,'fixture-only','unchanged-hash',role,1);sqlite.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(t),id,Math.floor(Date.now()/1000)+3600);}
user('local-a','synthetic-a',roleA,legacyA);user('local-b','synthetic-b',roleB,legacyB);
const progress={hk_completed:['synthetic-book'],hk_achievements:{'synthetic-book':{test:1}}};
sqlite.prepare('INSERT INTO progress VALUES(?,?,?,?)').run('local-a',7,JSON.stringify(progress),1);
const migration=readFileSync('migrations/0002_corvus_link.sql','utf8');sqlite.exec(migration);sqlite.exec(migration);
assert.deepEqual(JSON.parse(sqlite.prepare("SELECT data FROM progress WHERE user_id='local-a'").get().data),progress);
const db={prepare(sql){const stmt=sqlite.prepare(sql);return {bind(...args){return {first:()=>stmt.get(...args)??null,run:()=>({meta:{changes:Number(stmt.run(...args).changes)}})}}}},async batch(queries){sqlite.exec('BEGIN');try{const results=queries.map(q=>q.run());sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
const origin='https://gamebook.corvuslabs.hu',auth='https://auth.corvuslabs.hu',token='test-only-'.repeat(4);
const codes=new Map(),sessions=new Map();let calls=0,assets=0,failLogout=false;
const ok=(obj,status=200)=>Response.json(obj,{status});
const AUTH={async fetch(url,init){assert.equal(init.headers.authorization,'Bearer '+token);const b=JSON.parse(init.body);assert.equal(b.app,'gamebook');calls++;
 if(url.endsWith('/exchange')){const c=codes.get(b.code);codes.delete(b.code);
 if(!c||b.redirect_uri!==origin+'/auth/corvus/callback'||createHash('sha256').update(b.code_verifier).digest('base64url')!==c.challenge)return ok({},403);
 const r={user_id:c.user_id,role:c.role,entitlements:c.entitlements??['gamebook'],session:rand(),expires_at:Math.floor(Date.now()/1000)+3600};sessions.set(r.session,r);return ok(r);}
 if(url.endsWith('/introspect')){const r=sessions.get(b.session);return r?ok(r):ok({},401);}
 if(url.endsWith('/logout')){if(failLogout)return ok({},503);sessions.delete(b.session);return ok({ok:true});}throw Error('unknown');
}};
const env={CORVUS_ENABLED:'1',CORVUS_APP_ORIGIN:origin,CORVUS_AUTH_ORIGIN:auth,FAMILY_DB:db,FAMILY_PEPPER:'synthetic-local-pepper-do-not-use'.repeat(2),AUTH,AUTH_APP_SECRET:token,ASSETS:{async fetch(req){assets++;return new Response('synthetic '+new URL(req.url).pathname)}}};
const req=(p,opts={},e=env)=>worker.fetch(new Request(origin+p,opts),e);
const getCookie=(r,name)=>r.headers.getSetCookie().find(s=>s.startsWith(name+'='))?.split(';')[0];
const L=t=>'__Host-hk_session='+t;
const FLOW='__Host-hk_corvus_flow',SSO='__Host-hk_corvus';
const A=L(legacyA),B=L(legacyB);
async function start(legacy){const r=await req(legacy?'/auth/corvus/link':'/auth/corvus/start',legacy?{method:'POST',headers:{cookie:legacy,origin}}:{});assert.equal(r.status,303);const u=new URL(r.headers.get('location'));assert.equal(u.origin,auth);return {cookie:getCookie(r,FLOW),s:u.searchParams.get('state'),challenge:u.searchParams.get('code_challenge')};}
async function callback(flow,id,role,entitlements,cookie=flow.cookie){const code=rand();codes.set(code,{user_id:id,role,challenge:flow.challenge,entitlements});const r=await req('/auth/corvus/callback?state='+flow.s+'&code='+code,{headers:{cookie}});return {r,cookie:getCookie(r,FLOW),code,session:getCookie(r,SSO)};}
async function confirm(ticket,legacy,originHeader=origin){const r=await req('/auth/corvus/confirm',{method:'POST',headers:{cookie:ticket+'; '+legacy,origin:originHeader}});return {r,cookie:getCookie(r,SSO)};}
const api=(p,cookie,method='GET',b,originHeader=origin)=>req(p,{method,headers:{cookie,origin:originHeader,'content-type':'application/json'},...(b?{body:JSON.stringify(b)}:{})});
const read=async cookie=>(await api('/api/progress',cookie)).json();

let dbPrepares=0;
const originalPrepare=db.prepare;db.prepare=function(sql){dbPrepares++;return originalPrepare.call(this,sql);};
const priorCalls=calls;const priorDb=dbPrepares;
const anonStarts=await Promise.all(Array.from({length:150},()=>start()));
assert.equal(dbPrepares,priorDb,'anonymous start never touches D1');
assert.equal(sqlite.prepare('SELECT count(*) n FROM corvus_link_flows').get().n,0);
const anon=anonStarts[0],codeFlood=rand();
codes.set(codeFlood,{user_id:'central-a',role:roleA,challenge:anon.challenge});
const bad=(suffix,ck=anon.cookie)=>req('/auth/corvus/callback?state='+anon.s+'&code='+codeFlood+suffix,{headers:{cookie:ck}});
assert.equal((await bad('&junk=1')).status,403);
assert.equal((await bad('&code='+rand())).status,403);
assert.equal((await bad('&state='+rand())).status,403);
assert.equal((await bad('',FLOW+'='+anon.s)).status,403);
assert.equal((await bad('',anon.cookie.slice(0,-1)+(anon.cookie.endsWith('A')?'B':'A'))).status,403);
assert.equal((await bad('',anonStarts[1].cookie)).status,403);
assert.equal(calls,priorCalls);assert.equal(dbPrepares,priorDb);
const clock=Date.now;Date.now=()=>clock()+301000;
try{assert.equal((await bad('')).status,403);}finally{Date.now=clock;}
assert.equal(calls,priorCalls);assert.equal(dbPrepares,priorDb);
assert.equal((await req('/auth/corvus/start?ignored=1')).status,400);
assert.equal((await req('/auth/corvus/start',{headers:{'content-length':'1'}})).status,400);

const old=(path,opts={})=>worker.fetch(new Request('https://gamebook-platform.adam-berczi.workers.dev'+path,opts),env);
for(const path of ['/','/login','/family-login.html','/game.html']) {
 const a=await req(path,{headers:{cookie:A}}); assert.equal(a.status,303); assert.equal(a.headers.get('location'),'/auth/corvus/start');
}
assert.equal((await req('/game.js',{headers:{cookie:A}})).status,401);
assert.equal((await req('/api/progress',{headers:{cookie:A}})).status,401);
for(const path of ['/api/login','/api/enroll','/api/owner-setup','/api/invites','/auth/corvus/link','/auth/corvus/confirm','/auth/corvus/reset']) {
 assert.equal((await api(path,A,'POST',path.startsWith('/api/')?{username:'synthetic-a',password:'something-long'}:undefined)).status,404);
}
assert.equal((await old('/')).headers.get('location'),'/login');
assert.match(await (await old('/login')).text(),/family-login.html/);
assert.equal((await old('/api/login',{method:'POST',headers:{origin:'https://gamebook-platform.adam-berczi.workers.dev','content-type':'application/json'},body:'{}'})).status,400);
assert.deepEqual(await (await old('/api/progress',{headers:{cookie:A}})).json(),{account:'local-a',revision:7,data:progress});
assert.equal((await old('/api/progress',{headers:{cookie:'__Host-hk_corvus='+rand()}})).status,401);
assert.equal((await req('/api/progress',{headers:{cookie:A}},{...env,CORVUS_ENABLED:'0'})).status,503);
const unmapped=await callback(await start(),'central-a',roleA);
assert.equal(unmapped.r.status,403);assert.match(await unmapped.r.text(),/not provisioned/);assert(!unmapped.session);
sqlite.prepare('INSERT INTO corvus_identity_map(corvus_user_id,user_id,linked_at) VALUES(?,?,?)').run('central-a','local-a',1);
const enrolled=await callback(await start(),'central-a',roleA);
assert.equal(enrolled.r.status,303);assert(enrolled.session);
assert.equal((await req('/login',{headers:{cookie:enrolled.session}})).headers.get('location'),'/');
assert.match(await (await req('/game.html',{headers:{cookie:enrolled.session}})).text(),/game.html/);
assert.deepEqual(await read(enrolled.session+'; '+B),{account:'local-a',revision:7,data:progress});
assert.equal((await api('/api/logout',enrolled.session,'POST',{account:'local-a'},'https://wrong.example')).status,403);
assert.equal((await api('/api/logout',enrolled.session,'POST',{account:'local-b'})).status,409);
const loggedOut=await api('/api/logout',enrolled.session,'POST',{account:'local-a'});
assert.deepEqual(await loggedOut.json(),{ok:true,local_logout:true,global_logout:'confirmed'});
assert.equal((await req('/signed-out')).headers.get('location'),'https://corvuslabs.hu/signed-out');
assert.equal((await req('/api/progress',{headers:{cookie:enrolled.session}})).status,401);
const second=await callback(await start(),'central-a',roleA);failLogout=true;
assert.equal((await (await api('/api/logout',second.session,'POST',{account:'local-a'})).json()).global_logout,'unconfirmed');
assert.match(await (await req('/signed-out?global=unconfirmed')).text(),/could not be confirmed/);
assert.equal((await req('/api/progress',{headers:{cookie:second.session}})).status,401);
assert.deepEqual(await (await old('/api/progress',{headers:{cookie:A}})).json(),{account:'local-a',revision:7,data:progress});
console.log('PASS Corvus-only custom host, old fallback, provisioning, auth, progress and terminal logout');
