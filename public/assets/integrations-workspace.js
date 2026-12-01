import {channelMetricHeading} from './channel-card-icons.js';
import {createReportReads,bindReportSelects,animateMetrics,bindMetricOrder} from './meta-report-controls.js';
import {readIntegrationSummary} from './provider-status.js';
import {createReadCache} from './read-cache.js';
import {reportPresetRange,validReportRange,reportPeriodOptions,bindReportPeriodFields} from './report-periods.js';

export function whatsAppAuthorizationNotice(status={}){
 return status.requires_reauthorization?`<div class="integration-notice" role="alert"><strong>Reautorização necessária</strong><p>${status.token_expired?'O token de acesso deste número expirou.':'A Meta solicitou uma nova autorização para o acesso deste número.'} Solicite a reautorização ao administrador desta integração.</p><p>O número e o webhook continuam cadastrados. Este aviso não confirma uma falha no recebimento de mensagens. Após atualizar a credencial, valide a conexão novamente.</p></div>`:'';
}

export function createIntegrationsWorkspace({state,api,escapeHtml,icon,relativeTime,scopedPreference,getNavigationToken,bindViewLinks,navigate,toast,openModal,closeModals,loadHealth,openMetaTutorial,openGuidedSetup}){
let whatsAppOnboardingView;
let channelProvider='meta',channelScope='',channelPaintVersion=0,googleChannelPaintVersion=0;
async function renderChannels({accountsRead=null}={}){
 metaReportCleanup();metaReportCleanup=()=>{};
 const paint=++channelPaintVersion,navigation=getNavigationToken(),scope=scopedPreference('channels')+JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions]);if(channelScope!==scope){channelScope=scope;channelProvider='meta';}
 const root=document.querySelector('#view-meta-ads');
 root.innerHTML=`<div class="section-head channels-heading"><p>Acompanhe investimento, campanhas e resultados dos seus canais de aquisição.</p><button type="button" class="ghost-button" data-view-link="meta">${icon('settings')} Integrações</button></div><div class="channel-tabs" role="tablist" aria-label="Canais de aquisição">${[['meta','Meta Ads','meta.svg'],['google','Google Ads','google-ads.svg']].map(([key,label,logo])=>`<button type="button" role="tab" id="channel-tab-${key}" data-channel-provider="${key}" aria-controls="channel-panel-${key}" aria-selected="${channelProvider===key}" tabindex="${channelProvider===key?'0':'-1'}"><img src="/assets/integrations/${logo}" alt="" width="24" height="24">${label}</button>`).join('')}</div><section role="tabpanel" id="channel-panel-meta" aria-labelledby="channel-tab-meta" ${channelProvider==='meta'?'':'hidden'}><div id="channels-meta-content"></div></section><section role="tabpanel" id="channel-panel-google" aria-labelledby="channel-tab-google" ${channelProvider==='google'?'':'hidden'}><div id="channels-google-content"></div></section>`;
 bindViewLinks();
 const loaded=new Set();
 const choose=async(provider,focus=false)=>{
  if(navigation!==getNavigationToken()||paint!==channelPaintVersion||state.view!=='meta-ads'||scope!==scopedPreference('channels')+JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions])||!root.isConnected)return;
  channelProvider=provider;root.querySelectorAll('[data-channel-provider]').forEach(button=>{const selected=button.dataset.channelProvider===provider;button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;if(selected&&focus)button.focus();});
  root.querySelector('#channel-panel-meta').hidden=provider!=='meta';root.querySelector('#channel-panel-google').hidden=provider!=='google';
  if(loaded.has(provider)){if(provider==='meta')animateMetrics(root.querySelector('#channels-meta-content'));return;}loaded.add(provider);await(provider==='meta'?renderMetaAds(accountsRead):renderGoogleChannel());accountsRead=null;
 };
 root.querySelectorAll('[data-channel-provider]').forEach(button=>{button.onclick=()=>choose(button.dataset.channelProvider);button.onkeydown=event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();choose(event.key==='Home'?'meta':event.key==='End'?'google':button.dataset.channelProvider==='meta'?'google':'meta',true);};});
 await choose(channelProvider);
}
async function renderGoogleChannel(){
 const host=document.querySelector('#channels-google-content');if(!host)return;
 const paint=++googleChannelPaintVersion,navigation=getNavigationToken(),scope=scopedPreference('channels')+JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions]),current=()=>navigation===getNavigationToken()&&paint===googleChannelPaintVersion&&scope===scopedPreference('channels')+JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions])&&host.isConnected&&state.view==='meta-ads';
 host.innerHTML='<div class="empty-inline" role="status">Carregando dados do Google Ads…</div>';
 let status;try{status=await api('/api/integrations/google-ads/status');}catch(error){if(current()){host.innerHTML=`<div class="empty-state"><h3>Não foi possível carregar o Google Ads</h3><p>${escapeHtml(error.message)}</p><button class="ghost-button" data-view-link="meta">Revisar integração</button></div>`;bindViewLinks();}return;}
 if(!current())return;
 const report=status.report,account=(status.accounts||[]).find(a=>a.id===status.selected_account_id),accounts=(status.accounts||[]).filter(a=>!a.manager);
 const integer=value=>Number(value||0).toLocaleString('pt-BR'),money=value=>Number(value||0).toLocaleString('pt-BR',{style:'currency',currency:report?.currency||account?.currency||'BRL'});
 const {start,end}=reportPresetRange('last30');
 const cards=report?[['Investimento',money(report.totals.cost)],['Impressões',integer(report.totals.impressions)],['Cliques',integer(report.totals.clicks)],['Conversões',Number(report.totals.conversions||0).toLocaleString('pt-BR')],['CTR',Number(report.totals.ctr||0).toLocaleString('pt-BR',{maximumFractionDigits:2})+'%'],['Custo por conversão',money(report.totals.cost_per_conversion)]]:[];
 host.innerHTML=`<div class="section-head"><div><h2>Google Ads</h2><p>${report?`Resultados de ${escapeHtml(report.start)} a ${escapeHtml(report.end)} · ${escapeHtml(account?.name||'Conta selecionada')}`:'Campanhas, investimento e conversões da conta deste cliente.'}</p></div></div>${status.sync_error?`<p class="integration-notice" role="status">${escapeHtml(status.sync_error)}</p>`:''}${status.connected?`<form class="channel-google-filters"><label>Conta de anúncios<select id="channel-google-account"><option value="">Selecione uma conta</option>${accounts.map(a=>`<option value="${escapeHtml(a.id)}" ${a.id===status.selected_account_id?'selected':''}>${escapeHtml(a.name)} · ${escapeHtml(a.currency||'')}</option>`).join('')}</select></label><label>Período<select name="period">${reportPeriodOptions({start:report?.start||start,end:report?.end||end})}</select></label><label>De<input name="start" type="date" value="${report?.start||start}" required></label><label>Até<input name="end" type="date" value="${report?.end||end}" required></label><button class="primary-button" ${status.selected_account_id?'':'disabled'}>Atualizar dados</button></form>`:''}${report?`<p class="channel-sync-caption">Última sincronização: ${escapeHtml(relativeTime(status.last_synced_at))}. Conversões seguem a configuração da conta Google.</p><div class="meta-ad-grid">${cards.map(([label,value])=>`<article class="meta-ad-card"><span class="channel-metric-title">${channelMetricHeading(label,undefined,icon)}</span><strong>${escapeHtml(value)}</strong></article>`).join('')}</div><section class="panel"><div class="panel-header"><h3 class="channel-metric-title">${channelMetricHeading('Campanhas','campaigns',icon)}</h3></div><div class="admin-table-wrap"><table class="data-table"><thead><tr><th>Campanha</th><th>Impressões</th><th>Cliques</th><th>Investimento</th><th>Conversões</th></tr></thead><tbody>${report.campaigns.map(c=>`<tr><td>${escapeHtml(c.name)}</td><td>${integer(c.impressions)}</td><td>${integer(c.clicks)}</td><td>${money(c.cost)}</td><td>${Number(c.conversions||0).toLocaleString('pt-BR')}</td></tr>`).join('')||'<tr><td colspan="5">Sem resultados neste período.</td></tr>'}</tbody></table></div></section>`:`<div class="empty-state"><h3>${status.connected?'Selecione e sincronize sua conta':'Conecte o Google Ads'}</h3><p>${status.connected?'Escolha uma conta autorizada acima. Os dados aparecerão após a sincronização.':'Autorize uma conta do Google Ads em Integrações para acompanhar seus resultados aqui.'}</p><button class="ghost-button" data-view-link="meta">Abrir Integrações</button></div>`}`;
 bindViewLinks();
 const select=host.querySelector('#channel-google-account');if(select)select.onchange=async()=>{if(!select.value)return;select.disabled=true;try{await api('/api/integrations/google-ads/select',{method:'POST',body:{account_id:select.value},timeoutMs:60000});if(current())await renderGoogleChannel();}catch(error){toast('Google Ads',error.message,'error');select.disabled=false;}};
 const form=host.querySelector('form');if(form)form.onsubmit=async event=>{event.preventDefault();const body=Object.fromEntries(new FormData(form));delete body.period;if(!validReportRange(body.start,body.end))return toast('Período inválido','Revise as datas antes de atualizar.','error');const button=form.querySelector('button');button.disabled=true;try{await api('/api/integrations/google-ads/sync',{method:'POST',body,timeoutMs:60000});if(current())await renderGoogleChannel();}catch(error){toast('Google Ads',error.message,'error');button.disabled=false;}};
 bindReportPeriodFields(form);
}

let metaAdsPaintVersion=0,metaReportCleanup=()=>{};
const metaReportRead=createReportReads();
async function renderMetaAds(accountsRead=null) {
  const host=document.querySelector('#channels-meta-content');if(!host)return;
  const paint=++metaAdsPaintVersion,navigation=getNavigationToken(),scope=scopedPreference('meta-ads-report')+JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions]),current=()=>navigation===getNavigationToken()&&paint===metaAdsPaintVersion&&scope===scopedPreference('meta-ads-report')+JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions])&&host.isConnected&&state.view==='meta-ads';
  const read=path=>metaReportRead(scope,path,()=>path==='/api/meta/ads/accounts'&&accountsRead?accountsRead.then(result=>{if(result.error)throw result.error;return result.value;}):api(path));
  const existing=host.querySelector('#meta-ads-filters');
  if(!existing)host.innerHTML='<div class="meta-report-skeleton" role="status"><p>Carregando suas campanhas…</p><div></div><div></div><div></div></div>';
  host.setAttribute('aria-busy','true');
  let status=host.querySelector('.meta-report-status');if(status)status.textContent='Atualizando campanha… Os indicadores anteriores continuam visíveis até a conclusão.'; 
  let accounts=[];try{accounts=await read('/api/meta/ads/accounts');}catch(error){if(!current())return;host.removeAttribute('aria-busy');host.innerHTML=`<div class="empty-state"><h3>Conecte a Meta para ver anúncios</h3><p>${escapeHtml(error.message)}</p><button class="primary-button" data-view-link="meta">Abrir Integrações</button></div>`;bindViewLinks();return;}
  if(!current())return;
  if(!accounts.length){host.removeAttribute('aria-busy');host.innerHTML=`<div class="section-head"><div><h2>Meta Ads</h2><p>Métricas de mídia paga e funil em uma visão única.</p></div></div><div class="empty-state"><h3>Nenhuma conta de anúncio conectada</h3><p>Conecte uma conta Meta com permissão de leitura de anúncios.</p><button class="primary-button" data-view-link="meta">Conectar Meta</button></div>`;bindViewLinks();return;}
  const selected=accounts.some(a=>a.id===localStorage.getItem(scopedPreference('meta-ad-account')))?localStorage.getItem(scopedPreference('meta-ad-account')):accounts[0].id;
  const defaultRange=reportPresetRange('last30');
  const start=localStorage.getItem(scopedPreference('meta-start'))||defaultRange.start;const end=localStorage.getItem(scopedPreference('meta-end'))||defaultRange.end;
  const savedCampaign=localStorage.getItem(scopedPreference('meta-campaign'))||'';
  const reportQuery=new URLSearchParams({account_id:selected,start,end,include_campaigns:'1',...(savedCampaign?{campaign_id:savedCampaign}:{})});
  const reportView=import('./meta-report-view.js').then(value=>({value}),error=>({error}));
  let report;
  try{report=await read(`/api/meta/ads/insights?${reportQuery}`);}catch(error){if(!current())return;host.removeAttribute('aria-busy');if(existing){const status=host.querySelector('.meta-report-status');if(status)status.textContent='Não foi possível atualizar. Os indicadores exibidos pertencem ao filtro anterior. Tente aplicar os filtros novamente.';toast('Campanha não atualizada',error.message,'error');return;}host.innerHTML=`<div class="section-head"><div><h2>Meta Ads</h2><p>Métricas de mídia paga e funil em uma visão única.</p></div></div><div class="empty-state"><h3>Permissão de anúncios necessária</h3><p>${escapeHtml(error.message)}</p><button class="ghost-button" data-view-link="meta">Revisar integração</button></div>`;bindViewLinks();return;}
  if(!current())return;
  const view=await reportView;
  if(!current())return;
  if(view.error)throw view.error;
  const {metaReportMarkup}=view.value;
  const campaigns=report.campaigns||[],selectedCampaign=report.campaign_id||'';
  const {html,definitions,visible,preferenceKey}=metaReportMarkup({report,campaigns,accounts,selected,selectedCampaign,start,end,getPreference:key=>localStorage.getItem(scopedPreference(key)),escapeHtml,icon});
  const previousFocus=host.querySelector('.meta-select-trigger:focus')?.getAttribute('aria-label');
  metaReportCleanup();host.innerHTML=html;host.removeAttribute('aria-busy');
  const cleanSelects=bindReportSelects(host),cleanAnimation=animateMetrics(host),cleanOrder=bindMetricOrder(host,{save:order=>localStorage.setItem(scopedPreference(preferenceKey),JSON.stringify(order)),announce:text=>{host.querySelector('.meta-report-status').textContent=text;}});
  metaReportCleanup=()=>{cleanSelects();cleanAnimation?.();cleanOrder();};
  if(previousFocus)[...host.querySelectorAll('.meta-select-trigger')].find(button=>button.getAttribute('aria-label')===previousFocus)?.focus();
  document.querySelector('#meta-ad-account').addEventListener('change',e=>{localStorage.setItem(scopedPreference('meta-ad-account'),e.target.value);localStorage.removeItem(scopedPreference('meta-campaign'));renderMetaAds();});
  document.querySelector('#meta-campaign').addEventListener('change',e=>{localStorage.setItem(scopedPreference('meta-campaign'),e.target.value);renderMetaAds();});
  document.querySelector('#meta-ads-filters').addEventListener('submit',event=>{event.preventDefault();const from=document.querySelector('#meta-start').value;const to=document.querySelector('#meta-end').value;if(!validReportRange(from,to))return toast('Período inválido','A data inicial deve ser anterior à final.','error');localStorage.setItem(scopedPreference('meta-start'),from);localStorage.setItem(scopedPreference('meta-end'),to);renderMetaAds();});
  bindReportPeriodFields(document.querySelector('#meta-ads-filters'));
  document.querySelectorAll('[data-contact-id]').forEach(button=>button.addEventListener('click',()=>{state.view='contacts';navigate('contacts');}));
  document.querySelector('#customize-meta-metrics').addEventListener('click',()=>{const host=document.querySelector('#detail-modal-content');host.innerHTML=`<div class="modal-icon">${icon('settings')}</div><p class="overline">Meta Ads</p><h2>Escolha suas métricas</h2><div class="meta-metric-picker">${[...visible,...definitions.map(([key])=>key).filter(key=>!visible.includes(key))].map(key=>{const [,label]=definitions.find(item=>item[0]===key);return `<label><input type="checkbox" value="${key}" ${visible.includes(key)?'checked':''}><span>${escapeHtml(label)}</span></label>`;}).join('')}</div><button class="primary-button" id="save-meta-metrics">Salvar visualização</button>`;openModal('detail-modal');host.querySelector('#save-meta-metrics').onclick=()=>{const next=[...host.querySelectorAll('input:checked')].map(input=>input.value);if(!next.length)return toast('Selecione um indicador','Escolha ao menos uma métrica para continuar.','error');localStorage.setItem(scopedPreference(preferenceKey),JSON.stringify(next));closeModals();renderMetaAds();};});
}

function googleAdsCard(status) {
  if(!status)return `<section class="panel google-ads-card"><h3>Google Ads</h3><p>Não foi possível carregar a conexão. Atualize a página.</p></section>`;
  const report=status.report;
  const money=value=>Number(value||0).toLocaleString('pt-BR',{style:'currency',currency:report?.currency||'BRL'});
  return `<details class="panel google-ads-card"><summary class="panel-header"><div class="integration-brand-heading"><span class="integration-brand-logo"><img src="/assets/integrations/google-ads.svg" alt="Google Ads" width="40" height="40"></span><div><h3>Google Ads</h3><span>Campanhas, investimento e conversões</span></div></div><span class="stage-badge">${status.connected?'Conta autorizada':'Não conectado'}</span>${icon('chevron')}</summary><div class="google-ads-body"><p>Conecte sua conta Google, escolha a conta de anúncios e acompanhe investimento, impressões, cliques e conversões.</p><p>Se os anúncios levam ao WhatsApp, conecte o número em WhatsApp oficial. As mensagens entram em Conversas e os novos leads no funil, mesmo com a SDR desligada.</p>${status.sync_error?`<div class="integration-notice"><strong>A conexão precisa de atenção</strong><p>Atualize as contas para verificar o acesso ao Google Ads.</p><details class="integration-tech-details"><summary>Detalhes do aviso</summary><p>${escapeHtml(status.sync_error)}</p></details></div>`:''}<div class="section-actions"><button type="button" class="primary-button" id="connect-google-ads" ${!status.configured?'disabled':''}>${status.connected?'Reconectar Google Ads':'Conectar Google Ads'}</button>${status.connected?'<button type="button" class="ghost-button" id="discover-google-ads">Atualizar contas</button><button type="button" class="ghost-button" id="disconnect-google-ads">Desconectar métricas</button>':''}</div>${status.accounts.length?`<form id="google-ads-account-form" class="google-ads-controls"><label>Conta de anúncios<select name="account_id" required><option value="">Selecione uma conta</option>${status.accounts.filter(a=>!a.manager).map(a=>`<option value="${escapeHtml(a.id)}" ${a.id===status.selected_account_id?'selected':''}>${escapeHtml(a.name)} · ${escapeHtml(a.id)} · ${escapeHtml(a.currency)}</option>`).join('')}</select></label><button class="primary-button">Usar conta e sincronizar</button></form>`:''}${status.selected_account_id?`<form id="google-ads-report-form" class="google-ads-controls"><label>Período<select name="period">${reportPeriodOptions(report||reportPresetRange('last30'))}</select></label><label>De<input name="start" type="date" value="${report?.start||reportPresetRange('last30').start}" required></label><label>Até<input name="end" type="date" value="${report?.end||reportPresetRange('last30').end}" required></label><button class="ghost-button">Sincronizar métricas</button></form>`:''}${report?`<small>Última sincronização: ${escapeHtml(relativeTime(status.last_synced_at))}. Atualização automática diária.</small><div class="meta-ad-grid">${[['Investimento',money(report.totals.cost)],['Impressões',report.totals.impressions],['Cliques',report.totals.clicks],['Conversões Google',Number(report.totals.conversions).toLocaleString('pt-BR')],['CTR',Number(report.totals.ctr).toFixed(2)+'%'],['Custo por conversão',money(report.totals.cost_per_conversion)]].map(([label,value])=>`<article class="meta-ad-card"><span class="channel-metric-title">${channelMetricHeading(label,undefined,icon)}</span><strong>${escapeHtml(value)}</strong></article>`).join('')}</div><div class="admin-table-wrap"><table class="data-table"><thead><tr><th>Campanha</th><th>Impressões</th><th>Cliques</th><th>Investimento</th><th>Conversões</th></tr></thead><tbody>${report.campaigns.map(c=>`<tr><td>${escapeHtml(c.name)}</td><td>${c.impressions}</td><td>${c.clicks}</td><td>${money(c.cost)}</td><td>${c.conversions}</td></tr>`).join('')||'<tr><td colspan="5">Sem resultados no período.</td></tr>'}</tbody></table></div><p>Conversões são as ações configuradas no Google. Os leads identificados chegam separadamente pelo formulário.</p>`:''}<details class="google-ads-lead-setup"><summary>Opcional: formulários nativos do Google Ads</summary><p>Cadastre a URL e a chave abaixo na opção de entrega por webhook de cada formulário nativo do Google Ads. Leads novos entram no funil e recebem uma tarefa de acompanhamento. Formulários do seu site precisam de integração própria.</p><button type="button" class="ghost-button" id="google-ads-webhook">${status.webhook_configured?'Mostrar configuração do formulário':'Gerar configuração do formulário'}</button><div id="google-ads-webhook-result"></div>${status.last_lead_at?`<small>Último lead recebido ${escapeHtml(relativeTime(status.last_lead_at))}</small>`:''}</details></div></details>`;
}
function bindGoogleAdsCard(){
  const host=document.querySelector('.google-ads-card');if(!host)return;
  const action=(selector,handler)=>host.querySelector(selector)?.addEventListener('click',async event=>{const button=event.currentTarget;button.disabled=true;try{await handler();}catch(error){toast('Google Ads',error.message,'error');}finally{button.disabled=false;}});
  action('#connect-google-ads',async()=>{const result=await api('/api/integrations/google-ads/start');location.assign(result.url);});
  action('#discover-google-ads',async()=>{await api('/api/integrations/google-ads/accounts',{method:'POST',body:{},timeoutMs:60000});await renderMeta();});
  action('#disconnect-google-ads',async()=>{await api('/api/integrations/google-ads/disconnect',{method:'POST',body:{}});await renderMeta();});
  action('#google-ads-webhook',async()=>{const result=await api('/api/integrations/google-ads/webhook',{method:'POST',body:{}});host.querySelector('#google-ads-webhook-result').innerHTML=`<label>URL do webhook<input type="text" readonly value="${escapeHtml(result.url)}"></label><label>Chave Google<input type="password" readonly value="${escapeHtml(result.key)}" id="google-ads-webhook-key"></label><button class="ghost-button" type="button" id="copy-google-ads-key">Copiar chave</button><small>Use “Enviar dados de teste” no Google Ads para verificar. Testes não criam contatos reais.</small>`;host.querySelector('#copy-google-ads-key').addEventListener('click',async()=>{await navigator.clipboard.writeText(result.key);toast('Chave copiada','Cole na configuração do formulário do Google Ads.');});});
  for(const [selector,endpoint] of [['#google-ads-account-form','select'],['#google-ads-report-form','sync']])host.querySelector(selector)?.addEventListener('submit',async event=>{event.preventDefault();const body=Object.fromEntries(new FormData(event.currentTarget));delete body.period;if(endpoint==='sync'&&!validReportRange(body.start,body.end))return toast('Período inválido','Escolha datas válidas com intervalo de até 366 dias.','error');const button=event.currentTarget.querySelector('button');button.disabled=true;try{await api(`/api/integrations/google-ads/${endpoint}`,{method:'POST',body,timeoutMs:60000});await renderMeta();}catch(error){toast('Google Ads',error.message,'error');button.disabled=false;}});
  bindReportPeriodFields(host.querySelector('#google-ads-report-form'));
}

function instagramIntegrationCard(status={}){
  const ig=status.instagram||{};
  return `<details class="instagram-integration-card"><summary><span class="instagram-logo"><img src="/assets/integrations/instagram.svg" alt="Instagram" width="38" height="38"></span><span><strong>Instagram Direct</strong><small>${ig.connected?'@'+escapeHtml(ig.account.username):'Mensagens e novos leads do Instagram'}</small></span><span class="stage-badge">${ig.connected?'Conectado':'Não conectado'}</span>${icon('chevron')}</summary><div class="instagram-integration-body"><p>Autorize sua conta profissional pelo login do Instagram ou Facebook e escolha a conta compartilhada. As mensagens criam contatos e oportunidades no cliente atual; as respostas saem pelo próprio Direct.</p><p>Atendimento humano por texto, dentro de 24 horas da última mensagem recebida. A SDR e os disparos de WhatsApp continuam com as configurações próprias deles.</p>${!ig.webhook_configured?`<div class="integration-notice"><strong>Configuração global do webhook pendente</strong><p>${state.user?.isMaster?'Ative o recebimento no aplicativo da Meta usando o botão abaixo.':'O recebimento será configurado automaticamente ao conectar uma conta profissional autorizada.'}</p></div>`:ig.connected?`<p>${ig.account.last_webhook_received_at?'Último webhook recebido '+escapeHtml(relativeTime(ig.account.last_webhook_received_at))+'.':'Aguardando o primeiro webhook.'}</p><p>${ig.waiting_for_first_message?'Aguardando a primeira mensagem no Direct.':'Última mensagem importada '+escapeHtml(relativeTime(ig.account.last_message_imported_at))+'.'}</p>`:''}<div class="section-actions"><button type="button" class="primary-button" id="authorize-instagram" ${ig.configured?'':'disabled'}>Autorizar Instagram</button><button type="button" class="ghost-button" id="instagram-load-accounts" ${ig.authorized||status.oauth_connected?'':'disabled'}>Escolher conta</button>${ig.connected?'<button type="button" class="ghost-button" id="instagram-disconnect">Desconectar Instagram</button>':''}${state.user?.isMaster||status.own_app?.configured&&state.user?.role==='admin'?'<button type="button" class="ghost-button" id="instagram-configure-webhook">Configurar recebimento na Meta</button>':''}</div><div id="instagram-account-picker"></div><small>A Meta exige as permissões de mensagens e aprovação para atender contas externas. Ative também “Permitir acesso às mensagens” nas ferramentas conectadas do Instagram.</small></div></details>`;
}
function bindInstagramIntegration(){
  const host=document.querySelector('.instagram-integration-card');if(!host)return;
  const action=(id,handler)=>host.querySelector(id)?.addEventListener('click',async event=>{const button=event.currentTarget;button.disabled=true;try{await handler();}catch(error){toast('Instagram',error.message,'error');}finally{if(button.isConnected)button.disabled=false;}});
  action('#authorize-instagram',async()=>{const result=await api('/api/integrations/instagram/start',{method:'POST',body:{}});location.assign(result.url);});
  action('#instagram-configure-webhook',async()=>{await api('/api/integrations/instagram/webhook',{method:'POST',body:{},timeoutMs:30000});toast('Webhook configurado','A Meta confirmou a URL de recebimento.');await renderMeta();});
  action('#instagram-disconnect',async()=>{await api('/api/integrations/instagram/disconnect',{method:'POST',body:{}});await renderMeta();});
  action('#instagram-load-accounts',async()=>{const accounts=await api('/api/integrations/instagram/accounts');const picker=host.querySelector('#instagram-account-picker');picker.innerHTML=accounts.length?`<form class="google-ads-controls" id="instagram-connect-form"><label>Conta profissional<select name="page_id" required>${accounts.map(account=>`<option value="${escapeHtml(account.page_id)}">${escapeHtml(account.username||account.name)} · ${escapeHtml(account.page_name)}</option>`).join('')}</select></label><button class="primary-button">Conectar esta conta</button></form>`:'<p>Nenhuma conta profissional foi liberada. Autorize o Instagram e confira o vínculo com a Página do Facebook.</p>';picker.querySelector('form')?.addEventListener('submit',async event=>{event.preventDefault();const button=event.currentTarget.querySelector('button');button.disabled=true;try{await api('/api/integrations/instagram/connect',{method:'POST',body:Object.fromEntries(new FormData(event.currentTarget)),timeoutMs:30000});toast('Instagram conectado','Envie uma mensagem de teste para confirmar a chegada no Direct.');await renderMeta();}catch(error){toast('Não foi possível conectar',error.message,'error');button.disabled=false;}});});
}

function organizeIntegrationProviders({status,google,adsStatus,known={meta:true,google:true,google_ads:true}}) {
  const root=document.querySelector('#view-meta');
  const metaCard=root.querySelector('.meta-login-card');
  const metaGroup=document.createElement('section');metaGroup.className='panel integration-meta-group';
  metaCard.before(metaGroup);metaGroup.append(metaCard);
  const ownApp=root.querySelector('.own-meta-app');if(ownApp)metaGroup.append(ownApp);
  const instagram=root.querySelector('.instagram-integration-card');if(instagram)metaGroup.append(instagram);
  const readiness=root.querySelector('.integration-readiness');
  if(readiness){const details=document.createElement('details');details.className='integration-permissions';details.innerHTML='<summary>Status de aprovação e permissões da Meta</summary>';details.append(readiness);metaGroup.append(details);}
  const assets=root.querySelector('.meta-assets');if(assets)metaGroup.append(assets);
  const providers=[['agenda','Agenda','google-calendar.png','.google-integration-card'],['google-ads','Google Ads','google-ads.svg','.google-ads-card'],['meta','Meta','meta.svg','.integration-meta-group'],['whatsapp','WhatsApp','whatsapp.svg','.official-meta-details']];
  const list=document.createElement('div');list.className='integration-provider-list';
  const nav=document.createElement('nav');nav.className='integration-provider-nav';nav.setAttribute('aria-label','Integrações disponíveis');
  for(const [key,label,logo,selector] of providers){let card=root.querySelector(selector);if(!card)continue;
    if(card.tagName!=='DETAILS'){
      const content=card,details=document.createElement('details');details.className='panel integration-provider-disclosure';
      const subtitle=key==='agenda'?'Reuniões e compromissos':key==='meta'?'Facebook, Instagram e formulários':'Campanhas, investimento e conversões';
      details.innerHTML=`<summary class="integration-collapsed-heading"><span class="integration-brand-logo"><img src="/assets/integrations/${logo}" alt="" width="40" height="40"></span><span><strong>${label==='Agenda'?'Google Agenda':label}</strong><small>${escapeHtml(subtitle)}</small></span>${icon('chevron')}</summary><div class="integration-disclosure-body"></div>`;
      details.querySelector('.integration-disclosure-body').append(content);card=details;
    }
    const unknown=key==='agenda'?!known.google:key==='google-ads'?!known.google_ads:!known.meta;
    const connected=key==='agenda'?Boolean(google.connected&&!google.needs_reconnect):key==='meta'?Boolean(status.oauth_connected):key==='google-ads'?Boolean(adsStatus?.connected&&!adsStatus?.needs_reconnect):Boolean(status.connected);
    const needsReauthorization=key==='whatsapp'&&status.requires_reauthorization;
    const summary=card.querySelector(':scope > summary');if(summary){summary.querySelectorAll(':scope > .stage-badge').forEach(badge=>badge.remove());const badge=document.createElement('span');badge.className=`integration-status-badge ${unknown?'':needsReauthorization?'is-disconnected':connected?'is-connected':'is-disconnected'}`;badge.textContent=unknown?'Não verificado':needsReauthorization?'Reautorização necessária':connected?'Conectado':'Não conectado';summary.insertBefore(badge,summary.lastElementChild?.tagName.toLowerCase()==='svg'?summary.lastElementChild:null);}
    card.open=false;card.id=`integration-provider-${key}`;card.dataset.integrationProvider=key;list.append(card);nav.insertAdjacentHTML('beforeend',`<button type="button" data-provider-target="${key}"><img src="/assets/integrations/${logo}" alt="" width="24" height="24"><span>${label}</span></button>`);
    if(unknown){const body=card.querySelector(':scope > .integration-disclosure-body,:scope > .google-ads-body,:scope > .meta-layout');if(body){body.innerHTML='<p class="integration-notice" role="status">Não foi possível confirmar esta conexão.</p><button type="button" class="ghost-button" data-retry-provider>Tentar novamente</button>';body.querySelector('button').onclick=()=>renderMeta({expanded:key});}}
  }
  root.querySelector('.section-head').after(nav);root.append(list);
  nav.querySelectorAll('[data-provider-target]').forEach(button=>button.addEventListener('click',()=>{const card=root.querySelector(`#integration-provider-${button.dataset.providerTarget}`);if(card.tagName==='DETAILS')card.open=true;card.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});}));
}

function integrationScopeKey(){return scopedPreference('integration-details')+JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions]);}
const integrationDetailReads=createReadCache({ttl:60000,maxEntries:30});let integrationPaintToken=0;
async function renderMeta(options={}) {
  const {expanded=null,forceDetails=false,summaryRead=null}=options||{},root=document.querySelector('#view-meta'),paintScope=integrationScopeKey(),navigation=getNavigationToken(),paintToken=++integrationPaintToken;
  root.innerHTML='<div class="section-head"><p>Gerencie suas integrações.</p></div><div class="integration-provider-list">'+[['agenda','Google Agenda','google-calendar.png'],['google-ads','Google Ads','google-ads.svg'],['meta','Meta','meta.svg'],['whatsapp','WhatsApp','whatsapp.svg']].map(([key,name,logo])=>'<details class="panel integration-provider-disclosure" id="integration-provider-'+key+'"><summary class="integration-collapsed-heading"><span class="integration-brand-logo"><img src="/assets/integrations/'+logo+'" alt="" width="40" height="40"></span><span><strong>'+name+'</strong><small>Verificando conexão…</small></span><span class="integration-status-badge" role="status">Carregando</span>'+icon('chevron')+'</summary><div class="integration-disclosure-body"><p role="status">Carregando os dados desta conexão…</p></div></details>').join('')+'</div>';
  const readSummary=(path,options)=>path==='/api/integrations/status'&&summaryRead?summaryRead.then(result=>{if(result.error)throw result.error;return result.value;}):api(path,options);
  const summary=await readIntegrationSummary(readSummary,{isCurrent:()=>navigation===getNavigationToken()&&paintToken===integrationPaintToken&&paintScope===integrationScopeKey()&&state.view==='meta'});
  const currentIntegration=()=>navigation===getNavigationToken()&&paintToken===integrationPaintToken&&paintScope===integrationScopeKey()&&state.view==='meta';
  if(!currentIntegration())return;
  const status=summary.meta||{connected:false,oauth_connected:false,oauth:{configured:false,lead_retrieval_enabled:false},ad_accounts_connected:0,pages_connected:0,lead_pages_subscribed:0};
  const google=summary.google||{connected:false,configured:false},adsStatus=summary.google_ads||null;
  const integrationErrors=summary.errors||[];let googleCalendarError='';
  document.querySelector('#view-meta').innerHTML = `<div class="section-head"><div><h2>Integrações</h2><p>Gerencie a Agenda, o Google Ads, a Meta e o WhatsApp deste cliente.</p></div></div>
  ${integrationErrors.length?`<div class="integration-load-warning">${icon('info')}<div><strong>Alguns dados não responderam agora</strong><span>${escapeHtml(integrationErrors.join(' · '))}. As demais conexões continuam disponíveis.</span></div><button class="ghost-button" id="retry-integrations">Tentar novamente</button></div>`:''}
  <section class="panel google-integration-card ${google.connected?'is-connected':''}"><div class="google-integration-icon integration-brand-logo"><img src="/assets/integrations/google-calendar.png" alt="Google Agenda" width="40" height="40"></div><div><p class="overline">Agenda</p><h3>${google.connected?'Google Agenda conectado':google.needs_reconnect?'Reconectar Google Agenda':'Conectar Google Agenda'}</h3><p>${google.connected?`Conta ${escapeHtml(google.email||'Google')} conectada. ${google.last_synced_at?`Última atualização ${relativeTime(google.last_synced_at)} · ${google.imported_events} evento(s).`:'A primeira sincronização será concluída automaticamente.'}`:google.needs_reconnect?'A autorização anterior expirou. Entre novamente para retomar a sincronização automática.':'Entre com seu e-mail Google uma vez; reuniões e compromissos aparecerão automaticamente no calendário.'}</p><div id="google-calendar-details"></div>${googleCalendarError||google.sync_error?`<small class="integration-error">${escapeHtml(googleCalendarError||google.sync_error)}</small>`:''}</div><div>${google.connected?`${google.needs_reconnect||googleCalendarError?'<button class="primary-button" id="connect-google">Reconectar Google</button>':'<button class="ghost-button" id="sync-google">Sincronizar agora</button><button class="ghost-button" id="connect-google">Revisar autorização</button>'}<button class="ghost-button" id="disconnect-google">Desconectar</button>`:`<button class="primary-button" id="connect-google" ${google.configured?'':'disabled'}>${google.needs_reconnect?'Reconectar Google':'Entrar com Google'}</button>${google.configured?'':'<small>Configuração do Google pendente no servidor.</small>'}`}</div></section>
  <section class="panel meta-login-card ${status.oauth_connected?'is-connected':''}"><div class="meta-login-icon integration-brand-logo"><img src="/assets/integrations/meta.svg" alt="Meta" width="44" height="30"></div><div><p class="overline">Meta · Facebook e Instagram</p><h3>${status.oauth_connected?'Conta Meta conectada':'Conectar Meta com um login'}</h3><p>${status.oauth_connected?`${status.business_scoped?'Acesso restrito à BM vinculada. Contas e páginas disponíveis nos detalhes abaixo.':`${status.ad_accounts_connected} conta(s) de anúncio e ${status.pages_connected} página(s) sincronizadas.`} Captação de leads: ${status.lead_pages_subscribed?'ativa em '+status.lead_pages_subscribed+' página(s)':status.oauth?.lead_retrieval_enabled?'pronta para ativar':status.own_app?.configured?'permissão ausente no token':'aguardando aprovação da Meta'}.`:'Entre com Facebook e escolha as contas de anúncio e páginas que deseja acompanhar.'}</p>${status.marketing_sync_error?`<small class="integration-error">Última tentativa: ${escapeHtml(status.marketing_sync_error)}</small>`:''}</div><div><button class="primary-button" id="connect-meta-oauth" ${status.oauth?.configured?'':'disabled'}>${status.oauth_connected?'Reconectar Facebook':'Entrar com Facebook'}</button>${status.oauth_connected&&status.oauth?.lead_retrieval_enabled&&!status.lead_pages_subscribed?'<button class="ghost-button" id="activate-meta-leads">Ativar leads dos formulários</button>':''}${!status.oauth?.configured?'<small>OAuth da Meta pendente no servidor.</small>':!status.oauth?.lead_retrieval_enabled?'<small>A conexão básica segue funcionando. Para captar formulários, falta liberar leads_retrieval no aplicativo da Meta.</small>':status.lead_pages_subscribed?'<small>Novos formulários entram automaticamente em Contatos, Funis e Tarefas.</small>':'<small>Reconecte e ative as páginas após a aprovação.</small>'}</div></section>
  ${status.oauth_connected?'<section class="panel meta-assets"><p class="empty-inline">Os ativos serão carregados ao expandir esta integração.</p></section>':''}
  <details class="official-meta-details"><summary class="whatsapp-provider-heading"><span class="integration-brand-logo"><img src="/assets/integrations/whatsapp.svg" alt="WhatsApp" width="40" height="40"></span><span><strong>WhatsApp</strong><small>Mensagens e atendimento em tempo real</small></span><span class="stage-badge">${status.connected?'Conectado':'Não conectado'}</span>${icon('chevron')}</summary><div class="meta-layout"><section class="panel connection-setup"><div class="panel-header"><div><h3>Conexão do WhatsApp</h3><span>Credenciais isoladas por cliente e criptografadas</span></div>${icon('link')}</div>${status.connected ? `<div class="connected-account"><span class="conversation-avatar">${icon('check')}</span><div><strong>${escapeHtml(status.verified_name || 'WhatsApp Business')}</strong><p>${escapeHtml(status.display_phone_number || status.phone_number_id || '')} · Webhook ${status.webhooks_subscribed?'ativo':'pendente'} · Qualidade ${escapeHtml(status.quality_rating || 'não informada')}</p></div></div>` : ''}<p class="empty-inline">Fotos dos contatos: serão exibidas quando houver uma imagem cadastrada ou fornecida pela integração. A Cloud API da Meta não oferece consulta às fotos pessoais dos contatos.</p><form class="meta-config-form" id="meta-config-form"><label>Token permanente <input type="password" name="access_token" autocomplete="off" placeholder="${status.oauth_connected ? '•••••••• (manter atual)' : 'EAAG…'}"></label><div class="field-pair"><label>Phone Number ID<input name="phone_number_id" inputmode="numeric" placeholder="${escapeHtml(status.phone_number_id || 'ID do telefone')}"></label><label>Business Account ID<input name="business_account_id" inputmode="numeric" placeholder="${escapeHtml(status.business_account_id || 'ID da conta WABA')}"></label></div><label>App Secret<input type="password" name="app_secret" autocomplete="off" placeholder="${status.oauth_connected ? '•••••••• (configurado pela Atenva)' : 'Segredo do app'}"></label><div class="field-pair"><label>Token de verificação<input name="verify_token" autocomplete="off" placeholder="${status.verify_token_configured?'Configurado pela Atenva':'Frase secreta'}"></label><label>Versão da API<input name="api_version" value="${escapeHtml(status.api_version || 'v23.0')}"></label></div><div class="connection-form-actions"><button type="submit" class="primary-button">Salvar credenciais</button><button type="button" class="ghost-button" id="test-meta">Validar e ativar webhook</button>${state.user?.isMaster&&status.connected?'<button type="button" class="ghost-button" id="diagnose-whatsapp">Diagnosticar entrega</button>':''}</div><p id="whatsapp-diagnostics-result" class="empty-inline" role="status" hidden></p></form></section><section><div class="connection-guide-options"><button id="open-meta-tutorial"><b>▶ Tutorial explicado</b><span>Veja as etapas completas.</span></button><button id="open-meta-guided"><b>→ Conexão assistida</b><span>Siga com links e progresso salvo.</span></button></div></section></div></details>`;
  root.querySelector('.connection-setup')?.insertAdjacentHTML('afterbegin',whatsAppAuthorizationNotice(status));
  document.querySelector('.google-integration-card')?.insertAdjacentHTML('afterend',`<section class="panel integration-readiness"><div><p class="overline">Meta · liberação de produção</p><h3>${status.oauth?.tech_provider_approved?'Aprovação informada no ambiente':'Aprovação não confirmada'}</h3><p>${status.oauth?.tech_provider_approved?'O ambiente foi marcado como aprovado. Confirme as permissões e o status real no painel da Meta antes de conectar clientes.':'Não há aprovação de Tech Provider registrada no Atenva. Verifique a situação da empresa e do aplicativo no painel da Meta; a ausência dessa configuração não comprova reprovação.'}</p></div><div class="readiness-items"><span class="${status.oauth?.tech_provider_approved?'ready':'pending'}">${icon(status.oauth?.tech_provider_approved?'check':'clock')} Tech Provider · configuração</span><span class="${status.oauth?.lead_retrieval_enabled?'ready':'pending'}">${icon(status.oauth?.lead_retrieval_enabled?'check':'clock')} Lead Retrieval · configuração</span><span class="pending">${icon('clock')} Direct · instagram_manage_messages</span></div></section>`);
  document.querySelector('.google-integration-card')?.insertAdjacentHTML('afterend',googleAdsCard(adsStatus));
  document.querySelector('.meta-login-card').insertAdjacentHTML('afterend',instagramIntegrationCard(status));
  organizeIntegrationProviders({status,google,adsStatus,known:{meta:Boolean(summary.meta),google:Boolean(summary.google),google_ads:Boolean(summary.google_ads)}});
  const hydrated=new Set();
  const hydrate=async(key,force=false)=>{
    if(hydrated.has(key)&&!force)return;
    const current=()=>navigation===getNavigationToken()&&paintToken===integrationPaintToken&&paintScope===integrationScopeKey()&&state.view==='meta';
    const target=key==='agenda'?root.querySelector('#google-calendar-details'):root.querySelector('.meta-assets');
    if(!target||key==='agenda'&&!google.connected||key==='meta'&&!status.oauth_connected)return;
    target.innerHTML='<p class="empty-inline" role="status">Atualizando detalhes da conexão…</p>';
    try{
      const result=await integrationDetailReads.load(`${paintScope}:${key}`,async()=>{
        if(key==='agenda')return {calendars:await api('/api/integrations/google/calendars',{timeoutMs:12000,suppressSessionExpiry:true})};
        const result=await Promise.allSettled([api('/api/meta/pages',{timeoutMs:12000,suppressSessionExpiry:true}),api('/api/meta/businesses',{timeoutMs:12000,suppressSessionExpiry:true})]);
        return {pages:result[0].status==='fulfilled'?result[0].value:[],businesses:result[1].status==='fulfilled'?result[1].value:[],errors:result.filter(r=>r.status==='rejected').map(r=>r.reason.message)};
      },{force});
      if(!current())return;
      if(key==='agenda')target.innerHTML=`<div class="google-calendar-list">${result.calendars.map(calendar=>`<span><i style="background:${/^#[0-9a-f]{3,8}$/i.test(calendar.color)?calendar.color:'#4285f4'}"></i>${escapeHtml(calendar.name)}${calendar.primary?' · principal':''}</span>`).join('')}</div>`;
      else{target.outerHTML=metaAssetsMarkup(result.pages,result.businesses);bindMetaAssetActions();if(result.errors?.length)throw new Error(result.errors.join(' · '));}
      hydrated.add(key);
    }catch(error){if(!current())return;const host=key==='agenda'?root.querySelector('#google-calendar-details'):root.querySelector('.meta-assets');const notice=document.createElement('div');notice.className='integration-notice';notice.innerHTML=`<p>${escapeHtml(error.message)}</p><button type="button" class="ghost-button">Tentar novamente</button>`;if(key==='agenda')host.replaceChildren(notice);else host.append(notice);notice.querySelector('button').onclick=()=>hydrate(key,true);}
  };
  for(const key of ['agenda','meta']){const card=root.querySelector(`#integration-provider-${key}`);card?.addEventListener('toggle',()=>{if(card.open)void hydrate(key,forceDetails);});}
  if(expanded){const card=root.querySelector(`#integration-provider-${expanded}`);if(card)card.open=true;}

  const providerOnce=(key,load)=>{
    const provider=root.querySelector(`#integration-provider-${key}`);
    if(!provider)return;
    const start=()=>{
      if(!provider.open||!currentIntegration())return;
      provider.removeEventListener('toggle',start);
      void load();
    };
    provider.addEventListener('toggle',start);
    start();
  };
  if(summary.meta&&(state.user?.role==='admin'||state.user?.isMaster))providerOnce('meta',async()=>{
    try{
      const {ownMetaAppCard,bindOwnMetaApp}=await import('../meta-own-app.js?v=20261111.1');
      if(!currentIntegration()||!(state.user?.role==='admin'||state.user?.isMaster))return;
      const group=root.querySelector('.integration-meta-group');
      if(!group)return;
      group.insertAdjacentHTML('beforeend',ownMetaAppCard(status));
      if(options.openOwnApp)group.querySelector('.own-meta-app').open=true;
      bindOwnMetaApp({root,status,api,reload:async()=>{
        integrationDetailReads.clear();
        await renderMeta({expanded:'meta',openOwnApp:true});
      },isCurrent:currentIntegration});
    }catch(error){if(currentIntegration())toast('Configuração adicional indisponível',error.message,'error');}
  });
  if(status.own_app?.configured){const oauth=root.querySelector('#connect-meta-oauth');if(oauth)oauth.hidden=true;const readiness=root.querySelector('.integration-readiness');if(readiness)readiness.innerHTML='<div><h3>Aplicativo próprio deste cliente</h3><p>As credenciais pertencem à empresa. Confira as permissões e teste cada canal; a validação do token não confirma aprovação de produção.</p></div>';const authorize=root.querySelector('#authorize-instagram');if(authorize)authorize.hidden=true;}
  bindInstagramIntegration();
  bindGoogleAdsCard();
  const setup=root.querySelector('.connection-setup');
  if(setup){
    const manual=root.querySelector('#meta-config-form');
    if(manual)manual.hidden=true;
    providerOnce('whatsapp',async()=>{
      const loading=document.createElement('p');
      loading.setAttribute('role','status');
      loading.textContent='Carregando opções de conexão…';
      setup.prepend(loading);
      try{
        const onboarding=await import('../whatsapp-onboarding.js?v=20261107.2');
        if(!currentIntegration())return;
        loading.remove();
        if(manual)manual.hidden=false;
        whatsAppOnboardingView=onboarding.whatsAppOnboardingView;
        installOfficialWhatsAppConnect(status);
      }catch(error){
        if(!currentIntegration())return;
        loading.textContent='Não foi possível carregar as opções de conexão: '+error.message;
        const retry=document.createElement('button');
        retry.className='ghost-button';
        retry.textContent='Tentar novamente';
        retry.onclick=()=>renderMeta({expanded:'whatsapp'});
        setup.prepend(retry);
      }
    });
  }
  document.querySelector('#retry-integrations')?.addEventListener('click',()=>renderMeta());
  document.querySelector('#connect-google')?.addEventListener('click',async event=>{event.currentTarget.disabled=true;try{const result=await api('/api/integrations/google/start');location.href=result.url;}catch(error){toast('Não foi possível conectar',error.message,'error');event.currentTarget.disabled=false;}});
  document.querySelector('#sync-google')?.addEventListener('click',async event=>{event.currentTarget.disabled=true;try{const result=await api('/api/integrations/google/sync',{method:'POST',body:{},timeoutMs:45_000,suppressSessionExpiry:true});toast('Agendas sincronizadas',`${result.events} evento(s) de ${result.calendars} agenda(s) atualizados.`);await renderMeta();}catch(error){toast('Não foi possível sincronizar',error.message,'error');event.currentTarget.disabled=false;}});
  document.querySelector('#disconnect-google')?.addEventListener('click',async()=>{await api('/api/integrations/google/disconnect',{method:'POST',body:{}});state.googleIntegrationRevision=(state.googleIntegrationRevision||0)+1;integrationDetailReads.clear();toast('Agenda desconectada','Os eventos do Google deixaram de ser sincronizados.');renderMeta();});
  document.querySelector('#connect-meta-oauth')?.addEventListener('click',async event=>{event.currentTarget.disabled=true;try{const result=await api('/api/meta/oauth/start');location.href=result.url;}catch(error){toast('Não foi possível conectar',error.message,'error');event.currentTarget.disabled=false;}});
  document.querySelector('#activate-meta-leads')?.addEventListener('click',async event=>{event.currentTarget.disabled=true;try{const result=await api('/api/meta/leads/activate',{method:'POST',body:{}});toast('Captação de leads ativada',`${result.pages.filter(page=>page.leadWebhookSubscribed).length} página(s) conectada(s).`);await renderMeta();}catch(error){toast('Não foi possível ativar os leads',error.message,'error');event.currentTarget.disabled=false;}});
  bindMetaAssetActions();
  document.querySelector('#meta-config-form')?.addEventListener('submit', async event => { event.preventDefault(); const button = event.currentTarget.querySelector('[type=submit]'); button.disabled = true; try { await api('/api/meta/config', { method: 'PUT', body: Object.fromEntries(new FormData(event.currentTarget)) }); toast('Credenciais protegidas', 'Agora teste a conexão com a Meta.'); await renderMeta(); } catch (error) { toast('Não foi possível salvar', error.message, 'error'); } finally { button.disabled = false; } });
  document.querySelector('#test-meta')?.addEventListener('click', async event => { const button=event.currentTarget;button.disabled = true; try { const result = await api('/api/meta/test', { method: 'POST' }); if(!currentIntegration())return;toast('WhatsApp validado', `${result.verified_name || 'Conta'} validada com sucesso.`); await renderMeta(); } catch (error) { if(!currentIntegration())return;toast('Falha na conexão', error.message, 'error');if(error.code==='WHATSAPP_REAUTHORIZATION_REQUIRED')await renderMeta({expanded:'whatsapp'}); } finally { button.disabled = false; } });

  root.querySelector('#diagnose-whatsapp')?.addEventListener('click',async event=>{
    const button=event.currentTarget,result=root.querySelector('#whatsapp-diagnostics-result');
    button.disabled=true;
    result.hidden=false;
    result.textContent='Consultando o número e a assinatura na Meta…';
    try{
      const data=await api('/api/meta/whatsapp/diagnostics',{timeoutMs:15000});
      if(!currentIntegration()||!result.isConnected)return;
      const status=value=>value===true?'Confirmado':value===false?'Não confirmado':'Indisponível';
      result.textContent=`Número · ${status(data.phone_confirmed)}. Cloud API · ${status(data.cloud_api)}. WhatsApp Business do celular · ${status(data.business_app)}. Aplicativo inscrito no webhook · ${status(data.app_subscribed)}.`;
    }catch(error){if(currentIntegration()&&result.isConnected)result.textContent=error.message;}
    finally{if(button.isConnected)button.disabled=false;}
  });

  document.querySelector('#open-meta-tutorial')?.addEventListener('click', openMetaTutorial);
  document.querySelector('#open-meta-guided')?.addEventListener('click', openGuidedSetup);
}

function metaAssetsMarkup(metaPages=[],metaBusinesses=[]){return `<section class="panel meta-assets"><div class="panel-header"><div><h3>Portfólios empresariais e ativos</h3><span>Veja a BM vinculada e somente os ativos permitidos para esta empresa.</span></div><button class="ghost-button" id="refresh-meta-assets">${icon('refresh')} Atualizar ativos</button></div><div class="meta-business-list">${metaBusinesses.map(business=>`<button type="button" data-meta-business="${business.id}" ${business.active?'disabled':''} class="${business.active?'active':''}"><span><strong>${escapeHtml(business.name)}</strong><small>${escapeHtml(business.verification_status||'Status não informado')}</small></span><b>${business.active?'Ativa':'Usar esta BM'}</b></button>`).join('')||'<p class="empty-inline">Nenhuma BM foi liberada para este login.</p>'}</div><div class="meta-page-list">${metaPages.map(page=>`<article><div><strong>${escapeHtml(page.name)}</strong><span>${escapeHtml(page.category||'Página')} ${page.instagram?`· @${escapeHtml(page.instagram.username||page.instagram.name||'Instagram')}`:''}</span></div><button class="ghost-button" data-meta-page="${page.id}">Ver formulários</button></article>`).join('')||'<p class="empty-inline">Nenhuma página foi liberada para este login.</p>'}</div><div id="meta-form-list"></div></section>`;}
function bindMetaAssetActions(){
  document.querySelector('#refresh-meta-assets')?.addEventListener('click',async event=>{event.currentTarget.disabled=true;try{await api('/api/meta/marketing/sync',{method:'POST',body:{},timeoutMs:45_000});toast('Ativos atualizados','Contas, páginas e métricas foram sincronizadas.');await renderMeta({expanded:'meta',forceDetails:true});}catch(error){toast('Falha ao atualizar',error.message,'error');event.currentTarget.disabled=false;}});
  document.querySelectorAll('[data-meta-business]').forEach(button=>button.addEventListener('click',async()=>{try{await api('/api/meta/businesses/active',{method:'PUT',body:{business_id:button.dataset.metaBusiness}});toast('BM atualizada','O portfólio empresarial foi definido como ativo.');await renderMeta({expanded:'meta',forceDetails:true});}catch(error){toast('Não foi possível alterar a BM',error.message,'error');}}));
  document.querySelectorAll('[data-meta-page]').forEach(button=>button.addEventListener('click',async()=>{
    const host=document.querySelector('#meta-form-list');host.innerHTML='<p>Carregando formulários…</p>';
    try{
      const pageId=button.dataset.metaPage;const forms=await api(`/api/meta/lead-forms?page_id=${encodeURIComponent(pageId)}`);
      host.innerHTML=`<div class="meta-form-grid">${forms.map(form=>`<article><strong>${escapeHtml(form.name)}</strong><span>${escapeHtml(form.status||'ativo')} · ${Number(form.leads_count||0)} leads</span><button type="button" class="ghost-button" data-meta-form-sync="${escapeHtml(String(form.id))}">Sincronizar leads</button><small role="status" data-meta-form-result></small></article>`).join('')||'<p class="empty-inline">Nenhum formulário nesta página.</p>'}</div>`;
      host.querySelectorAll('[data-meta-form-sync]').forEach(sync=>sync.addEventListener('click',async()=>{
        sync.disabled=true;const resultHost=sync.closest('article').querySelector('[data-meta-form-result]');
        resultHost.textContent='Importando leads deste formulário…';
        try{
          const result=await api('/api/meta/lead-forms/sync',{method:'POST',body:{page_id:pageId,form_id:sync.dataset.metaFormSync,after:sync.dataset.nextCursor||''},timeoutMs:120_000});
          sync.dataset.nextCursor=result.next_cursor||'';sync.textContent=result.next_cursor?'Importar próximo lote':'Sincronizar leads';
          resultHost.textContent=`${result.processed} lead(s) importado(s) · ${result.duplicates} já existente(s).${result.next_cursor?' Há mais leads para importar.':''}`;
          toast('Leads sincronizados','Confira os contatos, oportunidades e tarefas nesta empresa.');
        }catch(error){resultHost.textContent=error.message;toast('Não foi possível importar',error.message,'error');}finally{sync.disabled=false;}
      }));
    }catch(error){host.innerHTML=`<p class="integration-error">${escapeHtml(error.message)}</p>`;}
  }));

}

let facebookSdkPromise = null;
function loadFacebookSdk(appId, apiVersion = 'v26.0') {
  if (window.FB) { window.FB.init({ appId, cookie:true, xfbml:false, version:apiVersion }); return Promise.resolve(window.FB); }
  if (facebookSdkPromise) return facebookSdkPromise.then(FB=>{FB.init({ appId, cookie:true, xfbml:false, version:apiVersion });return FB;});
  facebookSdkPromise = new Promise((resolve, reject) => {
    window.fbAsyncInit = () => { window.FB.init({ appId, cookie:true, xfbml:false, version:apiVersion }); resolve(window.FB); };
    const timeout=setTimeout(()=>reject(new Error('O login da Meta não carregou. Permita os scripts do Facebook neste site e tente novamente.')),12_000);
    const initialized=window.fbAsyncInit;
    window.fbAsyncInit=()=>{clearTimeout(timeout);initialized();};
    const script=document.createElement('script');script.id='facebook-jssdk';script.async=true;script.defer=true;script.crossOrigin='anonymous';script.src='https://connect.facebook.net/pt_BR/sdk.js';script.onerror=()=>{clearTimeout(timeout);reject(new Error('Não foi possível carregar o login seguro da Meta.'));};
    document.head.append(script);
  }).catch(error=>{facebookSdkPromise=null;document.querySelector('#facebook-jssdk')?.remove();throw error;});
  return facebookSdkPromise;
}

function chooseWhatsAppOnboardingMode(FB, configId) {
  return new Promise((resolve,reject)=>{
    if(!document.querySelector('link[data-whatsapp-onboarding-style]')){
      const stylesheet=document.createElement('link');stylesheet.rel='stylesheet';stylesheet.href='/whatsapp-onboarding.css';stylesheet.dataset.whatsappOnboardingStyle='true';document.head.append(stylesheet);
    }
    const overlay=document.createElement('div');overlay.className='whatsapp-onboarding-overlay';
    overlay.innerHTML=`<section class="whatsapp-onboarding-dialog" role="dialog" aria-modal="true" aria-labelledby="whatsapp-onboarding-title">
      <button type="button" class="modal-close" aria-label="Fechar">×</button>
      <header><span class="whatsapp-brand-mark">${icon('whatsapp')}</span><div><span>WhatsApp Business</span><small>Conexão oficial da Meta</small></div></header>
      <ol class="onboarding-steps"><li class="active"><b>1</b>Selecionar conexão</li><li><b>2</b>Conectar Facebook</li><li><b>3</b>Finalizar configuração</li></ol>
      <div class="onboarding-choice"><h2 id="whatsapp-onboarding-title">Qual WhatsApp você usa?</h2><p>Escolha como deseja conectar o número ao Atenva.</p>
        <button type="button" data-onboarding-mode="coexistence"><span>${icon('whatsapp')}</span><div><strong>Aplicativo WhatsApp Business</strong><small>Continue usando o app no celular e sincronize as conversas com o Atenva.</small></div><em>Recomendado</em></button>
        <button type="button" data-onboarding-mode="cloud_api"><span>${icon('link')}</span><div><strong>Número exclusivo para API</strong><small>Use um número novo ou migrado exclusivamente pela Cloud API.</small></div></button>
      </div>
    </section>`;
    const close=()=>{overlay.remove();resolve(null);};overlay.querySelector('.modal-close').addEventListener('click',close);overlay.addEventListener('click',event=>{if(event.target===overlay)close();});
    overlay.querySelectorAll('[data-onboarding-mode]').forEach(button=>button.addEventListener('click',()=>{const mode=button.dataset.onboardingMode;overlay.remove();embeddedSignupResult(FB,configId,mode).then(resolve,reject);}));
    document.body.append(overlay);
  });
}

function embeddedSignupResult(FB, configId, onboardingType='cloud_api') {
  return new Promise((resolve, reject) => {
    let authorizationCode='';let signupData=null;let settled=false;
    const finish=()=>{if(!settled&&authorizationCode&&signupData){settled=true;cleanup();resolve({code:authorizationCode,...signupData});}};
    const cleanup=()=>{window.removeEventListener('message',listener);clearTimeout(timeout);};
    const listener=event=>{
      try{const origin=new URL(event.origin);const host=origin.hostname;if(origin.protocol!=='https:'||!(host==='facebook.com'||host.endsWith('.facebook.com')))return;}catch{return;}
      let payload=event.data;try{if(typeof payload==='string')payload=JSON.parse(payload);}catch{return;}
      if(payload?.type!=='WA_EMBEDDED_SIGNUP')return;
      if(['FINISH','FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING'].includes(payload.event)){signupData={waba_id:String(payload.data?.waba_id||''),phone_number_id:String(payload.data?.phone_number_id||''),onboarding_type:payload.event==='FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING'?'coexistence':onboardingType};finish();}
      else if(['CANCEL','ERROR'].includes(payload.event)){settled=true;cleanup();reject(new Error(payload.event==='CANCEL'?'Conexão cancelada antes da conclusão.':payload.data?.error_message||'A Meta não concluiu a configuração do WhatsApp.'));}
    };
    window.addEventListener('message',listener);
    const timeout=setTimeout(()=>{if(!settled){settled=true;cleanup();reject(new Error('A conexão não foi concluída em 10 minutos. Abra novamente para continuar.'));}},600_000);
    try{FB.login(response=>{
      authorizationCode=String(response?.authResponse?.code||'');
      if(!authorizationCode&&!settled){settled=true;cleanup();reject(new Error('O login foi fechado ou não autorizou o WhatsApp.'));return;}
      finish();
    },{config_id:configId,response_type:'code',override_default_response_type:true,extras:{setup:{},...(onboardingType==='coexistence'?{featureType:'whatsapp_business_app_onboarding'}:{}),sessionInfoVersion:'3'}});}catch(error){settled=true;cleanup();reject(error);}
  });
}

function installOfficialWhatsAppConnect(status) {
  if(!document.querySelector('link[data-whatsapp-onboarding-style]')){const stylesheet=document.createElement('link');stylesheet.rel='stylesheet';stylesheet.href='/whatsapp-onboarding.css?v=20261107.2';stylesheet.dataset.whatsappOnboardingStyle='true';document.head.append(stylesheet);}
  const setup=document.querySelector('.connection-setup');const form=document.querySelector('#meta-config-form');if(!setup)return;
  const isMaster=Boolean(state.user?.isMaster);const automaticReady=Boolean(status.oauth?.embedded_signup_configured);const productionReady=Boolean(status.oauth?.embedded_signup_production_ready);const onboarding=whatsAppOnboardingView(status,{isMaster});const canLaunchSignup=onboarding.canLaunchSignup;const box=document.createElement('div');box.className=`embedded-signup-box ${canLaunchSignup||status.connected?'':'is-pending'}`;box.innerHTML=onboarding.html;
  if(form)form.before(box);else setup.append(box);
  if(form&&isMaster){const advanced=document.createElement('details');advanced.className='manual-meta-config';advanced.open=!automaticReady&&!status.connected;advanced.innerHTML='<summary>Configuração manual · suporte Atenva</summary>';form.before(advanced);advanced.append(form);}else form?.remove();
  if(isMaster||state.user?.role==='admin'||['owner','admin'].includes(state.user?.companyRole)){
    const direct=document.createElement('details');direct.className='whatsapp-direct-option manual-meta-config';
    direct.innerHTML=`<summary>Configuração avançada · conta Cloud API existente</summary><p>Use somente se sua empresa já possui uma Cloud API configurada. Para cadastrar um WhatsApp novo, utilize o cadastro com Facebook acima.</p><button type="button" class="ghost-button" id="connect-whatsapp-direct">${icon('link')} Conectar conta oficial existente</button>`;
    setup.append(direct);direct.querySelector('button').addEventListener('click',openWhatsAppDirectConnect);
  }
  box.querySelector('#connect-whatsapp-official')?.addEventListener('click',async event=>{
    if(!canLaunchSignup)return;
    const button=event.currentTarget;button.disabled=true;button.textContent='Abrindo Meta…';
    try{
      const FB=await loadFacebookSdk(status.oauth.whatsapp_app_id||status.oauth.app_id,status.oauth.whatsapp_api_version||status.oauth.api_version);
      const result=await chooseWhatsAppOnboardingMode(FB,status.oauth.business_login_config_id);if(!result){button.disabled=false;button.textContent=status.connected?'Adicionar outro número':productionReady?'Conectar com Facebook':'Testar com administrador do app';return;}
      button.textContent='Ativando webhook…';
      const connected=await api('/api/meta/whatsapp/embedded-signup',{method:'POST',body:result,timeoutMs:45_000});
      toast('WhatsApp oficial conectado',`${connected.verified_name||'Número'} está em tempo real e ${connected.initial_sync?.synced?'as métricas já foram atualizadas':'a atualização automática continuará em segundo plano'}.`);
      await loadHealth();await renderMeta();
    }catch(error){toast('Não foi possível conectar',error.message,'error');button.disabled=false;button.textContent=status.connected?'Reconectar número':'Entrar com Facebook';}
  });
  box.querySelectorAll('[data-whatsapp-number]').forEach(button=>button.addEventListener('click',async()=>{if(button.classList.contains('active'))return;try{await api('/api/meta/whatsapp/numbers/active',{method:'PUT',body:{phone_number_id:button.dataset.whatsappNumber}});toast('Número de envio alterado','As próximas mensagens sairão pelo número selecionado.');await renderMeta();}catch(error){toast('Não foi possível alterar o número',error.message,'error');}}));
}

function openWhatsAppDirectConnect() {
  const scope=integrationScopeKey(),navigation=getNavigationToken(),paint=integrationPaintToken;
  return openOfficialWhatsAppDirectConnect({api,icon,document,openModal,closeModals,toast,
    isCurrent:()=>scope===integrationScopeKey()&&navigation===getNavigationToken()&&paint===integrationPaintToken&&state.view==='meta',
    onConnected:async()=>{integrationDetailReads.clear();await loadHealth();if(scope===integrationScopeKey()&&navigation===getNavigationToken()&&state.view==='meta')await renderMeta({expanded:'whatsapp'});}});
}


return {renderMeta,renderChannels,animateMetrics,closeChannels(){metaReportCleanup();metaReportCleanup=()=>{};},reset(){channelScope='';channelProvider='meta';channelPaintVersion++;googleChannelPaintVersion++;metaAdsPaintVersion++;integrationPaintToken++;integrationDetailReads.clear();metaReportCleanup();metaReportCleanup=()=>{};}};
}

// The same official connection flow is available from the tenant's administration.
// Credentials stay only in this temporary form and the scoped API request.
export function openOfficialWhatsAppDirectConnect({api,icon,document=globalThis.document,openModal,closeModals,toast,isCurrent=()=>true,onConnected=async()=>{}}) {
  if(!isCurrent())return null;
  const host=document.querySelector('#detail-modal-content');
  if(!host)return null;
  host.innerHTML=`<div class="modal-icon">${icon('whatsapp')}</div><p class="overline">WhatsApp oficial · sua conta</p><h2>Conectar o número da empresa</h2><p>Use as credenciais do aplicativo Meta que já administra esse número na Cloud API. O número precisa estar cadastrado e verificado na Meta.</p><form id="whatsapp-direct-form" class="direct-whatsapp-form">
    <label>App ID<input name="app_id" inputmode="numeric" pattern="[0-9]+" required autocomplete="off" placeholder="ID do aplicativo da sua empresa" /></label>
    <div class="form-grid-two"><label>ID do número<input name="phone_number_id" inputmode="numeric" pattern="[0-9]+" required autocomplete="off" placeholder="Phone Number ID" /></label><label>ID da conta WhatsApp<input name="business_account_id" inputmode="numeric" pattern="[0-9]+" required autocomplete="off" placeholder="WhatsApp Business Account ID" /></label></div>
    <label>Token de acesso<input type="password" name="access_token" required autocomplete="new-password" placeholder="Token com as permissões do WhatsApp" /></label>
    <label>Chave secreta do aplicativo<input type="password" name="app_secret" required autocomplete="new-password" placeholder="App Secret do mesmo aplicativo" /></label>
    <details><summary>Onde encontro esses dados?</summary><p>No <a href="https://developers.facebook.com/apps/" target="_blank" rel="noopener noreferrer">painel de aplicativos da Meta</a>, abra seu aplicativo → WhatsApp → Configuração da API para consultar os IDs. O token deve permitir whatsapp_business_management e whatsapp_business_messaging. A chave secreta fica em Configurações → Básico. Prefira um token permanente de usuário do sistema.</p></details>
    <div class="admin-scope-note">${icon('info')} Ao conectar, o Atenva passará a receber os eventos dessa conta WhatsApp. A IA fica pausada até você ativá-la. Credenciais são armazenadas criptografadas apenas no ambiente desta empresa.</div>
    <p class="login-error" id="whatsapp-direct-error" role="alert" hidden></p>
    <div class="modal-actions"><button type="button" class="ghost-button" id="cancel-whatsapp-direct">Cancelar</button><button class="primary-button" type="submit">Validar e conectar</button></div></form>`;
  const form=host.querySelector('#whatsapp-direct-form'),overlay=document.querySelector('#detail-modal');
  let busy=false,closed=false;
  const ownsForm=()=>host.isConnected&&host.querySelector('#whatsapp-direct-form')===form;
  const current=()=>!closed&&isCurrent()&&ownsForm()&&(!overlay||!overlay.hidden);
  const clearSecrets=()=>form.reset();
  const dispose=()=>{closed=true;observer?.disconnect();clearSecrets();};
  const close=()=>{const owns=ownsForm();dispose();if(owns)closeModals();};
  const observer=typeof MutationObserver==='function'&&overlay?new MutationObserver(()=>{if(overlay.hidden||!ownsForm())dispose();}):null;
  openModal('detail-modal');
  observer?.observe(overlay,{attributes:true,attributeFilter:['hidden'],childList:true,subtree:true});
  host.querySelector('#cancel-whatsapp-direct').onclick=close;
  form.onsubmit=async event=>{
    event.preventDefault();if(busy||!current())return;
    const button=form.querySelector('[type=submit]'),errorBox=host.querySelector('#whatsapp-direct-error'),body=Object.fromEntries(new FormData(form));
    busy=true;form.querySelectorAll('input,button[type=submit]').forEach(input=>input.disabled=true);button.textContent='Validando conta e webhook…';errorBox.hidden=true;
    try{
      const result=await api('/api/meta/whatsapp/direct-connect',{method:'POST',body,timeoutMs:90_000});
      if(!current()){dispose();return;}
      close();toast('Conta oficial conectada',result.next_step);
      try{if(isCurrent())await onConnected(result);}catch(error){if(isCurrent())toast('Conexão salva',`Não foi possível atualizar a lista: ${error.message}`,'error');}
    }catch(error){if(current()){errorBox.textContent=error.message;errorBox.hidden=false;form.querySelectorAll('input,button[type=submit]').forEach(input=>input.disabled=false);button.textContent='Validar e conectar';}else dispose();}
    finally{busy=false;}
  };
  return {close};
}

