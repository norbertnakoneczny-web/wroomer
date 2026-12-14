// WROOMER.PL / automatyczny import ogłoszeń komisów z plików XML PlacPro.
// Uruchamia go harmonogram Vercel (Authorization: Bearer CRON_SECRET) albo administrator (token Supabase).
// ?dry=1 – tylko raport, bez zmian w bazie.
//
// Zmienne środowiskowe (Vercel → Settings → Environment Variables):
//   SUPABASE_SERVICE_ROLE_KEY – tajny klucz Supabase (zapis ogłoszeń),
//   CRON_SECRET               – dowolny długi losowy ciąg (zabezpiecza uruchomienie),
//   PLACPRO_FEEDS             – JSON: [{"url":"https://…xml","user_id":"<uuid konta>","wojewodztwo":"śląskie"}]
import {parseFeed,toRow,changedFields,komisMarker} from './_placpro.js';

const SUPABASE_URL='https://bdpydgsfowtuvjnkyeeg.supabase.co';
const PUBLISHABLE_KEY='sb_publishable_S1qH_mBZaX7-bzmfJ0IVGA_6hxGbJWd';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Bezpiecznik: jeśli w pliku nagle jest dużo mniej aut niż na stronie, nie zdejmujemy ogłoszeń.
const MIN_SHARE=0.5;

// Ponawiamy wyłącznie odczyty. Po utracie odpowiedzi zapis mógł już się wykonać.
const RETRY_HTTP=new Set([408,429,500,502,503,504]);
const RETRY_NET=new Set(['ECONNRESET','ECONNREFUSED','ETIMEDOUT','EAI_AGAIN','ENETUNREACH','EHOSTUNREACH','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT','UND_ERR_SOCKET']);
function errorCode(error){
  if(error?.name==='TimeoutError'||error?.name==='AbortError')return 'TIMEOUT';
  const code=error?.cause?.code??error?.code;
  return typeof code==='string'&&/^[A-Z_0-9]{2,45}$/.test(code)?code:'BŁĄD_SIECI';
}
function feedHost(url){
  try{return new URL(url).hostname;}catch{return '(nieprawidłowy adres)';}
}
async function request(url,options,stage,{read=false,timeout=10000}={}){
  const max=read?3:1;
  for(let attempt=1;attempt<=max;attempt++){
    let response,body,retry=false,error;
    try{
      response=await fetch(url,{...options,signal:AbortSignal.timeout(timeout)});
      body=await response.text();
    }catch(cause){
      const code=errorCode(cause);
      retry=code==='TIMEOUT'||RETRY_NET.has(code)||code==='BŁĄD_SIECI';
      error=new Error(stage+': '+code+' (próba '+attempt+'/'+max+')');
    }
    if(!error&&response.ok)return body;
    if(!error){
      retry=RETRY_HTTP.has(response.status);
      error=new Error(stage+': HTTP '+response.status+' (próba '+attempt+'/'+max+')');
    }
    if(!read||!retry||attempt===max)throw error;
    await new Promise(resolve=>setTimeout(resolve,attempt*400));
  }
}

async function authorized(req){
  const token=(req.headers.authorization||'').match(/^Bearer (.+)$/i)?.[1];
  if(!token)return false;
  if(process.env.CRON_SECRET&&token===process.env.CRON_SECRET)return true;
  const r=await fetch(SUPABASE_URL+'/rest/v1/rpc/is_wroomer_admin',{method:'POST',headers:{apikey:PUBLISHABLE_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'});
  return r.ok&&(await r.json())===true;
}

function db(key){
  const headers={apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};
  return async(path,opt={})=>{
    const method=opt.method||'GET';
    const stage=method==='GET'?'Supabase: odczyt ogłoszeń':method==='POST'?'Supabase: dodawanie ogłoszeń':'Supabase: aktualizacja ogłoszeń';
    const text=await request(SUPABASE_URL+'/rest/v1/'+path,{...opt,headers:{...headers,...(opt.headers||{})}},stage,{read:method==='GET'});
    return text?JSON.parse(text):null;
  };
}

async function importFeed(cfg,q,dry){
  const report={url:feedHost(cfg?.url),dodane:0,zaktualizowane:0,bez_zmian:0,zdjete:0,przywrocone:0,uwagi:[]};
  if(!/^https:\/\//i.test(cfg.url||''))throw new Error('Nieprawidłowy adres pliku');
  if(!UUID.test(cfg.user_id||''))throw new Error('Brak poprawnego user_id dla pliku');
  const xml=await request(cfg.url,{headers:{'User-Agent':'WROOMER.PL import'}},'PlacPro: pobieranie XML',{read:true,timeout:6500});
  const {komis,ads}=parseFeed(xml);
  report.komis=komis.nazwa;report.w_pliku=ads.length;
  const valid=ads.filter(a=>{
    const ok=a.id&&a.marka&&a.model&&a.cena>0&&a.zdjecia.length&&(!a.kategoria||a.kategoria==='osobowe');
    if(!ok)report.uwagi.push('Pominięto '+(a.tytul||a.id||'ogłoszenie bez id')+' (brak danych lub inna kategoria)');
    return ok;
  });
  const rows=valid.map(a=>toRow(a,komis,cfg));
  const marker=komisMarker(komis.id);
  const existing=await q('ogloszenia?select=id,slug,is_banned,'+['title','marka','brand','model','price','cena','location','lokalizacja','miasto','description','opis','images','zdjecia','image_url','user_id','owner_email','phone','telefon','year','rocznik','mileage','przebieg','fuel','paliwo','gear','skrzynia','body','color','capacity','power','lat','lng','latitude','longitude','status'].join(',')+'&slug=like.*-'+marker+'-*&limit=2000');
  const bySlug=new Map(existing.map(e=>[e.slug,e]));
  const inFeed=new Set(rows.map(r=>r.slug));
  const toInsert=[],toPatch=[];
  for(const row of rows){
    const old=bySlug.get(row.slug);
    if(!old){toInsert.push(row);continue;}
    const diff=changedFields(row,old);
    if(!Object.keys(diff).length){report.bez_zmian++;continue;}
    if(diff.status&&old.status!=='active')report.przywrocone++;else report.zaktualizowane++;
    toPatch.push([old.id,diff]);
  }
  const activeOld=existing.filter(e=>e.status==='active'&&!inFeed.has(e.slug));
  const activeCount=existing.filter(e=>e.status==='active').length;
  let removeIds=activeOld.map(e=>e.id);
  if(!valid.length||(activeCount>=4&&rows.length<activeCount*MIN_SHARE)){
    report.uwagi.push('Bezpiecznik: w pliku jest '+rows.length+' aut, na stronie '+activeCount+'. Nie zdejmuję ogłoszeń.');
    removeIds=[];
  }
  report.dodane=toInsert.length;report.zdjete=removeIds.length;
  if(dry){report.podglad=toInsert.slice(0,3).map(r=>({slug:r.slug,title:r.title,price:r.price,zdjecia:r.images.length}));return report;}
  if(toInsert.length)await q('ogloszenia',{method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify(toInsert)});
  for(const [id,diff] of toPatch)await q('ogloszenia?id=eq.'+id,{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify(diff)});
  if(removeIds.length)await q('ogloszenia?id=in.('+removeIds.join(',')+')',{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({status:'inactive'})});
  return report;
}

export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  if(req.method!=='GET'&&req.method!=='POST')return res.status(405).json({error:'Niedozwolona metoda'});
  try{
    if(!(await authorized(req)))return res.status(401).json({error:'Brak uprawnień'});
    const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
    if(!key)return res.status(503).json({error:'Brak SUPABASE_SERVICE_ROLE_KEY w ustawieniach Vercel'});
    let feeds;
    try{feeds=JSON.parse(process.env.PLACPRO_FEEDS||'[]');}catch{return res.status(503).json({error:'PLACPRO_FEEDS nie jest poprawnym JSON'});}
    if(!Array.isArray(feeds)||!feeds.length)return res.status(200).json({wyniki:[],uwaga:'Brak plików do importu (PLACPRO_FEEDS)'});
    const dry=req.query?.dry==='1';
    const q=db(key);
    const wyniki=[];
    for(const cfg of feeds){
      try{wyniki.push(await importFeed(cfg,q,dry));}
      catch(e){wyniki.push({url:feedHost(cfg?.url),blad:e.message});}
    }
    return res.status(200).json({tryb:dry?'podglad':'import',czas:new Date().toISOString(),wyniki});
  }catch(e){
    return res.status(500).json({error:e.message});
  }
}
