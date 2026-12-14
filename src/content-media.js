import { createHmac, timingSafeEqual } from 'node:crypto';
import { issueSignedToken, parseStoreIdFromDelegationToken, presignUrl } from '@vercel/blob';
import { get } from './db.js';
import { CONTENT_APPROVAL_COMPANY_SLUG } from '../public/assets/content-approval-scope.js';

const fail = (message,statusCode) => Object.assign(new Error(message), {statusCode});
const mime = { jpg:'image/jpeg', png:'image/png', webp:'image/webp', mp4:'video/mp4', mov:'video/quicktime' };
const secret = () => process.env.INTEGRATION_ENCRYPTION_KEY || process.env.SESSION_SECRET;
export const contentMediaAvailable = () => Boolean(secret() && (process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN));
export function assetType(path, companyId) {
  const match = typeof path === 'string' && path.match(/^approval\/([1-9]\d*)\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\.(jpg|png|webp|mp4|mov)$/);
  if (!match || (companyId != null && match[1] !== String(companyId))) return null;
  return mime[match[3]];
}
export function authorizeContentUpload(user, body) {
  if (!user) throw fail('Inicie sessão para continuar.',401);
  const company = get("SELECT 1 FROM company_profiles WHERE id=? AND slug=? AND deleted_at IS NULL AND (status='active' OR (status='trial' AND (trial_ends_at IS NULL OR trial_ends_at>?)))",[user.companyId,CONTENT_APPROVAL_COMPANY_SLUG,new Date().toISOString()]);
  if (!company) throw fail('Envio indisponível neste perfil.',404);
  if (!user.isMaster && !['owner','admin','manager'].includes(user.companyRole || user.role)) throw fail('Seu nível de acesso não permite enviar mídias.',403);
  if (!contentMediaAvailable()) throw fail('O armazenamento de mídias ainda não está disponível.',503);
  const type = assetType(body?.pathname,user.companyId);
  if (!type || !Number.isSafeInteger(body.size) || body.size < 1 || body.size > (type.startsWith('video/') ? 150_000_000 : 12_000_000)) {
    throw fail('Arquivo inválido ou acima do tamanho permitido.',400);
  }
}
export async function issueContentUpload({pathname,size}) {
  const contentType = assetType(pathname), allowedContentTypes = [contentType];
  const validUntil = Date.now()+15*60_000;
  const delegation = await issueSignedToken({pathname, operations:['put'], allowedContentTypes, maximumSizeInBytes:size, validUntil});
  const result = await presignUrl(delegation,{pathname,access:'private',operation:'put',allowedContentTypes,maximumSizeInBytes:size,allowOverwrite:false});
  return {url:result.presignedUrl,headers:{
    'x-api-version':'13',
    'x-vercel-blob-store-id':parseStoreIdFromDelegationToken(delegation.delegationToken),
    'x-vercel-blob-access':'private',
    'x-content-length':String(size),
    'x-content-type':contentType
  }};
}
const signature = (asset,expires) => createHmac('sha256',secret()).update(`content-media:v1:${asset}:${expires}`).digest('base64url');
export function contentPreviewUrl(asset) {
  if (!contentMediaAvailable() || !assetType(asset)) return '';
  const expires = Date.now()+60*60_000;
  return `/api/content-media/${asset}?expires=${expires}&key=${signature(asset,expires)}`;
}
export function verifyContentPreview(asset, expiresParam, key) {
  const expires = Number(expiresParam);
  return contentMediaAvailable() && assetType(asset) && Number.isSafeInteger(expires) &&
    expires > Date.now() && /^[A-Za-z0-9_-]{43}$/.test(key || '') &&
    timingSafeEqual(Buffer.from(key),Buffer.from(signature(asset,expires)));
}
export async function signedContentMedia(asset, ttl = 5*60_000) {
  if (!contentMediaAvailable() || !assetType(asset)) throw fail('Mídia indisponível.',503);
  const delegation = await issueSignedToken({pathname:asset, operations:['get'],validUntil:Date.now()+ttl});
  const result = await presignUrl(delegation, {pathname:asset,access:'private',operation:'get'});
  return result.presignedUrl;
}
