const presets={
 qualified:{label:'Lead qualificado',event_type:'LEAD_QUALIFIED',type:'QUALIFIED',name:/qualific/i,conditions:[{field:'profile.need',operator:'exists'}],required_evidence:[]},
 meeting:{label:'Reunião confirmada',event_type:'MEETING_SCHEDULED',name:/reuni|agend|demonstra/i,conditions:[],required_evidence:['calendar_event_id']},
 proposal:{label:'Proposta enviada',event_type:'PROPOSAL_SENT',type:'PROPOSAL',name:/proposta|orçamento|orcamento/i,conditions:[],required_evidence:['document_id']},
 payment:{label:'Pagamento confirmado',event_type:'PAYMENT_CONFIRMED',type:'WON',name:/ganho|conclu[ií]do/i,conditions:[],required_evidence:['transaction_id','value_cents','currency']}
};
export const workflowPresets=Object.entries(presets).map(([id,preset])=>({id,label:preset.label}));
export function workflowPresetRule(id,stages){
 const preset=presets[id],available=stages.filter(stage=>stage.is_visible!==0&&stage.is_visible!==false);if(!preset||available.length<2)return null;
 let target=available.find(stage=>preset.type&&stage.policy?.stage_type===preset.type)||(id!=='payment'&&available.find(stage=>preset.name.test(stage.name)));
 if(id==='payment'&&!target)return null;
 target||=available[1];let index=available.indexOf(target);if(index===0){target=available[1];index=1;}
 const source=available.slice(0,index).reverse().find(stage=>!['WON','LOST','ARCHIVED'].includes(stage.policy?.stage_type));if(!source)return null;
 return {from_stage_id:source.id,to_stage_id:target.id,event_type:preset.event_type,mode:'automatic',priority:0,conditions:preset.conditions.map(condition=>({...condition})),required_evidence:[...preset.required_evidence],allow_skip:Number(target.local_position??index)>Number(source.local_position??available.indexOf(source))+1,allow_reopen:false,allow_hold_override:false};
}
