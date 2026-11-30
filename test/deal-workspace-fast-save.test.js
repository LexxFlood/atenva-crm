import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../public/assets/deal-workspace.js',import.meta.url),'utf8');
const complete=source.split('\n').find(line=>line.startsWith('function completeDealRecord('));
const reader=source.slice(source.indexOf(' async function readSavedDeal('),source.indexOf('\n function showPendingMutation('));
const before={id:41,contact_id:7,workflow_uuid:'business-41-identity',workflow_version:3};
const record=()=>({...before,workflow_version:4,created_at:'2026-11-20',contact_name:'Pessoa',whatsapp_profile_name:'Pessoa no WhatsApp',phone:'+5511990000000',email:null,company:null,source:'whatsapp',segment:null,sdr_notes:null,value_cents:10000,currency:'BRL',score:40,expected_close_at:null,owner_id:null,lead_source_id:null,lead_temperature:null,lead_source_manual:0,title:'Negócio atual',status:'open',stage_id:103,stage_name:'Proposta',pipeline_id:1,pipeline_name:'Vendas',pipeline_kind:'sales',pipeline_archived_at:null,updated_at:'2026-11-24T12:00:00Z',commercial_type:'lead',commercial_excluded:0,custom_fields:'{}',location:null,organization_id:null,conversation_id:22,owner_name:null,owner_avatar:null,lead_source:null,origin_attribution:null,task_activity:{total:0}});
function fixture(read=async()=>record()){
 const reads=[],context={current:true,dealId:41,valid:()=>context.current,api:async(path,options)=>{reads.push({path,options});return read();}};
 const resolve=runInNewContext(complete+'\n'+reader+'\nreadSavedDeal',context);return {context,reads,resolve};
}

test('the real save reader accepts the full authoritative ACK without another request, including lifecycle and attribution',async()=>{
 const f=fixture(),ack={...record(),commercial_type:'customer',commercial_excluded:1,owner_name:'Responsável válido',custom_fields:'{"objective":"Objetivo atualizado"}',pipeline_name:'Carteira de clientes',origin_attribution:{source:'google_ads'},task_activity:{total:2}};
 assert.equal(await f.resolve(ack,before),ack);assert.equal(f.reads.length,0);
});

test('legacy partial ACKs cause only a fresh deal read and never merge an unscoped owner name',async()=>{
 const authoritative={...record(),owner_name:null,custom_fields:'{"budget":"Novo orçamento"}'},f=fixture(async()=>authoritative);
 const partial={...before,workflow_version:4,stage_id:103,owner_name:'Nome legado de outra empresa'};
 assert.equal(await f.resolve(partial,before),authoritative);assert.equal(f.reads.length,1);assert.equal(f.reads[0].path,'/api/deals/41');assert.equal(f.reads[0].options.fresh,true);
 assert.equal(authoritative.owner_name,null);
});

test('an ACK without archive metadata must revalidate the deal instead of re-enabling a historical funnel',async()=>{
 const authoritative={...record(),pipeline_archived_at:'2026-11-30T12:00:00Z'},f=fixture(async()=>authoritative),legacy={...record()};delete legacy.pipeline_archived_at;
 assert.equal(await f.resolve(legacy,before),authoritative);assert.equal(f.reads.length,1);assert.equal(f.reads[0].options.fresh,true);
});

test('an ACK for another numeric ID, contact or UUID is rejected without requesting a replacement entity',async()=>{
 for(const patch of [{id:42},{contact_id:8},{workflow_uuid:'reused-pk-other-identity'}]){
  const f=fixture();await assert.rejects(f.resolve({...record(),...patch},before),error=>error.statusCode===409);assert.equal(f.reads.length,0);
 }
 const f=fixture(async()=>({...record(),workflow_uuid:'reused-pk-other-identity'}));await assert.rejects(f.resolve({},before),error=>error.statusCode===409);assert.equal(f.reads.length,1);
});

test('old or malformed versions cannot overwrite a newer local record, while classification may keep its version',async()=>{
 for(const workflow_version of [2,3,'invalid']){const f=fixture();await assert.rejects(f.resolve({...record(),workflow_version},before),error=>error.statusCode===409);assert.equal(f.reads.length,0);}
 const sameVersion={...record(),workflow_version:3,commercial_type:'other',commercial_excluded:1},f=fixture(async()=>sameVersion);
 assert.equal(await f.resolve(null,before,{requireNewVersion:false}),sameVersion);assert.equal(f.reads.length,1);
});

test('late fallback data is discarded after scope changes and incomplete responses remain errors',async()=>{
 let finish;const f=fixture(()=>new Promise(resolve=>finish=resolve)),pending=f.resolve({},before);f.context.current=false;finish(record());assert.equal(await pending,null);
 const incomplete=fixture(async()=>({...before,workflow_version:4}));await assert.rejects(incomplete.resolve({},before),/dados incompletos/);assert.equal(incomplete.reads.length,1);
 const failed=fixture(async()=>{throw Error('Conexão indisponível');});await assert.rejects(failed.resolve({},before),/Conexão indisponível/);assert.equal(failed.reads.length,1);
});
