import {openCompanyCatalog} from './company-catalog-editor.js';
export function openTaskTypes({api,onChange,isCurrent=()=>true,permissions}){
 return openCompanyCatalog({permissions,title:'Tipos de tarefa',singular:'tipo',description:'Configure os tipos usados nas tarefas, conversas, funis e agenda desta empresa.',defaultIcon:'file',defaultColor:'#326B46',isCurrent,onChange,
 load:()=>api('/api/task-types',{fresh:true}),
 mutate:(action,body)=>api('/api/task-types',{method:{create:'POST',edit:'PATCH',delete:'DELETE',order:'PUT'}[action],body,timeoutMs:90_000})});
}
