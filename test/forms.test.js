import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'atenva-forms-'));process.env.DATABASE_PATH=join(dir,'test.db');
const {db,run,get}=await import('../src/db.js');
const {formsApi,publicForm,submitForm,normalizeForm}=await import('../src/forms.js');
const otherId=Number(run("INSERT INTO company_profiles(name,slug) VALUES ('Outra','forms-other')").lastInsertRowid);
const ctx=id=>({user:{companyId:id,role:'agent'}});
const config=()=>({title:'Seja bem-vindo',layout:'steps',createContact:true,fields:[{id:'nome',label:'Nome',type:'text',mapping:'name',required:true},{id:'email',label:'E-mail',type:'email',mapping:'email',required:true},{id:'aceite',label:'Aceite',type:'checkbox',required:true}]});
const create=(companyId=1)=>formsApi('POST','/api/forms',{name:'Captação',config:config()},ctx(companyId));
const publish=f=>formsApi('POST',`/api/forms/${f.id}/publish`,{},ctx(f.company_id));
const submission=(key='test_submission_key_001')=>({submissionKey:key,answers:{nome:'Maria',email:'maria@example.test',aceite:true}});
test('forms, templates, responses and actions are isolated for all company profiles',()=>{
 const a=create(),b=create(otherId);assert.equal(formsApi('GET','/api/forms',{},ctx(1)).some(f=>f.id===b.id),false);
 for(const [method,suffix,body] of [['GET','',{}],['PATCH','',{name:'Invadido'}],['POST','/publish',{}],['POST','/pause',{}],['POST','/duplicate',{}],['GET','/responses',{}]])assert.throws(()=>formsApi(method,`/api/forms/${a.id}${suffix}`,body,ctx(otherId)),{statusCode:404});
 assert.throws(()=>formsApi('GET','/api/forms',{},null),{statusCode:403});
});
test('drafts are private; published snapshot stays unchanged until republished',()=>{
 const f=create();assert.throws(()=>publicForm(f.id),{statusCode:404});publish(f);assert.equal(publicForm(f.id).title,'Seja bem-vindo');assert.equal(publicForm(f.id).fields[0].mapping,undefined);assert.equal(publicForm(f.id).createContact,undefined);
 formsApi('PATCH',`/api/forms/${f.id}`,{config:{...config(),title:'Título novo'}},ctx(1));assert.equal(publicForm(f.id).title,'Seja bem-vindo');publish(f);assert.equal(publicForm(f.id).title,'Título novo');
 formsApi('POST',`/api/forms/${f.id}/pause`,{},ctx(1));assert.throws(()=>publicForm(f.id),{statusCode:404});assert.throws(()=>submitForm(f.id,submission()),{statusCode:404});
});
test('validates submissions server-side and stores an immutable question snapshot',()=>{
 const f=create();publish(f);
 for(const answers of [{},{nome:'Maria',email:'invalid',aceite:true},{nome:'Maria',email:'a@b.com',aceite:false},{nome:'Maria',email:['a@b.com'],aceite:true}])assert.throws(()=>submitForm(f.id,{submissionKey:'invalid_submission_1',answers}),{statusCode:400});
 assert.throws(()=>submitForm(f.id,{...submission(),website:'spam.example'}),{statusCode:400});
 assert.equal(submitForm(f.id,submission()).received,true);submitForm(f.id,submission());const result=formsApi('GET',`/api/forms/${f.id}/responses`,{},ctx(1));assert.equal(result.total,1);assert.equal(result.items[0].fields[0].label,'Nome');assert.equal(result.items[0].answers.nome,'Maria');
 const contact=get('SELECT * FROM contacts WHERE id=?',[result.items[0].contact_id]);assert.equal(contact.company_id,1);assert.equal(contact.email,'maria@example.test');assert.equal(contact.consent_status,'unknown');
 formsApi('PATCH',`/api/forms/${f.id}`,{config:{...config(),fields:[{id:'outro',label:'Outra pergunta',type:'text'}]}},ctx(1));assert.equal(formsApi('GET',`/api/forms/${f.id}/responses`,{},ctx(1)).items[0].fields[0].label,'Nome');
});
test('same email is scoped to tenant and public submissions never overwrite an existing contact',()=>{
 const f=create(otherId);publish(f);submitForm(f.id,submission());const response=formsApi('GET',`/api/forms/${f.id}/responses`,{},ctx(otherId)).items[0];const contact=get('SELECT * FROM contacts WHERE id=?',[response.contact_id]);assert.equal(contact.company_id,otherId);
 submitForm(f.id,{submissionKey:'different_submission_2',answers:{nome:'Nome malicioso',email:'maria@example.test',aceite:true}});assert.equal(get('SELECT name FROM contacts WHERE id=?',[contact.id]).name,'Maria');assert.equal(formsApi('GET',`/api/forms/${f.id}/responses`,{},ctx(otherId)).total,2);
});
test('templates and duplicated forms start private and carry no responses',()=>{
 const f=create();publish(f);submitForm(f.id,submission());const template=formsApi('POST',`/api/forms/${f.id}/duplicate`,{is_template:true},ctx(1));assert.equal(template.is_template,true);assert.equal(template.status,'draft');assert.throws(()=>formsApi('POST',`/api/forms/${template.id}/publish`,{},ctx(1)),{statusCode:400});
 const copy=formsApi('POST',`/api/forms/${template.id}/duplicate`,{},ctx(1));assert.equal(copy.is_template,false);assert.equal(formsApi('GET',`/api/forms/${copy.id}/responses`,{},ctx(1)).total,0);assert.throws(()=>publicForm(copy.id),{statusCode:404});
});
test('suspended and deleted companies cannot collect responses',()=>{
 const f=create(otherId);publish(f);run("UPDATE company_profiles SET status='suspended' WHERE id=?",[otherId]);assert.throws(()=>publicForm(f.id),{statusCode:404});assert.throws(()=>submitForm(f.id,submission('blocked_submission_001')),{statusCode:404});
 run("UPDATE company_profiles SET status='active',deleted_at=CURRENT_TIMESTAMP WHERE id=?",[otherId]);assert.throws(()=>publicForm(f.id),{statusCode:404});
});
test('configuration rejects duplicate question IDs, duplicate mappings and invalid choices',()=>{
 const c=config();assert.throws(()=>normalizeForm({...c,fields:[]}),{statusCode:400});assert.throws(()=>normalizeForm({...c,fields:[c.fields[0],c.fields[0]]}),{statusCode:400});assert.throws(()=>normalizeForm({...c,fields:[{...c.fields[0],type:'script'}]}),{statusCode:400});assert.throws(()=>normalizeForm({...c,fields:[{id:'q',label:'Q',type:'radio',options:[]}]}),{statusCode:400});
});
test.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});

test('response pages retain the date and id order across tied timestamps',()=>{
 const form=create();
 const insert=db.prepare('INSERT INTO crm_form_responses(id,form_id,answers,field_snapshot,submission_key,created_at) VALUES(?,?,?,?,?,?)');
 for(let n=0;n<105;n++){
  const key='response-'+String((n*17)%105).padStart(3,'0');
  insert.run(key,form.id,JSON.stringify({nome:key}),JSON.stringify([{id:'nome',label:'Nome salvo'}]),key,'2026-11-20 09:00:00');
 }
 insert.run('later',form.id,'{"nome":"mais recente"}','[]','later','2026-11-20 09:01:00');
 const path='/api/forms/'+form.id+'/responses';
 const page=offset=>formsApi('GET',path,{},ctx(1),new URLSearchParams({offset:String(offset)}));
 const first=page(0),second=page(100);
 assert.equal(first.total,106);assert.equal(second.total,106);
 assert.equal(first.items.length,100);assert.equal(second.items.length,6);
 assert.deepEqual([...first.items,...second.items].map(r=>r.id),['later',...Array.from({length:105},(_,n)=>'response-'+String(104-n).padStart(3,'0'))]);
 assert.equal(second.items[0].fields[0].label,'Nome salvo');
 assert.equal(second.items[0].answers.nome,second.items[0].id);
 assert.equal(page(1).items[0].id,'response-104');
 assert.deepEqual(page(106),{total:106,items:[]});
 assert.throws(()=>formsApi('GET',path,{},ctx(otherId)),{statusCode:404});
});
