-- Super admin, mentor, switched-off sign-ins and the audit log (migration 20261218000001).
-- Run by tests/db/run.sh on a fresh database. Each block raises an error if a check fails.

create schema t;
create function t.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAILED: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;
grant usage on schema t to anon, authenticated, service_role;
grant execute on function t.ok(boolean, text) to anon, authenticated, service_role;
set client_min_messages = notice;

-- People. The trigger from migration 1 makes a learner profile for each new account.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'sa1@metadatum.example'),
  ('00000000-0000-0000-0000-0000000000a2', 'sa2@metadatum.example'),
  ('00000000-0000-0000-0000-0000000000b1', 'admin1@metadatum.example'),
  ('00000000-0000-0000-0000-0000000000c1', 'mentor1@metadatum.example'),
  ('00000000-0000-0000-0000-0000000000d1', 'learner1@example.com'),
  ('00000000-0000-0000-0000-0000000000d2', 'learner2@example.com');

-- First super admin, set by hand in the SQL editor as the README says (runs as the database owner).
update public.profiles set role = 'super_admin' where email = 'sa1@metadatum.example';
update public.profiles set role = 'admin' where email = 'admin1@metadatum.example';
update public.profiles set role = 'mentor' where email = 'mentor1@metadatum.example';

insert into public.batches (id, name, start_date, duration, seats, status)
values ('00000000-0000-0000-0000-00000000ba01', 'Interns Jan', (now() at time zone 'Asia/Kolkata')::date, 'd22', 10, 'running');
insert into public.enrolments (batch_id, email) values
  ('00000000-0000-0000-0000-00000000ba01', 'learner1@example.com'),
  ('00000000-0000-0000-0000-00000000ba01', 'learner2@example.com');

do $$ begin
  perform t.ok((select count(*) from public.audit_log where action = 'role_changed' and actor_id is null) = 3,
    'role changes made in the SQL editor are logged with no actor');
  perform t.ok((select count(*) from public.audit_log where action = 'learner_added') = 2, 'adding learners is logged');
  perform t.ok((select details ->> 'batch' from public.audit_log where action = 'learner_added' limit 1) = 'Interns Jan', 'the log names the batch');
end $$;

-- ---------------------------------------------------------------------------
-- An admin can't make themselves (or anyone) super admin from the app.
-- ---------------------------------------------------------------------------
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
  begin
    update public.profiles set role = 'super_admin' where id = '00000000-0000-0000-0000-0000000000b1';
    raise exception 'FAILED: admin changed a role';
  exception when insufficient_privilege then perform t.ok(true, 'admin cannot change roles through the table');
  end;
  begin
    update public.profiles set disabled_at = now() where id = '00000000-0000-0000-0000-0000000000d1';
    raise exception 'FAILED: admin switched off a sign-in';
  exception when insufficient_privilege then perform t.ok(true, 'admin cannot switch sign-ins off through the table');
  end;
  update public.profiles set full_name = 'Learner One' where id = '00000000-0000-0000-0000-0000000000d1';
  perform t.ok(found, 'admin can still edit a name');
  begin
    perform public.server_set_role('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b1', 'super_admin');
    raise exception 'FAILED: app user called a server function';
  exception when insufficient_privilege then perform t.ok(true, 'app users cannot call the server functions');
  end;
  perform t.ok(public.is_admin() and not public.is_super_admin(), 'admin is admin, not super admin');
  perform t.ok((select count(*) from public.audit_log) = 0, 'admin sees no audit log rows');
end $$;

do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
  perform t.ok(public.is_admin() and public.is_super_admin(), 'super admin also has admin rights');
  perform t.ok((select count(*) from public.audit_log) > 0, 'super admin reads the audit log');
  begin
    insert into public.audit_log (action) values ('fake');
    raise exception 'FAILED: wrote to the audit log';
  exception when insufficient_privilege then perform t.ok(true, 'nobody in the app can write audit rows directly');
  end;
end $$;

-- ---------------------------------------------------------------------------
-- Mentors read, but change nothing.
-- ---------------------------------------------------------------------------
do $$ declare n int; begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);
  perform t.ok(public.is_staff() and not public.is_admin(), 'mentor is staff, not admin');
  perform t.ok((select count(*) from public.enrolments) = 2, 'mentor sees every enrolment');
  perform t.ok((select count(*) from public.profiles) = 6, 'mentor sees every profile');
  perform t.ok((select count(*) from public.batches) = 1, 'mentor sees batches');
  perform t.ok((select count(*) from public.signup_requests) = 0, 'mentor does not see web sign-up requests');
  update public.enrolments set access = false where email = 'learner1@example.com';
  get diagnostics n = row_count;
  perform t.ok(n = 0, 'mentor cannot switch course access');
  begin
    insert into public.batches (name, start_date) values ('Mentor batch', current_date);
    raise exception 'FAILED: mentor made a batch';
  exception when insufficient_privilege then perform t.ok(true, 'mentor cannot make batches');
  end;
end $$;

-- ---------------------------------------------------------------------------
-- Server functions (service role key) check the caller's own role.
-- ---------------------------------------------------------------------------
do $$ begin
  set local role service_role;
  begin
    perform public.server_set_role('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000d1', 'admin');
    raise exception 'FAILED: admin changed a role through the server';
  exception when insufficient_privilege then perform t.ok(true, 'server refuses role changes asked for by an admin');
  end;
  begin
    perform public.server_set_role('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1', 'owner');
    raise exception 'FAILED: unknown role accepted';
  exception when invalid_parameter_value then perform t.ok(true, 'unknown roles are refused');
  end;
  perform public.server_set_role('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', 'admin');
  perform t.ok((select role from public.profiles where id = '00000000-0000-0000-0000-0000000000c1') = 'admin', 'super admin makes a mentor an admin');
  perform t.ok(exists (select 1 from public.audit_log where action = 'role_changed' and actor_email = 'sa1@metadatum.example'
                        and target_email = 'mentor1@metadatum.example' and details = '{"from": "mentor", "to": "admin"}'),
    'the role change is logged with who did it');
  perform public.server_set_role('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', 'mentor');
end $$;

-- ---------------------------------------------------------------------------
-- There is always one super admin whose sign-in is on.
-- ---------------------------------------------------------------------------
do $$ begin
  set local role service_role;
  begin
    perform public.server_set_role('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', 'admin');
    raise exception 'FAILED: last super admin stepped down';
  exception when raise_exception then perform t.ok(sqlerrm like '%at least one super admin%', 'the last super admin cannot step down');
  end;
end $$;

do $$ begin
  begin
    update public.profiles set role = 'learner' where id = '00000000-0000-0000-0000-0000000000a1';
    raise exception 'FAILED: SQL editor removed the last super admin';
  exception when raise_exception then perform t.ok(sqlerrm like '%at least one super admin%', 'even the SQL editor keeps the last super admin');
  end;
  begin
    delete from auth.users where id = '00000000-0000-0000-0000-0000000000a1';
    raise exception 'FAILED: deleted the last super admin';
  exception when raise_exception then perform t.ok(true, 'deleting the last super admin''s account is refused');
  end;
end $$;

do $$ begin
  set local role service_role;
  perform public.server_set_role('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2', 'super_admin');
  perform public.server_set_role('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', 'admin');
  perform t.ok((select role from public.profiles where id = '00000000-0000-0000-0000-0000000000a1') = 'admin', 'with a second super admin, the first can step down');
  begin
    perform public.server_set_role('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', 'super_admin');
    raise exception 'FAILED: admin promoted themselves';
  exception when insufficient_privilege then perform t.ok(true, 'once an admin, they cannot promote themselves back');
  end;
  begin
    perform public.server_set_sign_in('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a2', false);
    raise exception 'FAILED: switched off own sign-in';
  exception when insufficient_privilege then perform t.ok(true, 'a super admin cannot switch off their own sign-in');
  end;
end $$;

-- ---------------------------------------------------------------------------
-- Switching a sign-in off locks the person out of their data, and back on restores it.
-- ---------------------------------------------------------------------------
do $$ begin
  set local role service_role;
  perform public.server_set_sign_in('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000d1', false);
  perform public.server_set_sign_in('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b1', false);
  perform t.ok((select count(*) from public.audit_log where action = 'sign_in_off' and actor_email = 'sa2@metadatum.example') = 2, 'switching sign-ins off is logged');
end $$;

do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
  perform t.ok(not public.has_access(), 'a switched-off learner has no course access');
  begin
    insert into public.completions (user_id, topic_id) values ('00000000-0000-0000-0000-0000000000d1', 'u1');
    raise exception 'FAILED: switched-off learner saved progress';
  exception when insufficient_privilege then perform t.ok(true, 'a switched-off learner cannot save progress');
  end;
  begin
    perform public.set_my_repo('learner1/hub');
    raise exception 'FAILED: switched-off learner set a repo';
  exception when insufficient_privilege then perform t.ok(true, 'a switched-off learner cannot change their repo');
  end;
end $$;

do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
  perform t.ok(not public.is_admin() and not public.is_staff(), 'a switched-off admin loses admin rights at once');
  perform t.ok((select count(*) from public.enrolments) = 0, 'a switched-off admin sees no learners');
end $$;

do $$ begin
  set local role service_role;
  perform public.server_set_sign_in('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000d1', true);
  perform t.ok((select count(*) from public.completions) = 0, 'progress was untouched while off');
  perform t.ok((select disabled_at is null from public.profiles where id = '00000000-0000-0000-0000-0000000000d1'), 'sign-in is back on');
  perform t.ok((select count(*) from public.enrolments where email = 'learner1@example.com') = 1, 'the enrolment was kept');
end $$;

do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
  perform t.ok(public.has_access(), 'learner has access again');
  insert into public.completions (user_id, topic_id) values ('00000000-0000-0000-0000-0000000000d1', 'u1');
  perform t.ok(true, 'learner saves progress again');
end $$;

-- A switched-off super admin is not counted: switching off the only other one is refused.
do $$ begin
  set local role service_role;
  perform public.server_set_role('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000c1', 'super_admin');
  perform public.server_set_sign_in('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000c1', false);
  begin
    update public.profiles set disabled_at = now() where id = '00000000-0000-0000-0000-0000000000a2';
    raise exception 'FAILED: switched off the last working super admin';
  exception when raise_exception then perform t.ok(true, 'the last super admin with sign-in on cannot be switched off');
  end;
  perform public.server_set_sign_in('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000c1', true);
  perform public.server_set_role('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000c1', 'mentor');
end $$;

-- ---------------------------------------------------------------------------
-- Admin actions on learners are logged with who did them.
-- ---------------------------------------------------------------------------
do $$ begin
  set local role service_role;
  perform public.server_set_sign_in('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000b1', true);
  perform public.server_add_enrolment('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000ba01', 'New.Person@Example.com', 'admin');
  perform t.ok(exists (select 1 from public.audit_log where action = 'learner_added' and actor_email = 'admin1@metadatum.example' and target_email = 'new.person@example.com'),
    'learners added through the invite function are logged with the admin');
  begin
    perform public.server_add_enrolment('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000ba01', 'x@example.com', 'admin');
    raise exception 'FAILED: mentor added a learner';
  exception when insufficient_privilege then perform t.ok(true, 'mentors cannot add learners');
  end;
  begin
    perform public.server_log('00000000-0000-0000-0000-0000000000a2', 'anything', null, '{}');
    raise exception 'FAILED: free-text audit action accepted';
  exception when invalid_parameter_value then perform t.ok(true, 'only known actions can be logged by the server');
  end;
  perform public.server_log('00000000-0000-0000-0000-0000000000a2', 'password_reset_sent', '00000000-0000-0000-0000-0000000000d2', '{}');
  perform t.ok(exists (select 1 from public.audit_log where action = 'password_reset_sent' and target_email = 'learner2@example.com'), 'password reset emails are logged');
  perform public.server_log('00000000-0000-0000-0000-0000000000a2', 'learners_imported', null, '{"added": 2, "skipped": 1}');
  perform t.ok(exists (select 1 from public.audit_log where action = 'learners_imported' and target_id is null and (details->>'added')::int = 2
                       and actor_id = '00000000-0000-0000-0000-0000000000a2'), 'an intern import is logged once, against the super admin');
  begin
    update public.audit_log set action = 'x';
    raise exception 'FAILED: server edited the audit log';
  exception when insufficient_privilege then perform t.ok(true, 'the audit log cannot be edited, even with the server key');
  end;
  begin
    delete from public.audit_log;
    raise exception 'FAILED: server deleted the audit log';
  exception when insufficient_privilege then perform t.ok(true, 'the audit log cannot be deleted, even with the server key');
  end;
end $$;

do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
  update public.enrolments set access = false where email = 'learner2@example.com';
  delete from public.enrolments where email = 'new.person@example.com';
end $$;

do $$ begin
  perform t.ok(exists (select 1 from public.audit_log where action = 'access_off' and actor_email = 'admin1@metadatum.example' and target_email = 'learner2@example.com'),
    'switching course access off in the app is logged with the admin');
  perform t.ok(exists (select 1 from public.audit_log where action = 'learner_removed' and actor_email = 'admin1@metadatum.example'),
    'removing a learner is logged');
end $$;

-- Earlier behaviour still holds: learners see only their own rows.
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
  perform t.ok((select count(*) from public.enrolments) = 1, 'a learner sees only their own enrolment');
  perform t.ok((select count(*) from public.profiles) = 1, 'a learner sees only their own profile');
  perform t.ok((select count(*) from public.audit_log) = 0, 'a learner sees no audit log');
  perform t.ok(not public.is_staff(), 'a learner is not staff');
end $$;
