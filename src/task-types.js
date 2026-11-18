import {all,get,run,asJson,now,transaction} from './db.js';
import {randomBytes} from 'node:crypto';
import {defaultTaskTypes,taskIconPaths} from '../public/assets/task-policy.js';
const key=company=>`task-types:${company}`,fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
export function taskTypes(company,{includeInactive=false}={}){
 const stored=asJson(get('SELECT value FROM settings WHERE key=?',[key(company)])?.value,[]);
 const usage=new Map(all('SELECT type,COUNT(*) AS total FROM tasks WHERE company_id=? GROUP BY type',[company]).map(row=>[row.type,row.total]));
 const legacy=[...usage.keys()].filter(id=>!defaultTaskTypes.some(type=>type.id===id)&&!stored.some(type=>type.id===id)).map(id=>({id,name:String(id).slice(0,60),icon:'check'}));
 return [...defaultTaskTypes.map(type=>({...type,...stored.find(item=>item.id===type.id),builtin:true})),...stored.filter(type=>!defaultTaskTypes.some(item=>item.id===type.id)),...legacy]
  .map((type,index)=>({color:'#326B46',position:index,is_active:true,...type,usage:usage.get(type.id)||0}))
  .filter(type=>includeInactive||type.is_active).sort((a,b)=>a.position-b.position||a.id.localeCompare(b.id));
}
export function validTaskType(company,id){return typeof id==='string'&&taskTypes(company).some(type=>type.id===id);}
export function editTaskType(company,method,body={}){body=body&&typeof body==='object'&&!Array.isArray(body)?body:{};return transaction(()=>{
 const types=taskTypes(company,{includeInactive:true}),existing=types.find(type=>type.id===body?.id&&type.is_active);let next=types;
 if(method==='PUT'){
  const current=types.filter(type=>type.is_active).map(type=>type.id),ids=body.ids;
  if(!Array.isArray(ids)||ids.length!==current.length||new Set(ids).size!==ids.length||ids.some(id=>!current.includes(id)))throw fail('A lista mudou. Atualize os tipos antes de ordenar.');
  next=types.map(type=>({...type,position:type.is_active?ids.indexOf(type.id):type.position}));
 }else if(method==='DELETE'){
  if(!existing)throw fail('Tipo não encontrado.',404);
  next=types.map(type=>type.id===existing.id?{...type,is_active:false}:type);
 }else{
  const name=String(body?.name??existing?.name??'').normalize('NFKC').trim().replace(/\s+/g,' '),icon=body?.icon??existing?.icon??'file',color=body?.color??existing?.color??'#326B46';
  if(!name||name.length>60||!Object.hasOwn(taskIconPaths,icon))throw fail('Informe um nome de até 60 caracteres e um ícone válido.');
  if(!/^#[\da-f]{6}$/i.test(color))throw fail('Escolha uma cor válida.');
  if(method==='PATCH'&&!existing)throw fail('Tipo não encontrado.',404);
  if(types.some(type=>type.is_active&&type.id!==existing?.id&&type.name.toLocaleLowerCase('pt-BR')===name.toLocaleLowerCase('pt-BR')))throw fail('Já existe um tipo com esse nome.',409);
  if(method==='POST'){
   if(types.filter(type=>type.is_active).length>=40)throw fail('Use até 40 tipos de tarefas.');
   next=[...types,{id:`custom_${randomBytes(6).toString('hex')}`,name,icon,color,is_active:true,position:Math.max(-1,...types.map(type=>type.position))+1}];
  }else next=types.map(type=>type.id===existing.id?{...type,name,icon,color}:type);
 }
 run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[key(company),JSON.stringify(next.map(({id,name,icon,color,position,is_active})=>({id,name,icon,color,position,is_active}))),now()]);
 return taskTypes(company);
});}
