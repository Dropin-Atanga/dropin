-- vendors: shops the office adds, so customers can choose one as the pickup point
create table if not exists public.dl_vendors(
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 60),
  cat text not null check (length(cat) between 2 and 30),
  phone text not null check (phone~'^[0-9]{9,15}$'),
  place text not null check (length(place) between 2 and 80),
  hint text not null default '' check (length(hint)<=200),
  lat float8 not null, lng float8 not null,
  logo text not null, photo text not null,
  shown boolean not null default true,
  at timestamptz not null default now(), by_ uuid default auth.uid());
alter table public.dl_vendors add column if not exists gone boolean not null default false; -- removed, but past trips still point to it
alter table public.dl_vendors enable row level security;
revoke all on public.dl_vendors from anon,authenticated;
alter table public.dl_stops add column if not exists vendor uuid references public.dl_vendors(id) on delete set null;
create index if not exists dl_stops_vendor_idx on public.dl_stops(vendor);

-- what customers see; with an id, that one shop even when hidden (for a trip already running)
create or replace function public.dl_vendors(one uuid default null) returns jsonb language sql stable security definer set search_path to '' as $f$
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'cat',cat,'phone',phone,'place',place,'hint',hint,'lat',lat,'lng',lng,'logo',logo,'photo',photo) order by lower(name)),'[]') from public.dl_vendors where case when one is null then shown and not gone else id=one end $f$;
revoke all on function public.dl_vendors(uuid) from public,anon,authenticated; grant execute on function public.dl_vendors(uuid) to anon,authenticated,service_role;

create or replace function public.dl_boss_vendors() returns jsonb language plpgsql stable security definer set search_path to '' as $f$
begin perform dl_private.boss();
  return (select coalesce(jsonb_agg(to_jsonb(v)-'by_'-'gone'||jsonb_build_object('n',(select count(*) from public.dl_stops s where s.vendor=v.id and s.status='done')) order by lower(v.name)),'[]') from public.dl_vendors v where not gone); end $f$;
revoke all on function public.dl_boss_vendors() from public,anon,authenticated; grant execute on function public.dl_boss_vendors() to authenticated,service_role;

create or replace function public.dl_boss_vendor(act text,d jsonb) returns jsonb language plpgsql security definer set search_path to '' as $f$
declare i uuid:=(d->>'id')::uuid; n text:=btrim(regexp_replace(coalesce(d->>'name',''),'\s+',' ','g')); c text:=btrim(coalesce(d->>'cat','')); ph text:=regexp_replace(coalesce(d->>'phone',''),'\D','','g'); pl text:=btrim(coalesce(d->>'place','')); la float8:=(d->>'lat')::float8; lo float8:=(d->>'lng')::float8; k text; f text;
begin
  perform dl_private.boss();
  if act in('show','hide') then update public.dl_vendors set shown=(act='show') where id=i and not gone; if not found then raise exception 'Vendor not found.'; end if; return '{"ok":true}'; end if;
  if act='remove' then
    if exists(select 1 from public.dl_stops where vendor=i) then update public.dl_vendors set gone=true,shown=false where id=i; else delete from public.dl_vendors where id=i; end if; return '{"ok":true}'; end if;
  if act<>'save' then raise exception 'Unknown action.'; end if;
  if length(n)<2 then raise exception 'Add the shop name.'; end if; if length(c)<2 then raise exception 'Choose what they sell.'; end if;
  if length(ph) not between 9 and 15 then raise exception 'Check the shop''s phone number.'; end if; if length(pl)<2 then raise exception 'Add the area or landmark.'; end if;
  if la is null or lo is null or dl_private.area(la,lo) is null then raise exception 'The shop is outside our area.'; end if;
  foreach k in array array['logo','photo'] loop f:=d->>k;
    if f is null or f!~('^'||k||'-[0-9a-f-]{36}\.jpg$') or not exists(select 1 from storage.objects where bucket_id='vendors' and name=f) then raise exception '%',case k when 'logo' then 'Add the shop''s logo.' else 'Add a photo of the shop.' end; end if; end loop;
  if exists(select 1 from public.dl_vendors v where not v.gone and v.id is distinct from i and lower(v.name)=lower(n) and dl_private.metres(v.lat,v.lng,la,lo)<100) then raise exception 'This shop is already added here.'; end if;
  if i is null then insert into public.dl_vendors(name,cat,phone,place,hint,lat,lng,logo,photo) values(left(n,60),left(c,30),ph,left(pl,80),left(btrim(coalesce(d->>'hint','')),200),la,lo,d->>'logo',d->>'photo') returning id into i;
  else update public.dl_vendors set name=left(n,60),cat=left(c,30),phone=ph,place=left(pl,80),hint=left(btrim(coalesce(d->>'hint','')),200),lat=la,lng=lo,logo=d->>'logo',photo=d->>'photo' where id=i; if not found then raise exception 'Vendor not found.'; end if; end if;
  return jsonb_build_object('id',i);
end $f$;
revoke all on function public.dl_boss_vendor(text,jsonb) from public,anon,authenticated; grant execute on function public.dl_boss_vendor(text,jsonb) to authenticated,service_role;

-- shop pictures: everyone may look, only the office may add, and a picture in use cannot be removed
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('vendors','vendors',true,800000,array['image/jpeg']) on conflict(id) do nothing;
create or replace function public.dl_vendor_file(n text,op text) returns boolean language plpgsql stable security definer set search_path to '' as $f$
begin perform dl_private.boss();
  return case op when 'read' then true when 'add' then n~'^(logo|photo)-[0-9a-f-]{36}\.jpg$' when 'del' then not exists(select 1 from public.dl_vendors where n in(logo,photo)) else false end;
exception when others then return false; end $f$;
revoke all on function public.dl_vendor_file(text,text) from public,anon,authenticated; grant execute on function public.dl_vendor_file(text,text) to authenticated,service_role;
drop policy if exists "vendor pictures add" on storage.objects; drop policy if exists "vendor pictures open" on storage.objects; drop policy if exists "vendor pictures remove" on storage.objects;
create policy "vendor pictures add" on storage.objects for insert to authenticated with check (bucket_id='vendors' and public.dl_vendor_file(name,'add'));
create policy "vendor pictures open" on storage.objects for select to authenticated using (bucket_id='vendors' and public.dl_vendor_file(name,'read'));
create policy "vendor pictures remove" on storage.objects for delete to authenticated using (bucket_id='vendors' and public.dl_vendor_file(name,'del'));

-- at a shop nobody pays the rider, so everything is paid at the door, waiting time too
create or replace function dl_private.owed(s public.dl_stops,e text) returns numeric language sql immutable set search_path to '' as $f$
  select case when s.vendor is not null then case when e='pickup' then 0 else coalesce(s.cash,0)+s.wait_fee+case when s.fee_paid then 0 else s.fee end end
    when e='pickup' then case when s.pay_by='sender' then s.fee else 0 end+case when s.kind='package' then s.wait_fee else 0 end else coalesce(s.cash,0)+case when s.fee_paid then 0 else s.fee end end $f$;
-- at a shop the customer is not the person the rider meets
create or replace function public.dl_rider_face(token text,stop uuid) returns text language sql stable security definer set search_path to '' as $f$
  select nullif(p.pic,'') from public.dl_runs r join public.dl_stops s on s.run_id=r.id join public.dl_my_photos p on p.user_id=s.sender
  where length(token)>10 and r.rider_token=token and s.id=stop and s.status in('waiting','next','arrived') and (s.kind='ride' or (s.picked_at is null and s.vendor is null)) $f$;

-- small changes inside functions that exist already; stops if one of them is not as expected
do $do$
declare x record; t text;
begin
  for x in select * from (values
    ('public.dl_order(jsonb)'::regprocedure,$a$rp text; s public.dl_stops;$a$,$b$rp text; s public.dl_stops; v public.dl_vendors;$b$),
    ('public.dl_order(jsonb)',$a$  if p->>'kind'='ride' then
    if exists$a$,$b$  if p->>'vendor' is not null and p->>'kind' is distinct from 'ride' then
    select * into v from public.dl_vendors where id=(p->>'vendor')::uuid and shown and not gone; if not found then raise exception 'This shop is not available now. Choose another one.'; end if;
    a:=v.lat; b:=v.lng; p:=p||jsonb_build_object('pay_by','recipient','cash',null,'from',jsonb_build_object('lat',a,'lng',b,'place',v.name||', '||v.place),'from_note',concat_ws('. ',nullif(v.hint,''),nullif(btrim(coalesce(p->>'from_note','')),'')));
  end if;
  if p->>'kind'='ride' then
    if exists$b$),
    ('public.dl_order(jsonb)',$a$pay_how,kind,ref)$a$,$b$pay_how,kind,ref,vendor)$b$),
    ('public.dl_order(jsonb)',$a$(p->>'ref')::uuid) returning * into s;$a$,$b$(p->>'ref')::uuid,v.id) returning * into s;$b$),
    ('public.dl_customer(text,bigint)',$a$'stop',jsonb_build_object('id',s.id,$a$,$b$'stop',jsonb_build_object('id',s.id,'vendor',s.vendor,'self',me and s.vendor is not null and s.phone=s.from_phone,$b$),
    ('public.dl_rider_act(text,uuid,text,jsonb)',$a$||', paid by the sender' else$a$,$b$||case when s.vendor is null then ', paid by the sender' else ', paid at the door' end else$b$)
    ) q(f,a,b) loop
    t:=pg_get_functiondef(x.f);
    if strpos(t,x.b)>0 then continue; end if;
    if (length(t)-length(replace(t,x.a,'')))/length(x.a)<>1 then raise exception 'Not as expected: % %',x.f,x.a; end if;
    execute replace(t,x.a,x.b);
  end loop;
  -- phone alerts: the customer does not go out to meet the rider at a shop
  select p.oid into x from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='dl_private' and p.prosrc like '%is coming for your package%';
  t:=pg_get_functiondef(x.oid);
  if strpos(t,'s.vendor')=0 then
    if strpos(t,$a$    elsif b like 'Rider is at the pickup point%' then$a$)=0 or strpos(t,$a$    if b like '% accepted this %' then$a$)=0 then raise exception 'Alerts are not as expected'; end if;
    execute replace(t,$a$    if b like '% accepted this %' then$a$,$b$    if s.vendor is not null and b like '% accepted this %' then perform dl_private.push(sp,drv||' is going to the shop','Collecting from '||s.from_place||'. Tap to follow.',cu,tg,1800);
    elsif s.vendor is not null and b like 'Rider is at the pickup point%' then perform dl_private.push(sp,drv||' is at the shop','Collecting your package from '||s.from_place||'.',cu,tg,900);
    elsif b like '% accepted this %' then$b$);
  end if;
end $do$;
