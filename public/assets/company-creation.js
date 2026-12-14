// Keep the attempt ID after errors: an interrupted response may already have
// created the tenant. Changed input represents a new, explicit attempt.
export function creationPayload(form,data,uuid=()=>crypto.randomUUID()){
 const fingerprint=JSON.stringify(data);
 if(form.dataset.creationFingerprint!==fingerprint){form.dataset.creationFingerprint=fingerprint;form.dataset.creationRequestId=uuid();}
 return {...data,creation_request_id:form.dataset.creationRequestId};
}
export async function submitCompanyOnce(form,submit){
 if(form.dataset.creationPending==='true'||form.dataset.creationComplete==='true')return;
 form.dataset.creationPending='true';
 const buttons=[...form.querySelectorAll('button')],disabled=buttons.map(button=>button.disabled);
 buttons.forEach(button=>button.disabled=true);
 try{const result=await submit();form.dataset.creationComplete='true';return result;}
 finally{form.dataset.creationPending='false';if(form.dataset.creationComplete!=='true')buttons.forEach((button,i)=>button.disabled=disabled[i]);}
}
