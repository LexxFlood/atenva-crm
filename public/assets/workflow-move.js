// Manual moves carry concurrency metadata without requesting confirmation.
export function workflowMoveGuard(deal,body={}){
 const uuid=deal?.workflow_uuid,rawVersion=deal?.workflow_version,version=Number(rawVersion);
 if(typeof uuid!=='string'||!uuid.trim()||!['number','string'].includes(typeof rawVersion)||String(rawVersion).trim()===''||!Number.isSafeInteger(version)||version<0)return null;
 const expected=`${uuid}:${version}`,unquote=value=>String(value).replace(/^"|"$/g,'');
 if(body.expected_deal_uuid!==undefined&&body.expected_deal_uuid!==uuid||body.expected_version!==undefined&&unquote(body.expected_version)!==expected||body.workflow_expected_version!==undefined&&unquote(body.workflow_expected_version)!==expected)throw new Error('O negócio mudou. Atualize os dados antes de mover.');
 const status=body.status||(body.stage_id?'open':null);
 return {...body,expected_deal_uuid:uuid,expected_version:expected,workflow_expected_version:expected,...(status?{status}:{}),...(body.stage_id?{reopen:deal.status!=='open'&&status==='open'}:{})};
}

export function workflowMoveFields({detail,toStageId=null,status,isCurrent=()=>true}){
 if(!isCurrent())return null;
 if(!detail?.deal||!detail.etag)throw new Error('Atualize os dados do negócio antes de mover.');
 const stages=detail.stages||[],selected=Number(toStageId)||null;
 const target=selected?stages.find(stage=>Number(stage.id)===selected):stages.find(stage=>stage.type===(status==='won'?'WON':status==='lost'?'LOST':''))||stages.find(stage=>Number(stage.id)===Number(detail.deal.stage_id));
 if(!target||target.is_visible===false||target.is_visible===0)throw new Error('Esta etapa não está disponível no funil do negócio.');
 const outcome=target.type==='WON'?'won':['LOST','ARCHIVED'].includes(target.type)?'lost':null;
 const targetStatus=selected&&outcome?outcome:status||outcome||'open';
 return {workflow_expected_version:detail.etag,status:targetStatus,reopen:detail.deal.status!=='open'&&targetStatus==='open'};
}
