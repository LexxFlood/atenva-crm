const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
function custom(person){try{const value=typeof person.custom_fields==='string'?JSON.parse(person.custom_fields):person.custom_fields;return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}catch{return {};}}
const usablePhone=value=>/^(?:manual:|import:|instagram:|meta-lead:)/.test(String(value||''))?'':value||'';
function valueOf(form,key){return form.elements?.namedItem?.(key)?.value??form.elements?.[key]?.value??'';}
const listText=value=>Array.isArray(value)?value.join('\n'):value&&typeof value==='object'?Object.values(value).filter(value=>typeof value==='string').join('\n'):String(value??'');

// Shared by the business, contact editor and conversation sidebar. Hidden
// commercial qualification data is deliberately absent from this personal form.
export function personFieldsMarkup(person={},options={}){
 const {prefix='',nameField='name',includeNotes=false,includePhoto=false,disabledPhone=false}=options,fields=custom(person),name=key=>prefix+(key==='name'?nameField:key);
 return `<div class="deal-field-grid contact-record-grid"><label>Nome<input name="${esc(name('name'))}" maxlength="120" value="${esc(person.name??person.contact_name)}" required autocomplete="name"></label><label>E-mail<input name="${esc(name('email'))}" type="email" maxlength="160" value="${esc(person.email)}" autocomplete="email"></label><label>Telefone<input name="${esc(name('phone'))}" type="tel" maxlength="30" value="${esc(usablePhone(person.phone))}" autocomplete="tel" ${disabledPhone?'disabled':''}></label><label>Cargo<input name="${esc(name('job_title'))}" maxlength="160" value="${esc(person.job_title??fields.job_title)}" autocomplete="organization-title"></label><label>Rede social<input name="${esc(name('social'))}" maxlength="1000" value="${esc(person.social??fields.social)}" placeholder="Perfil ou link da pessoa"></label><label>Endereço<input name="${esc(name('address'))}" maxlength="1000" value="${esc(person.address??fields.address??person.location)}" autocomplete="street-address"></label>${includePhoto?`<label class="contact-record-full">Foto do contato (URL HTTPS)<input name="${esc(name('profile_picture_url'))}" type="url" maxlength="1000" value="${esc(person.profile_picture_url)}" placeholder="https://..."></label>`:''}${includeNotes?`<label class="contact-record-full">Observações da pessoa<textarea name="${esc(name('notes'))}" rows="3" maxlength="1000">${esc(person.notes??person.sdr_notes)}</textarea></label>`:''}</div>`;
}
export function readPersonFields(form,{prefix='',nameField='name',includeNotes=false,includePhoto=false}={}){
 const names=['name','email','phone','social','address','job_title',...(includeNotes?['notes']:[]),...(includePhoto?['profile_picture_url']:[])],result={};
 for(const key of names){const name=prefix+(key==='name'?nameField:key),field=form.elements?.namedItem?.(name)??form.elements?.[name];if(field&&!field.disabled)result[key]=String(valueOf(form,name)).trim();}
 return result;
}
export function companyFieldsMarkup(company={}, {prefix='company_'}={}){
 const fields=[['name','Nome da empresa',120,'text'],['legal_name','Razão social',160,'text'],['cnpj','CNPJ',40,'text'],['domain','Domínio',253,'text'],['email','E-mail da empresa',254,'email'],['phone','Telefone da empresa',40,'tel'],['website','Site',500,'text'],['socials','Redes sociais',1000,'text'],['address','Endereço da empresa',1000,'text'],['segment','Segmento da empresa',100,'text']];
 return `<div class="deal-field-grid contact-record-grid">${fields.map(([key,label,max,type])=>`<label>${label}<input name="${esc(prefix+key)}" type="${type}" maxlength="${max}" value="${esc(key==='socials'?listText(company[key]):company[key])}" ${key==='website'?'placeholder="https://..."':''}></label>`).join('')}</div>`;
}
export function readCompanyFields(form,{prefix='company_'}={}){return Object.fromEntries(['name','legal_name','cnpj','domain','email','phone','website','socials','address','segment'].map(key=>[key,String(valueOf(form,prefix+key)).trim()]));}
