-- the approved office email gets office access the first time it signs in with a confirmed email; only while there is no office person yet
create or replace function dl_private.first_staff() returns trigger language plpgsql security definer set search_path to '' as $f$
begin
  if lower(new.email)='dropin.app.gh@gmail.com' and new.email_confirmed_at is not null and not exists(select 1 from public.dl_staff) then insert into public.dl_staff(user_id) values(new.id) on conflict do nothing; end if; return null;
exception when others then raise warning 'dropin staff: %',sqlerrm; return null; end $f$;
revoke all on function dl_private.first_staff() from public,anon,authenticated;
drop trigger if exists dl_first_staff on auth.users;
create trigger dl_first_staff after insert or update of email_confirmed_at,last_sign_in_at on auth.users for each row execute function dl_private.first_staff();
