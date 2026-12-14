const key=Symbol.for('atenva.initial-auth.v1');
const active=new WeakMap(),generations=new WeakMap();
const stale=(resume=false)=>Object.assign(new Error('A sessão foi alterada durante a abertura.'),{staleRequest:true,retryable:false,initialAuthResume:resume});
const route=target=>target.location.pathname+target.location.search;
export const initialAuthRevision=target=>generations.get(target)||0;

export function discardInitialAuth(target){
 if(!target)return;
 generations.set(target,(generations.get(target)||0)+1);
 const pending=target[key],claimed=active.get(target);
 pending?.dispose?.();claimed?.dispose?.();
 delete target[key];active.delete(target);
}

export function takeInitialAuthResponse({target,path,method='GET',headers={},user,signal,isCurrent,now=Date.now}){
 if(!target)return null;
 const entry=target[key];
 if(!entry)return null;
 const normalized=new Headers(headers);
 if(path!=='/api/auth/me'||method.toUpperCase()!=='GET'||user||!normalized.has('X-Atenva-Company')||normalized.get('X-Atenva-Company')!=='')return null;
 if(entry.version!==1||typeof entry.nonce!=='string'||entry.claimed||entry.origin!==target.location.origin||entry.route!==route(target)||!Number.isFinite(entry.started)||entry.deadline!==entry.started+12000||now()<entry.started||now()>=entry.deadline||entry.controller?.signal?.aborted||typeof entry.promise?.then!=='function'||typeof entry.dispose!=='function'){
  discardInitialAuth(target);return null;
 }
 const generation=generations.get(target)||0,nonce=entry.nonce;
 entry.claimed=true;delete target[key];active.set(target,entry);
 const abort=()=>entry.dispose();signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
 const assertCurrent=()=>{
  if(generation!==(generations.get(target)||0)||entry.nonce!==nonce||entry.origin!==target.location.origin||entry.route!==route(target)||!isCurrent())throw stale();
  if(signal?.aborted)throw signal.reason;
  if(entry.cancelled&&entry.cancelled!=='timeout')throw stale(entry.cancelled==='pagehide');
  if(entry.controller.signal.aborted||now()>=entry.deadline)throw Object.assign(new Error('A conexão demorou demais. Tente novamente.'),{status:408});
 };
 return {
  response:entry.promise.then(result=>{assertCurrent();if(result.error)throw result.error;if(!result.response||result.response.bodyUsed)throw stale();return result.response;}),
  assertCurrent,
  release(){signal?.removeEventListener('abort',abort);entry.dispose(false);if(active.get(target)===entry)active.delete(target);}
 };
}
