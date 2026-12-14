import { all,asJson, get, now, run } from './db.js';

export const profileLabels = {
  phone: 'telefone', email: 'e-mail', company: 'empresa', segment: 'segmento', location: 'cidade',
  name: 'nome', need: 'necessidade', budget: 'orçamento', timeframe: 'prazo', decision_role: 'participação na decisão'
};
const directFields = new Set(['name', 'email', 'company', 'segment', 'location']);
const commercialFields = new Set(['need', 'budget', 'timeframe', 'decision_role']);
const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

export function validProfileValue(field, value) {
  if (typeof value !== 'string') return false;
  const text = value.trim();
  if (!text || text.length > 300 || /^(?:n[aã]o sei|n[aã]o informado|indefinido|null|undefined|n\/a|teste)$/i.test(text)) return false;
  if (field === 'phone') return /^\+?\d[\d ()-]{8,20}\d$/.test(text);
  if (field === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text);
  return (directFields.has(field) || commercialFields.has(field)) && text.length >= 2;
}

export function profileEvidenceText(message){
 if(!message||message.direction!=='inbound'||message.sender_type!=='contact'||['queued','failed'].includes(message.status)||['internal','reaction','edit','revoke','status','system','unsupported'].includes(message.type))return '';
 const metadata=asJson(message.metadata,{});if(metadata?.audio_pending===true)return '';
 let content=String(message.content||'').trim();
 if(message.type==='audio'){
  if(metadata?.transcribed!==true&&metadata?.transcribed!==1)return '';
  if(typeof metadata.transcript==='string')content=metadata.transcript.trim();
  if(content.startsWith('[')||content==='Áudio recebido')return '';
 }
 return content;
}
// Only values still equal to what the machine collected are owned by this
// mechanism. A human edit is preserved even if its former citation disappears.
export function invalidCollectedProfileFields(contact){
 const custom=asJson(contact.custom_fields,{}),candidates=[];
 for(const field of directFields){const source=custom?.profile_sources?.[field],value=contact[field];if(source?.validation==='format_and_customer_statement'&&typeof source.value==='string'&&value===source.value)candidates.push({field,value,source,direct:true});}
 for(const field of commercialFields){const source=custom?.commercial?.[field],value=source?.value;if(source?.validation!=='format_and_customer_statement'||typeof value!=='string')continue;const collected=source.collected_value??value;if(value!==collected||!normalize(source.evidence).includes(normalize(value)))continue;candidates.push({field,value,source,direct:false});}
 if(!candidates.length)return [];
 const ids=[...new Set(candidates.map(item=>Number(item.source.message_id)).filter(Number.isSafeInteger))],messages=new Map((ids.length?all(`SELECT m.* FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE m.id IN(${ids.map(()=>'?').join(',')}) AND ct.id=? AND ct.company_id=?`,[...ids,contact.id,contact.company_id]):[]).map(message=>[message.id,message]));
 return candidates.filter(item=>{const text=profileEvidenceText(messages.get(Number(item.source.message_id)));return !text||!item.source.evidence||!normalize(text).includes(normalize(item.source.evidence));});
}
export function contactProfile(contact) {
  const custom=asJson(contact.custom_fields,{}),commercial=custom?.commercial||{},profile={...contact,...Object.fromEntries(Object.entries(commercial).map(([key,item])=>[key,item?.value]))};
  for(const item of invalidCollectedProfileFields(contact))delete profile[item.field];
  return profile;
}

// The source is always a customer's message. Model-generated assertions are not evidence.
export function collectProfileUpdates(contactId, message, proposed = []) {
  const contact = get('SELECT * FROM contacts WHERE id=?', [contactId]);
  if (!contact || message.direction !== 'inbound' || message.sender_type !== 'contact' || message.conversation_id == null) return [];
  const owner = get('SELECT contact_id FROM conversations WHERE id=?', [message.conversation_id]);
  if (owner?.contact_id !== contactId) return [];
  const text = String(message.content || '');
  const local = [];
  const email = text.match(/[^\s<>;,]+@[^\s<>;,]+\.[a-z]{2,}/i)?.[0];
  if (email) local.push({ field: 'email', value: email, evidence: email });
  for (const [field, pattern] of [
    ['company', /(?:minha empresa (?:é|se chama)|empresa:\s*)\s*([^\n.!?;]{2,120})/i],
    ['name', /(?:me chamo|meu nome é)\s+([^\n.!?;]{2,80})/i],
    ['segment', /(?:meu segmento (?:é|:)|segmento:)\s*([^\n.!?;]{2,100})/i],
    ['location', /(?:minha cidade (?:é|:)|cidade:|moro em)\s*([^\n.!?;]{2,100})/i],
    ['need', /(?:minha necessidade (?:é|:)|necessidade:|preciso de)\s*([^\n.!?;]{2,180})/i],
    ['budget', /(?:meu orçamento (?:é|:)|orçamento:)\s*((?:R\$\s*)?\d[\d .,]*(?:reais|mil|por mês|mensais)?)/i],
    ['timeframe', /(?:meu prazo (?:é|:)|prazo:)\s*([^\n.!?;]{2,100})/i],
    ['decision_role', /(?:meu cargo (?:é|:)|cargo:|participação na decisão:)\s*([^\n.!?;]{2,100})/i],
    ['decision_role', /(?:^|[.!?\n]\s*)((?:eu )?sou (?:o|a|um|uma) (?:dono|dona|sócio|sócia|decisor|decisora|responsável pela decisão)[^\n.!?;]{0,60})/i]
  ]) {
    const match = text.match(pattern);
    const prefix=match?text.slice(Math.max(0,match.index-60),match.index):'';
    if (match && !/(?:\b(?:n[aã]o|nunca|jamais|se|por exemplo)|se eu|se minha)\s*$/i.test(prefix))local.push({ field, value: match[1].trim(), evidence: match[0] });
  }
  const parsedCustom=asJson(contact.custom_fields,{}),custom=parsedCustom&&typeof parsedCustom==='object'&&!Array.isArray(parsedCustom)?parsedCustom:{};
  custom.commercial = { ...custom.commercial };
  custom.profile_sources = { ...custom.profile_sources };
  const changes = [];
  const applied = new Set();
  for (const item of [...local, ...(Array.isArray(proposed) ? proposed : [])].slice(0, 25)) {
    const { field } = item || {};
    let value = typeof item?.value === 'string' ? item.value.trim() : '';
    const evidence = typeof item?.evidence === 'string' ? item.evidence.trim() : '';
    // A commercial answer may be paraphrased by the model. Preserve the actual statement instead.
    if(commercialFields.has(field) && evidence && !normalize(evidence).includes(normalize(value)))value=evidence;
    if (applied.has(field) || !validProfileValue(field, value) || field === 'phone' || !evidence ||
        !normalize(text).includes(normalize(evidence)) || !normalize(evidence).includes(normalize(value))) continue;
    applied.add(field);
    const previous = directFields.has(field) ? contact[field] : custom.commercial[field]?.value;
    const previousSource=directFields.has(field)?custom.profile_sources[field]:custom.commercial[field];
    if (previous === value || Number(previousSource?.message_id)>Number(message.id)) continue;
    const source = { value,collected_value:value,message_id: message.id, evidence, updated_at: now(), validation: 'format_and_customer_statement' };
    if (directFields.has(field)) {
      run(`UPDATE contacts SET ${field}=?,updated_at=? WHERE id=?`, [value, now(), contactId]);
      custom.profile_sources[field] = source;
    } else custom.commercial[field] = { value, ...source };
    changes.push({ field, value, ...source });
  }
  if (changes.length) {
    run('UPDATE contacts SET custom_fields=?,updated_at=? WHERE id=?', [JSON.stringify(custom), now(), contactId]);
    run(`INSERT INTO activities(contact_id,conversation_id,actor_type,action,description,metadata)
      VALUES (?,?,'ai','profile_collected',?,?)`, [contactId, message.conversation_id,
      `Dados informados pelo contato: ${changes.map(item => profileLabels[item.field]).join(', ')}.`, JSON.stringify({ changes })]);
  }
  return changes;
}

export function missingProfileFields(contact, fields) {
  const profile = contactProfile(contact);
  return fields.filter(field => !validProfileValue(field, profile[field]));
}

export function profileScore(contact) {
  const profile = contactProfile(contact);
  const weights = { phone: 10, name: 5, email: 5, company: 10, segment: 5, location: 5,
    need: 20, budget: 15, timeframe: 15, decision_role: 10 };
  return Object.entries(weights).reduce((score, [field, weight]) =>
    score + (validProfileValue(field, profile[field]) && !(field === 'name' && profile[field] === 'Novo contato') ? weight : 0), 0);
}
