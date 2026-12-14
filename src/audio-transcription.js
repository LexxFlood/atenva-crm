import { downloadWhatsAppMedia } from './whatsapp.js';
import {currentVercelOidcToken} from './request-context.js';

export async function transcribeAudio(dataBase64, mimeType) {
  const audio = Buffer.from(dataBase64, 'base64');
  const key = process.env.TRANSCRIPTION_API_KEY || process.env.OPENAI_API_KEY || (process.env.AI_API_URL ? process.env.AI_API_KEY : null);
  const gatewayKey=process.env.AI_GATEWAY_API_KEY||process.env.VERCEL_OIDC_TOKEN||currentVercelOidcToken();
  if(!key&&gatewayKey){
    const response=await fetch('https://ai-gateway.vercel.sh/v4/ai/transcription-model',{
      method:'POST',headers:{Authorization:`Bearer ${gatewayKey}`,'Content-Type':'application/json',
        'ai-gateway-protocol-version':'0.0.1','ai-transcription-model-specification-version':'4',
        'ai-model-id':process.env.TRANSCRIPTION_GATEWAY_MODEL||'openai/whisper-1'},
      body:JSON.stringify({audio:audio.toString('base64'),mediaType:String(mimeType||'audio/ogg').split(';')[0]}),signal:AbortSignal.timeout(30_000)
    });
    const result=await response.json().catch(()=>({}));
    if(!response.ok||!result.text)throw Object.assign(new Error('Não foi possível transcrever o áudio agora. Tente novamente.'),{statusCode:502});
    return String(result.text).slice(0,4000);
  }
  if (!key) return '[Áudio sem transcrição] Atendimento humano necessário para ouvir esta mensagem.';

  const configured = String(process.env.TRANSCRIPTION_API_URL || (process.env.OPENAI_API_KEY ? 'https://api.openai.com/v1' : process.env.AI_API_URL) || 'https://api.openai.com/v1')
    .replace(/\/chat\/completions\/?$/, '').replace(/\/$/, '');
  const model = process.env.TRANSCRIPTION_MODEL || (new URL(configured).hostname === 'api.groq.com' ? 'whisper-large-v3-turbo' : 'whisper-1');
  const extension = ({ 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3' })[String(mimeType).split(';')[0]] || 'webm';
  const form = new FormData();
  form.append('file', new Blob([audio], { type: mimeType || 'audio/webm' }), `audio.${extension}`);
  form.append('model', model);
  form.append('language', 'pt');
  const response = await fetch(`${configured}/audio/transcriptions`, {
    method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(20_000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(payload.error?.message || 'Não foi possível transcrever o áudio.'), { statusCode: 502 });
  return String(payload.text || 'Áudio sem fala identificável.').slice(0, 4000);
}

export async function inboundAudioText(base64, mimeType, fallback) {
  if (!base64) return fallback;
  try { return await transcribeAudio(base64, mimeType); }
  catch { return '[Áudio sem transcrição] Não foi possível transcrever. A equipe deve ouvir a mensagem no WhatsApp.'; }
}

// Executada fora da reserva do banco. Os identificadores e a mídia são
// persistidos antes de iniciar downloads e chamadas ao modelo de voz.
export async function processInboundAudio({ mediaId, mediaLink, audioData, mimeType, companyId, phoneNumberId }) {
  let data = audioData || null;
  let type = mimeType || 'audio/ogg';
  if (!data && (mediaId || mediaLink)) {
    try {
      const media = await downloadWhatsAppMedia(mediaId, companyId, phoneNumberId, mediaLink ? { link: mediaLink } : null);
      if (media?.base64) {
        type = media.mimeType || type;
        data = `data:${type};base64,${media.base64}`;
      }
    } catch {
      // O registro da mensagem permanece disponível para o atendimento humano.
    }
  }
  const base64 = data?.replace(/^data:[^;]+;base64,/, '') || '';
  const content = await inboundAudioText(base64, type, '[Áudio sem transcrição] A equipe deve ouvir esta mensagem no WhatsApp.');
  return { content, audioData: data, transcribed: !content.startsWith('[Áudio sem transcrição]') };
}

