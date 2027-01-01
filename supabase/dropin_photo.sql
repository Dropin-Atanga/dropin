-- profile photos: one small square picture per person, seen only by that person
create table if not exists public.dl_my_photos(
  user_id uuid primary key references public.dl_accounts(user_id) on delete cascade,
  pic text not null default '',
  at timestamptz not null default now(),
  constraint dl_my_photos_pic check (pic='' or (length(pic)<=60000 and pic~'^data:image/jpeg;base64,[A-Za-z0-9+/=]+$')));
alter table public.dl_my_photos enable row level security;
revoke all on public.dl_my_photos from anon,authenticated;
-- without pic: returns the photo (null = never chosen). with pic: saves it ('' takes it away)
create or replace function public.dl_my_photo(pic text default null) returns text
language plpgsql security definer set search_path to '' as $function$
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if dl_my_photo.pic is null then return (select x.pic from public.dl_my_photos x where x.user_id=auth.uid()); end if;
  if dl_my_photo.pic<>'' and (length(dl_my_photo.pic)>60000 or dl_my_photo.pic!~'^data:image/jpeg;base64,[A-Za-z0-9+/=]+$') then raise exception 'That photo could not be saved. Choose another one.'; end if;
  if not exists(select 1 from public.dl_accounts where user_id=auth.uid()) then raise exception 'Finish your account first.'; end if;
  insert into public.dl_my_photos as x(user_id,pic) values(auth.uid(),dl_my_photo.pic) on conflict(user_id) do update set pic=excluded.pic,at=now();
  return dl_my_photo.pic;
end $function$;
revoke all on function public.dl_my_photo(text) from public,anon,authenticated;
grant execute on function public.dl_my_photo(text) to authenticated,service_role;
-- the driver of a running trip sees the customer's photo: on a ride until it ends, on a package until it is collected
create or replace function public.dl_rider_face(token text,stop uuid) returns text
language sql stable security definer set search_path to '' as $function$
  select nullif(p.pic,'') from public.dl_runs r join public.dl_stops s on s.run_id=r.id join public.dl_my_photos p on p.user_id=s.sender
  where length(token)>10 and r.rider_token=token and s.id=stop and s.status in('waiting','next','arrived') and (s.kind='ride' or s.picked_at is null) $function$;
revoke all on function public.dl_rider_face(text,uuid) from public,anon,authenticated;
grant execute on function public.dl_rider_face(text,uuid) to anon,authenticated,service_role;
