-- metaAcademy round 3: batch start and end, day-by-day pacing, and GitHub milestone checks.
-- Run after 20261214000001_init.sql and 20261214000002_seed_curriculum.sql
-- (Supabase > SQL Editor > New query > paste > Run).

-- ---------------------------------------------------------------------------
-- Dates: the course runs on India time, whatever time zone the database uses.
-- ---------------------------------------------------------------------------
create or replace function public.app_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

-- Length of each programme in days. Keep in step with DURATIONS in src/data.js.
create or replace function public.duration_days(d text) returns int
language sql immutable as $$
  select case d when 'd22' then 22 when 'm2' then 60 when 'm3' then 90 end
$$;

-- ---------------------------------------------------------------------------
-- Batch status: upcoming -> running -> ended. Admins start and end batches.
-- ---------------------------------------------------------------------------
alter table public.batches
  add column status text not null default 'upcoming' check (status in ('upcoming', 'running', 'ended')),
  add column started_at timestamptz,
  add column ended_at timestamptz,
  -- Last day of the programme: day 1 is start_date, so a 22-day batch ends 21 days later.
  add column end_date date generated always as (start_date + public.duration_days(duration) - 1) stored;

-- Batches made before this change: running if their start date has passed.
update public.batches
   set status = case when start_date <= public.app_today() then 'running' else 'upcoming' end,
       started_at = case when start_date <= public.app_today() then now() end;

-- Stamp when a batch starts or ends, whoever changes it.
create or replace function public.stamp_batch_status() returns trigger
language plpgsql as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'running' and old.status = 'upcoming' then new.started_at := now(); end if;
    if new.status = 'ended' then new.ended_at := now(); end if;
    if new.status = 'running' and old.status = 'ended' then new.ended_at := null; end if; -- reopened
    if new.status = 'upcoming' then new.started_at := null; new.ended_at := null; end if;
  end if;
  return new;
end $$;

create trigger batches_stamp_status
  before update of status on public.batches
  for each row execute function public.stamp_batch_status();

-- ---------------------------------------------------------------------------
-- Pacing: the same topics are spread evenly over the batch's length.
-- Topic number n (1-based, in position order) opens on day 1 + floor((n - 1) * days / topic count).
-- src/data.js schedule() uses the same rule.
-- ---------------------------------------------------------------------------
create or replace function public.topic_unlock_date(p_batch uuid, p_topic text) returns date
language sql stable security definer set search_path = public as $$
  select b.start_date + floor((t.rn - 1) * public.duration_days(b.duration)::numeric / t.n)::int
    from public.batches b,
         (select id, row_number() over (order by position) as rn, count(*) over () as n from public.topics) t
   where b.id = p_batch and t.id = p_topic
$$;

-- Learner access now also needs a running batch: nothing opens before the start, and it locks once the batch ends.
create or replace function public.has_access() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.enrolments e join public.batches b on b.id = e.batch_id
     where e.user_id = auth.uid() and e.access and b.status = 'running'
  )
$$;

-- A learner may mark a topic done only once it has opened for their batch.
create or replace function public.can_complete(p_topic text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_access()
     and coalesce(public.topic_unlock_date(public.my_batch_id(), p_topic) <= public.app_today(), false)
$$;

drop policy "learner completes" on public.completions;
create policy "learner completes" on public.completions for insert to authenticated
  with check (user_id = auth.uid() and public.can_complete(topic_id));

-- The public sign-up page shows only batches that have not ended.
create or replace function public.open_batches()
returns table (id uuid, name text, start_date date, duration text, seats int, taken int)
language sql stable security definer set search_path = public as $$
  select b.id, b.name, b.start_date, b.duration, b.seats,
         (select count(*)::int from public.enrolments e where e.batch_id = b.id) as taken
    from public.batches b
   where b.open_for_signup and b.status <> 'ended'
     and (select count(*) from public.enrolments e where e.batch_id = b.id) < b.seats
   order by b.start_date
$$;

-- ---------------------------------------------------------------------------
-- Project milestones: what the daily GitHub check looks for.
-- A topic with a milestone has a milestone_check, for example:
--   { "files": ["README.md", "docs/*.md"], "min_commits": 3, "min_pull_requests": 1 }
-- files: paths that must exist on the repo's default branch. "*" matches inside one folder,
--        "**" across folders, and a path ending in "/" means "a folder with something in it".
-- min_commits: commits on the default branch. min_pull_requests: pull requests opened, any state.
-- These are placeholders until the Client Hub project brief is final. Edit them in Table Editor > topics.
-- ---------------------------------------------------------------------------
alter table public.topics add column milestone_check jsonb
  check (milestone_check is null or jsonb_typeof(milestone_check) = 'object');

update public.topics t set milestone_check = v.chk::jsonb
  from (values
    ('u8',  '{"files": ["README.md"], "min_commits": 1}'),
    ('u9',  '{"min_pull_requests": 1}'),
    ('u10', '{"files": ["docs/plan.md"]}'),
    ('u11', '{"files": ["db/schema.sql"]}'),
    ('u12', '{"files": ["data/*.csv"]}'),
    ('u13', '{"files": ["pipeline/*.py"]}'),
    ('u14', '{"files": ["docs/data-model.md"]}'),
    ('u15', '{"files": ["docs/spec.md"]}'),
    ('u16', '{"files": ["src/"], "min_commits": 8}'),
    ('u17', '{"files": ["src/"], "min_commits": 12}'),
    ('u18', '{"files": ["tests/"], "min_commits": 15}'),
    ('u19', '{"min_pull_requests": 2}'),
    ('u20', '{"files": ["docs/demo.md"]}')
  ) as v(id, chk)
 where t.id = v.id;

-- ---------------------------------------------------------------------------
-- Each learner's project repo, and what the last check found.
-- ---------------------------------------------------------------------------
alter table public.enrolments add column github_repo text
  check (github_repo is null or github_repo ~ '^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})/[A-Za-z0-9._-]{1,100}$');

-- Accepts "owner/name", "https://github.com/owner/name", with or without ".git". Returns null if blank.
create or replace function public.normalize_repo(s text) returns text
language plpgsql immutable as $$
declare r text;
begin
  r := btrim(coalesce(s, ''));
  if r = '' then return null; end if;
  r := regexp_replace(r, '^(https?://)?(www\.)?github\.com/', '', 'i');
  r := regexp_replace(r, '(\.git)?/*$', '');
  r := split_part(r, '/', 1) || '/' || split_part(r, '/', 2);
  if r !~ '^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})/[A-Za-z0-9._-]{1,100}$' then
    raise exception 'That does not look like a GitHub repo. Use owner/name or the repo''s github.com link.' using errcode = '22023';
  end if;
  return r;
end $$;

create table public.repo_scans (
  enrolment_id uuid primary key references public.enrolments (id) on delete cascade,
  repo text not null,
  checked_at timestamptz not null default now(),
  ok boolean not null,
  error text,                               -- why the check failed, e.g. repo not found
  default_branch text,
  commit_count int,
  last_commit_at timestamptz,
  last_commit_sha text,
  last_commit_message text
);

create table public.milestone_results (
  enrolment_id uuid not null references public.enrolments (id) on delete cascade,
  topic_id text not null references public.topics (id) on delete cascade,
  done boolean not null default false,
  done_at timestamptz,                      -- first check that found it; stays done after that
  detail text,                              -- what is still missing
  checked_at timestamptz not null default now(),
  primary key (enrolment_id, topic_id)
);

-- A changed repo starts its checks again from nothing.
create or replace function public.prepare_repo_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.github_repo := public.normalize_repo(new.github_repo);
  if tg_op = 'UPDATE' and new.github_repo is distinct from old.github_repo then
    delete from public.repo_scans where enrolment_id = new.id;
    delete from public.milestone_results where enrolment_id = new.id;
  end if;
  return new;
end $$;

create trigger enrolments_repo_change
  before insert or update of github_repo on public.enrolments
  for each row execute function public.prepare_repo_change();

-- Learners link their own repo (they can't change anything else on their enrolment).
create or replace function public.set_my_repo(p_repo text) returns text
language plpgsql security definer set search_path = public as $$
declare r text;
begin
  if not exists (
    select 1 from public.enrolments e join public.batches b on b.id = e.batch_id
     where e.user_id = auth.uid() and e.access and b.status <> 'ended'
  ) then
    raise exception 'Your course access is off, so the repo can''t be changed.' using errcode = '42501';
  end if;
  update public.enrolments set github_repo = p_repo where user_id = auth.uid()
  returning github_repo into r;
  return r;
end $$;

-- For the scanner (server only): learners in running batches with a repo, and the milestones
-- that have opened for them and are not found yet. Pass an enrolment or a batch to check just those.
create or replace function public.repo_scan_targets(p_enrolment uuid default null, p_batch uuid default null)
returns table (enrolment_id uuid, repo text, milestones jsonb)
language sql stable security definer set search_path = public as $$
  select e.id, e.github_repo,
         coalesce((
           select jsonb_agg(jsonb_build_object('topic_id', t.id, 'title', t.milestone, 'check', t.milestone_check) order by t.position)
             from public.topics t
            where t.milestone_check is not null
              and public.topic_unlock_date(e.batch_id, t.id) <= public.app_today()
              and not exists (select 1 from public.milestone_results m where m.enrolment_id = e.id and m.topic_id = t.id and m.done)
         ), '[]'::jsonb)
    from public.enrolments e
    join public.batches b on b.id = e.batch_id
   where e.github_repo is not null and e.access and b.status = 'running'
     and (p_enrolment is null or e.id = p_enrolment)
     and (p_batch is null or e.batch_id = p_batch)
   order by e.id
$$;

-- For the scanner (server only): save one repo's result.
-- p: { enrolment_id, repo, ok, error, default_branch, commit_count, last_commit_at, last_commit_sha,
--      last_commit_message, milestones: [{ topic_id, done, detail }] }
create or replace function public.record_repo_scan(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare eid uuid := (p ->> 'enrolment_id')::uuid; m jsonb;
begin
  -- Ignore a result for a repo that was changed while the check ran.
  if not exists (select 1 from public.enrolments where id = eid and github_repo = p ->> 'repo') then return; end if;
  insert into public.repo_scans as s (enrolment_id, repo, checked_at, ok, error, default_branch, commit_count, last_commit_at, last_commit_sha, last_commit_message)
  values (eid, p ->> 'repo', now(), coalesce((p ->> 'ok')::boolean, false), left(p ->> 'error', 500), p ->> 'default_branch',
          (p ->> 'commit_count')::int, (p ->> 'last_commit_at')::timestamptz, p ->> 'last_commit_sha', left(p ->> 'last_commit_message', 300))
  on conflict (enrolment_id) do update set
    repo = excluded.repo, checked_at = excluded.checked_at, ok = excluded.ok, error = excluded.error,
    -- A failed check keeps the last good commit details.
    default_branch = coalesce(excluded.default_branch, s.default_branch),
    commit_count = coalesce(excluded.commit_count, s.commit_count),
    last_commit_at = coalesce(excluded.last_commit_at, s.last_commit_at),
    last_commit_sha = coalesce(excluded.last_commit_sha, s.last_commit_sha),
    last_commit_message = coalesce(excluded.last_commit_message, s.last_commit_message);
  for m in select * from jsonb_array_elements(coalesce(p -> 'milestones', '[]'::jsonb)) loop
    insert into public.milestone_results as r (enrolment_id, topic_id, done, done_at, detail, checked_at)
    values (eid, m ->> 'topic_id', coalesce((m ->> 'done')::boolean, false),
            case when (m ->> 'done')::boolean then now() end, left(m ->> 'detail', 500), now())
    on conflict (enrolment_id, topic_id) do update set
      done = r.done or excluded.done,
      done_at = coalesce(r.done_at, excluded.done_at),
      detail = case when r.done then r.detail else excluded.detail end,
      checked_at = excluded.checked_at;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Security
-- ---------------------------------------------------------------------------
alter table public.repo_scans enable row level security;
alter table public.milestone_results enable row level security;

create policy "see repo scan" on public.repo_scans for select to authenticated
  using (public.is_admin() or enrolment_id in (select id from public.enrolments where user_id = auth.uid()));
create policy "see milestone results" on public.milestone_results for select to authenticated
  using (public.is_admin() or enrolment_id in (select id from public.enrolments where user_id = auth.uid()));
create policy "admin clears milestone results" on public.milestone_results for delete to authenticated using (public.is_admin());

grant select on public.repo_scans, public.milestone_results to authenticated;
grant delete on public.milestone_results to authenticated;

revoke execute on function public.set_my_repo(text) from public, anon;
grant execute on function public.set_my_repo(text) to authenticated;
-- Only the server (service role) runs the scanner functions.
revoke execute on function public.repo_scan_targets(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.record_repo_scan(jsonb) from public, anon, authenticated;
grant execute on function public.repo_scan_targets(uuid, uuid) to service_role;
grant execute on function public.record_repo_scan(jsonb) to service_role;
