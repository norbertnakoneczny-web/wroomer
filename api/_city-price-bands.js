const BUDGET_LIMIT=100;
export function budgetGroups(rows, bands){
  const groups=bands.map(band=>({...band,offers:[]}));
  for(const car of rows){
    const value=car.price??car.cena;
    if(typeof value!=='number'&&typeof value!=='string')continue;
    const price=Number(value);
    if(!Number.isFinite(price)||price<=0)continue;
    groups.find(band=>price<=band.limit).offers.push({car,price});
  }
  return groups;
}
const offerCount=n=>n+(n===1?' oferta':n%10>=2&&n%10<=4&&!(n%100>=12&&n%100<=14)?' oferty':' ofert');
export function budgetSection(groups, {city, fromCity, lowHeading, highHeading, format, escape, id='budzet-rybnik'}){
  if(!groups.some(band=>band.offers.length))return '';
  const renderBand=({offers,label})=>{
    if(!offers.length)return '';
    const entries=[...offers].sort((a,b)=>a.price-b.price).slice(0,BUDGET_LIMIT);
    return '<details class="price-band"><summary>'+label+' · '+offerCount(offers.length)+'</summary><ol>'+
      entries.map(({car,price})=>{
        const title=car.title||[car.brand||car.marka,car.model].filter(Boolean).join(' ')||'Zobacz samochód';
        return '<li><a href="/auto/'+encodeURIComponent(car.slug||car.id)+'">'+escape(title)+'</a>'+
          '<span class="band-price">'+format(price)+' zł</span></li>';
      }).join('')+'</ol>'+(offers.length>BUDGET_LIMIT?'<p style="padding:0 14px"><a href="/?miasto='+encodeURIComponent(city)+'">Zobacz pełną listę i ustaw przedział cenowy</a></p>':'')+'</details>';
  };
  const lower=groups.filter(band=>band.limit<=30000).map(renderBand).join('');
  const higher=groups.filter(band=>band.limit>30000).map(renderBand).join('');
  return '<section class="listings-section" id="'+id+'"><h2>Samochody używane '+fromCity.with+' według ceny</h2>'+
    '<p>Rozwiń przedział, aby zobaczyć aktualne auta '+fromCity.from+' od najniższej ceny. Ogłoszenia bez podanej ceny są nadal na głównej liście ofert.</p>'+
    (lower?'<h3>'+lowHeading+'</h3>'+lower:'')+
    (higher?'<h3>'+highHeading+'</h3>'+higher:'')+'</section>';
}

