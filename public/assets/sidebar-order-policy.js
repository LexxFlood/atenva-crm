export const sidebarGroups={main:['overview','inbox','meta-ads','email','pipeline','qualification','contacts','content-approval','forms','automations','tasks'],intelligence:['agent','knowledge','meta','administration']};
export function normalizeSidebarOrder(value,{strict=false}={}){
 if(strict&&(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!Object.hasOwn(sidebarGroups,key))))throw Error('Formato da ordem do menu inválido.');
 return Object.fromEntries(Object.entries(sidebarGroups).map(([group,defaults])=>{
  const input=value?.[group];if(strict&&!Array.isArray(input))throw Error('Informe a ordem dos dois grupos do menu.');const valid=Array.isArray(input)?input:[];
  if(strict&&(valid.length>defaults.length||valid.some(id=>typeof id!=='string'||!defaults.includes(id))||new Set(valid).size!==valid.length))throw Error('Mantenha cada item no seu grupo, sem repetições.');
  const saved=[...new Set(valid.filter(id=>defaults.includes(id)))];return [group,[...saved,...defaults.filter(id=>!saved.includes(id))]];
 }));
}
