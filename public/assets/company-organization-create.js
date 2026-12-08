export function openOrganizationCreate({host,overlay,api,isCurrent,open,close,onCreated,onOpen,icon=()=>'',toast=()=>{}}){
 const requestId=crypto.randomUUID();
 host.innerHTML=`<div class="modal-icon">${icon('plus')}</div><p class="overline">Nova conta</p><h2>Adicionar nova organização</h2><p>Uma organização reúne os negócios, pessoas, empresas, conversas, equipe e configurações de uma conta.</p><p>Você será administrador usando seu login atual. Os dados e as integrações serão separados das outras organizações.</p><form id="organization-create-form"><label>Nome da organização<input name="name" minlength="2" maxlength="120" autocomplete="organization" required placeholder="Digite o nome da nova organização"></label><p class="organization-create-note">A nova organização começa com um período de teste independente de 14 dias, como no cadastro inicial da Atenva.</p><p data-organization-error role="alert" hidden></p><div class="modal-actions"><button type="button" class="ghost-button" data-cancel-organization>Cancelar</button><button type="submit" class="primary-button">Criar organização</button></div></form>`;
 const form=host.querySelector('#organization-create-form'),submit=form.querySelector('[type=submit]'),error=form.querySelector('[data-organization-error]');
 let saving=false;
 const displayed=()=>isCurrent()&&form.isConnected&&!overlay.hidden;
 form.querySelector('[data-cancel-organization]').onclick=close;
 form.onsubmit=async event=>{
  event.preventDefault();
  if(saving||!displayed()||!form.reportValidity())return;
  saving=true;submit.disabled=true;submit.textContent='Criando organização…';form.setAttribute('aria-busy','true');error.hidden=true;
  try{
   const result=await api('/api/company/organizations',{method:'POST',body:{name:form.elements.name.value.trim(),creation_request_id:requestId}});
   if(!isCurrent())return;
   const company=result?.company;
   if(!result?.created||!Number.isSafeInteger(company?.id)||company.id<1)throw Error('Não foi possível confirmar a criação. Tente novamente.');
   // Refresh the selector even if the dialog was closed while the write ran.
   await onCreated(company);
   if(!displayed())return;
   host.innerHTML=`<div class="modal-icon">${icon('check')}</div><h2>Organização criada</h2><p data-created-organization-name></p><p>Seu login já é administrador desta organização. Você pode alternar entre suas contas pelo menu do perfil.</p><div class="modal-actions"><button type="button" class="ghost-button" data-close-organization>Concluir</button><button type="button" class="primary-button" data-open-created-organization>Abrir organização</button></div>`;
   host.querySelector('[data-created-organization-name]').textContent=company.name;
   host.querySelector('[data-close-organization]').onclick=close;
   const openButton=host.querySelector('[data-open-created-organization]');
   openButton.onclick=async()=>{
    if(openButton.disabled||!isCurrent())return;
    openButton.disabled=true;
    try{if(await onOpen(company.id))close();}
    catch(problem){if(isCurrent())toast('Não foi possível abrir a organização',problem.message,'error');}
    finally{if(openButton.isConnected)openButton.disabled=false;}
   };
   open();
  }catch(problem){
   if(displayed()){error.textContent=problem.message||'Não foi possível criar a organização. Tente novamente.';error.hidden=false;}
  }finally{
   saving=false;
   if(form.isConnected){submit.disabled=false;submit.textContent='Criar organização';form.removeAttribute('aria-busy');}
  }
 };
 open();
}
