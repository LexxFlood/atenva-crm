import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {newChatbotGraph} from '../public/assets/chatbots-workspace.js';
const directory=mkdtempSync(join(tmpdir(),'chatbot-builder-contract-'));
Object.assign(process.env,{DATABASE_PATH:join(directory,'test.db'),NODE_ENV:'test',VERCEL:'1',ATENVA_SNAPSHOT_PROVIDER:'',ORACLE_SNAPSHOT_URL:'',SUPABASE_DELTA_URL:'',SUPABASE_SNAPSHOT_URL:''});
const {validateChatbotGraph}=await import('../src/chatbots.js');
const {closeDatabase}=await import('../src/db.js');
after(()=>{closeDatabase();rmSync(directory,{recursive:true,force:true});});
test('the actual initial builder graph passes server validation both as a draft and as a complete activated flow',()=>{
 for(const phone of ['', '101000101','101000102']){const graph=newChatbotGraph(phone);assert.deepEqual(validateChatbotGraph(graph),graph);assert.deepEqual(validateChatbotGraph(graph,{complete:true}),graph);}
});
