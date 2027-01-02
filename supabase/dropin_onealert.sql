-- iPhones show every ring as another banner, so they get only the first alert of an order. Android rings again inside the same notification
do $do$ declare t text; a text:=$a$f.user_id=r.rider and f.page='rider' where r.online$a$; b text:=$b$f.user_id=r.rider and f.page='rider' and f.endpoint not like 'https://web.push.apple.com/%' where r.online$b$; begin
  t:=pg_get_functiondef('dl_private.push_ring()'::regprocedure); if strpos(t,b)>0 then return; end if;
  if (length(t)-length(replace(t,a,'')))/length(a)<>1 then raise exception 'push_ring is not as expected'; end if; execute replace(t,a,b); end $do$;
