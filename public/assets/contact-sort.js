export const contactSortOptions=[['name_asc','Nome A–Z'],['name_desc','Nome Z–A'],['created_desc','Data de adição: mais recentes'],['created_asc','Data de adição: mais antigos']];
export const contactSortValue=value=>contactSortOptions.some(([key])=>key===value)?value:'created_desc';
const nameOrder=new Intl.Collator('pt-BR',{sensitivity:'base'});
function addedAt(value){
 const raw=String(value??'').trim();
 const utc=/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(raw)?raw.replace(' ','T')+'Z':raw;
 return Date.parse(utc)||0;
}
// Sort the lightweight, complete set before taking a page. ID resolves equal
// names deterministically, including equivalent case and accent spellings.
export function sortContactRecords(records,value){
 const sort=contactSortValue(value),direction=sort.endsWith('_desc')?-1:1;
 return [...records].sort((a,b)=>sort.startsWith('name_')?direction*nameOrder.compare(String(a.name??''),String(b.name??''))||Number(a.id)-Number(b.id):direction*(addedAt(a.created_at)-addedAt(b.created_at)||Number(a.id)-Number(b.id)));
}
