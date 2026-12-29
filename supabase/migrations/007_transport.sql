-- Notification credentials are never returned by the public RPCs.
alter table internal.outbox add column provider_ref uuid, add column confirmed_at timestamptz,add column confirmed_by uuid;
create index delivery_pending on internal.outbox(req) where status='sending';
create function internal.test_mode() returns boolean language sql stable security definer set search_path='' as $$
select exists(select from vault.decrypted_secrets where name='sprintlane_from' and lower(trim(decrypted_secret)) like '%@resend.dev%')
$$;
create function internal.allowed_recipient(address text) returns boolean language sql stable security definer set search_path='' as $$
select address is not null and (not internal.test_mode() or exists(select from vault.decrypted_secrets where name='sprintlane_test_email' and lower(trim(decrypted_secret))=lower(trim(address)) and length(trim(address))>3))
$$;
create function internal.is_operator() returns boolean language sql stable security definer set search_path='' as $$
select exists(select from auth.users u join vault.decrypted_secrets v on lower(u.email)=lower(trim(v.decrypted_secret)) where v.name='sprintlane_test_email' and u.id=auth.uid() and u.email_confirmed_at is not null)
$$;
create function public.confirm_receipt(t uuid,k uuid) returns void language plpgsql security definer set search_path='' as $$
begin
if internal.my_role(t) is distinct from 'Owner' then raise exception 'Owner required';end if;
update internal.outbox set confirmed_at=now(),confirmed_by=auth.uid() where team=t and id=k and status='accepted' and confirmed_at is null and kind='Test' and recipient=auth.uid();
if not found then raise exception 'No matching unconfirmed test';end if;
end$$;
create function internal.project_activity() returns trigger language plpgsql security definer set search_path='' as $$
declare msg text;
begin
if tg_op='UPDATE' and old.name=new.name then return null;end if;
msg=case when tg_op='INSERT' then 'Project created' else 'Project renamed' end||' · '||new.name;
insert into public.events(team,body) values(new.team,msg);
perform internal.enqueue(new.team,'Project activity',msg,null,true);
return null;end$$;
create trigger project_notification after insert or update of name on public.projects for each row execute function internal.project_activity();
-- A retry must refer to the same logical delivery. Never retry ambiguous Slack writes.
create function internal.delivery_result(medium text,code int,tries int) returns text language sql immutable set search_path='' as $$
select case when medium='slack' and (code is null or code>=500 or code=408) then 'unknown' else internal.outcome(code,tries) end
$$;
create function internal.provider_id(payload text) returns uuid language plpgsql immutable set search_path='' as $$
begin return (payload::jsonb->>'id')::uuid;exception when others then return null;end$$;
create or replace function public.delivery_settings(t uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
if internal.my_role(t) is distinct from 'Owner' then raise exception 'Owner required';end if;
return jsonb_build_object('operator',internal.is_operator(),'sandbox',internal.test_mode(),'configured',internal.configured(),'webhook',exists(select from internal.hooks where team=t),'mail',coalesce((select mail from internal.prefs where team=t),false),'slack',coalesce((select slack from internal.prefs where team=t),false),'logs',(select coalesce(jsonb_agg(d),'[]'::jsonb) from (select id,created,channel,kind,status,result,attempts,confirmed_at,recipient=auth.uid() as own_test,provider_ref from internal.outbox where team=t order by created desc limit 30)d));
end$$;
create or replace function public.test_delivery(t uuid,medium text) returns uuid language plpgsql security definer set search_path='' as $$
declare k uuid;
begin
if internal.my_role(t) is distinct from 'Owner' then raise exception 'Owner required';end if;
if medium not in ('email','slack') or medium is null then raise exception 'Invalid channel';end if;
if medium='email' and internal.test_mode() and not internal.is_operator() then raise exception 'Only the configured Resend test account can receive this test';end if;
perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
if exists(select from internal.outbox where recipient=auth.uid() and channel=medium and kind='Test' and created>now()-interval '1 minute') then raise exception 'Wait a minute before testing again';end if;
if medium='email' and not internal.configured() then raise exception 'Resend sender and key required'; end if;
if medium='slack' and not exists(select from internal.hooks where team=t) then raise exception 'Connect Slack first';end if;
insert into internal.outbox(team,channel,kind,recipient,body) values(t,medium,'Test',auth.uid(),'SprintLane notification test. No action is required.') returning id into k;
return k;end$$;

-- Transaction-level deduplication covers repeated enqueue calls for a single change.
create function internal.outbox_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
if new.dedupe is null and new.kind not in ('Test','Invitation') then
new.dedupe='event-'||txid_current()||'-'||md5(concat_ws('|',new.team,new.channel,new.kind,new.recipient,new.body));
end if;
return new;end$$;
create trigger assign_delivery_identity before insert on internal.outbox for each row execute function internal.outbox_guard();
create or replace function internal.dispatch() returns void language plpgsql security definer set search_path='' as $$
declare j internal.outbox;token text;sender text;address text;endpoint text;request_id bigint;
begin
if not pg_try_advisory_xact_lock(hashtext('sprintlane-dispatch')) then return;end if;
update internal.outbox o set result=r.status_code,provider_ref=case when o.channel='email' and r.status_code between 200 and 299 then internal.provider_id(r.content) end,
status=case when o.channel='slack' and r.status_code between 200 and 299 and trim(coalesce(r.content,''))<>'ok' then 'unknown'
when o.channel='email' and r.status_code between 200 and 299 and internal.provider_id(r.content) is null then 'unknown'
else internal.delivery_result(o.channel,r.status_code,o.attempts) end,next_at=now()+interval '1 minute'*power(2,o.attempts) from net._http_response r where o.status='sending' and r.id=o.req;
update internal.outbox set status=case when channel='slack' then 'unknown' else internal.outcome(null,attempts) end,next_at=now()+interval '5 minutes' where status='sending' and sent_at<now()-interval '10 minutes';
for j in select * from internal.outbox where status in ('queued','retry') and next_at<=now() order by created limit 25 for update skip locked loop
begin
 if j.created<now()-interval '23 hours' then update internal.outbox set status='expired' where id=j.id;continue;end if;
 if j.kind not in ('Test','Welcome') and not exists(select from internal.prefs where team=j.team and case when j.channel='email' then mail else slack end) then
 update internal.outbox set status='disabled' where id=j.id;continue;end if;
 if j.channel='slack' then
 select h.endpoint into endpoint from internal.hooks h where h.team=j.team;
 if endpoint is null or endpoint !~ '^https://hooks[.]slack[.]com/services/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+$' then
 update internal.outbox set status='unconfigured' where id=j.id;continue;end if;
 request_id=net.http_post(url:=endpoint,body:=jsonb_build_object('text',translate(j.body,'<>&',''),'mrkdwn',false,'unfurl_links',false,'unfurl_media',false),timeout_milliseconds:=8000);
 else
 if j.invitation is not null then
 select i.email into address from internal.invites i join public.people p on p.uid=i.issuer and p.team=i.team and (p.access='Owner' or (p.access='Admin' and i.access<>'Admin')) where i.id=j.invitation and i.accepted is null and i.expires>now();
 else
 select email into address from auth.users where id=j.recipient and email_confirmed_at is not null and (j.team is null or exists(select from public.people where team=j.team and uid=j.recipient));
 end if;
 if address is not null and not internal.allowed_recipient(address) then update internal.outbox set status='restricted' where id=j.id;continue;end if;
 if address is null then update internal.outbox set status='cancelled' where id=j.id;continue;end if;
 select decrypted_secret into token from vault.decrypted_secrets where name='sprintlane_resend';
 select decrypted_secret into sender from vault.decrypted_secrets where name='sprintlane_from';
 if token is null or sender is null then update internal.outbox set status='unconfigured' where id=j.id;continue;end if;
 request_id=net.http_post(url:='https://api.resend.com/emails',headers:=jsonb_build_object('Authorization','Bearer '||token,'Content-Type','application/json','Idempotency-Key',j.id::text),body:=jsonb_build_object('from',sender,'to',jsonb_build_array(address),'subject','SprintLane · '||j.kind,'text',j.body),timeout_milliseconds:=8000);
 end if;
 update internal.outbox set status='sending',attempts=attempts+1,req=request_id,sent_at=now() where id=j.id;
exception when others then
 update internal.outbox set status='worker error',attempts=attempts+1 where id=j.id;
end;
end loop;end$$;

revoke execute on function public.confirm_receipt(uuid,uuid) from public,anon;
grant execute on function public.confirm_receipt(uuid,uuid) to authenticated;
revoke execute on function internal.test_mode(),internal.allowed_recipient(text),internal.is_operator(),internal.project_activity(),internal.delivery_result(text,int,int),internal.provider_id(text),internal.outbox_guard() from public,anon,authenticated;
