const clone=value=>structuredClone(value);
const visible=stage=>stage.is_visible!==false&&stage.is_visible!==0;
const managedRule=rule=>rule.event_type==='CONTEXT_MATCHED'&&rule.context_managed===true;
const managedTask=action=>action.action==='CREATE_TASK'&&action.context_managed===true;
const id=value=>Number.isSafeInteger(Number(value))&&Number(value)>0?Number(value):null;
const fail=message=>{throw new Error(message);};

export function simpleWorkflowTransitions(policy){
 const stages=(policy.stages||[]).filter(visible),stageIds=new Set(stages.map(stage=>Number(stage.id)));
 const transitions=(policy.rules||[]).flatMap((rule,index)=>managedRule(rule)&&stageIds.has(Number(rule.from_stage_id))&&stageIds.has(Number(rule.to_stage_id))?[{key:rule.id?`saved:${rule.id}`:`unsaved:${index}`,originalId:rule.id,originalIndex:index,from_stage_id:Number(rule.from_stage_id),to_stage_id:Number(rule.to_stage_id),mode:rule.mode,natural_context:rule.natural_context||'',allow_skip:rule.allow_skip===true,enabled:true}]:[]);
 const covered=new Set(transitions.map(rule=>`${rule.from_stage_id}:${rule.to_stage_id}`));
 for(let index=0;index<stages.length-1;index++){
  const from=Number(stages[index].id),to=Number(stages[index+1].id);
  if(!covered.has(`${from}:${to}`))transitions.push({key:`adjacent:${from}:${to}`,from_stage_id:from,to_stage_id:to,mode:'automatic',natural_context:'',allow_skip:false,enabled:false});
 }
 return transitions;
}

export function simpleWorkflowTasks(stage){
 return (stage.policy?.on_enter||[]).flatMap((action,index)=>managedTask(action)?[{originalIndex:index,title:action.title,due_in_minutes:action.due_in_minutes,type:action.type}]:[]);
}

function mergeTasks(actions,drafts,validate){
 if(!Array.isArray(drafts))fail('Informe uma lista de tarefas para a etapa.');
 const previous=actions||[],replacements=new Map(),added=[];
 for(const draft of drafts){
  const hasIndex=draft.originalIndex!==undefined&&draft.originalIndex!==null&&draft.originalIndex!=='';
  const index=hasIndex?Number(draft.originalIndex):null;
  if(hasIndex&&(!Number.isSafeInteger(index)||index<0||!managedTask(previous[index]||{})||replacements.has(index)))fail('A tarefa mudou. Reabra a configuração desta etapa.');
  const title=String(draft.title??'').trim(),due=Number(draft.due_in_minutes),type=String(draft.type??'').trim();
  if(validate&&(!title||title.length>160))fail('Informe um título de tarefa com até 160 caracteres.');
  if(validate&&(!Number.isSafeInteger(due)||due<0||due>525600))fail('Use um prazo de tarefa válido em minutos.');
  if(validate&&(!type||type.length>60))fail('Selecione um tipo de tarefa disponível.');
  const task={...(hasIndex?clone(previous[index]):{}),action:'CREATE_TASK',context_managed:true,title,due_in_minutes:due,type};
  if(hasIndex)replacements.set(index,task);else added.push(task);
 }
 const merged=previous.flatMap((action,index)=>managedTask(action)?replacements.has(index)?[replacements.get(index)]:[]:[clone(action)]);
 merged.push(...added);
 if(validate&&merged.length>15)fail('Use até 15 ações de entrada por etapa, incluindo as configurações avançadas.');
 return merged;
}

export function buildSimpleWorkflowPayload(policy,{enabled=policy.enabled,contextAnalysisEnabled=policy.config?.context_analysis_enabled===true,transitions=[],stageTasks={}}={}, {validate=true}={}){
 if(typeof enabled!=='boolean'||typeof contextAnalysisEnabled!=='boolean')fail('Informe se o avanço e a análise de contexto estão habilitados.');
 if(!Array.isArray(transitions))fail('Informe as transições do funil.');
 const allStages=policy.stages||[],stages=allStages.filter(visible),byId=new Map(stages.map(stage=>[Number(stage.id),stage]));
 const rules=policy.rules||[],priorIndexById=new Map(rules.flatMap((rule,index)=>rule.id!=null?[[Number(rule.id),index]]:[]));
 const replacements=new Map(),added=[];
 for(const draft of transitions){
  const originalId=id(draft.originalId),hasOriginalId=draft.originalId!==undefined&&draft.originalId!==null&&draft.originalId!=='',hasOriginalIndex=draft.originalIndex!==undefined&&draft.originalIndex!==null&&draft.originalIndex!=='',hasOriginal=hasOriginalId||hasOriginalIndex;
  const originalIndex=hasOriginalId?priorIndexById.get(originalId):hasOriginalIndex?Number(draft.originalIndex):null,original=hasOriginal?rules[originalIndex]:null;
  if(hasOriginal&&(!Number.isSafeInteger(originalIndex)||originalIndex<0||!original||!managedRule(original)||replacements.has(originalIndex)))fail('A regra mudou. Reabra a configuração do funil.');
  if(draft.enabled!==true){if(hasOriginal)replacements.set(originalIndex,null);continue;}
  const fromId=id(draft.from_stage_id),toId=id(draft.to_stage_id),from=byId.get(fromId),to=byId.get(toId),context=String(draft.natural_context??'').trim();
  if(validate&&(!from||!to||fromId===toId))fail('Selecione duas etapas diferentes deste funil.');
  const mode=draft.mode||'automatic';if(validate&&!['automatic','suggest','manual'].includes(mode))fail('Escolha entre avançar automaticamente ou sugerir o avanço.');
  if(validate&&(context.length<8||context.length>3000))fail('Descreva quando o card pode avançar com 8 a 3000 caracteres.');
  const fromPosition=Number(from?.local_position??allStages.indexOf(from)+1),toPosition=Number(to?.local_position??allStages.indexOf(to)+1);
  if(validate&&toPosition>fromPosition+1&&draft.allow_skip!==true)fail('Autorize explicitamente o salto de etapas desta transição.');
  const rule={...(original?clone(original):{priority:0,conditions:[],required_evidence:[],allow_reopen:false,allow_hold_override:false}),from_stage_id:fromId,to_stage_id:toId,event_type:'CONTEXT_MATCHED',context_managed:true,mode,natural_context:context,allow_skip:draft.allow_skip===true};
  if(hasOriginal)replacements.set(originalIndex,rule);else added.push(rule);
 }
 const mergedRules=rules.flatMap((rule,index)=>replacements.has(index)?replacements.get(index)?[replacements.get(index)]:[]:[clone(rule)]);
 mergedRules.push(...added);if(validate&&mergedRules.length>150)fail('Use até 150 transições por funil.');
 const taskEntries=stageTasks instanceof Map?[...stageTasks.entries()]:Object.entries(stageTasks||{}),taskMap=new Map();
 for(const [key,value]of taskEntries){const stageId=id(key);if(!byId.has(stageId)||taskMap.has(stageId))fail('A etapa das tarefas não está disponível neste funil.');taskMap.set(stageId,value);}
 const stagePolicies=Object.fromEntries(stages.map(stage=>{const stagePolicy=clone(stage.policy||{});if(taskMap.has(Number(stage.id)))stagePolicy.on_enter=mergeTasks(stagePolicy.on_enter,taskMap.get(Number(stage.id)),validate);return [stage.id,stagePolicy];}));
 return {revision:policy.revision,enabled,config:{...clone(policy.config||{}),context_analysis_enabled:contextAnalysisEnabled},stages:stagePolicies,rules:mergedRules};
}
