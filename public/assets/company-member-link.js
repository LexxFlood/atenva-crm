const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const usable=company=>company.can_link_existing!==false&&!company.deleted_at&&(company.status==='active'||company.status==='trial'&&(!company.trial_ends_at||Date.parse(company.trial_ends_at)>Date.now()));

export function openCompanyMemberLink({host,overlay,api,isCurrent,open,close,onLinked,icon=()=>'',toast=()=>{},companyId,companyName,companies,platform=false}){
 const requestId=crypto.randomUUID(),choices=platform?(companies||[]).filter(usable):[];
 if(!platform&&(!Number.isSafeInteger(Number(companyId))||Number(companyId)<1))throw Error('Selecione a organização antes de adicionar o acesso.');
 const organizationField=platform?`<label>Organização<select name="company_id" required><option value="">Selecione a organização</option>${choices.map(company=>`<option value="${Number(company.id)}" ${Number(company.id)===Number(companyId)?'selected':''}>${escape(company.name)}</option>`).join('')}</select></label>`:`<p>Organização: <strong>${escape(companyName)}</strong></p>`;
 host.innerHTML=`<div class="modal-icon">${icon('users')}</div><h2>Adicionar acesso existente</h2><p>Informe o e-mail que a pessoa já usa na Atenva. Ela manterá o mesmo login, senha e acesso às outras organizações.</p><form id="company-member-link-form">${organizationField}<label>E-mail do acesso existente<input name="email" type="email" autocomplete="off" maxlength="254" placeholder="nome@empresa.com" required></label><label>Nível nesta organização<select name="role"><option value="agent">Atendente</option><option value="manager">Gestor</option><option value="admin">Administrador</option></select></label><p>O nível escolhido vale somente para esta organização. Os dados e as permissões das outras contas permanecem separados.</p>${platform&&!choices.length?'<p role="status">Nenhuma organização disponível para receber o acesso.</p>':''}<p data-company-member-error role="alert" hidden></p><div class="modal-actions"><button type="button" class="ghost-button" data-cancel-member-link>Cancelar</button><button type="submit" class="primary-button" ${platform&&!choices.length?'disabled':''}>Adicionar acesso</button></div></form>`;
 const form=host.querySelector('#company-member-link-form'),submit=form.querySelector('[type=submit]'),error=form.querySelector('[data-company-member-error]');
 let saving=false;
 const displayed=()=>isCurrent()&&form.isConnected&&!overlay.hidden;
 form.querySelector('[data-cancel-member-link]').onclick=close;
 form.onsubmit=async event=>{
  event.preventDefault();
  if(saving||!displayed()||!form.reportValidity())return;
  const target=Number(platform?form.elements.company_id.value:companyId);
  if(!Number.isSafeInteger(target)||target<1||platform&&!choices.some(company=>Number(company.id)===target))return;
  const body={email:form.elements.email.value.trim().toLowerCase(),role:form.elements.role.value,confirm_existing:true,creation_request_id:requestId};
  const fields=[...form.querySelectorAll('input,select')];
  saving=true;submit.disabled=true;submit.textContent='Adicionando acesso…';fields.forEach(field=>field.disabled=true);form.setAttribute('aria-busy','true');error.hidden=true;
  try{
   const result=await api(platform?`/api/platform/companies/${target}/memberships`:'/api/company/memberships',{method:'POST',body});
   if(!isCurrent())return;
   if(!result?.linked||Number(result.membership?.company_id)!==target)throw Error('Não foi possível confirmar o acesso. Tente novamente.');
   if(displayed())close();
   toast(result.already_member?'Acesso já disponível':'Acesso adicionado',`A pessoa já pode alternar para ${platform?choices.find(company=>Number(company.id)===target)?.name:companyName} usando o login atual.`);
   await onLinked?.(result.membership);
  }catch(problem){if(displayed()){error.textContent=problem.message||'Não foi possível adicionar o acesso.';error.hidden=false;}}
  finally{saving=false;if(form.isConnected){submit.disabled=platform&&!choices.length;submit.textContent='Adicionar acesso';fields.forEach(field=>field.disabled=false);form.removeAttribute('aria-busy');}}
 };
 open();
}
