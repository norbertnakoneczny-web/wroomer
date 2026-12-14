const API='https://bdpydgsfowtuvjnkyeeg.supabase.co';
const KEY='sb_publishable_S1qH_mBZaX7-bzmfJ0IVGA_6hxGbJWd';
const BASE='https://www.wroomer.pl';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
const brands={bmw:'BMW',audi:'Audi',opel:'Opel',volvo:'Volvo',peugeot:'Peugeot',fiat:'Fiat',ford:'Ford',hyundai:'Hyundai',volkswagen:'Volkswagen','mercedes-benz':'Mercedes-Benz','mazda':'Mazda','skoda':'Škoda','toyota':'Toyota','renault':'Renault','seat':'SEAT','kia':'Kia','nissan':'Nissan','citroen':'Citroën','honda':'Honda','suzuki':'Suzuki','dacia':'Dacia'};
const cities={gorzyce:'Gorzyce',katowice:'Katowice',rybnik:'Rybnik','wodzislaw-slaski':'Wodzisław Śląski',raciborz:'Racibórz','jastrzebie-zdroj':'Jastrzębie-Zdrój',gliwice:'Gliwice',zory:'Żory'};
const cityIn={gorzyce:'Gorzycach',katowice:'Katowicach',rybnik:'Rybniku','wodzislaw-slaski':'Wodzisławiu Śląskim',raciborz:'Raciborzu','jastrzebie-zdroj':'Jastrzębiu-Zdroju',gliwice:'Gliwicach',zory:'Żorach'};
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l').toLowerCase().trim();
const featuredRybnik=new Set(['opel','volkswagen']);
const plPrice=new Intl.NumberFormat('pl-PL',{maximumFractionDigits:2});
function isRybnik(ad){
  const city=norm(ad.miasto||ad.location||ad.lokalizacja);
  return city==='rybnik'||city.startsWith('rybnik,')||city.startsWith('rybnik (')||
    /\b\d{2}-\d{3}\s+rybnik[.]?$/.test(city);
}
function offeredPrice(ad){
  const value=Number(ad.price??ad.cena);
  return Number.isFinite(value)&&value>0?value:Infinity;
}
const priceText=price=>plPrice.format(price)+' zł';
export default async function handler(req,res){
 if(req.method!=='GET')return res.status(405).end();
 const brand=String(req.query.brand||'').toLowerCase(),city=String(req.query.city||'').toLowerCase();
 if(!brands[brand]||(city&&!cities[city]))return res.status(404).send('Nie znaleziono kategorii');
 try{
  const data=[];
  for(let offset=0;offset<10000;offset+=500){
   let page=null;
   for(let attempt=0;attempt<2;attempt++){
    try{
     const r=await fetch(API+'/rest/v1/ogloszenia?select=id,slug,title,brand,marka,model,year,rocznik,price,cena,location,lokalizacja,miasto&is_banned=eq.false&status=eq.active&order=id.asc&limit=500&offset='+offset,{headers:{apikey:KEY,Authorization:'Bearer '+KEY},signal:AbortSignal.timeout(9000)});
     if(!r.ok)throw Error('Database response '+r.status);
     page=await r.json();break;
    }catch(e){if(attempt===1)throw e;}
   }
   if(!Array.isArray(page))throw Error('Invalid listing data');
   data.push(...page);
   if(page.length<500)break;
   if(offset===9500)throw Error('Category pagination limit exceeded');
  }
  if(!Array.isArray(data))throw Error('Invalid listing data');
  const focused=city==='rybnik'&&featuredRybnik.has(brand);
  const rows=data.filter(x=>norm(x.brand||x.marka)===norm(brands[brand])&&(!city||(focused?isRybnik(x):norm(x.location||x.lokalizacja||x.miasto).includes(norm(cities[city]))))).filter(x=>/^[a-zA-Z0-9_-]{1,150}$/.test(String(x.slug||x.id||'')));
  if(!rows.length){res.setHeader('Content-Type','text/plain; charset=utf-8');res.setHeader('X-Robots-Tag','noindex, nofollow');return res.status(404).send('Brak aktualnych ogłoszeń w tej kategorii');}
  if(focused)rows.sort((a,b)=>offeredPrice(a)-offeredPrice(b)||String(a.id).localeCompare(String(b.id)));
  const title=focused?brands[brand]+' używane w Rybniku – ceny i ogłoszenia | WROOMER.PL':'Używane '+brands[brand]+(city?' – '+cities[city]:' – auta na sprzedaż')+' | WROOMER.PL';
  const heading='Samochody '+(focused?'używane ':'')+brands[brand]+(city?' w '+cityIn[city]:' – ogłoszenia');
  const description=focused?'Sprawdź auta marki '+brands[brand]+' na sprzedaż w Rybniku. Porównaj aktualne ceny i roczniki. Lista od najtańszej wycenionej oferty.':'Sprawdź używane samochody '+brands[brand]+(city?' w '+cityIn[city]:' na Śląsku')+'. Porównaj oferty, ceny i roczniki na WROOMER.PL.';
  const prices=focused?rows.map(offeredPrice).filter(Number.isFinite):[];
  const budget=prices.length>1&&prices[0]!==prices.at(-1)?
    '<p class="brand-budget">Ceny w aktualnych ogłoszeniach: <strong>'+priceText(prices[0])+' do '+priceText(prices.at(-1))+'</strong>.</p>':
    prices.length?'<p class="brand-budget">Najniższa podana cena: <strong>'+priceText(prices[0])+'</strong>.</p>':'';

  const cityLink=city==='rybnik'?'<p><a href="/miasta/rybnik.html">Wszystkie samochody używane w Rybniku</a>'+
    (focused?' · <a href="/miasta/rybnik.html#budzet-rybnik">Auta z Rybnika według ceny</a>':'')+'</p>':'';
  const path='/samochody/'+brand+(city?'/'+city:'');
  const url=BASE+path;
  const links=Object.keys(brands).map(b=>'<a href="/samochody/'+b+'">'+esc(brands[b])+'</a>').join(' · ');
  const entries=rows.map(x=>{
    const id=encodeURIComponent(x.slug||x.id);
    const year=x.year||x.rocznik;
    const carTitle=String(x.title||[x.brand||x.marka,x.model,year].filter(Boolean).join(' '));
    if(focused){
      const amount=offeredPrice(x);
      return '<li><a href="/auto/'+id+'">'+esc(carTitle)+'</a><span class="offer-facts">'+
        (year&&/^\d{4}$/.test(String(year))?'Rocznik '+esc(year)+' · ':'')+
        (Number.isFinite(amount)?priceText(amount):'Cena do uzgodnienia')+'</span></li>';
    }
    const amount=Number(x.price??x.cena);
    return '<li><a href="/auto/'+id+'">'+esc(carTitle)+'</a>'+(Number.isFinite(amount)&&amount>0?' – '+esc(amount.toLocaleString('pl-PL'))+' zł':'')+'</li>';
  }).join('');
  const schema=JSON.stringify({'@context':'https://schema.org','@type':'CollectionPage',name:heading,url,description,mainEntity:{'@type':'ItemList',numberOfItems:rows.length,itemListElement:rows.map((x,i)=>({'@type':'ListItem',position:i+1,url:BASE+'/auto/'+encodeURIComponent(x.slug||x.id)}))}}).replace(/</g,'\\u003c');
  res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','public,s-maxage=300,stale-while-revalidate=600');
  return res.status(200).send('<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><meta name="description" content="'+esc(description)+'"><link rel="canonical" href="'+esc(url)+'"><meta name="robots" content="index,follow"><script type="application/ld+json">'+schema+'</script><style>body{font-family:system-ui;background:#101010;color:#f5f5f5;max-width:1000px;margin:auto;padding:20px;line-height:1.6}a{color:#facc15}li{padding:12px;border-bottom:1px solid #333}nav{margin:20px 0}h1{font-size:clamp(24px,4vw,38px)}.brand-offers{padding:0;list-style:none}.brand-offers li{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:4px 14px;padding-inline:0}.offer-facts{font-size:.92em;color:#e3e3e3}.brand-budget{background:#1b1b1b;padding:10px 12px;border-radius:8px}a:focus-visible{outline:2px solid #facc15;outline-offset:3px}</style><script>window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments)};</script><script defer src="/_vercel/insights/script.js"></script><script defer src="/wroomer-stats.js"></script></head><body><header><a href="/">WROOMER.PL – strona główna</a></header><main><h1>'+esc(heading)+'</h1><p>'+esc(description)+'</p><p>Aktualnych ofert: '+rows.length+'</p>'+budget+cityLink+'<ul'+(focused?' class="brand-offers"':'')+'>'+entries+'</ul><nav aria-label="Pozostałe marki">'+links+'</nav></main></body></html>');
 }catch{return res.status(503).send('Oferty chwilowo niedostępne');}
}