import {MAX_KNOWLEDGE_CONTENT_LENGTH,validateKnowledgeFile,knowledgeText,decodeKnowledgeText} from './knowledge-file-policy.js';
const pendingImports=new WeakMap();
const field=(form,name)=>form.elements?.namedItem?.(name)||form.elements?.[name];
const selectedFile=(form,values)=>field(form,'playbook')?.files?.[0]||values?.get('playbook');
const stale=()=>Object.assign(new Error('O número, a empresa ou a visualização foi alterado.'),{staleRequest:true});
function show(form,{status='',error='',text=''}={}){
 const statusNode=form.querySelector('[data-knowledge-file-status]'),errorNode=form.querySelector('[data-knowledge-file-error]'),preview=form.querySelector('[data-knowledge-file-preview]'),previewText=form.querySelector('[data-knowledge-file-text]');
 if(statusNode){statusNode.textContent=status;statusNode.hidden=!status;}
 if(errorNode){errorNode.textContent=error;errorNode.hidden=!error;}
 if(preview){preview.hidden=!text;if(!text)preview.open=false;}
 if(previewText)previewText.textContent=text;
}
export function resetKnowledgeFileImport(form){pendingImports.delete(form);show(form);}
function base64(bytes){let binary='';for(let start=0;start<bytes.length;start+=32768)binary+=String.fromCharCode(...bytes.subarray(start,start+32768));return btoa(binary);}
export async function readKnowledgeFile(file,{api,isCurrent=()=>true}){
 const extension=validateKnowledgeFile(file);if(!isCurrent())throw stale();
 let content;
 if(typeof file.arrayBuffer==='function'){
  const bytes=new Uint8Array(await file.arrayBuffer());if(!isCurrent())throw stale();
  if(['pdf','docx'].includes(extension)){const result=await api('/api/knowledge/extract',{method:'POST',body:{filename:file.name,data_base64:base64(bytes)},timeoutMs:45000});if(!isCurrent())throw stale();content=knowledgeText(result?.content);}
  else content=decodeKnowledgeText(bytes);
 }else{
  if(['pdf','docx'].includes(extension)||typeof file.text!=='function')throw new Error('O navegador não conseguiu ler o arquivo. Escolha-o novamente.');
  content=knowledgeText(await file.text());if(!isCurrent())throw stale();
 }
 return {content,filename:file.name,title:file.name.replace(/\.[^.]+$/,'').trim().slice(0,160)||'Playbook',category:'Playbook'};
}
function importFile(form,file,context){
 const previous=pendingImports.get(form);if(previous?.file===file&&previous.context===context)return previous.promise;
 const entry={file,context,promise:null};pendingImports.set(form,entry);
 const current=()=>pendingImports.get(form)===entry&&context.isCurrent();
 show(form,{status:`Lendo ${file.name}…`});
 entry.promise=readKnowledgeFile(file,{api:context.api,isCurrent:current}).then(result=>{
  if(!current())throw stale();show(form,{status:`${file.name} pronto: ${result.content.length.toLocaleString('pt-BR')} caracteres. O texto será salvo junto do conteúdo acima.`,text:result.content});
  const title=field(form,'title'),category=field(form,'category');if(title&&!title.value.trim())title.value=result.title;if(category&&!category.value.trim())category.value=result.category;
  return result;
 },error=>{if(current()){show(form,{error:error.message});pendingImports.delete(form);}throw error;});
 // A selected file is read immediately for preview; submitting reuses this
 // exact promise. Rejections remain visible and never become background errors.
 entry.promise.catch(()=>{});return entry.promise;
}
export function bindKnowledgeFileInput(form,{getContext}){
 if(!form||form.dataset.knowledgeFileBound)return;form.dataset.knowledgeFileBound='1';
 const input=field(form,'playbook');input?.addEventListener('change',()=>{resetKnowledgeFileImport(form);const file=input.files?.[0],context=getContext();if(file&&context?.isCurrent())void importFile(form,file,context).catch(()=>{});});
 form.addEventListener('reset',()=>resetKnowledgeFileImport(form));
}
export async function prepareKnowledgeDraft(form,{api,isCurrent=()=>true,context,values=new FormData(form)}){
 if(!isCurrent())throw stale();const file=selectedFile(form,values);let imported;
 if(file?.size||file?.name)imported=await importFile(form,file,context||{api,isCurrent});
 if(!isCurrent())throw stale();const title=String(values.get('title')||imported?.title||'').trim(),category=String(values.get('category')||imported?.category||'Geral').trim(),manual=String(values.get('content')||'').trim();
 const content=knowledgeText([manual,imported?.content].filter(Boolean).join('\n\n'));
 if(!title)throw new Error('Informe um título ou escolha um arquivo para usar seu nome.');
 if(title.length>160)throw new Error('O título pode ter até 160 caracteres.');
 if(category.length>60)throw new Error('O contexto pode ter até 60 caracteres.');
 if(content.length>MAX_KNOWLEDGE_CONTENT_LENGTH)throw new Error('O conteúdo ultrapassa 100.000 caracteres. Divida-o em fontes menores.');
 const priority=values.get('priority')==null||values.get('priority')===''?50:Number(values.get('priority'));
 if(!Number.isFinite(priority)||priority<0||priority>100)throw new Error('Use uma prioridade entre 0 e 100.');
 return {id:values.get('id'),title,category:category||'Geral',content,priority,is_authoritative:values.has('is_authoritative')};
}
