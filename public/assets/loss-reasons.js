import {openCompanyCatalog} from './company-catalog-editor.js';
export async function openLossReasonManager({api,onClose=()=>{},isCurrent=()=>true,permissions,readOnly=false}){
 let changed=false;
 const dialog=await openCompanyCatalog({permissions:readOnly?{create:false,edit:false,delete:false,reorder:false}:permissions,appearance:false,title:'Motivos de perda',singular:'motivo',description:'Configure os motivos usados em todos os funis e relatórios desta empresa.',defaultIcon:'flag',defaultColor:'#B65353',isCurrent,
 load:()=>api('/api/loss-reasons',{fresh:true}),
 mutate:(action,body)=>api(action==='order'?'/api/loss-reasons/order':action==='create'?'/api/loss-reasons':`/api/loss-reasons/${body.id}`,{method:{create:'POST',edit:'PATCH',delete:'DELETE',order:'PUT'}[action],body,timeoutMs:90_000}),onChange:()=>{changed=true;}});
 if(dialog?.isConnected)dialog.addEventListener('close',()=>void onClose(changed),{once:true});
}
