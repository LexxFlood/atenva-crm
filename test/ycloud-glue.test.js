import test, {after} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const folder=mkdtempSync(join(tmpdir(),'atenva-yc-glue-'));
process.env.DATABASE_PATH=join(folder,'test.db');
process.env.YCLOUD_ENABLED='true';
process.env.YCLOUD_API_KEY='fixture-yc-api';
process.env.YCLOUD_WEBHOOK_SECRET='fixture-yc-signing';
process.env.WHATSAPP_SIMULATE='false';
process.env.SESSION_SECRET='fixture-yc-glue-encryption';
const {db,get,run}=await import('../src/db.js');
const {ensureAdminCredentials}=await import('../src/auth.js');
const {routeApi}=await import('../src/api.js');
const {sendWhatsAppText,whatsappDeliveryStatus}=await import('../src/whatsapp.js');
const {syncApprovedTemplates}=await import('../src/campaigns.js');
ensureAdminCredentials();
function tenant(index){
  const id=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES (?,?,'active')",[`YCloud ${index}`,`ycloud-${index}`]).lastInsertRowid);
  const number={phoneNumberId:`900${index}`,phoneNumber:`+556199990000${index}`,displayPhoneNumber:`+556199990000${index}`,verifiedName:`Empresa ${index}`,status:'CONNECTED'};
  run('INSERT INTO settings(key,value) VALUES(?,?)',[`integration:ycloud:${id}`,JSON.stringify({customerId:`customer-${index}`,activePhoneNumberId:number.phoneNumberId,wabas:[{id:`800${index}`,numbers:[number]}]})]);
  run("INSERT INTO company_agent_config(company_id,autonomy_level) VALUES (?,0)",[id]);
  return {id,number,waba:`800${index}`};
}
const first=tenant(1),second=tenant(2);
const api=(companyId,method,path,body={},role='admin',extra={})=>routeApi({method,headers:{host:'atenva.test','x-forwarded-proto':'https'},...extra},null,new URL(`https://atenva.test${path}`),body,companyId?{user:{id:1,role,isMaster:false,companyId}}:null);
function inbound(tenant,id,text){
  const event={id:`evt-${id}`,type:'whatsapp.inbound_message.received',whatsappInboundMessage:{id,wamid:id,wabaId:tenant.waba,to:tenant.number.phoneNumber,from:'+5561888800000',type:'text',text:{body:text},sendTime:new Date().toISOString(),customerProfile:{name:'Cliente'}}};
  const rawBody=Buffer.from(JSON.stringify(event));
  const timestamp=String(Math.floor(Date.now()/1000));
  const signature=`t=${timestamp},s=${createHmac('sha256',process.env.YCLOUD_WEBHOOK_SECRET).update(`${timestamp}.`).update(rawBody).digest('hex')}`;
  return {event,rawBody,signature};
}

test('webhook hospedado valida assinatura, isola empresas e envia pela origem da conversa',async()=>{
  const one=inbound(first,'wamid.yc-one','Olá primeira empresa');
  await assert.rejects(()=>api(null,'POST','/api/webhooks/ycloud',one.event,'admin',{rawBody:one.rawBody,headers:{'ycloud-signature':'invalid'}}),error=>error.statusCode===401);
  assert.equal(get('SELECT COUNT(*) AS count FROM contacts WHERE company_id=?',[first.id]).count,0);
  for(const [tenant,event] of [[first,one],[second,inbound(second,'wamid.yc-two','Olá segunda empresa')]]){
    const result=await api(null,'POST','/api/webhooks/ycloud',event.event,'admin',{rawBody:event.rawBody,headers:{'ycloud-signature':event.signature}});
    assert.equal(result.processed,1);
    assert.equal(get('SELECT COUNT(*) AS count FROM contacts WHERE company_id=?',[tenant.id]).count,1);
  }
  const conversation=get('SELECT c.id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=?',[first.id]);
  const original=globalThis.fetch;const sent=[];
  globalThis.fetch=async(url,options)=>{assert.equal(String(url),'https://api.ycloud.com/v2/whatsapp/messages/sendDirectly');sent.push(JSON.parse(options.body));return new Response(JSON.stringify({id:'yc-out',wamid:'wamid.yc-out',status:'sent'}));};
  try{
    const response=await sendWhatsAppText('5561888800000','Resposta da primeira',first.id,{conversationId:conversation.id});
    assert.equal(response.provider,'ycloud');assert.equal(response.simulated,false);assert.equal(sent[0].from,first.number.phoneNumber);
    assert.equal(whatsappDeliveryStatus(first.id).configured,true);
    const status=await api(first.id,'GET','/api/meta/status');
    assert.equal(status.provider,'ycloud');assert.equal(status.whatsapp_numbers[0].phone_number_id,first.number.phoneNumberId);
    assert.ok(!JSON.stringify(status).includes(process.env.YCLOUD_API_KEY));
    assert.ok(!JSON.stringify(status).includes(process.env.YCLOUD_WEBHOOK_SECRET));
    run("UPDATE conversations SET customer_window_until='2000-01-01T00:00:00.000Z' WHERE id=?",[conversation.id]);
    await assert.rejects(()=>sendWhatsAppText('5561888800000','Expirou',first.id,{conversationId:conversation.id}),error=>error.code==='WHATSAPP_WINDOW_CLOSED');
    assert.equal(sent.length,1);
  }finally{globalThis.fetch=original;}
});

test('modelos do canal hospedado sincronizam somente a WABA da empresa e continuam utilizáveis pelos disparos',async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async(input)=>{
    const url=new URL(input);assert.equal(url.hostname,'api.ycloud.com');assert.equal(url.pathname,'/v2/whatsapp/templates');assert.equal(url.searchParams.get('filter.wabaId'),first.waba);
    return new Response(JSON.stringify({items:[{wabaId:first.waba,name:'retorno_comercial',language:'pt_BR',status:'APPROVED',category:'UTILITY',components:[{type:'BODY',text:'Olá {{1}}'}]}]}));
  };
  try{
    const result=await syncApprovedTemplates(first.id);
    assert.equal(result.count,1);assert.equal(result.provider,'ycloud');assert.equal(result.templates[0].meta_name,'retorno_comercial');
    assert.equal(get('SELECT COUNT(*) AS count FROM message_templates WHERE company_id=?',[second.id]).count,0);
  }finally{globalThis.fetch=original;}
});

test('conexão por chave rejeita conta sem número conectado e credencial sem permissões, sem expor segredos',async()=>{
  const companyId=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Sem número','yc-sem-numero','active')").lastInsertRowid);
  const original=globalThis.fetch;
  try{
    globalThis.fetch=async(input,options={})=>{
      const url=new URL(input);
      if(url.pathname==='/v2/whatsapp/businessAccounts')return new Response(JSON.stringify({items:[]}));
      if(url.pathname==='/v2/webhookEndpoints'){
        const body=JSON.parse(options.body);
        return new Response(JSON.stringify({...body,id:'hook-without-number',secret:'fixture-private-webhook-secret'}));
      }
      assert.fail(`Unexpected provider request ${url.pathname}`);
    };
    await assert.rejects(()=>api(companyId,'POST','/api/whatsapp/ycloud/connect',{api_key:'fixture-empty-account-key'},'admin'),error=>[400,409].includes(error.statusCode)&&!error.message.includes('fixture-empty-account-key'));
    assert.equal(get('SELECT value FROM settings WHERE key=?',[`integration:ycloud:${companyId}`]),undefined);
    assert.equal(whatsappDeliveryStatus(companyId).configured,false);
    globalThis.fetch=async()=>new Response(JSON.stringify({error:{code:'FORBIDDEN',message:'must not leak fixture-private-key'}}),{status:403});
    await assert.rejects(()=>api(companyId,'POST','/api/whatsapp/ycloud/connect',{api_key:'fixture-private-key'},'admin'),error=>error.statusCode>=400&&!error.message.includes('fixture-private-key'));
    const status=await api(companyId,'GET','/api/meta/status');
    assert.equal(status.connected,false);
    assert.ok(!JSON.stringify(status).includes('fixture-private-key'));
    assert.ok(!JSON.stringify(status).includes('fixture-private-webhook-secret'));
  }finally{globalThis.fetch=original;}
});

after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
