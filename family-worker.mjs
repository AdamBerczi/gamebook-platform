// Private family library. All requests pass through here before ASSETS.
import {enabled,hasCorvusCookie,resolveCorvus,routeCorvus,corvusLogout,CORVUS_ONLY_PASSWORD} from './corvus-link.mjs';
const enc = new TextEncoder();
const out = (data, status=200, extra={}) => new Response(JSON.stringify(data), {status, headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff",...extra}});
const fail = (code,status=400) => out({error:code},status);
const hex = b => [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const hash = async s => hex(await crypto.subtle.digest("SHA-256",enc.encode(s)));
const equal = (a,b) => {if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
const now=()=>Math.floor(Date.now()/1000);
const nameOf=s=>typeof s==="string"&&/^[a-z0-9][a-z0-9_.-]{2,31}$/.test(s)?s:null;
const validPassword=s=>typeof s==="string"&&s.length>=12&&s.length<=128;
const cookie=(val,max)=>"__Host-hk_session="+val+"; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age="+max;
const tokenOf=req=>(req.headers.get("cookie")||"").split(";").map(s=>s.trim()).find(s=>s.startsWith("__Host-hk_session="))?.slice(18);
async function body(req,limit=524288){
 if(!req.headers.get("content-type")?.startsWith("application/json"))throw new Error("body");
 if(Number(req.headers.get("content-length")||0)>limit)throw new Error("body");
 const reader=req.body?.getReader();if(!reader)throw new Error("body");
 const chunks=[];let len=0;for(;;){const {value,done}=await reader.read();if(done)break;len+=value.length;if(len>limit){await reader.cancel();throw new Error("body");}chunks.push(value);}
 const bytes=new Uint8Array(len);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
 return JSON.parse(new TextDecoder().decode(bytes));
}
async function derive(password,salt,pepper){
 // Workers currently caps native PBKDF2 at 100k. Pepper is an independent Worker secret.
 const k=await crypto.subtle.importKey("raw",enc.encode(pepper),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const mac=await crypto.subtle.sign("HMAC",k,enc.encode(password));
 const material=await crypto.subtle.importKey("raw",mac,"PBKDF2",false,["deriveBits"]);
 return hex(await crypto.subtle.deriveBits({name:"PBKDF2",salt:enc.encode(salt),iterations:100000,hash:"SHA-256"},material,256));
}
async function limit(db,key,max){
 const bucket=Math.floor(now()/900);
 const row=await db.prepare("INSERT INTO attempts(key,bucket,count) VALUES(?,?,1) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN bucket=excluded.bucket THEN count+1 ELSE 1 END,bucket=excluded.bucket RETURNING count").bind(await hash(key),bucket).first();
 return row.count<=max;
}
async function user(req,db){
 const token=tokenOf(req);if(!token||!/^[a-f0-9]{64}$/.test(token))return null;
 return db.prepare("SELECT u.id,u.username,u.role FROM sessions s JOIN users u ON s.user_id=u.id WHERE s.token_hash=? AND s.expires>? AND u.disabled=0 AND u.password_hash<>?").bind(await hash(token),now(),CORVUS_ONLY_PASSWORD).first();
}
async function session(db,u){
 const token=random(),ttl=60*60*24*14;
 await db.prepare("INSERT INTO sessions(token_hash,user_id,expires) VALUES(?,?,?)").bind(await hash(token),u.id,now()+ttl).run();
 return out({id:u.id,username:u.username,role:u.role},200,{"set-cookie":cookie(token,ttl)});
}
function validProgress(d){
 if(!d||typeof d!=="object"||Array.isArray(d))return false;
 if(Object.keys(d).some(k=>!["hk_saves","hk_completed","hk_achievements","hk_mark_visited","hk_party_pace"].includes(k)))return false;
 const saves=d.hk_saves??[],done=d.hk_completed??[];
 const book=s=>typeof s==="string"&&/^[a-z0-9][a-z0-9-]{0,80}$/.test(s);
 const ach=d.hk_achievements??{};
 const record=o=>o&&typeof o==="object"&&!Array.isArray(o);
 if(!record(ach)||Object.keys(ach).length>100||!Object.entries(ach).every(([id,a])=>book(id)&&record(a)&&Object.keys(a).length<=100&&Object.entries(a).every(([key,at])=>/^[\p{L}0-9][\p{L}0-9_-]{0,80}$/u.test(key)&&Number.isSafeInteger(at)&&at>0)))return false;
 return Array.isArray(saves)&&saves.length<=100&&saves.every(s=>s&&book(s.bookId)&&Number.isInteger(s.section)&&s.section>=1&&s.section<=999&&s.character?.current&&Array.isArray(s.character.inventory)&&Array.isArray(s.history)&&s.history.length<=10000)&&Array.isArray(done)&&done.length<=100&&done.every(book)&&(!("hk_mark_visited" in d)||["0","1"].includes(d.hk_mark_visited))&&(!("hk_party_pace" in d)||["fast","slow"].includes(d.hk_party_pace));
}
function fromBase64Url(s){if(!/^[A-Za-z0-9_-]+$/.test(s))throw Error("jwt");return Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"=")),c=>c.charCodeAt(0));}
async function ownerAccess(req,env){
  const token=req.headers.get("Cf-Access-Jwt-Assertion");
  if(!token||token.length>12000||!env.ACCESS_AUD||!env.ACCESS_TEAM||!env.OWNER_EMAIL||!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.ACCESS_TEAM))return false;
  try{
    const [head,payload,sig,...extra]=token.split(".");if(extra.length||!sig)return false;
    const h=JSON.parse(new TextDecoder().decode(fromBase64Url(head))),p=JSON.parse(new TextDecoder().decode(fromBase64Url(payload)));
    if(h.alg!=="RS256"||typeof h.kid!=="string"||p.iss!==env.ACCESS_TEAM||!Array.isArray(p.aud)||!p.aud.includes(env.ACCESS_AUD)||!Number.isFinite(p.exp)||p.exp<=now()||(p.nbf!=null&&(!Number.isFinite(p.nbf)||p.nbf>now()))||typeof p.email!=="string"||p.email.toLowerCase()!==env.OWNER_EMAIL.toLowerCase())return false;
    const res=await fetch(env.ACCESS_TEAM+"/cdn-cgi/access/certs",{redirect:"error"});if(!res.ok)return false;
    const jwk=(await res.json()).keys?.find(k=>k.kid===h.kid&&k.kty==="RSA");if(!jwk)return false;
    const key=await crypto.subtle.importKey("jwk",jwk,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
    return crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,fromBase64Url(sig),enc.encode(head+"."+payload));
  }catch{return false;}
}

const corvusOnly=url=>url.origin==="https://gamebook.corvuslabs.hu";
async function activeUser(req,env){return corvusOnly(new URL(req.url))?resolveCorvus(req,env):user(req,env.FAMILY_DB);}
async function route(req,env){
 const url=new URL(req.url),p=url.pathname,db=env.FAMILY_DB;
 if(!db||typeof env.FAMILY_PEPPER!=="string"||env.FAMILY_PEPPER.length<32)return fail("unavailable",503);
 const central=corvusOnly(url);
 if(central&&!enabled(env))return fail("unavailable",503);
 if(central&&["/signed-out","/signed-out/"].includes(p)&&["GET","HEAD"].includes(req.method)){
   if(url.searchParams.get("global")==="unconfirmed")return secured(new Response(req.method==="HEAD"?null:"<!doctype html><meta charset=utf-8><title>Gamebook signed out</title><p>You signed out of Gamebook, but Corvus sign-out could not be confirmed. Other Corvus apps may still be signed in.</p><a href=\"https://corvuslabs.hu/signed-out\">Continue to Corvus</a>",{headers:{"content-type":"text/html; charset=utf-8","content-security-policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"}}));
   return new Response(null,{status:303,headers:{location:"https://corvuslabs.hu/signed-out","cache-control":"no-store"}});
 }
 if(p.startsWith("/auth/corvus/"))return routeCorvus(req,env);
 if(central&&["/","/login","/login/","/family-login","/family-login.html","/game","/game.html","/index.html"].includes(p)&&["GET","HEAD"].includes(req.method)){
   const u=await activeUser(req,env);
   if(!u)return new Response(null,{status:303,headers:{location:"/auth/corvus/start","cache-control":"no-store"}});
   if(["/login","/login/","/family-login","/family-login.html"].includes(p))return new Response(null,{status:303,headers:{location:"/","cache-control":"no-store"}});
   return secured(await env.ASSETS.fetch(req));
 }
 if(p==="/login"&&["GET","HEAD"].includes(req.method)){
   const r=await env.ASSETS.fetch(new Request(new URL("/family-login.html",url),req));return secured(r);
 }
 if(p.startsWith("/api/")){
   if(!["GET","POST","PUT"].includes(req.method))return fail("method",405);
   if(req.method!=="GET"&&req.headers.get("origin")!==url.origin)return fail("origin",403);
   if(central&&["/api/owner-setup","/api/login","/api/enroll","/api/invites"].includes(p))return fail("not_found",404);
   if(central&&p==="/api/logout"&&req.method==="POST"){
     if(!hasCorvusCookie(req,env))return fail("auth",401);let b;try{b=await body(req,4096);}catch{return fail("invalid");}return corvusLogout(req,env,b);}
   if(p==="/api/owner-setup"){
     if(await db.prepare("SELECT 1 FROM users WHERE role='owner'").bind().first())return fail("not_found",404);
     if(!await ownerAccess(req,env))return fail("forbidden",403);
     if(req.method==="GET")return out({allowed:true});
     if(req.method!=="POST")return fail("method",405);
     let b;try{b=await body(req,4096);}catch{return fail("invalid");}
     const username=nameOf(b.username);if(!username||!validPassword(b.password))return fail("invalid");
     if(!await limit(db,"owner-setup",10))return fail("rate",429);
     const id=crypto.randomUUID(),salt=random(),pw=await derive(b.password,salt,env.FAMILY_PEPPER);
     try{await db.prepare("INSERT INTO users(id,username,salt,password_hash,role,created_at) VALUES(?,?,?,?,'owner',?)").bind(id,username,salt,pw,now()).run();}catch{return fail("exists",409);}
     return session(db,{id,username,role:"owner"});
   }
   if(p==="/api/login"||p==="/api/enroll"){
     if(req.method!=="POST")return fail("method",405);
     let b;try{b=await body(req,4096);}catch{return fail("invalid");}
     const username=nameOf(b.username);if(!username||!validPassword(b.password))return fail("invalid");
     const ip=req.headers.get("CF-Connecting-IP")||"local";
     const [a,c]=await Promise.all([limit(db,"ip:"+ip,30),limit(db,"user:"+username,10)]);
     if(!a||!c)return fail("rate",429);
     if(p==="/api/login"){
       const u=await db.prepare("SELECT * FROM users WHERE username=? AND disabled=0").bind(username).first();
       const computed=await derive(b.password,u?.salt||"invalid-user-salt",env.FAMILY_PEPPER);
       if(!u||u.password_hash===CORVUS_ONLY_PASSWORD||!equal(computed,u.password_hash))return fail("credentials",401);
       return session(db,u);
     }
     if(typeof b.code!=="string"||!/^[a-f0-9]{64}$/.test(b.code))return fail("invite",403);
     const ch=await hash(b.code), invite=await db.prepare("SELECT * FROM invites WHERE code_hash=? AND username=? AND used_by IS NULL AND expires>?").bind(ch,username,now()).first();
     if(!invite)return fail("invite",403);
     const id=crypto.randomUUID(),salt=random(),pw=await derive(b.password,salt,env.FAMILY_PEPPER);
     try{
       const result=await db.batch([
         db.prepare("INSERT INTO users (id,username,salt,password_hash,role,created_at) SELECT ?,username,?,?,role,? FROM invites WHERE code_hash=? AND username=? AND used_by IS NULL AND expires>?").bind(id,salt,pw,now(),ch,username,now()),
         db.prepare("UPDATE invites SET used_by=? WHERE code_hash=? AND EXISTS(SELECT 1 FROM users WHERE id=?)").bind(id,ch,id)
       ]);
       if(result[0].meta.changes!==1)return fail("invite",403);
     }catch{return fail("invite",403);}
     return session(db,{id,username,role:invite.role});
   }
   const u=await activeUser(req,env);if(!u)return fail("auth",401);
   if(p==="/api/me"&&req.method==="GET")return out(u);
   if(p==="/api/logout"&&req.method==="POST"){
      let b;try{b=await body(req,4096);}catch{return fail("invalid");}if(b.account!==u.id)return fail("account_changed",409);
      await db.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await hash(tokenOf(req))).run();return out({ok:true},200,{"set-cookie":cookie("",0)});
   }
   if(p==="/api/progress"&&req.method==="GET"){
      const row=await db.prepare("SELECT revision,data FROM progress WHERE user_id=?").bind(u.id).first();
      return out({account:u.id,revision:row?.revision||0,data:row?JSON.parse(row.data):{}});
   }
   if(p==="/api/progress"&&req.method==="PUT"){
      let b;try{b=await body(req);}catch{return fail("invalid");}
      if(b.account!==u.id)return fail("account_changed",409);
      if(!Number.isSafeInteger(b.revision)||b.revision<0||!validProgress(b.data))return fail("invalid");
      const data=JSON.stringify(b.data);
      const q=await db.prepare("INSERT INTO progress(user_id,revision,data,updated_at) SELECT ?,1,?,? WHERE ?=0 OR EXISTS(SELECT 1 FROM progress WHERE user_id=? AND revision=?) ON CONFLICT(user_id) DO UPDATE SET revision=progress.revision+1,data=excluded.data,updated_at=excluded.updated_at WHERE progress.revision=? RETURNING revision").bind(u.id,data,now(),b.revision,u.id,b.revision,b.revision).first();
      if(!q)return fail("conflict",409);return out({account:u.id,revision:q.revision});
   }
   if(p==="/api/members"&&req.method==="GET"){
     if(u.role!=="owner")return fail("forbidden",403);
     const result=await db.prepare("SELECT id,username,disabled FROM users WHERE role='member' ORDER BY username").bind().all();
     return out({members:result.results});
   }
   if(p==="/api/members"&&req.method==="POST"){
     if(u.role!=="owner")return fail("forbidden",403);
     let b;try{b=await body(req,4096);}catch{return fail("invalid");}
     if(b.account!==u.id||typeof b.id!=="string"||typeof b.disabled!=="boolean")return fail("invalid");
     const updates=[
       db.prepare("UPDATE users SET disabled=? WHERE id=? AND role='member'").bind(b.disabled?1:0,b.id),
       db.prepare("DELETE FROM sessions WHERE user_id=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND role='member' AND disabled=1)").bind(b.id,b.id)
     ];
     if(enabled(env)&&b.disabled)updates.push(db.prepare("DELETE FROM corvus_sso_sessions WHERE corvus_user_id IN (SELECT m.corvus_user_id FROM corvus_identity_map m JOIN users u ON u.id=m.user_id WHERE u.id=? AND u.role='member' AND u.disabled=1)").bind(b.id));
     const result=await db.batch(updates);if(result[0].meta.changes!==1)return fail("not_found",404);return out({ok:true});
   }
   if(p==="/api/invites"&&req.method==="POST"){
     if(u.role!=="owner")return fail("forbidden",403);
     let b;try{b=await body(req,4096);}catch{return fail("invalid");}
     if(b.account!==u.id)return fail("account_changed",409);
     const username=nameOf(b.username);if(!username)return fail("invalid");
     if(await db.prepare("SELECT 1 FROM users WHERE username=?").bind(username).first())return fail("exists",409);
     const code=random();
     await db.batch([db.prepare("DELETE FROM invites WHERE username=? AND role='member' AND used_by IS NULL").bind(username),db.prepare("INSERT INTO invites(code_hash,username,role,expires) VALUES(?,?,'member',?)").bind(await hash(code),username,now()+86400*7)]);
     return out({username,code,expires:now()+86400*7});
   }
   return fail("not_found",404);
 }
 if(!["GET","HEAD"].includes(req.method))return fail("method",405);
 const u=await activeUser(req,env);
 if(!u){if(p==="/"||p==="/game"||p==="/game.html"||p==="/index.html")return new Response(null,{status:302,headers:{location:"/login","cache-control":"no-store"}});return fail("auth",401);}
 return secured(await env.ASSETS.fetch(req));
}
function secured(r){
 const h=new Headers(r.headers);h.set("cache-control","private, no-store");h.set("x-content-type-options","nosniff");h.set("referrer-policy","no-referrer");return new Response(r.body,{status:r.status,statusText:r.statusText,headers:h});
}
export default {async fetch(req,env){try{return await route(req,env);}catch{return fail("unavailable",503);}}};
