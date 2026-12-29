-- Isolated checks use the real outbox functions. This transaction never sends messages.
begin;
do $$
declare tid uuid; n int;testid uuid;
begin
if internal.delivery_result('email',429,1)<>'retry' or internal.delivery_result('email',500,3)<>'failed' or internal.delivery_result('email',401,1)<>'failed' then raise exception 'email classification';end if;
if internal.delivery_result('slack',null,1)<>'unknown' or internal.delivery_result('slack',500,1)<>'unknown' or internal.delivery_result('slack',429,1)<>'retry' or internal.delivery_result('slack',429,3)<>'failed' or internal.delivery_result('slack',403,1)<>'failed' then raise exception 'slack classification';end if;
if internal.test_mode() and internal.allowed_recipient('not-authorized@example.invalid') then raise exception 'test mode allowed an unlisted recipient';end if;
if internal.provider_id('<html>error</html>') is not null then raise exception 'malformed provider response';end if;
insert into public.teams(name) values('Transport regression') returning id into tid;
insert into internal.prefs(team,slack) values(tid,true);
perform internal.enqueue(tid,'Task assigned','QA same change',null);
perform internal.enqueue(tid,'Task assigned','QA same change',null);
select count(*) into n from internal.outbox where team=tid;
if n<>1 then raise exception 'duplicate slack event';end if;
insert into public.projects(team,name) values(tid,'Sample');
if not exists(select from internal.outbox where team=tid and kind='Project activity') then raise exception 'project trigger';end if;
insert into internal.outbox(team,channel,kind,body,dedupe) values(tid,'email','Welcome','test','qa-'||tid) on conflict do nothing;
insert into internal.outbox(team,channel,kind,body,dedupe) values(tid,'email','Welcome','test','qa-'||tid) on conflict do nothing;
if (select count(*) from internal.outbox where team=tid and channel='email')<>1 then raise exception 'duplicate email';end if;
if exists(select from internal.outbox where team=tid and req is not null) then raise exception 'unexpected dispatch';end if;
end$$;
select 'passed' as notification_tests;
rollback;
begin;
do $$declare c text=encode(extensions.gen_random_bytes(32),'hex');begin
insert into internal.slack_checks(proof) values(extensions.digest(c,'sha256'));
if public.consume_slack_check(c) is null then raise exception 'proof not claimed';end if;
if public.consume_slack_check(c) is not null then raise exception 'replay';end if;
if public.consume_slack_check('invalid') is not null then raise exception 'untrusted request';end if;
end$$;
select 'passed' as replay_check;
rollback;
