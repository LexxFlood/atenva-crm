import {redactRequestRouteLabel} from './request-context.js';
// Operational timings only: never include lease, company or request data.
export function watchSnapshotLease({clock=()=>performance.now(),schedule=setTimeout,cancel=clearTimeout,activeLocalType=()=>null,activeLocalRoute=()=>null,log=entry=>console.warn('[snapshot-lease-watchdog]',JSON.stringify(entry))}={}){
 const started=clock(),durations={local_queue:0,reload:0,callback:0,release:0};
 let phase='local_queue',phaseStarted=started,reported=false,stopped=false;
 function report(at=clock()){
  if(reported||stopped||at-started<5000)return;
  reported=true;
  const elapsed={...durations,[phase]:durations[phase]+Math.max(0,at-phaseStarted)},blocking=phase==='local_queue'?activeLocalType():null;
  try{log({phase,held_ms:Math.round(Math.max(0,at-started)),phase_ms:Math.round(Math.max(0,at-phaseStarted)),...Object.fromEntries(Object.entries(elapsed).map(([name,value])=>[`${name}_ms`,Math.round(value)])),blocking_local_type:['read','write'].includes(blocking)?blocking:null,blocking_local_route:['read','write'].includes(blocking)?redactRequestRouteLabel(activeLocalRoute()):null});}catch{}
 }
 const timer=schedule(()=>report(),5000);timer?.unref?.();
 return {
  setPhase(next){if(stopped||!(next in durations)||next===phase)return;const at=clock();report(at);durations[phase]+=Math.max(0,at-phaseStarted);phase=next;phaseStarted=at;},
  stop(){if(stopped)return;report();stopped=true;cancel(timer);}
 };
}
