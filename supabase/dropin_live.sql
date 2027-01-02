-- the running trip stays in the phone's notifications and updates itself (Android and computers). iPhone shows every alert as a new one, so it only gets the main steps
create or replace function dl_private.push_live() returns void language plpgsql security definer set search_path to '' as $f$
declare x record; eps text[]; drv text; leg float8; gone_ float8; part int; m int; t text; b text; k text; n int;
begin
  for x in select s.*,r.rider_name,r.lat rlat,r.lng rlng,r.eta_s from public.dl_stops s join public.dl_runs r on r.id=s.run_id where s.status='next' and r.pos_at>now()-interval '3 minutes' and r.eta_s is not null loop
    select coalesce(array_agg(e),'{}') into eps from unnest(dl_private.phones_cust((select z from public.dl_stops z where z.id=x.id),true)) e where e not like 'https://web.push.apple.com/%' and not exists(select 1 from public.dl_push_once o where o.k='off'||x.id||md5(e));
    continue when cardinality(eps)=0;
    drv:=coalesce(nullif(split_part(btrim(x.rider_name),' ',1),''),case when x.kind='ride' then 'Your driver' else 'The rider' end); m:=greatest(1,round(x.eta_s/60.0)::int);
    continue when x.picked_at is null and x.at_pickup is not null;
    if x.picked_at is null then part:=1+case when m<=2 then 1 else 0 end; t:=drv||' is '||m||' min away'; b:='Coming to '||coalesce(nullif(x.from_place,''),'the pickup');
    else leg:=dl_private.metres(x.from_lat,x.from_lng,x.lat,x.lng); gone_:=greatest(0,1-dl_private.metres(x.rlat,x.rlng,x.lat,x.lng)/greatest(leg,1)); part:=3+least(4,floor(gone_*5)::int); t:=m||' min to '||coalesce(nullif(x.place,''),'the drop-off'); b:=case when x.kind='ride' then 'Your trip with '||drv else drv||' has the package' end; end if;
    if not dl_private.push_once('live'||x.id||'|'||part||'|'||m||'|'||(x.picked_at is not null)) then continue; end if;
    insert into public.dl_push_out(endpoint,msg,ttl,high) select distinct e,jsonb_build_object('t',left(t,80),'b',repeat('▰',part)||repeat('▱',8-part)||chr(10)||left(b,120),'u','./#t='||x.track_token,'g','s'||x.id,'s',true,'l',x.id),90,false from unnest(eps) e;
    n:=1; end loop;
  if n=1 then perform net.http_post(url:=(select decrypted_secret from vault.decrypted_secrets where name='project_url')||'/functions/v1/send_push',headers:=jsonb_build_object('Content-Type','application/json','x-notify-key',(select decrypted_secret from vault.decrypted_secrets where name='notify_key')),body:='{}'::jsonb); end if;
  -- two minutes away: every phone hears it once, iPhones too
  for x in select s.*,r.rider_name,r.eta_s from public.dl_stops s join public.dl_runs r on r.id=s.run_id where s.status='next' and r.pos_at>now()-interval '90 seconds' and r.eta_s between 30 and 150 and (s.picked_at is not null or s.at_pickup is null) loop
    if dl_private.push_once('near'||x.id||(x.picked_at is not null)) then
      drv:=coalesce(nullif(split_part(btrim(x.rider_name),' ',1),''),case when x.kind='ride' then 'Your driver' else 'The rider' end); m:=greatest(1,round(x.eta_s/60.0)::int);
      if x.picked_at is null then perform dl_private.push(dl_private.phones_cust((select z from public.dl_stops z where z.id=x.id),false),drv||' is '||m||' min away',case when x.kind='ride' then 'Get ready at ' else 'Have the package ready at ' end||coalesce(nullif(x.from_place,''),'the pickup')||'.','./#t='||x.track_token,'s'||x.id,180);
      elsif x.kind='package' then perform dl_private.push(dl_private.phones_cust((select z from public.dl_stops z where z.id=x.id),true),'Your package is '||m||' min away','Keep your phone and code close. '||drv||' is almost at '||coalesce(nullif(x.place,''),'the drop-off')||'.','./#t='||x.track_token,'s'||x.id,180); end if; end if; end loop;
exception when others then raise warning 'dropin live: %',sqlerrm; end $f$;
revoke all on function dl_private.push_live() from public,anon,authenticated;
-- somebody swiped the running trip away: leave that phone alone for the rest of this trip
create or replace function public.dl_live_off(e text,s uuid) returns jsonb language plpgsql security definer set search_path to '' as $f$
begin if exists(select 1 from public.dl_push_devs d where d.endpoint=e) and exists(select 1 from public.dl_stops z where z.id=s and z.status in('searching','next','waiting','arrived')) then perform dl_private.push_once('off'||s||md5(e)); end if; return '{"ok":true}'; end $f$;
revoke all on function public.dl_live_off(text,uuid) from public; grant execute on function public.dl_live_off(text,uuid) to anon,authenticated,service_role;
-- a new request rings the free riders like a call: every 6 seconds for 40 seconds, again after 2 and after 4 minutes. It stops when somebody accepts, when this rider skips it, and while the rider app is open (the app rings by itself)
create or replace function dl_private.push_ring() returns void language plpgsql security definer set search_path to '' as $f$
declare x record; eps text[]; begin
  for x in select s.* from public.dl_stops s, lateral(select extract(epoch from now()-s.created_at) a) g where s.status='searching' and s.created_at>now()-interval '5 minutes' and (g.a between 4 and 42 or g.a between 120 and 140 or g.a between 240 and 260) loop
    select coalesce(array_agg(distinct f.endpoint),'{}') into eps from public.dl_runs r join public.dl_accounts a on a.user_id=r.rider join public.dl_push_for f on f.user_id=r.rider and f.page='rider' where r.online and r.vehicle=x.vehicle and a.rider_state='ok' and (x.kind='package' or a.ride_state='ok') and r.rider is distinct from x.sender and r.pos_at between now()-interval '3 hours' and now()-interval '9 seconds'
      and coalesce(dl_private.metres(x.from_lat,x.from_lng,r.lat,r.lng),0)<12000 and not exists(select 1 from public.dl_stops z join public.dl_runs y on y.id=z.run_id where y.rider=r.rider and z.status in('waiting','next','arrived')) and not exists(select 1 from public.dl_push_once o where o.k='off'||x.id||md5(f.endpoint));
    if cardinality(eps)>0 then perform dl_private.push(eps,'Incoming '||case when x.kind='ride' then 'ride' else 'package' end||': GH₵'||trim_scale(x.fee),'From '||coalesce(nullif(x.from_place,''),'the pickup')||' to '||coalesce(nullif(x.place,''),'the drop-off')||', '||trim_scale(x.km)||' km. Tap to answer.','rider/','req'||x.id,12,true,true); end if; end loop;
exception when others then raise warning 'dropin ring: %',sqlerrm; end $f$;
revoke all on function dl_private.push_ring() from public,anon,authenticated;
do $m$ begin if exists(select 1 from pg_extension where extname='pg_cron') then perform cron.schedule('dropin-live','* * * * *','select dl_private.push_live()'); perform cron.schedule('dropin-ring','6 seconds','select dl_private.push_ring()'); perform cron.schedule('cron-log','17 * * * *','delete from cron.job_run_details where end_time<now()-make_interval(hours=>6)'); end if; end $m$;
