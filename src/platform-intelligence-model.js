import {createHash} from 'node:crypto';
import {currentVercelOidcToken} from './request-context.js';

// Use the same configured provider and model as the existing conversation
// summary. This independent agent never sends a conversation reply.
export function platformIntelligenceModel(){
 const gateway=process.env.AI_GATEWAY_API_KEY||process.env.VERCEL_OIDC_TOKEN||currentVercelOidcToken(),endpoint=process.env.AI_API_URL||(gateway?'https://ai-gateway.vercel.sh/v1/chat/completions':''),token=process.env.AI_API_URL?process.env.AI_API_KEY:gateway,model=process.env.AI_MODEL||process.env.AI_GATEWAY_MODEL||(gateway?'openai/gpt-5.4-mini':'');
 return {endpoint,token,model,available:Boolean(endpoint&&token&&model),version:createHash('sha256').update(JSON.stringify([endpoint,model,process.env.AI_API_URL?process.env.AI_API_KEY:process.env.AI_GATEWAY_API_KEY||'oidc',Boolean(token)])).digest('hex')};
}
