// Corvus OAuth for the dedicated Gamebook host. Existing identity mappings are never reassigned.
export const CORVUS_ONLY_PASSWORD='!corvus-sso-only:v1';
const enc=new TextEncoder(),now=()=>Math.floor(Date.now()/1000);
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const hash=async s=>b64(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const opaque=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{20,256}$/.test(s);
const exactRandom=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s)&&b64(unb64(s))===s;
const FLOW_TTL=300;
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
function exactOrigin(s){try{const u=new URL(s);return u.protocol==='https:'&&u.origin===s&&u.port===''&&!u.username&&!u.password;}catch{return false;}}
export const enabled=env=>env.CORVUS_ENABLED==='1';
function configured(req,env){return enabled(env)&&exactOrigin(env.CORVUS_APP_ORIGIN)&&exactOrigin(env.CORVUS_AUTH_ORIGIN)&&env.CORVUS_APP_ORIGIN==='https://gamebook.corvuslabs.hu'&&env.CORVUS_AUTH_ORIGIN==='https://auth.corvuslabs.hu'&&new URL(req.url).origin===env.CORVUS_APP_ORIGIN&&env.AUTH&&typeof env.AUTH_APP_SECRET==='string'&&env.AUTH_APP_SECRET.length>=32;}
export const hasCorvusCookie=(req,env)=>enabled(env)&&has(req,SESSION);
async function broker(env,path,b){const r=await env.AUTH.fetch('https://corvus-auth.internal/internal/'+path,{method:'POST',headers:{authorization:'Bearer '+env.AUTH_APP_SECRET,'content-type':'application/json'},body:JSON.stringify({app:'gamebook',...b})});if(r.status===401||r.status===403)return null;if(!r.ok)throw Error('broker');return r.json();}
function valid(r){return r&&typeof r.user_id==='string'&&r.user_id.length>0&&r.user_id.length<=128&&['owner','member'].includes(r.role)&&opaque(r.session)&&Number.isSafeInteger(r.expires_at)&&r.expires_at>now()&&Array.isArray(r.entitlements)&&r.entitlements.includes('gamebook');}
async function mapped(db,r){if(!valid(r))return null;return db.prepare('SELECT u.id,u.username,u.role FROM corvus_identity_map m JOIN users u ON u.id=m.user_id WHERE m.corvus_user_id=? AND u.disabled=0 AND u.role=?').bind(r.user_id,r.role).first();}
// D1 batch is atomic: the first fresh member insert and mapping succeed together or roll back.
// Never look up users by email, username or client input. Existing mappings, including
// disabled or role-mismatched ones, must not create replacement accounts.
async function provisionFreshMember(db,r){
 if(!valid(r)||r.role!=='member')return null;
 const id=crypto.randomUUID(),username='corvus-'+id.replace(/-/g,'').slice(0,24),created=now();
 try{
  await db.batch([
   db.prepare("INSERT INTO users(id,username,salt,password_hash,role,created_at) SELECT ?,?,?,?,'member',? WHERE NOT EXISTS(SELECT 1 FROM corvus_identity_map WHERE corvus_user_id=?)").bind(id,username,random(),CORVUS_ONLY_PASSWORD,created,r.user_id),
   db.prepare("INSERT INTO corvus_identity_map(corvus_user_id,user_id,linked_at) SELECT ?,id,? FROM users WHERE id=? AND password_hash=? AND role='member' AND disabled=0 AND NOT EXISTS(SELECT 1 FROM corvus_identity_map WHERE corvus_user_id=?)").bind(r.user_id,created,id,CORVUS_ONLY_PASSWORD,r.user_id)
  ]);
 }catch{ // A constraint collision or failed batch rolls back; a concurrent winner may exist.
 }
 return mapped(db,r);
}
async function live(env,ref,expectedId){const r=await broker(env,'introspect',{session:ref});return valid(r)&&r.session===ref&&r.user_id===expectedId?r:null;}
async function mint(req,env,r,u){const ttl=Math.min(86400,r.expires_at-now());if(ttl<=0)return error(403,'expired');
 const token=random(),old=get(req,SESSION);if(opaque(old))await env.FAMILY_DB.prepare('DELETE FROM corvus_sso_sessions WHERE token_hash=?').bind(await hash(old)).run();
 await env.FAMILY_DB.prepare('INSERT INTO corvus_sso_sessions(token_hash,corvus_user_id,broker_session,expires) VALUES(?,?,?,?)').bind(await hash(token),r.user_id,r.session,now()+ttl).run();
 return redir('/',[cookie(FLOW,'',0),cookie(SESSION,token,ttl)]);
}
async function start(req,env){
 const state=random(),verifier=random(),flowCookie=await signedFlow(env,state,verifier);
 const target=new URL('/authorize',env.CORVUS_AUTH_ORIGIN);target.search=new URLSearchParams({app:'gamebook',redirect_uri:env.CORVUS_APP_ORIGIN+'/auth/corvus/callback',state,code_challenge:await hash(verifier),code_challenge_method:'S256'}).toString();return redir(target.href,[cookie(FLOW,flowCookie,FLOW_TTL)]);
}
const formOK=req=>req.headers.get('origin')===new URL(req.url).origin;
// If any Corvus cookie exists, NEVER fall back to legacy identity for authenticated routes.
// A legacy session cookie cannot authorize requests to the Corvus-only host.
export async function resolveCorvus(req,env){if(!configured(req,env))return null;const token=get(req,SESSION);if(!opaque(token))return null;
 const row=await env.FAMILY_DB.prepare('SELECT corvus_user_id,broker_session FROM corvus_sso_sessions WHERE token_hash=? AND expires>?').bind(await hash(token),now()).first();if(!row)return null;
 const r=await live(env,row.broker_session,row.corvus_user_id);if(!r)return null;
 const u=await mapped(env.FAMILY_DB,r);if(!u)return null;
 return u;
}
export async function corvusLogout(req,env,b){
 if(!configured(req,env)||!formOK(req))return error(403,'origin');
 const db=env.FAMILY_DB,token=get(req,SESSION);
 const row=opaque(token)?await db.prepare('SELECT s.corvus_user_id,s.broker_session,m.user_id FROM corvus_sso_sessions s JOIN corvus_identity_map m ON m.corvus_user_id=s.corvus_user_id WHERE s.token_hash=?').bind(await hash(token)).first():null;
 if(typeof b?.account!=='string'||(row&&b.account!==row.user_id))return error(409,'account_changed');
 // Revoke the broker reference from this cookie only. No account IDs accepted as authorization.
 let globalOK=false;
 if(row){try{const r=await broker(env,'logout',{session:row.broker_session});globalOK=!!r?.ok;}catch{globalOK=false;}}
 if(opaque(token))await db.prepare('DELETE FROM corvus_sso_sessions WHERE token_hash=?').bind(await hash(token)).run();
 const h=headers({'content-type':'application/json'});h.append('set-cookie',cookie(SESSION,'',0));h.append('set-cookie',clearLegacy);h.append('set-cookie',cookie(FLOW,'',0));
 // The local DELETEs succeeded, and cookies are cleared, even if the broker was unavailable.
 // A 503 here would make the UI incorrectly retain an authenticated game.
 return new Response(JSON.stringify({ok:true,local_logout:true,global_logout:globalOK?'confirmed':'unconfirmed'}),{status:200,headers:h});
}
export async function routeCorvus(req,env){
 if(!configured(req,env))return error(enabled(env)?503:404,enabled(env)?'unavailable':'not_found');
 const url=new URL(req.url),p=url.pathname,db=env.FAMILY_DB;
 if(!["/auth/corvus/start","/auth/corvus/callback"].includes(p))return error(404,"not_found");
 if(!await emptyBody(req)||(p!=='/auth/corvus/callback'&&url.search))return error(400,'invalid_request');
 if(p==='/auth/corvus/start'&&req.method==='GET')return start(req,env);
 if(p==='/auth/corvus/callback'&&req.method==='GET'){
  const state=url.searchParams.get('state'),code=url.searchParams.get('code'),fields=[...url.searchParams.keys()];
  if(fields.length!==2||fields.some(k=>k!=='state'&&k!=='code')||url.searchParams.getAll('state').length!==1||url.searchParams.getAll('code').length!==1||!exactRandom(state)||!opaque(code))return error(403,'state');
  const previous=get(req,FLOW);let flow;
  flow=await verifyFlow(env,previous,state);
  // A copied callback without its current browser cookie, expired/tampered cookie,
  // or replayed authenticated flow cannot reach broker exchange.
  if(!flow)return html('<h1>Sign-in request expired or invalid</h1><p>Start a new Corvus sign-in.</p><a href="/login">Return to sign-in</a>',403);
  const r=await broker(env,'exchange',{code,redirect_uri:env.CORVUS_APP_ORIGIN+'/auth/corvus/callback',code_verifier:flow.verifier});if(!valid(r))return html('<h1>Corvus sign-in was not completed</h1><a href="/login">Return to sign-in</a>',403,[cookie(FLOW,'',0)]);
  {let u=await mapped(db,r);
   if(!u&&r.role==='member'){
    // Confirm explicit entitlement and member role again immediately before provisioning.
    const current=await live(env,r.session,r.user_id);
    if(current?.role==='member')u=await provisionFreshMember(db,current);
   }
   if(!u)return html('<h1>Gamebook access is not provisioned</h1><p>Your Corvus sign-in succeeded, but this account has not been provisioned for Gamebook.</p><a href="https://corvuslabs.hu/signed-out">Return to Corvus</a>',403,[cookie(FLOW,'',0)]);return mint(req,env,r,u);}
 }
 return error(404,'not_found');
}
