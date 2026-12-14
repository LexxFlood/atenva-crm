import test from 'node:test';
import assert from 'node:assert/strict';
import readXlsxFile from 'read-excel-file/node';
import {contactExportTable,csvDocument,safeCsvCell,xlsxDocument} from '../public/assets/contact-export-format.js';

test('exports only chosen fields, preserving numeric values and Portuguese labels',()=>{
 const table=contactExportTable([{name:'João',phone:'+5511999998888',email:'secret@test.com',value_cents:12345,lead_temperature:'hot',commercial_type:'prospect',deal_status:'open'}],['name','value_cents','lead_temperature','commercial_type','deal_status']);
 assert.deepEqual(table,[['Nome','Valor (R$)','Intenção','Tipo de contato','Status do negócio'],['João',123.45,'Alta','Prospect','Em aberto']]);
 assert.ok(!JSON.stringify(table).includes('secret@test.com'));
 assert.deepEqual(contactExportTable([{value_cents:''},{value_cents:null},{value_cents:0}],['value_cents']),[['Valor (R$)'],[''],[''],[0]]);
 assert.throws(()=>contactExportTable([],[]),/campo/);assert.throws(()=>contactExportTable([] ,['__proto__']),/campo/);
});
test('CSV safely quotes newlines and formula-like cells without exposing markup as code',()=>{
 assert.equal(safeCsvCell('Nome "com aspas"\nlinha'),'"Nome ""com aspas""\nlinha"');
 for(const value of ['=SUM(1,2)','+5511999998888','-1+2','@cmd',' \t=cmd','\rline'])assert.ok(safeCsvCell(value).startsWith('"\''));
 assert.equal(csvDocument([['Nome','Email'],['<script>','a@test.com']]),'\ufeff"Nome","Email"\r\n"<script>","a@test.com"');
});
test('Excel export is a real readable XLSX with literal text cells and proper numeric values',async()=>{
 const rows=[['Nome','Valor','Observações'],['=HYPERLINK("https://invalid")',12.34,'João & <Equipe>\nOutro'],['+5511999998888',0,'"aspas"']];
 const file=xlsxDocument(rows);assert.equal(Buffer.from(file).subarray(0,2).toString(),'PK');
 const actual=await readXlsxFile(Buffer.from(file));assert.deepEqual(actual,rows);
});
