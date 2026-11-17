import {randomUUID} from 'node:crypto';
import {all,get,run,transaction,asJson} from './db.js';
import {isPrivateCompany,isPrivateOwner} from './private-company.js';
import {fiscalApi} from './padock-fiscal.js';
export const productionStages=[{id:'received',name:'Recebidos'},{id:'artwork',name:'Arte e aprovação'},{id:'production',name:'Em produção'},{id:'finishing',name:'Acabamento'},{id:'ready',name:'Prontos'},{id:'delivered',name:'Entregues'}];
const fail=(message,statusCode=400)=>{throw Object.assign(new Error(message),{statusCode});};
const text=(v,max=200)=>String(v??'').trim().slice(0,max);
export const money=v=>{const n=Number(v);if(!Number.isFinite(n)||n<0||n>10000000)fail('Informe um valor válido entre zero e dez milhões.');return Math.round(n*100);};
const integer=v=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<1||n>100000)fail('Quantidade ou identificador inválido.');return n;};
function date(v,required=false){if(!v&&!required)return null;const s=String(v);if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(Date.parse(s))||new Date(s).toISOString().slice(0,10)!==s)fail('Informe uma data válida.');return s;}
export function padockCompany(context){const u=context?.user;if(!u||!isPrivateOwner(u)||!isPrivateCompany(get('SELECT slug FROM company_profiles WHERE id=?',[u.companyId])?.slug))fail('Área exclusiva da Padock Camiseteria.',403);return u.companyId;}
export function calculateQuote(input){
 if(!Array.isArray(input.items)||!input.items.length||input.items.length>100)fail('Adicione de 1 a 100 itens.');
 const margin=Number(input.margin_percent??0);if(!Number.isFinite(margin)||margin<0||margin>90)fail('A margem deve estar entre 0% e 90%.');
 const items=input.items.map(i=>{const quantity=integer(i.quantity),description=text(i.description);if(!description)fail('Informe a descrição de cada peça.');const material_cents=money(i.material??0),customization_cents=money(i.customization??0),labor_cents=money(i.labor??0),unit_cost_cents=material_cents+customization_cents+labor_cents;if(unit_cost_cents<=0)fail('Informe os custos da peça antes de calcular.');return {description,quantity,material_cents,customization_cents,labor_cents,unit_cost_cents,unit_price_cents:Math.ceil(unit_cost_cents/(1-margin/100)),sizes:text(i.sizes,1000),color:text(i.color,100),fabric:text(i.fabric,150),customization:text(i.customization_notes,500),ncm:text(i.ncm,8),cfop:text(i.cfop,4)};});
 const overhead_cents=money(input.overhead??0),discount_cents=money(input.discount??0);
 const cost_cents=items.reduce((n,i)=>n+i.unit_cost_cents*i.quantity,0)+overhead_cents;
 const subtotal=items.reduce((n,i)=>n+i.unit_price_cents*i.quantity,0)+Math.ceil(overhead_cents/(1-margin/100));
 if(discount_cents>=subtotal)fail('O desconto deve ser menor que o valor do orçamento.');
 const total_cents=subtotal-discount_cents;if(!Number.isSafeInteger(total_cents)||total_cents>1000000000)fail('O orçamento excedeu o limite permitido.');
 return {items,cost_cents,total_cents,overhead_cents,discount_cents,margin_percent:margin,profit_cents:total_cents-cost_cents};
}
function owned(table,id,companyId){const row=get(`SELECT * FROM ${table} WHERE id=? AND company_id=?`,[integer(id),companyId]);if(!row)fail('Registro não encontrado neste ambiente.',404);return row;}
function client(id,companyId){return owned('contacts',id,companyId);}
function unpack(row){return {...row,items:asJson(row.items,[])};}
export async function padockApi(method,path,body,context,url){
 const companyId=padockCompany(context),userId=context.user.id,base='/api/padock';
 if(path.startsWith(base+'/fiscal'))return fiscalApi(method,path.slice((base+'/fiscal').length),body,companyId,userId);
 if(path===base+'/summary'&&method==='GET'){
  const orders=all('SELECT stage,COUNT(*) AS count,SUM(total_cents) AS value_cents FROM padock_orders WHERE company_id=? GROUP BY stage',[companyId]);
  const finance=all("SELECT kind,status,SUM(amount_cents) AS total_cents FROM padock_ledger WHERE company_id=? AND status<>'cancelled' GROUP BY kind,status",[companyId]);
  return {orders,finance,overdue_orders:get("SELECT COUNT(*) AS count FROM padock_orders WHERE company_id=? AND stage NOT IN ('delivered','cancelled') AND due_date<date('now','-3 hours')",[companyId]).count,clients:get('SELECT COUNT(*) AS count FROM contacts WHERE company_id=?',[companyId]).count,quotes:get("SELECT COUNT(*) AS count FROM padock_quotes WHERE company_id=? AND status='draft'",[companyId]).count};
 }
 if(path===base+'/clients'){
  if(method==='GET'){const query=text(url.searchParams.get('q'),160).toLowerCase(),page=Math.max(1,Number(url.searchParams.get('page'))||1),where="company_id=? AND (?='' OR instr(lower(name||' '||COALESCE(company,'')||' '||phone||' '||COALESCE(email,'')),?)>0)";return {items:all(`SELECT id,name,phone,email,company,notes,custom_fields,qualification FROM contacts WHERE ${where} ORDER BY updated_at DESC,id DESC LIMIT 50 OFFSET ?`,[companyId,query,query,(page-1)*50]).map(c=>({...c,details:asJson(c.custom_fields,{}).padock||{}})),total:get(`SELECT COUNT(*) AS count FROM contacts WHERE ${where}`,[companyId,query,query]).count,page};}
  if(method==='POST')return saveClient(null,body,companyId);
 }
 let m=path.match(/^\/api\/padock\/clients\/(\d+)$/);if(m&&method==='PATCH')return saveClient(m[1],body,companyId);
 if(path===base+'/catalog'){
  if(method==='GET')return all('SELECT * FROM padock_catalog WHERE company_id=? AND active=1 ORDER BY name',[companyId]);
  if(method==='POST'){if(!text(body.name))fail('Informe o nome do produto.');const id=run('INSERT INTO padock_catalog(company_id,name,category,material_cents,customization_cents,labor_cents) VALUES (?,?,?,?,?,?)',[companyId,text(body.name),text(body.category),money(body.material??0),money(body.customization??0),money(body.labor??0)]).lastInsertRowid;return owned('padock_catalog',id,companyId);}
 }
 m=path.match(/^\/api\/padock\/catalog\/(\d+)$/);if(m&&['PATCH','DELETE'].includes(method)){owned('padock_catalog',m[1],companyId);if(method==='DELETE')run('UPDATE padock_catalog SET active=0 WHERE id=? AND company_id=?',[m[1],companyId]);else run('UPDATE padock_catalog SET name=?,category=?,material_cents=?,customization_cents=?,labor_cents=? WHERE id=? AND company_id=?',[text(body.name)||fail('Informe o produto.'),text(body.category),money(body.material??0),money(body.customization??0),money(body.labor??0),m[1],companyId]);return {saved:true};}
 if(path===base+'/quotes/calculate'&&method==='POST')return calculateQuote(body);
 if(path===base+'/quotes'){
  if(method==='GET')return all('SELECT q.*,c.name AS client_name FROM padock_quotes q JOIN contacts c ON c.id=q.client_id WHERE q.company_id=? ORDER BY q.id DESC LIMIT 200',[companyId]).map(unpack);
  if(method==='POST'){client(body.client_id,companyId);const q=calculateQuote(body),title=text(body.title)||'Uniformes personalizados',id=run('INSERT INTO padock_quotes(company_id,client_id,title,items,total_cents,cost_cents,discount_cents,margin_percent,overhead_cents,notes,valid_until,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',[companyId,body.client_id,title,JSON.stringify(q.items),q.total_cents,q.cost_cents,q.discount_cents,q.margin_percent,q.overhead_cents,text(body.notes,4000),date(body.valid_until),userId]).lastInsertRowid;return unpack(owned('padock_quotes',id,companyId));}
 }
 m=path.match(/^\/api\/padock\/quotes\/(\d+)\/(order|status)$/);
 if(m&&method==='POST'){
  const q=owned('padock_quotes',m[1],companyId);
  if(m[2]==='status'){if(!['draft','approved','declined'].includes(body.status))fail('Situação inválida.');if(get('SELECT id FROM padock_orders WHERE quote_id=?',[q.id]))fail('Este orçamento já possui um pedido.',409);run('UPDATE padock_quotes SET status=? WHERE id=?',[body.status,q.id]);return {saved:true};}
  if(q.status==='declined')fail('Reabra o orçamento antes de criar o pedido.',409);
  return transaction(()=>{const previous=get('SELECT * FROM padock_orders WHERE company_id=? AND quote_id=?',[companyId,q.id]);if(previous)return unpack(previous);const id=run('INSERT INTO padock_orders(company_id,client_id,quote_id,title,items,total_cents,due_date,notes,created_by) VALUES (?,?,?,?,?,?,?,?,?)',[companyId,q.client_id,q.id,q.title,q.items,q.total_cents,date(body.due_date),q.notes,userId]).lastInsertRowid;run("UPDATE padock_quotes SET status='approved' WHERE id=?",[q.id]);run("INSERT INTO padock_order_events(company_id,order_id,stage,actor_id) VALUES (?,?,'received',?)",[companyId,id,userId]);return unpack(owned('padock_orders',id,companyId));});
 }
 if(path===base+'/orders'&&method==='GET')return {stages:productionStages,items:all('SELECT o.*,c.name AS client_name,c.phone AS client_phone FROM padock_orders o JOIN contacts c ON c.id=o.client_id WHERE o.company_id=? ORDER BY o.id DESC LIMIT 300',[companyId]).map(unpack)};
 m=path.match(/^\/api\/padock\/orders\/(\d+)(?:\/(print|receivable))?$/);
 if(m){const order=owned('padock_orders',m[1],companyId);
  if(method==='GET')return {...unpack(order),client:client(order.client_id,companyId),company:get('SELECT name,logo_url FROM company_profiles WHERE id=?',[companyId]),history:all('SELECT stage,created_at FROM padock_order_events WHERE order_id=? AND company_id=? ORDER BY id',[order.id,companyId])};
  if(method==='PATCH'&&!m[2]){const stage=body.stage??order.stage;if(![...productionStages.map(s=>s.id),'cancelled'].includes(stage))fail('Etapa inválida.');const priority=body.priority??order.priority;if(!['normal','high'].includes(priority))fail('Prioridade inválida.');transaction(()=>{run('UPDATE padock_orders SET stage=?,due_date=?,priority=?,notes=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND company_id=?',[stage,body.due_date===undefined?order.due_date:date(body.due_date),priority,text(body.notes??order.notes,4000),order.id,companyId]);if(stage!==order.stage)run('INSERT INTO padock_order_events(company_id,order_id,stage,actor_id) VALUES (?,?,?,?)',[companyId,order.id,stage,userId]);});return unpack(owned('padock_orders',order.id,companyId));}
  if(method==='POST'&&m[2]==='receivable')return transaction(()=>{if(order.stage==='cancelled')fail('Pedido cancelado não pode gerar cobrança.');const reference='order:'+order.id,previous=get('SELECT * FROM padock_ledger WHERE company_id=? AND reference=?',[companyId,reference]);if(previous)return previous;const due=date(body.due_date||order.due_date,true),id=run("INSERT INTO padock_ledger(company_id,order_id,description,kind,category,amount_cents,due_date,reference) VALUES (?,?,?,'income','Pedidos',?,?,?)",[companyId,order.id,`Pedido #${order.id} · ${order.title}`,order.total_cents,due,reference]).lastInsertRowid;return owned('padock_ledger',id,companyId);});
 }
 if(path===base+'/finance'){
  if(method==='GET'){const params=[companyId];let where='company_id=?';if(url.searchParams.get('start')){where+=' AND due_date>=?';params.push(date(url.searchParams.get('start'),true));}if(url.searchParams.get('end')){where+=' AND due_date<=?';params.push(date(url.searchParams.get('end'),true));}return all(`SELECT * FROM padock_ledger WHERE ${where} ORDER BY due_date DESC,id DESC LIMIT 500`,params);}
  if(method==='POST'){if(!['income','expense'].includes(body.kind)||!text(body.description))fail('Preencha tipo e descrição.');const amount=money(body.amount);if(!amount)fail('O valor deve ser maior que zero.');if(body.order_id)owned('padock_orders',body.order_id,companyId);if(!['pending','paid'].includes(body.status||'pending'))fail('Situação inválida.');const due=date(body.due_date,true),paid=body.status==='paid'?date(body.paid_date,true):null;const id=run('INSERT INTO padock_ledger(company_id,order_id,description,kind,category,amount_cents,due_date,paid_date,status) VALUES (?,?,?,?,?,?,?,?,?)',[companyId,body.order_id||null,text(body.description),body.kind,text(body.category),amount,due,paid,body.status||'pending']).lastInsertRowid;return owned('padock_ledger',id,companyId);}
 }
 m=path.match(/^\/api\/padock\/finance\/(\d+)$/);if(m&&method==='PATCH'){const row=owned('padock_ledger',m[1],companyId),status=body.status;if(!['pending','paid','cancelled'].includes(status))fail('Situação inválida.');run('UPDATE padock_ledger SET status=?,paid_date=? WHERE id=? AND company_id=?',[status,status==='paid'?date(body.paid_date,true):null,row.id,companyId]);return owned('padock_ledger',row.id,companyId);}
 fail('Operação não encontrada.',404);
}
function saveClient(id,b,companyId){
 const current=id?client(id,companyId):null,name=text(b.name);if(name.length<2)fail('Informe o nome do cliente.');const phone=text(b.phone).replace(/\D/g,'');if(phone&&!/^\d{8,15}$/.test(phone))fail('Informe um telefone válido com DDD.');const email=text(b.email,254).toLowerCase();if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail('Informe um e-mail válido.');
 if((phone||email)&&get("SELECT id FROM contacts WHERE company_id=? AND id<>? AND ((?<>'' AND phone=?) OR (?<>'' AND lower(email)=?))",[companyId,id||0,phone,phone,email,email]))fail('Já existe um cliente com esse telefone ou e-mail.',409);
 const details={document:text(b.document,18),address:text(b.address,250),number:text(b.number,30),district:text(b.district,120),city:text(b.city,120),state:text(b.state,2).toUpperCase(),postal_code:text(b.postal_code,10),state_registration:text(b.state_registration,30)};
 const custom={...asJson(current?.custom_fields,{}),padock:details};
 if(current){run('UPDATE contacts SET name=?,phone=?,email=?,company=?,notes=?,custom_fields=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND company_id=?',[name,phone||current.phone,email,text(b.company),text(b.notes,4000),JSON.stringify(custom),id,companyId]);return {id:Number(id),saved:true};}
 const created=run("INSERT INTO contacts(company_id,name,phone,email,company,notes,custom_fields,source,lifecycle,qualification) VALUES (?,?,?,?,?,?,?,'manual','customer','customer')",[companyId,name,phone||'padock:'+randomUUID(),email,text(b.company),text(b.notes,4000),JSON.stringify(custom)]);return {id:Number(created.lastInsertRowid),created:true};
}
