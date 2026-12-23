// Additive Corvus account linking. Feature disabled by default; no production deployment authorized.
const enc=new TextEncoder(),now=()=>Math.floor(Date.now()/1000);
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const hash=async s=>b64(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const legacyHash=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s)))].map(x=>x.toString(16).padStart(2,'0')).join('');
const opaque=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{20,256}$/.test(s);
const exactRandom=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s)&&b64(unb64(s))===s;
const FLOW_CAP=128, PER_ACCOUNT_CAP=3, PENDING_CAP=128, FLOW_TTL=300;
const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
const signKey=env=>crypto.subtle.importKey('raw',enc.encode(env.AUTH_APP_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
const flowMessage=payload=>enc.encode('corvus-gamebook-anonymous-flow:v1:'+payload);
async function signedFlow(env,state,verifier){
 const payload=['a1',state,verifier,String(now()+FLOW_TTL)].join('.');
 const sig=b64(await crypto.subtle.sign('HMAC',await signKey(env),flowMessage(payload)));
 return payload+'.'+sig;
}
async function verifyFlow(env,c,state){
 if(typeof c!=='string'||c.length>256)return null;
 const [v,s,verifier,expires,sig,...extra]=c.split('.');
 if(extra.length||v!=='a1'||s!==state||!exactRandom(s)||!exactRandom(verifier)||!/^[0-9]{10}$/.test(expires||'')||!exactRandom(sig)||Number(expires)<=now()||Number(expires)>now()+FLOW_TTL)return null;
 const payload=[v,s,verifier,expires].join('.');
 return await crypto.subtle.verify('HMAC',await signKey(env),unb64(sig),flowMessage(payload))?{verifier,legacy_user_id:null}:null;
}
async function signedLink(env,state){
 const payload=['l1',state,String(now()+FLOW_TTL)].join('.');
 return payload+'.'+b64(await crypto.subtle.sign('HMAC',await signKey(env),flowMessage(payload)));
}
async function verifyLink(env,c,state){
 if(typeof c!=='string'||c.length>256)return null;
 const [v,s,expires,sig,...extra]=c.split('.');
 if(extra.length||v!=='l1'||s!==state||!exactRandom(s)||!/^[0-9]{10}$/.test(expires||'')||!exactRandom(sig)||Number(expires)<=now()||Number(expires)>now()+FLOW_TTL)return null;
 return await crypto.subtle.verify('HMAC',await signKey(env),unb64(sig),flowMessage([v,s,expires].join('.')))?s:null;
}
async function emptyBody(req){
 const len=req.headers.get('content-length');if(len!==null&&len!=='0')return false;
 if(!req.body)return true;
 const r=req.body.getReader();try{for(;;){const x=await r.read();if(x.done)return true;if(x.value?.length){await r.cancel();return false;}}}finally{r.releaseLock();}
}
const SESSION='__Host-hk_corvus', FLOW='__Host-hk_corvus_flow', LEGACY='__Host-hk_session';
const get=(req,name)=>{const a=(req.headers.get('cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(name+'='));return a.length===1?a[0].slice(name.length+1):null;};
const has=(req,name)=>(req.headers.get('cookie')||'').split(';').some(s=>s.trim().startsWith(name+'='));
const cookie=(name,val,ttl)=>name+'='+val+'; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age='+ttl;
const clearLegacy=LEGACY+'=; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=0';
const headers=(h={})=>new Headers({'cache-control':'private, no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff',...h});
const json=(obj,status=200,h={})=>new Response(JSON.stringify(obj),{status,headers:headers({'content-type':'application/json; charset=utf-8',...h})});
const error=(status,code)=>json({error:code},status);
const redir=(loc,cookies=[])=>{const h=headers({location:loc});for(const c of cookies)h.append('set-cookie',c);return new Response(null,{status:303,headers:h});};
const html=(content,status=200,cookies=[])=>{const h=headers({'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"});for(const c of cookies)h.append('set-cookie',c);return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Corvus account link</title>'+content,{status,headers:h});};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function exactOrigin(s){try{const u=new URL(s);return u.protocol==='https:'&&u.origin===s&&u.port===''&&!u.username&&!u.password;}catch{return false;}}
export const enabled=env=>env.CORVUS_ENABLED==='1';
function configured(req,env){return enabled(env)&&exactOrigin(env.CORVUS_APP_ORIGIN)&&exactOrigin(env.CORVUS_AUTH_ORIGIN)&&env.CORVUS_APP_ORIGIN==='https://gamebook.corvuslabs.hu'&&env.CORVUS_AUTH_ORIGIN==='https://auth.corvuslabs.hu'&&new URL(req.url).origin===env.CORVUS_APP_ORIGIN&&env.AUTH&&typeof env.AUTH_APP_SECRET==='string'&&env.AUTH_APP_SECRET.length>=32;}
export const hasCorvusCookie=(req,env)=>enabled(env)&&has(req,SESSION);
async function broker(env,path,b){const r=await env.AUTH.fetch('https://corvus-auth.internal/internal/'+path,{method:'POST',headers:{authorization:'Bearer '+env.AUTH_APP_SECRET,'content-type':'application/json'},body:JSON.stringify({app:'gamebook',...b})});if(r.status===401||r.status===403)return null;if(!r.ok)throw Error('broker');return r.json();}
function valid(r){return r&&typeof r.user_id==='string'&&r.user_id.length>0&&r.user_id.length<=128&&['owner','member'].includes(r.role)&&opaque(r.session)&&Number.isSafeInteger(r.expires_at)&&r.expires_at>now()&&Array.isArray(r.entitlements)&&r.entitlements.includes('gamebook');}
async function mapped(db,r){if(!valid(r))return null;return db.prepare('SELECT u.id,u.username,u.role FROM corvus_identity_map m JOIN users u ON u.id=m.user_id WHERE m.corvus_user_id=? AND u.disabled=0 AND u.role=?').bind(r.user_id,r.role).first();}
async function legacyProof(req,env){const token=get(req,LEGACY);if(!/^[a-f0-9]{64}$/.test(token||''))return null;const tokenHash=await legacyHash(token);const u=await env.FAMILY_DB.prepare('SELECT u.id,u.username,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>? AND u.disabled=0').bind(tokenHash,now()).first();return u?{...u,tokenHash}:null;}
async function live(env,ref,expectedId){const r=await broker(env,'introspect',{session:ref});return valid(r)&&r.session===ref&&r.user_id===expectedId?r:null;}
async function mint(req,env,r,u){const ttl=Math.min(86400,r.expires_at-now());if(ttl<=0)return error(403,'expired');
 const token=random(),old=get(req,SESSION);if(opaque(old))await env.FAMILY_DB.prepare('DELETE FROM corvus_sso_sessions WHERE token_hash=?').bind(await hash(old)).run();
 await env.FAMILY_DB.prepare('INSERT INTO corvus_sso_sessions(token_hash,corvus_user_id,broker_session,expires) VALUES(?,?,?,?)').bind(await hash(token),r.user_id,r.session,now()+ttl).run();
 return redir('/',[cookie(FLOW,'',0),cookie(SESSION,token,ttl)]);
}
async function start(req,env,legacy){
 const state=random(),verifier=random(),db=env.FAMILY_DB;let flowCookie;
 // Anonymous start is entirely stateless: a short-lived signed cookie binds the
 // random state and PKCE verifier to this browser. The broker consumes each code once.
 if(!legacy)flowCookie=await signedFlow(env,state,verifier);
 else{
  // Authenticated linking: rotate only the current browser's own previous flow/ticket.
  const prev=get(req,FLOW),t=now();
  const prevLink=await verifyLink(env,prev,prev?.split('.')[1]);
  if(prevLink)await db.prepare('DELETE FROM corvus_link_flows WHERE state_hash=? AND legacy_user_id=? AND legacy_token_hash=?').bind(await hash(prevLink),legacy.id,legacy.tokenHash).run();
  if(opaque(prev))await db.prepare('DELETE FROM corvus_link_pending WHERE ticket_hash=? AND legacy_user_id=? AND legacy_token_hash=?').bind(await hash(prev),legacy.id,legacy.tokenHash).run();
  await db.prepare('DELETE FROM corvus_link_flows WHERE expires<=?').bind(t).run();
  // One SQLite write statement checks both cap predicates and inserts atomically.
  const admitted=await db.prepare('INSERT INTO corvus_link_flows(state_hash,verifier,legacy_user_id,legacy_token_hash,expires) SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM corvus_link_flows WHERE expires>?)<? AND (SELECT count(*) FROM corvus_link_flows WHERE legacy_user_id=? AND expires>?)<? RETURNING state_hash').bind(await hash(state),verifier,legacy.id,legacy.tokenHash,t+FLOW_TTL,t,FLOW_CAP,legacy.id,t,PER_ACCOUNT_CAP).first();
  if(!admitted)return error(429,'link_busy');
  flowCookie=await signedLink(env,state);
 }
 const target=new URL('/authorize',env.CORVUS_AUTH_ORIGIN);target.search=new URLSearchParams({app:'gamebook',redirect_uri:env.CORVUS_APP_ORIGIN+'/auth/corvus/callback',state,code_challenge:await hash(verifier),code_challenge_method:'S256'}).toString();return redir(target.href,[cookie(FLOW,flowCookie,FLOW_TTL)]);
}
const formOK=req=>req.headers.get('origin')===new URL(req.url).origin;
// If any Corvus cookie exists, NEVER fall back to legacy identity for authenticated routes.
// Mixed live sessions on different accounts are denied; explicit logout clears both.
export async function resolveCorvus(req,env){if(!configured(req,env))return null;const token=get(req,SESSION);if(!opaque(token))return null;
 const row=await env.FAMILY_DB.prepare('SELECT corvus_user_id,broker_session FROM corvus_sso_sessions WHERE token_hash=? AND expires>?').bind(await hash(token),now()).first();if(!row)return null;
 const r=await live(env,row.broker_session,row.corvus_user_id);if(!r)return null;
 const u=await mapped(env.FAMILY_DB,r);if(!u)return null;
 const legacy=await legacyProof(req,env);if(legacy&&legacy.id!==u.id)return null;return u;
}
export async function corvusLogout(req,env,b,explicitReset=false){
 if(!configured(req,env)||!formOK(req))return error(403,'origin');
 const db=env.FAMILY_DB,token=get(req,SESSION),legacy=await legacyProof(req,env);
 const row=opaque(token)?await db.prepare('SELECT s.corvus_user_id,s.broker_session,m.user_id FROM corvus_sso_sessions s JOIN corvus_identity_map m ON m.corvus_user_id=s.corvus_user_id WHERE s.token_hash=?').bind(await hash(token)).first():null;
 if(!explicitReset&&(typeof b?.account!=='string'||(row&&b.account!==row.user_id)||(!row&&legacy&&b.account!==legacy.id)))return error(409,'account_changed');
 // Revoke the broker reference from this cookie only. No account IDs accepted as authorization.
 let globalOK=true;
 if(row){try{const r=await broker(env,'logout',{session:row.broker_session});globalOK=!!r?.ok;}catch{globalOK=false;}}
 if(opaque(token))await db.prepare('DELETE FROM corvus_sso_sessions WHERE token_hash=?').bind(await hash(token)).run();
 if(legacy)await db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(legacy.tokenHash).run();
 const h=headers({'content-type':'application/json'});h.append('set-cookie',cookie(SESSION,'',0));h.append('set-cookie',clearLegacy);h.append('set-cookie',cookie(FLOW,'',0));
 // The local DELETEs succeeded, and cookies are cleared, even if the broker was unavailable.
 // A 503 here would make the UI incorrectly retain an authenticated game.
 if(explicitReset){
  const copy=new Headers(h);copy.set('content-type','text/html; charset=utf-8');copy.set('content-security-policy',"default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  return new Response('<!doctype html><meta charset="utf-8"><title>Gamebook sign-out</title><p>Local sign-out completed.</p>'+(globalOK?'':'<p>Corvus global sign-out could not be confirmed. Your other applications may remain signed in.</p>')+'<a href="/login">Return to sign-in</a>',{status:200,headers:copy});
 }
 return new Response(JSON.stringify({ok:true,local_logout:true,global_logout:globalOK?'confirmed':'unconfirmed'}),{status:200,headers:h});
}
export async function routeCorvus(req,env){
 if(!configured(req,env))return error(enabled(env)?503:404,enabled(env)?'unavailable':'not_found');
 const url=new URL(req.url),p=url.pathname,db=env.FAMILY_DB;
 if(!await emptyBody(req)||(p!=='/auth/corvus/callback'&&url.search))return error(400,'invalid_request');
 if(p==='/auth/corvus/status'&&req.method==='GET')return json({available:true,legacy:!!(await legacyProof(req,env))});
 if(p==='/auth/corvus/start'&&req.method==='GET')return start(req,env,null);
 if(p==='/auth/corvus/reset'&&req.method==='GET')return html('<h1>Reset this browser’s Gamebook sign-in</h1><p>Clear both Gamebook sessions in this browser, and request global Corvus logout if a central session is present. Your saved progress remains unchanged.</p><form method="post"><button>Sign out and reset</button></form><a href="/">Cancel</a>');
 if(p==='/auth/corvus/reset'&&req.method==='POST')return corvusLogout(req,env,null,true);
 if(p==='/auth/corvus/link'&&req.method==='GET'){
  const legacy=await legacyProof(req,env);if(!legacy)return error(401,'legacy_login_required');
  return html('<h1>Link existing Gamebook account</h1><p>Current local account: '+esc(legacy.username)+'</p><p>Continue using your own Corvus login. No saves will be copied or reset.</p><form method="post"><button>Link this account</button></form><a href="/">Cancel</a>');
 }
 if(p==='/auth/corvus/link'&&req.method==='POST'){
  if(!formOK(req))return error(403,'origin');const legacy=await legacyProof(req,env);if(!legacy)return error(401,'legacy_login_required');return start(req,env,legacy);
 }
 if(p==='/auth/corvus/callback'&&req.method==='GET'){
  const state=url.searchParams.get('state'),code=url.searchParams.get('code'),fields=[...url.searchParams.keys()];
  if(fields.length!==2||fields.some(k=>k!=='state'&&k!=='code')||url.searchParams.getAll('state').length!==1||url.searchParams.getAll('code').length!==1||!exactRandom(state)||!opaque(code))return error(403,'state');
  const previous=get(req,FLOW);let flow;
  if(await verifyLink(env,previous,state))flow=await db.prepare('DELETE FROM corvus_link_flows WHERE state_hash=? AND expires>? RETURNING verifier,legacy_user_id,legacy_token_hash').bind(await hash(state),now()).first();
  else flow=await verifyFlow(env,previous,state);
  // A copied callback without its current browser cookie, expired/tampered cookie,
  // or replayed authenticated flow cannot reach broker exchange.
  if(!flow)return html('<h1>Sign-in request expired or invalid</h1><p>Start a new sign-in, or sign into your existing Gamebook account before linking.</p><a href="/login">Return to sign-in</a>',403);
  const r=await broker(env,'exchange',{code,redirect_uri:env.CORVUS_APP_ORIGIN+'/auth/corvus/callback',code_verifier:flow.verifier});if(!valid(r))return html('<h1>Corvus sign-in was not completed</h1><a href="/login">Return to sign-in</a>',403,[cookie(FLOW,'',0)]);
  if(!flow.legacy_user_id){const u=await mapped(db,r);if(!u)return html('<h1>Existing account linking required</h1><p>Sign in to your existing Gamebook account first, then link it.</p><a href="/login">Sign in</a>',403,[cookie(FLOW,'',0)]);return mint(req,env,r,u);}
  // Strict legacy cookie may be absent on foreign-site callback. Do not link here.
  const ticket=random(),t=now();await db.prepare('DELETE FROM corvus_link_pending WHERE expires<=?').bind(t).run();
  const admitted=await db.prepare('INSERT INTO corvus_link_pending(ticket_hash,legacy_user_id,legacy_token_hash,corvus_user_id,broker_session,expires) SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM corvus_link_pending WHERE expires>?)<? AND (SELECT count(*) FROM corvus_link_pending WHERE legacy_user_id=? AND expires>?)<? RETURNING ticket_hash').bind(await hash(ticket),flow.legacy_user_id,flow.legacy_token_hash,r.user_id,r.session,Math.min(t+FLOW_TTL,r.expires_at),t,PENDING_CAP,flow.legacy_user_id,t,PER_ACCOUNT_CAP).first();
  if(!admitted)return html('<h1>Linking is busy</h1><p>Try again after the outstanding link request expires.</p><a href="/login">Return to sign-in</a>',429,[cookie(FLOW,'',0)]);
  return html('<h1>Confirm account link</h1><p>This connects the existing Gamebook account you selected to your verified Corvus account. Saves and passwords remain unchanged.</p><form action="/auth/corvus/confirm" method="post"><button>Confirm link</button></form><a href="/">Cancel</a>',200,[cookie(FLOW,ticket,300)]);
 }
 if(p==='/auth/corvus/confirm'&&req.method==='POST'){
  if(!formOK(req))return error(403,'origin');const ticket=get(req,FLOW);if(!opaque(ticket))return error(403,'state');
  const legacy=await legacyProof(req,env);if(!legacy)return error(401,'legacy_login_required');
  const pending=await db.prepare('DELETE FROM corvus_link_pending WHERE ticket_hash=? AND expires>? AND legacy_user_id=? AND legacy_token_hash=? RETURNING legacy_user_id,legacy_token_hash,corvus_user_id,broker_session').bind(await hash(ticket),now(),legacy.id,legacy.tokenHash).first();
  if(!pending||pending.legacy_user_id!==legacy.id||pending.legacy_token_hash!==legacy.tokenHash)return error(409,'account_changed');
  const r=await live(env,pending.broker_session,pending.corvus_user_id);if(!r||r.role!==legacy.role)return error(403,'proof');
  // Both proof and uniqueness enforced atomically in the SQL statement; no replacing links.
  const linked=await db.prepare("INSERT INTO corvus_identity_map(corvus_user_id,user_id,linked_at) SELECT ?,u.id,? FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.id=? AND u.role=? AND u.disabled=0 AND s.token_hash=? AND s.expires>? ON CONFLICT DO NOTHING RETURNING user_id").bind(r.user_id,now(),legacy.id,legacy.role,legacy.tokenHash,now()).first();
  if(!linked){const existing=await mapped(db,r);if(!existing||existing.id!==legacy.id)return error(409,'mapping_conflict');}
  const u=await mapped(db,r);if(!u||u.id!==legacy.id)return error(409,'mapping_conflict');
  return mint(req,env,r,u);
 }
 return error(404,'not_found');
}
