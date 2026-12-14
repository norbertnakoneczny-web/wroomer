import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const hook = `
const scenario=process.env.MOCK_PLACPRO;
const xml='<wroomer><komis><id>demo</id><nazwa>Demo</nazwa></komis><ogloszenie><id>1</id><marka>Fiat</marka><model>Panda</model><cena>20000</cena><zdjecia><zdjecie>https://img.example/1.jpg</zdjecie></zdjecia></ogloszenie></wroomer>';
let placpro=0,read=0,write=0;
const network=()=>new TypeError('fetch failed at fixture-secret',{cause:{code:'ECONNRESET'}});
globalThis.fetch=async (url,opts)=>{
  if(url.startsWith('https://feed.example/')){
    placpro++;
    if(scenario==='bad-feed'||(scenario==='retry'&&placpro===1))throw network();
    return new Response(xml);
  }
  if(opts.method==='POST'||opts.method==='PATCH'){
    write++;
    if(scenario==='bad-write')throw network();
    return new Response(null,{status:201});
  }
  read++;
  if(scenario==='billing')return new Response('fixture-secret',{status:402});
  if(scenario==='retry'&&read===1)return new Response('Busy',{status:503});
  return new Response('[]');
};
process.on('exit',()=>console.error(JSON.stringify({placpro,read,write})));
`;
function run(scenario,dry=true){
  const child=spawnSync(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(hook),new URL('./import-placpro.mjs',import.meta.url).pathname,...(dry?['--dry']:[])],{
    env:{...process.env,MOCK_PLACPRO:scenario,SUPABASE_SERVICE_ROLE_KEY:'fixture-key',PLACPRO_FEEDS:JSON.stringify([{url:'https://feed.example/fixture-secret?token=fixture-secret',user_id:'00112233-4455-6677-8899-aabbccddeeff'}])},encoding:'utf8',timeout:8000});
  assert.ifError(child.error);
  assert.doesNotMatch(child.stdout,/fixture-secret|fixture-key/);
  const counters=JSON.parse(child.stderr.trim().split('\n').at(-1));
  return {status:child.status,body:JSON.parse(child.stdout),...counters};
}
test('dry run: XML and read recover separately; no DB writes',()=>{
  const {status,body,placpro,read,write}=run('retry');
  assert.equal(status,0);
  assert.equal(body.tryb,'podglad');
  assert.equal(body.wyniki[0].w_pliku,1);
  assert.equal(body.wyniki[0].dodane,1);
  assert.deepEqual([placpro,read,write],[2,2,0]);
});
test('persistent feed failure names the stage and does not touch DB',()=>{
  const {status,body,placpro,read,write}=run('bad-feed');
  assert.equal(status,1);
  assert.match(body.wyniki[0].blad,/PlacPro.*ECONNRESET.*3\/3/);
  assert.deepEqual([placpro,read,write],[3,0,0]);
});
test('HTTP 402 is reported and never retried',()=>{
  const {status,body,placpro,read,write}=run('billing');
  assert.equal(status,1);
  assert.match(body.wyniki[0].blad,/Supabase.*HTTP 402/);
  assert.deepEqual([placpro,read,write],[1,1,0]);
});
test('failed write is not replayed',()=>{
  const {status,body,placpro,read,write}=run('bad-write',false);
  assert.equal(status,1);
  assert.match(body.wyniki[0].blad,/Supabase.*dodawanie.*ECONNRESET/);
  assert.deepEqual([placpro,read,write],[1,1,1]);
});
test('healthy import still inserts',()=>{
  const {status,body,placpro,read,write}=run('healthy',false);
  assert.equal(status,0);
  assert.equal(body.wyniki[0].dodane,1);
  assert.deepEqual([placpro,read,write],[1,1,1]);
});
