import {googleFontCatalog} from './google-font-catalog.js';
export const formFonts=[...new Set(['sans-serif','serif','monospace','Arial','Verdana','Tahoma','Trebuchet MS','Georgia','Times New Roman','Courier New','Palatino','Garamond','Impact',...googleFontCatalog])];
export function visibleFormFields(fields,answers){const visible=[];for(const field of fields){const rule=field.condition;if(!rule?.enabled||(visible.some(f=>f.id===rule.fieldId)&&String(answers[rule.fieldId]??'')===rule.equals))visible.push(field);}return visible;}
export function routedFormFields(config,answers){
 if(config.logicEnabled===undefined)return visibleFormFields(config.fields,answers);
 if(!config.logicEnabled)return config.fields;
 const route=[];let index=0;
 while(index<config.fields.length){const field=config.fields[index];route.push(field);const target=field.type==='select'?field.branches?.[answers[field.id]]:null;if(target==='end')break;if(target){const next=config.fields.findIndex(f=>f.id===target);if(next<=index)break;index=next;}else index++;}
 return route;
}
