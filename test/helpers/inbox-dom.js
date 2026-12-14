export class InboxNode{
 constructor(id,markup=''){this.dataset={inboxRow:String(id)};this.markup=markup;this.parent=null;const classes=new Set(markup.includes(' active')?['active']:[]);this.classList={contains:name=>classes.has(name),toggle(name,enabled){if(enabled)classes.add(name);else classes.delete(name);}};}
 matches(selector){return selector==='[data-inbox-row]';}
 get nextElementSibling(){if(!this.parent)return null;return this.parent.children[this.parent.children.indexOf(this)+1]||null;}
 remove(){if(this.parent){const parent=this.parent;parent.children.splice(parent.children.indexOf(this),1);this.parent=null;}}
 replaceWith(node){const parent=this.parent,index=parent.children.indexOf(this);node.remove();parent.children[index]=node;node.parent=parent;this.parent=null;}
}
const parse=markup=>[...markup.matchAll(/<div class="conversation-row[^>]*data-inbox-row="(\d+)"[^>]*>[\s\S]*?<\/div>/g)].map(match=>new InboxNode(match[1],match[0]));
export class InboxList{
 constructor(){this.children=[];this.scrollTop=140;this.writes=0;this.ownerDocument={createElement:()=>{const content={children:[]};Object.defineProperty(content,'firstElementChild',{get(){return content.children[0]||null;}});const template={content};Object.defineProperty(template,'innerHTML',{set(value){content.children=parse(value);}});return template;}};}
 get innerHTML(){return this.children.length?this.children.map(node=>node.markup).join(''):this.emptyMarkup||'';}
 set innerHTML(value){this.writes++;this.replaceChildren();this.emptyMarkup=value;for(const node of parse(value))this.insertBefore(node,null);}
 get firstElementChild(){return this.children[0]||null;}
 get childElementCount(){return this.children.length;}
 replaceChildren(){for(const node of this.children)node.parent=null;this.children=[];this.emptyMarkup='';}
 insertBefore(node,cursor){if(node.children){for(const child of [...node.children])this.insertBefore(child,cursor);return;}node.remove();const index=cursor?this.children.indexOf(cursor):this.children.length;if(index<0)throw new Error('Invalid cursor');this.children.splice(index,0,node);node.parent=this;}
}
