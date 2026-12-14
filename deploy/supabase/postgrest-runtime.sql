-- Separate PostgREST catalog loading from the runtime query budget. The
-- authenticator is the API infrastructure login; service_role executes the
-- Atenva RPCs. This changes no role privileges, passwords or API credentials.
begin;
-- Preserve any explicit API-role budget. Roles that inherited the previous
-- 8-second infrastructure default must keep that budget after the split.
do $roles$
declare
  target record;
begin
  for target in select rolname,rolconfig from pg_roles
    where rolname in ('anon','authenticated','service_role') loop
    if not exists(select 1 from unnest(coalesce(target.rolconfig,array[]::text[])) setting
      where setting like 'statement_timeout=%') then
      execute format('alter role %I set statement_timeout = %L',target.rolname,'8s');
    end if;
  end loop;
end;
$roles$;
alter role authenticator set statement_timeout = '120s';
-- PostgREST hoists these settings before the RPC statement, even if its
-- cached API-role settings are temporarily unavailable after a reload.
alter function public.atenva_snapshot_delta(text,text,uuid,jsonb) set statement_timeout = '8s';
alter function public.atenva_snapshot_delta_authorized(text,text,uuid,text) set statement_timeout = '8s';
alter function public.atenva_snapshot_delta_blocks(text,text,jsonb) set statement_timeout = '8s';
notify pgrst,'reload config';
notify pgrst,'reload schema';
commit;
