import {createHash} from 'node:crypto';

export const importError=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
export const importText=value=>String(value??'').normalize('NFKC').trim();
export const importKey=value=>importText(value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'');
export const importHash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function importPhone(value){
 const raw=importText(value).replace(/^'\s*(?=\+?\d)/,'').replace(/\.0$/,'');if(raw.length>40||!/^\+?[\d\s().-]+$/.test(raw))return null;let digits=raw.replace(/\D/g,'');
 if(!digits)return null;const international=raw.startsWith('+')||raw.startsWith('00');if(raw.startsWith('00'))digits=digits.slice(2);
 if(!international&&(digits.length===10||digits.length===11))digits=`55${digits}`;
 return (international?/^[1-9]\d{7,14}$/:/^[1-9]\d{11,14}$/).test(digits)?`+${digits}`:null;
}
function csvRows(text,delimiter){
 const rows=[];let row=[],cell='',quoted=false,closed=false;
 const push=()=>{row.push(cell);cell='';closed=false;};
 for(let i=0;i<text.length;i++){
  const ch=text[i];if(quoted){if(ch==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(ch==='"'){quoted=false;closed=true;}else cell+=ch;continue;}
  if(ch==='"'){if(cell||closed)throw importError('CSV inválido: confira as aspas dos campos.');quoted=true;continue;}
  if(ch===delimiter){push();continue;}
  if(ch==='\r'||ch==='\n'){if(ch==='\r'&&text[i+1]==='\n')i++;push();if(row.some(value=>value.trim()))rows.push(row);row=[];if(rows.length>501)throw importError('Importe até 500 linhas por arquivo.');continue;}
  if(closed&&!/\s/.test(ch))throw importError('CSV inválido: há texto depois de uma aspa de fechamento.');
  if(!closed)cell+=ch;
 }
 if(quoted)throw importError('CSV inválido: há aspas sem fechamento.');push();if(row.some(value=>value.trim()))rows.push(row);return rows;
}
function validateXlsxSize(buffer){
 // Bound decompression before the spreadsheet reader sees an uploaded ZIP.
 let entries=0,total=0;for(let offset=0;offset+46<=buffer.length;offset++)if(buffer.readUInt32LE(offset)===0x02014b50){entries++;total+=buffer.readUInt32LE(offset+24);if(entries>1000||total>20_000_000)throw importError('A planilha expandida é muito grande. Divida o arquivo em partes menores.',413);offset+=45;}
 if(!entries)throw importError('Arquivo XLSX inválido. Exporte novamente a planilha.');
}
export async function readImportSheet(input={}){
 const fileName=importText(input.file_name).slice(0,160),encoded=String(input.content_base64??'');
 if(!fileName||!encoded)throw importError('Selecione um arquivo CSV ou XLSX.');
 if(encoded.length>2_800_000||!/^[-A-Za-z0-9+/=\s]+$/.test(encoded))throw importError('O arquivo deve ter até 2 MB.',413);
 const bytes=Buffer.from(encoded,'base64');if(!bytes.length||bytes.length>2_097_152)throw importError('O arquivo deve ter até 2 MB.',413);
 const extension=fileName.split('.').pop().toLowerCase();let matrix;
 if(extension==='xlsx'){validateXlsxSize(bytes);try{const {default:readXlsxFile}=await import('read-excel-file/node');matrix=await readXlsxFile(bytes);}catch(error){if(error.statusCode)throw error;throw importError('Não foi possível ler o XLSX. Exporte novamente a primeira aba da planilha.');}}
 else if(['csv','tsv'].includes(extension)){const text=bytes.toString('utf8').replace(/^\uFEFF/,'');if(text.includes('\uFFFD'))throw importError('Salve o CSV com codificação UTF-8.');const first=text.split(/\r?\n/)[0];const delimiter=extension==='tsv'?'\t':(first.match(/;/g)||[]).length>(first.match(/,/g)||[]).length?';':',';matrix=csvRows(text,delimiter);}
 else throw importError('Formato não aceito. Use CSV ou XLSX.');
 if(!matrix||matrix.length<2)throw importError('O arquivo precisa ter um cabeçalho e pelo menos uma linha.');
 if(matrix.length>501)throw importError('Importe até 500 linhas por arquivo.');
 const headers=matrix[0].map(importText);if(!headers.length||headers.length>60||headers.every(value=>!value))throw importError('Use de 1 a 60 colunas com cabeçalho.');
 const rows=matrix.slice(1).map((cells,index)=>({row_number:index+2,cells:headers.map((_,i)=>cells[i] instanceof Date?cells[i].toISOString().slice(0,10):importText(cells[i]))})).filter(row=>row.cells.some(Boolean));
 if(rows.some(row=>row.cells.some(value=>value.length>8000)))throw importError('Há uma célula com mais de 8.000 caracteres. Reduza o conteúdo antes de importar.');
 return {file_name:fileName,headers,rows,sample:rows.slice(0,5).map(row=>row.cells)};
}
export function mapImportSheet(sheet,fields,mapping){
 if(mapping!==undefined&&(!mapping||typeof mapping!=='object'||Array.isArray(mapping)))throw importError('O mapeamento das colunas é inválido.');
 const result={};for(const field of fields){const specified=mapping&&Object.hasOwn(mapping,field.key);const index=specified?mapping[field.key]:sheet.headers.findIndex(header=>[field.key,...field.aliases||[]].includes(importKey(header)));if(index===null||index===''||index===-1)continue;if(!Number.isSafeInteger(index)||index<0||index>=sheet.headers.length)throw importError(`Selecione uma coluna válida para ${field.label}.`);result[field.key]=index;}
 if(mapping&&Object.keys(mapping).some(key=>!fields.some(field=>field.key===key)))throw importError('Há um campo de importação desconhecido.');
 return result;
}
export function mappedImportRow(row,mapping){return Object.fromEntries(Object.entries(mapping).map(([key,index])=>[key,row.cells[index]||'']));}
export function publicImportFields(fields){return fields.map(({key,label,required})=>({key,label,required:Boolean(required)}));}
