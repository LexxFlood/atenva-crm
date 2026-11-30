import {currentVercelOidcToken} from './request-context.js';
import {normalizeVoiceAudio} from './voice-audio.js';

// Vercel's documented speech REST protocol; uses the same Gateway credentials
// as text generation, never a separate provider key supplied by a client.
export async function generateAgentSpeech(text,{normalize=normalizeVoiceAudio}={}){
 const token=process.env.AI_GATEWAY_API_KEY||process.env.VERCEL_OIDC_TOKEN||currentVercelOidcToken();
 if(!token)throw Object.assign(new Error('A geração de áudio não está disponível.'),{code:'AGENT_SPEECH_UNAVAILABLE'});
 if(typeof text!=='string'||!text.trim()||text.length>4000)throw Object.assign(new Error('A resposta será enviada por texto.'),{code:'AGENT_SPEECH_TEXT_LIMIT'});
 const response=await fetch('https://ai-gateway.vercel.sh/v4/ai/speech-model',{method:'POST',signal:AbortSignal.timeout(25_000),headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json','ai-gateway-protocol-version':'0.0.1','ai-speech-model-specification-version':'4','ai-model-id':process.env.AI_SPEECH_MODEL||'openai/tts-1'},body:JSON.stringify({text,voice:'alloy',outputFormat:'mp3'})});
 if(!response.ok)throw Object.assign(new Error('Não foi possível gerar o áudio.'),{code:'AGENT_SPEECH_FAILED'});
 const payload=await response.json(),audio=payload?.audio;
 if(typeof audio!=='string'||!/^[A-Za-z0-9+/]+={0,2}$/.test(audio)||audio.length>4_500_000)throw Object.assign(new Error('O áudio gerado não foi confirmado.'),{code:'AGENT_SPEECH_INVALID'});
 return normalize(audio,'audio/mpeg',{voiceNote:true});
}
export function agentWantsAudio(behavior,trigger){
 if(behavior.audio==='off')return false;const content=String(trigger.content||'');
 if(/n[aã]o.{0,20}(?:[aá]udio|mensagem de voz)|(?:s[oó]|apenas).{0,10}(?:texto|escrito)/i.test(content))return false;
 const requested=/(?:mande|manda|envie|enviar|responda|responder|pode|quero|prefiro|por).{0,35}(?:[aá]udio|mensagem de voz)|(?:[aá]udio|mensagem de voz).{0,20}(?:por favor|prefiro)/i.test(content);
 return requested||behavior.audio==='context'&&trigger.type==='audio';
}
