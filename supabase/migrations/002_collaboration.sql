create extension if not exists pg_cron;
alter table public.people drop constraint people_access_check;
alter table public.people add constraint people_access_check check(access in ('Owner','Admin','Project Manager','Developer','Viewer','Editor'));
alter table public.cycles add column goal text not null default '' check(length(goal)<=500),add column phase text default 'Planned' not null check(phase in ('Planned','Active','Completed')),add column retro text default '' check(length(retro)<=2000),add column finished timestamptz;
alter table public.tasks drop constraint tasks_priority_check;
alter table public.tasks add constraint tasks_priority_check check(priority in ('Critical','High','Medium','Low')),add column created timestamptz default now(),add column updated timestamptz default now(),add column reporter uuid default auth.uid(),add column starts date,add column hours numeric check(hours between 0 and 10000),add constraint dates_valid check(due>=starts),add unique(team,id);
create or replace function internal.bump() returns trigger language plpgsql set search_path='' as $$begin new.updated=now();new.rev=old.rev+1;return new;end$$;
grant insert(starts,hours),update(starts,hours) on public.tasks to authenticated;
grant insert(goal,phase),update(name,goal,starts,ends,phase,retro) on public.cycles to authenticated;
grant update(name) on public.teams to authenticated;
create policy rename_team on public.teams for update to authenticated using(internal.my_role(id) in ('Owner','Admin'));
alter policy plan on public.cycles with check(internal.my_role(team) in ('Owner','Admin','Project Manager','Editor'));
create policy revise on public.cycles for update to authenticated using(internal.my_role(team) in ('Owner','Admin','Project Manager','Editor'));
alter policy write_tasks on public.tasks using(internal.my_role(team) in ('Owner','Admin','Developer','Project Manager','Editor')) with check(internal.my_role(team) in ('Owner','Admin','Developer','Project Manager','Editor'));
alter policy manage on public.people using(access!='Owner' and (internal.my_role(team)='Owner' or (internal.my_role(team)='Admin' and access!='Admin'))) with check(access!='Owner' and (internal.my_role(team)='Owner' or (internal.my_role(team)='Admin' and access!='Admin')));
alter policy remove on public.people using(access!='Owner' and (internal.my_role(team)='Owner' or (internal.my_role(team)='Admin' and access!='Admin')));
create function public.my_name(t uuid,label text) returns void language plpgsql security definer set search_path='' as $$
begin
if length(trim(label)) not between 1 and 60 then raise exception 'Name must be 1 to 60 characters';end if;
update public.people set name=trim(label) where uid=auth.uid() and team=t;
end$$;
create table public.comments(id uuid primary key default gen_random_uuid(),team uuid not null,task uuid not null,author uuid not null default auth.uid(),body text not null check(length(trim(body)) between 1 and 2000),at timestamptz not null default now(),foreign key(team,task) references public.tasks(team,id) on delete cascade);
create index thread on public.comments(team,task,at);
alter table public.comments enable row level security;
revoke all on public.comments from anon,authenticated;
grant select,insert(team,task,body) on public.comments to authenticated;
create policy read_thread on public.comments for select to authenticated using(internal.my_role(team) is not null);
create policy contribute on public.comments for insert to authenticated with check(internal.my_role(team) in ('Owner','Admin','Developer','Project Manager','Editor') and author=auth.uid());
alter publication supabase_realtime add table public.comments;
create table internal.invites(id uuid primary key default gen_random_uuid(),team uuid not null references public.teams on delete cascade,email text not null,access text not null check(access in ('Admin','Developer','Project Manager','Viewer')),expires timestamptz default now()+interval '7 days',accepted timestamptz,issuer uuid not null,created timestamptz default now());
create index invite_lookup on internal.invites(email,expires);
create table internal.prefs(team uuid primary key references public.teams on delete cascade,mail boolean default false,slack boolean default false);
insert into internal.prefs(team,slack) select team,true from internal.hooks;
create table internal.outbox(
id uuid primary key default gen_random_uuid(), team uuid references public.teams on delete cascade, channel text not null check(channel in ('email','slack')), kind text not null, recipient uuid, invitation uuid references internal.invites on delete cascade,
body text not null,created timestamptz default now(),attempts int default 0, next_at timestamptz default now(),sent_at timestamptz,req bigint, result int, status text default 'queued', dedupe text unique);
create index dispatch on internal.outbox(status,next_at);
create index deliveries on internal.outbox(team,created desc);
revoke all on schema internal from public,anon,authenticated;
revoke all on all tables in schema internal from public,anon,authenticated;
create function internal.configured() returns boolean language sql stable security definer set search_path='' as $$
select count(*)=2 from vault.decrypted_secrets where name in ('sprintlane_resend','sprintlane_from') and length(trim(decrypted_secret))>0
$$;
create function public.delivery_settings(t uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
if internal.my_role(t) is distinct from 'Owner' then raise exception 'Owner required';end if;
return jsonb_build_object('configured',internal.configured(),'webhook',exists(select from internal.hooks where team=t),'mail',coalesce((select mail from internal.prefs where team=t),false),'slack',coalesce((select slack from internal.prefs where team=t),false),'logs',(select coalesce(jsonb_agg(d),'[]'::jsonb) from (select id,created,channel,kind,status,result,attempts from internal.outbox where team=t order by created desc limit 30)d));
end$$;
create function public.preferences(t uuid,m boolean,s boolean) returns void language plpgsql security definer set search_path='' as $$
begin
if internal.my_role(t) is distinct from 'Owner' then raise exception 'Owner required';end if;
if m and not internal.configured() then raise exception 'Configure Resend in Vault first';end if;
if s and not exists(select from internal.hooks where team=t) then raise exception 'Connect Slack first';end if;
insert into internal.prefs values(t,m,s) on conflict(team) do update set mail=m,slack=s;
end$$;
create function public.test_delivery(t uuid,medium text) returns uuid language plpgsql security definer set search_path='' as $$
declare k uuid;
begin
if internal.my_role(t) is distinct from 'Owner' then raise exception 'Owner required';end if;
perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
if exists(select from internal.outbox where recipient=auth.uid() and channel=medium and kind='Test' and created>now()-interval '1 minute') then raise exception 'Wait a minute before testing again';end if;
if medium='email' and not internal.configured() then raise exception 'Resend sender and key required'; end if;
if medium='slack' and not exists(select from internal.hooks where team=t) then raise exception 'Connect Slack first';end if;
insert into internal.outbox(team,channel,kind,recipient,body) values(t,medium,'Test',auth.uid(),'SprintLane notification test. No action is required.') returning id into k;
return k;end$$;
create function public.invite(t uuid,address text,permission text) returns void language plpgsql security definer set search_path='' as $$
declare k uuid;
begin
if coalesce(internal.my_role(t),'') not in ('Owner','Admin') or (permission='Admin' and internal.my_role(t)!='Owner') then raise exception 'Insufficient permissions'; end if;
address=lower(trim(address));
if address !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+[.][^[:space:]@<>]+$' or length(address)>254 then raise exception 'Invalid address'; end if;
perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
if (select count(*) from internal.invites where issuer=auth.uid() and created>now()-interval '1 hour')>=5 then raise exception 'Hourly invitation limit reached';end if;
if exists(select from internal.invites where team=t and email=address and accepted is null and expires>now()) then raise exception 'An invitation is already pending';end if;
insert into internal.invites(team,email,access,issuer) values(t,address,permission,auth.uid()) returning id into k;
if (select mail from internal.prefs where team=t) and internal.configured() then
insert into internal.outbox(team,channel,kind,invitation,body) values(t,'email','Invitation',k,'You have a workspace invitation. Sign in with this email at https://sprintlane-elango.vercel.app and open Workspaces within seven days. Ignore this message if unexpected.');
end if;end$$;
create function public.pending() returns table(id uuid,name text,access text) language sql stable security definer set search_path='' as $$
select i.id,t.name,i.access from internal.invites i join public.teams t on t.id=i.team join auth.users u on u.id=auth.uid() and lower(u.email)=i.email and u.email_confirmed_at is not null join public.people p on p.uid=i.issuer and p.team=t.id and (p.access='Owner' or (p.access='Admin' and i.access!='Admin')) where i.accepted is null and i.expires>now()
$$;
create function public.accept_invite(k uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare i internal.invites;
begin
update internal.invites set accepted=now() where id=k and accepted is null and id in (select id from public.pending()) returning * into i;
if not found then raise exception 'Invitation unavailable';end if;
insert into public.people values(i.team,auth.uid(),split_part(i.email,'@',1),i.access) on conflict do nothing;
return i.team;end$$;
revoke execute on function public.my_name(uuid,text),public.delivery_settings(uuid),public.preferences(uuid,boolean,boolean),public.test_delivery(uuid,text),public.invite(uuid,text,text),public.pending(),public.accept_invite(uuid) from public,anon;
grant execute on function public.my_name(uuid,text),public.delivery_settings(uuid),public.preferences(uuid,boolean,boolean),public.test_delivery(uuid,text),public.invite(uuid,text,text),public.pending(),public.accept_invite(uuid) to authenticated;
