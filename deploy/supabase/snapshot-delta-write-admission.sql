-- Fast write admission and bounded snapshot block collection.
-- Changes only the existing service-role RPC; no tables, heads or credentials are replaced.
begin;

alter table atenva_snapshot.heads add column if not exists gc_paused boolean not null default true;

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

notify pgrst, 'reload schema';
commit;
