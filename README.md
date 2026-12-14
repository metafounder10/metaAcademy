# metaAcademy

metadatum's online training app for interns and, later, paying public learners.

This branch holds a **UI-only demo**: all data is made up and lives in the browser. There is no backend, no real course content, no email sending and no real payments yet.

## What's in the demo

Use the bar at the top to switch between the three views.

- **Learner**: sign-in, the full day-by-day course (22 topics in 6 phases), topic pages with a video placeholder, steps and materials, *Mark as complete*, project milestones, a progress page and a certificate that unlocks at 100%.
- **Admin**: separate sign-in, dashboard (learners, batches, average progress, who is behind, where learners are by phase, recent activity, web sign-ups), batches (100 seats each, created with a 22-day, 2-month or 3-month length), batch page (change the length, see the day-by-day plan, add learners by email, turn access on or off), all-learners table with filters, learner detail, sign-ups and payments.
- **New visitor**: public landing page, sign-up, mock payment (UPI, card, net banking) and confirmation; the new learner is added to an open batch and shows up on the admin side.

*Reset demo* puts the sample data back.

## Run it

```bash
npm install
npm run dev            # local dev server
npm run build          # normal build into dist/
npm run build:preview  # one self-contained index.html in dist-preview/
```

## Where things live

- `src/data.js`: curriculum, batch lengths and scheduling, sample batches and learners
- `src/Student.jsx`, `src/Admin.jsx`, `src/Public.jsx`: the three sides of the app
- `src/ui.jsx`: shared pieces (icons, progress ring, bars, modal)
- `src/styles.css`: all styling, light and dark
