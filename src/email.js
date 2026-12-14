function escapeHtml(value = '') {
  return String(value).replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]);
}

export async function sendInvitationEmail({ to, inviteUrl, inviterName, companyName, role, invitationId,attempt=1 }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { sent: false, reason: 'email_provider_not_configured' };
  const from = process.env.EMAIL_FROM || 'Atenva <convites@atenva.com.br>';
  const roleLabel = { master: 'Master Atenva', admin: 'Administrador', manager: 'Gestor', agent: 'Atendente' }[role] || role;
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    signal:AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `atenva-invite-${invitationId}-${attempt}` },
    body: JSON.stringify({
      from, to: [to], subject: `${inviterName} convidou você para a Atenva`,
      text: `${inviterName} convidou você para ${companyName||'Atenva'} como ${roleLabel}. Aceite o convite e crie sua própria senha: ${inviteUrl} . Se você já tem conta, use sua senha atual. O link expira em 7 dias.`,
      html: `<!doctype html><html><body style="margin:0;background:#f3f7f1;font-family:Arial,sans-serif;color:#10261a"><div style="max-width:560px;margin:32px auto;background:#fff;border:1px solid #dce8dd;border-radius:18px;padding:36px"><div style="font-weight:800;font-size:24px;color:#123723">Atenva</div><p style="color:#557060">CRM IA</p><h1 style="font-size:26px">Você recebeu um convite</h1><p><strong>${escapeHtml(inviterName)}</strong> convidou você para <strong>${escapeHtml(companyName || 'Atenva')}</strong> como ${escapeHtml(roleLabel)}.</p><p>Ao aceitar, você cria sua própria senha. Se já possui uma conta Atenva, use sua senha atual.</p><p style="margin:28px 0"><a href="${escapeHtml(inviteUrl)}" style="display:inline-block;background:#123723;color:#fff;text-decoration:none;padding:14px 22px;border-radius:10px;font-weight:700">Aceitar convite</a></p><p style="font-size:13px;color:#6d7c72">Este link é individual e expira em 7 dias. Se você não esperava este convite, ignore esta mensagem.</p></div></body></html>`
    })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(payload.message || 'Não foi possível enviar o e-mail de convite.'), { statusCode: 502 });
  const id=payload.id||payload.data?.id;if(!id)throw Object.assign(new Error('O serviço de e-mail não confirmou o envio. Tente reenviar o convite.'),{statusCode:502});
  return { sent: true, id };
}

export async function sendPasswordRecoveryEmail({to,name,company_name,temporaryPassword,expiresAt,id,company_slug=''}){
 const apiKey=process.env.RESEND_API_KEY;
 if(!apiKey)return {sent:false,reason:'email_provider_not_configured'};
 let loginUrl;
 try{
  const base=new URL(process.env.PUBLIC_URL||'https://atenva.com.br');
  const local=['127.0.0.1','localhost','[::1]'].includes(base.hostname)&&process.env.NODE_ENV!=='production';
  if(base.username||base.password||base.search||base.hash||base.protocol!=='https:'&&!(local&&base.protocol==='http:'))return {sent:false,reason:'email_send_failed'};
  loginUrl=new URL(company_slug?`/${encodeURIComponent(company_slug)}`:'/',base).href;
 }catch{return {sent:false,reason:'email_send_failed'};}
 if(typeof id!=='string'||!/^[a-f0-9-]{36}$/i.test(id)||!/^ATV-[A-Za-z0-9_-]{32}$/.test(temporaryPassword||'')||!Number.isFinite(Date.parse(expiresAt)))return {sent:false,reason:'email_send_failed'};
 try{
  const response=await fetch('https://api.resend.com/emails',{
   method:'POST',signal:AbortSignal.timeout(8000),
   headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json','Idempotency-Key':`atenva-password-recovery-${id}`},
   body:JSON.stringify({from:process.env.EMAIL_FROM||'Atenva <convites@atenva.com.br>',to:[to],subject:'Sua senha temporária da Atenva',
    text:`Olá, ${name||'pessoa usuária'}.\n\nVocê solicitou a recuperação de acesso à ${company_name||'Atenva'}.\nSenha temporária: ${temporaryPassword}\n\nEla expira em 30 minutos. Acesse ${loginUrl} com seu e-mail e essa senha temporária para escolher uma nova senha. Sua senha atual continua válida até a conclusão.\n\nSe você não solicitou a recuperação, ignore este e-mail.`,
    html:`<!doctype html><html><body style="font-family:Arial,sans-serif;color:#10261a"><div style="max-width:560px;margin:32px auto;padding:32px;border:1px solid #dce8dd;border-radius:16px"><h1>Atenva</h1><h2>Recupere seu acesso</h2><p>Olá, ${escapeHtml(name||'pessoa usuária')}. Você solicitou a recuperação de acesso à <strong>${escapeHtml(company_name||'Atenva')}</strong>.</p><p>Sua senha temporária:</p><p style="font-family:monospace;font-size:20px;font-weight:bold;overflow-wrap:anywhere;word-break:break-all">${escapeHtml(temporaryPassword)}</p><p>Ela expira em <strong>30 minutos</strong>. Entre com seu e-mail e essa senha temporária para escolher uma nova senha.</p><p><a href="${escapeHtml(loginUrl)}">Acessar a Atenva</a></p><p>Sua senha atual continua válida até você concluir a alteração. Se não solicitou a recuperação, ignore este e-mail.</p></div></body></html>`})
  });
  const payload=await response.json().catch(()=>null),providerId=payload?.id||payload?.data?.id;
  if(!response.ok)return {sent:false,reason:'email_send_failed'};
  if(typeof providerId!=='string'||!providerId.trim()||providerId.length>200)return {sent:false,reason:'email_send_unconfirmed'};
  return {sent:true,id:providerId.trim()};
 }catch(error){return {sent:false,reason:error?.name==='TimeoutError'||error?.name==='AbortError'?'email_timeout':'email_send_failed'};}
}

// Existing-account reminders carry only the sign-in address. They never carry
// a password, invitation token or password-recovery credential.
export async function sendCurrentAccessEmail({to,name,companyName,loginUrl,from,providerKey}){
 const apiKey=process.env.RESEND_API_KEY;
 if(!apiKey)return {sent:false,reason:'email_provider_not_configured'};
 if(typeof to!=='string'||to.length>254||!/^\S+@\S+\.\S+$/.test(to)||typeof providerKey!=='string'||!/^atenva-access-[a-f0-9]{64}$/.test(providerKey))return {sent:false,reason:'email_send_failed'};
 let link;try{link=new URL(loginUrl);const local=['localhost','127.0.0.1','[::1]'].includes(link.hostname)&&process.env.NODE_ENV!=='production';if(link.username||link.password||link.search||link.hash||link.protocol!=='https:'&&!(local&&link.protocol==='http:'))return {sent:false,reason:'email_send_failed'};}catch{return {sent:false,reason:'email_send_failed'};}
 try{
  const response=await fetch('https://api.resend.com/emails',{
   method:'POST',signal:AbortSignal.timeout(8000),headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json','Idempotency-Key':providerKey},
   body:JSON.stringify({from:from||process.env.EMAIL_FROM||'Atenva <convites@atenva.com.br>',to:[to],subject:'Seu acesso à Atenva',
    text:`Olá, ${name||'pessoa usuária'}.\n\nA administração reenviou seu link de acesso à ${companyName||'Atenva'}.\n\nAcesse: ${link.href}\nE-mail de acesso: ${to}\n\nEntre com sua senha atual. Sua senha não foi alterada e não é enviada por e-mail. Se precisar recuperá-la, use a opção de recuperação na tela de entrada.`,
    html:`<!doctype html><html><body style="margin:0;background:#f3f7f1;font-family:Arial,sans-serif;color:#10261a"><div style="max-width:560px;margin:32px auto;background:#fff;border:1px solid #dce8dd;border-radius:18px;padding:36px"><div style="font-weight:800;font-size:24px;color:#123723">Atenva</div><h1 style="font-size:26px">Seu link de acesso</h1><p>Olá, ${escapeHtml(name||'pessoa usuária')}.</p><p>A administração reenviou seu acesso à <strong>${escapeHtml(companyName||'Atenva')}</strong>.</p><p>E-mail de acesso: <strong>${escapeHtml(to)}</strong></p><p>Entre com sua <strong>senha atual</strong>. Sua senha não foi alterada e não é enviada por e-mail.</p><p style="margin:28px 0"><a href="${escapeHtml(link.href)}" style="display:inline-block;background:#123723;color:#fff;text-decoration:none;padding:14px 22px;border-radius:10px;font-weight:700">Acessar a Atenva</a></p><p style="font-size:13px;color:#6d7c72">Se precisar recuperar a senha, use a opção de recuperação na tela de entrada.</p></div></body></html>`})
  });
  const payload=await response.json().catch(()=>null),id=payload?.id||payload?.data?.id;
  if(!response.ok)return {sent:false,reason:'email_send_failed'};
  if(typeof id!=='string'||!id.trim()||id.length>200)return {sent:false,reason:'email_send_unconfirmed'};
  return {sent:true,id:id.trim()};
 }catch(error){return {sent:false,reason:error?.name==='TimeoutError'||error?.name==='AbortError'?'email_timeout':'email_send_failed'};}
}
