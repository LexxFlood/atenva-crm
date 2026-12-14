import '../src/env.js';

const endpoint=new URL('/api/cron/scheduled-messages',process.env.CRON_PUBLIC_URL||process.env.PUBLIC_URL||(process.env.GITHUB_ACTIONS==='true'?'https://atenva.com.br':'http://127.0.0.1:3210'));
if(endpoint.protocol!=='https:' && !['localhost','127.0.0.1'].includes(endpoint.hostname))throw new Error('O executor remoto exige HTTPS.');
if(process.argv.includes('--check'))endpoint.searchParams.set('check','1');
const secret=process.env.CRON_SECRET;
async function token(){if(secret)return secret;if(process.env.GITHUB_ACTIONS!=='true'||!process.env.ACTIONS_ID_TOKEN_REQUEST_URL||!process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN)throw new Error('Configure CRON_SECRET ou a identidade do GitHub Actions.');const url=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);if(url.protocol!=='https:'||!url.hostname.endsWith('.actions.githubusercontent.com'))throw new Error('Emissor de identidade inválido.');url.searchParams.set('audience','https://atenva.com.br/api/cron/scheduled-messages');const response=await fetch(url,{headers:{Authorization:`Bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}`},signal:AbortSignal.timeout(10000)});if(!response.ok)throw new Error('Não foi possível autenticar o executor.');const result=await response.json();if(!result.value)throw new Error('Identidade do executor indisponível.');return result.value;}
async function tick(){
  const response=await fetch(endpoint,{headers:{Authorization:`Bearer ${await token()}`},signal:AbortSignal.timeout(115_000)});
  if(!response.ok)throw new Error(`Executor respondeu HTTP ${response.status}.`);
  const result=await response.json();
  console.log(JSON.stringify({time:new Date().toISOString(),processed:result.processed,sent:result.sent,failed:result.failed}));
  if(result.failed)throw new Error('Há falhas na automação. Revise o histórico no CRM.');
}
do {
  try{await tick();}catch(error){console.error(error.message);if(process.argv.includes('--once')||process.argv.includes('--check'))process.exitCode=1;}
  if(process.argv.includes('--once')||process.argv.includes('--check'))break;
  await new Promise(resolve=>setTimeout(resolve,60_000));
}while(true);
