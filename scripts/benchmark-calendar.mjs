import { performance } from 'node:perf_hooks';
import { renderCalendar } from '../public/calendar.js';
// Synthetic events only; no network calls or customer data.
const tasks=Array.from({length:500},(_,i)=>({id:i,title:`Evento ${i}`,due_at:new Date(2026,10,1+i%28,8+i%10).toISOString(),end_at:new Date(2026,10,1+i%28,9+i%10).toISOString()}));
const results={};
for(const view of ['day','week','month']){
 const times=[];
 for(let i=0;i<12;i++){const start=performance.now();renderCalendar(tasks,new Date(2026,10,6),view);times.push(performance.now()-start);}
 times.sort((a,b)=>a-b);results[view]={median_ms:Number(times[6].toFixed(2)),p95_ms:Number(times[11].toFixed(2))};
}
console.log(JSON.stringify({events:tasks.length,iterations:12,results},null,2));
