import './src/env.js';
import {join} from 'node:path';
import {hydrateDatabaseFile} from './src/remote-snapshot.js';

let runtime;
export default async function entry(request,response) {
  try {
    // A storage outage must not poison the DB module import or seed a replacement DB.
    // Keep its import untouched until the real persistent snapshot is reachable.
    runtime ||= (async()=>{
      const path=process.env.DATABASE_PATH||join(process.env.TEMP||'/tmp','atenva-preview.db');
      await hydrateDatabaseFile(path);
      return import('./server.js');
    })().catch(error=>{runtime=null;throw error;});
    const server=await runtime;
    return await server.default(request,response);
  } catch(error) {
    console.error('Atenva API temporariamente indisponível:',error.code||'INITIALIZATION_FAILED');
    if(!response.headersSent){
      response.writeHead(503,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Retry-After':'60','X-Content-Type-Options':'nosniff'});
      response.end(JSON.stringify({error:'O serviço está temporariamente indisponível. A conexão será retomada automaticamente.',code:'SERVICE_UNAVAILABLE'}));
    }
  }
}
