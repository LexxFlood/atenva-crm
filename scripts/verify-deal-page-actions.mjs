import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {resolve,extname} from 'node:path';

const {chromium}=createRequire(import.meta.url)('playwright');
const publicRoot=fileURLToPath(new URL('../public/',import.meta.url));
const appSource=await readFile(resolve(publicRoot,'app.js'),'utf8'),callbackStart=appSource.indexOf('prepareMutation:async(deal,body)=>{',appSource.indexOf('async function renderDealPage')),callbackEnd=appSource.indexOf('\n  },\n  onBack:deal=>',callbackStart),pageMutationCallback=appSource.slice(callbackStart+'prepareMutation:'.length,callbackEnd)+'\n}';
const server=createServer(async(req,res)=>{
 try{
  if(req.url==='/__fixture'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css"><style>body{display:block;margin:0;padding:20px}#fixture{min-width:0}</style></head><body><div id="fixture"></div></body></html>');return;}
  const path=resolve(publicRoot,'.'+new URL(req.url,'http://fixture').pathname);if(!path.startsWith(publicRoot))throw Error('Invalid path');
  res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css'})[extname(path)]||'text/plain');res.end(await readFile(path));
 }catch{res.statusCode=404;res.end('Not found');}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.ATENVA_BROWSER_PATH?{executablePath:process.env.ATENVA_BROWSER_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],confirmations=[],answers=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('dialog',async dialog=>{confirmations.push(dialog.message());if(answers.shift())await dialog.accept();else await dialog.dismiss();});
 await page.goto(`http://127.0.0.1:${server.address().port}/__fixture`);
 async function mount(options={}){
  await page.evaluate(async options=>{
   window.controller?.close();window.current=true;window.events={requests:[],saved:0,deleted:[],notifications:[],prepared:[]};window.failure=null;window.deletePending=false;window.workflowEnabled=false;
   window.record={id:41,contact_id:7,title:'Projeto comercial da Marina',contact_name:'Marina',whatsapp_profile_name:'Marina do WhatsApp',phone:'+5511998887777',email:'marina@example.test',company:'Empresa Marina',pipeline_id:10,pipeline_name:'Vendas consultivas',stage_id:102,stage_name:'Contato realizado',status:'open',workflow_uuid:'fixture-business-uuid',workflow_version:3,updated_at:'2026-11-22T12:00:00.000Z',created_at:'2026-11-20T12:00:00.000Z',commercial_type:'lead',commercial_excluded:0,value_cents:10000,score:40,currency:'BRL',conversation_id:22,custom_fields:'{}'};
   const labels=['Entrada de novos contatos','Contato realizado','Reunião de apresentação e diagnóstico completo','Proposta comercial e avaliação detalhada','Negociação com tomadores de decisão','Aguardando aprovação final'];
   const stages=labels.map((name,index)=>({id:101+index,pipeline_id:10,name,type:'NEW_LEAD'}));if(options.actualPageCallback)stages.push({id:201,pipeline_id:10,name:'Venda confirmada',type:'WON'},{id:202,pipeline_id:10,name:'Perdido',type:'LOST'},{id:203,pipeline_id:10,name:'Arquivado',type:'ARCHIVED'});
   const api=async(path,request={})=>{
    window.events.requests.push({path,...request});
    if(request.method==='DELETE'){
     if(window.deletePending)await new Promise(resolve=>window.releaseDelete=resolve);
     if(window.failure){const error=Object.assign(new Error('Exclusão rejeitada pela API'),{statusCode:Number(window.failure)});throw error;}
     return {deleted:true};
    }
    if(request.method==='PATCH'){Object.assign(window.record,request.body);window.record.workflow_version++;window.record.stage_name=stages.find(stage=>stage.id===window.record.stage_id)?.name;return {...window.record};}
    if(path.includes('/notes'))return {deal_uuid:window.record.workflow_uuid,notes:[],has_more:false};
    if(path==='/api/pipeline-stages')return stages;
    if(path==='/api/users?scope=team')return [{id:1,name:'Atendente',is_active:1}];
    if(path==='/api/lead-sources?catalog=1')return [];
    if(path==='/api/integrations/google/status')return {connected:false,gmail_connected:false};
    if(path==='/api/loss-reasons')return [{id:9,name:'Momento da empresa'}];
    if(path==='/api/deals/41/workflow')return {enabled:window.workflowEnabled,deal:{...window.record},etag:window.record.workflow_uuid+':'+window.record.workflow_version,stages};
    if(path==='/api/deals/41')return {...window.record};
    throw Error('Unexpected fixture API: '+path);
   };
   const {renderDealWorkspace}=await import('/assets/deal-workspace.js');
   const paths={trash:'M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6M10 11v6M14 11v6',check:'m5 12 4 4L19 6',x:'m6 6 12 12M18 6 6 18',arrow:'M4 12h16m-6-6 6 6-6 6',message:'M4 4h16v12H8l-4 4z',calendar:'M4 5h16v16H4zM8 2v6m8-6v6M4 10h16',send:'m22 2-7 20-4-9L2 9zM22 2 11 13'};
   const actualPrepare=options.actualPageCallback?new Function('scopedApi','isCurrent','canUse','state','return ('+options.actualPageCallback+')')(api,()=>window.current,()=>true,{user:{}}):null;
   window.controller=await renderDealWorkspace(document.querySelector('#fixture'),{dealId:41,api,isCurrent:()=>window.current,canEdit:true,canDelete:true,...options,icon:name=>`<svg aria-hidden="true" data-icon="${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]||'M4 12h16'}"/></svg>`,prepareMutation:async(deal,body)=>{window.events.prepared.push({uuid:deal.workflow_uuid,body});return actualPrepare?actualPrepare(deal,body):{...body,workflow_expected_version:deal.workflow_uuid+':'+deal.workflow_version};},onSaved:()=>window.events.saved++,onDeleted:(deal,result)=>window.events.deleted.push({id:deal.id,result}),notify:(title,message)=>window.events.notifications.push({title,message})});
  },options);
  await page.waitForFunction(()=>Boolean(document.querySelector('#deal-workspace-style')?.sheet));
 }
 const requests=()=>page.evaluate(()=>window.events.requests.filter(item=>['PATCH','DELETE'].includes(item.method)));
 await mount();
 assert.equal(await page.locator('[data-deal-conversation]').innerText(),'Ir para a conversa');assert.equal(await page.locator('[data-deal-tasks]').innerText(),'Ver tarefas');
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});
  const layout=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,ribbon:[...document.querySelectorAll('[data-deal-ribbon-stage]')].map(node=>({height:node.getBoundingClientRect().height,whiteSpace:getComputedStyle(node.querySelector('span')).whiteSpace,title:node.title,text:node.textContent.trim()})),won:getComputedStyle(document.querySelector('[data-deal-won]')).backgroundColor,lost:getComputedStyle(document.querySelector('[data-deal-lost]')).backgroundColor,wonText:getComputedStyle(document.querySelector('[data-deal-won]>span')).color,lostText:getComputedStyle(document.querySelector('[data-deal-lost]>span')).color,trash:document.querySelector('[data-deal-delete]').getBoundingClientRect().width,current:document.querySelector('.deal-stage-ribbon .current button').getAttribute('aria-current')}));
  assert.equal(layout.overflow,false,`No page overflow at ${width}`);assert.ok(layout.ribbon.every(stage=>stage.height<=44&&stage.whiteSpace==='nowrap'&&stage.title));assert.equal(layout.won,'rgb(46, 139, 87)');assert.equal(layout.lost,'rgb(207, 65, 73)');assert.equal(layout.wonText,'rgb(255, 255, 255)');assert.equal(layout.lostText,'rgb(255, 255, 255)');assert.equal(layout.trash,42);assert.equal(layout.current,'step');
  await page.screenshot({path:`/workspace/work/deal-page-actions-${width}.png`,fullPage:true});
 }
 await page.locator('[data-deal-ribbon-stage="103"]').click();await page.waitForFunction(()=>window.record.stage_id===103&&document.querySelector('.deal-stage-ribbon .current button')?.dataset.dealRibbonStage==='103');
 let writes=await requests();assert.equal(writes[0].body.stage_id,103);assert.equal(writes[0].body.workflow_expected_version,'fixture-business-uuid:3');assert.equal(writes[0].headers['If-Match'],'fixture-business-uuid:3');
 await page.locator('[data-deal-lost]').click();await page.locator('dialog.deal-loss-dialog').waitFor();await page.locator('dialog.deal-loss-dialog [name=lost_reason_id]').selectOption('9');await page.locator('dialog.deal-loss-dialog [name=recovery_strategy]').selectOption('arquivar');await page.locator('dialog.deal-loss-dialog button.primary-button').click();await page.waitForFunction(()=>window.record.status==='lost');
 writes=await requests();assert.equal(writes.at(-1).body.status,'lost');assert.equal(writes.at(-1).body.lost_reason_id,9);assert.equal(writes.at(-1).body.recovery_strategy,'arquivar');
 await mount();await page.locator('[data-deal-won]').click();await page.waitForFunction(()=>window.record.status==='won');assert.equal((await requests()).at(-1).body.status,'won');
 await mount({canDelete:false});assert.equal(await page.locator('[data-deal-delete]').count(),0);assert.equal(await page.locator('[data-deal-won]').isEnabled(),true);
 await mount({canEdit:false,canDelete:true});assert.equal(await page.locator('[data-deal-won]').isEnabled(),false);assert.equal(await page.locator('[data-deal-delete]').isEnabled(),true);await page.locator('[data-deal-delete]').click();assert.equal((await requests()).length,0);assert.equal(confirmations.length,1);
 await mount();await page.locator('[name=title]').fill('Alteração não salva');await page.locator('[data-deal-note-form] textarea').fill('Anotação ainda não salva');await page.locator('[data-deal-email]').click();await page.locator('[data-deal-email-form] [name=body]').fill('Mensagem ainda não enviada');
 await page.evaluate(()=>window.failure=409);answers.push(true);await page.locator('[data-deal-delete]').click();await page.waitForFunction(()=>document.querySelector('[data-deal-feedback]').textContent.includes('rejeitada'));
 assert.match(confirmations.at(-1),/Excluir o negócio/);assert.match(confirmations.at(-1),/rascunhos não salvos/);assert.equal(await page.locator('[name=title]').inputValue(),'Alteração não salva');assert.equal(await page.locator('[data-deal-note-form] textarea').inputValue(),'Anotação ainda não salva');assert.equal(await page.locator('[data-deal-email-form] [name=body]').inputValue(),'Mensagem ainda não enviada');assert.equal(await page.locator('[data-deal-delete]').isEnabled(),true);assert.equal(await page.locator('[data-reload-deal]').isVisible(),true);assert.equal(await page.evaluate(()=>window.events.deleted.length),0);
 writes=await requests();assert.equal(writes.length,1);assert.equal(writes[0].headers['If-Match'],'fixture-business-uuid:3');assert.equal(writes[0].body.expected_deal_uuid,'fixture-business-uuid');
 await page.locator('[data-deal-delete]').click();assert.equal((await requests()).length,1,'A cancelled retry never sends DELETE');
 await page.evaluate(()=>window.failure=null);answers.push(true);await page.locator('[data-deal-delete]').click();await page.waitForFunction(()=>window.events.deleted.length===1);writes=await requests();assert.equal(writes.length,2);assert.equal(writes[1].headers['Idempotency-Key'],writes[0].headers['Idempotency-Key'],'Retry key stays stable for the same UUID/version');assert.equal(await page.evaluate(()=>window.events.saved),1);assert.equal(await page.evaluate(()=>window.controller.canLeave()),true,'No second discard prompt after a confirmed successful deletion');
 for(const failure of [403,404]){await mount();await page.evaluate(code=>window.failure=code,failure);answers.push(true);await page.locator('[data-deal-delete]').click();await page.waitForFunction(()=>document.querySelector('[data-deal-feedback]').textContent.includes('rejeitada'));assert.equal(await page.evaluate(()=>window.events.deleted.length),0);assert.equal(await page.evaluate(()=>window.events.notifications.length),0);}
 await mount();await page.evaluate(()=>window.deletePending=true);answers.push(true);await page.locator('[data-deal-delete]').click();await page.waitForFunction(()=>typeof window.releaseDelete==='function');assert.equal(await page.locator('[name=title]').isEnabled(),false);assert.equal(await page.locator('[data-deal-note-form] textarea').isEnabled(),false);await page.evaluate(()=>{window.current=false;window.releaseDelete();});await page.waitForTimeout(50);assert.equal(await page.evaluate(()=>window.events.deleted.length),0,'Off-scope completion never navigates');assert.equal(await page.evaluate(()=>window.events.notifications.length),0,'Off-scope completion never reports success');
 await mount();
 await page.evaluate(source=>{
  window.stageDetail={enabled:false,deal:{...window.record},etag:window.record.workflow_uuid+':'+window.record.workflow_version,stages:[{id:102,name:'Contato realizado',type:'NEW_LEAD'},{id:201,name:'Venda confirmada',type:'WON'},{id:202,name:'Perdido',type:'LOST'},{id:203,name:'Arquivado',type:'ARCHIVED'}]};
  const api=async path=>path.endsWith('/workflow')?window.stageDetail:[{id:9,name:'Momento da empresa'}];
  window.preparePageMove=new Function('scopedApi','isCurrent','canUse','state','return ('+source+')')(api,()=>window.current,()=>true,{user:{}});
  window.runPageMove=body=>{window.moveResult=null;void window.preparePageMove(window.record,body).then(value=>window.moveResult={value},error=>window.moveResult={error:error.code||error.message});};
 },pageMutationCallback);
 await page.evaluate(()=>window.runPageMove({stage_id:201}));await page.waitForFunction(()=>window.moveResult);assert.equal(await page.evaluate(()=>window.moveResult.value.status),'won');assert.equal(await page.evaluate(()=>window.moveResult.value.stage_id),201);
 await page.evaluate(()=>window.runPageMove({stage_id:202}));await page.locator('dialog[aria-label="Confirmar perda do negócio"]').waitFor();await page.locator('dialog[aria-label="Confirmar perda do negócio"] [data-cancel]').last().click();await page.waitForFunction(()=>window.moveResult);assert.equal(await page.evaluate(()=>window.moveResult.error),'WORKFLOW_CANCELLED');
 for(const stageId of [202,203]){await page.evaluate(stage=>window.runPageMove({stage_id:stage}),stageId);const dialog=page.locator('dialog[aria-label="Confirmar perda do negócio"]');await dialog.waitFor();await dialog.locator('[name=lost_reason_id]').selectOption('9');await dialog.locator('[name=recovery_strategy]').selectOption('arquivar');await dialog.locator('[type=submit]').click();await page.waitForFunction(()=>window.moveResult);const result=await page.evaluate(()=>window.moveResult.value);assert.equal(result.status,'lost');assert.equal(result.stage_id,stageId);assert.equal(result.lost_reason_id,9);assert.equal(result.recovery_strategy,'arquivar');}
 await page.evaluate(()=>window.runPageMove({status:'lost',lost_reason_id:9,recovery_strategy:'arquivar'}));await page.waitForFunction(()=>window.moveResult);assert.equal(await page.locator('dialog').count(),0,'The explicit loss button does not ask for the same reason twice');
 await page.evaluate(()=>{window.stageDetail.enabled=true;window.runPageMove({stage_id:201});});await page.locator('dialog.workflow-dialog').waitFor();await page.locator('dialog.workflow-dialog [data-cancel]').click();await page.waitForFunction(()=>window.moveResult);assert.equal(await page.evaluate(()=>window.moveResult.error),'WORKFLOW_CANCELLED');
 await page.evaluate(()=>window.runPageMove({stage_id:201}));const workflow=page.locator('dialog.workflow-dialog');await workflow.waitFor();await workflow.locator('[name=reason]').fill('Venda confirmada após negociação.');await workflow.locator('[name=observation]').fill('Manter evidência da decisão.');await workflow.locator('[name=override]').check();await workflow.locator('[type=submit]').click();await page.waitForFunction(()=>window.moveResult);const guarded=await page.evaluate(()=>window.moveResult.value);assert.equal(guarded.status,'won');assert.equal(guarded.workflow_reason,'Venda confirmada após negociação.');assert.equal(guarded.observation,'Manter evidência da decisão.');assert.equal(guarded.workflow_override,true);assert.equal(guarded.workflow_expected_version,'fixture-business-uuid:3');
 await mount({actualPageCallback:pageMutationCallback});await page.locator('[data-deal-form] [name=stage_id]').selectOption('202');await page.locator('[data-deal-form] button[type=submit]').click();let loss=page.locator('dialog[aria-label="Confirmar perda do negócio"]');await loss.waitFor();await loss.locator('[data-cancel]').last().click();await page.waitForFunction(()=>document.querySelector('[data-deal-form] button[type=submit]').disabled===false);assert.equal((await requests()).length,0,'Cancelling the actual page loss-stage dropdown does not PATCH');
 await page.locator('[data-deal-form] button[type=submit]').click();loss=page.locator('dialog[aria-label="Confirmar perda do negócio"]');await loss.waitFor();await loss.locator('[name=lost_reason_id]').selectOption('9');await loss.locator('[name=recovery_strategy]').selectOption('arquivar');await loss.locator('[type=submit]').click();await page.waitForFunction(()=>window.record.status==='lost');let terminalWrite=(await requests()).at(-1);assert.equal(terminalWrite.body.stage_id,202);assert.equal(terminalWrite.body.status,'lost');assert.equal(terminalWrite.body.lost_reason_id,9);
 await mount({actualPageCallback:pageMutationCallback});await page.locator('[data-deal-ribbon-stage="201"]').click();await page.waitForFunction(()=>window.record.status==='won');terminalWrite=(await requests()).at(-1);assert.equal(terminalWrite.body.stage_id,201);assert.equal(terminalWrite.body.status,'won');
 await mount({actualPageCallback:pageMutationCallback});await page.evaluate(()=>window.workflowEnabled=true);await page.locator('[data-deal-ribbon-stage="202"]').click();const terminalWorkflow=page.locator('dialog.workflow-dialog');await terminalWorkflow.waitFor();await terminalWorkflow.locator('[name=reason]').fill('Perda confirmada pela equipe.');await terminalWorkflow.locator('[type=submit]').click();loss=page.locator('dialog[aria-label="Confirmar perda do negócio"]');await loss.waitFor();assert.equal(await page.locator('dialog').count(),1,'Only the loss detail prompt remains after the workflow confirmation');await loss.locator('[name=lost_reason_id]').selectOption('9');await loss.locator('[name=recovery_strategy]').selectOption('arquivar');await loss.locator('[type=submit]').click();await page.waitForFunction(()=>window.record.status==='lost');terminalWrite=(await requests()).at(-1);assert.equal(terminalWrite.body.status,'lost');assert.equal(terminalWrite.body.stage_id,202);assert.equal(terminalWrite.body.workflow_reason,'Perda confirmada pela equipe.');assert.equal((await requests()).length,1);assert.equal(await page.locator('dialog').count(),0);
 assert.deepEqual(errors,[]);console.log(JSON.stringify({desktopAndMobile:true,stageWorkflowGuards:true,wonLost:true,terminalStageStatusAndLossPrompts:true,actualPageDropdownAndRibbon:true,separateDeletePermission:true,mandatoryConfirmations:confirmations.length,draftsPreservedAfterFailure:true,stableRetryKey:true,staleCompletionSuppressed:true}));
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
