-- relay for in-app calls. Put 'turn_key_id' and 'turn_key_token' (Cloudflare > Realtime > TURN) in the vault and it starts working. Without them calls go phone to phone only
create table if not exists dl_private.ice(id boolean primary key default true check(id),servers jsonb not null,at timestamptz not null default now());
revoke all on dl_private.ice from public,anon,authenticated;
create or replace function public.dl_ice(token text) returns jsonb language plpgsql security definer set search_path to '' as $f$
declare k text; t text; j jsonb; r record; begin
  if length(coalesce(dl_ice.token,''))<20 or not (exists(select 1 from public.dl_runs x join public.dl_stops s on s.run_id=x.id where x.rider_token=dl_ice.token and s.status in('waiting','next','arrived')) or exists(select 1 from public.dl_stops s where s.track_token=dl_ice.token and s.status in('waiting','next','arrived'))) then return null; end if;
  select servers into j from dl_private.ice where at>now()-interval '6 hours'; if j is not null then return j; end if;
  select btrim(decrypted_secret) into k from vault.decrypted_secrets where name='turn_key_id'; select btrim(decrypted_secret) into t from vault.decrypted_secrets where name='turn_key_token';
  if k is null or t is null then return null; end if;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS','3000');
  select h.status,h.content into r from extensions.http(('POST','https://rtc.live.cloudflare.com/v1/turn/keys/'||k||'/credentials/generate-ice-servers',array[extensions.http_header('Authorization','Bearer '||t)],'application/json','{"ttl":86400}')::extensions.http_request) h;
  if r.status not in(200,201) then raise warning 'dropin relay: %',r.status; return null; end if;
  j:=r.content::jsonb->'iceServers'; if jsonb_typeof(j)<>'array' then return null; end if;
  insert into dl_private.ice(servers) values(j) on conflict(id) do update set servers=excluded.servers,at=now(); return j;
exception when others then raise warning 'dropin relay: %',sqlerrm; return null; end $f$;
revoke all on function public.dl_ice(text) from public; grant execute on function public.dl_ice(text) to anon,authenticated;
