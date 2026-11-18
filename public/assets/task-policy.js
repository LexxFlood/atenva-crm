export const taskIconPaths={mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',phone:'<path d="M22 16.9v3a2 2 0 0 1-2.2 2 20 20 0 0 1-8.7-3.1 20 20 0 0 1-6-6A20 20 0 0 1 2 4.2 2 2 0 0 1 4 2h3a2 2 0 0 1 2 1.7c.1 1 .3 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.4 1.8.6 2.8.7a2 2 0 0 1 1.8 2.1Z"/>',whatsapp:'<path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.4L3 20.5l1.5-5.4A8.5 8.5 0 1 1 21 11.5Z"/><path d="M8 7c0 5 4 9 9 9M8 7l2 2-1 2m8 5-2-2-2 1"/>',send:'<path d="m22 2-7 20-4-9-9-4zM22 2 11 13"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/>',check:'<path d="m5 12 4 4L19 6"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',file:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h6"/>',flag:'<path d="M4 22V3c6-4 10 4 16 0v12c-6 4-10-4-16 0"/>',users:'<circle cx="9" cy="8" r="4"/><path d="M2 21v-2a7 7 0 0 1 14 0v2M17 4a4 4 0 0 1 0 8M22 21v-2a7 7 0 0 0-4-6"/>',star:'<path d="m12 3 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"/>'};
export const defaultTaskTypes=[{id:'call',name:'Ligação',icon:'phone'},{id:'whatsapp',name:'WhatsApp',icon:'whatsapp'},{id:'email',name:'E-mail',icon:'mail'},{id:'meeting',name:'Reunião',icon:'calendar'},{id:'other',name:'Outros',icon:'check'},{id:'followup',name:'Follow-up',icon:'clock'},{id:'internal',name:'Tarefa interna',icon:'file'}];
export const taskDeadlines=[['todo','Para fazer'],['completed','Concluído'],['overdue','Vencido'],['today','Hoje'],['tomorrow','Amanhã'],['week','Essa semana'],['next_week','Próxima semana'],['custom','Selecionar período']];
export function taskIcon(key,color){return `<svg ${/^#[\da-f]{6}$/i.test(color)?`style="color:${color}"`:""} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">${taskIconPaths[key]||taskIconPaths.check}</svg>`;}
export function taskDefinition(task,types=defaultTaskTypes){return types.find(type=>type.id===(task.source==='google'?'meeting':task.type))||{id:task.type,name:task.type||'Tarefa',icon:'check'};}
const localDay=date=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
export function taskDeadlineRange(period,custom={},now=new Date()){
 if(['todo','overdue','completed'].includes(period))return {start:'0001-01-01',end:'9999-12-31'};
 if(period==='custom')return custom;
 const today=localDay(now),date=new Date(today+'T12:00:00Z');if(period==='tomorrow')date.setUTCDate(date.getUTCDate()+1);
 if(period==='week'||period==='next_week'){date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7)+(period==='next_week'?7:0));const end=new Date(date);end.setUTCDate(end.getUTCDate()+6);return {start:date.toISOString().slice(0,10),end:end.toISOString().slice(0,10)};}
 const day=date.toISOString().slice(0,10);return {start:day,end:day};
}
export function taskMatchesDeadline(task,period,custom={},now=new Date()){
 if(period==='completed')return task.status==='completed';
 if(task.status!=='pending')return false;
 if(period==='todo')return true;
 if(period==='overdue')return task.status==='pending'&&Boolean(task.due_at)&&new Date(task.due_at)<now;
 if(!task.due_at||!Number.isFinite(new Date(task.due_at).getTime()))return false;const range=taskDeadlineRange(period,custom,now),day=task.all_day?(task.start_date||String(task.due_at).slice(0,10)):localDay(new Date(task.due_at));return Boolean(range.start&&range.end&&day>=range.start&&day<=range.end);
}
