-- ratings, driver earnings, office live view and reports. Times are Ghana time.
create table if not exists public.dl_ratings(
  stop_id uuid not null references public.dl_stops(id) on delete cascade,
  by_ text not null check (by_ in('customer','rider')),
  who uuid references auth.users(id) on delete cascade,
  stars int not null check (stars between 1 and 5),
  tags text[] not null default '{}', note text not null default '',
  at timestamptz not null default now(), seen_at timestamptz,
  primary key(stop_id,by_));
alter table public.dl_ratings enable row level security;
revoke all on public.dl_ratings from anon,authenticated;
create index if not exists dl_ratings_who_idx on public.dl_ratings(who);
create index if not exists dl_stops_closed_idx on public.dl_stops(closed_at);
create index if not exists dl_stops_created_idx on public.dl_stops(created_at);
create index if not exists dl_runs_rider_idx on public.dl_runs(rider);

-- average, hidden until there are enough ratings that nobody can tell who gave what
create or replace function dl_private.stars(u uuid,least_ int default 3) returns jsonb language sql stable security definer set search_path to '' as $f$
  select case when count(*)>=greatest(least_,1) then jsonb_build_object('avg',round(avg(stars),1),'n',count(*)) end from public.dl_ratings where who=u $f$;

create or replace function dl_private.rate(s public.dl_stops,b text,u uuid,n int,t jsonb,w text) returns void language plpgsql security definer set search_path to '' as $f$
declare tg text[]; nm text;
begin
  if s.status<>'done' then raise exception 'You can rate a trip when it has finished.'; end if;
  if s.closed_at<now()-interval '7 days' then raise exception 'This trip is too old to rate.'; end if;
  if n is null or n not between 1 and 5 then raise exception 'Choose 1 to 5 stars.'; end if;
  select coalesce(array_agg(left(x,40)),'{}') into tg from (select jsonb_array_elements_text(case when jsonb_typeof(t)='array' then t else '[]'::jsonb end) x limit 6) q;
  insert into public.dl_ratings(stop_id,by_,who,stars,tags,note) values(s.id,b,u,n,tg,left(btrim(coalesce(w,'')),300)) on conflict do nothing;
  if not found then raise exception 'You have already rated this trip.'; end if;
  if n<=2 then select name into nm from public.dl_accounts where user_id=u;
    perform dl_private.push(dl_private.phones('office',null),'Low rating: '||n||' of 5',coalesce(nullif(nm,''),'Someone')||coalesce(', '||nullif(array_to_string(tg,', '),''),'')||'. Open Live to read it.','office/','low'||s.id||b,86400); end if;
end $f$;
create or replace function public.dl_rate(token text,stars int,tags jsonb default '[]',note text default '') returns jsonb language plpgsql security definer set search_path to '' as $f$
declare s public.dl_stops; u uuid;
begin
  select * into s from public.dl_stops where track_token=token and sender=auth.uid(); if not found then raise exception 'Sign in with the account that booked this trip.'; end if;
  select rider into u from public.dl_runs where id=s.run_id; perform dl_private.rate(s,'customer',u,stars,tags,note); return '{"ok":true}'; end $f$;
create or replace function public.dl_rider_rate(token text,stop uuid,stars int,tags jsonb default '[]',note text default '') returns jsonb language plpgsql security definer set search_path to '' as $f$
declare s public.dl_stops;
begin
  select x.* into s from public.dl_stops x join public.dl_runs r on r.id=x.run_id where x.id=stop and r.rider_token=token and length(token)>10; if not found then raise exception 'Trip not found.'; end if;
  perform dl_private.rate(s,'rider',s.sender,stars,tags,note); return '{"ok":true}'; end $f$;

-- first and last moment of a day, week (from Monday), month or year
create or replace function dl_private.span(k text,d date,out a timestamptz,out b timestamptz) language plpgsql stable set search_path to '' as $f$
begin
  if k is null or k not in('day','week','month','year') then raise exception 'Unknown period.'; end if;
  a:=date_trunc(k,coalesce(d,(now() at time zone 'Africa/Accra')::date)::timestamp) at time zone 'Africa/Accra'; b:=(date_trunc(k,coalesce(d,(now() at time zone 'Africa/Accra')::date)::timestamp)+('1 '||k)::interval) at time zone 'Africa/Accra'; end $f$;
-- what a finished trip brought in, and whether the fee came by cash or MoMo
create or replace function dl_private.income(s public.dl_stops) returns numeric language sql immutable set search_path to '' as $f$ select s.fee+case when s.kind='package' then s.wait_fee else 0 end $f$;
create or replace function dl_private.how(s public.dl_stops) returns text language sql immutable set search_path to '' as $f$ select coalesce(s.paid->(case when s.kind='package' and s.pay_by='sender' and s.vendor is null then 'pickup' else 'door' end)->>'how','cash') $f$;
create or replace function dl_private.bucket(k text,t timestamptz) returns text language sql stable set search_path to '' as $f$ select to_char(t at time zone 'Africa/Accra',case k when 'day' then 'HH24' when 'year' then 'YYYY-MM' else 'YYYY-MM-DD' end) $f$;

create or replace function public.dl_rider_earnings(span text default 'week',day date default null) returns jsonb language plpgsql stable security definer set search_path to '' as $f$
declare p record;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if; select * into p from dl_private.span(span,day);
  return (with t as (select s.*,dl_private.income(s) inc,dl_private.how(s) how from public.dl_stops s join public.dl_runs r on r.id=s.run_id where r.rider=auth.uid() and s.status='done' and s.closed_at>=p.a and s.closed_at<p.b)
    select jsonb_build_object('from',(p.a at time zone 'Africa/Accra')::date,'to',((p.b at time zone 'Africa/Accra')-interval '1 day')::date,'n',count(*),'sum',coalesce(sum(inc),0),'rides',count(*) filter(where kind='ride'),'packs',count(*) filter(where kind='package'),
      'cash',coalesce(sum(inc) filter(where how='cash'),0),'momo',coalesce(sum(inc) filter(where how='momo'),0),'wait',coalesce(sum(wait_fee),0),'items',coalesce(sum(cash),0),'km',coalesce(sum(km),0),
      'first',(select min(s.closed_at at time zone 'Africa/Accra')::date from public.dl_stops s join public.dl_runs r on r.id=s.run_id where r.rider=auth.uid() and s.status='done'),'stars',dl_private.stars(auth.uid(),1),
      'bars',(select coalesce(jsonb_agg(jsonb_build_object('k',k,'n',n,'sum',v) order by k),'[]') from (select dl_private.bucket(dl_rider_earnings.span,closed_at) k,count(*) n,sum(inc) v from t group by 1) q),
      'trips',case when dl_rider_earnings.span in('day','week') then (select coalesce(jsonb_agg(jsonb_build_object('at',closed_at,'kind',kind,'from',from_place,'to',place,'sum',inc,'how',how,'km',km,'wait',wait_fee) order by closed_at desc),'[]') from (select * from t order by closed_at desc limit 200) z) end) from t); end $f$;

-- everything the office watches right now
create or replace function public.dl_boss_live() returns jsonb language plpgsql stable security definer set search_path to '' as $f$
declare a timestamptz:=date_trunc('day',now() at time zone 'Africa/Accra') at time zone 'Africa/Accra'; y timestamptz:=a-interval '1 day'; yn timestamptz:=now()-interval '1 day';
begin perform dl_private.boss();
  return jsonb_build_object('now',now(),
    'today',(select jsonb_build_object('asked',(select count(*) from public.dl_stops where created_at>=a),'done',count(*) filter(where status='done'),'fees',coalesce(sum(dl_private.income(s)) filter(where status='done'),0),'lost',count(*) filter(where status in('cancelled','failed'))) from public.dl_stops s where closed_at>=a),
    'same_time',(select jsonb_build_object('asked',(select count(*) from public.dl_stops where created_at>=y and created_at<yn),'done',count(*) filter(where status='done'),'fees',coalesce(sum(dl_private.income(s)) filter(where status='done'),0)) from public.dl_stops s where closed_at>=y and closed_at<yn),
    'accept',(select round(extract(epoch from percentile_cont(0.5) within group(order by accepted_at-created_at))) from public.dl_stops where accepted_at>=a),
    'people',(select count(*) from public.dl_accounts where created_at>=a),'customers',(select count(*) from public.dl_accounts where 'customer'=any(roles)),
    'active',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'kind',s.kind,'status',s.status,'from',s.from_place,'to',s.place,'km',s.km,'fee',s.fee,'asked',s.created_at,'took',s.accepted_at,'at_pickup',s.at_pickup,'picked',s.picked_at,'arrived',s.arrived_at,'dispute',s.dispute,'rider',r.rider_name,'phone',r.rider_phone,'pos_at',r.pos_at,'eta',r.eta_s) order by s.created_at),'[]')
      from public.dl_stops s left join public.dl_runs r on r.id=s.run_id where s.status in('waiting','next','arrived') or (s.status='searching' and s.created_at>now()-dl_private.wait_for(s.kind))),
    'low',(select coalesce(jsonb_agg(x order by x->>'at' desc),'[]') from (select jsonb_build_object('stop',g.stop_id,'by',g.by_,'stars',g.stars,'tags',g.tags,'note',g.note,'at',g.at,'who',coalesce(nullif(c.name,''),'Deleted account'),'phone',c.phone) x from public.dl_ratings g left join public.dl_accounts c on c.user_id=g.who where g.stars<=2 and g.seen_at is null order by g.at desc limit 20) q),
    'feed',(select coalesce(jsonb_agg(jsonb_build_object('id',m.id,'stop',m.stop_id,'b',m.body,'at',m.at,'to',s.place,'kind',s.kind,'rider',r.rider_name) order by m.id desc),'[]') from (select * from public.dl_msgs where kind='event' and at>now()-interval '24 hours' order by id desc limit 25) m join public.dl_stops s on s.id=m.stop_id left join public.dl_runs r on r.id=m.run_id)); end $f$;
create or replace function public.dl_boss_rating(stop uuid,by_ text) returns jsonb language plpgsql security definer set search_path to '' as $f$
begin perform dl_private.boss(); update public.dl_ratings g set seen_at=now() where g.stop_id=dl_boss_rating.stop and g.by_=dl_boss_rating.by_; return '{"ok":true}'; end $f$;
-- one driver: ratings and the last 30 days
create or replace function public.dl_boss_driver(who uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $f$
begin perform dl_private.boss();
  return jsonb_build_object('stars',dl_private.stars(who,1),'split',(select coalesce(jsonb_object_agg(stars,n),'{}') from (select stars,count(*) n from public.dl_ratings g where g.who=dl_boss_driver.who group by 1) q),
    'month',(select jsonb_build_object('n',count(*) filter(where s.status='done'),'fees',coalesce(sum(dl_private.income(s)) filter(where s.status='done'),0),'km',coalesce(sum(s.km) filter(where s.status='done'),0),'failed',count(*) filter(where s.status='failed')) from public.dl_stops s join public.dl_runs r on r.id=s.run_id where r.rider=who and s.closed_at>now()-interval '30 days'),
    'gave_up',(select count(*) from public.dl_msgs m join public.dl_runs r on r.id=m.run_id where r.rider=dl_boss_driver.who and m.kind='event' and m.who='rider' and m.body like 'Rider gave up this%' and m.at>now()-interval '30 days'),
    'list',(select coalesce(jsonb_agg(jsonb_build_object('stop',stop_id,'stars',stars,'tags',tags,'note',note,'at',at) order by at desc),'[]') from (select * from public.dl_ratings g where g.who=dl_boss_driver.who order by at desc limit 30) q)); end $f$;

create or replace function dl_private.totals(a timestamptz,b timestamptz) returns jsonb language sql stable security definer set search_path to '' as $f$
  select jsonb_build_object('asked',(select count(*) from public.dl_stops where created_at>=a and created_at<b),'none',(select count(*) from public.dl_stops where created_at>=a and created_at<b and status='searching' and created_at<now()-dl_private.wait_for(kind)),
    'accept',(select round(extract(epoch from percentile_cont(0.5) within group(order by accepted_at-created_at))) from public.dl_stops where accepted_at>=a and accepted_at<b),
    'people',(select count(*) from public.dl_accounts where created_at>=a and created_at<b),'stars',(select round(avg(stars),1) from public.dl_ratings where by_='customer' and at>=a and at<b),'rated',(select count(*) from public.dl_ratings where by_='customer' and at>=a and at<b),
    'done',count(*) filter(where status='done'),'rides',count(*) filter(where status='done' and kind='ride'),'packs',count(*) filter(where status='done' and kind='package'),'cancelled',count(*) filter(where status='cancelled'),'failed',count(*) filter(where status='failed'),
    'fees',coalesce(sum(dl_private.income(s)) filter(where status='done'),0),'cash',coalesce(sum(dl_private.income(s)) filter(where status='done' and dl_private.how(s)='cash'),0),'momo',coalesce(sum(dl_private.income(s)) filter(where status='done' and dl_private.how(s)='momo'),0),'km',coalesce(sum(km) filter(where status='done'),0))
  from public.dl_stops s where closed_at>=a and closed_at<b $f$;
create or replace function public.dl_boss_report(span text default 'week',day date default null) returns jsonb language plpgsql stable security definer set search_path to '' as $f$
declare p record; q record; e timestamptz;
begin perform dl_private.boss(); select * into p from dl_private.span(span,day); select * into q from dl_private.span(span,((p.a at time zone 'Africa/Accra')-interval '1 day')::date);
  e:=case when p.b>now() then least(q.b,q.a+(now()-p.a)) else q.b end; -- an unfinished period is compared with the same part of the one before
  return jsonb_build_object('from',(p.a at time zone 'Africa/Accra')::date,'to',((p.b at time zone 'Africa/Accra')-interval '1 day')::date,'open',p.b>now(),'tot',dl_private.totals(p.a,p.b),'prev',dl_private.totals(q.a,e),
    'bars',(select coalesce(jsonb_agg(jsonb_build_object('k',k,'n',n,'sum',v) order by k),'[]') from (select dl_private.bucket(dl_boss_report.span,closed_at) k,count(*) n,sum(dl_private.income(s)) v from public.dl_stops s where status='done' and closed_at>=p.a and closed_at<p.b group by 1) z),
    'drivers',(select coalesce(jsonb_agg(x order by (x->>'fees')::numeric desc,x->>'name'),'[]') from (select jsonb_build_object('id',r.rider,'name',coalesce(max(nullif(c.name,'')),max(r.rider_name)),'n',count(*) filter(where s.status='done'),'fees',coalesce(sum(dl_private.income(s)) filter(where s.status='done'),0),'km',coalesce(sum(s.km) filter(where s.status='done'),0),'failed',count(*) filter(where s.status='failed'),'stars',dl_private.stars(r.rider,1)) x from public.dl_stops s join public.dl_runs r on r.id=s.run_id left join public.dl_accounts c on c.user_id=r.rider where s.closed_at>=p.a and s.closed_at<p.b and r.rider is not null and s.status in('done','failed') group by r.rider) z),
    'vendors',(select coalesce(jsonb_agg(jsonb_build_object('name',name,'n',n) order by n desc,name),'[]') from (select v.name,count(*) n from public.dl_stops s join public.dl_vendors v on v.id=s.vendor where s.status='done' and s.closed_at>=p.a and s.closed_at<p.b group by v.id,v.name order by 2 desc limit 10) z),
    'reasons',(select coalesce(jsonb_agg(jsonb_build_object('name',w,'n',n) order by n desc,w),'[]') from (select case when btrim(reason)='' then 'No reason given' else btrim(reason) end w,count(*) n from public.dl_stops where status in('cancelled','failed') and closed_at>=p.a and closed_at<p.b group by 1 order by 2 desc limit 8) z),
    'hours',(select coalesce(jsonb_agg(jsonb_build_object('k',k,'n',n) order by k),'[]') from (select dl_private.bucket('day',created_at) k,count(*) n from public.dl_stops where created_at>=p.a and created_at<p.b group by 1) z)); end $f$;
-- every trip of a period, for a spreadsheet
create or replace function public.dl_boss_rows(span text,day date) returns jsonb language plpgsql stable security definer set search_path to '' as $f$
declare p record;
begin perform dl_private.boss(); select * into p from dl_private.span(span,day);
  return (select coalesce(jsonb_agg(jsonb_build_array(to_char(s.created_at at time zone 'Africa/Accra','YYYY-MM-DD HH24:MI'),s.kind,dl_private.state(s),s.from_place,s.place,s.km,s.fee,case when s.kind='package' then s.wait_fee else 0 end,case when s.status='done' then dl_private.income(s) else 0 end,case when s.status='done' then dl_private.how(s) else '' end,coalesce(r.rider_name,''),s.vehicle,(select stars from public.dl_ratings where stop_id=s.id and by_='customer'),s.reason) order by s.created_at),'[]') from (select * from public.dl_stops where created_at>=p.a and created_at<p.b order by created_at limit 20000) s left join public.dl_runs r on r.id=s.run_id); end $f$;

do $do$
declare f text; x record; t text;
begin
  foreach f in array array['dl_private.stars(uuid,int)','dl_private.rate(public.dl_stops,text,uuid,int,jsonb,text)','dl_private.span(text,date)','dl_private.income(public.dl_stops)','dl_private.how(public.dl_stops)','dl_private.bucket(text,timestamptz)','dl_private.totals(timestamptz,timestamptz)'] loop execute 'revoke all on function '||f||' from public,anon,authenticated'; end loop;
  foreach f in array array['public.dl_rate(text,int,jsonb,text)','public.dl_rider_earnings(text,date)','public.dl_boss_live()','public.dl_boss_rating(uuid,text)','public.dl_boss_driver(uuid)','public.dl_boss_report(text,date)','public.dl_boss_rows(text,date)'] loop execute 'revoke all on function '||f||' from public,anon,authenticated'; execute 'grant execute on function '||f||' to authenticated,service_role'; end loop;
  revoke all on function public.dl_rider_rate(text,uuid,int,jsonb,text) from public,anon,authenticated; grant execute on function public.dl_rider_rate(text,uuid,int,jsonb,text) to anon,authenticated,service_role;
  for x in select * from (values
    ('public.dl_customer(text,bigint)'::regprocedure,$a$'mine',me,'kind',s.kind,$a$,$b$'mine',me,'rated',case when me then (select stars from public.dl_ratings where stop_id=s.id and by_='customer') end,'stars',dl_private.stars(r.rider),'kind',s.kind,$b$),
    ('public.dl_rider(text,bigint,jsonb)',$a$else array[]::text[] end order by accepted_at)$a$,$b$else array[]::text[] end||jsonb_build_object('rated',exists(select 1 from public.dl_ratings where stop_id=s.id and by_='rider'),'stars',dl_private.stars(s.sender)) order by accepted_at)$b$),
    ('public.dl_boss_load()',$a$'vehicle',a.vehicle,'online'$a$,$b$'stars',dl_private.stars(a.user_id,1),'vehicle',a.vehicle,'online'$b$)) q(f,a,b) loop
    t:=pg_get_functiondef(x.f); if strpos(t,x.b)>0 then continue; end if;
    if (length(t)-length(replace(t,x.a,'')))/length(x.a)<>1 then raise exception 'Not as expected: % %',x.f,x.a; end if; execute replace(t,x.a,x.b);
  end loop;
end $do$;
