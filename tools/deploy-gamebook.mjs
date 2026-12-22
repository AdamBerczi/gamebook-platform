// Production deploy guard: upload -> inspect exact candidate -> promote.
// No secret values are read or passed to this script. A failed check never deploys.
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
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
}
function wrangler(args) {
  const cmd = process.platform==='win32'?'npx.cmd':'npx';
  const result = spawnSync(cmd,['--yes','wrangler@4.177.0',...args],{encoding:'utf8',shell:process.platform==='win32',maxBuffer:16*1024*1024});
  if (result.status!==0) throw Error('Wrangler command failed: '+args.slice(0,2).join(' ')+'\n'+(result.stderr||result.stdout||result.error?.message||'').slice(-4000));
  return result.stdout;
}
function verify(id) {
  if (!uuid.test(id)) throw Error('Invalid candidate version ID');
  const data = JSON.parse(wrangler(['versions','view',id,'--name',worker,'--json']));
  if (data.id!==id) throw Error('Version metadata ID mismatch');
  validate(data.resources?.bindings);
  console.log('Verified exact version '+id+': four secret bindings, production D1, and ASSETS');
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
    console.log('Deployment guard self-test passed'); 
  } else if (process.argv[2]==='--check-version') {
    verify(process.argv[3]||'');
  } else if (process.argv.length===2) {
    const art=spawnSync(process.execPath,['tools/d2r/check_art.cjs'],{encoding:'utf8'});
    if (art.status!==0) throw Error('HUD art contract failed; refusing production upload\n'+(art.stderr||art.stdout||''));
    console.log(art.stdout.trim());
    const baseline=active();
    verify(baseline);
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
