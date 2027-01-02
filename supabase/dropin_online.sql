-- a rider stays online until they tap Go offline, also with Dropin in the background or a new shift. Orders reach them through the phone's notifications
create or replace function dl_private.reach(u uuid,seen timestamptz) returns boolean language sql stable security definer set search_path to '' as $f$
  select coalesce(seen>now()-interval '2 minutes',false) or exists(select 1 from public.dl_push_for f where f.user_id=u and f.page='rider') $f$;
revoke all on function dl_private.reach(uuid,timestamptz) from public,anon,authenticated;
do $do$ declare x record; t text; begin
  for x in select * from (values
    ('dl_private.push_request()'::regprocedure,$a$ and r.pos_at>now()-interval '3 hours'$a$,$b$ and dl_private.reach(r.rider,r.pos_at)$b$),
    ('dl_private.push_ring()',$a$ and r.pos_at between now()-interval '3 hours' and now()-interval '9 seconds'$a$,$b$ and (r.pos_at is null or r.pos_at<now()-interval '9 seconds')$b$),
    ('public.dl_rider(text,bigint,jsonb)',$a$r.online and ok and r.pos_at>now()-interval '10 minutes' then$a$,$b$r.online and ok and r.lat is not null then$b$),
    ('public.dl_boss_load()',$a$coalesce(r.online and r.pos_at>now()-interval '5 minutes',false)$a$,$b$coalesce(r.online and (r.pos_at>now()-interval '5 minutes' or dl_private.reach(a.user_id,r.pos_at)),false)$b$),
    ('public.dl_rider_shift()',$a$vehicle,opened_at,started_at) values(auth.uid(),auth.uid(),dl_private.token(),a.name,a.phone,a.vehicle,now(),now()) returning * into r;$a$,$b$vehicle,opened_at,started_at,online,lat,lng,acc,pos_at) select auth.uid(),auth.uid(),dl_private.token(),a.name,a.phone,a.vehicle,now(),now(),coalesce(o.online,false),o.lat,o.lng,o.acc,o.pos_at from (select 1) one left join lateral(select * from public.dl_runs y where y.rider=auth.uid() order by y.created_at desc limit 1) o on true returning * into r;$b$)) q(f,a,b) loop
    t:=pg_get_functiondef(x.f); if strpos(t,x.b)>0 then continue; end if;
    if (length(t)-length(replace(t,x.a,'')))/length(x.a)<>1 then raise exception 'Not as expected: % %',x.f,x.a; end if; execute replace(t,x.a,x.b); end loop; end $do$;
-- free riders for the customer: with a place on the map when Dropin is open, and only counted (bg) when it is in the background but their phone can ring
create or replace function public.dl_nearby(kind text) returns jsonb language sql stable security definer set search_path to '' as $f$
  select coalesce(jsonb_agg(distinct case when r.pos_at>now()-interval '2 minutes' then jsonb_build_object('v',r.vehicle,'lat',round(r.lat::numeric,3),'lng',round(r.lng::numeric,3)) else jsonb_build_object('v',r.vehicle,'bg',left(md5(r.id::text),6)) end),'[]') from public.dl_runs r join public.dl_accounts a on a.user_id=r.rider
  where r.online and a.rider_state='ok' and r.pos_at>now()-interval '24 hours' and dl_private.reach(r.rider,r.pos_at) and dl_private.area(r.lat,r.lng) is not null and (dl_nearby.kind is distinct from 'ride' or a.ride_state='ok')
    and not exists(select 1 from public.dl_stops s join public.dl_runs y on y.id=s.run_id where y.rider=r.rider and s.status in('waiting','next','arrived')) $f$;
-- nobody is taken offline by us. Once a day, somebody who has not opened Dropin for 12 hours hears that they are still online
create or replace function dl_private.push_still() returns void language plpgsql security definer set search_path to '' as $f$
declare x record; begin
  if extract(hour from now() at time zone 'Africa/Accra') not between 7 and 20 then return; end if;
  for x in select r.rider from public.dl_runs r join public.dl_accounts a on a.user_id=r.rider where r.online and a.rider_state='ok' and r.pos_at<now()-interval '12 hours' loop
    if dl_private.push_once('still'||x.rider||current_date) then perform dl_private.push(dl_private.phones('rider',x.rider),'You are still online','Orders will ring on this phone. Tap to update where you are, or to go offline.','rider/','still',14400); end if; end loop;
exception when others then raise warning 'dropin still: %',sqlerrm; end $f$;
revoke all on function dl_private.push_still() from public,anon,authenticated;
do $m$ begin if exists(select 1 from pg_extension where extname='pg_cron') then perform cron.schedule('dropin-still','*/10 * * * *','select dl_private.push_still()'); end if; end $m$;
