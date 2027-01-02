-- order alerts: price first, then pickup, drop-off and distance on their own lines. No emojis. sw.js adds the picture from the first word after the price (okada, car, package)
create or replace function dl_private.order_title(s public.dl_stops) returns text language sql immutable set search_path to '' as $f$
  select 'GH₵'||trim_scale(s.fee)||case when s.kind='package' then ' package' when s.vehicle='car' then ' car ride' else ' okada ride' end||' for you' $f$;
create or replace function dl_private.order_text(s public.dl_stops) returns text language sql immutable set search_path to '' as $f$
  select 'Pickup: '||left(coalesce(nullif(s.from_place,''),'see the map'),48)||chr(10)||'Drop-off: '||left(coalesce(nullif(s.place,''),'see the map'),48)||chr(10)||trim_scale(s.km)||' km. Tap to accept.' $f$;
revoke all on function dl_private.order_title(public.dl_stops) from public,anon,authenticated; revoke all on function dl_private.order_text(public.dl_stops) from public,anon,authenticated;
do $do$ declare t text; o text; begin
  t:=pg_get_functiondef('dl_private.push_request()'::regprocedure);
  if strpos(t,'order_title')=0 then o:=t;
    t:=regexp_replace(t,'h:=[^;]*;','h:=dl_private.order_title(new);');
    t:=regexp_replace(t,$r$perform dl_private\.push\(e,h,.*?,'rider/'$r$,$r$perform dl_private.push(e,h,dl_private.order_text(new),'rider/'$r$);
    if strpos(t,'order_title(new)')=0 or strpos(t,'order_text(new)')=0 or strpos(t,'A customer is waiting')=0 or strpos(t,'dl_private.reach')=0 then raise exception 'push_request is not as expected'; end if; execute t; end if;
  t:=pg_get_functiondef('dl_private.push_ring()'::regprocedure);
  if strpos(t,'order_title')=0 then
    t:=regexp_replace(t,$r$declare x record;$r$,'declare x public.dl_stops;');
    t:=regexp_replace(t,$r$perform dl_private\.push\(eps,.*?,'rider/'$r$,$r$perform dl_private.push(eps,dl_private.order_title(x),dl_private.order_text(x),'rider/'$r$);
    if strpos(t,'order_title(x)')=0 or strpos(t,'x public.dl_stops')=0 or strpos(t,'web.push.apple.com')=0 then raise exception 'push_ring is not as expected'; end if; execute t; end if; end $do$;
