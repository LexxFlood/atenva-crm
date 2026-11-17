import {createHash,createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {all,get,run,asJson} from './db.js';
const fail=(message,statusCode=400)=>{throw Object.assign(new Error(message),{statusCode});};
const key=()=>createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY||process.env.SESSION_SECRET||'local-only-fiscal').digest();
function seal(value){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key(),iv),bytes=Buffer.concat([c.update(JSON.stringify(value),'utf8'),c.final()]);return [iv,c.getAuthTag(),bytes].map(b=>b.toString('base64url')).join('.');}
function unseal(value){if(!value)return {};try{const [iv,tag,data]=value.split('.').map(x=>Buffer.from(x,'base64url')),c=createDecipheriv('aes-256-gcm',key(),iv);c.setAuthTag(tag);return JSON.parse(Buffer.concat([c.update(data),c.final()]).toString('utf8'));}catch{fail('Não foi possível abrir a configuração fiscal. Reconfigure a conexão.',503);}}
const stored=id=>unseal(get('SELECT value FROM settings WHERE key=?',[`padock:fiscal:${id}`])?.value);
const publicConfig=c=>({provider:'Focus NFe',environment:c.environment||'homologation',configured:Boolean(c.token),issuer:c.issuer||{},tax:c.tax||{}});
const origins={homologation:'https://homologacao.focusnfe.com.br',production:'https://api.focusnfe.com.br'};
const digits=v=>String(v||'').replace(/\D/g,'');
const text=v=>String(v??'').trim().slice(0,250);
const issuerFields=['cnpj_emitente','nome_emitente','nome_fantasia_emitente','inscricao_estadual_emitente','logradouro_emitente','numero_emitente','bairro_emitente','municipio_emitente','uf_emitente','cep_emitente','regime_tributario_emitente'];
const taxFields=['natureza_operacao','ncm','cfop','icms_origem','icms_situacao_tributaria','pis_situacao_tributaria','cofins_situacao_tributaria','modalidade_frete','forma_pagamento'];
function safeResponse(value,environment){const result={};for(const k of ['status','status_sefaz','mensagem_sefaz','chave_nfe','numero','serie','protocolo','mensagem'])if(value[k]!=null)result[k]=String(value[k]).slice(0,1500);for(const k of ['caminho_xml_nota_fiscal','caminho_danfe'])if(value[k]){try{const u=new URL(value[k],origins[environment]);if(u.origin===origins[environment]&&u.pathname.startsWith('/arquivos/'))result[k]=u.href;}catch{}}return result;}
async function focus(config,environment,route,{method='GET',payload}={}){
 if(!config.token)fail('Conecte sua conta Focus NFe na configuração fiscal.',409);if(config.environment!==environment)fail('Selecione o mesmo ambiente desta nota na configuração fiscal.',409);
 let response;try{response=await fetch(origins[environment]+'/v2/nfe'+route,{method,redirect:'error',headers:{Authorization:'Basic '+Buffer.from(config.token+':').toString('base64'),'Content-Type':'application/json',Accept:'application/json'},...(payload?{body:JSON.stringify(payload)}:{}),signal:AbortSignal.timeout(15000)});}catch{fail('O emissor não confirmou a resposta. Consulte a nota pela mesma referência antes de reenviar.',502);}
 const data=await response.json().catch(()=>({}));
 if(!response.ok){if(response.status===401||response.status===403)fail('A credencial fiscal foi recusada. Confira o token do ambiente selecionado.',502);const messages=Array.isArray(data.erros)?data.erros.map(e=>text(e.mensagem)).join(' '):text(data.mensagem);fail(messages||'O emissor recusou a solicitação. Confira os dados fiscais.',502);}
 return safeResponse(data,environment);
}
export function buildInvoicePayload(order,client,config){
 const issuer=config.issuer||{},tax=config.tax||{},details=asJson(client.custom_fields,{}).padock||{},document=digits(details.document);
 for(const k of ['cnpj_emitente','nome_emitente','inscricao_estadual_emitente','logradouro_emitente','numero_emitente','bairro_emitente','municipio_emitente','uf_emitente','cep_emitente','regime_tributario_emitente'])if(!issuer[k])fail('Complete os dados do emitente na configuração fiscal.');
 if(digits(issuer.cnpj_emitente).length!==14)fail('Informe o CNPJ do emitente com 14 dígitos.');
 if(![11,14].includes(document.length))fail('Cadastre o CPF ou CNPJ do cliente antes de preparar a nota.');
 for(const k of ['address','number','district','city','state','postal_code'])if(!details[k])fail('Complete o endereço fiscal do cliente.');
 for(const k of ['natureza_operacao','icms_origem','icms_situacao_tributaria','pis_situacao_tributaria','cofins_situacao_tributaria','modalidade_frete','forma_pagamento'])if(tax[k]===undefined||tax[k]==='')fail('Complete a tributação com os dados orientados pela contabilidade.');
 const items=asJson(order.items,[]);if(!items.length)fail('Pedido sem itens.');
 // Distribute the final sale value exactly, including quote overhead/discount.
 const raw=items.reduce((n,i)=>n+i.quantity*i.unit_price_cents,0);let allocated=0;
 const payloadItems=items.map((item,index)=>{const ncm=item.ncm||tax.ncm,cfop=item.cfop||tax.cfop;if(!/^\d{8}$/.test(ncm||'')||!/^\d{4}$/.test(cfop||''))fail('Informe NCM (8 dígitos) e CFOP (4 dígitos) de cada produto.');const value=index===items.length-1?order.total_cents-allocated:Math.round(order.total_cents*(item.quantity*item.unit_price_cents)/raw);allocated+=value;return {numero_item:index+1,codigo_produto:String(index+1),descricao:item.description,codigo_ncm:ncm,cfop,unidade_comercial:'UN',quantidade_comercial:item.quantity,valor_unitario_comercial:Number((value/100/item.quantity).toFixed(10)),valor_bruto:value/100,unidade_tributavel:'UN',quantidade_tributavel:item.quantity,valor_unitario_tributavel:Number((value/100/item.quantity).toFixed(10)),inclui_no_total:1,...Object.fromEntries(['icms_origem','icms_situacao_tributaria','pis_situacao_tributaria','cofins_situacao_tributaria'].map(k=>[k,tax[k]]))};});
 return {...issuer,cnpj_emitente:digits(issuer.cnpj_emitente),cep_emitente:digits(issuer.cep_emitente),natureza_operacao:tax.natureza_operacao,data_emissao:new Date().toISOString(),tipo_documento:1,finalidade_emissao:1,consumidor_final:1,presenca_comprador:1,local_destino:issuer.uf_emitente===details.state?1:2,nome_destinatario:config.environment==='homologation'?'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL':client.company||client.name,[document.length===14?'cnpj_destinatario':'cpf_destinatario']:document,indicador_inscricao_estadual_destinatario:details.state_registration?1:9,...(details.state_registration?{inscricao_estadual_destinatario:details.state_registration}:{}),logradouro_destinatario:details.address,numero_destinatario:details.number,bairro_destinatario:details.district,municipio_destinatario:details.city,uf_destinatario:details.state,cep_destinatario:digits(details.postal_code),modalidade_frete:tax.modalidade_frete,valor_produtos:order.total_cents/100,valor_total:order.total_cents/100,formas_pagamento:[{forma_pagamento:tax.forma_pagamento,valor_pagamento:order.total_cents/100}],items:payloadItems};
}
function invoice(id,companyId){const row=get('SELECT * FROM padock_invoices WHERE id=? AND company_id=?',[Number(id),companyId]);if(!row)fail('Nota não encontrada neste ambiente.',404);return row;}
const serialize=row=>({...row,payload:asJson(row.payload,{}),response:asJson(row.response,{})});
export async function fiscalApi(method,path,body,companyId,userId){
 const config=stored(companyId);
 if(path==='/config'){
  if(method==='GET')return publicConfig(config);
  if(method==='PUT'){
   if(!['homologation','production'].includes(body.environment))fail('Selecione homologação ou produção.');
   const token=String(body.token||'').trim()||(body.environment===config.environment?config.token:'');if(token&&(!/^[A-Za-z0-9_-]{8,256}$/.test(token)))fail('Token do emissor inválido.');
   const value={environment:body.environment,token,issuer:Object.fromEntries(issuerFields.map(k=>[k,text(body.issuer?.[k])])),tax:Object.fromEntries(taxFields.map(k=>[k,text(body.tax?.[k])]))};
   run('INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP',[`padock:fiscal:${companyId}`,seal(value)]);return publicConfig(value);
  }
 }
 if(!path&&method==='GET')return all('SELECT f.id,f.order_id,f.environment,f.reference,f.status,f.response,f.created_at,o.title,c.name AS client_name FROM padock_invoices f JOIN padock_orders o ON o.id=f.order_id JOIN contacts c ON c.id=o.client_id WHERE f.company_id=? ORDER BY f.id DESC LIMIT 200',[companyId]).map(r=>({...r,response:asJson(r.response,{})}));
 if(path==='/prepare'&&method==='POST'){
  const order=get('SELECT * FROM padock_orders WHERE id=? AND company_id=?',[Number(body.order_id),companyId]);if(!order||order.stage==='cancelled')fail('Selecione um pedido ativo deste ambiente.',404);
  const client=get('SELECT * FROM contacts WHERE id=? AND company_id=?',[order.client_id,companyId]),environment=config.environment||'homologation';
  const previous=get('SELECT * FROM padock_invoices WHERE company_id=? AND order_id=? AND environment=?',[companyId,order.id,environment]);
  if(previous&&!['draft','erro_autorizacao'].includes(previous.status))return serialize(previous);
  const payload=buildInvoicePayload(order,client,{...config,environment});
  if(previous){run("UPDATE padock_invoices SET payload=?,status='draft',updated_at=CURRENT_TIMESTAMP WHERE id=?",[JSON.stringify(payload),previous.id]);return serialize(invoice(previous.id,companyId));}
  const reference=`padock-${companyId}-${order.id}-${environment}`,id=run('INSERT INTO padock_invoices(company_id,order_id,environment,reference,payload) VALUES (?,?,?,?,?)',[companyId,order.id,environment,reference,JSON.stringify(payload)]).lastInsertRowid;
  return serialize(invoice(id,companyId));
 }
 const match=path.match(/^\/(\d+)(?:\/(submit|refresh))?$/);if(match){const row=invoice(match[1],companyId);
  if(method==='GET'&&!match[2])return serialize(row);
  if(method==='POST'&&match[2]==='submit'){
   if(body.confirm!==true||body.environment!==row.environment)fail('Revise e confirme a nota e o ambiente antes do envio.');
   if(row.status!=='draft')fail('Esta referência já foi enviada. Consulte a situação antes de reenviar.',409);
   const data=await focus(config,row.environment,'?ref='+encodeURIComponent(row.reference),{method:'POST',payload:asJson(row.payload)});
   run('UPDATE padock_invoices SET status=?,response=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND company_id=?',[data.status||'processando_autorizacao',JSON.stringify(data),row.id,companyId]);
   run("INSERT INTO security_events(user_id,event_type,details) VALUES (?,'padock_invoice_submitted',?)",[userId,JSON.stringify({company_id:companyId,invoice_id:row.id,environment:row.environment})]);return serialize(invoice(row.id,companyId));
  }
  if(method==='POST'&&match[2]==='refresh'){
   const data=await focus(config,row.environment,'/'+encodeURIComponent(row.reference));run('UPDATE padock_invoices SET status=?,response=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND company_id=?',[data.status||row.status,JSON.stringify(data),row.id,companyId]);return serialize(invoice(row.id,companyId));
  }
 }
 fail('Operação fiscal não encontrada.',404);
}
