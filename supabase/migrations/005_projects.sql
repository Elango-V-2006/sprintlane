create table public.projects(id uuid primary key default gen_random_uuid(),team uuid not null references public.teams on delete cascade,name text not null check(length(trim(name)) between 1 and 80),created timestamptz not null default now(),unique(team,id),unique(team,name));
alter table public.projects enable row level security;
revoke all on public.projects from anon,authenticated;
grant select,insert(team,name),update(name) on public.projects to authenticated;
create policy project_read on public.projects for select to authenticated using(internal.my_role(team) is not null);
create policy project_plan on public.projects for all to authenticated using(internal.my_role(team) in ('Owner','Admin','Project Manager','Editor')) with check(internal.my_role(team) in ('Owner','Admin','Project Manager','Editor'));
alter publication supabase_realtime add table public.projects;
alter table public.tasks add column project uuid,add column parent uuid,add column blocker uuid,add column cancelled boolean not null default false,add foreign key(team,project) references public.projects(team,id),add foreign key(team,parent) references public.tasks(team,id) on delete set null(parent),add foreign key(team,blocker) references public.tasks(team,id) on delete set null(blocker),add check(parent<>id and blocker<>id);
create index project_tasks on public.tasks(team,project);
create index task_children on public.tasks(team,parent);
create index task_blocks on public.tasks(team,blocker);
grant insert(project,parent,blocker,cancelled),update(project,parent,blocker,cancelled) on public.tasks to authenticated;
create function internal.check_links() returns trigger language plpgsql security definer set search_path='' as $$
begin
if new.parent is not null or new.blocker is not null then
perform pg_advisory_xact_lock(hashtext(new.team::text));
if exists(with recursive chain(id) as (
select unnest(array[new.parent,new.blocker])
union
select unnest(array[t.parent,t.blocker]) from public.tasks t join chain c on c.id=t.id where t.team=new.team
) select from chain where id=new.id) then raise exception 'A task cannot depend on itself'; end if;
if not new.cancelled and new.stage=3 and exists(select from public.tasks where team=new.team and id=new.blocker and stage<>3 and not cancelled) then raise exception 'Finish the blocking task first'; end if;
end if;return new;end$$;
create trigger enforce_links before insert or update of parent,blocker,stage,cancelled on public.tasks for each row execute function internal.check_links();
alter table public.events add column task uuid,add column actor uuid default auth.uid(),add column sprint uuid,add column done_delta int default 0;
create index task_log on public.events(team,task,at);
create or replace function internal.record_change() returns trigger language plpgsql security definer set search_path='' as $$
declare r public.tasks;msg text;k text;delta int;
begin
if tg_op='DELETE' then r=old;else r=new;end if;
delta=case when tg_op!='DELETE' and new.stage=3 and not new.cancelled then 1 else 0 end - case when tg_op!='INSERT' and old.stage=3 and not old.cancelled then 1 else 0 end;
k=case when tg_op='DELETE' then 'Task removed' when r.cancelled then 'Task cancelled' when r.person is not null and (tg_op='INSERT' or old.person is distinct from new.person) then 'Task assigned' when tg_op='INSERT' then 'Task created' when old.stage<>new.stage then 'Status changed' else 'Task edited' end;
msg=k||' · SL-'||r.num||' · '||r.title||' ('||case when r.cancelled then 'Cancelled' when r.cycle is null then 'Backlog' else (array['To do','In progress','In review','Completed'])[r.stage+1] end||')';
insert into public.events(team,body,task,sprint,done_delta) values(r.team,coalesce((select name from public.people where team=r.team and uid=auth.uid()),'System')||' · '||msg,r.id,r.cycle,delta);
perform internal.enqueue(r.team,k,msg,r.person);
return null;end$$;
create or replace function internal.remind() returns void language plpgsql security definer set search_path='' as $$
declare r public.tasks;
begin
for r in select * from public.tasks where due=current_date and stage<>3 and not cancelled loop
perform internal.enqueue(r.team,'Due today','Due today · SL-'||r.num||' · '||r.title,r.person,false,r.id::text||current_date::text);
end loop;end$$;
-- Private, tightly capped small images. Download only, never inline HTML.
create table internal.attachments(id uuid primary key default gen_random_uuid(),team uuid not null,task uuid not null,filename text not null,content bytea not null,at timestamptz not null default now(),foreign key(team,task) references public.tasks(team,id) on delete cascade);
create index attachments_task on internal.attachments(team,task);
create function public.files_for(t uuid,k uuid) returns table(id uuid,filename text,bytes int) language sql security definer stable set search_path='' as $$
select id,filename,octet_length(content) from internal.attachments where team=t and task=k and internal.my_role(t) is not null order by at
$$;
create function public.fetch_image(t uuid,k uuid) returns text language sql security definer stable set search_path='' as $$
select encode(content,'base64') from internal.attachments where team=t and id=k and internal.my_role(t) is not null
$$;
create function public.attach(t uuid,k uuid,label text,mime text,payload text) returns void language plpgsql security definer set search_path='' as $$
declare b bytea;
begin
if coalesce(internal.my_role(t),'') not in ('Owner','Admin','Project Manager','Developer','Editor') then raise exception 'Read only'; end if;
if length(payload)>1398104 or length(label)>100 or label !~ '^[a-zA-Z0-9_. -]+$' then raise exception 'Invalid name or size';end if;
b=decode(payload,'base64');
if octet_length(b) not between 16 and 1048576 or mime is null or not ((mime='image/png' and lower(label) like '%.png' and substring(b from 1 for 8)=decode('89504e470d0a1a0a','hex')) or (mime='image/jpeg' and lower(label) ~ '[.]jpe?g$' and substring(b from 1 for 3)=decode('ffd8ff','hex'))) then raise exception 'Use PNG or JPEG up to 1 MiB';end if;
perform pg_advisory_xact_lock(hashtext(t::text));
if (select count(*) from internal.attachments where team=t)>=100 or (select count(*) from internal.attachments where team=t and task=k)>=5 then raise exception 'Attachment limit reached';end if;
insert into internal.attachments(team,task,filename,content) values(t,k,label,b);
insert into public.events(team,task,body) values(t,k,'Image attached · '||label);
end$$;
revoke execute on function public.files_for(uuid,uuid),public.attach(uuid,uuid,text,text,text),public.fetch_image(uuid,uuid) from public,anon;
grant execute on function public.files_for(uuid,uuid),public.attach(uuid,uuid,text,text,text),public.fetch_image(uuid,uuid) to authenticated;
revoke execute on function internal.check_links() from public,anon,authenticated;
