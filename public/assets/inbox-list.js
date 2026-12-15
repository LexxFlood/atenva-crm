// A list belongs to one mounted, company-scoped inbox. Detached lists and their
// contact data are released together; no row cache is shared between accounts.
const lists=new WeakMap();
const signature=(item,revision)=>JSON.stringify([revision(item),item]);
function preserveListViewport(list,top){
 const doc=list.ownerDocument,active=doc.activeElement,row=active?.closest?.('[data-inbox-row]'),nativeAnchor=top>0&&doc.defaultView?.CSS?.supports('overflow-anchor','auto');let focus=null;
 if(row?.parentElement===list){const path=[];for(let node=active;node!==row;node=node.parentElement)path.unshift([...node.parentElement.children].indexOf(node));focus={node:active,id:row.dataset.inboxRow,path,tag:active.tagName,actions:[...active.attributes].filter(attribute=>attribute.name.startsWith('data-')).map(attribute=>[attribute.name,attribute.value]),className:active.className};}
 return rows=>{
  // Let the browser retain its visible row when content arrives above it. A
  // forced scrollTop write would cancel that anchoring and jump the reader.
  if(!nativeAnchor)list.scrollTop=top;
  if(focus&&!focus.node.isConnected){const replacement=rows.get(focus.id)?.node;let target=replacement;
   if(focus.actions.length){const candidates=[...replacement?.querySelectorAll(focus.tag)||[]].filter(node=>focus.actions.every(([name,value])=>node.getAttribute(name)===value));target=candidates.find(node=>node.className===focus.className)||candidates[0];}
   else for(const index of focus.path)target=target?.children[index];
   if(target?.tagName===focus.tag)target.focus({preventScroll:true});
  }
 };
}
function patchRow(node,next){
 if(node.nodeType!==next.nodeType||node.nodeName!==next.nodeName)return false;
 if(node.nodeType!==1){if(node.nodeValue!==next.nodeValue)node.nodeValue=next.nodeValue;return true;}
 if(node.classList.contains('is-photo-ready')&&next.classList.contains('contact-avatar')){
  const photo=node.querySelector('img[data-contact-photo]')?.getAttribute('src');
  if(photo&&photo===next.querySelector('img[data-contact-photo]')?.getAttribute('src'))next.classList.add('is-photo-ready');
 }
 for(const attribute of [...node.attributes])if(!next.hasAttribute(attribute.name))node.removeAttribute(attribute.name);
 for(const attribute of next.attributes){if(attribute.name==='aria-expanded'&&node.hasAttribute('data-inbox-menu'))continue;if(node.getAttribute(attribute.name)!==attribute.value)node.setAttribute(attribute.name,attribute.value);}
 let cursor=node.firstChild;
 for(const child of [...next.childNodes]){if(!cursor){node.append(child);continue;}const following=cursor.nextSibling;if(!patchRow(cursor,child))cursor.replaceWith(child);cursor=following;}
 while(cursor){const following=cursor.nextSibling;cursor.remove();cursor=following;}return true;
}
export function createInboxBatches({size=80}={}){
 let key=null,limit=size;
 return {more(){limit+=size;},view(items,{filterKey='',selectedId=null}={}){
  const reset=key!==filterKey;if(reset){key=filterKey;limit=size;}
  const visible=items.slice(0,limit),selected=selectedId==null?null:items.find(item=>Number(item.id)===Number(selectedId)),extra=Boolean(selected&&!visible.some(item=>item.id===selected.id));if(extra)visible.push(selected);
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
 const top=list.scrollTop,ids=new Set(items.map(item=>String(item.id)));let changed=false,restore=null,template=null;
 const beforeChange=()=>{restore??=preserveListViewport(list,top);},parse=markup=>{template??=list.ownerDocument.createElement('template');template.innerHTML=markup;return template.content;};
 for(const [id,row]of record.rows)if(!ids.has(id)){beforeChange();row.node.remove();record.rows.delete(id);changed=true;}
 if(!items.length){if(record.empty!==emptyMarkup){beforeChange();list.innerHTML=emptyMarkup;record.empty=emptyMarkup;changed=true;}if(changed)(restore||(()=>{list.scrollTop=top;}))(record.rows);return changed;}
 if(!record.rows.size&&list.childElementCount){beforeChange();list.replaceChildren();changed=true;}
 record.empty=null;let cursor=list.firstElementChild;const pending=[];
 const flush=()=>{
  if(!pending.length)return;
  const fragment=parse(pending.map(row=>row.markup).join('')),nodes=[...fragment.children];if(nodes.length!==pending.length)throw new Error('A conversa não pôde ser exibida.');beforeChange();
  for(const [index,row]of pending.entries()){row.node=nodes[index];row.node.classList.toggle('active',Number(row.id)===Number(selectedId));record.rows.set(row.id,row);}
  list.insertBefore(fragment,cursor);pending.length=0;changed=true;
 };
 for(const item of items){
  const id=String(item.id),nextSignature=signature(item,revision);let row=record.rows.get(id);
  if(!row){pending.push({id,markup:renderRow(item),signature:nextSignature});continue;}
  flush();
  if(row.signature!==nextSignature){
   const markup=renderRow(item);
   if(row.markup!==markup){const node=parse(markup).firstElementChild;if(!node)throw new Error('A conversa não pôde ser exibida.');beforeChange();if(row.node.nodeType!==1||!patchRow(row.node,node)){if(cursor===row.node)cursor=node;row.node.replaceWith(node);row.node=node;}row.markup=markup;row.signature=nextSignature;changed=true;}
   else row.signature=nextSignature;
  }
  const active=Number(item.id)===Number(selectedId);if(row.node.classList.contains('active')!==active){row.node.classList.toggle('active',active);changed=true;}
  if(row.node!==cursor){beforeChange();list.insertBefore(row.node,cursor);changed=true;}cursor=row.node.nextElementSibling;
 }
 flush();if(changed){if(restore)restore(record.rows);else list.scrollTop=top;}
 return changed;
}
