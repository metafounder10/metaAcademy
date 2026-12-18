# metaAcademy

metadatum's online training app for interns and, later, paying public learners.

The app runs in two modes:

- **Live mode** (when Supabase keys are set): real sign-ins by emailed code (no passwords), batches, learners added by email with an invite email, saved progress, and an admin dashboard on live data.
- **Demo mode** (no keys): the same screens on made-up sample data kept in the browser. The hosted preview uses this.

Also in live mode: a super admin manages staff roles (super admin, admin, mentor), imports interns from a list, switches sign-ins off and on, and reads an audit log of every change. Admins start and end batches, topics open day by day across the batch's length, and each learner's GitHub project repo is checked every night for that day's milestone files and commits.

Not real yet: online payments (the public sign-up saves a request that an admin approves), real course links and quizzes. The milestone checks are placeholders to be edited (see "Repo milestone checks" below).

## Status (Dec 18, 2026)

Version 1.1.0. Hosting: **Cloudflare Pages** for the screens and server functions, a small **Cloudflare Worker** for the nightly repo check, and **Supabase** for the database and sign-in. Everyone signs in with their email and a one-time code; there are no passwords.

Supabase project `metaAcademy` (Mumbai, free plan) exists and has all five migrations. The Cloudflare side isn't set up yet.

Before inviting real learners:

- Connect a real mail sender (step 3). Supabase's built-in email reaches only members of the Supabase team, a few emails an hour, so codes and invites won't reach interns without it.
- Add the code to the sign-in email template (step 2.3), or people get a link and no code.
- Replace the placeholder course links, and the files each topic's repo milestone looks for (`topics.milestone_check`), with the final content.
- Online payments aren't built: public sign-ups wait for an admin to approve them, and the course fee shown is a placeholder.

`npm run check` runs the tests and a production build; GitHub Actions runs the same on every push (`.github/workflows/ci.yml`).

## Addresses in live mode

| Address  | Who        | What |
|----------|------------|------|
| `/`      | Learners   | Sign in, the day-by-day course, mark complete, progress, certificate |
| `/admin` | Staff      | Dashboard, batches, adding learners by email, access on/off, learner progress, sign-up requests. Super admins also get **People** and **Audit log**; mentors see everything read-only |
| `/join`  | Visitors   | Landing page and sign-up. No money is taken; the request waits for an admin |

## How signing in works

1. The person types their email and taps **Email me a code**. The app calls Supabase `signInWithOtp` with `shouldCreateUser: false`, so only people the team has added get a code.
2. Supabase emails a one-time code (6 digits by default). They type it and tap **Sign in**; the app calls `verifyOtp`.
3. New learners and staff first get an **invite email**; one click on it signs them in. After that they sign in with a code.

A switched-off sign-in can't get past step 2. There is nothing to reset. Someone who can no longer reach their email can't sign in until their address is changed in Supabase (**Authentication > Users**).

## Going live: setup steps

You need the Supabase project and a free Cloudflare account. Keys go only into the Supabase and Cloudflare dashboards. Never paste them into chat, a document or this repository.

### 1. Supabase project and tables

Already done for metaAcademy (project ref `jozgpolwgqmeglwjoasg`). For a new project: create it (region **Mumbai (ap-south-1)**), then in **SQL Editor** run each file in `supabase/migrations/` once, in name order. Check **Table Editor**: you should see `phases`, `topics`, `profiles`, `batches`, `enrolments`, `completions`, `signup_requests`, `repo_scans`, `milestone_results` and `audit_log`.

### 2. Sign-in settings

In Supabase **Authentication**:

1. **Sign In / Providers > Email**: keep **Email** on. Turning **off** "Allow new users to sign up" is recommended (the app never creates accounts at sign-in; invites still work with it off). The email OTP expiry and length are here too; the app takes 6 to 10 digits.
2. **URL Configuration**, once you have the Cloudflare address (step 4):
   - **Site URL**: for example `https://metaacademy.pages.dev`
   - **Redirect URLs**: add `https://metaacademy.pages.dev/**` (your address followed by `/**`).
3. **Emails > Templates > Magic Link**: this is the sign-in email. Put the code in it, for example:

   ```html
   <h2>Your metaAcademy sign-in code</h2>
   <p>Your code is <b>{{ .Token }}</b>. It works once.</p>
   ```

   Keep `{{ .ConfirmationURL }}` in it too if you'd like the email to have a one-click link as well. In **Invite user**, keep the link and add a line such as "After this, sign in at metaAcademy with your email and a code we send you."

### 3. Email sending (needed before inviting real learners)

Connect your own mail sender in **Authentication > Emails > SMTP Settings**:

- **Google Workspace**: host `smtp.gmail.com`, port `465`, user = the sending address, password = an app password for that account (Google Account > Security > App passwords; needs 2-step verification on). Google's daily sending limits apply.
- Or a sender such as Resend or Brevo, using the SMTP details they give you.

Set the sender name to `metaAcademy`. Then raise the email rate limit under **Authentication > Rate Limits** to fit a batch (every sign-in is one email).

### 4. Put the app on Cloudflare Pages

1. In Cloudflare: **Workers & Pages > Create > Pages > Connect to Git**, and pick **metafounder10/metaAcademy** (Cloudflare asks to install its GitHub app on that repository).
2. Build settings: production branch **main**, framework preset **Vite** (or none), build command `npm run build`, output directory `dist`. Cloudflare picks up the server functions in `functions/` by itself.
3. **Environment variables** (Settings > Variables and Secrets, for Production). Copy Supabase values from **Project Settings > API Keys**:

   | Name | Type | Value |
   |------|------|-------|
   | `VITE_SUPABASE_URL` | Text | Project URL, `https://jozgpolwgqmeglwjoasg.supabase.co` |
   | `VITE_SUPABASE_ANON_KEY` | Text | The **anon** or **publishable** key; safe in the browser |
   | `SUPABASE_SERVICE_ROLE_KEY` | **Secret** | The **service_role** or **secret** key. Server functions only |
   | `CRON_SECRET` | **Secret** | Any long random text from a password manager's generator. The nightly job sends it |
   | `GITHUB_TOKEN` | **Secret** | Read-only GitHub token for the repo check (step 6) |
   | `NODE_VERSION` | Text | `22` |

   Optional: `SITE_URL` (your live address, used in email links; defaults to the address in use), `EMAILS_PER_REQUEST` and `REPOS_PER_REQUEST` (see "Cloudflare free plan limits").
4. **Save and Deploy**. Your address is shown on the project, like `https://metaacademy.pages.dev` (Cloudflare adds a suffix if the name is taken). Put it in Supabase step 2.2.
5. Every push to `main` deploys again; other branches get their own preview addresses. After changing a variable, redeploy so it takes effect.

Security headers for the screens are in `public/_headers`; the server functions set the same headers themselves.

### 5. Make yourself the first super admin

1. Supabase **Authentication > Users > Add user > Create new user**: your email, no password, tick "Auto Confirm User".
2. **SQL Editor**, run (with your email):

   ```sql
   update public.profiles set role = 'super_admin' where email = 'you@themetadatum.com';
   ```
3. Open `https://<your address>/admin`, type your email and sign in with the code. You'll see **People** and **Audit log**.
4. In **People > Add staff**, add admins and a second super admin. The app always keeps at least one super admin whose sign-in is on.

The audit log shows this first change as made from the "Supabase dashboard".

### 6. Set up the repo check

The app reads each learner's public GitHub repo once a night and marks the milestones it finds. It only reads.

1. Make the token. Signed in to GitHub as **metafounder10**: **Settings > Developer settings > Personal access tokens > Fine-grained tokens > Generate new token**. Name `metaAcademy repo check`, expiry up to a year, **Repository access: Public repositories (read-only)**, no permissions. Paste it straight into Cloudflare as `GITHUB_TOKEN`.
2. Cloudflare Pages can't run scheduled jobs, so a small Worker in `workers/scan-cron/` does it. It holds no Supabase or GitHub key; it calls the app's `/api/scan-repos` with `CRON_SECRET`. On your computer, with Node 20+:

   ```bash
   cd workers/scan-cron
   # edit SITE_URL in wrangler.toml if your address isn't https://metaacademy.pages.dev
   npx wrangler@4 login
   npx wrangler@4 deploy
   npx wrangler@4 secret put CRON_SECRET   # paste the same value as in the Pages project
   ```

   The schedule in `wrangler.toml` is `0 17 * * *` UTC, about 10:30 PM India time. Its runs show under the Worker's **Logs**.
3. To check right away, use **Check repos now** on the admin dashboard, a batch page or a learner.
4. Interns must keep their project repos **public**. A private repo shows "Repo not found" in admin.

### 7. Try a pilot run

1. In admin, **Batches > New batch**: name, start date, 22 days / 2 months / 3 months.
2. Open the batch and **Add learners by email**. Try it first with a second address of your own: the invite email signs you straight in, and next time you sign in with a code.
3. As that learner at `/`, mark a topic complete, then check the admin dashboard and the learner's row.
4. Switch the learner's access off on the batch page; their next visit shows "access paused".

## Cloudflare free plan limits

On Cloudflare's free plan one server request may make at most 50 calls to other services (Supabase, GitHub) and 100,000 requests a day across the account. The app is built to fit:

- **Invites**: one request adds at most 8 addresses (each needs up to 4 calls). The app sends longer lists, and intern imports, in groups of 8; an import shows in the audit log as "part 1 of 5" and so on.
- **Repo check**: one request checks at most 6 repos (each needs up to 5 calls) and says where to carry on. **Check repos now** and the nightly Worker keep calling until everyone is done. The Worker stops after 45 requests (about 270 repos) a night.
- On the Workers Paid plan these limits are much higher: set `EMAILS_PER_REQUEST` (up to 200) and `REPOS_PER_REQUEST` in the Pages variables. The app itself still sends invites 8 at a time.

## Running a batch

- **New batch** starts as **Upcoming**. Its end date follows from the start date and length (22 days, 2 months = 60 days, 3 months = 90 days).
- **Start batch** on the batch page sets Day 1 (today by default) and opens the course to its learners. The dashboard reminds you when an upcoming batch's start date has passed.
- Topics open one at a time, spread evenly: on a 22-day batch one a day; on 2 or 3 months, roughly every 3 or 4 days. Learners can't mark a topic before its day. Dates follow India time.
- "Behind" is measured against the topics open so far: 1 to 2 topics behind shows "A little behind", 3 or more shows "Behind" and puts the learner under **Needs attention**.
- **End batch** locks learners out (their progress and milestones are kept) and stops repo checks for that batch. **Reopen** undoes it. Ending is manual; the dashboard flags running batches past their end date.

## Roles and the super admin

| Role | Can do |
|------|--------|
| Super admin | Everything an admin does, plus: **People** (give and take away staff roles, add staff, switch anyone's sign-in off and on), **Import interns** from a CSV or pasted list, and the **Audit log** |
| Admin | Runs batches and learners: new batches, start/end, add learners by email, access on/off, move learners, repos, sign-up requests |
| Mentor | Sees every batch, learner, progress and repo, but can't change anything |
| Learner | Takes the course in their batch |

- **Keep one super admin.** The database refuses any change (in the app or the SQL Editor) that would leave no super admin whose sign-in is on. Make someone else super admin first.
- **Sign-in off** blocks the person from signing in (a Supabase ban) and from reading any course data straight away (the database checks it on every request). Their progress, repo and batch place are kept. Switching it back on lets them sign in with a code again. Nobody can switch off their own sign-in.
- **No passwords**: everyone signs in with an emailed code, so there are no reset links. (Older audit entries may still show "Password reset link sent".)
- **Import interns**: a CSV file (an `email` column and any name columns; a header line is fine) or one line per intern pasted in. The dialog shows who will be added, who is already in another batch and how many seats are free before anything is saved. Each new intern gets the normal invite email. Lists are sent 8 addresses per request, and each request is one audit entry.
- **Audit log** (super admins only): role changes, staff invites, sign-ins off and on, learners added, moved, removed or paused, and imports, with who did it and when. Changes made directly in the database show as "Supabase dashboard". Nobody can edit or delete entries, not even through the API.
- These rules are enforced in the database (row-level security and functions) and in the server functions (`functions/api/people.js`, `functions/api/invite.js`), not only by hiding buttons.

## Repo milestone checks

Learners link their repo on their **Progress** page (or an admin adds it on the learner). Each night, for running batches, the app checks the milestones of topics that have opened and aren't found yet. Once found, a milestone stays found. Changing a learner's repo clears their results so the new repo is checked from scratch.

What each topic checks is in the `milestone_check` column of the `topics` table. The current values are placeholders. Edit them in **Table Editor > topics**, for example:

```json
{ "files": ["README.md", "docs/plan.md", "src/"], "min_commits": 8, "min_pull_requests": 1 }
```

- `files`: paths that must exist on the repo's main branch. `data/*.csv` matches any CSV in `data/`; `src/**/*.py` matches in any subfolder; a path ending in `/` means a folder with at least one file.
- `min_commits`: commits on the main branch. `min_pull_requests`: pull requests opened, merged or not.
- Leave the column empty for a topic with no repo milestone.

The checker is `functions/api/scan-repos.js` and `lib/scan.js`, with the rules in `lib/repoScan.js`; `npm test` runs its tests.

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

- Row-level security in the database: learners read and change only their own progress, see only their own batch, and can't mark topics while their access is off. Admins and super admins see and manage everything; mentors only read. Nobody can change their own role or sign-in from the browser: profiles accept only name changes from the app, and role and sign-in changes go through `functions/api/people.js`.
- Each batch is held to its seat count by the database.
- Learners can open the course only while their batch is **running** and their access is on. Ended batches lock everyone in them out.
- Invites are sent by `functions/api/invite.js`, a Cloudflare Pages Function (logic in `lib/invite.js`). It checks the caller is an admin or super admin (imports: super admin only), adds the enrolment, records them in the audit log, and sends the Supabase invite. Adding someone again before they first sign in sends a fresh sign-in email.
- Public sign-ups go into `signup_requests`. Visitors can add a request but can't read any. Admins add or decline them under **Sign-ups**.

## Run it on your computer

```bash
npm install
cp .env.example .env.local   # fill in the two VITE_ values for live mode, or leave empty for the demo
npm run dev                  # http://localhost:5173
npm run build                # production build into dist/
npm run build:preview        # demo as one self-contained index.html in dist-preview/
npm test                     # tests for the server functions, the repo checker, sign-in messages and the demo's super admin rules
npm run test:db              # database tests: needs PostgreSQL 16 on this computer (psql, createdb); uses a throwaway database
```

`npm run test:db` loads the migrations into a scratch database with a stand-in for Supabase's `auth` schema, then checks the role and audit rules (who can change what, keeping one super admin, sign-in off, the audit log). Point it at a server with the usual `PGHOST`, `PGUSER` and `PGPASSWORD` variables; `TEST_DB` sets the database name (default `metaacademy_test`, dropped at the end).

The server functions don't run under `npm run dev`. To run them locally with Cloudflare's runtime: put the server values in a `.dev.vars` file (same names as step 4; it is git-ignored), then `npm run build && npx wrangler@4 pages dev dist`. Or test on a preview deployment.

## Where things live

- `supabase/migrations/`: tables, security rules, the curriculum seed and the function grants (in the order they run)
- `functions/api/invite.js`, `lib/invite.js`: adds learners and sends invites (and intern imports)
- `functions/api/people.js`, `lib/people.js`: super admin actions (roles, sign-in off/on, staff invites)
- `functions/api/scan-repos.js`, `lib/scan.js`, `lib/repoScan.js`: the GitHub milestone check, a few repos per request
- `lib/serverAuth.js`, `lib/http.js`: caller checks and responses shared by the server functions
- `workers/scan-cron/`: the nightly Worker that runs the repo check
- `public/_headers`: security and caching headers for the screens
- `.github/workflows/ci.yml`: tests and build on every push
- `src/SignIn.jsx`, `src/authMessages.js`: the email-and-code sign-in (live and demo)
- `src/LiveApp.jsx`: live mode (sign-in, loading data per screen)
- `src/live.js`, `src/batching.js`: Supabase client, data loading, the live actions and splitting big jobs into small requests
- `src/App.jsx`, `src/mockApi.js`: demo mode with sample data
- `src/data.js`: built-in curriculum, batch lengths and scheduling, sample data
- `src/Student.jsx`, `src/Admin.jsx`, `src/Public.jsx`: the three sides of the app
- `src/People.jsx`, `src/interns.js`: super admin screens (People, Import interns, Audit log) and the intern list reader
- `tests/`: `npm test`; `tests/db/`: database tests (`npm run test:db`)
- `src/ui.jsx`, `src/styles.css`: shared pieces and styling
- `scripts/gen-seed.mjs`: regenerates the curriculum seed from `src/data.js`
