-- Only server workers can read payloads. Visible logs omit addresses, bodies and headers.
create function internal.enqueue(t uuid,k text,msg text,u uuid,all_members boolean default false,keybase text default null) returns void language plpgsql security definer set search_path='' as $$
begin
if (select slack from internal.prefs where team=t) then
 insert into internal.outbox(team,channel,kind,body,dedupe) values(t,'slack',k,msg,keybase||'slack') on conflict do nothing;
end if;
if (select mail from internal.prefs where team=t) then
 insert into internal.outbox(team,channel,kind,body,recipient,dedupe)
 select t,'email',k,msg,p.uid,keybase||p.uid::text from public.people p where p.team=t and (all_members or p.uid=u) and p.uid is distinct from auth.uid() on conflict do nothing;
end if;end$$;
create or replace function internal.record_change() returns trigger language plpgsql security definer set search_path='' as $$
declare r public.tasks;msg text;k text;
begin
if tg_op='DELETE' then r=old;else r=new;end if;
k=case when tg_op='DELETE' then 'Task removed' when r.person is not null and (tg_op='INSERT' or old.person is distinct from new.person) then 'Task assigned' when tg_op='INSERT' then 'Task created' when old.stage<>new.stage then 'Status changed' else 'Task edited' end;
msg=k||' · SL-'||r.num||' · '||r.title||' ('||(array['To do','In progress','In review','Done'])[r.stage+1]||')';
insert into public.events(team,body) values(r.team,coalesce((select name from public.people where team=r.team and uid=auth.uid()),'System')||' · '||msg);
perform internal.enqueue(r.team,k,msg,r.person);
return null;end$$;
create function internal.collaboration() returns trigger language plpgsql security definer set search_path='' as $$
declare k text;msg text;u uuid;
begin
if tg_table_name='cycles' then
 k='Sprint '||lower(new.phase);
 if tg_op='UPDATE' and old.phase=new.phase then k='Sprint updated';end if;
 if new.phase='Completed' then new.finished=coalesce(new.finished,now());else new.finished=null;end if;
 msg=k||' · '||new.name;
else
 k='New comment';
 select person,k||' on SL-'||num into u,msg from public.tasks where team=new.team and id=new.task;
end if;
insert into public.events(team,body) values(new.team,msg);
perform internal.enqueue(new.team,k,msg,u,tg_table_name='cycles');
return new;end$$;
create trigger sprint_event before insert or update on public.cycles for each row execute function internal.collaboration();
create trigger comment_event after insert on public.comments for each row execute function internal.collaboration();
create function internal.welcome() returns trigger language plpgsql security definer set search_path='' as $$
begin
if new.email_confirmed_at is not null and internal.configured() then
 insert into internal.outbox(channel,kind,recipient,body,dedupe) values('email','Welcome',new.id,'Welcome to SprintLane. Create a workspace or accept an invitation at https://sprintlane-elango.vercel.app','welcome-'||new.id) on conflict do nothing;
end if;return new;end$$;
create trigger sprintlane_welcome after update of email_confirmed_at on auth.users for each row when(old.email_confirmed_at is null and new.email_confirmed_at is not null) execute function internal.welcome();
create function internal.remind() returns void language plpgsql security definer set search_path='' as $$
declare r public.tasks;
begin
for r in select * from public.tasks where due=current_date and stage<>3 loop
 perform internal.enqueue(r.team,'Due today','Due today · SL-'||r.num||' · '||r.title,r.person,false,r.id::text||current_date::text);
end loop;end$$;
create function internal.outcome(code int,tries int) returns text immutable language sql set search_path='' as $$
select case when code between 200 and 299 then 'accepted' when (code in (408,429) or code>=500 or code is null) and tries<3 then 'retry' else 'failed' end
$$;
create function internal.dispatch() returns void language plpgsql security definer set search_path='' as $$
declare j internal.outbox;token text;sender text;address text;endpoint text;request_id bigint;
begin
if not pg_try_advisory_xact_lock(hashtext('sprintlane-dispatch')) then return;end if;
update internal.outbox o set result=r.status_code,status=internal.outcome(r.status_code,o.attempts),next_at=now()+interval '1 minute'*power(2,o.attempts) from net._http_response r where o.status='sending' and r.id=o.req;
update internal.outbox set status=case when channel='slack' then 'unknown' else internal.outcome(null,attempts) end,next_at=now()+interval '5 minutes' where status='sending' and sent_at<now()-interval '10 minutes';
for j in select * from internal.outbox where status in ('queued','retry') and next_at<=now() order by created limit 25 for update skip locked loop
begin
 if j.kind not in ('Test','Welcome') and not exists(select from internal.prefs where team=j.team and case when j.channel='email' then mail else slack end) then
 update internal.outbox set status='disabled' where id=j.id;continue;end if;
 if j.channel='slack' then
 select h.endpoint into endpoint from internal.hooks h where h.team=j.team;
 if endpoint is null or endpoint !~ '^https://hooks[.]slack[.]com/services/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+$' then
 update internal.outbox set status='unconfigured' where id=j.id;continue;end if;
 request_id=net.http_post(url:=endpoint,body:=jsonb_build_object('text',translate(j.body,'<>&',''),'mrkdwn',false,'unfurl_links',false,'unfurl_media',false),timeout_milliseconds:=8000);
 else
 if j.invitation is not null then
 select i.email into address from internal.invites i where i.id=j.invitation and i.accepted is null and i.expires>now();
 else
 select email into address from auth.users where id=j.recipient and email_confirmed_at is not null and (j.team is null or exists(select from public.people where team=j.team and uid=j.recipient));
 end if;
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
revoke execute on all functions in schema internal from public,anon,authenticated;
grant execute on function internal.my_role(uuid) to authenticated;
revoke all on net.http_request_queue,net._http_response from public,anon,authenticated;
select cron.schedule('sprintlane-delivery','* * * * *','select internal.dispatch()');
select cron.schedule('sprintlane-due','30 3 * * *','select internal.remind()');
