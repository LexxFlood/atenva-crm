import {normalizeFormDomain} from '../public/assets/form-publishing.js';
import {routedFormFields} from '../public/assets/form-policy.js';
import {randomUUID} from 'node:crypto';
import {all,get,run,transaction,asJson} from './db.js';

const fail=(message,statusCode=400)=>{throw Object.assign(new Error(message),{statusCode});};
const text=(value,max=200)=>String(value??'').trim().slice(0,max);
const types=new Set(['text','textarea','email','tel','number','date','select','radio','checkbox']);
const safeUrl=value=>{if(!value)return '';try{const u=new URL(String(value));if(u.protocol!=='https:')fail('Use um link HTTPS válido.');return u.href;}catch{fail('Use um link HTTPS válido.');}};
const color=(value,fallback)=>/^#[\da-f]{6}$/i.test(value||'')?value:fallback;
export function normalizeForm(input) {
  if(!input||typeof input!=='object'||Array.isArray(input))fail('Configuração inválida.');
  const fields=input.fields;
  if(!Array.isArray(fields)||!fields.length||fields.length>50)fail('Use entre 1 e 50 perguntas.');
  const ids=new Set(),maps=new Set();
  const normalized=fields.map(field=>{
    if(!field||!types.has(field.type))fail('Tipo de pergunta inválido.');
    const id=text(field.id,80),label=text(field.label,250);
    if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id)||ids.has(id)||!label)fail('Cada pergunta precisa de identificador único e título.');
    ids.add(id);
    const mapping=['name','email','phone','company'].includes(field.mapping)?field.mapping:'';
    if(mapping&&maps.has(mapping))fail('Associe cada propriedade do contato a uma única pergunta.');
    if(mapping)maps.add(mapping);
    const options=Array.isArray(field.options)?[...new Set(field.options.map(v=>text(v,200)).filter(Boolean))]:[];
    if(['select','radio'].includes(field.type)&&(!options.length||options.length>30))fail('Informe de 1 a 30 opções.');
    let condition={enabled:false};if(field.condition?.enabled){const source=fields.slice(0,fields.indexOf(field)).find(f=>f.id===field.condition.fieldId);if(!source||!['select','radio'].includes(source.type)||!source.options?.includes(field.condition.equals))fail('A lógica deve usar uma alternativa de uma pergunta anterior.');condition={enabled:true,fieldId:source.id,equals:text(field.condition.equals,200)};}
    const branches={};if(field.type==='select'&&field.branches&&typeof field.branches==='object'){for(const option of options){const target=field.branches[option];if(!target)continue;if(target!=='end'&&!fields.slice(fields.indexOf(field)+1).some(f=>f.id===target))fail('Cada alternativa deve levar a uma pergunta posterior ou ao agradecimento.');branches[option]=target;}}
    return {branches,condition,id,label,type:field.type,required:field.required===true,placeholder:text(field.placeholder),options:['select','radio'].includes(field.type)?options:[],mapping};
  });
  const backgroundType=['color','gradient','image'].includes(input.backgroundType)?input.backgroundType:'color';
  const backgroundImage=String(input.backgroundImage||'');
  if(backgroundImage&&(!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(backgroundImage)||backgroundImage.length>2000000))fail('Envie uma imagem PNG, JPG ou WebP de até 1,5 MB após otimização.');
  let address;try{address=input.publicOrigin?new URL(normalizeFormDomain(input.publicOrigin)):null;}catch(error){fail(error.message);}
  const publicPath=(address&&address.pathname!=='/'?address.pathname:String(input.publicPath||'')).replace(/\/+$/,'');
  if(publicPath&&!address)fail('Informe o domínio do formulário.');
  if(publicPath&&(publicPath.length>240||!/^\/(?:[A-Za-z0-9_%~-]+\/?)*$/.test(publicPath)))fail('Caminho do formulário inválido.');
  const opacity=key=>input[key]===undefined?100:Math.max(0,Math.min(100,Number(input[key])||0));
  return {imageOverlayColor:input.imageOverlayColor==='black'?'black':'white',imageOverlayOpacity:input.imageOverlayOpacity===undefined?53:opacity('imageOverlayOpacity'),primaryOpacity:opacity('primaryOpacity'),textOpacity:opacity('textOpacity'),backgroundOpacity:opacity('backgroundOpacity'),gradientOpacity:opacity('gradientOpacity'),gradientMode:input.gradientMode==='radial'?'radial':'linear',logicEnabled:typeof input.logicEnabled==='boolean'?input.logicEnabled:undefined,backgroundType,backgroundImage,gradientColor:color(input.gradientColor,'#b8e3cb'),gradientAngle:Number.isFinite(Number(input.gradientAngle))?Math.max(0,Math.min(360,Number(input.gradientAngle))):135,title:text(input.title)||'Vamos conversar?',description:text(input.description,2000),button:text(input.button,60)||'Enviar',thankYou:text(input.thankYou,2000)||'Obrigado! Recebemos suas respostas.',layout:input.layout==='steps'?'steps':'classic',primaryColor:color(input.primaryColor,'#234c3a'),backgroundColor:color(input.backgroundColor,'#f4f6f2'),textColor:color(input.textColor,'#182a22'),font:typeof input.font==='string'&&/^[\p{L}\p{N} -]{1,80}$/u.test(input.font)?input.font:'sans-serif',imageUrl:safeUrl(input.imageUrl),videoUrl:safeUrl(input.videoUrl),thankYouButton:text(input.button,60)||'Enviar',buttonUrl:safeUrl(input.buttonUrl),publicOrigin:address?.origin||'',publicPath,createContact:input.createContact===true,fields:normalized};
}
function owned(id,companyId){const form=get('SELECT * FROM crm_forms WHERE id=? AND company_id=?',[id,companyId]);if(!form)fail('Formulário não encontrado.',404);return form;}
function serialize(row){return {...row,config:asJson(row.config),published_config:row.published_config?asJson(row.published_config):null,is_template:Boolean(row.is_template)};}
export function formsApi(method,path,body,context,searchParams=new URLSearchParams()) {
  const companyId=context?.user?.companyId;if(!companyId)fail('Selecione uma empresa.',403);
  if(path==='/api/forms/palette'){
    const key=`forms:palette:${companyId}`;
    const colors=asJson(get('SELECT value FROM settings WHERE key=?',[key])?.value,[]);
    if(method==='GET')return colors;
    if(method==='POST'){
      if(!/^#[0-9a-f]{6}$/i.test(body.color||''))fail('Informe uma cor no formato #RRGGBB.');
      const next=[String(body.color).toLowerCase(),...colors.filter(c=>c!==String(body.color).toLowerCase())].slice(0,40);
      run('INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[key,JSON.stringify(next)]);return next;
    }
    fail('Método não permitido.',405);
  }
  if(path==='/api/forms'){
    if(method==='GET'){
      if(searchParams.get('summary')==='1')return all(`SELECT f.id,f.company_id,f.name,f.status,f.is_template,f.created_at,f.updated_at,
        json_extract(f.config,'$.layout') AS layout,COALESCE(json_array_length(f.config,'$.fields'),0) AS question_count,
        json_object('publicOrigin',json_extract(f.config,'$.publicOrigin'),'publicPath',json_extract(f.config,'$.publicPath')) AS config,
        CASE WHEN f.published_config IS NULL THEN NULL ELSE json_object('publicOrigin',json_extract(f.published_config,'$.publicOrigin'),'publicPath',json_extract(f.published_config,'$.publicPath')) END AS published_config,
        (SELECT COUNT(*) FROM crm_form_responses r WHERE r.form_id=f.id) AS response_count
        FROM crm_forms f WHERE company_id=? ORDER BY updated_at DESC`,[companyId]).map(serialize);
      return all(`SELECT f.*, (SELECT COUNT(*) FROM crm_form_responses r WHERE r.form_id=f.id) AS response_count FROM crm_forms f WHERE company_id=? ORDER BY updated_at DESC`,[companyId]).map(serialize);
    }
    if(method==='POST'){
      const config=normalizeForm(body.config),id=randomUUID();
      run('INSERT INTO crm_forms(id,company_id,name,config,is_template) VALUES (?,?,?,?,?)',[id,companyId,text(body.name,120)||config.title,JSON.stringify(config),body.is_template===true?1:0]);
      return serialize(owned(id,companyId));
    }
  }
  const match=path.match(/^\/api\/forms\/([a-f0-9-]{36})(?:\/(publish|pause|duplicate|responses))?$/);
  if(!match)fail('Rota não encontrada.',404);
  const [,id,action]=match;
  if(action==='responses'&&method==='GET'){
    if(!get('SELECT 1 FROM crm_forms WHERE id=? AND company_id=?',[id,companyId]))fail('Formulário não encontrado.',404);
    const offset=Math.max(0,Math.min(1000000,Number(searchParams.get('offset'))||0));
    // Locate the boundary with the date index, then skip only the ties inside that date.
    const rows=all(`WITH boundary AS MATERIALIZED (
      SELECT created_at FROM crm_form_responses WHERE form_id=:id ORDER BY created_at DESC LIMIT 1 OFFSET :offset
    ), page AS MATERIALIZED (
      SELECT id FROM crm_form_responses WHERE form_id=:id AND created_at<=(SELECT created_at FROM boundary)
      ORDER BY created_at DESC,id DESC LIMIT 100 OFFSET :offset-(
        SELECT COUNT(*) FROM crm_form_responses WHERE form_id=:id AND created_at>(SELECT created_at FROM boundary)
      )
    ) SELECT r.* FROM page JOIN crm_form_responses r ON r.id=page.id ORDER BY r.created_at DESC,r.id DESC`,{id,offset});
    return {total:get('SELECT COUNT(*) AS n FROM crm_form_responses WHERE form_id=?',[id]).n,
      items:rows.map(r=>({...r,answers:asJson(r.answers),fields:asJson(r.field_snapshot,[])}))};
  }
  const form=owned(id,companyId);
  if(action==='duplicate'&&method==='POST')return formsApi('POST','/api/forms',{name:text(body.name,120)||form.name+' (cópia)',config:asJson(form.config),is_template:body.is_template===true},context);
  if(action==='publish'&&method==='POST'){
    if(form.is_template)fail('Crie um formulário a partir do modelo para publicar.');
    const config=normalizeForm(asJson(form.config));
    transaction(()=>{
      if(config.publicPath){
        let first;try{first=decodeURIComponent(config.publicPath).split('/')[1].toLowerCase();}catch{fail('Caminho do formulário inválido.');}
        if(['api','assets','build','f','login','logout','admin','administracao','integracoes','convites','c','atenva','gestao','gestão','atenva-gestao','favicon','privacidade','termos','exclusao-de-dados'].includes(first)||get('SELECT id FROM company_profiles WHERE lower(slug)=?',[first]))fail('Este caminho já é usado pelo Atenva. Escolha outro nome.',409);
        const host=new URL(config.publicOrigin).hostname;
        const existing=get('SELECT form_id FROM crm_form_links WHERE host=? AND path=?',[host,config.publicPath]);
        if(existing&&existing.form_id!==id)fail('Este endereço já pertence a outro formulário. Escolha outro nome.',409);
        run('DELETE FROM crm_form_links WHERE form_id=?',[id]);
        run('INSERT INTO crm_form_links(host,path,form_id) VALUES (?,?,?)',[host,config.publicPath,id]);
      }else run('DELETE FROM crm_form_links WHERE form_id=?',[id]);
    run("UPDATE crm_forms SET published_config=?,status='published',updated_at=CURRENT_TIMESTAMP WHERE id=? AND company_id=?",[JSON.stringify(config),id,companyId]);
    });
  }else if(action==='pause'&&method==='POST')run("UPDATE crm_forms SET status='paused',updated_at=CURRENT_TIMESTAMP WHERE id=? AND company_id=?",[id,companyId]);
  else if(!action&&method==='GET')return serialize(form);
  else if(!action&&method==='PATCH'){
    const config=normalizeForm(body.config??asJson(form.config));
    run('UPDATE crm_forms SET name=?,config=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND company_id=?',[text(body.name??form.name,120)||config.title,JSON.stringify(config),id,companyId]);
  }else fail('Método não permitido.',405);
  return serialize(owned(id,companyId));
}
const publishedFormFilter = `f.status='published' AND f.is_template=0 AND f.published_config<>''
  AND c.deleted_at IS NULL AND (c.status='active' OR (c.status='trial' AND (c.trial_ends_at IS NULL OR c.trial_ends_at>?)))`;
function published(id){
  const form=get(`SELECT f.company_id,f.published_config FROM crm_forms f JOIN company_profiles c ON c.id=f.company_id
    WHERE f.id=? AND ${publishedFormFilter}`,[id,new Date().toISOString()]);
  if(!form)fail('Este formulário não está disponível.',404);return form;
}
export function publicForm(id){const form=published(id),{createContact,fields,...config}=asJson(form.published_config);return {...config,fields:fields.map(({mapping,...field})=>field)};}
export function submitForm(id,body){
  const form=published(id),config=asJson(form.published_config);
  if(body.website)fail('Não foi possível enviar.');
  const key=text(body.submissionKey,100);if(!/^[a-zA-Z0-9_-]{16,100}$/.test(key))fail('Identificador de envio inválido.');
  if(get('SELECT id FROM crm_form_responses WHERE form_id=? AND submission_key=?',[id,key]))return {received:true,thankYou:config.thankYou};
  if(!body.answers||typeof body.answers!=='object'||Array.isArray(body.answers))fail('Respostas inválidas.');
  const answers={},mapped={};
  for(const field of routedFormFields(config,body.answers)){
    const raw=body.answers[field.id];let value;
    if(field.type==='checkbox') {if(raw!==undefined&&typeof raw!=='boolean')fail(`Resposta inválida: ${field.label}`);value=raw===true;}
    else {if(raw!==undefined&&typeof raw!=='string'&&typeof raw!=='number')fail(`Resposta inválida: ${field.label}`);if(String(raw??'').length>5000)fail(`Resposta muito longa: ${field.label}`);value=text(raw,5000);}
    if(field.required&&(value===''||value===false))fail(`Preencha: ${field.label}`);
    if(value!==''&&field.type!=='checkbox'){
      if(field.type==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))fail(`E-mail inválido: ${field.label}`);
      if(field.type==='tel'&&!/^\+?[\d\s().-]{8,30}$/.test(value))fail(`Telefone inválido: ${field.label}`);
      if(field.type==='number'&&!Number.isFinite(Number(value)))fail(`Número inválido: ${field.label}`);
      if(field.type==='date'&&(!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number.isNaN(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value))fail(`Data inválida: ${field.label}`);
      if(['select','radio'].includes(field.type)&&!field.options.includes(value))fail(`Opção inválida: ${field.label}`);
    }
    answers[field.id]=value;if(field.mapping)mapped[field.mapping]=value;
  }
  if(config.createContact){
    if(mapped.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(mapped.email)))fail('Informe um e-mail válido na pergunta associada ao contato.');
    if(mapped.phone&&!/^\d{8,15}$/.test(String(mapped.phone).replace(/\D/g,'')))fail('Informe um telefone válido na pergunta associada ao contato.');
  }
  return transaction(()=>{
    let contactId=null;
    if(config.createContact&&(mapped.phone||mapped.email)){
      const phone=mapped.phone?String(mapped.phone).replace(/\D/g,''):null;
      const email=mapped.email?String(mapped.email).toLowerCase():null;
      // Uma resposta pública nunca sobrescreve dados ou consentimentos de contatos existentes.
      const existing=phone?get('SELECT id FROM contacts WHERE company_id=? AND phone=?',[form.company_id,phone]):get('SELECT id FROM contacts WHERE company_id=? AND lower(email)=?',[form.company_id,email]);
      contactId=existing?.id??Number(run('INSERT INTO contacts(company_id,name,phone,email,company,source) VALUES (?,?,?,?,?,?)',[form.company_id,text(mapped.name,200)||'Lead do formulário',phone||`form:${randomUUID()}`,email,text(mapped.company,200),`form:${id}`]).lastInsertRowid);
    }
    run('INSERT INTO crm_form_responses(id,form_id,answers,field_snapshot,contact_id,submission_key) VALUES (?,?,?,?,?,?)',[randomUUID(),id,JSON.stringify(answers),JSON.stringify(routedFormFields(config,answers)),contactId,key]);
    return {received:true,thankYou:config.thankYou};
  });
}

export function resolveFormLink(host,path){
  const normalizedHost=String(host||'').split(',')[0].trim().split(':')[0].toLowerCase();
  const normalizedPath=String(path||'').replace(/\/+$/,'')||'/';
  const link=get('SELECT form_id FROM crm_form_links WHERE host=? AND path=?',[normalizedHost,normalizedPath]);
  if(!link)fail('Formulário não encontrado.',404);
  const available=get(`SELECT 1 FROM crm_forms f JOIN company_profiles c ON c.id=f.company_id
    WHERE f.id=? AND ${publishedFormFilter}`,[link.form_id,new Date().toISOString()]);
  if(!available)fail('Este formulário não está disponível.',404);
  return {id:link.form_id};
}
