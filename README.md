# metaAcademy

metadatum's online training app for interns and, later, paying public learners.

The app runs in two modes:

- **Live mode** (when Supabase keys are set): real sign-ins, batches, learners added by email with an invite email, saved progress, and an admin dashboard on live data.
- **Demo mode** (no keys): the same screens on made-up sample data kept in the browser. The hosted preview uses this.

Also in live mode: a super admin manages staff roles (super admin, admin, mentor), imports interns from a list, sends password reset links, switches sign-ins off and on, and reads an audit log of every change. Admins start and end batches, topics open day by day across the batch's length, and each learner's GitHub project repo is checked every night for that day's milestone files and commits.

Not real yet: online payments (the public sign-up saves a request that an admin approves), real course links and quizzes. The milestone checks are placeholders to be edited (see "Repo milestone checks" below).

## Status (Dec 18, 2026)

Version 1.0.0. The code is ready to host; it isn't hosted yet. Going live needs the Supabase and Vercel setup below (steps 1 to 8), done by the owner, with keys entered only in those dashboards.

Before inviting real learners:

- Replace the placeholder course links, and the files each topic's repo milestone looks for (`topics.milestone_check`), with the final content.
- Connect a real mail sender (step 4); Supabase's built-in email won't reach interns.
- Online payments aren't built: public sign-ups wait for an admin to approve them, and the course fee shown is a placeholder.

`npm run check` runs the tests and a production build; GitHub Actions runs the same on every push (`.github/workflows/ci.yml`).

## Addresses in live mode

| Address  | Who        | What |
|----------|------------|------|
| `/`      | Learners   | Sign in, the day-by-day course, mark complete, progress, certificate |
| `/admin` | Staff      | Dashboard, batches, adding learners by email, access on/off, learner progress, sign-up requests. Super admins also get **People** and **Audit log**; mentors see everything read-only |
| `/join`  | Visitors   | Landing page and sign-up. No money is taken; the request waits for an admin |

## Going live: setup steps

You need a free Supabase account (database and sign-in) and a free Vercel account (hosting). Keys go only into the Supabase and Vercel dashboards. Never paste them into chat, a document or this repository.

### 1. Create the Supabase project

1. Go to [supabase.com](https://supabase.com), sign up and click **New project**.
2. Name it `metaacademy`, set a database password (save it in your password manager) and pick the region **Mumbai (ap-south-1)**. Free plan is fine.
3. Wait a minute for it to finish.

### 2. Create the tables

1. In the project, open **SQL Editor** and click **New query**.
2. Open `supabase/migrations/20261214000001_init.sql` from this repository, copy all of it, paste it in and click **Run**. It should say "Success. No rows returned".
3. Do the same with `supabase/migrations/20261214000002_seed_curriculum.sql`. This adds the 6 phases and 22 topics.
4. Do the same with `supabase/migrations/20261214000003_batch_status_pacing_repos.sql`. This adds batch start/end, day-by-day unlocking, the repo field and the milestone checks.
5. Do the same with `supabase/migrations/20261218000001_super_admin.sql`. This adds the super admin and mentor roles, switching sign-ins off, and the audit log. Run the files in this order, each once.
6. Check **Table Editor**: you should see `phases`, `topics`, `profiles`, `batches`, `enrolments`, `completions`, `signup_requests`, `repo_scans`, `milestone_results` and `audit_log`.

Already ran the first three before? Run only the fourth.

### 3. Sign-in settings

In **Authentication**:

1. **Sign In / Providers** (or **Providers > Email**): keep **Email** on. Turn **off** "Allow new users to sign up". Learners join only by invite; invites still work with this off.
2. **URL Configuration**: you fill this in after step 5, once you have the Vercel address:
   - **Site URL**: your Vercel address, for example `https://metaacademy.vercel.app`
   - **Redirect URLs**: add `https://metaacademy.vercel.app/**` (your address followed by `/**`).

### 4. Email sending (needed before inviting real learners)

Supabase's built-in email only sends to members of your Supabase team, and only a few emails an hour. For invites to reach interns, connect your own mail sender in **Authentication > Emails > SMTP Settings** (sometimes under **Project Settings > Authentication**):

- **Google Workspace** (metadatum already has it): host `smtp.gmail.com`, port `465`, user = the sending address, password = an app password for that account (Google Account > Security > App passwords; needs 2-step verification on). Google's normal daily sending limits apply.
- Or a free sender such as Resend or Brevo, using the SMTP details they give you.

Set the sender name to `metaAcademy`. Under **Email Templates** you can reword the **Invite user** and **Magic link** emails.

### 5. Put the app on Vercel

1. Go to [vercel.com](https://vercel.com), sign up with the **metafounder10** GitHub account, and click **Add New > Project**.
2. Import **metafounder10/metaAcademy**. Vercel detects Vite; leave the build settings as they are.
3. Before clicking Deploy, open **Environment Variables** and add these three. Copy the values from Supabase **Project Settings > API Keys** (older projects: **Project Settings > API**):

   | Name | Value | Notes |
   |------|-------|-------|
   | `VITE_SUPABASE_URL` | Project URL, like `https://abcd1234.supabase.co` | Public |
   | `VITE_SUPABASE_ANON_KEY` | The **anon** or **publishable** key | Public; safe in the browser |
   | `SUPABASE_SERVICE_ROLE_KEY` | The **service_role** or **secret** key | Secret. Tick "Sensitive". Used only by the server function that sends invites |

   Optional: `SITE_URL` = your live address, used in invite links (defaults to the address the admin is using).

   For the nightly repo check, add two more (see "Set up the repo check" below for how to make the token):

   | Name | Value | Notes |
   |------|-------|-------|
   | `GITHUB_TOKEN` | A fine-grained GitHub token, read-only, public repositories | Secret. Tick "Sensitive" |
   | `CRON_SECRET` | Any long random text, for example from a password manager's generator | Secret. Vercel sends it with the nightly run so nobody else can trigger it |
4. Click **Deploy**.
5. Production branch: keep `main` (Vercel's default). Work in progress lives on other branches and only goes live once merged into `main`.
6. Copy your address (like `https://metaacademy.vercel.app`) into Supabase step 3.2.

Any time you change an environment variable in Vercel, redeploy so it takes effect.

### 6. Make yourself the first super admin

This is the one step done by hand. After it, everyone else is added from the app.

1. Supabase **Authentication > Users > Add user > Create new user**: your email and a password. Tick "Auto Confirm User".
2. **SQL Editor**, run (with your email):

   ```sql
   update public.profiles set role = 'super_admin' where email = 'you@metadatum.in';
   ```
   (Already an admin from before? The same line works.)
3. Open `https://<your address>/admin` and sign in. You'll see **People** and **Audit log** in the menu.
4. In **People > Add staff**, add a second super admin (a co-founder, say). The app always keeps at least one super admin whose sign-in is on, so with two of you nobody gets locked out.

The audit log shows this first change as made from the "Supabase dashboard", since no one was signed in to the app.

### 7. Try a pilot run

1. In admin, **Batches > New batch**: name, start date, 22 days / 2 months / 3 months.
2. Open the batch and **Add learners by email**. Try it first with a second address of your own. Each person gets an invite email, sets a password and lands on the course.
3. Sign in as that learner at `/`, mark a topic complete, then check the admin dashboard and the learner's row.
4. Switch the learner's access off in the batch page; their next sign-in shows "access paused".

### 8. Set up the repo check

The app reads each learner's public GitHub repo once a night and marks the milestones it finds. It only reads; it never writes to a repo.

1. Make the token. Signed in to GitHub as **metafounder10**: **Settings > Developer settings > Personal access tokens > Fine-grained tokens > Generate new token**.
   - Name: `metaAcademy repo check`. Expiration: up to a year (put a reminder to renew it).
   - **Repository access: Public repositories (read-only)**. Add no permissions.
   - Generate, copy it once, and paste it straight into Vercel as `GITHUB_TOKEN`. Don't paste it anywhere else.
2. Add `CRON_SECRET` in Vercel (any long random text), then redeploy.
3. The schedule is in `vercel.json`: `0 17 * * *` UTC, which is about 10:30 PM India time. On Vercel's free plan a daily job runs once a day at some point within that hour.
4. To check right away, use **Check repos now** on the admin dashboard, a batch page or a learner. It runs the same check.
5. Interns must keep their project repos **public**. A private repo shows "Repo not found" in admin.

Without a token the check still runs, but GitHub allows only 60 reads an hour, which covers a handful of learners.

## Running a batch

- **New batch** starts as **Upcoming**. Its end date follows from the start date and length (22 days, 2 months = 60 days, 3 months = 90 days).
- **Start batch** on the batch page sets Day 1 (today by default) and opens the course to its learners. The dashboard reminds you when an upcoming batch's start date has passed.
- Topics open one at a time, spread evenly: on a 22-day batch one a day; on 2 or 3 months, roughly every 3 or 4 days. Learners can't mark a topic before its day. Dates follow India time.
- "Behind" is measured against the topics open so far: 1 to 2 topics behind shows "A little behind", 3 or more shows "Behind" and puts the learner under **Needs attention**.
- **End batch** locks learners out (their progress and milestones are kept) and stops repo checks for that batch. **Reopen** undoes it. Ending is manual; the dashboard flags running batches past their end date.

## Roles and the super admin

| Role | Can do |
|------|--------|
| Super admin | Everything an admin does, plus: **People** (give and take away staff roles, add staff, switch anyone's sign-in off and on, send password reset links), **Import interns** from a CSV or pasted list, and the **Audit log** |
| Admin | Runs batches and learners: new batches, start/end, add learners by email, access on/off, move learners, repos, sign-up requests |
| Mentor | Sees every batch, learner, progress and repo, but can't change anything |
| Learner | Takes the course in their batch |

- **Keep one super admin.** The database refuses any change (in the app or the SQL Editor) that would leave no super admin whose sign-in is on. Make someone else super admin first.
- **Sign-in off** blocks the person from signing in (a Supabase ban) and from reading any course data straight away (the database checks it on every request). Their progress, repo and batch place are kept. Switching it back on lets them in with their old password. Nobody can switch off their own sign-in.
- **Reset link**: Supabase emails the person a one-time link to set a new password. Nobody sees or sets the password for them; their old password works until they change it.
- **Import interns**: a CSV file (an `email` column and any name columns; a header line is fine) or one line per intern pasted in. The dialog shows who will be added, who is already in another batch and how many seats are free before anything is saved. Each new intern gets the normal invite email.
- **Audit log** (super admins only): role changes, staff invites, sign-ins off and on, reset links sent, learners added, moved, removed or paused, and imports, with who did it and when. Changes made directly in the database show as "Supabase dashboard". Nobody can edit or delete entries, not even through the API.
- These rules are enforced in the database (row-level security and functions) and in the server functions (`api/people.js`, `api/invite.js`), not only by hiding buttons.

## Repo milestone checks

Learners link their repo on their **Progress** page (or an admin adds it on the learner). Each night, for running batches, the app checks the milestones of topics that have opened and aren't found yet. Once found, a milestone stays found. Changing a learner's repo clears their results so the new repo is checked from scratch.

What each topic checks is in the `milestone_check` column of the `topics` table. The current values are placeholders. Edit them in **Table Editor > topics**, for example:

```json
{ "files": ["README.md", "docs/plan.md", "src/"], "min_commits": 8, "min_pull_requests": 1 }
```

- `files`: paths that must exist on the repo's main branch. `data/*.csv` matches any CSV in `data/`; `src/**/*.py` matches in any subfolder; a path ending in `/` means a folder with at least one file.
- `min_commits`: commits on the main branch. `min_pull_requests`: pull requests opened, merged or not.
- Leave the column empty for a topic with no repo milestone.

The checker is `api/scan-repos.js` with the rules in `lib/repoScan.js`; `npm test` runs its tests.

## Editing course content

Topics live in the `topics` table (Supabase **Table Editor > topics**). Changes show the next time a page loads.

- `title`, `summary`, `minutes`, `kinds` (`read`, `watch`, `do`, `quiz`), `milestone`: as shown in the course.
- `video_url`: a YouTube link plays inside the topic page; any other link opens in a new tab.
- `resources`: a list of links shown under "Material", for example:

  ```json
  [{ "label": "Git handbook", "url": "https://docs.github.com/en/get-started/using-git/about-git", "kind": "read", "mins": 20 }]
  ```

Keep the `id` values (`u1` to `u22`): learners' progress is stored against them.

## How access works

- Row-level security in the database: learners read and change only their own progress, see only their own batch, and can't mark topics while their access is off. Admins and super admins see and manage everything; mentors only read. Nobody can change their own role or sign-in from the browser: profiles accept only name changes from the app, and role and sign-in changes go through `api/people.js`.
- Each batch is held to its seat count by the database.
- Learners can open the course only while their batch is **running** and their access is on. Ended batches lock everyone in them out.
- Invites are sent by `api/invite.js`, a Vercel server function. It checks the caller is an admin or super admin (imports: super admin only), adds the enrolment, records them in the audit log, and sends the Supabase invite. Adding someone again before they first sign in sends a fresh sign-in email.
- Public sign-ups go into `signup_requests`. Visitors can add a request but can't read any. Admins add or decline them under **Sign-ups**.

## Run it on your computer

```bash
npm install
cp .env.example .env.local   # fill in the two VITE_ values for live mode, or leave empty for the demo
npm run dev                  # http://localhost:5173
npm run build                # production build into dist/
npm run build:preview        # demo as one self-contained index.html in dist-preview/
npm test                     # tests for the repo checker, the people functions and the demo's super admin rules
npm run test:db              # database tests: needs PostgreSQL 16 on this computer (psql, createdb); uses a throwaway database
```

`npm run test:db` loads the migrations into a scratch database with a stand-in for Supabase's `auth` schema, then checks the role and audit rules (who can change what, keeping one super admin, sign-in off, the audit log). Point it at a server with the usual `PGHOST`, `PGUSER` and `PGPASSWORD` variables; `TEST_DB` sets the database name (default `metaacademy_test`, dropped at the end).

The invite button needs the server function, which `npm run dev` doesn't run. Use `npx vercel dev` for that, or test invites on the deployed site.

## Where things live

- `supabase/migrations/`: tables, security rules and the curriculum seed
- `api/invite.js`: server function that adds learners and sends invites (and intern imports)
- `api/people.js`, `lib/people.js`, `lib/serverAuth.js`: super admin actions (roles, sign-in off/on, reset links, staff invites) and the caller checks shared by the server functions
- `api/scan-repos.js`, `lib/repoScan.js`: the nightly GitHub milestone check (also run by **Check repos now**)
- `vercel.json`: page routes, security headers and the nightly schedule
- `.github/workflows/ci.yml`: tests and build on every push
- `src/LiveApp.jsx`: live mode (sign-in, set password, loading data per screen)
- `src/live.js`: Supabase client, data loading and the live actions
- `src/App.jsx`, `src/mockApi.js`: demo mode with sample data
- `src/data.js`: built-in curriculum, batch lengths and scheduling, sample data
- `src/Student.jsx`, `src/Admin.jsx`, `src/Public.jsx`: the three sides of the app
- `src/People.jsx`, `src/interns.js`: super admin screens (People, Import interns, Audit log) and the intern list reader
- `tests/db/`: database tests (`npm run test:db`)
- `src/ui.jsx`, `src/styles.css`: shared pieces and styling
- `scripts/gen-seed.mjs`: regenerates the curriculum seed from `src/data.js`
