create schema if not exists internal;
create extension if not exists pg_net;
create table public.teams(id uuid primary key default gen_random_uuid(),name text not null check(length(trim(name)) between 1 and 70));
create table public.people(team uuid references public.teams on delete cascade,uid uuid references auth.users on delete cascade, name text not null,access text not null check(access in ('Owner','Editor','Viewer')),primary key(team,uid));
create index people_user on public.people(uid);
create table public.cycles(id uuid primary key default gen_random_uuid(),team uuid not null references public.teams,name text not null check(length(trim(name)) between 1 and 80),starts date not null,ends date not null check(ends>=starts),unique(team,id));
create table public.tasks(id uuid primary key default gen_random_uuid(),num bigint generated always as identity,team uuid not null references public.teams,cycle uuid,title text not null check(length(trim(title)) between 1 and 140),detail text default '' check(length(detail)<=4000),stage int not null check(stage between 0 and 3),priority text not null check(priority in ('High','Medium','Low')),tag text not null check(length(tag)<=24),due date,person uuid,rev int not null default 1,foreign key(team,cycle) references public.cycles(team,id),foreign key(team,person) references public.people(team,uid) on delete set null (person));
create index tasks_cycle on public.tasks(team,cycle);
create index tasks_person on public.tasks(team,person);
create table public.events(id bigint generated always as identity primary key,team uuid not null references public.teams,body text not null,at timestamptz default now());
create index events_recent on public.events(team,at desc);
create table internal.hooks(team uuid primary key references public.teams, endpoint text not null);
create function internal.my_role(t uuid) returns text language sql stable security definer set search_path='' as $$ select access from public.people where team=t and uid=auth.uid() $$;
do $$declare n text;begin
foreach n in array array['teams','people','cycles','tasks','events'] loop
execute format('alter table public.%I enable row level security',n);
execute format('revoke all on public.%I from anon,authenticated',n);
execute format('grant select on public.%I to authenticated',n);
execute format('create policy members on public.%I for select to authenticated using(internal.my_role(%I) is not null)',n,case when n='teams' then 'id' else 'team' end);
execute format('alter publication supabase_realtime add table public.%I',n);
end loop;end$$;
grant insert(team,name,starts,ends) on public.cycles to authenticated;
create policy plan on public.cycles for insert to authenticated with check(internal.my_role(team) in ('Owner','Editor'));
grant insert(team,cycle,title,detail,stage,priority,tag,due,person),update(cycle,title,detail,stage,priority,tag,due,person),delete on public.tasks to authenticated;
create policy write_tasks on public.tasks for all to authenticated using(internal.my_role(team) in ('Owner','Editor')) with check(internal.my_role(team) in ('Owner','Editor'));
grant update(access),delete on public.people to authenticated;
create policy manage on public.people for update to authenticated using(internal.my_role(team)='Owner' and access!='Owner') with check(access!='Owner');
create policy remove on public.people for delete to authenticated using(internal.my_role(team)='Owner' and access!='Owner');
create function public.new_team(label text) returns uuid language plpgsql security definer set search_path='' as $$
declare t uuid;begin
insert into public.teams(name) values(label) returning id into t;
insert into public.people values(t,auth.uid(),split_part(auth.jwt()->>'email','@',1),'Owner');
insert into public.cycles(team,name,starts,ends) values(t,'Sprint 01',current_date,current_date+13);
return t;end$$;
create function public.add_member(t uuid, email_address text, level_name text) returns void language plpgsql security definer set search_path='' as $$
begin
if internal.my_role(t) is distinct from 'Owner' or level_name not in ('Viewer','Editor') then raise exception 'Owner required';end if;
insert into public.people select t,id,split_part(email,'@',1),level_name from auth.users where lower(email)=lower(trim(email_address)) and email_confirmed_at is not null;
if not found then raise exception 'Ask this teammate to register and confirm their email first.';end if;
end$$;
create function public.set_hook(t uuid,url text) returns void language plpgsql security definer set search_path='' as $$
begin
if internal.my_role(t) is distinct from 'Owner' then raise exception 'Owner required';end if;
if url='' then delete from internal.hooks where team=t;
elsif url ~ '^https://hooks[.]slack[.]com/services/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+$' then
insert into internal.hooks values(t,url) on conflict(team) do update set endpoint=excluded.endpoint;
else raise exception 'Enter a Slack incoming webhook URL';end if;end$$;
revoke execute on function public.new_team(text),public.add_member(uuid,text,text),public.set_hook(uuid,text) from public,anon;
grant execute on function public.new_team(text),public.add_member(uuid,text,text),public.set_hook(uuid,text) to authenticated;
create function internal.bump() returns trigger language plpgsql set search_path='' as $$begin new.rev=old.rev+1;return new;end$$;
create trigger revision before update on public.tasks for each row execute function internal.bump();
create function internal.record_change() returns trigger language plpgsql security definer set search_path='' as $$
declare r public.tasks;msg text;dest text;recipient text;token text;sender text;
begin
if tg_op='DELETE' then r=old;else r=new;end if;
select coalesce(name,'Member') into msg from public.people where team=r.team and uid=auth.uid();
msg:=coalesce(msg,'System')||case tg_op when 'DELETE' then ' removed ' when 'INSERT' then ' created ' else ' updated ' end||'SL-'||r.num||' · '||r.title||' ('||(array['To do','In progress','In review','Done'])[r.stage+1]||')';
insert into public.events(team,body) values(r.team,msg);
select endpoint into dest from internal.hooks where team=r.team;
if dest is not null then perform net.http_post(url:=dest,body:=jsonb_build_object('text',translate(msg,'<>&',''),'unfurl_links',false,'unfurl_media',false));end if;
if r.person is not null and r.person<>auth.uid() then
select email into recipient from auth.users where id=r.person and email_confirmed_at is not null;
select decrypted_secret into token from vault.decrypted_secrets where name='sprintlane_resend';
select decrypted_secret into sender from vault.decrypted_secrets where name='sprintlane_from';
if token is not null and sender is not null and recipient is not null then
perform net.http_post(url:='https://api.resend.com/emails',headers:=jsonb_build_object('Authorization','Bearer '||token,'Content-Type','application/json'),body:=jsonb_build_object('from',sender,'to',jsonb_build_array(recipient),'subject','Sprintlane task update','text',msg));
end if;end if;return null;end$$;
create trigger activity after insert or update or delete on public.tasks for each row execute function internal.record_change();
