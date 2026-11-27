import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';

async function fixture(t,{failure='cut',supported=true}={}){
 const names=['ATENVA_SNAPSHOT_PROVIDER','SUPABASE_DELTA_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY','SNAPSHOT_COMPANY','ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY'],before=Object.fromEntries(names.map(name=>[name,process.env[name]]));
 const state={lease:null,leaseUntil:0,acquires:[],releases:[],grants:0,expiries:[],callbacks:0,reloads:0};let first=true,clock=Date.now();
 const json=(response,status,data,headers={})=>{response.writeHead(status,{'content-type':'application/json',...headers});response.end(JSON.stringify(data));};
 const server=createServer(async(request,response)=>{
  const url=new URL(request.url,'http://local');assert.equal(url.searchParams.get('company'),'owner-test');assert.equal(request.headers['x-atenva-sync-key'],'synthetic-owner-recovery-key-long-enough');
  if(url.searchParams.get('action')==='release'){
   const token=request.headers['x-atenva-snapshot-lease'];state.releases.push(token);
   if(token!==state.lease)return json(response,409,{error:'invalid lease'});
   state.lease=null;return json(response,200,{released:true});
  }
  assert.equal(url.searchParams.get('action'),'acquire');
  const chunks=[];for await(const chunk of request)chunks.push(chunk);const {owner}=JSON.parse(Buffer.concat(chunks));state.acquires.push(owner);
  if(state.lease&&state.leaseUntil>clock&&(!supported||state.lease!==owner))return json(response,423,{error:'busy'});
  if(!state.lease||state.leaseUntil<=clock){state.lease=supported?owner:randomUUID();state.leaseUntil=clock+300000;state.grants++;}
  state.expiries.push(state.leaseUntil);
  const payload={lease:state.lease,version:7,lease_until:new Date(state.leaseUntil).toISOString()},headers=supported?{'x-atenva-snapshot-lease-owner':'v1'}:{};
  if(first){
   first=false;clock+=1000;
   if(failure==='no-headers'){response.destroy();return;}
   if(failure==='503')return json(response,503,{error:'unconfirmed'},headers);
   response.writeHead(200,{'content-type':'application/json',...headers});response.flushHeaders();response.write('{"lease":');
   if(failure==='cut'){const timer=setTimeout(()=>response.destroy(),40);timer.unref();}
   return;
  }
  return json(response,200,payload,headers);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}/snapshot`;
 Object.assign(process.env,{ATENVA_SNAPSHOT_PROVIDER:'supabase-delta',SUPABASE_DELTA_URL:base,SUPABASE_ANON_KEY:'sb_publishable_owner_fixture',SNAPSHOT_SYNC_KEY:'synthetic-owner-recovery-key-long-enough',SNAPSHOT_COMPANY:'owner-test'});delete process.env.ORACLE_SNAPSHOT_URL;delete process.env.ORACLE_SNAPSHOT_KEY;
 const adapter=await import(`../src/remote-snapshot.js?owner-recovery=${randomUUID()}`);
 t.after(async()=>{const stopped=new Promise(resolve=>server.close(resolve));server.closeAllConnections();await stopped;for(const name of names)before[name]===undefined?delete process.env[name]:process.env[name]=before[name];});
 const operation=()=>adapter.withSynchronizedDatabase({write:true,reload:async token=>{state.reloads++;assert.equal(token,state.lease);}},()=>{state.callbacks++;return 'confirmed';});
 const raw=(action,options={})=>fetch(base+`?company=owner-test&action=${action}`,{...options,headers:{'x-atenva-sync-key':'synthetic-owner-recovery-key-long-enough',...options.headers}});
 return {state,operation,raw};
}

test('negotiated delta recovery reuses the same owner/token and expiry after an HTTP 200 body is cut',async t=>{
 const f=await fixture(t);assert.equal(await f.operation(),'confirmed');
 assert.equal(f.state.acquires.length,2);assert.equal(f.state.acquires[0],f.state.acquires[1]);assert.equal(f.state.grants,1);assert.deepEqual(f.state.expiries,[f.state.expiries[0],f.state.expiries[0]]);assert.deepEqual(f.state.releases,[f.state.acquires[0]]);assert.equal(f.state.callbacks,1);assert.equal(f.state.reloads,1);assert.equal(f.state.lease,null);
 assert.equal(await f.operation(),'confirmed');assert.notEqual(f.state.acquires[2],f.state.acquires[0]);assert.equal(f.state.grants,2);assert.equal(f.state.callbacks,2);assert.equal(f.state.lease,null);
});

test('negotiated body timeout recovers without extending TTL or letting another owner release the grant',async t=>{
 const f=await fixture(t,{failure:'hang'}),running=f.operation();
 const deadline=Date.now()+1000;while(!f.state.lease&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,5));assert.ok(f.state.lease);
 const token=f.state.lease,until=f.state.leaseUntil;
 const competitor=await f.raw('acquire',{method:'POST',body:JSON.stringify({owner:randomUUID()})});assert.equal(competitor.status,423);await competitor.arrayBuffer();
 const invalid=await f.raw('release',{method:'DELETE',headers:{'x-atenva-snapshot-lease':randomUUID()}});assert.equal(invalid.status,409);await invalid.arrayBuffer();assert.equal(f.state.lease,token);assert.equal(f.state.leaseUntil,until);
 assert.equal(await running,'confirmed');assert.equal(f.state.grants,1);assert.equal(f.state.callbacks,1);assert.equal(f.state.reloads,1);assert.equal(f.state.leaseUntil,until);assert.equal(f.state.lease,null);assert.equal(f.state.releases.at(-1),token);
});

test('an older delta service without the owner capability never retries a granted-but-unconfirmed JSON body',async t=>{
 const f=await fixture(t,{supported:false});await assert.rejects(f.operation());
 assert.equal(f.state.acquires.length,1);assert.equal(f.state.grants,1);assert.notEqual(f.state.lease,f.state.acquires[0]);assert.equal(f.state.callbacks,0);assert.equal(f.state.reloads,0);assert.equal(f.state.releases.length,0);
});

test('no-headers failures and HTTP 503 remain ambiguous and are never replayed even with owner support',async t=>{
 for(const failure of ['no-headers','503'])await t.test(failure,async sub=>{
  const f=await fixture(sub,{failure});await assert.rejects(f.operation());assert.equal(f.state.acquires.length,1);assert.equal(f.state.callbacks,0);assert.equal(f.state.reloads,0);assert.equal(f.state.releases.length,0);
 });
});
