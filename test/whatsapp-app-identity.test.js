import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../src/integrations.js',import.meta.url),'utf8');
const configSource=source.slice(source.indexOf('function metaOauthConfig('),source.indexOf('export function metaAuthorizationUrl(')).replace('export function metaOauthStatus','function metaOauthStatus');
function status(env,companyId=null){return runInNewContext(`${configSource}\nmetaOauthStatus(${JSON.stringify(companyId)})`,{process:{env},clientMetaApp:()=>({appId:'client-marketing',appSecret:'client-secret',permissions:['ads_read']})});}
const legacy={META_APP_ID:'marketing',META_APP_SECRET:'marketing-secret',META_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID:'signup',META_TECH_PROVIDER_APPROVED:'true'};
test('dedicated WhatsApp identity cannot replace Marketing or inherit its approval',()=>{
 const result=status({...legacy,META_WHATSAPP_APP_ID:'whatsapp',META_WHATSAPP_APP_SECRET:'whatsapp-secret'});
 assert.equal(result.app_id,'marketing');assert.equal(result.configured,true);assert.equal(result.whatsapp_app_id,'whatsapp');assert.equal(result.embedded_signup_configured,true);assert.equal(result.embedded_signup_production_ready,false);assert.equal(result.tech_provider_approved,false);assert.ok(!JSON.stringify(result).includes('secret'));
});
test('a dedicated ID without its matching secret fails closed even with a valid Marketing secret',()=>{
 const result=status({...legacy,META_WHATSAPP_APP_ID:'whatsapp'});assert.equal(result.configured,true);assert.equal(result.embedded_signup_configured,false);assert.equal(result.embedded_signup_production_ready,false);
});
test('legacy shared apps remain compatible and dedicated approval is explicit',()=>{
 assert.equal(status(legacy).whatsapp_app_id,'marketing');assert.equal(status(legacy).embedded_signup_production_ready,true);
 assert.equal(status({...legacy,META_WHATSAPP_APP_ID:'whatsapp',META_WHATSAPP_APP_SECRET:'whatsapp-secret',META_WHATSAPP_TECH_PROVIDER_APPROVED:'true'}).embedded_signup_production_ready,true);
});
test('client-owned Marketing applications do not disable the central WhatsApp signup',()=>{
 const result=status({...legacy,META_WHATSAPP_APP_ID:'whatsapp',META_WHATSAPP_APP_SECRET:'whatsapp-secret'},2);assert.equal(result.app_id,'client-marketing');assert.equal(result.own_app,true);assert.equal(result.whatsapp_app_id,'whatsapp');assert.equal(result.embedded_signup_configured,true);
});
