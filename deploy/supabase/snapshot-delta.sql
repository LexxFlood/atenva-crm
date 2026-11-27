begin;

create schema if not exists atenva_snapshot;
revoke all on schema atenva_snapshot from public, anon, authenticated;
grant usage on schema atenva_snapshot to service_role;

create table if not exists atenva_snapshot.heads (
  company text primary key,
  version bigint not null default 0,
  manifest jsonb,
  lease uuid,
  lease_until timestamptz,
  gc_paused boolean not null default true
);
alter table atenva_snapshot.heads add column if not exists gc_paused boolean not null default true;
create table if not exists atenva_snapshot.blocks (
  company text not null references atenva_snapshot.heads(company),
  hash text not null,
  data bytea not null,
  collectible_after timestamptz not null default now() + interval '2 hours',
  primary key (company, hash)
);
-- The foreground GC batch must seek its oldest candidates rather than sort
-- every historical block while holding the head's write lock.
create index if not exists blocks_collectible on atenva_snapshot.blocks(company,collectible_after,hash);

create table if not exists atenva_snapshot.baselines (
  company text primary key references atenva_snapshot.heads(company),
  object_path text not null check (object_path ~ '^oracle/mais-tracao-production-[0-9]+[.]sqlite$'),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  size integer not null check (size between 100 and 50000000)
);

-- Cache metadata never changes the authoritative head or its write lease.
alter table atenva_snapshot.baselines add column if not exists version bigint;
alter table atenva_snapshot.baselines add column if not exists manifest jsonb;
alter table atenva_snapshot.baselines add column if not exists updated_at timestamptz;
alter table atenva_snapshot.baselines add column if not exists source text not null default 'legacy';
create sequence if not exists atenva_snapshot.baseline_job_ids as bigint;
create table if not exists atenva_snapshot.baseline_jobs (
  id bigint primary key default nextval('atenva_snapshot.baseline_job_ids'),
  company text not null references atenva_snapshot.heads(company),
  owner uuid not null,
  version bigint not null,
  manifest jsonb not null,
  object_path text not null unique,
  checkpoint_prefix text not null unique,
  lease_until timestamptz not null,
  state text not null default 'active' check (state in ('active','completed','expired','retired')),
  created_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  check (object_path = 'oracle/mais-tracao-production-' || id::text || '.sqlite'),
  check (checkpoint_prefix = 'baseline-cache/' || company || '/' || id::text || '/')
);
create unique index if not exists baseline_one_active on atenva_snapshot.baseline_jobs(company) where state='active';
create index if not exists baseline_job_gc on atenva_snapshot.baseline_jobs(company,state,created_at,id);
create table if not exists atenva_snapshot.baseline_retired (
  company text not null references atenva_snapshot.heads(company),
  object_path text not null,
  checkpoint_prefix text,
  job_id bigint,
  source text not null check (source in ('legacy','cache')),
  retired_at timestamptz not null default clock_timestamp(),
  gc_claimed_at timestamptz,
  primary key(company,object_path),
  check (source='legacy' and job_id is null and checkpoint_prefix is null or
    source='cache' and job_id is not null and object_path='oracle/mais-tracao-production-'||job_id::text||'.sqlite'
      and checkpoint_prefix='baseline-cache/'||company||'/'||job_id::text||'/')
);
alter table atenva_snapshot.baseline_retired add column if not exists gc_claimed_at timestamptz;
-- This permanent tombstone protects the original Oracle backup after the
-- pointer is replaced. Cache GC never selects or removes legacy metadata.
insert into atenva_snapshot.baseline_retired(company,object_path,source)
  select company,object_path,'legacy' from atenva_snapshot.baselines where source='legacy'
  on conflict do nothing;
alter table atenva_snapshot.baseline_jobs enable row level security;
alter table atenva_snapshot.baseline_retired enable row level security;
grant usage,select on sequence atenva_snapshot.baseline_job_ids to service_role;

create or replace function atenva_snapshot.baseline_job_immutable() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.id is distinct from old.id or new.company is distinct from old.company
    or new.version is distinct from old.version or new.manifest is distinct from old.manifest
    or new.object_path is distinct from old.object_path or new.checkpoint_prefix is distinct from old.checkpoint_prefix
    or new.created_at is distinct from old.created_at or old.state='retired' and new.state<>'retired' then
    raise exception 'immutable cache proof';
  end if;
  return new;
end;
$$;
revoke all on function atenva_snapshot.baseline_job_immutable() from public,anon,authenticated;
create or replace trigger baseline_job_immutable before update on atenva_snapshot.baseline_jobs
  for each row execute function atenva_snapshot.baseline_job_immutable();

create or replace function atenva_snapshot.baseline_info(p_company text) returns jsonb
language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('sha256',b.sha256,'size',b.size,'version',b.version,
    'hashes',b.manifest->'hashes','updated_at',b.updated_at,'cachedAt',b.updated_at,'source',b.source)
  from atenva_snapshot.baselines b where b.company=p_company;
$$;
revoke all on function atenva_snapshot.baseline_info(text) from public,anon,authenticated;
grant execute on function atenva_snapshot.baseline_info(text) to service_role;

create or replace function atenva_snapshot.cache_head(p_company text) returns jsonb
language sql volatile security invoker set search_path='' as $$
  select h.manifest || jsonb_build_object('version',h.version,
    'baseline',atenva_snapshot.baseline_info(p_company),
    'baseline_warm',to_regprocedure('public.atenva_snapshot_baseline_cache(text,text,text,uuid,jsonb)') is not null)
  from atenva_snapshot.heads h where h.company=p_company and h.manifest is not null;
$$;
revoke all on function atenva_snapshot.cache_head(text) from public,anon,authenticated;
grant execute on function atenva_snapshot.cache_head(text) to service_role;

alter table atenva_snapshot.baselines enable row level security;
alter table atenva_snapshot.heads enable row level security;
alter table atenva_snapshot.blocks enable row level security;
revoke all on all tables in schema atenva_snapshot from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema atenva_snapshot to service_role;

create or replace function public.atenva_snapshot_delta(
  p_company text, p_action text, p_lease uuid default null, p_payload jsonb default null
) returns jsonb
language plpgsql
security invoker
set search_path = ''
set statement_timeout = '8s'
as $$
declare
  current_head atenva_snapshot.heads%rowtype;
  candidate jsonb;
  item record;
  data bytea;
  hashes jsonb;
  current_size integer;
  block_count integer;
  next_version bigint;
  base_version bigint;
  gc_paused boolean := true;
begin
  if p_company is null or p_company !~ '^[a-z0-9-]{2,80}$' then raise exception 'invalid company'; end if;

  if p_action = 'blocks' then
    if jsonb_typeof(p_payload) is distinct from 'array' or jsonb_array_length(p_payload) not between 1 and 8 then raise exception 'invalid block request'; end if;
    candidate := '{}'::jsonb;
    for item in select value as hash from jsonb_array_elements_text(p_payload) loop
      select b.data into data from atenva_snapshot.blocks b where b.company=p_company and b.hash=item.hash;
      if found then candidate := candidate || jsonb_build_object(item.hash,encode(data,'base64')); end if;
    end loop;
    return jsonb_build_object('blocks',candidate);
  end if;

  if p_action = 'baseline' then
    select atenva_snapshot.baseline_info(p_company) || jsonb_build_object('path',b.object_path)
    into candidate from atenva_snapshot.baselines b where b.company=p_company;
    return coalesce(candidate,jsonb_build_object('status',404));
  end if;

  if p_action = 'head' then
    select * into current_head from atenva_snapshot.heads where company=p_company;
    if not found or current_head.manifest is null then return jsonb_build_object('status',404); end if;
    if p_lease is not null and (current_head.lease is distinct from p_lease or current_head.lease_until <= clock_timestamp()) then
      return jsonb_build_object('status',409);
    end if;
    return atenva_snapshot.cache_head(p_company);
  end if;

  -- Optional collection must not touch the head or contend with data writes
  -- while infrastructure capacity is being checked.
  if p_action = 'gc' and coalesce((select h.gc_paused from atenva_snapshot.heads h where h.company=p_company),true) then
    return jsonb_build_object('collected',0,'paused',true);
  end if;

  if p_action = 'acquire' then
    insert into atenva_snapshot.heads(company)
      select p_company where not exists(select 1 from atenva_snapshot.heads where company=p_company)
      on conflict do nothing;
  end if;
  begin
    select * into current_head from atenva_snapshot.heads
      where company=p_company and (p_action<>'gc' or lease_until is null or lease_until<=clock_timestamp())
      for update nowait;
  exception when lock_not_available then
    return jsonb_build_object('status',423);
  end;
  if not found then return jsonb_build_object('status',case when p_action='gc' then 423 else 404 end); end if;
  gc_paused := current_head.gc_paused;

  if p_action = 'gc' then
    if p_lease is not null then return jsonb_build_object('status',409); end if;
    if current_head.lease_until > clock_timestamp() then return jsonb_build_object('status',423); end if;
    delete from atenva_snapshot.blocks b
    where b.company=p_company and b.hash in (
      select expired.hash from atenva_snapshot.blocks expired
      where expired.company=p_company and expired.collectible_after < statement_timestamp()
        and not (coalesce(current_head.manifest->'hashes','[]'::jsonb) ? expired.hash)
        and not exists(select 1 from atenva_snapshot.baseline_jobs job
          where job.company=p_company and job.state='active' and job.lease_until>clock_timestamp()
            and job.manifest->'hashes' ? expired.hash)
      order by expired.collectible_after,expired.hash limit 1
    );
    get diagnostics block_count = row_count;
    return jsonb_build_object('collected',block_count);
  end if;

  if p_action = 'acquire' then
    if current_head.lease_until > clock_timestamp() then
      -- A response lost in transit must not strand a lease its owner can retry.
      -- Replays preserve the original expiry; they never renew an active lease.
      if p_lease is null or current_head.lease is distinct from p_lease then
        return jsonb_build_object('status',423);
      end if;
    else
      p_lease := coalesce(p_lease,gen_random_uuid());
      update atenva_snapshot.heads set lease=p_lease,lease_until=clock_timestamp()+interval '5 minutes' where company=p_company
      returning * into current_head;
    end if;
    candidate := atenva_snapshot.baseline_info(p_company);
    return jsonb_build_object('lease',p_lease,'version',current_head.version,'lease_until',current_head.lease_until,
      'head',case when current_head.manifest is null then null else current_head.manifest || jsonb_build_object('version',current_head.version,'baseline',candidate,
        'baseline_warm',to_regprocedure('public.atenva_snapshot_baseline_cache(text,text,text,uuid,jsonb)') is not null) end);
  end if;

  if p_lease is null or current_head.lease is distinct from p_lease or current_head.lease_until <= clock_timestamp() then
    return jsonb_build_object('status',409);
  end if;
  if p_action = 'release' then
    update atenva_snapshot.heads set lease=null,lease_until=null where company=p_company;
    return jsonb_build_object('released',true);
  end if;

  if p_action not in ('stage','commit') then raise exception 'invalid action'; end if;
  if p_action = 'commit' then
    candidate := p_payload->'manifest';
    base_version := (p_payload->>'base')::bigint;
    -- A confirmed replay or stale CAS must not decode or write block payloads.
    if base_version = current_head.version - 1 and current_head.manifest = candidate then
      return jsonb_build_object('version',current_head.version);
    end if;
    if base_version is distinct from current_head.version then return jsonb_build_object('status',409); end if;
  end if;
  candidate := coalesce(p_payload->'blocks','{}'::jsonb);
  if jsonb_typeof(candidate) <> 'object' or (select count(*) from jsonb_object_keys(candidate)) > 8 then
    raise exception 'invalid upload batch';
  end if;

  for item in select * from jsonb_each_text(candidate) loop
    if item.key !~ '^[a-f0-9]{64}$' or char_length(item.value) > 710000 then raise exception 'invalid block'; end if;
    data := decode(item.value,'base64');
    if octet_length(data) not between 1 and 524288 or encode(extensions.digest(data,'sha256'),'hex') <> item.key then
      raise exception 'block checksum mismatch';
    end if;
    insert into atenva_snapshot.blocks(company,hash,data) values(p_company,item.key,data) on conflict do nothing;
  end loop;
  if p_action='stage' then return jsonb_build_object('staged',true); end if;

  candidate := p_payload->'manifest';
  current_size := (candidate->>'size')::integer;
  hashes := candidate->'hashes';
  if current_size is null or current_size not between 100 and 128000000
    or coalesce(candidate->>'sha256','') !~ '^[a-f0-9]{64}$'
    or jsonb_typeof(hashes) is distinct from 'array' then raise exception 'invalid manifest'; end if;
  block_count := (current_size+524287)/524288;
  if jsonb_array_length(hashes) <> block_count then raise exception 'invalid block count'; end if;
  if exists (
    select 1 from jsonb_array_elements_text(hashes) with ordinality as wanted(hash,position)
    left join atenva_snapshot.blocks b on b.company=p_company and b.hash=wanted.hash
    where b.hash is null or octet_length(b.data) <> least(524288,current_size-(wanted.position-1)*524288)
  ) then raise exception 'missing or invalid block'; end if;
  if not exists (
    select 1 from atenva_snapshot.blocks b where b.company=p_company and b.hash=hashes->>0
    and substring(b.data from 1 for 16)=decode('53514c69746520666f726d6174203300','hex')
  ) then raise exception 'invalid SQLite signature'; end if;

  next_version := current_head.version+1;
  update atenva_snapshot.blocks b set collectible_after=clock_timestamp()+interval '2 hours'
  from jsonb_array_elements_text(current_head.manifest->'hashes') as removed(hash)
  where b.company=p_company and b.hash=removed.hash and not (hashes ? removed.hash);
  update atenva_snapshot.heads set version=next_version, manifest=candidate where company=p_company;
  if not gc_paused then
    -- Collect a small batch per commit when maintenance is explicitly enabled.
    delete from atenva_snapshot.blocks b
    where b.company=p_company and b.hash in (
      select expired.hash
      from atenva_snapshot.blocks expired
      where expired.company=p_company
        and expired.collectible_after < statement_timestamp()
        and not (hashes ? expired.hash)
        and not exists(select 1 from atenva_snapshot.baseline_jobs job
          where job.company=p_company and job.state='active' and job.lease_until>clock_timestamp()
            and job.manifest->'hashes' ? expired.hash)
      order by expired.collectible_after, expired.hash
      limit 1
    );
  end if;
  return jsonb_build_object('version',next_version);
end;
$$;

revoke all on function public.atenva_snapshot_delta(text,text,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.atenva_snapshot_delta(text,text,uuid,jsonb) to service_role;

create or replace function public.atenva_snapshot_delta_authorized(
  p_company text, p_action text, p_lease uuid, p_secret_hash text
) returns jsonb
language plpgsql
security invoker
set search_path = ''
set statement_timeout = '8s'
as $$
begin
  if p_action is null or p_action not in ('head', 'baseline', 'acquire', 'release') then
    return jsonb_build_object('status', 405);
  end if;

  if not exists (
    select 1 from public.app_sync_credentials
    where id = case when p_company = 'mais-tracao-production' then 'vercel-primary' else p_company end
      and secret_hash = p_secret_hash
  ) then
    return jsonb_build_object('status', 403);
  end if;

  return public.atenva_snapshot_delta(p_company, p_action, p_lease, null);
end;
$$;

revoke all on function public.atenva_snapshot_delta_authorized(text,text,uuid,text) from public, anon, authenticated;
grant execute on function public.atenva_snapshot_delta_authorized(text,text,uuid,text) to service_role;

-- Optional binary read path. Authenticate in the same small RPC that reads the
-- requested immutable blocks; do not encode megabytes of bytea as JSON/base64.
-- PostgREST needs a domain media handler to return raw bytes rather than JSON.
do $$
begin
  if not exists(select 1 from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname='public' and t.typname='application/octet-stream') then
    create domain public."application/octet-stream" as bytea;
  end if;
end;
$$;
revoke all on type public."application/octet-stream" from public,anon,authenticated;
grant usage on type public."application/octet-stream" to service_role;
create or replace function public.atenva_snapshot_delta_blocks(
  p_company text,p_secret_hash text,p_hashes jsonb
) returns public."application/octet-stream"
language plpgsql
security invoker
set search_path = ''
set statement_timeout = '8s'
as $$
declare
  payload bytea := ''::bytea;
  block_data bytea;
  item record;
begin
  if p_company is null or p_company !~ '^[a-z0-9-]{2,80}$' or not exists (
    select 1 from public.app_sync_credentials
    where id=case when p_company='mais-tracao-production' then 'vercel-primary' else p_company end
      and secret_hash=p_secret_hash
  ) then raise insufficient_privilege using message='invalid credential'; end if;
  if jsonb_typeof(p_hashes) is distinct from 'array' or jsonb_array_length(p_hashes) not between 1 and 8 then
    raise exception 'invalid block request';
  end if;
  if exists(select 1 from jsonb_array_elements(p_hashes) as element(value) where jsonb_typeof(element.value) is distinct from 'string' or element.value#>>'{}' !~ '^[a-f0-9]{64}$') then
    raise exception 'invalid block hash';
  end if;
  for item in select value as hash from jsonb_array_elements_text(p_hashes) with ordinality wanted(value,position) order by position loop
    select b.data into block_data from atenva_snapshot.blocks b where b.company=p_company and b.hash=item.hash;
    if not found then raise no_data_found using message='missing block'; end if;
    payload := payload || block_data;
  end loop;
  return payload;
end;
$$;
revoke all on function public.atenva_snapshot_delta_blocks(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.atenva_snapshot_delta_blocks(text,text,jsonb) to service_role;

create or replace function public.atenva_snapshot_baseline_cache(
  p_company text,p_secret_hash text,p_action text,p_owner uuid default null,p_payload jsonb default null
) returns jsonb
language plpgsql security invoker set search_path='' set statement_timeout='8s' as $$
declare
  h atenva_snapshot.heads%rowtype;
  b atenva_snapshot.baselines%rowtype;
  j atenva_snapshot.baseline_jobs%rowtype;
  item record;
  result_jobs jsonb := '[]'::jsonb;
  moment timestamptz := clock_timestamp();
  expected jsonb;
  job_id bigint;
  coverage bigint;
  maximum integer;
  new_path text;
begin
  if p_company is null or p_company !~ '^[a-z0-9-]{2,80}$' or not exists(
    select 1 from public.app_sync_credentials where id=case when p_company='mais-tracao-production' then 'vercel-primary' else p_company end
      and secret_hash=p_secret_hash
  ) then return jsonb_build_object('status',403); end if;
  if p_action is null or p_action not in ('begin','finish','gc_claim','gc_done') or
    p_payload is not null and jsonb_typeof(p_payload)<>'object' then return jsonb_build_object('status',400); end if;
  -- Cache claims are serialized independently of heads. No authoritative row
  -- lock, manifest update or customer write-lease acquisition occurs here.
  perform pg_advisory_xact_lock(hashtextextended('atenva-baseline:'||p_company,0));
  select * into h from atenva_snapshot.heads where company=p_company;
  if not found or h.manifest is null then return jsonb_build_object('status',404); end if;
  select * into b from atenva_snapshot.baselines where company=p_company;

  if p_action='begin' then
    if p_owner is null then return jsonb_build_object('status',400); end if;
    select * into j from atenva_snapshot.baseline_jobs where company=p_company and state='active' for update;
    if found then
      if j.lease_until>moment then
        if j.owner<>p_owner then return jsonb_build_object('status',423,'state','busy','retry_after',10); end if;
      elsif j.owner=p_owner then
        return jsonb_build_object('status',409,'state','expired');
      elsif j.created_at>moment-interval '2 hours' and j.version>coalesce(b.version,-1) then
        update atenva_snapshot.baseline_jobs set owner=p_owner,lease_until=moment+interval '330 seconds'
          where id=j.id returning * into j;
      else
        update atenva_snapshot.baseline_jobs set state=case when created_at<=moment-interval '2 hours' then 'retired' else 'expired' end,
          finished_at=coalesce(finished_at,lease_until) where id=j.id returning * into j;
        if j.state='retired' then
          insert into atenva_snapshot.baseline_retired(company,object_path,checkpoint_prefix,job_id,source)
            values(p_company,j.object_path,j.checkpoint_prefix,j.id,'cache') on conflict do nothing;
        end if;
      end if;
      if j.state='active' then
        return jsonb_build_object('state','claimed','job',jsonb_build_object('id',j.id,'owner',j.owner,'company',j.company,
          'manifest',j.manifest||jsonb_build_object('block_size',524288),'headVersion',j.version,'objectPath',j.object_path,
          'checkpointPrefix',j.checkpoint_prefix,'expires',j.lease_until),'head',atenva_snapshot.cache_head(p_company));
      end if;
    end if;
    if b.sha256=h.manifest->>'sha256' and b.size=(h.manifest->>'size')::integer then
      return jsonb_build_object('state','ready','head',atenva_snapshot.cache_head(p_company));
    end if;
    if b.source='cache' and b.updated_at>moment-interval '1 hour' and jsonb_typeof(b.manifest->'hashes')='array' then
      select coalesce(sum(least(524288,(h.manifest->>'size')::bigint-(wanted.position-1)*524288)),0) into coverage
      from jsonb_array_elements_text(h.manifest->'hashes') with ordinality wanted(hash,position)
      where b.manifest->'hashes' ? wanted.hash;
      if coverage*10>=(h.manifest->>'size')::bigint*9 then
        return jsonb_build_object('state','ready','head',atenva_snapshot.cache_head(p_company));
      end if;
    end if;
    if (h.manifest->>'size')::bigint>50000000 then return jsonb_build_object('state','unsupported','head',atenva_snapshot.cache_head(p_company)); end if;
    expected:=p_payload->'expected';
    if jsonb_typeof(expected)<>'object' or expected->>'version' is distinct from h.version::text
      or expected->>'sha256' is distinct from h.manifest->>'sha256' or expected->>'size' is distinct from h.manifest->>'size' then
      return jsonb_build_object('status',409,'head',atenva_snapshot.cache_head(p_company));
    end if;
    if (h.manifest->>'size')::integer not between 100 and 50000000 or h.manifest->>'sha256' !~ '^[a-f0-9]{64}$'
      or jsonb_typeof(h.manifest->'hashes') is distinct from 'array'
      or jsonb_array_length(h.manifest->'hashes')<>((h.manifest->>'size')::integer+524287)/524288 then
      return jsonb_build_object('status',409);
    end if;
    loop
      job_id:=nextval('atenva_snapshot.baseline_job_ids');new_path:='oracle/mais-tracao-production-'||job_id::text||'.sqlite';
      exit when not exists(select 1 from atenva_snapshot.baselines where object_path=new_path)
        and not exists(select 1 from atenva_snapshot.baseline_retired where object_path=new_path)
        and not exists(select 1 from atenva_snapshot.baseline_jobs where object_path=new_path);
    end loop;
    insert into atenva_snapshot.baseline_jobs(id,company,owner,version,manifest,object_path,checkpoint_prefix,lease_until)
      values(job_id,p_company,p_owner,h.version,h.manifest,new_path,'baseline-cache/'||p_company||'/'||job_id::text||'/',moment+interval '330 seconds') returning * into j;
    return jsonb_build_object('state','claimed','job',jsonb_build_object('id',j.id,'owner',j.owner,'company',j.company,
      'manifest',j.manifest||jsonb_build_object('block_size',524288),'headVersion',j.version,'objectPath',j.object_path,
      'checkpointPrefix',j.checkpoint_prefix,'expires',j.lease_until),'head',atenva_snapshot.cache_head(p_company));
  end if;

  if p_action='finish' then
    if p_owner is null then return jsonb_build_object('status',400); end if;
    select * into j from atenva_snapshot.baseline_jobs where id=(p_payload->>'jobId')::bigint and company=p_company for update;
    if not found then return jsonb_build_object('status',404); end if;
    if j.state='retired' or j.owner<>p_owner or p_payload->>'version' is distinct from j.version::text
      or p_payload->>'sha256' is distinct from j.manifest->>'sha256' or p_payload->>'size' is distinct from j.manifest->>'size'
      or p_payload->>'objectPath' is distinct from j.object_path then return jsonb_build_object('status',409); end if;
    if j.state='completed' then return jsonb_build_object('state','ready','alreadyReady',true,'head',atenva_snapshot.cache_head(p_company)); end if;
    if j.state<>'active' or j.lease_until<=moment then return jsonb_build_object('status',409); end if;
    if b.version=j.version and (b.sha256 is distinct from j.manifest->>'sha256' or b.size is distinct from (j.manifest->>'size')::integer) then
      return jsonb_build_object('status',409);
    end if;
    if b.version is null or b.version<j.version then
      if b.source='legacy' then
        insert into atenva_snapshot.baseline_retired(company,object_path,source) values(p_company,b.object_path,'legacy') on conflict do nothing;
      end if;
      insert into atenva_snapshot.baselines(company,object_path,sha256,size,version,manifest,updated_at,source)
        values(p_company,j.object_path,j.manifest->>'sha256',(j.manifest->>'size')::integer,j.version,j.manifest,moment,'cache')
        on conflict(company) do update set object_path=excluded.object_path,sha256=excluded.sha256,size=excluded.size,
          version=excluded.version,manifest=excluded.manifest,updated_at=excluded.updated_at,source='cache'
        where atenva_snapshot.baselines.version is null or atenva_snapshot.baselines.version<excluded.version;
    end if;
    update atenva_snapshot.baseline_jobs set state='completed',finished_at=moment where id=j.id;
    return jsonb_build_object('state','ready','head',atenva_snapshot.cache_head(p_company));
  end if;

  if p_action='gc_claim' then
    maximum:=coalesce((p_payload->>'limit')::integer,8);if maximum not between 1 and 8 then return jsonb_build_object('status',400); end if;
    for item in select * from atenva_snapshot.baseline_jobs jobs where company=p_company
      and object_path is distinct from b.object_path
      and (state in ('retired','completed','expired') and coalesce(finished_at,lease_until)<moment-interval '2 hours'
        or state='active' and lease_until<moment-interval '2 hours')
      order by created_at,id for update skip locked limit maximum loop
      update atenva_snapshot.baseline_jobs set state='retired' where id=item.id;
      insert into atenva_snapshot.baseline_retired(company,object_path,checkpoint_prefix,job_id,source)
        values(p_company,item.object_path,item.checkpoint_prefix,item.id,'cache') on conflict do nothing;
      update atenva_snapshot.baseline_retired retired set gc_claimed_at=moment where retired.company=p_company and retired.job_id=item.id and retired.source='cache';
      result_jobs:=result_jobs||jsonb_build_array(jsonb_build_object('id',item.id,'objectPath',item.object_path,'checkpointPrefix',item.checkpoint_prefix));
    end loop;
    return jsonb_build_object('state','gc','jobs',result_jobs);
  end if;
  if jsonb_typeof(p_payload->'jobIds') is distinct from 'array' or jsonb_array_length(p_payload->'jobIds')>8 then return jsonb_build_object('status',400); end if;
  for item in select value::bigint as id from jsonb_array_elements_text(p_payload->'jobIds') loop
    delete from atenva_snapshot.baseline_retired retired where retired.company=p_company and retired.job_id=item.id and retired.source='cache' and retired.gc_claimed_at is not null
      and exists(select 1 from atenva_snapshot.baseline_jobs jobs where jobs.id=item.id and jobs.company=p_company and jobs.state='retired'
        and jobs.object_path is distinct from b.object_path);
    if found then delete from atenva_snapshot.baseline_jobs where company=p_company and id=item.id and state='retired' and object_path is distinct from b.object_path; end if;
  end loop;
  return jsonb_build_object('state','gc','completed',true);
exception when invalid_text_representation or numeric_value_out_of_range then
  return jsonb_build_object('status',400);
end;
$$;
revoke all on function public.atenva_snapshot_baseline_cache(text,text,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.atenva_snapshot_baseline_cache(text,text,text,uuid,jsonb) to service_role;

-- Only background cache preparation uses this one-block maintenance budget.
-- Foreground reads retain their separate eight-second functions.
create or replace function public.atenva_snapshot_baseline_block(p_company text,p_secret_hash text,p_hash text)
returns public."application/octet-stream"
language plpgsql security invoker set search_path='' set statement_timeout='60s' as $$
declare data bytea;
begin
  if p_company is null or p_company !~ '^[a-z0-9-]{2,80}$' or not exists(select 1 from public.app_sync_credentials
    where id=case when p_company='mais-tracao-production' then 'vercel-primary' else p_company end and secret_hash=p_secret_hash) then
    raise insufficient_privilege using message='invalid credential';
  end if;
  if p_hash is null or p_hash !~ '^[a-f0-9]{64}$' then raise exception 'invalid block hash'; end if;
  select b.data into data from atenva_snapshot.blocks b where b.company=p_company and b.hash=p_hash;
  if not found or octet_length(data) not between 1 and 524288 then raise no_data_found using message='missing block'; end if;
  return data;
end;
$$;
revoke all on function public.atenva_snapshot_baseline_block(text,text,text) from public,anon,authenticated;
grant execute on function public.atenva_snapshot_baseline_block(text,text,text) to service_role;

notify pgrst,'reload schema';
commit;
