// Prefer the single local summary read. A stalled summary must not hold every
// independent connection hostage; hedge only then, without caching credentials.
export async function readIntegrationSummary(api,{fallbackAfterMs=2000,timeoutMs=5000,isCurrent=()=>true}={}){
 let timer;
 const combined=Promise.resolve().then(()=>api('/api/integrations/status',{timeoutMs,suppressSessionExpiry:true})).then(value=>({value}),error=>({error}));
 const first=await Promise.race([combined,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),fallbackAfterMs);})]);clearTimeout(timer);
 if(first?.value)return first.value;
 if(!isCurrent())return null;
 const fallback=Promise.allSettled([['meta','/api/meta/status'],['google','/api/integrations/google/status'],['google_ads','/api/integrations/google-ads/status']].map(async([key,path])=>({key,value:await api(path,{timeoutMs,suppressSessionExpiry:true})})));
 const finish=results=>{const result={meta:null,google:null,google_ads:null,errors:[]};const labels=['Meta/WhatsApp','Google Agenda','Google Ads'];for(const [index,item] of results.entries())if(item.status==='fulfilled')result[item.value.key]=item.value.value;else result.errors.push(`${labels[index]}: ${item.reason.message}`);return result;};
 if(first?.error)return finish(await fallback);
 const winner=await Promise.race([combined.then(result=>result.value?{summary:result.value}:fallback.then(results=>({results}))),fallback.then(results=>({results}))]);
 return winner.summary||finish(winner.results);
}
