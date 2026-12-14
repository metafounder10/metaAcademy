-- metaAcademy: tables, row-level security and helper functions.
-- Run this first, then 20261214000002_seed_curriculum.sql.
-- Paste each file into Supabase > SQL Editor and press Run (or use `supabase db push`).

-- ---------------------------------------------------------------------------
-- Curriculum: phases and topics (one topic = one day on the 22-day plan)
-- ---------------------------------------------------------------------------
create table public.phases (
  id text primary key,
  name text not null,
  color text not null default '#4fb3e8',
  position int not null unique
);

create table public.topics (
  id text primary key,                       -- 'u1' .. 'u22', also used by the app
  phase_id text not null references public.phases (id),
  position int not null unique,              -- day number on the 22-day plan
  title text not null,
  summary text not null default '',
  minutes int not null default 60 check (minutes > 0),
  kinds text[] not null default '{read}',    -- read / watch / do / quiz
  milestone text,                            -- project milestone reached on this day, if any
  video_url text,                            -- free course video (YouTube etc.), shown on the topic page
  resources jsonb not null default '[]'::jsonb, -- [{ "label": "...", "url": "https://..." }]
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- People, batches and enrolments
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role text not null default 'learner' check (role in ('learner', 'admin')),
  last_active_at timestamptz,                -- null until the learner first signs in
  created_at timestamptz not null default now()
);
create unique index profiles_email_key on public.profiles (lower(email));

create table public.batches (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  kind text not null default 'Intern' check (kind in ('Intern', 'Public')),
  start_date date not null,
  duration text not null default 'd22' check (duration in ('d22', 'm2', 'm3')), -- 22 days / 2 months / 3 months
  seats int not null default 100 check (seats between 1 and 500),
  open_for_signup boolean not null default false,
  created_at timestamptz not null default now()
);

-- One enrolment per learner email. user_id is filled in when the account exists.
create table public.enrolments (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches (id) on delete restrict,
  email text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  user_id uuid references auth.users (id) on delete set null,
  access boolean not null default true,
  source text not null default 'admin' check (source in ('admin', 'web')),
  final_score int check (final_score between 0 and 100),
  created_at timestamptz not null default now()
);
create unique index enrolments_email_key on public.enrolments (lower(email));
create unique index enrolments_user_key on public.enrolments (user_id) where user_id is not null;
create index enrolments_batch_idx on public.enrolments (batch_id);

create table public.completions (
  user_id uuid not null references auth.users (id) on delete cascade,
  topic_id text not null references public.topics (id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (user_id, topic_id)
);

-- Web sign-ups wait here until an admin adds them to a batch (payments come later).
create table public.signup_requests (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(full_name) between 1 and 120),
  email text not null check (length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text check (length(phone) <= 30),
  batch_id uuid references public.batches (id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'added', 'declined')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Helper functions (security definer so policies can use them without recursion)
-- ---------------------------------------------------------------------------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
$$;

create or replace function public.has_access() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.enrolments where user_id = auth.uid() and access)
$$;

create or replace function public.my_batch_id() returns uuid
language sql stable security definer set search_path = public as $$
  select batch_id from public.enrolments where user_id = auth.uid()
$$;

-- New account (invite, or first sign-in): make a profile and link any enrolment for that email.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''),
             initcap(regexp_replace(split_part(new.email, '@', 1), '[._0-9-]+', ' ', 'g')))
  )
  on conflict (id) do nothing;
  update public.enrolments set user_id = new.id
   where lower(email) = lower(new.email) and user_id is null;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- An enrolment added after the account already exists gets linked straight away.
create or replace function public.link_enrolment_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is null then
    select id into new.user_id from public.profiles where lower(email) = lower(new.email);
  end if;
  new.email := lower(trim(new.email));
  return new;
end $$;

create trigger enrolments_link_user
  before insert or update of email on public.enrolments
  for each row execute function public.link_enrolment_user();

-- Keep each batch within its seats.
create or replace function public.check_batch_seats() returns trigger
language plpgsql security definer set search_path = public as $$
declare taken int; cap int;
begin
  if tg_op = 'UPDATE' and new.batch_id = old.batch_id then return new; end if;
  select seats into cap from public.batches where id = new.batch_id for update;
  select count(*) into taken from public.enrolments where batch_id = new.batch_id;
  if taken >= cap then
    raise exception 'Batch is full (% of % seats taken)', taken, cap using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger enrolments_seat_check
  before insert or update of batch_id on public.enrolments
  for each row execute function public.check_batch_seats();

-- Learner marks themselves active (called on sign-in and on each completion).
create or replace function public.touch_last_active() returns void
language sql security definer set search_path = public as $$
  update public.profiles set last_active_at = now() where id = auth.uid()
$$;

-- What a learner may see about their own batch: size and average topics done.
create or replace function public.my_batch_stats()
returns table (learners int, avg_done numeric)
language sql stable security definer set search_path = public as $$
  select count(*)::int,
         coalesce(round(avg((select count(*) from public.completions c where c.user_id = e.user_id)), 2), 0)
    from public.enrolments e
    join public.profiles p on p.id = e.user_id and p.last_active_at is not null
   where e.batch_id = public.my_batch_id()
$$;

-- What the public sign-up page may see: open batches with free seats.
create or replace function public.open_batches()
returns table (id uuid, name text, start_date date, duration text, seats int, taken int)
language sql stable security definer set search_path = public as $$
  select b.id, b.name, b.start_date, b.duration, b.seats,
         (select count(*)::int from public.enrolments e where e.batch_id = b.id) as taken
    from public.batches b
   where b.open_for_signup
     and (select count(*) from public.enrolments e where e.batch_id = b.id) < b.seats
   order by b.start_date
$$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.phases enable row level security;
alter table public.topics enable row level security;
alter table public.profiles enable row level security;
alter table public.batches enable row level security;
alter table public.enrolments enable row level security;
alter table public.completions enable row level security;
alter table public.signup_requests enable row level security;

-- Curriculum: anyone can read (the public page lists it); only admins change it.
create policy "curriculum readable" on public.phases for select to anon, authenticated using (true);
create policy "curriculum admin write" on public.phases for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "topics readable" on public.topics for select to anon, authenticated using (true);
create policy "topics admin write" on public.topics for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Profiles: you see your own, admins see and edit all. Rows are made by the trigger.
create policy "own profile" on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
create policy "admin edits profiles" on public.profiles for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Batches: learners see their own batch; admins manage all.
create policy "see batch" on public.batches for select to authenticated using (public.is_admin() or id = public.my_batch_id());
create policy "admin manages batches" on public.batches for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Enrolments: learners see their own; admins manage all.
create policy "see enrolment" on public.enrolments for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "admin manages enrolments" on public.enrolments for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Completions: learners read and change only their own, and only while their access is on.
create policy "see completions" on public.completions for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "learner completes" on public.completions for insert to authenticated with check (user_id = auth.uid() and public.has_access());
create policy "learner uncompletes" on public.completions for delete to authenticated using (user_id = auth.uid() and public.has_access());

-- Sign-up requests: anyone can send one; only admins read or change them.
create policy "anyone can request" on public.signup_requests for insert to anon, authenticated with check (status = 'pending');
create policy "admin reads requests" on public.signup_requests for select to authenticated using (public.is_admin());
create policy "admin updates requests" on public.signup_requests for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin deletes requests" on public.signup_requests for delete to authenticated using (public.is_admin());

-- Functions the app calls directly.
revoke execute on function public.touch_last_active() from public, anon;
revoke execute on function public.my_batch_stats() from public, anon;
grant execute on function public.touch_last_active() to authenticated;
grant execute on function public.my_batch_stats() to authenticated;
grant execute on function public.open_batches() to anon, authenticated;

-- Table access for the app's two roles (row-level security above still decides which rows).
grant usage on schema public to anon, authenticated;
grant select on public.phases, public.topics to anon, authenticated;
grant insert, update, delete on public.phases, public.topics to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.batches, public.enrolments, public.completions, public.signup_requests to authenticated;
grant insert on public.signup_requests to anon;
