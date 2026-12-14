import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../public/assets/integrations-workspace.js',import.meta.url),'utf8');
const start=source.indexOf('function organizeIntegrationProviders('),end=source.indexOf('\nfunction integrationScopeKey(',start);
assert.ok(start>=0&&end>start,'The test exercises the actual integration organizer.');
const organizer=source.slice(start,end);
const expandedBlock=source.split('\n').find(line=>line.trim().startsWith('if(expanded){const card=root.querySelector('));

class Element{
 constructor(tag='section',className=''){this.tagName=tag.toUpperCase();this.className=className;this.id='';this.dataset={};this.children=[];this.parentElement=null;this.attributes=new Map();this.open=false;this._text='';this._html='';this.listeners=new Map();}
 get lastElementChild(){return this.children.at(-1)||null;}
 get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}
 set textContent(value){this._text=String(value);this.children=[];}
 setAttribute(key,value){this.attributes.set(key,String(value));if(key==='id')this.id=String(value);if(key==='class')this.className=String(value);}
 getAttribute(key){return key==='id'?this.id:this.attributes.get(key)??null;}
 append(...nodes){for(const node of nodes){node.remove();node.parentElement=this;this.children.push(node);}}
 before(node){this.parentElement.insertBefore(node,this);}
 after(node){const parent=this.parentElement,index=parent.children.indexOf(this);node.remove();node.parentElement=parent;parent.children.splice(index+1,0,node);}
 insertBefore(node,before){if(!before){this.append(node);return;}node.remove();const index=this.children.indexOf(before);assert.ok(index>=0);node.parentElement=this;this.children.splice(index,0,node);}
 remove(){if(this.parentElement){const siblings=this.parentElement.children,index=siblings.indexOf(this);if(index>=0)siblings.splice(index,1);this.parentElement=null;}}
 matches(selector){if(selector.startsWith('.'))return this.className.split(/\s+/).includes(selector.slice(1));if(selector.startsWith('#'))return this.id===selector.slice(1);if(selector==='[data-provider-target]')return Boolean(this.dataset.providerTarget);return this.tagName.toLowerCase()===selector.toLowerCase();}
 closest(selector){for(let node=this;node;node=node.parentElement)if(node.matches(selector))return node;return null;}
 querySelectorAll(selector){const result=[];for(const part of selector.split(',').map(value=>value.trim())){const direct=part.startsWith(':scope > '),target=direct?part.slice(9):part;const visit=node=>{for(const child of node.children){if(child.matches(target)&&!result.includes(child))result.push(child);if(!direct)visit(child);}};visit(this);}return result;}
 querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
 addEventListener(type,listener){if(!this.listeners.has(type))this.listeners.set(type,[]);this.listeners.get(type).push(listener);}
 set innerHTML(value){this._html=String(value);this.children=[];this._text='';if(/<summary\b/.test(this._html)){const summary=new Element('summary',this._html.match(/<summary[^>]*class="([^"]+)"/)?.[1]||'');summary._text=this._html.match(/<summary[^>]*>([\s\S]*?)<\/summary>/)?.[1]?.replace(/<[^>]*>/g,'')||'';if(/<svg/.test(this._html))summary.append(new Element('svg'));this.append(summary);}if(/<div class="integration-disclosure-body"/.test(this._html))this.append(new Element('div','integration-disclosure-body'));if(/<button\b/.test(this._html))this.append(new Element('button','ghost-button'));}
 get innerHTML(){return this._html;}
 insertAdjacentHTML(_where,value){const key=String(value).match(/data-provider-target="([^"]+)"/)?.[1];if(key){const button=new Element('button');button.dataset.providerTarget=key;this.append(button);}}
 scrollIntoView(){}
}
function fixture(options={}){
 const root=new Element('section');root.id='view-meta';const heading=new Element('div','section-head'),agenda=new Element('section','panel google-integration-card'),meta=new Element('section','panel meta-login-card'),ads=new Element('details','panel google-ads-card'),whatsapp=new Element('details','official-meta-details'),instagram=new Element('details','instagram-integration-card'),ownApp=new Element('details','own-meta-app'),readiness=new Element('section','integration-readiness'),assets=new Element('section','meta-assets');
 const identity=new Map();for(const [key,card,bodyClass]of[['agenda',agenda,'agenda-original-body'],['google-ads',ads,'google-ads-body'],['meta',meta,'meta-original-body'],['whatsapp',whatsapp,'meta-layout']]){if(card.tagName==='DETAILS'){const summary=new Element('summary');summary.append(new Element('span','stage-badge'),new Element('svg'));card.append(summary);}const body=new Element('div',bodyClass),input=new Element('input');input.id=key+'-existing-control';body.append(input);card.append(body);identity.set(key,{card,body,input});}
 instagram.append(new Element('summary'));root.append(heading,agenda,meta,ads,whatsapp,instagram,ownApp,readiness,assets);const retries=[];
 const document={createElement:tag=>new Element(tag),querySelector:selector=>selector==='#view-meta'?root:root.querySelector(selector)};
 const context={document,escapeHtml:value=>String(value),icon:()=>'<svg></svg>',renderMeta:value=>retries.push(value),matchMedia:()=>({matches:true})};
 runInNewContext(organizer+'\nthis.organize=organizeIntegrationProviders;',context);
 const status={connected:true,oauth_connected:true,...options.status},google={connected:true,...options.google},adsStatus={connected:true,...options.adsStatus};context.organize({status,google,adsStatus,known:options.known||{meta:true,google:true,google_ads:true}});
 return {root,heading,agenda,meta,ads,whatsapp,instagram,ownApp,readiness,assets,identity,retries,context,providers:root.querySelector('.integration-provider-list')};
}
const keys=['agenda','google-ads','meta','whatsapp'];

test('Integrations exposes one disclosure per provider while keeping the original controls and Meta entry points',()=>{
 const f=fixture();assert.equal(f.root.querySelectorAll('.integration-provider-nav').length,0);assert.equal(f.root.querySelectorAll('[data-provider-target]').length,0);
 assert.deepEqual(f.providers.children.map(card=>card.dataset.integrationProvider),keys);assert.equal(f.providers.children.length,4);
 for(const key of keys){const entries=f.root.querySelectorAll('#integration-provider-'+key);assert.equal(entries.length,1,key+' must have one entry');assert.equal(entries[0].tagName,'DETAILS');assert.equal(entries[0].open,false);const original=f.identity.get(key);assert.equal(entries[0].querySelector('#'+key+'-existing-control'),original.input);}
 assert.equal(f.root.querySelector('#integration-provider-google-ads'),f.ads);assert.equal(f.root.querySelector('#integration-provider-whatsapp'),f.whatsapp);
 const metaDisclosure=f.root.querySelector('#integration-provider-meta');assert.ok(metaDisclosure.matches('.integration-provider-disclosure'));assert.equal(f.instagram.closest('.integration-provider-disclosure'),metaDisclosure);assert.equal(f.ownApp.closest('.integration-provider-disclosure'),metaDisclosure);assert.equal(f.assets.closest('.integration-provider-disclosure'),metaDisclosure);assert.equal(f.readiness.closest('.integration-provider-disclosure'),metaDisclosure);assert.ok(f.readiness.closest('.integration-permissions'));
});

test('connection and reauthorization states remain visible in the single provider headings',()=>{
 const f=fixture({status:{connected:true,oauth_connected:false,requires_reauthorization:true},google:{connected:true,needs_reconnect:true},adsStatus:{connected:true}}),labels=Object.fromEntries(keys.map(key=>[key,f.root.querySelector('#integration-provider-'+key).querySelector(':scope > summary').querySelector('.integration-status-badge')]));
 assert.equal(labels.agenda.textContent,'Não conectado');assert.equal(labels.meta.textContent,'Não conectado');assert.equal(labels['google-ads'].textContent,'Conectado');assert.equal(labels.whatsapp.textContent,'Reautorização necessária');
 assert.ok(labels['google-ads'].matches('.is-connected'));assert.ok(labels.whatsapp.matches('.is-disconnected'));for(const key of ['google-ads','whatsapp'])assert.equal(f.root.querySelector('#integration-provider-'+key).querySelector(':scope > summary').querySelectorAll(':scope > .stage-badge').length,0,'The heading must not retain a duplicate status badge.');
});

test('an unknown provider gets its own retry while healthy cards preserve their original bodies',()=>{
 const f=fixture({known:{meta:true,google:false,google_ads:true}}),unknown=f.root.querySelector('#integration-provider-agenda'),badge=unknown.querySelector('.integration-status-badge'),body=unknown.querySelector('.integration-disclosure-body');assert.equal(badge.textContent,'Não verificado');assert.match(body.innerHTML,/Não foi possível confirmar esta conexão/);assert.equal(unknown.querySelector('#agenda-existing-control'),null);
 body.querySelector('button').onclick();assert.equal(f.retries.length,1);assert.equal(f.retries[0].expanded,'agenda');assert.equal(f.root.querySelector('#integration-provider-google-ads').querySelector('#google-ads-existing-control'),f.identity.get('google-ads').input);assert.equal(f.root.querySelector('#integration-provider-whatsapp').querySelector('#whatsapp-existing-control'),f.identity.get('whatsapp').input);
});

test('expanded-provider returns still address the same disclosure without depending on a second navigation row',()=>{
 assert.ok(expandedBlock,'The existing return/retry path must still support expanded provider options.');
 for(const expanded of keys){const f=fixture();runInNewContext(expandedBlock,{root:f.root,expanded});for(const key of keys)assert.equal(f.root.querySelector('#integration-provider-'+key).open,key===expanded);assert.equal(f.root.querySelectorAll('[data-provider-target]').length,0);}
});
