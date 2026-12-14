# metaAcademy

metadatum's online training app for interns and, later, paying public learners.

The app runs in two modes:

- **Live mode** (when Supabase keys are set): real sign-ins, batches, learners added by email with an invite email, saved progress, and an admin dashboard on live data.
- **Demo mode** (no keys): the same screens on made-up sample data kept in the browser. The hosted preview uses this.

Not real yet: online payments (the public sign-up saves a request that an admin approves), real course links and quizzes, and GitHub milestone checks.

## Addresses in live mode

| Address  | Who        | What |
|----------|------------|------|
| `/`      | Learners   | Sign in, the day-by-day course, mark complete, progress, certificate |
| `/admin` | Admins     | Dashboard, batches, adding learners by email, access on/off, learner progress, sign-up requests |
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
4. Check **Table Editor**: you should see `phases`, `topics`, `profiles`, `batches`, `enrolments`, `completions` and `signup_requests`.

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
4. Click **Deploy**.
5. Production branch: this work is on branch `claude/project-thread-rythzc`. In Vercel **Settings > Git**, set **Production Branch** to that name (or merge it into `main` first and keep `main`). Then **Deployments > Redeploy**.
6. Copy your address (like `https://metaacademy.vercel.app`) into Supabase step 3.2.

Any time you change an environment variable in Vercel, redeploy so it takes effect.

### 6. Make yourself the first admin

1. Supabase **Authentication > Users > Add user > Create new user**: your email and a password. Tick "Auto Confirm User".
2. **SQL Editor**, run (with your email):

   ```sql
   update public.profiles set role = 'admin' where email = 'you@metadatum.in';
   ```
3. Open `https://<your address>/admin` and sign in.

To make another admin later, add them the same way and run the same line with their email.

### 7. Try a pilot run

1. In admin, **Batches > New batch**: name, start date, 22 days / 2 months / 3 months.
2. Open the batch and **Add learners by email**. Try it first with a second address of your own. Each person gets an invite email, sets a password and lands on the course.
3. Sign in as that learner at `/`, mark a topic complete, then check the admin dashboard and the learner's row.
4. Switch the learner's access off in the batch page; their next sign-in shows "access paused".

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

- Row-level security in the database: learners read and change only their own progress, see only their own batch, and can't mark topics while their access is off. Admins see and manage everything.
- Each batch is held to its seat count by the database.
- Invites are sent by `api/invite.js`, a Vercel server function. It checks the caller is an admin, adds the enrolment, and sends the Supabase invite. Adding someone again before they first sign in sends a fresh sign-in email.
- Public sign-ups go into `signup_requests`. Visitors can add a request but can't read any. Admins add or decline them under **Sign-ups**.

## Run it on your computer

```bash
npm install
cp .env.example .env.local   # fill in the two VITE_ values for live mode, or leave empty for the demo
npm run dev                  # http://localhost:5173
npm run build                # production build into dist/
npm run build:preview        # demo as one self-contained index.html in dist-preview/
```

The invite button needs the server function, which `npm run dev` doesn't run. Use `npx vercel dev` for that, or test invites on the deployed site.

## Where things live

- `supabase/migrations/`: tables, security rules and the curriculum seed
- `api/invite.js`: server function that adds learners and sends invites
- `src/LiveApp.jsx`: live mode (sign-in, set password, loading data per screen)
- `src/live.js`: Supabase client, data loading and the live actions
- `src/App.jsx`, `src/mockApi.js`: demo mode with sample data
- `src/data.js`: built-in curriculum, batch lengths and scheduling, sample data
- `src/Student.jsx`, `src/Admin.jsx`, `src/Public.jsx`: the three sides of the app
- `src/ui.jsx`, `src/styles.css`: shared pieces and styling
- `scripts/gen-seed.mjs`: regenerates the curriculum seed from `src/data.js`
