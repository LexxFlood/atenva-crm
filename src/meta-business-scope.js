import {createHash} from 'node:crypto';
import {createReadCache} from '../public/assets/read-cache.js';
const cache=createReadCache({ttl:20000,maxEntries:64});
export const scopedAsset=(asset,businessId)=>!businessId||String(asset.scope_business_id||asset.business?.id||'')===String(businessId);
export async function businessAssets(companyId,config,kind){
 const business=String(config.selectedBusinessId||'');
 if(!/^\d+$/.test(business))throw Object.assign(new Error('Selecione a BM desta empresa nas Integrações.'),{statusCode:409});
 const edge=kind==='accounts'?'owned_ad_accounts':'owned_pages';
 const fields=kind==='accounts'?'id,name,account_status,currency,timezone_name,business{id,name}':'id';
 const key=createHash('sha256').update(JSON.stringify([companyId,config.accessToken,config.apiVersion,business,kind])).digest('hex');
 const rows=await cache.load(key,async()=>{
  const items=new Map();let after='';
  for(let page=0;page<20;page++){
   const params=new URLSearchParams({fields,limit:'100',...(after?{after}:{})});
   const response=await fetch(`https://graph.facebook.com/${config.apiVersion}/${business}/${edge}?${params}`,{headers:{Authorization:`Bearer ${config.accessToken}`},signal:AbortSignal.timeout(10000),redirect:'error'});
   const data=await response.json();if(!response.ok)throw Object.assign(new Error(data.error?.message||'A Meta não confirmou os ativos da BM vinculada.'),{statusCode:403});
   for(const item of data.data||[]){if(!item.id)continue;if(kind==='accounts'&&item.business?.id&&String(item.business.id)!==business)continue;items.set(String(item.id),{...item,scope_business_id:business});}
   if(!data.paging?.next)return [...items.values()];
   const next=String(data.paging?.cursors?.after||'');if(!next||next===after||next.length>2048)throw Object.assign(new Error('Paginação dos ativos da BM inválida.'),{statusCode:502});after=next;
  }
  throw Object.assign(new Error('A lista de ativos da BM excede o limite de sincronização.'),{statusCode:502});
 });
 return structuredClone(rows);
}
export async function assertBusinessAccount(companyId,config,accountId){
 const id=String(accountId||'').replace(/^act_/,'');if(!/^\d+$/.test(id))throw Object.assign(new Error('Conta de anúncio inválida.'),{statusCode:400});
 if(config.selectedBusinessId){const allowed=await businessAssets(companyId,config,'accounts');if(!allowed.some(item=>String(item.id).replace(/^act_/,'')===id))throw Object.assign(new Error('Esta conta de anúncio não pertence à BM vinculada a esta empresa.'),{statusCode:403});}
 return id;
}
export async function scopedCampaigns(companyId,config,accountId,loader){const key=createHash('sha256').update(JSON.stringify(['campaigns',companyId,config.accessToken,config.apiVersion,config.selectedBusinessId,accountId])).digest('hex');return structuredClone(await cache.load(key,loader));}
