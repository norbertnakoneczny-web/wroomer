// Uruchamia import PlacPro poza Vercelem (GitHub Actions) tym samym kodem co api/import-placpro.js.
// Wymaga zmiennych: SUPABASE_SERVICE_ROLE_KEY, PLACPRO_FEEDS. Argument --dry = tylko raport.
import {randomUUID} from 'node:crypto';
import handler from '../api/import-placpro.js';

process.env.CRON_SECRET=randomUUID();
const req={method:'GET',headers:{authorization:'Bearer '+process.env.CRON_SECRET},query:process.argv.includes('--dry')?{dry:'1'}:{}};
let code=200;
const res={setHeader(){},status(c){code=c;return this;},json(body){
  console.log(JSON.stringify(body,null,2));
  const failed=code!==200||(body.wyniki||[]).some(w=>w.blad);
  if(failed)process.exitCode=1;
}};
await handler(req,res);
