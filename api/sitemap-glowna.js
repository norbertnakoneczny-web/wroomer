import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pages, readListings, nearbyListings } from './miasto.js';

// /sitemap.xml: the editorial and city pages from templates/sitemap.xml, minus
// city pages that api/miasto.js currently serves as noindex (no listing in range).
export function withoutEmptyCities(xml, listings) {
  return xml.replace(/[ \t]*<url><loc>https:\/\/www\.wroomer\.pl\/miasta\/([a-z-]+)\.html<\/loc>.*?<\/url>\r?\n?/g, (entry, slug) => {
    const page = Object.hasOwn(pages, slug) ? pages[slug] : null;
    // Pages not served by api/miasto.js (Rybnik, Rydułtowy) are always kept.
    return page && !nearbyListings(listings, [page[1], page[2]]).length ? '' : entry;
  });
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET, HEAD'); return res.status(405).end(); }
  const xml = readFileSync(join(process.cwd(), 'templates', 'sitemap.xml'), 'utf8');
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  try {
    const body = withoutEmptyCities(xml, await readListings());
    res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');
    return res.status(200).send(body);
  } catch (error) {
    // Listing data unavailable: serve every page rather than drop indexable ones.
    console.error('Sitemap city filter:', error);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(xml);
  }
}
