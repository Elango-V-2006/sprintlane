-- Per-day deltas preserve scope changes without leaking individual task titles.
create table internal.days(team uuid not null,sprint uuid not null,day date not null,remaining int not null,done int not null,primary key(team,sprint,day),foreign key(team,sprint) references public.cycles(team,id) on delete cascade);
insert into internal.days
select c.team,c.id,(now() at time zone 'UTC')::date,count(t.id) filter(where stage<>3),count(t.id) filter(where stage=3)
from public.cycles c left join public.tasks t on c.team=t.team and c.id=t.cycle and not t.cancelled group by c.team,c.id;
create function internal.day_delta() returns trigger language plpgsql security definer set search_path='' as $$
declare d date=(now() at time zone 'UTC')::date;
begin
if tg_op!='INSERT' and old.cycle is not null and not old.cancelled then
insert into internal.days values(old.team,old.cycle,d,-(old.stage<>3)::int,-(old.stage=3)::int)
on conflict(team,sprint,day) do update set remaining=internal.days.remaining+excluded.remaining,done=internal.days.done+excluded.done;end if;
if tg_op!='DELETE' and new.cycle is not null and not new.cancelled then
insert into internal.days values(new.team,new.cycle,d,(new.stage<>3)::int,(new.stage=3)::int)
on conflict(team,sprint,day) do update set remaining=internal.days.remaining+excluded.remaining,done=internal.days.done+excluded.done;end if;
return null;end$$;
create trigger track_scope after insert or delete or update of stage,cycle,cancelled on public.tasks for each row execute function internal.day_delta();
alter table public.cycles add column velocity int;
create function internal.finish() returns trigger language plpgsql security definer set search_path='' as $$
begin
if new.phase='Completed' and (tg_op='INSERT' or old.phase<>'Completed') then
select count(*) into new.velocity from public.tasks where team=new.team and cycle=new.id and stage=3 and not cancelled;
elsif new.phase!='Completed' then new.velocity=null;end if;
return new;end$$;
create trigger finish_snapshot before insert or update of phase on public.cycles for each row execute function internal.finish();
create function public.trends(t uuid,s uuid,span_days int) returns table(day date,remaining bigint,completed bigint,activity bigint) language sql stable security definer set search_path='' as $$
with calendar as (select (now() at time zone 'UTC')::date-i as d from generate_series(0,least(90,greatest(1,span_days))-1) i),
totals as (select day,sum(remaining) over(order by day) rem,sum(done) over(order by day) fin from internal.days where team=t and sprint=s)
select d,r.rem,r.fin,(select count(*) from public.events e where e.team=t and e.at>=d::timestamp at time zone 'UTC' and e.at<(d+1)::timestamp at time zone 'UTC')
from calendar left join lateral (select * from totals where day<=d order by day desc limit 1) r on true
where internal.my_role(t) is not null and exists(select from public.cycles where team=t and id=s)
order by d
$$;
revoke execute on function internal.day_delta(),internal.finish(),public.trends(uuid,uuid,int) from public,anon;
grant execute on function public.trends(uuid,uuid,int) to authenticated;
