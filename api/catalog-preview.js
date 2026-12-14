import '../photo-variants.js';

const endpoint='https://bdpydgsfowtuvjnkyeeg.supabase.co/rest/v1/ogloszenia';
const key='sb_publishable_S1qH_mBZaX7-bzmfJ0IVGA_6hxGbJWd';
const cardFields=['id','slug','title','brand','marka','model','location','lokalizacja','miasto','price','cena',
  'year','rocznik','accepts_trade','bumped_at','created_at','lat','lng','latitude','longitude'];
const queryFields=[...cardFields,'description','image_url','image','images','zdjecia'];
const pageSize=500;

export function catalogCard(ad){
  const card={};
  for(const field of cardFields){
    if(ad[field]!==null&&ad[field]!==undefined&&ad[field]!=='')card[field]=ad[field];
  }
  // Existing filters read only the final metadata block (fuel / coordinates).
  // Keep the same extraction as parseExtra, without sending the seller's description.
  const source=String(ad.description||'').replace(/\n?\[\[WROOMER_EQ:[^\]\r\n]+\]\]/g,'').trim();
  const matches=[...source.matchAll(/\[([^\]\r\n]*)\]/g)];
  const metadata=matches.reverse().find(m=>/^Przebieg\s*:[^|]*\|\s*Paliwo\s*:/i.test(m[1])&&source.slice(m.index+m[0].length).trim()==='');
  if(metadata)card.description=metadata[0];
  const photos=globalThis.WroomerPhotos.listingPhotos(ad);
  card.photoCount=photos.length;
  if(photos.length)card.images=photos.slice(0,2);
  return card;
}

export default async function handler(req,res){
  res.setHeader('X-Robots-Tag','noindex');
  if(req.method!=='GET'){
    res.setHeader('Allow','GET');
    return res.status(405).end();
  }
  const filters=new URLSearchParams({select:queryFields.join(','),is_banned:'eq.false',status:'eq.active',
    order:'bumped_at.desc.nullslast,created_at.desc,id.asc',limit:String(pageSize)});
  try{
    const rows=[];
    let finished=false;
    for(let offset=0;offset<10000;offset+=pageSize){
      filters.set('offset',String(offset));
      const response=await fetch(endpoint+'?'+filters.toString(),{
        headers:{apikey:key,Authorization:'Bearer '+key},signal:AbortSignal.timeout(6000)
      });
      if(!response.ok)throw Error('catalog HTTP '+response.status);
      const page=await response.json();
      if(!Array.isArray(page))throw Error('invalid catalog');
      rows.push(...page.map(catalogCard));
      if(page.length<pageSize){finished=true;break;}
    }
    if(!finished)throw Error('catalog pagination limit');
    res.setHeader('Cache-Control','public, max-age=0, must-revalidate');
    res.setHeader('Vercel-CDN-Cache-Control','public, s-maxage=15');
    return res.status(200).json({listings:rows});
  }catch(e){
    console.warn('Catalog preview:',e?.message);
    res.setHeader('Cache-Control','no-store');
    return res.status(503).json({error:'Katalog chwilowo niedostępny'});
  }
}
