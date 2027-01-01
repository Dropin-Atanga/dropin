-- places the office pins, so customers find them in the search
create table if not exists public.dl_places(
  id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 2 and 60), alt text not null default '' check(length(alt)<=120),
  kind text not null default 'Area' check(kind in('Area','Junction','Hostel','School','Church','Market','Station','Landmark')),
  lat float8 not null, lng float8 not null, at timestamptz not null default now(), by_ uuid default auth.uid());
alter table public.dl_places enable row level security; revoke all on public.dl_places from anon,authenticated;
create or replace function public.dl_places() returns jsonb language sql stable security definer set search_path to '' as $f$
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'alt',alt,'kind',kind,'lat',lat,'lng',lng) order by lower(name)),'[]') from public.dl_places $f$;
create or replace function public.dl_boss_place(act text,d jsonb) returns jsonb language plpgsql security definer set search_path to '' as $f$
declare i uuid:=(d->>'id')::uuid; n text:=btrim(regexp_replace(coalesce(d->>'name',''),'\s+',' ','g')); a text:=left(btrim(coalesce(d->>'alt','')),120); k text:=coalesce(d->>'kind','Area'); la float8:=(d->>'lat')::float8; lo float8:=(d->>'lng')::float8;
begin perform dl_private.boss();
  if act='remove' then delete from public.dl_places where id=i; return '{"ok":true}'; end if; if act<>'save' then raise exception 'Unknown action.'; end if;
  if length(n)<2 then raise exception 'Write the name.'; end if; if la is null or lo is null or dl_private.area(la,lo) is null then raise exception 'That spot is outside our area.'; end if;
  if exists(select 1 from public.dl_places p where p.id is distinct from i and lower(p.name)=lower(n) and dl_private.metres(p.lat,p.lng,la,lo)<3000) then raise exception 'This place is already added.'; end if;
  if i is null then insert into public.dl_places(name,alt,kind,lat,lng) values(left(n,60),a,k,la,lo) returning id into i;
  else update public.dl_places set name=left(n,60),alt=a,kind=k,lat=la,lng=lo where id=i; if not found then raise exception 'Place not found.'; end if; end if;
  return jsonb_build_object('id',i); end $f$;
revoke all on function public.dl_places() from public,anon,authenticated; grant execute on function public.dl_places() to anon,authenticated,service_role;
revoke all on function public.dl_boss_place(text,jsonb) from public,anon,authenticated; grant execute on function public.dl_boss_place(text,jsonb) to authenticated,service_role;
