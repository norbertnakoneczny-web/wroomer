// WROOMER.PL / import PlacPro: odczyt pliku XML komisu i zamiana na wiersze tabeli ogloszenia.
// Plik pomocniczy (podkreślnik w nazwie = Vercel nie wystawia go jako osobnej funkcji).
// 64-bitowy skrót (cyrb53 ×2) w czystym JS – stały dla tego samego tekstu, bez zależności.
function hex64(str){
  const h=seed=>{let a=0xdeadbeef^seed,b=0x41c6ce57^seed;
    for(let i=0;i<str.length;i++){const c=str.charCodeAt(i);a=Math.imul(a^c,2654435761);b=Math.imul(b^c,1597334677);}
    a=Math.imul(a^(a>>>16),2246822507)^Math.imul(b^(b>>>13),3266489909);
    b=Math.imul(b^(b>>>16),2246822507)^Math.imul(a^(a>>>13),3266489909);
    return (b>>>0).toString(16).padStart(8,'0')+(a>>>0).toString(16).padStart(8,'0');};
  return h(0)+h(1);
}

const ENTITIES={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
function decode(s){
  return String(s||'')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,(_,c)=>c)
    .replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,(m,e)=>{
      if(e[0]==='#')return String.fromCodePoint(e[1].toLowerCase()==='x'?parseInt(e.slice(2),16):parseInt(e.slice(1),10));
      return ENTITIES[e.toLowerCase()]??m;
    }).trim();
}
function tag(block,name){
  const m=block.match(new RegExp('<'+name+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+name+'>'));
  return m?decode(m[1]):'';
}
function list(block,wrapper,item){
  const m=block.match(new RegExp('<'+wrapper+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+wrapper+'>'));
  if(!m)return [];
  return [...m[1].matchAll(new RegExp('<'+item+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+item+'>','g'))].map(x=>decode(x[1])).filter(Boolean);
}
const int=v=>{const n=parseInt(String(v).replace(/[^\d]/g,''),10);return Number.isFinite(n)?n:null;};

export function parseFeed(xml){
  if(typeof xml!=='string'||!/<wroomer[\s>]/.test(xml)||!/<\/wroomer>\s*$/.test(xml.trim()))throw new Error('Plik nie jest kompletnym plikiem WROOMER XML');
  const komisBlock=(xml.match(/<komis>([\s\S]*?)<\/komis>/)||[])[1]||'';
  const komis={id:tag(komisBlock,'id'),nip:tag(komisBlock,'nip'),nazwa:tag(komisBlock,'nazwa'),miasto:tag(komisBlock,'miasto'),
    kod_pocztowy:tag(komisBlock,'kod_pocztowy'),adres:tag(komisBlock,'adres'),telefon:tag(komisBlock,'telefon'),strona:tag(komisBlock,'strona')};
  if(!komis.id)throw new Error('Brak identyfikatora komisu w pliku');
  const ads=[...xml.matchAll(/<ogloszenie>([\s\S]*?)<\/ogloszenie>/g)].map(m=>{
    const b=m[1];
    return {id:tag(b,'id'),komis_id:tag(b,'komis_id')||komis.id,tytul:tag(b,'tytul'),kategoria:tag(b,'kategoria'),marka:tag(b,'marka'),model:tag(b,'model'),
      wersja:tag(b,'wersja'),rok:int(tag(b,'rok')),cena:int(tag(b,'cena')),waluta:tag(b,'waluta')||'PLN',faktura_vat:tag(b,'faktura_vat')==='1',
      przebieg:int(tag(b,'przebieg')),pojemnosc:int(tag(b,'pojemnosc')),moc:int(tag(b,'moc')),paliwo:tag(b,'paliwo'),skrzynia:tag(b,'skrzynia'),
      naped:tag(b,'naped'),nadwozie:tag(b,'nadwozie'),kolor:tag(b,'kolor'),drzwi:int(tag(b,'drzwi')),miejsca:int(tag(b,'miejsca')),vin:tag(b,'vin'),
      kraj_pochodzenia:tag(b,'kraj_pochodzenia'),miasto:tag(b,'miasto')||komis.miasto,link:tag(b,'link'),opis:tag(b,'opis'),
      zdjecia:list(b,'zdjecia','zdjecie').filter(u=>/^https:\/\//i.test(u)),wyposazenie:list(b,'wyposazenie','element')};
  });
  return {komis,ads};
}

const FUEL={'benzyna':'Benzyna','diesel':'Diesel','benzyna-lpg':'Benzyna+LPG','hybryda':'Hybryda','hybryda-plug-in':'Hybryda plug-in','elektryczny':'Elektryczny'};
const GEAR={'manualna':'manualna','automatyczna':'automatyczna','polautomatyczna':'półautomatyczna'};
const DRIVE={'przedni':'na przednią oś','tylny':'na tylną oś','4x4':'4x4'};
const BODY={'suv':'SUV','kombi':'Kombi','hatchback':'Hatchback','sedan':'Sedan','minivan':'Minivan','kabriolet':'Kabriolet','coupe':'Coupe','pickup':'Pickup','van':'Van'};
// Współrzędne miast, które strona rozpoznaje przy wyszukiwaniu w promieniu.
const CITY={'rybnik':[50.0971,18.5418],'rydułtowy':[50.0581,18.4170],'wodzisław śląski':[50.0036,18.4632],'racibórz':[50.0919,18.2193],'żory':[50.0447,18.6984],'jastrzębie-zdrój':[49.9555,18.5745],'gliwice':[50.2945,18.6714],'katowice':[50.2649,19.0238]};

const slugPart=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/ł/g,'l').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40);
const hash=(s,n)=>hex64(s).slice(0,n);
const fmt=n=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,' ');

// Znacznik komisu w adresie ogłoszenia: -wp<4 znaki>-<8 znaków>. Po nim import rozpoznaje „swoje” ogłoszenia.
export const komisMarker=komisId=>'wp'+hash('placpro|'+komisId,4);
export function slugFor(ad){
  return [slugPart(ad.marka),slugPart(ad.model),ad.rok||''].filter(Boolean).join('-')+'-'+komisMarker(ad.komis_id)+'-'+hash(ad.komis_id+'|'+ad.id,8);
}

export function toRow(ad,komis,cfg){
  const fuel=FUEL[ad.paliwo]||ad.paliwo||'';
  const gear=GEAR[ad.skrzynia]||ad.skrzynia||'';
  const body=BODY[String(ad.nadwozie).toLowerCase()]||ad.nadwozie||'';
  const city=ad.miasto||komis.miasto||'';
  const location=city+(cfg.wojewodztwo?', '+cfg.wojewodztwo:'');
  const coords=CITY[city.toLowerCase()]||null;
  const phone=cfg.telefon||komis.telefon||'';
  const info=[
    ad.cena!=null&&'Cena: '+fmt(ad.cena)+' zł'+(ad.faktura_vat?' (faktura VAT)':''),
    ad.przebieg!=null&&'Przebieg: '+fmt(ad.przebieg)+' km',
    ad.rok&&'Rok produkcji: '+ad.rok,
    (ad.pojemnosc||ad.moc)&&'Silnik: '+[ad.pojemnosc&&ad.pojemnosc+' cm³',ad.moc&&ad.moc+' KM'].filter(Boolean).join(', '),
    fuel&&'Paliwo: '+fuel.toLowerCase(),
    gear&&'Skrzynia biegów: '+gear,
    ad.naped&&'Napęd: '+(DRIVE[ad.naped]||ad.naped),
    body&&'Nadwozie: '+body,
    ad.kolor&&'Kolor: '+ad.kolor,
    ad.drzwi&&'Liczba drzwi: '+ad.drzwi,
    ad.miejsca&&'Liczba miejsc: '+ad.miejsca,
    ad.kraj_pochodzenia&&'Kraj pochodzenia: '+ad.kraj_pochodzenia,
    ad.vin&&'VIN: '+ad.vin
  ].filter(Boolean).map(x=>'• '+x);
  const contact=[komis.nazwa,[komis.adres,[komis.kod_pocztowy,komis.miasto].filter(Boolean).join(' ')].filter(Boolean).join(', '),phone&&'tel. '+phone].filter(Boolean);
  const meta='[Przebieg: '+(ad.przebieg??'-')+' km | Paliwo: '+(fuel||'-')+' | Skrzynia: '+(gear||'-')+' | Moc: '+(ad.moc?ad.moc+' KM':'-')+
    ' | Pojemność: '+(ad.pojemnosc||'-')+' | Typ nadwozia: '+(body||'-')+' | Kolor: '+(ad.kolor||'-')+(coords?' | Lat: '+coords[0]+' | Lng: '+coords[1]:'')+']';
  const description=[
    ad.tytul,
    'PODSTAWOWE INFORMACJE\n'+info.join('\n'),
    ad.opis&&'OPIS SPRZEDAWCY\n'+ad.opis,
    ad.wyposazenie.length&&'WYPOSAŻENIE\n'+ad.wyposazenie.map(x=>'- '+x).join('\n'),
    contact.length&&'KONTAKT\n'+contact.join('\n'),
    meta
  ].filter(Boolean).join('\n\n');
  const photos=ad.zdjecia.slice(0,30);
  const title=(ad.tytul||[ad.marka,ad.model,ad.wersja,ad.rok].filter(Boolean).join(' ')).slice(0,150);
  return {
    slug:slugFor(ad),title,
    marka:ad.marka,brand:ad.marka,model:ad.model,
    price:ad.cena,cena:ad.cena,
    location,lokalizacja:location,miasto:city,
    description,opis:description,
    images:photos,zdjecia:photos,image_url:photos[0]||null,image:null,
    user_id:cfg.user_id,owner_email:cfg.owner_email||null,
    phone,telefon:phone,
    year:ad.rok,rocznik:ad.rok,mileage:ad.przebieg,przebieg:ad.przebieg,
    fuel:fuel.toLowerCase()||null,paliwo:fuel.toLowerCase()||null,gear:gear||null,skrzynia:gear||null,
    body:body||null,color:ad.kolor||null,capacity:ad.pojemnosc,power:ad.moc,
    lat:coords?coords[0]:null,lng:coords?coords[1]:null,latitude:coords?coords[0]:null,longitude:coords?coords[1]:null,
    status:'active'
  };
}

// Pola porównywane przy aktualizacji (bez wyświetleń, daty dodania, blokad).
export const SYNC_FIELDS=['title','marka','brand','model','price','cena','location','lokalizacja','miasto','description','opis','images','zdjecia','image_url',
  'user_id','owner_email','phone','telefon','year','rocznik','mileage','przebieg','fuel','paliwo','gear','skrzynia','body','color','capacity','power','lat','lng','latitude','longitude','status'];
// Liczba i ten sam zapis tekstem (np. lat 50.0971 i "50.0971" w kolumnie tekstowej) to brak zmiany.
const norm=v=>{
  if(v==null||v==='')return 'null';
  if((typeof v==='number'||typeof v==='string')&&/^-?\d+(\.\d+)?$/.test(String(v).trim()))return 'n:'+Number(v);
  return JSON.stringify(v);
};
export function changedFields(row,existing){
  const out={};
  for(const k of SYNC_FIELDS){if(norm(row[k])!==norm(existing[k]))out[k]=row[k];}
  return out;
}
