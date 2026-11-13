import {createPublicKey,timingSafeEqual,verify} from 'node:crypto';
const issuer='https://token.actions.githubusercontent.com',audience='https://atenva.com.br/api/cron/scheduled-messages';
const workflow='atenvacrm/atenva-crm/.github/workflows/automations.yml@refs/heads/main';
let cached=null;
export async function authorizeAutomationRequest(request,{clock=Date.now,fetchKeys=fetch,secret=process.env.CRON_SECRET||''}={}){
 const authorization=String(request.headers?.authorization||'');if(!authorization.startsWith('Bearer '))return false;const token=authorization.slice(7);if(!token||token.length>16000)return false;
 if(secret){const a=Buffer.from(token),b=Buffer.from(secret);if(a.length===b.length&&timingSafeEqual(a,b))return true;}
 try{
  const parts=token.split('.');if(parts.length!==3)return false;const header=JSON.parse(Buffer.from(parts[0],'base64url')),claims=JSON.parse(Buffer.from(parts[1],'base64url')),seconds=clock()/1000;
  if(header.alg!=='RS256'||typeof header.kid!=='string'||claims.iss!==issuer||claims.aud!==audience||claims.repository_id!=='1428242189'||claims.repository!=='atenvacrm/atenva-crm'||claims.ref!=='refs/heads/main'||claims.workflow_ref!==workflow||!['schedule','workflow_dispatch'].includes(claims.event_name)||claims.runner_environment!=='github-hosted'||!Number.isFinite(claims.exp)||claims.exp<seconds-30||!Number.isFinite(claims.nbf)||claims.nbf>seconds+30||!Number.isFinite(claims.iat)||claims.iat>seconds+30||seconds-claims.iat>600||claims.exp-claims.iat>900)return false;
  let keys;if(fetchKeys!==fetch){const response=await fetchKeys();keys=await response.json();}else{if(!cached||cached.expires<clock()||!cached.keys.some(key=>key.kid===header.kid)){const response=await fetch(`${issuer}/.well-known/jwks`,{signal:AbortSignal.timeout(5000)});if(!response.ok)return false;const body=await response.json();if(!Array.isArray(body.keys))return false;cached={keys:body.keys,expires:clock()+300000};}keys={keys:cached.keys};}
  const jwk=keys.keys?.find(key=>key.kid===header.kid&&key.kty==='RSA'&&key.alg==='RS256'&&key.use==='sig');if(!jwk)return false;
  return verify('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),createPublicKey({key:jwk,format:'jwk'}),Buffer.from(parts[2],'base64url'));
 }catch{return false;}
}
