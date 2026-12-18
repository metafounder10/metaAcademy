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
// What the daily GitHub check looks for at each milestone (placeholders; same as migration 3).
const CHECKS = {
  u8: { files: ['README.md'], min_commits: 1 },
  u9: { min_pull_requests: 1 },
  u10: { files: ['docs/plan.md'] },
  u11: { files: ['db/schema.sql'] },
  u12: { files: ['data/*.csv'] },
  u13: { files: ['pipeline/*.py'] },
  u14: { files: ['docs/data-model.md'] },
  u15: { files: ['docs/spec.md'] },
  u16: { files: ['src/'], min_commits: 8 },
  u17: { files: ['src/'], min_commits: 12 },
  u18: { files: ['tests/'], min_commits: 15 },
  u19: { min_pull_requests: 2 },
  u20: { files: ['docs/demo.md'] },
}
export const UNITS = RAW.map((u, i) => ({ ...u, id: 'u' + (i + 1), n: i + 1, check: CHECKS['u' + (i + 1)] || null }))

// "README.md · 1 commit · 1 pull request": what a milestone check looks for, in words.
export function describeCheck(c) {
  if (!c) return ''
  const out = [...(c.files || []).map(f => (f.endsWith('/') ? `a ${f} folder` : f))]
  if (c.min_commits) out.push(`at least ${c.min_commits} commit${c.min_commits > 1 ? 's' : ''}`)
  if (c.min_pull_requests) out.push(`${c.min_pull_requests} pull request${c.min_pull_requests > 1 ? 's' : ''}`)
  return out.join(' · ')
}

export const DURATIONS = [
  { id: 'd22', label: '22 days', days: 22, note: 'One topic a day, full time' },
  { id: 'm2', label: '2 months', days: 60, note: 'About one topic every 2.7 days' },
  { id: 'm3', label: '3 months', days: 90, note: 'About one topic every 4 days, part time' },
]
export const durationOf = id => DURATIONS.find(d => d.id === id) || DURATIONS[0]

// Spread the same units over the batch's length: returns the day each unit opens.
// Unit i (0-based) opens on day 1 + floor(i * days / units). The database's topic_unlock_date() uses the same rule.
export function schedule(startISO, durationId) {
  const { days } = durationOf(durationId)
  const [y, m, d] = startISO.split('-').map(Number)
  return UNITS.map((u, i) => new Date(y, m - 1, d + Math.floor((i * days) / UNITS.length)))
}
// Last day of the programme (day 1 is the start date).
export const endOf = b => { const [y, m, d] = b.start.split('-').map(Number); return new Date(y, m - 1, d + durationOf(b.duration).days - 1) }

export const fmtDate = (dt, opt = { day: 'numeric', month: 'short' }) => dt.toLocaleDateString('en-IN', opt)
export const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
export const today = () => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()) }
export const isoOf = dt => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
export const addDays = (dt, n) => new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + n)

// Seeded random so the sample stays the same on every load.
function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647 }

const FIRST = ['Aarav', 'Diya', 'Karthik', 'Meera', 'Rohan', 'Sneha', 'Vikram', 'Ananya', 'Arjun', 'Kavya', 'Nikhil', 'Priya', 'Rahul', 'Divya', 'Siddharth', 'Lakshmi', 'Harish', 'Nandini', 'Varun', 'Pooja', 'Ashwin', 'Keerthana', 'Gokul', 'Shruti', 'Manoj', 'Ishita', 'Surya', 'Revathi', 'Dinesh', 'Aishwarya', 'Prakash', 'Janani', 'Vignesh', 'Swathi', 'Naveen', 'Bhavya']
const LAST = ['Kumar', 'Raman', 'Iyer', 'Nair', 'Sharma', 'Reddy', 'Pillai', 'Menon', 'Das', 'Rao', 'Subramanian', 'Krishnan', 'Joseph', 'Patel', 'Bose', 'Mehta', 'Gupta', 'Varma']

export const SEATS = 100

export const BATCH_SEED = [
  { id: 'b1', name: 'Interns · December 2026', kind: 'Intern', start: -9, duration: 'd22', enrolled: 14, status: 'running' },
  { id: 'b2', name: 'Public cohort 1', kind: 'Public', start: -38, duration: 'm2', enrolled: 92, status: 'running' },
  { id: 'b3', name: 'Public cohort 2', kind: 'Public', start: -12, duration: 'm3', enrolled: 47, status: 'running' },
  { id: 'b4', name: 'Interns · November 2026', kind: 'Intern', start: -40, duration: 'd22', enrolled: 9, status: 'ended' },
  { id: 'b5', name: 'Interns · January 2027', kind: 'Intern', start: 19, duration: 'd22', enrolled: 6, status: 'upcoming' },
]

// Which topics have opened for a batch today. Nothing opens before an admin starts the batch;
// an ended batch keeps everything open for reading but learners can't change progress.
export function opened(batch, on = today()) {
  if (!batch || batch.status === 'upcoming') return 0
  if (batch.status === 'ended') return UNITS.length
  return schedule(batch.start, batch.duration).filter(dt => dt <= on).length
}
export const isOpen = (batch, unitIndex) => unitIndex < opened(batch)
// Day of the programme today (1-based), or null when the batch is not running.
export function dayOf(batch) {
  if (!batch || batch.status !== 'running') return null
  const d = Math.round((today() - parseISO(batch.start)) / 864e5) + 1
  return d < 1 ? null : d
}

const fakeSha = r => Array.from({ length: 7 }, () => '0123456789abcdef'[Math.floor(r() * 16)]).join('')
const MSGS = ['Add client list screen', 'Fix date filter', 'Load sample clients', 'Write data model notes', 'Add tests for invoices', 'Tidy README', 'Connect screens to the database', 'Add pipeline step']

function makeStudents(batch, startDate, r) {
  const t = today()
  const due = opened(batch)
  return Array.from({ length: batch.enrolled }, (_, i) => {
    const f = FIRST[Math.floor(r() * FIRST.length)], l = LAST[Math.floor(r() * LAST.length)]
    const pace = r()
    let done = Math.round(due * (0.78 + pace * 0.3))
    if (pace < 0.08) done = Math.max(0, due - 6) // a few far behind
    done = Math.max(0, Math.min(due, done))
    const invited = batch.status === 'upcoming' || (batch.id === 'b1' && i >= batch.enrolled - 2)
    const lastActive = isoOf(addDays(t, -Math.floor(r() * (pace < 0.15 ? 6 : 2))))
    const quiz = done >= 21 ? 60 + Math.floor(r() * 38) : null
    const s = {
      id: `${batch.id}-s${i + 1}`,
      batch: batch.id,
      name: `${f} ${l}`,
      email: `${f}.${l}${i + 1}`.toLowerCase() + '@example.com',
      done: invited ? 0 : done,
      status: invited ? 'Invited' : 'Active',
      access: true,
      lastActive: invited ? null : lastActive,
      quiz,
      repo: null, scan: null, ms: {},
    }
    // Sample project repos: most learners have linked one; milestones are found for topics they finished, with a few gaps.
    if (!invited && due >= 8 && r() > 0.1) {
      s.repo = `${f}${l[0]}${i + 1}`.toLowerCase() + '/client-hub'
      const found = UNITS.slice(0, done).filter(u => u.check && r() > 0.12)
      const commits = 2 + found.length * 3 + Math.floor(r() * 4)
      s.scan = { checkedAt: new Date(t.getTime() - 3600e3 * (6 + Math.floor(r() * 10))).toISOString(), ok: true, error: null, commits, lastCommitAt: addDays(t, -Math.floor(r() * (pace < 0.15 ? 7 : 3))).toISOString(), lastCommitSha: fakeSha(r), lastCommitMsg: MSGS[Math.floor(r() * MSGS.length)] }
      for (const u of UNITS.slice(0, due).filter(x => x.check)) {
        const ok = found.includes(u)
        s.ms[u.id] = ok ? { done: true, doneAt: s.scan.checkedAt, detail: null } : { done: false, doneAt: null, detail: `Missing ${describeCheck(u.check)}` }
      }
      if (r() < 0.04) s.scan = { ...s.scan, ok: false, error: 'Repo not found. Check the name, or make the repo public (or give the checker access).' }
    }
    return s
  })
}

export function seed() {
  const r = rng(20261214)
  const t = today()
  const batches = BATCH_SEED.map(b => ({ id: b.id, name: b.name, kind: b.kind, start: isoOf(addDays(t, b.start)), duration: b.duration, seats: SEATS, open: b.id === 'b3' || b.id === 'b5', status: b.status }))
  const students = BATCH_SEED.flatMap(b => makeStudents({ ...b, ...batches.find(x => x.id === b.id) }, addDays(t, b.start), r))
  // The learner signed in on the student side of the demo.
  const myDone = ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8', 'u9', 'u10', 'u11', 'u12', 'u13', 'u14']
  const checked = new Date(t.getTime() - 5 * 3600e3).toISOString()
  const myMs = { u8: { done: true, doneAt: checked }, u9: { done: true, doneAt: checked }, u10: { done: true, doneAt: checked }, u11: { done: true, doneAt: checked }, u12: { done: true, doneAt: checked }, u13: { done: false, detail: 'Missing pipeline/*.py' }, u14: { done: false, detail: 'Missing docs/data-model.md' } }
  const me = { id: 'me', batch: 'b2', name: 'Kavya Raman', email: 'kavya.raman@example.com', done: myDone.length, status: 'Active', access: true, lastActive: isoOf(t), quiz: null,
    repo: 'kavyar/client-hub', scan: { checkedAt: checked, ok: true, error: null, commits: 19, lastCommitAt: addDays(t, -1).toISOString(), lastCommitSha: '3f9c2ab', lastCommitMsg: 'Load sample clients' }, ms: myMs }
  students.unshift(me)
  // Accounts: demo staff, plus every learner who has signed in (invited learners have an account too, as in the live app).
  const staff = DEMO_STAFF.map(p => ({ ...p, lastActive: p.signInOff ? isoOf(addDays(t, -20)) : isoOf(addDays(t, -(p.id.charCodeAt(3) % 3))), batch: null }))
  for (const x of students) x.userId = 'p-' + x.id
  const people = [...staff, ...students.map(x => ({ id: x.userId, email: x.email, name: x.name, role: 'learner', signInOff: false, lastActive: x.lastActive, batch: x.batch }))]
  return { batches, students, myDone, lastScanAt: checked, people, audit: seedAudit(t, batches, students), signups: [
    { name: 'Farhan Ali', email: 'farhan.ali@example.com', batch: 'b3', amount: 4999, mins: 12 },
    { name: 'Ritika Sen', email: 'ritika.sen@example.com', batch: 'b3', amount: 4999, mins: 47 },
    { name: 'Joel Mathew', email: 'joel.mathew@example.com', batch: 'b5', amount: 4999, mins: 95 },
  ] }
}

// Demo staff accounts. The first of each role is who you are when you sign in to the demo admin as that role.
export const DEMO_STAFF = [
  { id: 'st-asha', name: 'Asha Menon', email: 'asha.menon@metadatum.example', role: 'super_admin', signInOff: false },
  { id: 'st-rahul', name: 'Rahul Iyer', email: 'rahul.iyer@metadatum.example', role: 'admin', signInOff: false },
  { id: 'st-divya', name: 'Divya Krishnan', email: 'divya.krishnan@metadatum.example', role: 'admin', signInOff: false },
  { id: 'st-karan', name: 'Karan Mehta', email: 'karan.mehta@metadatum.example', role: 'admin', signInOff: true },
  { id: 'st-meera', name: 'Meera Pillai', email: 'meera.pillai@metadatum.example', role: 'mentor', signInOff: false },
  { id: 'st-joel', name: 'Joel Joseph', email: 'joel.joseph@metadatum.example', role: 'mentor', signInOff: false },
]
export const demoStaffFor = role => DEMO_STAFF.find(p => p.role === role)

// A few days of sample audit entries, newest first.
function seedAudit(t, batches, students) {
  const at = (days, h) => new Date(Date.now() - days * 864e5 - (13 - h) * 3600e3).toISOString() // h: hour order within the day
  const by = id => DEMO_STAFF.find(p => p.id === id)
  const b1 = batches.find(b => b.id === 'b1'), b2 = batches.find(b => b.id === 'b2'), b3 = batches.find(b => b.id === 'b3'), b5 = batches.find(b => b.id === 'b5')
  const l = id => students.find(s => s.batch === id && s.status === 'Active') || students[0]
  const inB5 = students.filter(s => s.batch === 'b5')
  const rows = [
    [0, 11, 'st-rahul', 'access_off', l('b2'), { batch_id: 'b2', batch: b2.name }],
    [0, 10, 'st-asha', 'access_on', l('b3'), { batch_id: 'b3', batch: b3.name }],
    [1, 17, 'st-rahul', 'learner_moved', l('b3'), { from_batch_id: 'b2', from: b2.name, batch_id: 'b3', to: b3.name }],
    [1, 12, 'st-asha', 'sign_in_off', { userId: 'st-karan', email: by('st-karan').email }, {}],
    [2, 15, 'st-asha', 'learners_imported', null, { batch_id: 'b5', batch: b5.name, added: inB5.length, skipped: 1 }],
    ...inB5.slice(0, 3).map(s => [2, 15, 'st-asha', 'learner_added', s, { batch_id: 'b5', batch: b5.name, source: 'admin' }]),
    [3, 11, 'st-divya', 'learner_added', l('b3'), { batch_id: 'b3', batch: b3.name, source: 'web' }],
    [4, 16, 'st-asha', 'staff_invited', { userId: 'st-joel', email: by('st-joel').email }, { role: 'mentor', new_account: true }],
    [4, 16, 'st-asha', 'role_changed', { userId: 'st-joel', email: by('st-joel').email }, { from: 'learner', to: 'mentor' }],
    [5, 10, 'st-asha', 'role_changed', { userId: 'st-divya', email: by('st-divya').email }, { from: 'mentor', to: 'admin' }],
    [9, 14, 'st-rahul', 'learner_added', l('b1'), { batch_id: 'b1', batch: b1.name, source: 'admin' }],
    [12, 9, null, 'role_changed', { userId: 'st-asha', email: by('st-asha').email }, { from: 'learner', to: 'super_admin' }],
  ]
  return rows.map(([d, h, actor, action, target, details], i) => ({
    id: `seed${i}`, at: at(d, h), actorId: actor, actorEmail: actor ? by(actor).email : null, action,
    targetId: target ? (target.userId || 'p-' + target.id) : null, targetEmail: target?.email || null, details,
  }))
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

export const STATUS = { upcoming: 'Upcoming', running: 'Running', ended: 'Ended' }
export const PACES = ['On track', 'A little behind', 'Behind', 'Finished', 'Invited', 'Not started', 'Batch ended']

// Where a learner stands against the day they should be on: `due` topics have opened, they finished `done`.
export function paceOf(student, batch) {
  const due = opened(batch)
  const base = { due, gap: Math.max(0, due - student.done) }
  if (student.status === 'Invited') return { ...base, label: 'Invited', tone: 'muted' }
  if (student.done >= UNITS.length) return { ...base, label: 'Finished', tone: 'good' }
  if (!batch || batch.status === 'upcoming' || due === 0) return { ...base, label: 'Not started', tone: 'muted' }
  if (batch.status === 'ended') return { ...base, label: 'Batch ended', tone: 'muted' }
  if (base.gap >= 3) return { ...base, label: 'Behind', tone: 'bad' }
  if (base.gap >= 1) return { ...base, label: 'A little behind', tone: 'ok' }
  return { ...base, label: 'On track', tone: 'good' }
}
export const paceNote = p => (p.due ? `Should be on Day ${Math.min(p.due, UNITS.length)}${p.gap ? `, ${p.gap} topic${p.gap > 1 ? 's' : ''} behind` : ''}` : '')

// Milestones that have opened for a learner's batch, and how many the repo check has found.
export function milestonesOf(student, batch) {
  const n = opened(batch)
  const due = UNITS.slice(0, n).filter(u => u.check)
  const ms = student.ms || {}
  const found = due.filter(u => ms[u.id]?.done)
  return { due, found, missing: due.filter(u => !ms[u.id]?.done), all: UNITS.filter(u => u.check) }
}
