import { assetType, contentMediaAvailable, contentPreviewUrl } from './content-media.js';
import { CONTENT_APPROVAL_COMPANY_SLUG } from '../public/assets/content-approval-scope.js';
import { assertInstagramPublishingAccess } from './instagram.js';
import { randomBytes, randomUUID } from 'node:crypto';
import { all, get, run, now, transaction } from './db.js';

const fail = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const clean = (value, length) => typeof value === 'string' ? value.trim().slice(0, length) : '';
const kinds = ['post', 'carousel', 'reel', 'story'];
const pieces = id => all('SELECT id,title,kind,scheduled_at,caption,media,status,feedback,reviewer,reviewed_at,publish_state,publish_error,published_id FROM content_pieces WHERE campaign_id=? ORDER BY position,id', [id])
  .map(row => ({ ...row, media: JSON.parse(row.media) }));

function owned(id, companyId) {
  const row = get('SELECT * FROM content_campaigns WHERE id=? AND company_id=?', [id, companyId]);
  if (!row) throw fail('Campanha não encontrada.', 404);
  return row;
}

function previews(rows, includeAsset) {
  return rows.map(piece => ({ ...piece, media:piece.media.map(item => {
    if (!item.asset) return item;
    return { type:item.type, url:contentPreviewUrl(item.asset), ...(includeAsset ? {asset:item.asset} : {}) };
  }) }));
}

function internal(row) {
  const { company_id, ...campaign } = row;
  return { ...campaign, pieces: previews(pieces(row.id), true) };
}

function publicCampaign(token) {
  const row = get(`SELECT c.id,c.name,c.profile,c.description,c.whatsapp,c.revision
    FROM content_campaigns c JOIN company_profiles p ON p.id=c.company_id
    WHERE c.share_token=? AND p.slug=? AND p.deleted_at IS NULL
      AND (p.status='active' OR (p.status='trial' AND (p.trial_ends_at IS NULL OR p.trial_ends_at>?)))`, [token, CONTENT_APPROVAL_COMPANY_SLUG, now()]);
  if (!row) throw fail('Link de aprovação indisponível.', 404);
  return row;
}

function requireRevision(row, body) {
  if (row.revision !== body?.revision) throw fail('A campanha foi atualizada. Feche e reabra para carregar a versão atual.', 409);
}

function mediaList(value, companyId) {
  if (!Array.isArray(value) || value.length > 20) throw fail('Informe até 20 mídias por peça.');
  return value.map(item => {
    if (item?.asset) {
      const type = assetType(item.asset, companyId)?.split('/')[0];
      if (!type || type !== item.type) throw fail('Arquivo inválido para esta empresa.');
      return {type,asset:item.asset};
    }
    let url;
    try { url = new URL(clean(item?.url, 2048)); } catch { throw fail('Use um link HTTPS direto para cada mídia.'); }
    if (url.protocol !== 'https:' || url.username || url.password) throw fail('Use um link HTTPS direto para cada mídia.');
    if (!['image', 'video'].includes(item.type)) throw fail('Selecione imagem ou vídeo.');
    return { type: item.type, url: url.href };
  });
}

function saveCampaign(row, body) {
  const name = clean(body?.name, 120);
  const profile = clean(body?.profile, 60).replace(/^@/, '');
  const description = clean(body?.description, 1500);
  const whatsapp = clean(body?.whatsapp, 40).replace(/\D/g, '');
  if (!name || (whatsapp && !/^[1-9]\d{7,14}$/.test(whatsapp))) throw fail('Informe o nome da campanha e um WhatsApp com DDI válido.');
  if (!Array.isArray(body.pieces) || body.pieces.length > 100) throw fail('Informe até 100 peças por campanha.');
  const previous = new Map(pieces(row.id).map(piece => [piece.id, piece]));
  const seen = new Set();
  for (const [position, piece] of body.pieces.entries()) {
    const old = piece?.id ? previous.get(piece.id) : null;
    if (piece?.id && (!old || seen.has(piece.id))) throw fail('Peça inválida nesta campanha.');
    const id = old?.id || randomUUID(), title = clean(piece?.title, 150), kind = piece?.kind;
    const scheduled = clean(piece?.scheduled_at, 16), caption = clean(piece?.caption, 5000);
    if (!title || !kinds.includes(kind) || (scheduled && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(scheduled) || !Number.isFinite(Date.parse(scheduled+'Z'))))) throw fail('Confira o título, formato e data da peça.');
    const parsed = scheduled ? new Date(scheduled+'-03:00') : null;
    if (parsed && new Date(parsed.getTime()-10800000).toISOString().slice(0,16)!==scheduled) throw fail('Data de publicação inválida.');
    const publishAt = parsed?.toISOString() || '';
    const media = mediaList(piece.media,row.company_id);
    const changed = old && (old.title !== title || old.kind !== kind || old.caption !== caption || JSON.stringify(old.media) !== JSON.stringify(media));
    if (old && ['claimed','publishing','published','verify'].includes(old.publish_state)) {
      if (changed || old.scheduled_at !== scheduled) throw fail('Esta peça já foi enviada ou está em processamento.', 409);
      run('UPDATE content_pieces SET position=? WHERE id=?', [position,id]);
    } else if (old) {
      run(`UPDATE content_pieces SET title=?,kind=?,scheduled_at=?,caption=?,media=?,position=?,
        status=?,feedback=?,reviewer=?,reviewed_at=?,publish_at=?,publish_state=?,publish_error=? WHERE id=? AND campaign_id=?`,
      [title,kind,scheduled,caption,JSON.stringify(media),position,changed?'pending':old.status,changed?'':old.feedback,changed?'':old.reviewer,changed?null:old.reviewed_at,publishAt,changed||scheduled!==old.scheduled_at?'waiting':old.publish_state,changed||scheduled!==old.scheduled_at?null:old.publish_error,id,row.id]);
    } else {
      run('INSERT INTO content_pieces(id,campaign_id,title,kind,scheduled_at,caption,media,position,publish_at) VALUES(?,?,?,?,?,?,?,?,?)',
        [id,row.id,title,kind,scheduled,caption,JSON.stringify(media),position,publishAt]);
    }
    seen.add(id);
  }
  for (const [id,piece] of previous) {
    if (seen.has(id)) continue;
    if (['claimed','publishing','published','verify'].includes(piece.publish_state)) throw fail('Uma peça enviada ou em processamento não pode ser removida.',409);
    run('DELETE FROM content_pieces WHERE id=? AND campaign_id=?', [id,row.id]);
  }
  run('UPDATE content_campaigns SET name=?,profile=?,description=?,whatsapp=?,revision=revision+1,updated_at=? WHERE id=?',
    [name,profile,description,whatsapp,now(),row.id]);
}

export async function contentApprovalApi(method, path, body, user) {
  if (!user?.companyId) throw fail('Perfil indisponível.', 403);
  const company = user.companyId;
  if (!get('SELECT 1 FROM company_profiles WHERE id=? AND slug=? AND deleted_at IS NULL', [company, CONTENT_APPROVAL_COMPANY_SLUG])) {
    throw fail('Aprovação de conteúdo indisponível neste perfil.', 404);
  }
  if (path === '/api/content-approval' && method === 'GET') {
    const account = get('SELECT username FROM instagram_connections WHERE company_id=?', [company]);
    const campaigns = all('SELECT id,name,profile,updated_at FROM content_campaigns WHERE company_id=? ORDER BY updated_at DESC,id', [company]);
    return { campaigns, instagram: account?.username || '', uploads:contentMediaAvailable() };
  }
  const match = path.match(/^\/api\/content-approval\/([a-f0-9-]{36})(?:\/(share|publish))?$/);
  const canEdit = user.isMaster || ['owner','admin','manager'].includes(user.companyRole || user.role);
  if (match && method === 'GET' && !match[2]) {
    const campaign = internal(owned(match[1], company));
    if (!canEdit) delete campaign.share_token;
    return campaign;
  }
  if (!canEdit) throw fail('Seu nível de acesso não permite editar campanhas.', 403);
  if (match?.[2] === 'publish' && method === 'POST' && body?.enabled === true) {
    requireRevision(owned(match[1], company), body);
    const account = get('SELECT instagram_id FROM instagram_connections WHERE company_id=?', [company]);
    if (!account) throw fail('Conecte a conta profissional em Integrações → Instagram.', 409);
    await assertInstagramPublishingAccess(company, account.instagram_id);
  }
  return transaction(() => {
    if (path === '/api/content-approval' && method === 'POST') {
      const id = randomUUID();
      run('INSERT INTO content_campaigns(id,company_id,name) VALUES (?,?,?)', [id,company,'Nova campanha']);
      saveCampaign(owned(id, company), body);
      return internal(owned(id, company));
    }
    if (!match) throw fail('Campanha não encontrada.', 404);
    const row = owned(match[1], company);
    requireRevision(row, body);
    if (method === 'PUT' && !match[2]) saveCampaign(row, body);
    else if (method === 'POST' && match[2] === 'share') {
      if (typeof body.enabled !== 'boolean') throw fail('Informe se deseja compartilhar a campanha.');
      const token = body.enabled ? row.share_token || randomBytes(32).toString('base64url') : null;
      if (token && !pieces(row.id).length) throw fail('Adicione pelo menos uma peça antes de compartilhar.');
      run('UPDATE content_campaigns SET share_token=?,revision=revision+1,updated_at=? WHERE id=?', [token,now(),row.id]);
    } else if (method === 'POST' && match[2] === 'publish') {
      if (typeof body.enabled !== 'boolean') throw fail('Informe se deseja ativar a publicação.');
      const account = get('SELECT instagram_id FROM instagram_connections WHERE company_id=?', [company]);
      if (body.enabled && !account) throw fail('Conecte a conta profissional em Integrações → Instagram.', 409);
      run('UPDATE content_campaigns SET publish_account=?,revision=revision+1,updated_at=? WHERE id=?',
        [body.enabled ? account.instagram_id : null,now(),row.id]);
    } else throw fail('Método não permitido.', 405);
    return internal(owned(row.id, company));
  });
}

export function publicContentApproval(token, body) {
  if (body === undefined) {
    const { id, ...row } = publicCampaign(token);
    return { ...row, pieces: previews(pieces(id), false).map(({ reviewer, publish_state, publish_error, published_id, ...piece }) => piece) };
  }
  return transaction(() => {
    const row = publicCampaign(token);
    requireRevision(row, body);
    const status = body?.status, feedback = clean(body?.feedback, 2000), reviewer = clean(body?.reviewer, 100);
    if (!reviewer || !['approved','changes'].includes(status) || (status === 'changes' && !feedback)) throw fail('Informe seu nome e descreva o ajuste ao solicitar alterações.');
    const id = clean(body?.id, 36);
    const piece = get('SELECT publish_state FROM content_pieces WHERE id=? AND campaign_id=?', [id,row.id]);
    if (!piece) throw fail('Peça não encontrada.', 404);
    if (['claimed','publishing','published','verify'].includes(piece.publish_state)) throw fail('A peça já foi enviada ou está em processamento.', 409);
    run('UPDATE content_pieces SET status=?,feedback=?,reviewer=?,reviewed_at=? WHERE id=? AND campaign_id=?',
      [status,feedback,reviewer,now(),id,row.id]);
    run('UPDATE content_campaigns SET revision=revision+1,updated_at=? WHERE id=?', [now(),row.id]);
    return publicContentApproval(token);
  });
}
