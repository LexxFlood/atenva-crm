// A list belongs to one mounted, company-scoped inbox. Detached lists and their
// contact data are released together; no row cache is shared between accounts.
const lists=new WeakMap();
const signature=(item,revision)=>JSON.stringify([revision(item),item]);
export function createInboxBatches({size=80}={}){
 let key=null,limit=size;
 return {more(){limit+=size;},view(items,{filterKey='',selectedId=null}={}){
  const reset=key!==filterKey;if(reset){key=filterKey;limit=size;}
  const visible=items.slice(0,limit),selected=items.find(item=>Number(item.id)===Number(selectedId)),extra=Boolean(selected&&!visible.some(item=>item.id===selected.id));if(extra)visible.push(selected);
  return {items:visible,total:items.length,shown:visible.length,remaining:items.length-visible.length,extra,reset};
 }};
}
export function primeInboxList(list,items,{revision=()=>''}={}){
 if(!list)return;
 const nodes=new Map([...list.children].filter(node=>node.matches('[data-inbox-row]')).map(node=>[node.dataset.inboxRow,node]));
 const rows=new Map();for(const item of items){const node=nodes.get(String(item.id));if(node)rows.set(String(item.id),{node,signature:signature(item,revision),markup:null});}
 lists.set(list,{rows,empty:items.length===0?list.innerHTML:null});
}
export function reconcileInboxList(list,items,selectedId,{renderRow,emptyMarkup,revision=()=>''}){
 let record=lists.get(list);if(!record){record={rows:new Map(),empty:null};lists.set(list,record);}
 const top=list.scrollTop,ids=new Set(items.map(item=>String(item.id)));let changed=false;
 for(const [id,row]of record.rows)if(!ids.has(id)){row.node.remove();record.rows.delete(id);changed=true;}
 if(!items.length){if(record.empty!==emptyMarkup){list.innerHTML=emptyMarkup;record.empty=emptyMarkup;changed=true;}if(changed)list.scrollTop=top;return changed;}
 if(!record.rows.size&&list.childElementCount){list.replaceChildren();changed=true;}
 record.empty=null;let cursor=list.firstElementChild;
 for(const item of items){
  const id=String(item.id),nextSignature=signature(item,revision);let row=record.rows.get(id);
  if(!row||row.signature!==nextSignature){
   const markup=renderRow(item);
   if(!row||row.markup!==markup){const template=list.ownerDocument.createElement('template');template.innerHTML=markup;const node=template.content.firstElementChild;if(!node)throw new Error('A conversa não pôde ser exibida.');if(row){if(cursor===row.node)cursor=node;row.node.replaceWith(node);}row={node,markup,signature:nextSignature};record.rows.set(id,row);changed=true;}
   else row.signature=nextSignature;
  }
  const active=Number(item.id)===Number(selectedId);if(row.node.classList.contains('active')!==active){row.node.classList.toggle('active',active);changed=true;}
  if(row.node!==cursor){list.insertBefore(row.node,cursor);changed=true;}cursor=row.node.nextElementSibling;
 }
 if(changed)list.scrollTop=top;
 return changed;
}
