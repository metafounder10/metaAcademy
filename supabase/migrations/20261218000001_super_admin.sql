-- metaAcademy round 4: super admin, mentor role, switching a sign-in off, and an audit log.
-- Run after 20261214000001 .. 20261214000003 (Supabase > SQL Editor > New query > paste > Run).
--
-- Roles, from most to least power:
--   super_admin  everything an admin can do, plus: change anyone's role, switch sign-ins off and on,
--                send password reset links, invite staff, bulk-import interns, read the audit log.
--   admin        runs batches and learners (as before).
--   mentor       reads batches, learners, progress and repo results. Changes nothing.
--   learner      their own course only.
-- The app always keeps at least one super admin whose sign-in is on.

-- ---------------------------------------------------------------------------
-- Roles and switched-off sign-ins
-- ---------------------------------------------------------------------------
alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('learner', 'mentor', 'admin', 'super_admin'));

-- Set while the person's sign-in is switched off. Their progress and enrolment stay as they are.
alter table public.profiles add column disabled_at timestamptz;

-- App users may only change a profile's name. Role and sign-in changes go through the
-- functions below (called by api/people.js with the server key), which check for a super admin.
revoke update on public.profiles from anon, authenticated;
grant update (full_name) on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- Who may do what. A switched-off account counts as nobody.
-- ---------------------------------------------------------------------------
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and disabled_at is null
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('admin', 'super_admin'), false)
$$;

create or replace function public.is_super_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'super_admin', false)
$$;

-- Staff: mentors, admins and super admins. Used for read-only access.
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() in ('mentor', 'admin', 'super_admin'), false)
$$;

-- Learner access also needs the learner's sign-in to be on.
create or replace function public.has_access() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.enrolments e
      join public.batches b on b.id = e.batch_id
      join public.profiles p on p.id = e.user_id and p.disabled_at is null
     where e.user_id = auth.uid() and e.access and b.status = 'running'
  )
$$;

create or replace function public.set_my_repo(p_repo text) returns text
language plpgsql security definer set search_path = public as $$
declare r text;
begin
  if not exists (
    select 1 from public.enrolments e
      join public.batches b on b.id = e.batch_id
      join public.profiles p on p.id = e.user_id and p.disabled_at is null
     where e.user_id = auth.uid() and e.access and b.status <> 'ended'
  ) then
    raise exception 'Your course access is off, so the repo can''t be changed.' using errcode = '42501';
  end if;
  update public.enrolments set github_repo = p_repo where user_id = auth.uid()
  returning github_repo into r;
  return r;
end $$;

-- Mentors (and all staff) can read what they review. Writes still need is_admin().
create policy "staff reads profiles" on public.profiles for select to authenticated using (public.is_staff());
create policy "staff reads batches" on public.batches for select to authenticated using (public.is_staff());
create policy "staff reads enrolments" on public.enrolments for select to authenticated using (public.is_staff());
create policy "staff reads completions" on public.completions for select to authenticated using (public.is_staff());
create policy "staff reads repo scans" on public.repo_scans for select to authenticated using (public.is_staff());
create policy "staff reads milestone results" on public.milestone_results for select to authenticated using (public.is_staff());

-- ---------------------------------------------------------------------------
-- Audit log: who added, changed or removed whom, and when. Rows are only ever added.
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,              -- null: a change made in the Supabase dashboard or by the server itself
  actor_email text,
  action text not null,
  target_id uuid,
  target_email text,
  details jsonb not null default '{}'::jsonb
);
create index audit_log_at_idx on public.audit_log (at desc);
create index audit_log_target_idx on public.audit_log (target_id);

alter table public.audit_log enable row level security;
create policy "super admin reads audit log" on public.audit_log for select to authenticated using (public.is_super_admin());
revoke all on public.audit_log from anon, authenticated, service_role;
grant select on public.audit_log to authenticated, service_role;

-- The person making a change: set by the server functions below, else the signed-in user.
create or replace function public.audit_actor() returns uuid
language sql stable as $$
  select coalesce(nullif(current_setting('app.actor', true), '')::uuid, auth.uid())
$$;

create or replace function public.write_audit(p_action text, p_target uuid, p_target_email text, p_details jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare a uuid := public.audit_actor();
begin
  insert into public.audit_log (actor_id, actor_email, action, target_id, target_email, details)
  values (a, (select email from public.profiles where id = a), p_action, p_target, p_target_email, coalesce(p_details, '{}'::jsonb));
end $$;

-- ---------------------------------------------------------------------------
-- Always keep one super admin whose sign-in is on.
-- ---------------------------------------------------------------------------
create or replace function public.keep_a_super_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'super_admin' and old.disabled_at is null
     and (tg_op = 'DELETE' or new.role <> 'super_admin' or new.disabled_at is not null) then
    -- One change at a time, so two super admins can't remove each other at once.
    perform pg_advisory_xact_lock(hashtext('metaacademy.super_admins'));
    if not exists (select 1 from public.profiles
                    where id <> old.id and role = 'super_admin' and disabled_at is null) then
      raise exception 'metaAcademy needs at least one super admin whose sign-in is on. Make someone else super admin first.'
        using errcode = 'P0001';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create trigger profiles_keep_a_super_admin
  before update of role, disabled_at or delete on public.profiles
  for each row execute function public.keep_a_super_admin();

-- ---------------------------------------------------------------------------
-- Audit triggers: role and sign-in changes, and learners added, moved or removed.
-- They record every change, including ones made in the Supabase dashboard.
-- ---------------------------------------------------------------------------
create or replace function public.audit_profiles() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    perform public.write_audit('account_deleted', old.id, old.email, jsonb_build_object('role', old.role));
    return old;
  end if;
  if new.role is distinct from old.role then
    perform public.write_audit('role_changed', new.id, new.email, jsonb_build_object('from', old.role, 'to', new.role));
  end if;
  if (new.disabled_at is null) <> (old.disabled_at is null) then
    perform public.write_audit(case when new.disabled_at is null then 'sign_in_on' else 'sign_in_off' end, new.id, new.email, '{}'::jsonb);
  end if;
  return new;
end $$;

create trigger profiles_audit
  after update of role, disabled_at or delete on public.profiles
  for each row execute function public.audit_profiles();

create or replace function public.audit_enrolments() returns trigger
language plpgsql security definer set search_path = public as $$
declare bname text; oname text;
begin
  if tg_op = 'INSERT' then
    select name into bname from public.batches where id = new.batch_id;
    perform public.write_audit('learner_added', new.user_id, new.email,
      jsonb_build_object('batch_id', new.batch_id, 'batch', bname, 'source', new.source));
    return new;
  end if;
  if tg_op = 'DELETE' then
    select name into bname from public.batches where id = old.batch_id;
    perform public.write_audit('learner_removed', old.user_id, old.email, jsonb_build_object('batch_id', old.batch_id, 'batch', bname));
    return old;
  end if;
  select name into bname from public.batches where id = new.batch_id;
  if new.batch_id is distinct from old.batch_id then
    select name into oname from public.batches where id = old.batch_id;
    perform public.write_audit('learner_moved', new.user_id, new.email,
      jsonb_build_object('from_batch_id', old.batch_id, 'from', oname, 'batch_id', new.batch_id, 'to', bname));
  end if;
  if new.access is distinct from old.access then
    perform public.write_audit(case when new.access then 'access_on' else 'access_off' end, new.user_id, new.email,
      jsonb_build_object('batch_id', new.batch_id, 'batch', bname));
  end if;
  return new;
end $$;

create trigger enrolments_audit
  after insert or update of batch_id, access or delete on public.enrolments
  for each row execute function public.audit_enrolments();

-- ---------------------------------------------------------------------------
-- Server-only functions (api/people.js and api/invite.js, using the service role key).
-- Each takes the caller's id, checks their role itself, and records them as the actor.
-- ---------------------------------------------------------------------------
create or replace function public.act_as(p_actor uuid, p_roles text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_actor is null or not exists (
    select 1 from public.profiles where id = p_actor and role = any (p_roles) and disabled_at is null
  ) then
    raise exception 'You don''t have permission to do this.' using errcode = '42501';
  end if;
  perform set_config('app.actor', p_actor::text, true); -- for this transaction only
end $$;

-- Change someone's role. Super admin only.
create or replace function public.server_set_role(p_actor uuid, p_user uuid, p_role text) returns text
language plpgsql security definer set search_path = public as $$
declare cur text;
begin
  perform public.act_as(p_actor, array['super_admin']);
  if p_role is null or p_role not in ('learner', 'mentor', 'admin', 'super_admin') then
    raise exception 'Unknown role: %', p_role using errcode = '22023';
  end if;
  select role into cur from public.profiles where id = p_user for update;
  if not found then raise exception 'That account no longer exists.' using errcode = 'P0002'; end if;
  if cur <> p_role then
    update public.profiles set role = p_role where id = p_user;
  end if;
  return p_role;
end $$;

-- Switch someone's sign-in off or on. Super admin only, and never your own.
create or replace function public.server_set_sign_in(p_actor uuid, p_user uuid, p_on boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform public.act_as(p_actor, array['super_admin']);
  if p_user = p_actor and not p_on then
    raise exception 'You can''t switch off your own sign-in.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'That account no longer exists.' using errcode = 'P0002';
  end if;
  update public.profiles
     set disabled_at = case when p_on then null else coalesce(disabled_at, now()) end
   where id = p_user;
  return p_on;
end $$;

-- Record an action that happens outside the database, such as a password reset email.
create or replace function public.server_log(p_actor uuid, p_action text, p_target uuid, p_details jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.act_as(p_actor, array['super_admin']);
  if p_action not in ('password_reset_sent', 'staff_invited', 'learners_imported') then
    raise exception 'Unknown action: %', p_action using errcode = '22023';
  end if;
  perform public.write_audit(p_action, p_target, (select email from public.profiles where id = p_target), p_details);
end $$;

-- Add a learner to a batch on behalf of an admin, so the audit log shows who added them.
create or replace function public.server_add_enrolment(p_actor uuid, p_batch uuid, p_email text, p_source text default 'admin') returns uuid
language plpgsql security definer set search_path = public as $$
declare eid uuid;
begin
  perform public.act_as(p_actor, array['admin', 'super_admin']);
  insert into public.enrolments (batch_id, email, source)
  values (p_batch, p_email, case when p_source = 'web' then 'web' else 'admin' end)
  returning id into eid;
  return eid;
end $$;

-- ---------------------------------------------------------------------------
-- Function permissions
-- ---------------------------------------------------------------------------
revoke execute on function public.audit_actor() from public, anon, authenticated;
revoke execute on function public.write_audit(text, uuid, text, jsonb) from public, anon, authenticated, service_role;
revoke execute on function public.act_as(uuid, text[]) from public, anon, authenticated, service_role;
revoke execute on function public.server_set_role(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.server_set_sign_in(uuid, uuid, boolean) from public, anon, authenticated;
revoke execute on function public.server_log(uuid, text, uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.server_add_enrolment(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.server_set_role(uuid, uuid, text) to service_role;
grant execute on function public.server_set_sign_in(uuid, uuid, boolean) to service_role;
grant execute on function public.server_log(uuid, text, uuid, jsonb) to service_role;
grant execute on function public.server_add_enrolment(uuid, uuid, text, text) to service_role;
grant execute on function public.my_role() to authenticated;
grant execute on function public.is_super_admin() to authenticated;
grant execute on function public.is_staff() to authenticated;
