import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {singleFlight,recoverSession,transientSessionError} from '../public/session-recovery.js';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const session={user:{id:1,companyId:1,companySlug:'tenant-one'},csrfToken:'verified'};
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture({path='/tenant-one',search='',sessionResult=Promise.resolve(session),formResult=Promise.resolve({ok:false})}={}){
 const calls=[],paint=[],elements={'#app-boot':{hidden:false},'#retry-bootstrap':{hidden:true},'#app-boot-message':{textContent:''},'.app-boot-loader':{removeAttribute(){},setAttribute(){}}};
 const context={state:{user:null},csrfToken:'',singleFlight,transientSessionError,recoverSession:(read,options)=>recoverSession(read,{...options,sleep:async()=>{}}),
  location:{pathname:path,search,hash:''},navigator:{onLine:true},URLSearchParams,AbortSignal,
  document:{querySelector:selector=>elements[selector],visibilityState:'visible',addEventListener(){}},addEventListener(){},setTimeout:()=>1,clearTimeout(){},
  fetch:async(url)=>{calls.push(url);return formResult;},api:async(url,options)=>{calls.push(url);if(url==='/api/auth/me'){assert.equal(options.headers['X-Atenva-Company'],'');return sessionResult;}return {};},
  applyEntryProfile:async()=>{},showApp:user=>paint.push(['app',user.id]),loadHealth:async()=>{},rememberedWorkspaceView:()=>'contacts',navigate:async view=>paint.push(['view',view]),showLogin:()=>paint.push(['login']),showInvitation:async token=>paint.push(['invitation',token])};
 runInNewContext(source.slice(source.indexOf('let startupRetryTimer='),source.indexOf("document.querySelector('#retry-bootstrap').addEventListener"))+'\nthis.start=bootstrap;',context);
 return {context,calls,paint,elements,start:context.start};
}

test('the real startup verifies the session while the public path resolves, without painting the wrong route',async()=>{
 const form=deferred(),f=fixture({formResult:form.promise});const pending=f.start();await tick();
 assert.deepEqual(f.calls,['/api/public/forms/resolve?path=%2Ftenant-one','/api/auth/me']);
 assert.equal(f.context.state.user,null);assert.deepEqual(f.paint,[],'A verified identity cannot override a still-pending public route');
 form.resolve({ok:false});await pending;assert.equal(f.context.state.user.id,1);assert.deepEqual(f.paint,[['app',1],['view','contacts']]);
});
test('a public form still takes precedence over an already verified session or a captured 401',async()=>{
 for(const authenticated of [true,false]){
  const form=deferred(),body=deferred(),read=deferred(),f=fixture({sessionResult:read.promise,formResult:form.promise}),pending=f.start();
  if(authenticated)read.resolve(session);else read.reject(Object.assign(new Error('Expired'),{status:401}));
  await tick();form.resolve({ok:true,json:()=>body.promise});await tick();
  assert.equal(f.context.state.user,null);assert.deepEqual(f.paint,[]);
  // Stop at the public form's own body boundary; no CRM or login was mounted.
  const error=new Error('Public form body unavailable');body.reject(error);await assert.rejects(pending,error);
 }
});
test('an expired session waits for route resolution before displaying login, and invitations do not start a session read',async()=>{
 const form=deferred(),read=deferred(),f=fixture({sessionResult:read.promise,formResult:form.promise}),pending=f.start();read.reject(Object.assign(new Error('Expired'),{status:401}));await tick();assert.deepEqual(f.paint,[]);form.resolve({ok:false});await pending;assert.deepEqual(f.paint,[['login']]);
 const invitation=fixture({search:'?invite=individual-token'});await invitation.start();assert.deepEqual(invitation.paint,[['invitation','individual-token']]);assert.equal(invitation.calls.includes('/api/auth/me'),false);
});
test('branding reuses the hashed default URL without reloading it and keeps custom company logos isolated',()=>{
 const defaultUrl='/build/atenva-mark-green-contenthash.webp';let writes=0;const images=Array.from({length:4},()=>({value:defaultUrl,getAttribute(){return this.value;},set src(value){writes++;this.value=value;}}));
 const context={defaultDocumentTitle:'Atenva',state:{user:null},document:{documentElement:{style:{setProperty(){}}},querySelector:selector=>({getAttribute:()=>selector==='link[data-default-brand]'?defaultUrl:'/assets/atenva-mark-green.png'}),querySelectorAll:()=>images},readThemePreference:()=>null,themeStorage:{},preferredTheme:()=>'light',matchMedia:()=>({matches:false}),applyTheme(){},saveUserTheme(){},writeThemePreference(){}};
 const apply=runInNewContext('('+source.slice(source.indexOf('function applyCompanyBrand('),source.indexOf('\nlet notificationFilter='))+')',context);
 apply({id:1});assert.equal(writes,0);apply({id:1,companyLogoUrl:'/assets/atenva-mark-green.png'});assert.equal(writes,0);apply({id:1,companyLogoUrl:'/assets/atenva-mark-green.webp'});assert.equal(writes,0);apply({id:1,companyLogoUrl:'/company-logo.png'});assert.equal(writes,4);apply({id:1,companyLogoUrl:'/company-logo.png'});assert.equal(writes,4);apply({id:2});assert.equal(writes,8);assert.ok(images.every(image=>image.value===defaultUrl));
 context.document.querySelector=()=>null;apply({id:2});assert.equal(writes,12);assert.ok(images.every(image=>image.value==='/assets/atenva-mark-green.png'),'Unbundled development keeps the original fallback URL');
});
