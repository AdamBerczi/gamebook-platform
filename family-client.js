// The adapter never exposes pre-account browser saves to family members.
(() => {
 const raw=window.localStorage, keys=new Set(["hk_saves","hk_completed","hk_achievements","hk_mark_visited","hk_party_pace"]);
 let me=null,revision=0,data={},pending=false,sending=false,blocked=false,standalone=false,ready=false,version=0,request=null;
 const tabId=crypto.randomUUID();
 const channel=typeof BroadcastChannel==="function"?new BroadcastChannel("hk-family-session"):null;
 const journal=()=> "hk_family_pending:"+me.id+":"+tabId;
 const journals=()=>{const result=[];for(let i=0;i<raw.length;i++){const k=raw.key(i);if(k?.startsWith("hk_family_pending:"+me.id+":")||k?.startsWith("hk_family_recovery:"+me.id+":")){try{const p=JSON.parse(raw.getItem(k));if(p?.data)result.push({key:k,...p});}catch{}}}return result.sort((a,b)=>(b.at||0)-(a.at||0));};
 const api=async(path,opt={})=>fetch(path,{cache:"no-store",credentials:"same-origin",...opt});
 const call=async(path,method,payload)=>api(path,{method,headers:{"content-type":"application/json"},body:JSON.stringify(payload)});
 function notice(message,error=false){
   const el=document.querySelector("#family-status");if(el){el.textContent=message;el.style.color=error?"#efb49c":"";}
   const toast=document.querySelector("#family-sync-toast");if(toast){toast.hidden=!error;toast.textContent=error?message:"";}
 }
 function persist(){try{raw.setItem(journal(),JSON.stringify({revision,data,at:Date.now()}));}catch{notice("Helyi tartalék nem elérhető. Ne zárd be a lapot!",true);}}
 function exportProgress(){const blob=new Blob([JSON.stringify({revision,data},null,2)],{type:"application/json"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="harcos-kepzelet-mentes.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
 async function flush(){
   if(!me||blocked||!pending)return;
   if(sending)return request;
   sending=true;
   const sendVersion=version,snapshot=JSON.parse(JSON.stringify(data));
   request=(async()=>{
     try{
       const r=await call("/api/progress","PUT",{account:me.id,revision,data:snapshot});
       if(r.status===409||r.status===401){blocked=true;notice("Szinkronütközés vagy lejárt belépés. A helyi mentés megmaradt. Térj vissza a menübe a helyreállításhoz.",true);return;}
       if(!r.ok)throw Error("network");
       const j=await r.json();if(j.account!==me.id)throw Error("mismatch");revision=j.revision;
       if(sendVersion===version){pending=false;try{raw.removeItem(journal());}catch{}notice("Felhőbe mentve");}
       else persist();
     }catch{notice("Helyi mentés – a felhő még nem elérhető. A menüben újrapróbálható.",true);}
     finally{sending=false;request=null;}
     if(!blocked&&pending&&sendVersion!==version)flush();
   })();
   return request;
 }
 function queue(){pending=true;version++;persist();notice("Mentés a felhőbe…");void flush();}
 function jsonValue(k,v){if(k==="hk_saves"||k==="hk_completed"||k==="hk_achievements")return JSON.parse(v);return String(v);}
 const store={
   getItem(k){if(standalone)return raw.getItem(k);if(!ready||!me)return null;if(k==="hk_saves_backup")return raw.getItem("hk_family_backup:"+me.id);if(!keys.has(k)||!(k in data))return null;return typeof data[k]==="string"?data[k]:JSON.stringify(data[k]);},
   setItem(k,v){if(standalone)return raw.setItem(k,v);if(!ready||!me)throw Error("Not signed in");if(k==="hk_saves_backup"){raw.setItem("hk_family_backup:"+me.id,v);return;}if(!keys.has(k))return;data[k]=jsonValue(k,v);queue();}
 };
 window.familyStorage=store;
 window.familyCloud={get active(){return !!me;},get account(){return me?me.id:null;},flush};
 function panel(){
   const header=document.querySelector(".menu-header");if(!header)return;
   const bar=document.createElement("div");bar.style.cssText="display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:8px;margin:12px 0;color:#d9bd8f;font-size:14px";
   const user=document.createElement("span");user.textContent=me.username;bar.append(user);
   const status=document.createElement("span");status.id="family-status";status.setAttribute("role","status");bar.append(status);
   function button(label,fn){const b=document.createElement("button");b.type="button";b.className="btn-secondary";b.textContent=label;b.onclick=fn;bar.append(b);return b;}
   button("Szinkronizálás",async()=>{if(blocked){notice("Az ütköző mentést exportálhatod; az elmentett felhőadat megnyitása nem írja felül automatikusan.",true);return;}if(pending)await flush();else {const recovery=journals().find(j=>j.key.startsWith("hk_family_pending:"+me.id+":")&&j.revision===revision);if(recovery&&confirm("Van egy még nem szinkronizált helyi mentés ugyanebből a felhőverzióból. Feltöltöd?")){data=recovery.data;queue();window.refreshBookActions?.();}else location.reload();}});
   button("Mentés exportálása",exportProgress);
   button("Helyi tartalékok",()=>{const list=journals();if(!list.length){notice("Nincs függő helyi mentés.");return;}const blob=new Blob([JSON.stringify(list.map(({revision,data,at})=>({revision,data,at})),null,2)],{type:"application/json"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="harcos-kepzelet-tartalekok.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);});
   button("Felhő verzió betöltése",()=>{if(!pending){location.reload();return;}if(!confirm("A függő helyi mentés külön tartalékként megmarad. A játék a felhőben lévő változattal indul újra. Folytatod?"))return;try{raw.setItem("hk_family_recovery:"+me.id+":"+Date.now(),JSON.stringify({revision,data}));raw.removeItem(journal());pending=false;location.reload();}catch{notice("A tartalék nem menthető. Exportáld a mentést.",true);}});
   if(me.role==="owner"){
     button("Családtag meghívása",async()=>{const username=prompt("Új felhasználónév (3–32 kisbetű, szám, pont, kötőjel):");if(!username)return;try{const r=await call("/api/invites","POST",{account:me.id,username:username.toLowerCase()});if(!r.ok)throw Error();const j=await r.json();const box=document.createElement("textarea");box.readOnly=true;box.value=j.code;box.setAttribute("aria-label","Meghívókód");box.style.cssText="width:100%;font:14px monospace";bar.append(box);box.select();notice("Meghívókód: add át a családtagnak. 7 napig érvényes.");}catch{notice("A meghívás nem sikerült.",true);}});
     button("Családtagok",async()=>{try{const r=await api("/api/members");if(!r.ok)throw Error();const j=await r.json();let wrap=bar.querySelector("#family-member-list");if(wrap){wrap.remove();return;}wrap=document.createElement("div");wrap.id="family-member-list";wrap.style.cssText="flex-basis:100%;display:flex;flex-wrap:wrap;justify-content:center;gap:8px";for(const member of j.members){const b=document.createElement("button");b.type="button";b.className="btn-secondary";b.textContent=member.username+(member.disabled?" – feloldás":" – letiltás");b.onclick=async()=>{if(!confirm("Megváltoztatod a hozzáférést? A mentések megmaradnak."))return;const r=await call("/api/members","POST",{account:me.id,id:member.id,disabled:!member.disabled});if(r.ok){member.disabled=!member.disabled;b.textContent=member.username+(member.disabled?" – feloldás":" – letiltás");}else notice("Nem sikerült.",true);};wrap.append(b);}if(!j.members.length)wrap.textContent="Még nincs családtag.";bar.append(wrap);}catch{notice("A családtagok nem tölthetők be.",true);}});
     let legacy=null;try{const saves=JSON.parse(raw.getItem("hk_saves")||"[]"), completed=JSON.parse(raw.getItem("hk_completed")||"[]");if(saves.length||completed.length)legacy={hk_saves:saves,hk_completed:completed};}catch{}
     if(legacy&&!data.hk_saves?.length&&!data.hk_completed?.length&&!pending&&!blocked)button("Régi böngészős mentések importálása",()=>{if(data.hk_saves?.length||data.hk_completed?.length||pending)return;if(!confirm("A régi böngészős mentések a tulajdonos fiókjába kerülnek. Az eredetiek megmaradnak. Folytatod?"))return;Object.assign(data,legacy);queue();window.refreshBookActions?.();});
   }
   // Feature discovery is confined to this app origin. No automatic linking or navigation.
   api("/auth/corvus/status").then(async r=>{if(!r.ok)return;const s=await r.json();if(s.available!==true||s.legacy!==true)return;
     button("Corvus fiók összekapcsolása",async()=>{
       if(pending&&!blocked)await flush();
       if(pending||blocked){notice("A mentés még függőben van. Szinkronizáld vagy exportáld a tartalékot az összekapcsolás előtt.",true);return;}
       location.href="/auth/corvus/link";
     });
   }).catch(()=>{});
   button("Kijelentkezés",async()=>{
     if(pending&&!blocked)await flush();
     if(pending&&!confirm("A mentés még nincs a felhőben. A helyi tartalék megmarad. Kijelentkezel?"))return;
     try{const r=await call("/api/logout","POST",{account:me.id});if(!r.ok&&r.status!==401)throw Error();const j=r.ok?await r.json():{};const globalUnconfirmed=location.origin==="https://gamebook.corvuslabs.hu"&&j.global_logout!=="confirmed";channel?.postMessage({kind:"logout",account:me.id,globalUnconfirmed});location.replace(signOutDestination(globalUnconfirmed));}catch{notice("A kijelentkezés nem sikerült.",true);}
   });
   header.after(bar);
   const toast=document.createElement("div");toast.id="family-sync-toast";toast.hidden=true;toast.style.cssText="position:fixed;z-index:500;top:8px;right:8px;max-width:min(280px,80vw);padding:10px;background:#1a110e;border:1px solid #9a603d;color:#e9cfb3;font-size:13px;pointer-events:none";document.body.append(toast);
 }
 window.initFamily=async()=>{
   try{
     const r=await api("/api/me");
     if(r.status===404&&["localhost","127.0.0.1"].includes(location.hostname)){standalone=true;ready=true;return true;}
     if(!r.ok){location.replace("/login");return false;}
     me=await r.json();
     const q=await api("/api/progress");if(!q.ok)throw Error("progress");const result=await q.json();
     if(result.account!==me.id)throw Error("account");revision=result.revision;data=result.data;ready=true;
     const remaining=journals();
     if(remaining.length) notice("Korábbi helyi tartalék elérhető.");
     channel?.addEventListener("message",e=>{if(e.data?.kind==="logout"&&e.data.account===me.id){if(pending)persist();blocked=true;pending=false;location.replace(signOutDestination(e.data.globalUnconfirmed===true));}});
     panel();if(blocked)notice("Ütköző helyi mentés. Exportáld; a felhőben tárolt változat nem módosult.",true);else if(pending)void flush();else notice(remaining.length?"Felhő csatlakoztatva · helyi tartalék elérhető":"Felhő csatlakoztatva");
     addEventListener("online",()=>{if(pending&&!blocked)void flush();});
     addEventListener("beforeunload",e=>{if(pending){e.preventDefault();e.returnValue="";}});
     return true;
   }catch{document.body.textContent="A felhőmentések nem tölthetők be. Frissítsd az oldalt. A helyi mentések változatlanok.";return false;}
 };
})();


function signOutDestination(unconfirmed){
  if(location.origin!=="https://gamebook.corvuslabs.hu")return "/login";
  return unconfirmed ? "/signed-out?global=unconfirmed" : "https://corvuslabs.hu/signed-out";
}
