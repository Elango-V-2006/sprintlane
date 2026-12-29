alter table public.people add column seen timestamptz;
create function public.heartbeat(t uuid) returns void language sql security definer set search_path='' as $$
 update public.people set seen=clock_timestamp() where uid=auth.uid() and team=t and (seen is null or seen<now()-interval '20 seconds')
$$;
revoke execute on function public.heartbeat(uuid) from public,anon;
grant execute on function public.heartbeat(uuid) to authenticated;
create function internal.disconnect() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update internal.prefs set slack=false where team=old.team;
 update internal.outbox set status='cancelled' where team=old.team and channel='slack' and status in ('queued','retry');
 return old;end$$;
create trigger disconnect after delete or update on internal.hooks for each row execute function internal.disconnect();
create index task_reminder on public.tasks(due) where stage<>3;
-- Scope event content to the team. Do not rely on client-provided actor IDs.
create function internal.audit() returns trigger language plpgsql security definer set search_path='' as $$
declare who text;
begin
if tg_op='UPDATE' and new.access=old.access and new.name=old.name then return null;end if;
who=case when tg_op='DELETE' then old.name else new.name end;
insert into public.events(team,body) values(coalesce(new.team,old.team),case tg_op when 'DELETE' then 'Member removed · '||who when 'INSERT' then 'Joined · '||who else 'Member updated · '||who||' · '||new.access end);
return null;end$$;
create trigger audit_member after insert or update of name,access or delete on public.people for each row execute function internal.audit();
revoke execute on function internal.audit(),internal.disconnect() from public,anon,authenticated;
