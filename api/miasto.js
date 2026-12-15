import '../photo-variants.js';
import '../model-names.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Server-rendered city pages (/miasta/:city.html). Each page shows real listings
// within RADIUS_KM of the city centre; a page with none is served noindex so
// Google does not index near-identical empty templates.
const endpoint = 'https://bdpydgsfowtuvjnkyeeg.supabase.co/rest/v1/ogloszenia';
const key = 'sb_publishable_S1qH_mBZaX7-bzmfJ0IVGA_6hxGbJWd';
const columns = 'id,slug,title,brand,marka,model,year,rocznik,price,cena,miasto,location,lokalizacja,image_url,image,images,zdjecia,accepts_trade,lat,lng';
const RADIUS_KM = 30;
const CARD_LIMIT = 24;

// Pages served by this handler: slug -> [name, lat, lng].
export const pages = {
  'bielsko-biala': ['Bielsko-Biała', 49.8225, 19.0444], 'bytom': ['Bytom', 50.348, 18.9157],
  'chorzow': ['Chorzów', 50.2975, 18.9546], 'cieszyn': ['Cieszyn', 49.7498, 18.6323],
  'czestochowa': ['Częstochowa', 50.8118, 19.1203], 'dabrowa-gornicza': ['Dąbrowa Górnicza', 50.3217, 19.1949],
  'gliwice': ['Gliwice', 50.2945, 18.6714], 'jastrzebie-zdroj': ['Jastrzębie-Zdrój', 49.9507, 18.6005],
  'katowice': ['Katowice', 50.2649, 19.0238], 'mikolow': ['Mikołów', 50.171, 18.904],
  'myslowice': ['Mysłowice', 50.2085, 19.1668], 'piekary-slaskie': ['Piekary Śląskie', 50.3804, 18.9265],
  'pszczyna': ['Pszczyna', 49.978, 18.9437], 'raciborz': ['Racibórz', 50.0919, 18.2193],
  'ruda-slaska': ['Ruda Śląska', 50.2558, 18.8556], 'sosnowiec': ['Sosnowiec', 50.2863, 19.1041],
  'tarnowskie-gory': ['Tarnowskie Góry', 50.4454, 18.8614], 'tychy': ['Tychy', 50.1372, 18.9664],
  'ustron': ['Ustroń', 49.7215, 18.8018], 'wodzislaw-slaski': ['Wodzisław Śląski', 50.0038, 18.4623],
  'zabrze': ['Zabrze', 50.3249, 18.7857], 'zory': ['Żory', 50.0453, 18.7006], 'zywiec': ['Żywiec', 49.6853, 19.1924]
};

const normalize = value => String(value ?? '').toLowerCase().normalize('NFD')
  .replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, ' ').trim();

// Places listings are commonly located in, for listings without coordinates.
const places = new Map([
  ...Object.values(pages).map(([name, lat, lng]) => [normalize(name), [lat, lng]]),
  ['rybnik', [50.0971, 18.5418]], ['rydultowy', [50.0577, 18.4186]], ['gorzyce', [49.9617, 18.3994]],
  ['gorzyczki', [49.9378, 18.3955]], ['pszow', [50.0393, 18.3984]], ['radlin', [50.0444, 18.4705]],
  ['gaszowice', [50.1069, 18.4311]], ['czerwionka leszczyny', [50.1536, 18.6789]],
  ['jastrzebie zdroj', [49.9507, 18.6005]], ['wojkowice', [50.3647, 19.0372]], ['siemianowice slaskie', [50.3275, 19.0295]]
]);

const currency = new Intl.NumberFormat('pl-PL');
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const slugOf = car => String(car.slug || car.id || '');

export function listingCoords(car) {
  const lat = Number(car.lat), lng = Number(car.lng);
  if (car.lat != null && car.lng != null && String(car.lat).trim() !== '' && Number.isFinite(lat) && Number.isFinite(lng) &&
      Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0)) return [lat, lng];
  // "44-300 Wodzisław Śląski, śląskie" -> "wodzislaw slaski"
  const place = normalize(String(car.miasto || car.location || car.lokalizacja || '').split(/[,(]/, 1)[0].replace(/\b\d{2}-\d{3}\b/, ''));
  return places.get(place) || null;
}

export function distanceKm([lat1, lng1], [lat2, lng2]) {
  const rad = Math.PI / 180, dLat = (lat2 - lat1) * rad, dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}

export function nearbyListings(listings, centre) {
  return listings.flatMap(car => {
    if (!/^[a-zA-Z0-9_-]{1,150}$/.test(slugOf(car))) return [];
    const coords = listingCoords(car);
    const km = coords ? distanceKm(centre, coords) : Infinity;
    return km <= RADIUS_KM ? [{car, km}] : [];
  }).sort((a, b) => a.km - b.km);
}

function card({car, km}) {
  const image = globalThis.WroomerPhotos.listingPhotos(car).find(url => url.startsWith('https:'));
  const title = globalThis.WroomerNames.displayTitle(car.title || [car.brand || car.marka, car.model].filter(Boolean).join(' ') || 'Samochód');
  const price = Number(car.price ?? car.cena);
  const year = car.year || car.rocznik;
  const place = String(car.miasto || car.location || car.lokalizacja || '').split(',')[0].trim();
  return '<li class="wl-card"><a href="/auto/' + encodeURIComponent(slugOf(car)) + '">' +
    (image ? '<img src="' + escapeHtml(image) + '" alt="' + escapeHtml(title + (place ? ', ' + place : '')) + '" loading="lazy" decoding="async" width="480" height="320">' : '<span class="wl-empty">Brak zdjęć</span>') +
    '<span class="wl-title">' + escapeHtml(title) + '</span>' +
    '<span class="wl-price">' + (price > 0 ? currency.format(price) + ' zł' : 'Cena do uzgodnienia') + '</span>' +
    '<span class="wl-place">' + escapeHtml([place, year, Math.round(km) + ' km od centrum'].filter(Boolean).join(' · ')) + '</span></a></li>';
}

export function renderSection(name, nearby) {
  const shown = nearby.slice(0, CARD_LIMIT);
  return '<style>.wl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,210px),1fr));gap:14px;list-style:none;margin:0;padding:0}' +
    '.wl-card{background:#17191d;border:1px solid #393939;border-radius:12px;overflow:hidden}.wl-card a{display:flex;flex-direction:column;gap:4px;color:#eee;text-decoration:none;padding-bottom:12px}' +
    '.wl-card img,.wl-empty{width:100%;aspect-ratio:3/2;object-fit:cover;background:#222;display:grid;place-items:center;color:#888}' +
    '.wl-title,.wl-price,.wl-place{padding:0 12px}.wl-title{font-weight:bold}.wl-price{color:#facc15;font-weight:bold}.wl-place{font-size:13px;color:#aaa}</style>' +
    '<section class="box" id="ogloszenia"><h2>Samochody na sprzedaż: ' + escapeHtml(name) + ' i okolice do ' + RADIUS_KM + ' km</h2>' +
    '<p>Aktualne ogłoszenia w promieniu ' + RADIUS_KM + ' km: ' + nearby.length + '. Najbliższe auta są na początku listy.</p>' +
    '<ul class="wl-grid">' + shown.map(card).join('') + '</ul>' +
    (nearby.length > shown.length ? '<p><a href="/?miasto=' + encodeURIComponent(name) + '">Zobacz wszystkie ' + nearby.length + ' ogłoszeń</a></p>' : '') +
    '</section>';
}

export async function readListings() {
  const listings = [];
  const params = new URLSearchParams({select: columns, status: 'eq.active', is_banned: 'eq.false',
    order: 'created_at.desc,id.asc', limit: '500'});
  for (let offset = 0; offset < 10000; offset += 500) {
    params.set('offset', String(offset));
    const response = await fetch(endpoint + '?' + params, {headers: {apikey: key}, signal: AbortSignal.timeout(6500)});
    if (!response.ok) throw new Error('Listings HTTP ' + response.status);
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error('Invalid listing response');
    listings.push(...rows);
    if (rows.length < 500) return listings;
  }
  throw new Error('Listings pagination limit');
}

export function renderPage(template, name, nearby) {
  if (!nearby.length) {
    // Keep links followable, but keep the empty template out of the index until it has offers.
    return template.replace('</head>', () => '<meta name="robots" content="noindex, follow"></head>');
  }
  let at = template.indexOf('<h2');
  if (at < 0) throw new Error('City template mismatch');
  // If that heading opens a <section>, insert before the section, not inside it.
  const open = template.lastIndexOf('<section', at);
  if (open > template.lastIndexOf('</section>', at)) at = open;
  return template.slice(0, at) + renderSection(name, nearby) + template.slice(at);
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET, HEAD'); return res.status(405).end(); }
  const slug = String(Array.isArray(req.query.city) ? req.query.city[0] : (req.query.city || ''));
  const page = Object.hasOwn(pages, slug) ? pages[slug] : null;
  if (!page) { res.setHeader('X-Robots-Tag', 'noindex'); return res.status(404).send('Nie znaleziono strony'); }
  const [name, lat, lng] = page;
  const template = readFileSync(join(process.cwd(), 'templates', 'miasta', slug + '.html'), 'utf8');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  try {
    const html = renderPage(template, name, nearbyListings(await readListings(), [lat, lng]));
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    return res.status(200).send(html);
  } catch (error) {
    console.error('City listings ' + slug + ':', error);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(template);
  }
}
