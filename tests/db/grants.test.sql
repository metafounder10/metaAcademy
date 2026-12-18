-- Function grants after migration 20261218000002 (the Supabase security advisor fixes).
-- Run by tests/db/run.sh on a fresh database. Each check raises an error if it fails.
create function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAILED: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;
set client_min_messages = notice;

select pg_temp.ok(not has_function_privilege('anon', 'public.is_admin()', 'execute'), 'signed-out visitors cannot call is_admin()');
select pg_temp.ok(not has_function_privilege('anon', 'public.my_role()', 'execute'), 'signed-out visitors cannot call my_role()');
select pg_temp.ok(has_function_privilege('authenticated', 'public.is_admin()', 'execute'), 'signed-in users can still call is_admin() for row-level security');
select pg_temp.ok(has_function_privilege('authenticated', 'public.can_complete(text)', 'execute'), 'signed-in users can still call can_complete()');
select pg_temp.ok(has_function_privilege('anon', 'public.open_batches()', 'execute'), 'the public sign-up page can still list open batches');
select pg_temp.ok(not has_function_privilege('authenticated', 'public.handle_new_user()', 'execute'), 'trigger functions are not callable through the API');
select pg_temp.ok(not has_function_privilege('anon', 'public.keep_a_super_admin()', 'execute'), 'the keep-a-super-admin trigger is not callable through the API');
select pg_temp.ok((select proconfig @> array['search_path=public'] from pg_proc where oid = 'public.normalize_repo(text)'::regprocedure), 'normalize_repo() has a fixed search_path');
