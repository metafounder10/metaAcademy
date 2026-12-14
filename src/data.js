// Sample data for the demo. Every name, email and figure here is made up.
// Real course content and a backend come later; the shapes below are what they will fill.

export const PHASES = [
  { id: 'onb', name: 'Company onboarding', color: '#4fb3e8' },
  { id: 'ai', name: 'AI and the command line', color: '#7c6cf0' },
  { id: 'code', name: 'Code and Git', color: '#16a3a0' },
  { id: 'data', name: 'Data engineering basics', color: '#e8a21a' },
  { id: 'build', name: 'Build with Claude', color: '#ff7a1a' },
  { id: 'cap', name: 'Capstone and certificate', color: '#e0457b' },
]

// One unit = one day on the 22-day plan. Longer plans spread the same units out.
const U = (phase, title, summary, mins, kinds, milestone) => ({ phase, title, summary, mins, kinds, milestone })
const RAW = [
  U('onb', 'Welcome to metadatum', 'Who we are, what we build, how the team works and what your 22 days look like.', 60, ['read', 'watch']),
  U('onb', 'Set up your workspace', 'Laptop, accounts, Google Drive and how we keep files in order.', 90, ['do', 'watch']),
  U('onb', 'Gmail, signature and writing emails', 'Set your signature and write clear, short work emails.', 75, ['read', 'do']),
  U('ai', 'ChatGPT and Claude as a learning tool', 'Ask good questions, check answers and learn faster with AI.', 90, ['watch', 'do']),
  U('ai', 'Command line basics', 'Move around folders, run commands and read errors without panic.', 90, ['watch', 'do']),
  U('code', 'Python basics I', 'Variables, types, lists and loops.', 120, ['watch', 'do']),
  U('code', 'Python basics II', 'Functions, files and small scripts.', 120, ['watch', 'do']),
  U('code', 'Git and GitHub', 'Commits, pushes and your first repository.', 90, ['watch', 'do'], 'Repo created and first commit pushed'),
  U('code', 'Branches and pull requests', 'Work on a branch, open a pull request and take review.', 90, ['watch', 'do'], 'First pull request opened'),
  U('code', 'Project kickoff: Client Hub', 'Meet the app you will build, read its spec and plan your days.', 90, ['read', 'do'], 'Project plan committed'),
  U('data', 'SQL fundamentals', 'Select, filter, join and group.', 120, ['watch', 'do'], 'Database schema committed'),
  U('data', 'Working with pandas', 'Load, clean and reshape tables in Python.', 120, ['watch', 'do'], 'Sample data loaded'),
  U('data', 'ETL pipelines', 'Extract, transform and load, step by step.', 120, ['watch', 'do'], 'First pipeline runs'),
  U('data', 'Data modelling', 'Tables, keys and how data fits together.', 90, ['read', 'do'], 'Data model documented'),
  U('build', 'Building with Claude: prompts and specs', 'Turn an idea into a spec Claude can build from, within free-plan limits.', 90, ['watch', 'do'], 'Feature spec written'),
  U('build', 'Build: screens', 'Build the main screens of your Client Hub feature.', 150, ['do'], 'Screens running'),
  U('build', 'Build: data layer', 'Connect your screens to real data.', 150, ['do'], 'Data connected'),
  U('build', 'Build: put it together', 'Join the parts and fix what breaks.', 150, ['do'], 'Feature works end to end'),
  U('build', 'Testing and review', 'Test your feature and get it reviewed.', 120, ['do', 'read'], 'Review passed'),
  U('cap', 'Capstone demo', 'Show your working app to the team.', 90, ['do'], 'Demo recorded'),
  U('cap', 'Final assessment', 'Multiple-choice questions across everything you covered.', 60, ['quiz']),
  U('cap', 'Certificate', 'Wrap up, feedback and your metaAcademy certificate.', 30, ['read']),
]
export const UNITS = RAW.map((u, i) => ({ ...u, id: 'u' + (i + 1), n: i + 1 }))

export const DURATIONS = [
  { id: 'd22', label: '22 days', days: 22, note: 'One topic a day, full time' },
  { id: 'm2', label: '2 months', days: 60, note: 'About one topic every 2.7 days' },
  { id: 'm3', label: '3 months', days: 90, note: 'About one topic every 4 days, part time' },
]
export const durationOf = id => DURATIONS.find(d => d.id === id) || DURATIONS[0]

// Spread the same units over the batch's length: returns the start date of each unit.
export function schedule(startISO, durationId) {
  const { days } = durationOf(durationId)
  const [y, m, d] = startISO.split('-').map(Number)
  const step = days / UNITS.length
  return UNITS.map((u, i) => new Date(y, m - 1, d + Math.floor(i * step)))
}

export const fmtDate = (dt, opt = { day: 'numeric', month: 'short' }) => dt.toLocaleDateString('en-IN', opt)
export const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const today = () => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()) }
export const isoOf = dt => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
const addDays = (dt, n) => new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + n)

// Seeded random so the sample stays the same on every load.
function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647 }

const FIRST = ['Aarav', 'Diya', 'Karthik', 'Meera', 'Rohan', 'Sneha', 'Vikram', 'Ananya', 'Arjun', 'Kavya', 'Nikhil', 'Priya', 'Rahul', 'Divya', 'Siddharth', 'Lakshmi', 'Harish', 'Nandini', 'Varun', 'Pooja', 'Ashwin', 'Keerthana', 'Gokul', 'Shruti', 'Manoj', 'Ishita', 'Surya', 'Revathi', 'Dinesh', 'Aishwarya', 'Prakash', 'Janani', 'Vignesh', 'Swathi', 'Naveen', 'Bhavya']
const LAST = ['Kumar', 'Raman', 'Iyer', 'Nair', 'Sharma', 'Reddy', 'Pillai', 'Menon', 'Das', 'Rao', 'Subramanian', 'Krishnan', 'Joseph', 'Patel', 'Bose', 'Mehta', 'Gupta', 'Varma']

export const SEATS = 100

export const BATCH_SEED = [
  { id: 'b1', name: 'Interns · December 2026', kind: 'Intern', start: -9, duration: 'd22', enrolled: 14 },
  { id: 'b2', name: 'Public cohort 1', kind: 'Public', start: -38, duration: 'm2', enrolled: 92 },
  { id: 'b3', name: 'Public cohort 2', kind: 'Public', start: -12, duration: 'm3', enrolled: 47 },
  { id: 'b4', name: 'Interns · November 2026', kind: 'Intern', start: -40, duration: 'd22', enrolled: 9 },
]

function makeStudents(batch, startDate, r) {
  const sched = schedule(isoOf(startDate), batch.duration)
  const t = today()
  const due = Math.max(0, sched.filter(dt => dt <= t).length) // units scheduled so far
  return Array.from({ length: batch.enrolled }, (_, i) => {
    const f = FIRST[Math.floor(r() * FIRST.length)], l = LAST[Math.floor(r() * LAST.length)]
    const pace = r()
    let done = Math.round(due * (0.55 + pace * 0.6))
    if (pace < 0.08) done = Math.max(0, due - 6) // a few far behind
    done = Math.max(0, Math.min(UNITS.length, done))
    const invited = batch.id === 'b1' && i >= batch.enrolled - 2
    const lastActive = isoOf(addDays(t, -Math.floor(r() * (pace < 0.15 ? 6 : 2))))
    const quiz = done >= 21 ? 60 + Math.floor(r() * 38) : null
    return {
      id: `${batch.id}-s${i + 1}`,
      batch: batch.id,
      name: `${f} ${l}`,
      email: `${f}.${l}${i + 1}`.toLowerCase() + '@example.com',
      done: invited ? 0 : done,
      status: invited ? 'Invited' : 'Active',
      access: true,
      lastActive: invited ? null : lastActive,
      quiz,
    }
  })
}

export function seed() {
  const r = rng(20261214)
  const t = today()
  const batches = BATCH_SEED.map(b => ({ id: b.id, name: b.name, kind: b.kind, start: isoOf(addDays(t, b.start)), duration: b.duration, seats: SEATS, open: b.id === 'b3' }))
  const students = BATCH_SEED.flatMap(b => makeStudents(b, addDays(t, b.start), r))
  // The learner signed in on the student side of the demo.
  const myDone = ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8', 'u9', 'u10', 'u11', 'u12']
  const me = { id: 'me', batch: 'b2', name: 'Kavya Raman', email: 'kavya.raman@example.com', done: myDone.length, status: 'Active', access: true, lastActive: isoOf(t), quiz: null }
  students.unshift(me)
  return { batches, students, myDone, signups: [
    { name: 'Farhan Ali', email: 'farhan.ali@example.com', batch: 'b3', amount: 4999, mins: 12 },
    { name: 'Ritika Sen', email: 'ritika.sen@example.com', batch: 'b3', amount: 4999, mins: 47 },
    { name: 'Joel Mathew', email: 'joel.mathew@example.com', batch: 'b3', amount: 4999, mins: 95 },
  ] }
}

export const PRICE = 4999
export const milestoneOf = done => {
  const last = UNITS.slice(0, done).reverse().find(u => u.milestone)
  return last ? last.milestone : 'Not started on the project yet'
}
export const currentUnit = done => UNITS[Math.min(done, UNITS.length - 1)]
// Same two facts from a set of finished topic ids, for learners who skip around.
export const nextIn = doneSet => UNITS.find(u => !doneSet.has(u.id)) || null
export const milestoneIn = doneSet => {
  const last = [...UNITS].reverse().find(u => u.milestone && doneSet.has(u.id))
  return last ? last.milestone : 'Not started on the project yet'
}
export const pct = done => Math.round((done / UNITS.length) * 100)

// Where a learner stands against their batch's schedule.
export function paceOf(student, batch) {
  if (student.status === 'Invited') return { label: 'Invited', tone: 'muted' }
  const due = schedule(batch.start, batch.duration).filter(dt => dt <= today()).length
  const diff = student.done - due
  if (student.done >= UNITS.length) return { label: 'Finished', tone: 'good' }
  if (diff >= 1) return { label: 'Ahead', tone: 'good' }
  if (diff <= -3) return { label: 'Behind', tone: 'bad' }
  return { label: 'On track', tone: 'ok' }
}
