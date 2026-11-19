import { signedContentMedia } from './content-media.js';
import { CONTENT_APPROVAL_COMPANY_SLUG } from '../public/assets/content-approval-scope.js';
import { get, run } from './db.js';
import { instagramPublishingClient } from './instagram.js';

const eligible = `p.status='approved' AND p.publish_at>=? AND p.publish_at<=?
  AND p.reviewed_at<=p.publish_at AND c.publish_account IS NOT NULL
  AND cp.slug=? AND cp.deleted_at IS NULL AND (cp.status='active' OR (cp.status='trial' AND (cp.trial_ends_at IS NULL OR cp.trial_ends_at>?)))`;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function prepare(client, row, deadline) {
  const media = JSON.parse(row.media);
  const carousel = row.kind === 'carousel';
  if (carousel ? media.length < 2 || media.length > 10 : media.length !== 1) {
    throw Error('Use uma mídia por Post, Reel ou Story e de 2 a 10 por carrossel.');
  }
  if ((row.kind==='reel' && media[0].type!=='video') || (row.kind==='post' && media[0].type!=='image')) {
    throw Error('Use vídeo para Reel e imagem para Post.');
  }
  const container = async body => {
    if (Date.now()+13_000>deadline) throw Error('A Meta demorou para preparar a mídia. Reagende a peça.');
    const { id } = await client(`/${row.publish_account}/media`,body);
    if (!/^\d+$/.test(id)) throw Error('A Meta não retornou o identificador da mídia.');
    while (Date.now()+13_000<deadline) {
      const result = await client(`/${id}?fields=status_code`);
      if (result.status_code==='FINISHED') return id;
      if (result.status_code==='ERROR'||result.status_code==='EXPIRED') throw Error('A Meta recusou o processamento da mídia.');
      await wait(2000);
    }
    throw Error('A Meta demorou para preparar a mídia. Reagende a peça.');
  };
  const items = [];
  for (const item of media) {
    const image = item.type==='image';
    const url = item.asset ? await signedContentMedia(item.asset, 60*60_000) : item.url;
    items.push(await container({
      [image?'image_url':'video_url']:url,
      ...(carousel ? {is_carousel_item:true,...(image?{}:{media_type:'VIDEO'})}
        : row.kind==='story' ? {media_type:'STORIES'}
        : {caption:row.caption,...(image?{}:{media_type:'REELS'})})
    }));
  }
  return carousel ? container({media_type:'CAROUSEL',children:items.join(','),caption:row.caption}) : items[0];
}

// The sole external publish attempt follows a durable claim and a second
// eligibility check. An ambiguous Meta response stays blocked for verification.
export async function processApprovedContent({ read, write, deadline, clock=Date.now, graphClient=instagramPublishingClient }) {
  const date = clock(), current = new Date(date).toISOString(), recent = new Date(date-86400000).toISOString();
  const expired = new Date(date-5*60000).toISOString();
  const stalled = `publish_state IN ('claimed','publishing') AND claimed_at<?
    AND campaign_id IN (SELECT c.id FROM content_campaigns c JOIN company_profiles cp ON cp.id=c.company_id WHERE cp.slug=?)`;
  const stale = await read(()=>get(`SELECT id FROM content_pieces WHERE ${stalled} LIMIT 1`,[expired,CONTENT_APPROVAL_COMPANY_SLUG]));
  if (stale) await write(()=>run(`UPDATE content_pieces SET
    publish_error='Execução interrompida. Confira a publicação no Instagram.',
    publish_state=CASE WHEN publish_state='publishing' THEN 'verify' ELSE 'failed' END
    WHERE ${stalled}`,[expired,CONTENT_APPROVAL_COMPANY_SLUG]));
  const query = `SELECT p.*,c.company_id,c.publish_account FROM content_pieces p
    JOIN content_campaigns c ON c.id=p.campaign_id JOIN company_profiles cp ON cp.id=c.company_id
    JOIN instagram_connections ig ON ig.company_id=c.company_id AND ig.instagram_id=c.publish_account
    WHERE ${eligible} AND p.publish_state='waiting' ORDER BY p.publish_at,p.id LIMIT 1`;
  if (!await read(()=>get(query,[recent,current,CONTENT_APPROVAL_COMPANY_SLUG,current]))) return {processed:0};
  const row = await write(()=>{
    const item = get(query,[recent,current,CONTENT_APPROVAL_COMPANY_SLUG,current]);
    if (item) run("UPDATE content_pieces SET publish_state='claimed',claimed_at=? WHERE id=?",[current,item.id]);
    return item;
  });
  if (!row) return {processed:0};
  let publishing = false;
  try {
    const client = await read(()=>graphClient(row.company_id,row.publish_account));
    if (!client) throw Error('A conexão da conta profissional mudou.');
    const id = await prepare(client,row,deadline-13_000);
    const publish = await write(()=>{
      const fresh = get(`SELECT p.id FROM content_pieces p JOIN content_campaigns c ON c.id=p.campaign_id
        JOIN company_profiles cp ON cp.id=c.company_id JOIN instagram_connections ig ON ig.company_id=c.company_id AND ig.instagram_id=c.publish_account
        WHERE ${eligible} AND p.id=? AND p.publish_state='claimed' AND c.publish_account=?`,[recent,current,CONTENT_APPROVAL_COMPANY_SLUG,current,row.id,row.publish_account]);
      if (!fresh) return false;
      run("UPDATE content_pieces SET publish_state='publishing' WHERE id=?",[row.id]);
      return true;
    });
    if (!publish) {
      await write(()=>run("UPDATE content_pieces SET publish_state='waiting' WHERE id=? AND publish_state='claimed'",[row.id]));
      return {processed:0};
    }
    publishing = true;
    const result = await client(`/${row.publish_account}/media_publish`,{creation_id:id});
    if (!/^\d+$/.test(result.id)) throw Error('Confirmação da Meta indisponível. Confira o Instagram antes de qualquer reenvio.');
    await write(()=>run("UPDATE content_pieces SET publish_state='published',published_id=?,publish_error=NULL WHERE id=? AND publish_state='publishing'",[result.id,row.id]));
    return {processed:1,published:1};
  } catch (error) {
    const message = publishing ? 'Não foi possível confirmar o envio. Confira a peça no Instagram.' :
      error.statusCode ? 'A Meta recusou a mídia ou a autorização. Confira os arquivos e a permissão instagram_content_publish.' : String(error.message).slice(0,220);
    await write(()=>run("UPDATE content_pieces SET publish_state=?,publish_error=? WHERE id=? AND publish_state IN ('claimed','publishing')",
      [publishing?'verify':'failed',message,row.id]));
    return {processed:1,published:0};
  }
}
