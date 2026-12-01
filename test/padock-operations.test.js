import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'padock-operations-'));process.env.DATABASE_PATH=join(dir,'db');process.env.INTEGRATION_ENCRYPTION_KEY='synthetic-local-key-for-tests';
const {db,run,get}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();
const {padockApi,calculateQuote}=await import('../src/padock-operations.js');const {routeApi}=await import('../src/api.js');
const companyId=Number(run("INSERT INTO company_profiles(name,slug) VALUES ('Padock','padock-camiseteria')").lastInsertRowid),otherId=Number(run("INSERT INTO company_profiles(name,slug) VALUES ('Other','padock-other')").lastInsertRowid);
const userId=Number(run("INSERT INTO users(name,email,role,is_master,active_company_id) VALUES ('Owner','daniel10fernandess@gmail.com','admin',1,?)",[companyId]).lastInsertRowid);
const nonOwnerId=Number(run("INSERT INTO users(name,email,role,is_master,active_company_id) VALUES ('Other platform admin','other-padock-owner@fixture.test','admin',1,?)",[otherId]).lastInsertRowid);
const context={user:{id:userId,email:'daniel10fernandess@gmail.com',role:'admin',companyRole:'owner',companyId,companySlug:'padock-camiseteria'}};
const call=(method,part,body={},ctx=context)=>padockApi(method,new URL('http://localhost/api/padock'+part).pathname,body,ctx,new URL('http://localhost/api/padock'+part));
const clientBody={name:'Synthetic client',phone:'11999999001',email:'client@example.test',document:'12345678901',address:'Rua Teste',number:'10',district:'Centro',city:'São Paulo',state:'SP',postal_code:'01001000'};
const client=await call('POST','/clients',clientBody);const quoteBody={client_id:client.id,title:'Uniformes',margin_percent:50,items:[{description:'Camiseta',quantity:10,material:10,customization:3,labor:2,sizes:'P 5 / M 5',color:'Azul',fabric:'Algodão'}],overhead:10,discount:5};
const quote=await call('POST','/quotes',quoteBody);let order;
test('money calculations use margin on sale, integer cents, overhead and discounts',()=>{
 const q=calculateQuote(quoteBody);assert.equal(q.cost_cents,16000);assert.equal(q.total_cents,31500);assert.equal(q.profit_cents,15500);assert.equal(q.items[0].unit_price_cents,3000);
 for(const bad of [{...quoteBody,margin_percent:100},{...quoteBody,items:[{description:'X',quantity:-1,material:10}]},{...quoteBody,discount:9999},{...quoteBody,items:[{description:'X',quantity:1,material:0}]},{...quoteBody,overhead:Infinity}])assert.throws(()=>calculateQuote(bad),e=>e.statusCode===400);
});
test('Padock endpoints enforce owner and company on every call, including route entry',async()=>{
 for(const ctx of [{user:{...context.user,id:nonOwnerId,isMaster:true}},{user:{...context.user,id:999999,isMaster:true}},{user:{...context.user,companyId:otherId}},null])await assert.rejects(call('GET','/orders',{},ctx),e=>e.statusCode===403);
 await assert.rejects(routeApi({method:'GET',headers:{}},{},new URL('http://localhost/api/padock/orders'),{}, {user:{...context.user,id:nonOwnerId,email:'daniel10fernandess@gmail.com',isMaster:true}}),e=>e.statusCode===403);
 // The authenticated owner's stable ID survives an edited/display email; a forged private email never grants another user access.
 assert.deepEqual(await call('GET','/orders',{}, {user:{...context.user,email:'renamed-owner@fixture.test'}}),await call('GET','/orders'));
 const foreign=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES (?,'Other','11999999002')",[otherId]).lastInsertRowid);await assert.rejects(call('POST','/quotes',{...quoteBody,client_id:foreign}),e=>e.statusCode===404);
});
test('clients deduplicate within tenant and preserve other CRM fields on edits',async()=>{
 await assert.rejects(call('POST','/clients',clientBody),e=>e.statusCode===409);
 run("UPDATE contacts SET custom_fields=json_set(custom_fields,'$.other','preserved') WHERE id=?",[client.id]);await call('PATCH','/clients/'+client.id,{...clientBody,name:'Synthetic edited'});assert.equal(JSON.parse(get('SELECT custom_fields FROM contacts WHERE id=?',[client.id]).custom_fields).other,'preserved');
 const rows=await call('GET','/clients?q=Synthetic');assert.equal(rows.total,1);assert.equal(rows.items[0].details.document,clientBody.document);
});
test('approved quote converts only once and movement persists a production timeline',async()=>{
 order=await call('POST',`/quotes/${quote.id}/order`,{due_date:'2026-12-10'});const again=await call('POST',`/quotes/${quote.id}/order`,{due_date:'2026-12-11'});assert.equal(order.id,again.id);assert.equal(again.due_date,'2026-12-10');
 await call('PATCH','/orders/'+order.id,{stage:'production',priority:'high'});const detail=await call('GET','/orders/'+order.id);assert.deepEqual(detail.history.map(x=>x.stage),['received','production']);assert.equal(detail.items[0].sizes,'P 5 / M 5');assert.equal(detail.client.id,client.id);
 await assert.rejects(call('PATCH','/orders/'+order.id,{stage:'invalid'}),e=>e.statusCode===400);
});
test('receivables are idempotent and finance totals follow settlement/reopening',async()=>{
 const row=await call('POST',`/orders/${order.id}/receivable`,{}),again=await call('POST',`/orders/${order.id}/receivable`,{});assert.equal(row.id,again.id);assert.equal(row.amount_cents,31500);
 await call('PATCH','/finance/'+row.id,{status:'paid',paid_date:'2026-12-10'});let sum=await call('GET','/summary');assert.equal(sum.finance.find(x=>x.kind==='income'&&x.status==='paid').total_cents,31500);
 await call('PATCH','/finance/'+row.id,{status:'pending'});assert.equal(get('SELECT paid_date FROM padock_ledger WHERE id=?',[row.id]).paid_date,null);
 await assert.rejects(call('POST','/finance',{kind:'income',description:'Invalid',amount:0,due_date:'2026-12-10'}),e=>e.statusCode===400);
 await assert.rejects(call('POST','/finance',{kind:'expense',description:'Invalid date',amount:1,due_date:'2026-02-30'}),e=>e.statusCode===400);
});
const fiscalConfig={environment:'homologation',token:'synthetic_focus_token_123456',issuer:{cnpj_emitente:'12345678000123',nome_emitente:'Fixture',inscricao_estadual_emitente:'123',logradouro_emitente:'Rua',numero_emitente:'1',bairro_emitente:'Centro',municipio_emitente:'São Paulo',uf_emitente:'SP',cep_emitente:'01001000',regime_tributario_emitente:'1'},tax:{natureza_operacao:'Venda',ncm:'61091000',cfop:'5102',icms_origem:'0',icms_situacao_tributaria:'102',pis_situacao_tributaria:'07',cofins_situacao_tributaria:'07',modalidade_frete:'9',forma_pagamento:'17'}};
let invoice;
test('fiscal config encrypts token, drafts validate client and preserve exact order totals',async()=>{
 const config=await call('PUT','/fiscal/config',fiscalConfig);assert.equal(config.configured,true);assert.equal(JSON.stringify(config).includes(fiscalConfig.token),false);assert.equal(get('SELECT value FROM settings WHERE key=?',['padock:fiscal:'+companyId]).value.includes(fiscalConfig.token),false);
 invoice=await call('POST','/fiscal/prepare',{order_id:order.id});assert.equal(invoice.status,'draft');assert.equal(invoice.payload.valor_total,315);assert.equal(invoice.payload.items.reduce((n,i)=>n+i.valor_bruto,0),315);assert.match(invoice.payload.nome_destinatario,/SEM VALOR FISCAL/);assert.equal((await call('POST','/fiscal/prepare',{order_id:order.id})).id,invoice.id);
 const before=get('SELECT COUNT(*) AS n FROM padock_invoices').n;await call('PATCH','/clients/'+client.id,{...clientBody,document:''});await assert.rejects(call('POST','/fiscal/prepare',{order_id:order.id}),e=>e.statusCode===400);assert.equal(get('SELECT COUNT(*) AS n FROM padock_invoices').n,before);await call('PATCH','/clients/'+client.id,clientBody);
});
test('Focus integration uses correct auth/environment, explicit confirmation and authoritative authorization',async()=>{
 const original=globalThis.fetch;let calls=0;globalThis.fetch=async(url,options)=>{calls++;assert.ok(url.startsWith('https://homologacao.focusnfe.com.br/v2/nfe'));assert.equal(options.headers.Authorization,'Basic '+Buffer.from(fiscalConfig.token+':').toString('base64'));return new Response(JSON.stringify(options.method==='POST'?{status:'processando_autorizacao'}:{status:'autorizado',numero:'10',caminho_danfe:'/arquivos/fixture.pdf',caminho_xml_nota_fiscal:'https://evil.test/secret.xml'}),{status:options.method==='POST'?202:200});};
 try{
  await assert.rejects(call('POST',`/fiscal/${invoice.id}/submit`,{confirm:true,environment:'production'}),e=>e.statusCode===400);assert.equal(calls,0);
  const pending=await call('POST',`/fiscal/${invoice.id}/submit`,{confirm:true,environment:'homologation'});assert.equal(pending.status,'processando_autorizacao');
  await assert.rejects(call('POST',`/fiscal/${invoice.id}/submit`,{confirm:true,environment:'homologation'}),e=>e.statusCode===409);assert.equal(calls,1);
  const authorized=await call('POST',`/fiscal/${invoice.id}/refresh`);assert.equal(authorized.status,'autorizado');assert.equal(authorized.response.caminho_danfe,'https://homologacao.focusnfe.com.br/arquivos/fixture.pdf');assert.equal(authorized.response.caminho_xml_nota_fiscal,undefined);
 }finally{globalThis.fetch=original;}
});
test('foreign IDs cannot read or change production, finance, clients or fiscal documents',async()=>{
 const foreignClient=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES (?,'Other','11999999003')",[otherId]).lastInsertRowid);
 const foreignOrder=Number(run("INSERT INTO padock_orders(company_id,client_id,title,items,total_cents) VALUES (?,?,'Other','[]',100)",[otherId,foreignClient]).lastInsertRowid);
 await assert.rejects(call('GET','/orders/'+foreignOrder),e=>e.statusCode===404);await assert.rejects(call('POST','/fiscal/prepare',{order_id:foreignOrder}),e=>e.statusCode===404);await assert.rejects(call('PATCH','/clients/'+foreignClient,clientBody),e=>e.statusCode===404);
});
test.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
