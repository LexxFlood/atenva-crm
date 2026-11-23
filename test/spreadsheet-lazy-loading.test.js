import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const folder=mkdtempSync(join(tmpdir(),'atenva-lazy-spreadsheet-'));
process.env.DATABASE_PATH=join(folder,'db');process.env.WHATSAPP_SIMULATE='true';
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const readerLoads=[],hooks=registerHooks({load(url,context,nextLoad){if(url.includes('/node_modules/read-excel-file/'))readerLoads.push(url);return nextLoad(url,context);}});
const {db}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();
await import('../src/api.js');
const {readImportSheet}=await import('../src/import-sheet.js');const {parseCampaignFile}=await import('../src/campaigns.js');
const {xlsxDocument,csvDocument}=await import('../public/assets/contact-export-format.js');
after(()=>{hooks.deregister();db.close();rmSync(folder,{recursive:true,force:true});});
const matrix=[['Nome','Telefone','Consentimento','Campo 1'],['Pessoa Álvares','61995550123','sim','Demonstração 🟢'],['Segunda Pessoa','61995550124','não','Plano & dados']],csv=Buffer.from(csvDocument(matrix)).toString('base64');
let csvSheet,csvCampaign;

test('opening the API and using CSV or rejected uploads never loads the optional XLSX reader',async()=>{
 assert.deepEqual(readerLoads,[]);
 [csvSheet,csvCampaign]=await Promise.all([readImportSheet({file_name:'contatos.csv',content_base64:csv}),parseCampaignFile({fileName:'campanha.csv',dataBase64:csv})]);
 assert.deepEqual(csvSheet.headers,matrix[0]);assert.deepEqual(csvSheet.rows.map(row=>row.cells),matrix.slice(1));assert.deepEqual(csvCampaign.rows.map(row=>({name:row.name,phone:row.phone,consent:row.consent,variables:row.variables})),[{name:'Pessoa Álvares',phone:'+5561995550123',consent:'granted',variables:{1:'Demonstração 🟢'}},{name:'Segunda Pessoa',phone:'+5561995550124',consent:'revoked',variables:{1:'Plano & dados'}}]);
 await assert.rejects(()=>readImportSheet({file_name:'inválido.xlsx',content_base64:Buffer.from('not a zip').toString('base64')}),error=>error.statusCode===400&&/XLSX inválido/.test(error.message));
 await assert.rejects(()=>readImportSheet({file_name:'grande.xlsx',content_base64:Buffer.alloc(2_097_153).toString('base64')}),error=>error.statusCode===413);
 await assert.rejects(()=>parseCampaignFile({fileName:'grande.xlsx',dataBase64:Buffer.alloc(1_200_001).toString('base64')}),error=>error.statusCode===413);
 await assert.rejects(()=>readImportSheet({file_name:'contatos.xls',content_base64:csv}),error=>error.statusCode===400&&/Formato não aceito/.test(error.message));
 assert.deepEqual(readerLoads,[]);
});

test('the first concurrent XLSX imports load the same reader and preserve CSV-equivalent rows, Unicode and campaign normalization',async()=>{
 const bytes=Buffer.from(xlsxDocument(matrix)),encoded=bytes.toString('base64');
 const [sheet,campaign]=await Promise.all([readImportSheet({file_name:'contatos.xlsx',content_base64:encoded}),parseCampaignFile({fileName:'campanha.xlsx',dataBase64:encoded})]);
 assert.equal(readerLoads.filter(url=>url.endsWith('/read-excel-file/node/index.js')).length,1);
 assert.deepEqual({...sheet,file_name:'contatos.csv'},csvSheet);assert.deepEqual({...campaign,fileName:'campanha.csv'},csvCampaign);
 const loads=readerLoads.length,again=await readImportSheet({file_name:'contatos.xlsx',content_base64:encoded});assert.deepEqual(again,sheet);assert.equal(readerLoads.length,loads);
});
