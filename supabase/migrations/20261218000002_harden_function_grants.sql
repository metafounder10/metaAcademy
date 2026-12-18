-- Hardening after the Supabase security advisor. No change to how the app behaves.
-- Applied to the hosted project as migration 20261218174435 "harden_function_grants"; kept here so the code matches the database.

-- 1. Pin search_path on the five functions that did not set it.
alter function public.app_today() set search_path = public;
alter function public.duration_days(text) set search_path = public;
alter function public.normalize_repo(text) set search_path = public;
alter function public.stamp_batch_status() set search_path = public;
alter function public.audit_actor() set search_path = public;

-- 2. Trigger functions are never called through the API. Triggers still fire without EXECUTE.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.link_enrolment_user() from public, anon, authenticated;
revoke execute on function public.check_batch_seats() from public, anon, authenticated;
revoke execute on function public.prepare_repo_change() from public, anon, authenticated;
revoke execute on function public.keep_a_super_admin() from public, anon, authenticated;
revoke execute on function public.audit_profiles() from public, anon, authenticated;
revoke execute on function public.audit_enrolments() from public, anon, authenticated;

-- 3. Policy helpers: signed-in users need them (row-level security calls them), signed-out visitors don't.
--    open_batches() stays open to visitors for the public sign-up page.
revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.is_staff() from public, anon;
revoke execute on function public.is_super_admin() from public, anon;
revoke execute on function public.my_role() from public, anon;
revoke execute on function public.has_access() from public, anon;
revoke execute on function public.my_batch_id() from public, anon;
revoke execute on function public.can_complete(text) from public, anon;
revoke execute on function public.topic_unlock_date(uuid, text) from public, anon;
grant execute on function public.is_admin(), public.is_staff(), public.is_super_admin(), public.my_role(),
  public.has_access(), public.my_batch_id(), public.can_complete(text), public.topic_unlock_date(uuid, text) to authenticated;
