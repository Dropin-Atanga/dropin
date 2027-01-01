-- Dropin emails. Run after dropin.sql. Then deploy send_mail, set its secret RESEND_API_KEY, and choose public.dl_auth_mail as the Send Email hook.
create table if not exists public.dl_mail_out(
  id bigint generated always as identity primary key,
  user_id uuid references auth.users on delete cascade,
  email text not null,
  kind text not null,
  data jsonb not null default '{}',
  once text unique,
  at timestamptz not null default now(),
  tries int not null default 0,
  taken_at timestamptz,
  sent_at timestamptz,
  error text
);
create index if not exists dl_mail_out_wait on public.dl_mail_out(id) where sent_at is null;
alter table public.dl_mail_out enable row level security; revoke all on public.dl_mail_out from anon,authenticated;

create or replace function dl_private.mail_go() returns void language plpgsql security definer set search_path to '' as $f$
begin
  perform net.http_post(url:=(select decrypted_secret from vault.decrypted_secrets where name='project_url')||'/functions/v1/send_mail',headers:=jsonb_build_object('Content-Type','application/json','x-notify-key',(select decrypted_secret from vault.decrypted_secrets where name='notify_key')),body:='{}'::jsonb,timeout_milliseconds:=30000);
end $f$;
-- one email to one account. "once" stops the same email from going twice
create or replace function dl_private.mail(u uuid,k text,d jsonb,o text default null) returns void language plpgsql security definer set search_path to '' as $f$
declare e text; nm text;
begin
  if current_setting('dl.quiet',true)='1' or u is null then return; end if;
  select x.email,coalesce(nullif(btrim(a.name),''),x.raw_user_meta_data->>'full_name',x.raw_user_meta_data->>'name','') into e,nm from auth.users x left join public.dl_accounts a on a.user_id=x.id where x.id=u;
  if coalesce(e,'')='' then return; end if;
  insert into public.dl_mail_out(user_id,email,kind,data,once) values(u,e,k,jsonb_build_object('name',split_part(btrim(nm),' ',1))||d,o) on conflict(once) do nothing;
  if found then perform dl_private.mail_go(); end if;
end $f$;
create or replace function dl_private.mail_time(t timestamptz) returns text language sql immutable set search_path to '' as $f$ select to_char(t at time zone 'Africa/Accra','FMDD FMMonth YYYY, HH24:MI') $f$;

create or replace function dl_private.mail_account() returns trigger language plpgsql security definer set search_path to '' as $f$
begin
  if 'customer'=any(new.roles) and (tg_op='INSERT' or not 'customer'=any(old.roles)) then perform dl_private.mail(new.user_id,'welcome','{}','hi:'||new.user_id); end if;
  if 'rider'=any(new.roles) and (tg_op='INSERT' or not 'rider'=any(old.roles)) then perform dl_private.mail(new.user_id,'welcome_rider','{}','hir:'||new.user_id); end if;
  if tg_op='UPDATE' and new.rider_state='ok' and old.rider_state='pending' then perform dl_private.mail(new.user_id,'approved',jsonb_build_object('rides',new.ride_state is not distinct from 'ok')); end if;
  return null;
exception when others then raise warning 'dropin mail: %',sqlerrm; return null; end $f$;
drop trigger if exists dl_accounts_mail on public.dl_accounts;
create trigger dl_accounts_mail after insert or update of roles,rider_state on public.dl_accounts for each row execute function dl_private.mail_account();

create or replace function dl_private.mail_docs() returns trigger language plpgsql security definer set search_path to '' as $f$
begin
  if new.state='fix' and (old.state<>'fix' or old.note is distinct from new.note) then perform dl_private.mail(new.user_id,'docs',jsonb_build_object('note',new.note)); end if; return null;
exception when others then raise warning 'dropin mail: %',sqlerrm; return null; end $f$;
drop trigger if exists dl_driver_docs_mail on public.dl_driver_docs;
create trigger dl_driver_docs_mail after update on public.dl_driver_docs for each row execute function dl_private.mail_docs();

create or replace function dl_private.mail_msg() returns trigger language plpgsql security definer set search_path to '' as $f$
declare s public.dl_stops; r public.dl_runs; d jsonb; e text;
begin
  select * into s from public.dl_stops where id=new.stop_id; if s.sender is null then return null; end if;
  d:=jsonb_build_object('track',s.track_token,'from',s.from_place,'to',s.place,'at',dl_private.mail_time(new.at));
  if new.who='rider' and (new.body like 'Trip finished%' or new.body like 'Delivered.%' or new.body like 'Marked delivered without the code%') then
    select * into r from public.dl_runs where id=new.run_id; e:=case when s.pay_by='sender' then 'pickup' else 'door' end;
    if not s.paid ? e then e:=case when s.paid ? 'door' then 'door' else 'pickup' end; end if;
    perform dl_private.mail(s.sender,case when s.kind='ride' then 'trip' else 'package' end,d||jsonb_build_object('driver',r.rider_name,'vehicle',s.vehicle,'plate',(select plate from public.dl_accounts where user_id=r.rider),'km',s.km,'item',s.item,'code_ok',s.code_ok,'total',s.fee+case when s.kind='package' then s.wait_fee else 0 end,'how',s.paid->e->>'how'),'done:'||s.id);
  -- a link can be shared, so only the account holder's own report is answered
  elsif new.who='customer' and new.body like 'Customer reported a problem: %' and auth.uid()=s.sender then perform dl_private.mail(s.sender,'report',d||jsonb_build_object('at',dl_private.mail_time(s.created_at),'problem',dl_private.after_colon(new.body))); end if;
  return null;
exception when others then raise warning 'dropin mail: %',sqlerrm; return null; end $f$;
drop trigger if exists dl_msgs_mail on public.dl_msgs;
create trigger dl_msgs_mail after insert on public.dl_msgs for each row when (new.kind='event') execute function dl_private.mail_msg();

create or replace function dl_private.mail_password() returns trigger language plpgsql security definer set search_path to '' as $f$
begin
  perform dl_private.mail(new.id,'password',jsonb_build_object('day',to_char(now() at time zone 'Africa/Accra','FMDD FMMonth YYYY'),'time',to_char(now() at time zone 'Africa/Accra','HH24:MI'),'rider',exists(select 1 from public.dl_accounts where user_id=new.id and 'rider'=any(roles) and not 'customer'=any(roles)))); return null;
exception when others then raise warning 'dropin mail: %',sqlerrm; return null; end $f$;
drop trigger if exists dl_password_mail on auth.users;
create trigger dl_password_mail after update of encrypted_password on auth.users for each row when (old.encrypted_password is distinct from new.encrypted_password and coalesce(new.encrypted_password,'')<>'') execute function dl_private.mail_password();

-- Supabase hands its own emails (codes) to this instead of sending them
create or replace function public.dl_auth_mail(event jsonb) returns jsonb language plpgsql security definer set search_path to '' as $f$
declare t text:=event->'email_data'->>'email_action_type'; k text; u jsonb:=event->'user';
begin
  k:=case t when 'signup' then 'signup' when 'recovery' then 'recovery' when 'magiclink' then 'code' when 'reauthentication' then 'code' when 'email_change' then 'code' end;
  if k is null then return '{}'; end if;
  insert into public.dl_mail_out(user_id,email,kind,data) values(null,coalesce(nullif(u->>'new_email',''),u->>'email'),k,jsonb_build_object('code',event->'email_data'->>'token','name',split_part(btrim(coalesce(u->'user_metadata'->>'full_name',u->'user_metadata'->>'name','')),' ',1)));
  perform dl_private.mail_go(); return '{}';
end $f$;
revoke all on function public.dl_auth_mail(jsonb) from public,anon,authenticated; grant execute on function public.dl_auth_mail(jsonb) to supabase_auth_admin;

create or replace function public.dl_mail_take() returns jsonb language sql security definer set search_path to '' as $f$
  with q as(select id from public.dl_mail_out where sent_at is null and tries<5 and (taken_at is null or taken_at<now()-interval '3 minutes') and at>now()-case when data ? 'code' then interval '50 minutes' else interval '2 days' end order by (data ? 'code') desc,id limit 20 for update skip locked),
  t as(update public.dl_mail_out o set taken_at=now(),tries=tries+1 from q where o.id=q.id returning o.*)
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'to',email,'kind',kind,'data',data) order by (data ? 'code') desc,id),'[]') from t $f$;
-- a sent email keeps no code and no trip details here
create or replace function public.dl_mail_done(r jsonb) returns void language sql security definer set search_path to '' as $f$
  update public.dl_mail_out o set sent_at=case when x->>'why'='' then now() end,error=nullif(x->>'why',''),data=case when x->>'why'='' then '{}'::jsonb else o.data end from jsonb_array_elements(r) x where o.id=(x->>'id')::bigint $f$;
revoke all on function public.dl_mail_take() from public,anon,authenticated; revoke all on function public.dl_mail_done(jsonb) from public,anon,authenticated; grant execute on function public.dl_mail_take() to service_role; grant execute on function public.dl_mail_done(jsonb) to service_role;
create or replace function dl_private.mail_clock() returns void language plpgsql security definer set search_path to '' as $f$
begin
  delete from public.dl_mail_out where (data ? 'code' and at<now()-interval '1 hour') or at<now()-interval '60 days';
  if exists(select 1 from public.dl_mail_out where sent_at is null and tries<5 and (taken_at is null or taken_at<now()-interval '3 minutes') and at>now()-interval '2 days') then perform dl_private.mail_go(); end if;
end $f$;
revoke all on function dl_private.mail_go() from public,anon,authenticated; revoke all on function dl_private.mail(uuid,text,jsonb,text) from public,anon,authenticated; revoke all on function dl_private.mail_clock() from public,anon,authenticated; revoke all on function dl_private.mail_account() from public,anon,authenticated; revoke all on function dl_private.mail_docs() from public,anon,authenticated; revoke all on function dl_private.mail_msg() from public,anon,authenticated; revoke all on function dl_private.mail_password() from public,anon,authenticated;
select cron.schedule('dropin-mail','*/10 * * * *','select dl_private.mail_clock()');
