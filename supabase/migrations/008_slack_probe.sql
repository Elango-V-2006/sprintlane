-- Operator-only smoke test before the first workspace exists. No message text or
-- destination can be supplied. A single-use proof authorizes exactly one attempt.
create table internal.slack_checks(
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 proof bytea not null unique,
 claimed_at timestamptz,
 request_id bigint
);
revoke all on internal.slack_checks from anon,authenticated,public;
create function internal.check_slack() returns bigint language plpgsql security definer set search_path='' as $$
declare challenge text=encode(extensions.gen_random_bytes(32),'hex'); ref uuid; req bigint;
begin
perform pg_advisory_xact_lock(hashtext('slack-probe'));
if exists(select from internal.slack_checks where created_at>now()-interval '2 minutes') then raise exception 'Check the previous result before retrying';end if;
insert into internal.slack_checks(proof) values(extensions.digest(challenge,'sha256')) returning id into ref;
req=net.http_post(url:='https://sprintlane-elango.vercel.app/api/integrations',headers:=jsonb_build_object('Origin','https://sprintlane-elango.vercel.app','Content-Type','application/json','X-Sprintlane-Check',challenge),body:='{}'::jsonb,timeout_milliseconds:=20000);
update internal.slack_checks set request_id=req where id=ref;
return req;end$$;
revoke execute on function internal.check_slack() from public,anon,authenticated;
create function public.consume_slack_check(challenge text) returns uuid language plpgsql security definer set search_path='' as $$
declare ref uuid;begin
if length(challenge)<>64 then return null;end if;
update internal.slack_checks set claimed_at=now() where proof=extensions.digest(challenge,'sha256') and claimed_at is null and created_at>now()-interval '90 seconds' returning id into ref;
return ref;end$$;
revoke execute on function public.consume_slack_check(text) from public,authenticated;
grant execute on function public.consume_slack_check(text) to anon;
