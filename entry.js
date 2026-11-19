import './src/env.js';
import {join} from 'node:path';
import {hydrateDatabaseFile} from './src/remote-snapshot.js';
import {registerBackgroundTask} from './src/background-task.js';
import {isUnknownWebhookPath} from './src/webhook-paths.js';

let runtime;
let retryAt=0;
let unavailableCode='INITIALIZATION_FAILED';
export default async function entry(request,response) {
  try {
    const pathname=new URL(request.url || '/', 'http://localhost').pathname;
    if(isUnknownWebhookPath(pathname)){
      response.writeHead(404,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      return response.end(JSON.stringify({error:'Webhook não encontrado.'}));
    }
    if(Date.now()<retryAt)throw Object.assign(new Error('Aguardando recuperação da infraestrutura.'),{code:unavailableCode,cooldown:true});
    // A storage outage must not poison the DB module import or seed a replacement DB.
    // Keep its import untouched until the real persistent snapshot is reachable.
    runtime ||= (async()=>{
      const path=process.env.DATABASE_PATH||join(process.env.TEMP||'/tmp','atenva-preview.db');
      await hydrateDatabaseFile(path);
      return import('./server.js');
    })().catch(error=>{runtime=null;throw error;});
    const server=await runtime;
    const completion=server.default(request,response);
    // Keep lease cleanup alive even after response.end() completes the HTTP request.
    registerBackgroundTask(()=>completion);
    return await completion;
  } catch(error) {
    if(!error.cooldown){
      unavailableCode=error.code||'INITIALIZATION_FAILED';
      retryAt=Date.now()+(error.code==='SNAPSHOT_QUOTA'?300_000:10_000);
      console.error('Atenva API temporariamente indisponível:',unavailableCode);
    }
    if(!response.headersSent){
      response.writeHead(503,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Retry-After':String(Math.max(10,Math.ceil((retryAt-Date.now())/1000))),'X-Content-Type-Options':'nosniff'});
      const restricted=error.code==='SNAPSHOT_QUOTA';
      response.end(JSON.stringify({error:restricted?'O Atenva está temporariamente indisponível por um limite no serviço de dados. A administração precisa regularizar o serviço. Sua sessão foi mantida.':'O serviço está temporariamente indisponível. A conexão será retomada automaticamente.',code:restricted?'DATA_SERVICE_RESTRICTED':'SERVICE_UNAVAILABLE',retryable:!restricted}));
    }
  }
}

