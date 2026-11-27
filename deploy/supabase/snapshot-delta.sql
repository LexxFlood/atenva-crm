begin;

create schema if not exists atenva_snapshot;
revoke all on schema atenva_snapshot from public, anon, authenticated;
grant usage on schema atenva_snapshot to service_role;

create table if not exists atenva_snapshot.heads (
  company text primary key,
  version bigint not null default 0,
  manifest jsonb,
  lease uuid,
  lease_until timestamptz
);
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
    select jsonb_build_object('path',b.object_path,'size',b.size,'sha256',b.sha256)
    into candidate from atenva_snapshot.baselines b where b.company=p_company;
    return coalesce(candidate,jsonb_build_object('status',404));
  end if;

  if p_action = 'head' then
    select * into current_head from atenva_snapshot.heads where company=p_company;
    if not found or current_head.manifest is null then return jsonb_build_object('status',404); end if;
    if p_lease is not null and (current_head.lease is distinct from p_lease or current_head.lease_until <= clock_timestamp()) then
      return jsonb_build_object('status',409);
    end if;
    select jsonb_build_object('sha256',b.sha256,'size',b.size) into candidate
    from atenva_snapshot.baselines b where b.company=p_company;
    return current_head.manifest || jsonb_build_object('version',current_head.version,'baseline',candidate);
  end if;

  if p_action = 'acquire' then
    insert into atenva_snapshot.heads(company) values(p_company) on conflict do nothing;
  end if;
  select * into current_head from atenva_snapshot.heads where company=p_company for update;
  if not found then return jsonb_build_object('status',404); end if;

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
    select jsonb_build_object('sha256',b.sha256,'size',b.size) into candidate
    from atenva_snapshot.baselines b where b.company=p_company;
    return jsonb_build_object('lease',p_lease,'version',current_head.version,'lease_until',current_head.lease_until,
      'head',case when current_head.manifest is null then null else current_head.manifest || jsonb_build_object('version',current_head.version,'baseline',candidate) end);
  end if;

  if p_lease is null or current_head.lease is distinct from p_lease or current_head.lease_until <= clock_timestamp() then
    return jsonb_build_object('status',409);
  end if;
  if p_action = 'release' then
    update atenva_snapshot.heads set lease=null,lease_until=null where company=p_company;
    return jsonb_build_object('released',true);
  end if;

  if p_action not in ('stage','commit') then raise exception 'invalid action'; end if;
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
  base_version := (p_payload->>'base')::bigint;
  if base_version = current_head.version - 1 and current_head.manifest = candidate then
    return jsonb_build_object('version',current_head.version);
  end if;
  if base_version is distinct from current_head.version then return jsonb_build_object('status',409); end if;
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
  -- Collect a small batch per commit to avoid blocking the foreground write lease.
  delete from atenva_snapshot.blocks b
  where b.company=p_company and b.hash in (
    select expired.hash
    from atenva_snapshot.blocks expired
    where expired.company=p_company
      and expired.collectible_after < statement_timestamp()
      and not (hashes ? expired.hash)
    order by expired.collectible_after, expired.hash
    limit 8
  );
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

notify pgrst,'reload schema';
commit;
