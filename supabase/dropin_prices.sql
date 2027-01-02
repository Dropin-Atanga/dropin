-- prices by kind, distance and how far the trip goes from the main road. The office can change them
alter table public.dl_settings add column if not exists prices jsonb not null default '{"package":{"base":15,"incl":1.5,"km":4},"bike":{"base":8,"incl":1,"km":2},"car":{"base":20,"incl":2,"km":4},"off1":2,"off2":4,"near":400,"far":1500}';
alter table public.dl_areas add column if not exists road jsonb;
update public.dl_areas set road='[[5.381982,-0.644754],[5.382402,-0.644894],[5.383221,-0.643203],[5.382879,-0.642415],[5.380825,-0.641443],[5.372095,-0.639021],[5.368055,-0.637505],[5.359093,-0.633158],[5.345896,-0.628578],[5.343137,-0.626852],[5.341004,-0.624096],[5.338819,-0.621847],[5.332295,-0.625813],[5.331553,-0.62586]]' where name='Winneba';
-- metres from a point to the main road of its area; 0 where no main road is set
create or replace function dl_private.off(la float8,lo float8) returns float8 language plpgsql stable set search_path to '' as $f$
declare r jsonb; i int; kx float8; ax float8; ay float8; bx float8; by_ float8; t float8; best float8; m float8; begin
  select a.road into r from public.dl_areas a where dl_private.metres(a.lat,a.lng,la,lo)<=a.km*1000 order by a.seq limit 1;
  if r is null then return 0; end if; kx:=111195*cos(radians(la));
  for i in 0..jsonb_array_length(r)-2 loop
    ax:=((r->i->>1)::float8-lo)*kx; ay:=((r->i->>0)::float8-la)*111195; bx:=((r->(i+1)->>1)::float8-lo)*kx; by_:=((r->(i+1)->>0)::float8-la)*111195;
    t:=case when ax=bx and ay=by_ then 0 else least(1,greatest(0,-(ax*(bx-ax)+ay*(by_-ay))/((bx-ax)^2+(by_-ay)^2))) end;
    m:=sqrt((ax+t*(bx-ax))^2+(ay+t*(by_-ay))^2); best:=least(coalesce(best,m),m); end loop;
  return best; end $f$;
create or replace function dl_private.price(kind text,vehicle text,km numeric,off float8) returns numeric language sql stable set search_path to '' as $f$
  select round((x->>'base')::numeric+greatest(0,round($3,1)-(x->>'incl')::numeric)*(x->>'km')::numeric)+case when $4>(p->>'far')::float8 then (p->>'off2')::numeric when $4>(p->>'near')::float8 then (p->>'off1')::numeric else 0 end
  from (select prices p,prices->(case when $2='car' then 'car' when $1='ride' then 'bike' else 'package' end) x from public.dl_settings) s $f$;
-- the farthest place of a trip from the main road, its stops included
create or replace function dl_private.trip_off(s public.dl_stops) returns float8 language sql stable set search_path to '' as $f$
  select greatest(dl_private.off(s.from_lat,s.from_lng),dl_private.off(s.lat,s.lng),coalesce((select max(dl_private.off((e->>'lat')::float8,(e->>'lng')::float8)) from jsonb_array_elements(s.via) e),0)) $f$;
revoke all on function dl_private.off(float8,float8) from public,anon,authenticated; revoke all on function dl_private.price(text,text,numeric,float8) from public,anon,authenticated; revoke all on function dl_private.trip_off(public.dl_stops) from public,anon,authenticated;
do $m$ declare f text; a text; b text; begin
  f:=pg_get_functiondef('public.dl_order(jsonb)'::regprocedure);
  if position('dl_private.price(' in f)=0 then
    a:='k,dl_private.fee(k),'; if position(a in f)=0 then raise exception 'dl_order changed'; end if; f:=replace(f,a,'k,fe,');
    a:='s public.dl_stops;'; if position(a in f)=0 then raise exception 'dl_order changed 2'; end if; f:=replace(f,a,'s public.dl_stops; fe numeric;');
    a:='  ph:=left(regexp_replace('; if position(a in f)=0 then raise exception 'dl_order changed 3'; end if;
    b:=$q$  fe:=dl_private.price(coalesce(p->>'kind',''),coalesce(p->>'vehicle',''),k,greatest(dl_private.off(a,b),dl_private.off(c,d)));
  if p->>'fee' is null then raise exception 'Our prices changed. Close Dropin fully, open it again and request once more.'; end if;
  if (p->>'fee')::numeric is distinct from fe then raise exception 'The price is now GH₵%. Check it and request again.',trim_scale(fe); end if;
$q$; f:=replace(f,a,b||a); execute f; end if;
  f:=pg_get_functiondef((select oid from pg_proc where proname='dl_customer_act' and pronamespace='public'::regnamespace));
  if position('dl_private.price(' in f)=0 then
    a:='f:=s.fee+dl_private.fee(k)-dl_private.fee(s.km);'; if position(a in f)=0 then raise exception 'dl_customer_act changed'; end if;
    execute replace(f,a,'f:=s.fee+dl_private.price(s.kind,s.vehicle,k,greatest(dl_private.trip_off(s),dl_private.off(la,lo)))-dl_private.price(s.kind,s.vehicle,s.km,dl_private.trip_off(s));'); end if;
  f:=pg_get_functiondef('public.dl_rules()'::regprocedure);
  if position('''prices''' in f)=0 then
    a:='jsonb_build_object(''name'',name,'; if position(a in f)=0 then raise exception 'dl_rules changed'; end if; f:=replace(f,a,'jsonb_build_object(''name'',name,''road'',road,');
    a:='select jsonb_build_object(''fee'','; if position(a in f)=0 then raise exception 'dl_rules changed 2'; end if; execute replace(f,a,'select jsonb_build_object(''prices'',(select prices from public.dl_settings),''fee'','); end if;
end $m$;
create or replace function public.dl_boss_prices(d jsonb) returns jsonb language plpgsql security definer set search_path to '' as $f$
declare k text; n jsonb; v numeric; o jsonb:='{}'; begin perform dl_private.boss();
  foreach k in array array['package','bike','car'] loop
    if d->k->>'base' is null or d->k->>'incl' is null or d->k->>'km' is null then raise exception 'Fill in every price.'; end if;
    n:=jsonb_build_object('base',round((d->k->>'base')::numeric,2),'incl',round((d->k->>'incl')::numeric,1),'km',round((d->k->>'km')::numeric,2));
    if (n->>'base')::numeric not between 1 and 500 or (n->>'incl')::numeric not between 0 and 20 or (n->>'km')::numeric not between 0 and 100 then raise exception 'One of the prices does not look right.'; end if; o:=o||jsonb_build_object(k,n); end loop;
  foreach k in array array['off1','off2'] loop v:=round((d->>k)::numeric); if v is null or v not between 0 and 100 then raise exception 'One of the prices does not look right.'; end if; o:=o||jsonb_build_object(k,v); end loop;
  if (o->>'off2')::numeric<(o->>'off1')::numeric then raise exception 'The far price must be at least the near one.'; end if;
  update public.dl_settings set prices=prices||o; return (select prices from public.dl_settings); end $f$;
revoke all on function public.dl_boss_prices(jsonb) from public,anon,authenticated; grant execute on function public.dl_boss_prices(jsonb) to authenticated,service_role;
