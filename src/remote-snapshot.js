import {beforeSnapshot} from './persistence-hooks.js';
import { LEGACY_SNAPSHOT_BYTES, ORACLE_SNAPSHOT_BYTES, SNAPSHOT_CAPACITY_HEADER, SNAPSHOT_UPLOAD_ENCODING_HEADER } from './snapshot-capacity.js';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import {watchSnapshotLease} from './snapshot-lease-watchdog.js';
import {currentRequestRouteLabel} from './request-context.js';
import {compactSnapshotToLimit} from './snapshot-compaction.js';
import {deltaBlockBytes,deltaMaxBytes,readDeltaBytes,writeDeltaBytes,validateDeltaHead} from './snapshot-delta.js';
import {registerBackgroundTask} from './background-task.js';

const compressSnapshot = promisify(gzip);
let oracleUpload = null;
let committedOracleSnapshot = null;
let deltaUpload = null;

export function canReadSnapshotDuringUpload() {
  return Boolean(oracleUpload || deltaUpload);
}

export async function readChatSnapshotDuringUpload(etag = '') {
  if (!deltaUpload) return readOracleChatSnapshot(etag);
  const upload=deltaUpload;
  const {config,candidate}=upload;
  const head=async()=>{
    const response=await fetch(`${config.endpoint}?company=${encodeURIComponent(config.company)}`,{
      headers:headers(config,{'x-atenva-snapshot-known':candidate.etag}),
      redirect:'error',signal:AbortSignal.any([AbortSignal.timeout(2200),upload.done.signal])
    });
    if(!response.ok){await response.body?.cancel();return null;}
    return response.json();
  };
  const verified=await head();
  if(deltaUpload!==upload||verified?.unchanged!==true||verified.etag!==candidate.etag)return null;
  return etag===candidate.etag?{etag}:{etag:candidate.etag,bytes:candidate.bytes};
}

async function readOracleChatSnapshot(etag = '') {
  const config = configuration();
  const upload = oracleUpload;
  if (!upload || config?.provider !== 'oracle') return null;
  const candidate = committedOracleSnapshot?.endpoint === config.endpoint && committedOracleSnapshot.company === config.company
    ? committedOracleSnapshot : null;
  const conditional = candidate?.etag || etag;
  const controller = new AbortController();
  upload.promise.then(() => controller.abort());
  const response = await fetch(`${config.endpoint}?company=${encodeURIComponent(config.company)}`, {
    headers: headers(config, conditional ? { 'If-None-Match': conditional } : {}),
    redirect: 'error',
    signal: AbortSignal.any([AbortSignal.timeout(2200), controller.signal])
  });
  if (oracleUpload !== upload) {
    await response.body?.cancel();
    return null;
  }
  if (response.status === 304 && conditional && response.headers.get('etag') === conditional) {
    return conditional === etag ? { etag } : { etag: conditional, bytes: candidate.bytes };
  }
  if (!response.ok) {
    await response.body?.cancel();
    return null;
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (oracleUpload !== upload || bytes.length < 100 || bytes.length > ORACLE_SNAPSHOT_BYTES ||
      bytes.subarray(0, 15).toString() !== 'SQLite format 3') return null;
  return { bytes, etag: response.headers.get('etag') || '' };
}

function configuration() {
  const oracleEndpoint = String(process.env.ORACLE_SNAPSHOT_URL || '').trim().replace(/\/$/, '');
  const oracleKey = process.env.ORACLE_SNAPSHOT_KEY || '';
  const company = process.env.SNAPSHOT_COMPANY || 'atenva-demo';
  if (process.env.ATENVA_SNAPSHOT_PROVIDER === 'supabase-delta') {
    const endpoint = String(process.env.SUPABASE_DELTA_URL || '').trim().replace(/\/$/, '');
    const key = process.env.SNAPSHOT_SYNC_KEY || '';
    const anonKey = process.env.SUPABASE_ANON_KEY || '';
    let url;
    try { url = new URL(endpoint); } catch { throw new Error('Configure a URL da persistência Supabase.'); }
    const loopback = ['127.0.0.1', '[::1]'].includes(url.hostname);
    if ((url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) ||
        url.username || url.password || url.search || url.hash || key.length < 32 || !anonKey) {
      throw new Error('Configuração Supabase incompleta ou sem transporte seguro.');
    }
    return { endpoint, key, anonKey, company, provider: 'supabase-delta' };
  }
  if (oracleEndpoint || oracleKey) {
    let url;
    try { url = new URL(oracleEndpoint); } catch { throw new Error('Configure a URL HTTPS da persistência Oracle.'); }
    const loopback = ['127.0.0.1', '[::1]'].includes(url.hostname);
    if ((url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) || url.username || url.password || url.search || url.hash || oracleKey.length < 32) {
      throw new Error('Configuração Oracle incompleta ou sem transporte seguro.');
    }
    return { endpoint: oracleEndpoint, key: oracleKey, company, provider: 'oracle' };
  }
  const endpoint = String(process.env.SUPABASE_SNAPSHOT_URL || '').replace(/\/$/, '');
  const key = process.env.SNAPSHOT_SYNC_KEY || '';
  const anonKey = process.env.SUPABASE_ANON_KEY || '';
  return endpoint && key && anonKey ? { endpoint, key, anonKey, company, provider: 'supabase' } : null;
}

function headers(config, additional = {}) {
  if (config.provider === 'oracle') return { 'x-atenva-sync-key': config.key, ...additional };
  const result = { apikey: config.anonKey, 'x-atenva-sync-key': config.key, ...additional };
  // As chaves publicáveis modernas não são JWTs e não podem ser enviadas como
  // Bearer. Mantemos Authorization apenas para a chave anon legada.
  if (!config.anonKey.startsWith('sb_publishable_')) result.authorization = `Bearer ${config.anonKey}`;
  return result;
}

const retryDelays = [0, 200, 500, 1_000, 2_000];
let pendingPersistence = Promise.resolve();
let pendingRequest = Promise.resolve();
let pendingWriters = Promise.resolve();
let databaseEpoch=0;
let activeLeaseToken = '';
let activeLeaseProof = null;
let activeLocalOperation=null;
let readBatch = null;
const downloadedVersions = new Map();
const downloadedDigests = new Map();
const snapshotCapacities = new Map();
const gzipUploads = new Set();
let deltaCache = null;
// Keep only cryptographically verified chunks from interrupted restores. A
// fresh authenticated head is still required before any chunk can be reused.
const partialDeltaRestores = new Map();
const partialDeltaScopes = 2;
const baselineWarmHeader='x-atenva-baseline-warm';
const baselineWarmMaxBytes=50_000_000;
const baselineRefreshes=new Set();
const deltaCredentialIdentity=config=>createHash('sha256').update(JSON.stringify([config.key,config.anonKey])).digest('hex');
const fullDeltaCache=(identity,config)=>deltaCache?.identity===identity&&deltaCache.credentialIdentity===deltaCredentialIdentity(config)?deltaCache:null;

function warmingBaseline(){return Object.assign(new Error('A base de leitura está sendo preparada. Tente novamente em instantes.'),{code:'SNAPSHOT_WARMING',statusCode:503,retryAfter:10});}
function invalidBaseline(){return Object.assign(new Error('A base de leitura persistente não foi confirmada.'),{code:'SNAPSHOT_UNAVAILABLE',statusCode:503});}
function sameDeltaManifest(a,b){return a.size===b.size&&a.sha256===b.sha256&&a.hashes.length===b.hashes.length&&a.hashes.every((hash,index)=>hash===b.hashes[index]);}
function exactBaseline(head){return head.baseline?.size===head.size&&head.baseline.sha256===head.sha256;}
function preparedBaseline(head){
  const baseline=head.baseline;
  if(!baseline||!Number.isSafeInteger(baseline.size)||baseline.size<100||baseline.size>baselineWarmMaxBytes||!/^[a-f0-9]{64}$/.test(baseline.sha256||''))return false;
  if(baseline.version!=null&&(!Number.isSafeInteger(baseline.version)||baseline.version<1||baseline.version>head.version))return false;
  if(baseline.hashes!=null&&(!Array.isArray(baseline.hashes)||baseline.hashes.length!==Math.ceil(baseline.size/deltaBlockBytes)||baseline.hashes.some(hash=>typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash))))return false;
  if(baseline.cachedAt!=null&&!Number.isFinite(Date.parse(baseline.cachedAt)))return false;
  if(exactBaseline(head))return true;
  if(!Number.isSafeInteger(baseline.version)||baseline.version<1||baseline.version>head.version||!Array.isArray(baseline.hashes)||baseline.hashes.length!==Math.ceil(baseline.size/deltaBlockBytes)||baseline.hashes.some(hash=>typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash)))return false;
  const available=new Set(baseline.hashes);
  // Baseline age and coverage affect efficiency, never the authority of a
  // fresh head. Only matching, individually verified bytes will be reused;
  // reconstruction still has to match the current head's complete digest.
  return head.hashes.some(hash=>available.has(hash));
}

function refreshDeltaBaseline(config,identity,head){
  const scope=JSON.stringify([identity,deltaCredentialIdentity(config),head.version,head.sha256]);
  if(baselineRefreshes.has(scope))return;
  baselineRefreshes.add(scope);
  let registered=false;
  try{
    registered=registerBackgroundTask(async()=>{
      if(!registered)return;
      try{
        const response=await deltaRequest(config)('prepare-baseline',{version:head.version,sha256:head.sha256,size:head.size});
        await response.body?.cancel();
      }catch{/* Refresh failure cannot invalidate already verified baseline bytes. */}
      finally{baselineRefreshes.delete(scope);}
    });
    if(!registered)baselineRefreshes.delete(scope);
  }catch{baselineRefreshes.delete(scope);}
}

async function prepareColdDeltaBaseline(config,identity,head,advertised){
  validateDeltaHead(head);
  if(!advertised||fullDeltaCache(identity,config)||head.size>baselineWarmMaxBytes)return head;
  if(preparedBaseline(head)){
    if(!exactBaseline(head))refreshDeltaBaseline(config,identity,head);
    return head;
  }
  const response=await deltaRequest(config)('prepare-baseline',{version:head.version,sha256:head.sha256,size:head.size});
  if(response.status===202||response.status===423){await response.body?.cancel();throw warmingBaseline();}
  if(response.status===404||response.status===405){await response.body?.cancel();return head;}
  if(!response.ok){await response.body?.cancel();throw Object.assign(invalidBaseline(),{code:response.status===402?'SNAPSHOT_QUOTA':'SNAPSHOT_UNAVAILABLE'});}
  let current;try{current=validateDeltaHead(await response.json());}catch{throw invalidBaseline();}
  if(current.version<head.version||current.version===head.version&&!sameDeltaManifest(current,head))throw invalidBaseline();
  if(current.size<=baselineWarmMaxBytes&&!preparedBaseline(current))throw invalidBaseline();
  return {...current,etag:`"delta-${current.version}-${current.sha256.slice(0,16)}"`};
}

function deltaRestoreProgress(identity,config,head){
  validateDeltaHead(head);
  const credentialIdentity=deltaCredentialIdentity(config);
  const scope=JSON.stringify([identity,credentialIdentity]),signature=JSON.stringify([head.size,head.sha256,head.hashes]);
  const previous=partialDeltaRestores.get(scope),wanted=new Set(head.hashes);
  // A different manifest receives a different Map, so late responses from an
  // older failed restore cannot put obsolete hashes back into the new cache.
  const blocks=previous?.signature===signature?previous.blocks:new Map([...(previous?.blocks||[])].filter(([hash])=>wanted.has(hash)));
  for(const hash of blocks.keys())if(!wanted.has(hash))blocks.delete(hash);
  const entry={blocks,size:head.size,signature};
  partialDeltaRestores.delete(scope);
  let reserved=[...partialDeltaRestores.values()].reduce((sum,value)=>sum+value.size,0);
  while(partialDeltaRestores.size&&(partialDeltaRestores.size>=partialDeltaScopes||reserved+head.size>deltaMaxBytes)){
    const oldest=partialDeltaRestores.keys().next().value,removed=partialDeltaRestores.get(oldest);
    reserved-=removed.size;removed.blocks.clear();partialDeltaRestores.delete(oldest);
  }
  partialDeltaRestores.set(scope,entry);
  return {scope,entry};
}

function deltaRequest(config, leaseToken = '') {
  return (action, payload, signal) => fetchWithRetry(`${config.endpoint}?company=${encodeURIComponent(config.company)}&action=${action}`, {
    method: 'POST',
    signal,
    headers: headers(config, {
      'content-type': 'application/json',
      ...(action==='blocks'?{accept:'application/octet-stream'}:{}),
      ...(leaseToken ? { 'x-atenva-snapshot-lease': leaseToken } : {})
    }),
    body: JSON.stringify(payload)
  },{retryBusyLease:config.provider==='supabase-delta'&&Boolean(leaseToken)&&['stage','commit'].includes(action)});
}
const fingerprint=bytes=>createHash('sha256').update(bytes).digest('hex');

function wait(milliseconds,signal=null) {
  return new Promise((resolve,reject)=>{
    if(signal?.aborted)return reject(signal.reason);
    const aborted=()=>{clearTimeout(timer);reject(signal.reason);};
    const timer=setTimeout(()=>{signal?.removeEventListener('abort',aborted);resolve();},milliseconds);
    signal?.addEventListener('abort',aborted,{once:true});
  });
}

function isTransientStatus(status) {
  return [408,425,429,500,502,503,504].includes(status);
}

async function fetchWithRetry(url, options = {}, {attemptTimeoutMs=0,retryBusyLease=false} = {}) {
  const timeout = AbortSignal.timeout(15_000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  let lastError;
  let attempt=0,busyAttempts=0,delay=0;
  while (attempt < retryDelays.length) {
    try {
      if (delay) await wait(delay,signal);
      signal.throwIfAborted();
      const attemptSignal=attemptTimeoutMs?AbortSignal.any([signal,AbortSignal.timeout(attemptTimeoutMs)]):signal;
      const response = await fetch(url, { ...options, signal:attemptSignal });
      const busy=retryBusyLease&&response.status===423;
      if (!busy&&(!isTransientStatus(response.status) || attempt === retryDelays.length - 1)) return response;
      await response.arrayBuffer().catch(() => {});
      lastError = new Error(`Serviço de persistência temporariamente indisponível (${response.status})`);
      // NOWAIT can report contention while another SQL statement is still
      // finishing. Retry this owned operation until the original deadline;
      // it must not exhaust the ordinary five-attempt policy in 3.7 seconds.
      if(busy){delay=retryDelays[Math.min(++busyAttempts,retryDelays.length-1)];continue;}
    } catch (error) {
      lastError = error;
      if (signal.aborted) throw Object.assign(new Error('O serviço de persistência demorou para responder. Tente novamente.'), { code: 'SNAPSHOT_TIMEOUT', statusCode: 503 });
      if (attempt === retryDelays.length - 1) throw error;
    }
    attempt+=1;delay=retryDelays[attempt]||0;
  }
  throw lastError || new Error('Serviço de persistência indisponível');
}

export async function hydrateDatabaseFile(databasePath, leaseToken = '', {beforeReplace=()=>{},reuseDownloaded=false} = {}) {
  const config = configuration();
  if (!config) return false;
  const identity=JSON.stringify([databasePath,config.endpoint,config.company]);
  const known=existsSync(databasePath)?downloadedVersions.get(identity):null;
  if(reuseDownloaded&&known&&downloadedDigests.get(identity)?.digest===fingerprint(readFileSync(databasePath)))return false;
  // The delta acquire can attest the current manifest under its new lease.
  // Consume that proof once, only in this lease's scoped SQLite operation.
  const proof=activeLeaseProof;activeLeaseProof=null;
  const attested=config.provider==='supabase-delta'&&leaseToken&&proof?.token===leaseToken&&proof.endpoint===config.endpoint&&proof.company===config.company&&performance.now()<proof.deadline;
  let attestedHead=null;
  if(attested){
    attestedHead=validateDeltaHead(proof.head);
    if(attestedHead.version!==proof.version)throw new Error('Versão do manifesto não corresponde à reserva persistente.');
    attestedHead={...attestedHead,etag:`"delta-${attestedHead.version}-${attestedHead.sha256.slice(0,16)}"`};
  }
  const response = attestedHead
    ? Response.json(known===attestedHead.etag?{unchanged:true,etag:known}:attestedHead,{headers:proof.baselineWarm?{[baselineWarmHeader]:'v1'}:{}})
    : await fetchWithRetry(`${config.endpoint}?company=${encodeURIComponent(config.company)}`, {
    headers: headers(config, {...(leaseToken?{'x-atenva-snapshot-lease':leaseToken}:{}),...(known?{[config.provider==='supabase-delta'?'x-atenva-snapshot-known':'If-None-Match']:known}:{})})
  });
  if (config.provider === 'oracle' && (response.ok || response.status === 304)) {
    const advertised = Number(response.headers.get(SNAPSHOT_CAPACITY_HEADER));
    // A worker only exceeds the legacy limit after the authenticated server
    // confirms support. Old deployments and other providers keep their limit.
    snapshotCapacities.set(identity, Number.isSafeInteger(advertised) && advertised >= LEGACY_SNAPSHOT_BYTES
      ? Math.min(advertised, ORACLE_SNAPSHOT_BYTES) : LEGACY_SNAPSHOT_BYTES);
    if (response.headers.get(SNAPSHOT_UPLOAD_ENCODING_HEADER) === 'gzip') gzipUploads.add(identity);
    else gzipUploads.delete(identity);
  }
  if(response.status===304){
    if(!known||!existsSync(databasePath)||response.headers.get('etag')!==known)throw new Error('Versão persistente não confirmada.');
    return false;
  }
  if (response.status === 404) {downloadedVersions.delete(identity);downloadedDigests.delete(identity);if(config.provider==='supabase-delta'||existsSync(databasePath))throw Object.assign(new Error('Banco persistente não encontrado.'),{code:'SNAPSHOT_MISSING',statusCode:503});return false;}
  if (!response.ok) {downloadedVersions.delete(identity);downloadedDigests.delete(identity);throw Object.assign(new Error(`Falha ao carregar banco persistente (${response.status})`),{code:response.status===402?'SNAPSHOT_QUOTA':'SNAPSHOT_UNAVAILABLE',statusCode:503});}
  let deltaHead = config.provider === 'supabase-delta' ? await response.json() : null;
  if (deltaHead?.unchanged === true) {
    if (!known || deltaHead.etag!==known || !existsSync(databasePath)) throw new Error('Versão persistente não confirmada.');
    return false;
  }
  const baselineProtocol=response.headers.get(baselineWarmHeader)==='v1';
  if(deltaHead)deltaHead=await prepareColdDeltaBaseline(config,identity,deltaHead,baselineProtocol);
  const progress=deltaHead?deltaRestoreProgress(identity,config,deltaHead):null;
  const bytes = deltaHead
    ? await readDeltaBytes({
      head:deltaHead,
      cached:fullDeltaCache(identity,config),
      verifiedBlocks:progress.entry.blocks,
      preferBaseline:baselineProtocol&&!fullDeltaCache(identity,config)&&deltaHead.size<=baselineWarmMaxBytes&&preparedBaseline(deltaHead),
      request:deltaRequest(config,leaseToken),
      loadBaseline:()=>fetchWithRetry(`${config.endpoint}?company=${encodeURIComponent(config.company)}&action=baseline`, {
        headers:headers(config),signal:AbortSignal.timeout(8000)
      })
    })
    : Buffer.from(await response.arrayBuffer());
  if (bytes.length < 100 || bytes.subarray(0, 15).toString() !== 'SQLite format 3') throw new Error('Snapshot persistente inválido');
  beforeReplace();
  writeFileSync(databasePath, bytes);
  if(progress){progress.entry.blocks.clear();if(partialDeltaRestores.get(progress.scope)===progress.entry)partialDeltaRestores.delete(progress.scope);}
  if(deltaHead)deltaCache={identity,credentialIdentity:deltaCredentialIdentity(config),head:deltaHead,bytes};
  const etag=deltaHead?.etag || response.headers.get('etag');
  downloadedDigests.set(identity,{digest:fingerprint(bytes),etag});
  if(etag)downloadedVersions.set(identity,etag);else downloadedVersions.delete(identity);
  if(config.provider==='oracle')committedOracleSnapshot=etag?{endpoint:config.endpoint,company:config.company,etag,bytes}:null;
  return true;
}

export async function persistDatabaseSnapshot(databasePath, database) {
  activeLeaseProof=null;
  beforeSnapshot();
  const config = configuration();
  if (!config || !existsSync(databasePath)) return false;
  downloadedVersions.clear();
  const operation = async () => {
    const checkpoint = database.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
    if (checkpoint?.busy) throw new Error('Banco ocupado durante a persistência. Tente novamente.');
    const identity=JSON.stringify([databasePath,config.endpoint,config.company]);
    const maximumBytes=config.provider==='supabase-delta'?deltaMaxBytes:config.provider==='oracle'?(snapshotCapacities.get(identity)||LEGACY_SNAPSHOT_BYTES):LEGACY_SNAPSHOT_BYTES;
    const allocatedBytes=statSync(databasePath).size;
    // SQLite retains free pages after updates. Repack them under the existing
    // write lease instead of treating allocated space as customer data size.
    if(allocatedBytes>maximumBytes){
      const compacted=compactSnapshotToLimit(databasePath,database,maximumBytes);
      console.info('[snapshot] compacted',JSON.stringify({before_bytes:allocatedBytes,after_bytes:compacted.afterBytes,page_size:compacted.pageSize,candidates:compacted.attempts}));
    }
    const bytes = readFileSync(databasePath);
    if (bytes.length > maximumBytes) throw Object.assign(new Error('Não foi possível salvar porque o armazenamento do banco atingiu o limite. A administração da Atenva precisa ampliar a capacidade.'), { code: 'SNAPSHOT_TOO_LARGE', statusCode: 507, snapshotBytes:bytes.length });
    const digest=fingerprint(bytes);
    const previous=downloadedDigests.get(identity);
    if(previous?.digest===digest){if(previous.etag)downloadedVersions.set(identity,previous.etag);return false;}
    if (config.provider === 'supabase-delta') {
      if (!activeLeaseToken) throw new Error('Gravação Supabase sem reserva distribuída.');
      const cached = fullDeltaCache(identity,config);
      const done=new AbortController();
      if(cached){
        const etag=`"delta-${cached.head.version}-${cached.head.sha256.slice(0,16)}"`;
        deltaUpload={config,candidate:{etag,bytes:cached.bytes},done};
      }
      try{
        const {head,etag}=await writeDeltaBytes({bytes,previous:cached?.head,request:deltaRequest(config,activeLeaseToken)});
        deltaCache={identity,credentialIdentity:deltaCredentialIdentity(config),head,bytes};
        downloadedDigests.set(identity,{digest,etag});
        downloadedVersions.set(identity,etag);
        return true;
      }finally{deltaUpload=null;done.abort();}
    }
    // Keep the digest and capacity checks on the original SQLite bytes.
    const compressed = config.provider === 'oracle' && gzipUploads.has(identity) && bytes.length >= 64 * 1024
      ? await compressSnapshot(bytes, { level: 1 }) : null;
    const useGzip = compressed && compressed.length < bytes.length;
    const upload = config.provider === 'oracle' && activeLeaseToken ? Promise.withResolvers() : null;
    oracleUpload = upload;
    try {
      const response = await fetchWithRetry(`${config.endpoint}?company=${encodeURIComponent(config.company)}`, {
        method: 'PUT',
        headers: headers(config, {
          'content-type': 'application/octet-stream',
          ...(useGzip ? { 'content-encoding': 'gzip' } : {}),
          ...(activeLeaseToken ? { 'x-atenva-snapshot-lease': activeLeaseToken } : {})
        }),
        body: useGzip ? compressed : bytes
      });
      if (!response.ok) throw new Error(`Falha ao salvar banco persistente (${response.status})`);
      const payload=await response.json().catch(()=>null),version=Number(payload?.version);
      const etag=response.headers.get('etag')||(Number.isSafeInteger(version)&&version>0?(config.provider==='oracle'?`"snapshot-${version}-${digest.slice(0,16)}"`:`"snapshot-${version}"`):null);
      downloadedDigests.set(identity,{digest,etag});
      if(etag)downloadedVersions.set(identity,etag);
      if(config.provider==='oracle')committedOracleSnapshot=etag?{endpoint:config.endpoint,company:config.company,etag,bytes}:null;
      return true;
    } finally {
      oracleUpload = null;
      upload?.resolve();
    }
  };

  // Evita que duas mutações simultâneas disputem o mesmo snapshot no Supabase.
  pendingPersistence = pendingPersistence.catch(() => {}).then(operation);
  return pendingPersistence;
}

const leaseWaitBudget=value=>Math.min(45_000,Math.max(1,Math.ceil(Number(value)||20_000)));

async function acquireDatabaseLease(leaseWaitMs=20_000, refreshWhileBusy, retryMaxMs=6_000) {
  const config = configuration();
  if (!config) return null;
  const owner = randomUUID();
  const budget=leaseWaitBudget(leaseWaitMs);
  const retryCap=Math.min(6_000,Math.max(500,Number(retryMaxMs)||6_000));
  const delays = [0, 100, 250, 500, 1_000, 2_000, 4_000, 6_000].map(delay=>Math.min(delay,retryCap));
  if(budget>20_000||retryCap<6_000)for(let planned=delays.reduce((total,value)=>total+value,0);planned+retryCap<budget;planned+=retryCap)delays.push(retryCap);
  const deadline=performance.now()+budget;
  const signal = AbortSignal.timeout(budget);
  let lastError, busyResponses=0;
  try{
  for (const delay of delays) {
    if(performance.now()>=deadline)break;
    if (delay) await wait(Math.min(delay,Math.max(1,deadline-performance.now())),signal);
    if(performance.now()>=deadline)break;
    signal.throwIfAborted();
    const bodyAbort=new AbortController();
    const requestStarted=performance.now();
    const response = await fetch(`${config.endpoint}?action=acquire&company=${encodeURIComponent(config.company)}`, {
      method: 'POST',
      headers: headers(config, { 'content-type': 'application/json' }),
      body: JSON.stringify({ owner }), signal:AbortSignal.any([signal,bodyAbort.signal])
    });
    if (response.status === 423) {
      await response.body?.cancel().catch(()=>{});
      lastError = new Error('Outro processo está atualizando os dados. Tentando novamente.');
      lastError.code = 'SNAPSHOT_BUSY';
      // On sustained contention, transfer committed blocks before claiming
      // the lease. Hydration under the eventual grant still verifies its head.
      if (config.provider==='supabase-delta'&&++busyResponses===2&&refreshWhileBusy) {
        const refreshDone=new AbortController();
        try {
          await Promise.race([
            refreshWhileBusy(),
            wait(budget,AbortSignal.any([signal,refreshDone.signal]))
          ]);
        } catch { /* The acquired head remains authoritative. */ }
        finally { refreshDone.abort(); }
      }
      continue;
    }
    if (!response.ok) throw new Error(`Falha ao reservar banco persistente (${response.status})`);
    // Only an observed JSON 200 proves the previous acquire finished. An
    // unknown transport result or proxy error could still execute later;
    // retrying those after release could create a new orphaned reservation.
    const knownResponse=response.status===200&&/^application\/json(?:\s*;|$)/i.test(String(response.headers.get('content-type')||'').trim());
    // Older delta services ignored body.owner. Only the negotiated owner-aware
    // protocol can safely recover the same grant after its JSON body is lost.
    const repeatKnownResponse=config.provider!=='supabase-delta'||response.headers.get('x-atenva-snapshot-lease-owner')==='v1';
    let bodyTimer,payload;
    if(knownResponse)bodyTimer=setTimeout(()=>bodyAbort.abort(new Error('Resposta de reserva interrompida.')),2500);
    try{payload=await response.json();}
    catch(error){
      if(!knownResponse||!repeatKnownResponse||signal.aborted)throw error;
      lastError=Object.assign(new Error('Não foi possível confirmar a reserva persistente.'),{code:'SNAPSHOT_BUSY',cause:error});
      continue;
    }finally{clearTimeout(bodyTimer);}
    if (!payload?.lease) throw new Error('Serviço de persistência não retornou a reserva do banco.');
    const expires=Date.parse(payload.lease_until);
    const proof=config.provider==='supabase-delta'&&payload.head&&Number.isFinite(expires)?{
      token:payload.lease,endpoint:config.endpoint,company:config.company,head:payload.head,version:payload.version,baselineWarm:response.headers.get(baselineWarmHeader)==='v1',
      deadline:Math.min(requestStarted+300_000,performance.now()+Math.max(0,expires-Date.now()))
    }:null;
    return { config, token: payload.lease, proof };
  }
  }catch(error){
    if(!signal.aborted)throw error;
  }
  throw Object.assign(lastError || new Error('Banco persistente ocupado. Tente novamente em instantes.'),{code:'SNAPSHOT_BUSY',statusCode:503});
}

async function releaseDatabaseLease(lease) {
  if (!lease) return;
  await fetchWithRetry(`${lease.config.endpoint}?action=release&company=${encodeURIComponent(lease.config.company)}`, {
    method: 'DELETE',
    headers: headers(lease.config, { 'x-atenva-snapshot-lease': lease.token })
  },{attemptTimeoutMs:2500,retryBusyLease:lease.config.provider==='supabase-delta'}).then(async response => {
    await response.arrayBuffer().catch(() => {});
    if (!response.ok && response.status !== 404) {
      throw new Error(`Falha ao liberar banco persistente (${response.status})`);
    }
  });
}

// Serializa o acesso SQLite dentro da instância e usa uma reserva distribuída
// para mutações. Assim, duas Functions nunca sobrescrevem snapshots uma da outra.
export function withSynchronizedDatabase({ write = false, reload, onTiming=()=>{},leaseWaitMs=20_000,leaseRetryMaxMs=6_000 }, callback) {
  const queuedAt=performance.now();
  const reportTiming=(name,duration)=>{try{onTiming(name,duration);}catch{}};
  const admissionDeadline=queuedAt+leaseWaitBudget(leaseWaitMs);
  const admissionError=()=>Object.assign(new Error('Banco persistente ocupado. Tente novamente em instantes.'),{code:'SNAPSHOT_BUSY',statusCode:503,phase:'write_queue'});
  const checkAdmission=()=>{if(write&&performance.now()>=admissionDeadline)throw admissionError();};
  const batch=write?null:(readBatch||={loadedEpoch:-1,pending:0});
  if(batch)batch.pending+=1;else readBatch=null;
  function enqueueLocal(lease=null,watchdog=null){
    const localQueuedAt=performance.now();
    const localRoute=currentRequestRouteLabel();
    let localFinished;const localCompletion=new Promise(resolve=>{localFinished=resolve;});
    const previous=pendingRequest;
    const operation=async()=>{
      let completed=false;reportTiming('db_queue',performance.now()-localQueuedAt);
      watchdog?.setPhase('reload');
      activeLocalOperation={kind:write?'write':'read',route:localRoute};
      try{
        checkAdmission();
        activeLeaseToken=lease?.token||'';
        activeLeaseProof=lease?.proof||null;
        if(!batch||batch.loadedEpoch!==databaseEpoch){const loading=performance.now();await reload(activeLeaseToken);reportTiming('db_reload',performance.now()-loading);if(batch)batch.loadedEpoch=databaseEpoch;}
        // Admission covers the local queue, remote reservation and hydration.
        // Once the callback starts, persistence must finish without this timer.
        checkAdmission();
        // Only verified persistence can restore a conditional version.
        if(write){downloadedVersions.clear();databaseEpoch++;}
        watchdog?.setPhase('callback');const result=await callback();completed=true;return result;
      }finally{
        if(write&&!completed)downloadedVersions.clear();
        if(batch&&--batch.pending===0&&readBatch===batch)readBatch=null;
        activeLeaseToken='';
        activeLeaseProof=null;
        activeLocalOperation=null;watchdog?.setPhase('release');
        const releasing=releaseDatabaseLease(lease).catch(error=>console.error('Não foi possível liberar imediatamente a reserva do snapshot:',error));
        localFinished();await releasing;
      }
    };
    const result=previous.catch(()=>{}).then(operation);
    pendingRequest=previous.catch(()=>{}).then(()=>localCompletion);
    return result;
  }
  if(!write)return enqueueLocal();
  // Waiting for a distributed write reservation must not occupy SQLite's
  // local queue: reads can still revalidate and serve committed data.
  let admitted=false,expired=false,admissionTimer;
  const admission=new Promise((_,reject)=>{
    admissionTimer=setTimeout(()=>{
      if(admitted)return;
      expired=true;reportTiming('db_write_queue',performance.now()-queuedAt);
      reject(admissionError());
    },leaseWaitBudget(leaseWaitMs));
  });
  const operation=pendingWriters.catch(()=>{}).then(async()=>{
    // A timed-out caller must never acquire a lease or execute later. Keep
    // this internal ticket in sequence until its predecessor has finished.
    if(expired)return;
    // A cold local delta reader can be reconstructing tens of megabytes.
    // Finish the already queued work before occupying a distributed lease;
    // new readers remain free to run while the remote reservation is pending.
    if(configuration()?.provider==='supabase-delta')await pendingRequest.catch(()=>{});
    if(expired)return;
    if(performance.now()>=admissionDeadline){reportTiming('db_write_queue',performance.now()-queuedAt);throw admissionError();}
    admitted=true;clearTimeout(admissionTimer);
    const start=performance.now();reportTiming('db_write_queue',start-queuedAt);
    const refreshWhileBusy=()=>withSynchronizedDatabase({reload},()=>{});
    const lease=await acquireDatabaseLease(admissionDeadline-start,refreshWhileBusy,leaseRetryMaxMs);reportTiming('db_lease',performance.now()-start);
    let lastBlockingLocal=activeLocalOperation;
    const blockingLocal=()=>activeLocalOperation||(lastBlockingLocal||null);
    const watchdog=lease?watchSnapshotLease({activeLocalType:()=>{lastBlockingLocal=blockingLocal();return lastBlockingLocal?.kind;},activeLocalRoute:()=>blockingLocal()?.route}):null;
    try{return await enqueueLocal(lease,watchdog);}finally{watchdog?.stop();}
  });
  pendingWriters=operation.then(()=>undefined,()=>undefined);
  return Promise.race([operation,admission]).finally(()=>clearTimeout(admissionTimer));
}
