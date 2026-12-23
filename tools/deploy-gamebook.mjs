// Production deploy guard: upload -> inspect exact candidate -> promote.
// No secret values are read or passed to this script. A failed check never deploys.
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const worker = 'gamebook-platform';
const required = ['ACCESS_AUD','ACCESS_TEAM','FAMILY_PEPPER','OWNER_EMAIL'];
const database = '939f10b0-798f-4ae1-be7c-273ebc62ccc8';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function validate(bindings) {
  if (!Array.isArray(bindings)) throw Error('Version binding metadata unavailable');
  for (const name of required) {
    if (!bindings.some(b=>b.name===name && b.type==='secret_text'))
      throw Error('Refusing deployment: missing secret '+name);
  }
  if (!bindings.some(b=>b.name==='FAMILY_DB' && b.type==='d1' && (b.database_id||b.id)===database))
    throw Error('Refusing deployment: production D1 binding differs');
  if (!bindings.some(b=>b.name==='ASSETS' && b.type==='assets'))
    throw Error('Refusing deployment: missing ASSETS binding');
  // Transitional releases contain flag 0; old baseline may have no flag at all.
  // Never promote an enabled candidate unless the exact broker and app secret are present.
  const cv=bindings.filter(b=>b.name==='CORVUS_ENABLED');
  if (cv.length>1 || (cv.length===1 && (cv[0].type!=='plain_text' || !['0','1'].includes(cv[0].text)))) throw Error('Refusing deployment: invalid Corvus flag');
  if (cv[0]?.text==='1') {
    for(const [name,value] of [['CORVUS_APP_ORIGIN','https://gamebook.corvuslabs.hu'],['CORVUS_AUTH_ORIGIN','https://auth.corvuslabs.hu']])
      if(!bindings.some(b=>b.name===name && b.type==='plain_text' && b.text===value)) throw Error('Refusing deployment: wrong Corvus origin');
    if(!bindings.some(b=>b.name==='AUTH_APP_SECRET' && b.type==='secret_text')) throw Error('Refusing deployment: missing Corvus app secret');
    if(!bindings.some(b=>b.name==='AUTH' && b.type==='service' && (b.service||b.service_name)==='corvus-auth-prod')) throw Error('Refusing deployment: wrong Corvus broker binding');
  }
}
// Compare only schema metadata against the reviewed additive migration (no row data).
const normalizeDDL=s=>String(s??'').toLowerCase().replace(/if\s+not\s+exists/gi,'').replace(/[\s;"]+/g,'');
function expectedSchema(){
  const ddl=readFileSync(new URL('../migrations/0002_corvus_link.sql',import.meta.url),'utf8').replace(/^--.*$/gm,'');
  const required=new Map();
  for(const sql of ddl.split(';').map(s=>s.trim()).filter(Boolean)){
    const m=sql.match(/^CREATE\s+(TABLE|INDEX)\s+IF\s+NOT\s+EXISTS\s+([a-z0-9_]+)/i);
    if(!m)throw Error('Unexpected Corvus migration DDL');
    required.set(m[2],{type:m[1].toLowerCase(),sql:normalizeDDL(sql)});
  }
  if(required.size!==7)throw Error('Unexpected Corvus migration schema size');
  return required;
}
function validateSchema(rows){
  if(!Array.isArray(rows))throw Error('Refusing deployment: Corvus schema metadata unavailable');
  for(const [name,expected] of expectedSchema()){
    const matches=rows.filter(r=>r.name===name);
    if(matches.length!==1||matches[0].type!==expected.type||normalizeDDL(matches[0].sql)!==expected.sql)
      throw Error('Refusing deployment: missing or mismatched Corvus schema '+name);
  }
}
function verifySchema(){
  const names=[...expectedSchema().keys()].map(n=>"'"+n+"'").join(',');
  const q="SELECT name,type,sql FROM sqlite_master WHERE name IN ("+names+")";
  const queryArg=process.platform==='win32'?'"'+q+'"':q; // fixed reviewed SQL must remain one argument through cmd.exe
  const result=JSON.parse(wrangler(['d1','execute','gamebook-family-auth','--remote','--command',queryArg,'--json']));
  if(!Array.isArray(result)||result.length!==1||result[0].success!==true)throw Error('Refusing deployment: Corvus schema read failed');
  validateSchema(result[0].results);
}
function wrangler(args) {
  const cmd = process.platform==='win32'?'npx.cmd':'npx';
  const result = spawnSync(cmd,['--yes','wrangler@4.177.0',...args],{encoding:'utf8',shell:process.platform==='win32',maxBuffer:16*1024*1024});
  if (result.status!==0) throw Error('Wrangler command failed: '+args.slice(0,2).join(' ')+'\n'+(result.stderr||result.stdout||result.error?.message||'').slice(-4000));
  return result.stdout;
}
function verify(id,checkSchema=true) {
  if (!uuid.test(id)) throw Error('Invalid candidate version ID');
  const data = JSON.parse(wrangler(['versions','view',id,'--name',worker,'--json']));
  if (data.id!==id) throw Error('Version metadata ID mismatch');
  validate(data.resources?.bindings);
  if(checkSchema && data.resources.bindings.some(b=>b.name==='CORVUS_ENABLED'&&b.type==='plain_text'&&b.text==='1'))verifySchema();
  console.log('Verified exact version '+id+': four existing secret bindings, production D1 and ASSETS; Corvus checked when enabled');
}
function active() {
  const ds=JSON.parse(wrangler(['deployments','list','--name',worker,'--json']));
  const recent=ds.sort((a,b)=>Date.parse(b.created_on)-Date.parse(a.created_on))[0];
  const versions=recent?.versions;
  if (versions?.length!==1 || versions[0].percentage!==100) throw Error('Production is not at one 100% version');
  return versions[0].version_id;
}
try {
  if (process.argv[2]==='--self-test') {
    const good=[...required.map(name=>({name,type:'secret_text'})),{name:'FAMILY_DB',type:'d1',database_id:database},{name:'ASSETS',type:'assets'}];
    validate(good);
    for(const name of required) assert.throws(()=>validate(good.filter(b=>b.name!==name)),/missing secret/);
    assert.throws(()=>validate(good.filter(b=>b.name!=='ASSETS')),/ASSETS/);
    assert.throws(()=>validate(good.map(b=>b.name==='FAMILY_DB'?{...b,database_id:'wrong'}:b)),/D1/);
    const enabled=[...good,{name:'CORVUS_ENABLED',type:'plain_text',text:'1'},{name:'CORVUS_APP_ORIGIN',type:'plain_text',text:'https://gamebook.corvuslabs.hu'},{name:'CORVUS_AUTH_ORIGIN',type:'plain_text',text:'https://auth.corvuslabs.hu'},{name:'AUTH_APP_SECRET',type:'secret_text'},{name:'AUTH',type:'service',service:'corvus-auth-prod'}];
    validate([...good,{name:'CORVUS_ENABLED',type:'plain_text',text:'0'}]);validate(enabled);
    assert.throws(()=>validate(enabled.filter(b=>b.name!=='AUTH_APP_SECRET')),/app secret/);
    assert.throws(()=>validate(enabled.map(b=>b.name==='AUTH'?{...b,service:'corvus-auth-staging'}:b)),/broker binding/);
    assert.throws(()=>validate(enabled.filter(b=>b.name!=='CORVUS_APP_ORIGIN')),/Corvus origin/);
    assert.throws(()=>validate([...good,{name:'CORVUS_ENABLED',type:'plain_text',text:'true'}]),/invalid Corvus flag/);
    const {DatabaseSync}=await import('node:sqlite');
    const fixture=new DatabaseSync(':memory:');
    fixture.exec(readFileSync(new URL('../family-schema.sql',import.meta.url),'utf8'));
    fixture.exec(readFileSync(new URL('../migrations/0002_corvus_link.sql',import.meta.url),'utf8'));
    const metadata=fixture.prepare("SELECT name,type,sql FROM sqlite_master WHERE name LIKE 'corvus_%'").all();fixture.close();
    validateSchema(metadata);
    assert.throws(()=>validateSchema(metadata.filter(r=>r.name!=='corvus_identity_map')),/schema corvus_identity_map/);
    assert.throws(()=>validateSchema(metadata.map(r=>r.name==='corvus_identity_map'?{...r,sql:r.sql.replace(/unique/i,'')}:r)),/schema corvus_identity_map/);
    assert.throws(()=>validateSchema(null),/metadata unavailable/);
    console.log('Deployment guard self-test passed'); 
  } else if (process.argv[2]==='--check-version') {
    verify(process.argv[3]||'');
  } else if (process.argv.length===2) {
    const art=spawnSync(process.execPath,['tools/d2r/check_art.cjs'],{encoding:'utf8'});
    if (art.status!==0) throw Error('HUD art contract failed; refusing production upload\n'+(art.stderr||art.stdout||''));
    console.log(art.stdout.trim());
    const linkQA=spawnSync(process.execPath,['--experimental-sqlite','tools/qa/corvus-link.mjs'],{encoding:'utf8'});
    if (linkQA.status!==0) throw Error('Corvus linking tests failed; refusing production upload\n'+(linkQA.stderr||linkQA.stdout||''));
    console.log(linkQA.stdout.trim());
    const baseline=active();
    verify(baseline,false);
    const uploaded=wrangler(['versions','upload','--name',worker]);
    const id=uploaded.match(/Worker Version ID:\s*([0-9a-f-]+)/i)?.[1];
    if (!id || !uuid.test(id)) throw Error('Could not identify uploaded candidate; not deploying');
    verify(id);
    if(active()!==baseline) throw Error('Active release changed during verification; not deploying');
    console.log(wrangler(['versions','deploy',id+'@100%','--name',worker,'--yes']));
    if(active()!==id) throw Error('Production verification failed; inspect active deployment');
    console.log('Verified production: '+id+' at 100%');
  } else throw Error('Unknown deployment command');
} catch (e) { console.error(e.message); process.exitCode=1; }
