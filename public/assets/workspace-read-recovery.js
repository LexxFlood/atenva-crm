import {workspaceReadMaxAge} from './workspace-performance.js';
// Foreground workspace reads may outlast persistence's 15-second budget on a cold start.
export function workspaceReadTimeouts(path,options={}){
 const method=(options.method||'GET').toUpperCase();
 const eligible=method==='GET'&&options.timeoutMs===undefined&&(workspaceReadMaxAge(path)>0||path.startsWith('/api/padock/'));
 return eligible?[20000,30000]:[Number(options.timeoutMs)||12000];
}
function pause(ms,signal){return new Promise((resolve,reject)=>{
 if(signal?.aborted){reject(signal.reason);return;}
 const aborted=()=>{clearTimeout(timer);reject(signal.reason);};
 const timer=setTimeout(()=>{signal?.removeEventListener('abort',aborted);resolve();},ms);signal?.addEventListener('abort',aborted,{once:true});
});}
export async function recoverWorkspaceRead(execute,{timeouts,signal,wait=pause}){
 for(let attempt=0;attempt<timeouts.length;attempt++){
  signal?.throwIfAborted();
  try{return await execute(timeouts[attempt]);}catch(error){
   const transient=[408,425,429,500,502,503,504].includes(error.status)||error instanceof TypeError;
   const delay=Math.max(250,Number(error.retryAfterMs)||0);
   if(attempt===timeouts.length-1||signal?.aborted||error.staleRequest||error.sessionExpired||!transient||delay>3000)throw error;
   await wait(delay,signal);
  }
 }
}
