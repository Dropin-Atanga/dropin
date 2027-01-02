-- order alerts read like an incoming call, the first one and every ring after it
do $do$ declare x record; t text; begin
  for x in select * from (values
    ('dl_private.push_request()'::regprocedure,$a$h:=case when new.kind='ride' then 'New ride: ' else 'New package: ' end||$a$,$b$h:='📞 Incoming '||case when new.kind='ride' then 'ride: ' else 'package: ' end||$b$),
    ('dl_private.push_request()',$a$||trim_scale(new.km)||' km.','rider/'$a$,$b$||trim_scale(new.km)||' km. Tap to answer.','rider/'$b$),
    ('dl_private.push_ring()',$a$'Incoming '||case$a$,$b$'📞 Incoming '||case$b$)) q(f,a,b) loop
    t:=pg_get_functiondef(x.f); if strpos(t,x.b)>0 then continue; end if;
    if (length(t)-length(replace(t,x.a,'')))/length(x.a)<>1 then raise exception 'Not as expected: % %',x.f,x.a; end if; execute replace(t,x.a,x.b); end loop; end $do$;
