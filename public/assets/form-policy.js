import {googleFontCatalog} from './google-font-catalog.js';
export const formFonts=[...new Set(['sans-serif','serif','monospace','Arial','Verdana','Tahoma','Trebuchet MS','Georgia','Times New Roman','Courier New','Palatino','Garamond','Impact',...googleFontCatalog])];
export function visibleFormFields(fields,answers){const visible=[];for(const field of fields){const rule=field.condition;if(!rule?.enabled||(visible.some(f=>f.id===rule.fieldId)&&String(answers[rule.fieldId]??'')===rule.equals))visible.push(field);}return visible;}
