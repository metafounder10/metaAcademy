import React, { useMemo, useState } from 'react'
import { PHASES, UNITS, DURATIONS, SEATS, PRICE, schedule, durationOf, fmtDate, parseISO, today, isoOf, pct, paceOf, paceNote, PACES, STATUS, opened, dayOf, endOf, milestonesOf, describeCheck, nextIn } from './data.js'
import { Icon, Logo, Ring, Bar, Avatar, Pill, Modal, ago } from './ui.jsx'
import { doneIdsOf } from './mockApi.js'
import { People, AuditLog, ROLE_LABEL } from './People.jsx'

const DEMO_STAFF = [['super_admin', 'Super admin', 'Everything, plus people, roles and the audit log'], ['admin', 'Admin', 'Runs batches and learners'], ['mentor', 'Mentor', 'Sees everything, changes nothing']]

export function AdminSignIn({ onSignIn }) {
  const [role, setRole] = useState('super_admin')
  return (
    <div className="auth admin-auth">
      <form className="admin-box" onSubmit={e => { e.preventDefault(); onSignIn(role) }}>
        <Logo sub="Admin" />
        <h1>Admin sign-in</h1>
        <p className="muted">For metadatum staff who run batches.</p>
        <label htmlFor="a-email">Work email</label>
        <input id="a-email" type="email" defaultValue="admin@metadatum.example" required />
        <label htmlFor="a-pw">Password</label>
        <input id="a-pw" type="password" defaultValue="demo-password" required />
        <label>Demo: sign in as</label>
        <div className="seg wide" role="radiogroup" aria-label="Demo role">
          {DEMO_STAFF.map(([id, l, note]) => <button type="button" key={id} role="radio" aria-checked={role === id} title={note} className={role === id ? 'on' : ''} onClick={() => setRole(id)}>{l}</button>)}
        </div>
        <p className="muted small">{DEMO_STAFF.find(x => x[0] === role)[2]}.</p>
        <button className="btn primary block" type="submit"><Icon n="shield" />Sign in to admin</button>
        <p className="muted small">Demo: any email and password work.</p>
      </form>
    </div>
  )
}

const NAV = [['dash', 'Dashboard', 'chart'], ['batches', 'Batches', 'layers'], ['learners', 'Learners', 'users'], ['signups', 'Sign-ups and payments', 'card', 'manage'],
  ['people', 'People', 'shield', 'people'], ['audit', 'Audit log', 'list', 'people']]

// role: super_admin | admin | mentor. Mentors see everything but change nothing; only super admins manage people.
// The database and the server functions enforce the same rules; this only hides what a role can't use.
export function Admin({ store, act, onSignOut, who, role = 'admin', meId }) {
  const [view, setView] = useState({ v: 'dash' })
  const [learner, setLearner] = useState(null)
  const go = v => { setView(v); window.scrollTo(0, 0) }
  const can = { manage: role === 'admin' || role === 'super_admin', people: role === 'super_admin' }
  const ctx = { store, act, go, showLearner: setLearner, can, meId, role }
  const nav = NAV.filter(x => !x[3] || can[x[3]])
  const v = nav.some(x => x[0] === view.v) || view.v === 'batch' ? view.v : 'dash'
  return (
    <div className="admin">
      <aside className="side">
        <Logo sub="Admin" />
        <nav>
          {nav.map(([id, l, ic]) => (
            <button key={id} className={v === id || (id === 'batches' && v === 'batch') ? 'on' : ''} onClick={() => go({ v: id })}><Icon n={ic} />{l}</button>
          ))}
        </nav>
        <p className="small muted side-who">{who}{who && <br />}<span className="side-role">Signed in as {(ROLE_LABEL[role] || role).toLowerCase()}</span></p>
        <button className="side-out" onClick={onSignOut}><Icon n="out" />Sign out</button>
      </aside>
      <main className="amain">
        {!can.manage && <p className="notice readonly-note"><Icon n="lock" s={16} />You are signed in as a mentor: you can see every batch, learner and repo, but not change them.</p>}
        {v === 'dash' && <Dashboard ctx={ctx} />}
        {v === 'batches' && <Batches ctx={ctx} create={can.manage && view.create} />}
        {v === 'batch' && <BatchDetail ctx={ctx} id={view.id} />}
        {v === 'learners' && <Learners ctx={ctx} />}
        {v === 'signups' && <Signups ctx={ctx} />}
        {v === 'people' && <People ctx={ctx} />}
        {v === 'audit' && <AuditLog ctx={ctx} />}
      </main>
      {learner && <LearnerModal ctx={ctx} id={learner} onClose={() => setLearner(null)} />}
    </div>
  )
}

const batchOf = (store, id) => store.batches.find(b => b.id === id)
const longDate = dt => fmtDate(dt, { day: 'numeric', month: 'short', year: 'numeric' })
const STATUS_TONE = { upcoming: 'sky', running: 'good', ended: 'muted' }
const when = iso => (iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'never')
const daysAgo = iso => (iso ? ago(isoOf(new Date(iso))).toLowerCase() : null)

// Batches waiting on the admin: start date reached but not started, or schedule over but not ended.
const batchHints = batches => batches.flatMap(b => {
  if (b.status === 'upcoming' && parseISO(b.start) <= today()) return [{ b, text: `${b.name} was due to start on ${longDate(parseISO(b.start))}. Learners can't open topics until you start it.`, act: 'Start batch' }]
  if (b.status === 'running' && endOf(b) < today()) return [{ b, text: `${b.name}'s schedule finished on ${longDate(endOf(b))}. Learners keep access until you end it.`, act: 'Review batch' }]
  return []
})

export function Dashboard({ ctx }) {
  const { store, act, go, showLearner, can } = ctx
  const active = store.students.filter(s => s.status === 'Active')
  const running = store.batches.filter(b => b.status === 'running')
  const inRunning = active.filter(s => running.some(b => b.id === s.batch))
  const avg = inRunning.length ? Math.round(inRunning.reduce((a, s) => a + pct(s.done), 0) / inRunning.length) : 0
  const behind = inRunning.filter(s => paceOf(s, batchOf(store, s.batch)).label === 'Behind').sort((a, b) => paceOf(b, batchOf(store, b.batch)).gap - paceOf(a, batchOf(store, a.batch)).gap)
  const byPhase = PHASES.map(ph => ({ ph, n: inRunning.filter(s => nextIn(doneIdsOf(store, s))?.phase === ph.id).length }))
  const maxP = Math.max(1, ...byPhase.map(x => x.n))
  const revenue = store.students.filter(s => batchOf(store, s.batch)?.kind === 'Public').length * PRICE
  const pending = store.signups.filter(s => s.status === 'pending')
  const recent = [...inRunning].filter(s => s.done > 0).sort((a, b) => (b.lastActive || '').localeCompare(a.lastActive || '') || b.done - a.done).slice(0, 6)
  const hints = batchHints(store.batches)
  return (
    <>
      <header className="ahead"><div><h1>Dashboard</h1><p className="muted">{fmtDate(today(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
        {can.manage && <button className="btn primary" onClick={() => go({ v: 'batches', create: true })}><Icon n="plus" />New batch</button>}</header>
      {can.manage && hints.map(h => <p key={h.b.id} className="notice hint"><span>{h.text}</span><button className="btn ghost sm" onClick={() => go({ v: 'batch', id: h.b.id })}>{h.act}</button></p>)}
      <div className="kpis">
        {[['Active learners', active.length, `${inRunning.length} in running batches`],
          ['Batches running', running.length, `${store.batches.filter(b => b.status === 'upcoming').length} upcoming · ${store.batches.filter(b => b.status === 'ended').length} ended`],
          ['Average progress', `${avg}%`, 'Running batches'],
          ['Behind schedule', behind.length, '3 or more topics behind the day', 'hot'],
          act.live ? ['Sign-up requests', pending.length, 'Waiting to be added'] : ['Fees collected', '₹' + (revenue / 100000).toFixed(1) + 'L', `${store.signups.length} sign-ups this week`]].map(([l, v, s, hot]) => (
          <div key={l} className={`kpi${hot ? ' hot' : ''}`}><small>{l}</small><b>{v}</b><em>{s}</em></div>
        ))}
      </div>
      <div className="two">
        <section className="card">
          <h2>Where learners are now</h2>
          <p className="muted small">Learners in running batches, by the phase they are working on</p>
          <div className="vbars">
            {byPhase.map(({ ph, n }) => (
              <div key={ph.id} className="vb"><b>{n}</b><span style={{ height: `${(n / maxP) * 100}%`, background: ph.color }} /><small>{ph.name}</small></div>
            ))}
          </div>
        </section>
        <section className="card">
          <h2>Needs attention</h2>
          <p className="muted small">3 or more topics behind the day their batch is on</p>
          <ul className="people">
            {behind.slice(0, 6).map(s => {
              const pc = paceOf(s, batchOf(store, s.batch))
              return <li key={s.id}><button onClick={() => showLearner(s.id)}><Avatar name={s.name} s={30} /><span><b>{s.name}</b><small>{batchOf(store, s.batch).name} · on Day {s.done + 1}, batch on Day {Math.min(pc.due, UNITS.length)}</small></span><Pill tone="bad">{pc.gap} behind</Pill></button></li>
            })}
            {!behind.length && <li className="muted">Everyone is on track.</li>}
          </ul>
        </section>
      </div>
      <RepoCard ctx={ctx} learners={inRunning} />
      <section>
        <h2 className="sec">Batches</h2>
        <div className="bgrid">{store.batches.map(b => <BatchCard key={b.id} b={b} store={store} onOpen={() => go({ v: 'batch', id: b.id })} />)}</div>
      </section>
      <div className="two">
        <section className="card">
          <h2>Recent activity</h2>
          <ul className="feed">
            {recent.map(s => (
              <li key={s.id}><Avatar name={s.name} s={28} /><span><b>{s.name}</b> is at <b>{s.done} of {UNITS.length} topics</b><small>{batchOf(store, s.batch).name} · active {ago(s.lastActive).toLowerCase()}</small></span></li>
            ))}
            {!recent.length && <li className="muted">No activity yet.</li>}
          </ul>
        </section>
        <section className="card">
          <h2>New web sign-ups</h2>
          <ul className="feed">
            {act.live ? pending.slice(0, 5).map(s => (
              <li key={s.id}><Avatar name={s.name} s={28} /><span><b>{s.name}</b> asked to join{batchOf(store, s.batch) ? <> <b>{batchOf(store, s.batch).name}</b></> : ' a batch'}<small>{new Date(s.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</small></span></li>
            )) : store.signups.slice(0, 5).map((s, i) => (
              <li key={i}><Avatar name={s.name} s={28} /><span><b>{s.name}</b> paid ₹{s.amount.toLocaleString('en-IN')} and joined <b>{batchOf(store, s.batch).name}</b><small>{s.mins < 60 ? `${s.mins} min ago` : `${Math.round(s.mins / 60)} h ago`}</small></span></li>
            ))}
            {act.live && !pending.length && <li className="muted">No requests waiting.</li>}
          </ul>
          {can.manage && <button className="linkbtn" onClick={() => go({ v: 'signups' })}>See all sign-ups</button>}
        </section>
      </div>
    </>
  )
}

// GitHub project repos across running batches: who has linked one, who is missing a milestone that is due.
function RepoCard({ ctx, learners }) {
  const { store, showLearner } = ctx
  const rows = learners.map(s => ({ s, m: milestonesOf(s, batchOf(store, s.batch)) }))
  const due = rows.filter(r => r.m.due.length)
  const linked = due.filter(r => r.s.repo)
  const failing = linked.filter(r => r.s.scan && !r.s.scan.ok)
  const missing = linked.filter(r => r.m.missing.length).sort((a, b) => b.m.missing.length - a.m.missing.length)
  const unlinked = due.filter(r => !r.s.repo)
  const list = [...failing.map(r => ({ ...r, why: 'Check failed', tone: 'bad' })), ...unlinked.map(r => ({ ...r, why: 'No repo linked', tone: 'bad' })), ...missing.filter(r => !failing.includes(r)).map(r => ({ ...r, why: `${r.m.missing.length} missing`, tone: r.m.missing.length > 1 ? 'bad' : 'ok' }))]
  return (
    <section className="card">
      <div className="card-head"><h2>Project repos</h2>{ctx.can.manage && <ScanButton ctx={ctx} label="Check all repos now" />}</div>
      <p className="muted small">The app checks each learner's GitHub repo every night for the milestones that have opened. Last check: {when(store.lastScanAt)}.</p>
      <div className="minis">
        {[['Repos linked', `${linked.length}/${due.length}`, 'Learners with a milestone due'], ['All due milestones found', linked.length - missing.length, 'Learners up to date'], ['Missing a milestone', missing.length, 'At least one not found yet'], ['No repo yet', unlinked.length, 'Need to link one']].map(([l, v, sub]) => <div key={l}><small>{l}</small><b>{v}</b><em>{sub}</em></div>)}
      </div>
      <ul className="people">
        {list.slice(0, 6).map(({ s, m, why, tone }) => (
          <li key={s.id}><button onClick={() => showLearner(s.id)}><Avatar name={s.name} s={30} /><span><b>{s.name}</b><small>{s.repo || batchOf(store, s.batch).name} · {m.found.length} of {m.due.length} milestones found{s.scan?.lastCommitAt ? ` · last commit ${daysAgo(s.scan.lastCommitAt)}` : ''}</small></span><Pill tone={tone}>{why}</Pill></button></li>
        ))}
        {!list.length && <li className="muted">{due.length ? 'Every learner has all due milestones in their repo.' : 'No project milestones are due yet in running batches.'}</li>}
      </ul>
    </section>
  )
}

// Runs the repo check now, for everyone, one batch or one learner.
function ScanButton({ ctx, label = 'Check repos now', opts, sm }) {
  const { act } = ctx
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState(null)
  const run = async () => {
    setBusy(true); setRes(null)
    const r = await act.scanNow(opts || {})
    setBusy(false)
    if (r) setRes(r.stoppedEarly ? `Stopped early: ${r.stoppedEarly}` : `Checked ${r.checked} repo${r.checked === 1 ? '' : 's'}, found ${r.milestonesFound} new milestone${r.milestonesFound === 1 ? '' : 's'}${r.failed ? `, ${r.failed} could not be read` : ''}.${r.note ? ' ' + r.note : ''}`)
  }
  return <span className="scanbtn">{res && <small className="muted">{res}</small>}<button className={`btn ghost${sm ? ' sm' : ''}`} onClick={run} disabled={busy}><Icon n="git" s={16} />{busy ? 'Checking…' : label}</button></span>
}

function BatchCard({ b, store, onOpen }) {
  const ss = store.students.filter(s => s.batch === b.id)
  const actv = ss.filter(s => s.status === 'Active')
  const avg = actv.length ? Math.round(actv.reduce((a, s) => a + pct(s.done), 0) / actv.length) : 0
  const day = dayOf(b), days = durationOf(b.duration).days
  return (
    <button className="bcard" onClick={onOpen}>
      <span className="bc-top"><Pill tone={b.kind === 'Public' ? 'accent' : 'sky'}>{b.kind}</Pill><Pill tone={STATUS_TONE[b.status]}>{STATUS[b.status]}</Pill>{b.open && b.status !== 'ended' && <Pill tone="ok">Open for sign-up</Pill>}</span>
      <b className="bc-name">{b.name}</b>
      <small>{durationOf(b.duration).label} · {fmtDate(parseISO(b.start))} to {longDate(endOf(b))}</small>
      <small className="bc-day">{b.status === 'running' ? (day > days ? `Schedule finished · all ${UNITS.length} topics open` : `Day ${day} of ${days} · ${opened(b)} of ${UNITS.length} topics open`) : b.status === 'upcoming' ? `Starts ${longDate(parseISO(b.start))}` : 'Ended · learners locked out'}</small>
      <span className="bc-row"><span>Seats</span><Bar value={(ss.length / b.seats) * 100} color="var(--sky)" /><em>{ss.length}/{b.seats}</em></span>
      <span className="bc-row"><span>Progress</span><Bar value={avg} color="var(--accent)" /><em>{avg}%</em></span>
    </button>
  )
}

export function Batches({ ctx, create }) {
  const { store, act, go, can } = ctx
  const [creating, setCreating] = useState(!!create)
  return (
    <>
      <header className="ahead"><div><h1>Batches</h1><p className="muted">Up to {SEATS} learners per batch. Each batch runs the same course over the length you choose.</p></div>
        {can.manage && <button className="btn primary" onClick={() => setCreating(true)}><Icon n="plus" />New batch</button>}</header>
      <div className="bgrid">{store.batches.map(b => <BatchCard key={b.id} b={b} store={store} onOpen={() => go({ v: 'batch', id: b.id })} />)}</div>
      {!store.batches.length && <p className="muted">No batches yet. Create the first one to start adding learners.</p>}
      {creating && <NewBatch onClose={() => setCreating(false)} onCreate={async b => { const id = await act.createBatch(b); if (id) { setCreating(false); go({ v: 'batch', id }) } }} />}
    </>
  )
}

function DurationPicker({ value, onChange, start }) {
  return (
    <div className="durs" role="radiogroup" aria-label="Programme length">
      {DURATIONS.map(d => {
        const end = endOf({ start, duration: d.id })
        return (
          <button type="button" key={d.id} role="radio" aria-checked={value === d.id} className={value === d.id ? 'on' : ''} onClick={() => onChange(d.id)}>
            <b>{d.label}</b><small>{d.note}</small><em>Ends {fmtDate(end, { day: 'numeric', month: 'short', year: 'numeric' })}</em>
          </button>
        )
      })}
    </div>
  )
}

function NewBatch({ onClose, onCreate }) {
  const t = today()
  const [busy, setBusy] = useState(false)
  const [f, setF] = useState({ name: 'Public cohort 3', kind: 'Public', start: isoOf(new Date(t.getFullYear(), t.getMonth() + 1, 1)), duration: 'm2', seats: SEATS, open: true })
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  return (
    <Modal title="New batch" onClose={onClose} wide>
      <form className="form" onSubmit={async e => { e.preventDefault(); setBusy(true); await onCreate({ ...f, seats: Number(f.seats) || SEATS }); setBusy(false) }}>
        <div className="frow">
          <div><label htmlFor="nb-name">Batch name</label><input id="nb-name" value={f.name} onChange={e => set('name', e.target.value)} required /></div>
          <div><label htmlFor="nb-kind">Type</label>
            <select id="nb-kind" value={f.kind} onChange={e => set('kind', e.target.value)}><option>Public</option><option>Intern</option></select></div>
        </div>
        <div className="frow">
          <div><label htmlFor="nb-start">Start date</label><input id="nb-start" type="date" value={f.start} onChange={e => set('start', e.target.value)} required /></div>
          <div><label htmlFor="nb-seats">Seats</label><input id="nb-seats" type="number" min="1" max="500" value={f.seats} onChange={e => set('seats', e.target.value)} /></div>
        </div>
        <label>Programme length</label>
        <DurationPicker value={f.duration} onChange={v => set('duration', v)} start={f.start} />
        <label className="toggle"><input type="checkbox" checked={f.open} onChange={e => set('open', e.target.checked)} /> Open for web sign-ups (paid learners are added here until it is full)</label>
        <div className="mfoot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create batch'}</button></div>
      </form>
    </Modal>
  )
}

export function BatchDetail({ ctx, id }) {
  const { store, act, go, showLearner, can } = ctx
  const b = batchOf(store, id) || { id, name: 'Batch', kind: '', start: '2026-01-01', duration: 'd22', seats: 0, status: 'upcoming' }
  const [q, setQ] = useState('')
  const [inviting, setInviting] = useState(false)
  const [plan, setPlan] = useState(false)
  const [confirm, setConfirm] = useState(null) // 'start' | 'end' | 'reopen'
  const ss = store.students.filter(s => s.batch === id)
  const list = ss.filter(s => (s.name + s.email + (s.repo || '')).toLowerCase().includes(q.toLowerCase()))
  const dates = schedule(b.start, b.duration)
  const upd = patch => act.updateBatch(id, patch)
  const setAccess = (sid, v) => act.setAccess(sid, v)
  const actv = ss.filter(s => s.status === 'Active')
  const avg = actv.length ? Math.round(actv.reduce((a, s) => a + pct(s.done), 0) / actv.length) : 0
  const behind = actv.filter(s => paceOf(s, b).label === 'Behind').length
  const n = opened(b), day = dayOf(b), ended = b.status === 'ended'
  const hint = batchHints([b])[0]
  return (
    <>
      <button className="back" onClick={() => go({ v: 'batches' })}><Icon n="back" />All batches</button>
      <header className="ahead">
        <div><h1>{b.name} <Pill tone={STATUS_TONE[b.status]}>{STATUS[b.status]}</Pill></h1><p className="muted">{b.kind} batch · {longDate(parseISO(b.start))} to {longDate(endOf(b))}{day ? ` · today is Day ${day}` : ''}</p></div>
        {can.manage && <div className="row-btns">
          {b.status === 'upcoming' && <button className="btn primary" onClick={() => setConfirm('start')}><Icon n="play" />Start batch</button>}
          {b.status === 'running' && <button className="btn ghost" onClick={() => setConfirm('end')}><Icon n="lock" />End batch</button>}
          {ended && <button className="btn ghost" onClick={() => setConfirm('reopen')}>Reopen batch</button>}
          {!ended && <button className="btn primary" onClick={() => setInviting(true)}><Icon n="mail" />Add learners by email</button>}
        </div>}
      </header>
      {hint && can.manage && <p className="notice hint"><span>{hint.text}</span></p>}
      {ended && <p className="notice">This batch has ended{b.endedAt ? ` (${when(b.endedAt)})` : ''}. Learners can't open the course or change progress. Reopen it to give them access again.</p>}
      <div className="kpis">
        {[['Seats filled', `${ss.length}/${b.seats}`], ['Active', actv.length], ['Invited, not started', ss.length - actv.length], ['Average progress', `${avg}%`],
          [b.status === 'running' ? 'Topics open today' : 'Topics open', `${n}/${UNITS.length}`], ['Behind schedule', behind]].map(([l, v]) => <div key={l} className="kpi"><small>{l}</small><b>{v}</b></div>)}
      </div>
      <section className="card">
        <div className="card-head"><h2>Schedule</h2>
          {!ended && can.manage && <label className="toggle"><input type="checkbox" checked={!!b.open} onChange={e => upd({ open: e.target.checked })} /> Open for web sign-ups</label>}</div>
        <p className="muted small">The same {UNITS.length} topics, spread over the length you pick. Each topic opens on its day; learners can go back to any open topic.</p>
        {ended || !can.manage ? <p><b>{durationOf(b.duration).label}</b>{b.open && !ended ? ' · open for web sign-ups' : ''}</p> : <DurationPicker value={b.duration} onChange={v => upd({ duration: v })} start={b.start} />}
        <button className="linkbtn" onClick={() => setPlan(p => !p)}>{plan ? 'Hide' : 'Show'} the day-by-day plan</button>
        {plan && <div className="planlist">{UNITS.map((u, i) => <div key={u.id} className={i < n ? 'is-open' : ''}><small>{fmtDate(dates[i], { weekday: 'short', day: 'numeric', month: 'short' })}</small><span>Day {u.n} · {u.title}{u.check ? ` · checks ${describeCheck(u.check)}` : ''}</span>{i < n ? <Pill tone="good">Open</Pill> : <Pill>Locked</Pill>}</div>)}</div>}
      </section>
      <section className="card">
        <div className="card-head"><h2>Learners</h2>
          <div className="row-btns">{b.status === 'running' && can.manage && <ScanButton ctx={ctx} label="Check this batch's repos" opts={{ batchId: id }} sm />}
            <div className="search"><Icon n="search" s={16} /><input aria-label="Search learners" placeholder="Search name, email or repo" value={q} onChange={e => setQ(e.target.value)} /></div></div></div>
        <LearnerTable list={list} store={store} onOpen={showLearner} onAccess={can.manage ? setAccess : undefined} />
      </section>
      {inviting && <Invite b={b} free={b.seats - ss.length} live={act.live} onClose={() => setInviting(false)} onAdd={emails => act.addLearners(id, emails)} />}
      {confirm && <StatusConfirm b={b} kind={confirm} learners={ss.length} onClose={() => setConfirm(null)}
        onDo={async start => { const r = await (confirm === 'start' ? act.startBatch(id, start) : confirm === 'end' ? act.endBatch(id) : act.reopenBatch(id)); setConfirm(null); return r }} />}
    </>
  )
}

function StatusConfirm({ b, kind, learners, onClose, onDo }) {
  const [start, setStart] = useState(() => (parseISO(b.start) < today() ? b.start : isoOf(today())))
  const [busy, setBusy] = useState(false)
  const end = endOf({ ...b, start })
  const late = parseISO(start) < today() ? opened({ ...b, start, status: 'running' }) : 0
  const title = kind === 'start' ? `Start ${b.name}?` : kind === 'end' ? `End ${b.name}?` : `Reopen ${b.name}?`
  return (
    <Modal title={title} onClose={onClose}>
      <form className="form" onSubmit={async e => { e.preventDefault(); setBusy(true); await onDo(start); setBusy(false) }}>
        {kind === 'start' && <>
          <label htmlFor="st-day">Day 1 of the course</label>
          <input id="st-day" type="date" value={start} onChange={e => setStart(e.target.value)} required />
          <p className="small muted">{durationOf(b.duration).label} plan, ending {longDate(end)}. {late ? `Day 1 is in the past, so ${late} topic${late > 1 ? 's' : ''} open straight away.` : 'Day 1 opens the first topic; one more opens on each scheduled day.'}</p>
          <p className="small muted">{learners} learner{learners === 1 ? '' : 's'} in this batch. Starting it sends no emails.</p>
        </>}
        {kind === 'end' && <p>All {learners} learners lose access to the course: they can't open topics or change progress. Their progress, repos and milestone results are kept, and you can reopen the batch later.</p>}
        {kind === 'reopen' && <p>Learners get their access back, and the schedule carries on from its original start date ({longDate(parseISO(b.start))}).</p>}
        <div className="mfoot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Saving…' : kind === 'start' ? 'Start batch' : kind === 'end' ? 'End batch' : 'Reopen batch'}</button></div>
      </form>
    </Modal>
  )
}

function LearnerTable({ list, store, onOpen, onAccess, showBatch }) {
  const [n, setN] = useState(25)
  return (
    <>
      <div className="scroll">
        <table className="tbl stack">
          <thead><tr><th>Learner</th>{showBatch && <th>Batch</th>}<th>Progress</th><th>Current topic</th><th>Pace</th><th>Repo milestones</th><th>Last active</th>{onAccess && <th>Access</th>}</tr></thead>
          <tbody>
            {list.slice(0, n).map(s => {
              const b = batchOf(store, s.batch), pc = paceOf(s, b), ds = doneIdsOf(store, s), cu = nextIn(ds)
              return (
                <tr key={s.id}>
                  <td><button className="who" onClick={() => onOpen(s.id)}><Avatar name={s.name} s={30} /><span><b>{s.name}</b><small>{s.email}</small></span></button>{s.signInOff && <Pill tone="bad">Sign-in off</Pill>}</td>
                  {showBatch && <td>{b.name}</td>}
                  <td><span className="tprog"><Bar value={pct(s.done)} color="var(--accent)" /><small>{pct(s.done)}%</small></span></td>
                  <td>{!cu ? 'Finished' : `Day ${cu.n}: ${cu.title}`}</td>
                  <td><Pill tone={pc.tone}>{pc.label}</Pill>{b?.status === 'running' && pc.due > 0 && <small className="sub">Batch on Day {Math.min(pc.due, UNITS.length)}</small>}</td>
                  <td><MsCell s={s} b={b} /></td>
                  <td>{ago(s.lastActive)}</td>
                  {onAccess && <td><label className="switch"><input type="checkbox" checked={s.access} onChange={e => onAccess(s.id, e.target.checked)} aria-label={`Course access for ${s.name}`} /><span /></label></td>}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {list.length > n && <button className="btn ghost" onClick={() => setN(n + 50)}>Show more ({list.length - n} left)</button>}
      {!list.length && <p className="muted">No learners match.</p>}
    </>
  )
}

function MsCell({ s, b }) {
  const m = milestonesOf(s, b)
  if (s.status === 'Invited') return <span className="muted">-</span>
  if (!s.repo) return m.due.length ? <Pill tone="bad">No repo linked</Pill> : <span className="muted">None due yet</span>
  if (s.scan && !s.scan.ok) return <span className="ms-cell"><Pill tone="bad">Check failed</Pill><small className="sub">{s.repo}</small></span>
  return (
    <span className="ms-cell">
      <b>{m.found.length} of {m.due.length}</b>{m.due.length ? ' found' : ' due'}
      <small className="sub">{!s.scan ? 'Not checked yet' : s.scan.lastCommitAt ? `Last commit ${daysAgo(s.scan.lastCommitAt)}` : 'No commits yet'}</small>
    </span>
  )
}

const RESULT = { added: 'Added', invited: 'Invite sent', existing: 'Sign-in email sent', resent: 'Sign-in email sent again', added_no_email: 'Added, email failed', skipped: 'Not added' }

function Invite({ b, free, live, onClose, onAdd }) {
  const [txt, setTxt] = useState('')
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState(null)
  const emails = [...new Set(txt.split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)))]
  const added = results ? results.filter(r => r.status !== 'skipped').length : 0
  return (
    <Modal title={`Add learners to ${b.name}`} onClose={onClose}>
      {results ? (
        <div className="form">
          <p><b>{added} of {results.length} added</b> with course access. They show as Invited until they first sign in.</p>
          {!live && <p className="muted small">In this demo no invite emails go out.</p>}
          {live && <ul className="results">{results.map(r => <li key={r.email}><span>{r.email}{r.message && <><br /><small>{r.message}</small></>}</span><Pill tone={r.status === 'skipped' || r.status === 'added_no_email' ? 'bad' : 'good'}>{RESULT[r.status] || r.status}</Pill></li>)}</ul>}
          <div className="mfoot"><button className="btn primary" onClick={onClose}>Done</button></div></div>
      ) : (
        <form className="form" onSubmit={async e => {
          e.preventDefault(); setBusy(true)
          const r = await onAdd(live ? emails : emails.slice(0, free))
          setBusy(false)
          if (r) setResults(r)
        }}>
          <label htmlFor="inv">Email addresses</label>
          <textarea id="inv" rows="6" value={txt} onChange={e => setTxt(e.target.value)} placeholder={'one per line, or separated by commas\nasha.k@example.com\nravi.m@example.com'} />
          <p className="small muted">{emails.length} valid {emails.length === 1 ? 'address' : 'addresses'} · {free} seats free{emails.length > free ? `. Only the first ${free} will be added.` : ''}</p>
          {live && <p className="small muted">Each person gets an invite email to set their password. Adding someone again before they sign in sends a fresh sign-in email.</p>}
          <div className="mfoot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" type="submit" disabled={busy || !emails.length || (!live && free <= 0)}>{busy ? 'Adding…' : live ? 'Add and send invites' : 'Give access'}</button></div>
        </form>
      )}
    </Modal>
  )
}

export function Learners({ ctx }) {
  const { store, showLearner } = ctx
  const [q, setQ] = useState(''), [bf, setBf] = useState('all'), [pf, setPf] = useState('all')
  const list = useMemo(() => store.students.filter(s => (bf === 'all' || s.batch === bf)
    && (pf === 'all' || paceOf(s, batchOf(store, s.batch)).label === pf)
    && (s.name + s.email).toLowerCase().includes(q.toLowerCase())), [store, q, bf, pf])
  return (
    <>
      <header className="ahead"><div><h1>Learners</h1><p className="muted">{store.students.length} learners across {store.batches.length} batches</p></div></header>
      <section className="card">
        <div className="filters">
          <div className="search"><Icon n="search" s={16} /><input aria-label="Search learners" placeholder="Search name or email" value={q} onChange={e => setQ(e.target.value)} /></div>
          <select aria-label="Batch" value={bf} onChange={e => setBf(e.target.value)}><option value="all">All batches</option>{store.batches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          <select aria-label="Pace" value={pf} onChange={e => setPf(e.target.value)}>{['all', ...PACES].map(x => <option key={x} value={x}>{x === 'all' ? 'Any pace' : x}</option>)}</select>
          <span className="muted small">{list.length} shown</span>
        </div>
        <LearnerTable list={list} store={store} onOpen={showLearner} showBatch />
      </section>
    </>
  )
}

export function LearnerModal({ ctx, id, onClose }) {
  const { store, act, can } = ctx
  const s = store.students.find(x => x.id === id)
  if (!s) return null
  const b = batchOf(store, s.batch), pc = paceOf(s, b), dates = schedule(b.start, b.duration), n = opened(b)
  const move = bid => act.moveLearner(id, bid)
  const doneIds = doneIdsOf(store, s)
  const m = milestonesOf(s, b)
  return (
    <Modal title="Learner" onClose={onClose} wide>
      <div className="lm">
        <div className="lm-head"><Avatar name={s.name} s={52} /><div><h2>{s.name}</h2><p className="muted">{s.email}</p></div><Ring value={pct(doneIds.size)} size={84} stroke={9} /></div>
        <div className="lm-facts">
          <div><small>Batch</small>{can.manage
            ? <select aria-label="Move to batch" value={s.batch} onChange={e => move(e.target.value)}>{store.batches.map(x => <option key={x.id} value={x.id}>{x.name}{x.status === 'ended' ? ' (ended)' : ''}</option>)}</select>
            : <b>{b.name}</b>}{s.signInOff && <Pill tone="bad">Sign-in off</Pill>}</div>
          <div><small>Pace</small><Pill tone={pc.tone}>{pc.label}</Pill>{paceNote(pc) && <small className="sub">{paceNote(pc)}</small>}</div>
          <div><small>Project milestones</small><b>{m.found.length} of {m.due.length} found</b></div>
          <div><small>Final assessment</small><b>{s.quiz ? `${s.quiz}%` : 'Not taken'}</b></div>
          <div><small>Last active</small><b>{ago(s.lastActive)}</b></div>
        </div>
        <h3>Day by day</h3>
        <div className="daygrid">
          {UNITS.map((u, i) => {
            const d = doneIds.has(u.id), late = !d && i < n && b.status === 'running'
            return <span key={u.id} className={d ? 'd' : late ? 'l' : i >= n ? 'x' : ''} title={`Day ${u.n}: ${u.title} · opens ${fmtDate(dates[i])}`}>{u.n}</span>
          })}
        </div>
        <p className="small muted legend"><span className="d" />Done <span className="l" />Open, not done <span className="x" />Not open yet</p>
        <RepoPanel ctx={ctx} s={s} b={b} m={m} />
      </div>
    </Modal>
  )
}

function RepoPanel({ ctx, s, b, m }) {
  const { act, can } = ctx
  const [edit, setEdit] = useState(!s.repo && can.manage)
  const [val, setVal] = useState(s.repo || '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const save = async e => {
    e.preventDefault(); setBusy(true); setErr('')
    let r
    try { r = await act.setRepo(s.id, val) } catch (x) { setErr(x.message) }
    setBusy(false); if (r !== undefined) setEdit(false)
  }
  const sc = s.scan
  return (
    <>
      <h3>Project repo</h3>
      {edit ? (
        <form className="repo-form" onSubmit={save}>
          <input aria-label="GitHub repo" placeholder="owner/name or https://github.com/owner/name" value={val} onChange={e => setVal(e.target.value)} />
          <button className="btn primary sm" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save repo'}</button>
          {s.repo && <button type="button" className="btn ghost sm" onClick={() => { setEdit(false); setVal(s.repo); setErr('') }}>Cancel</button>}
          {err && <small className="bad-text">{err}</small>}
        </form>
      ) : !s.repo ? <p className="muted">No repo linked yet.</p> : (
        <div className="repo-line">
          <a href={`https://github.com/${s.repo}`} target="_blank" rel="noopener noreferrer"><Icon n="git" s={16} />{s.repo}</a>
          {can.manage && <button className="linkbtn" onClick={() => setEdit(true)}>Change</button>}
          {can.manage && b.status === 'running' && s.access && <ScanButton ctx={ctx} label="Check now" opts={{ enrolmentId: s.id }} sm />}
        </div>
      )}
      {s.repo && <p className="small muted">{!sc ? 'Not checked yet. The nightly check, or Check now, reads it.' : <>
        Checked {when(sc.checkedAt)}. {sc.ok ? <>{sc.commits ?? 0} commits{sc.lastCommitAt && <>; last {daysAgo(sc.lastCommitAt)}: “{sc.lastCommitMsg}”{sc.lastCommitSha ? ` (${sc.lastCommitSha.slice(0, 7)})` : ''}</>}.</> : <span className="bad-text">{sc.error}</span>}</>}</p>}
      {!s.repo && can.manage && <p className="small muted">Learners link their own repo from their Progress page, or you can add it here. Changing the repo clears its old results.</p>}
      <ul className="msl">
        {m.all.map(u => {
          const r = s.ms?.[u.id], isDue = m.due.includes(u)
          return (
            <li key={u.id} className={r?.done ? 'ok' : isDue ? 'due' : ''}>
              <span className="tdot">{r?.done && <Icon n="check" s={12} w={3} />}</span>
              <span><b>{u.milestone}</b><small>Day {u.n} · looks for {describeCheck(u.check)}{r?.done && r.doneAt ? ` · found ${when(r.doneAt)}` : r?.detail ? ` · ${r.detail}` : ''}</small></span>
              {r?.done ? <Pill tone="good">Found</Pill> : isDue ? <Pill tone={s.repo ? 'ok' : 'bad'}>{s.repo ? 'Not found yet' : 'Due'}</Pill> : <Pill>Not open yet</Pill>}
            </li>
          )
        })}
      </ul>
    </>
  )
}

export function Signups({ ctx }) {
  const { store, act } = ctx
  if (act.live) return <LiveSignups ctx={ctx} />
  const open = store.batches.filter(b => b.open && b.status !== 'ended')
  const total = store.signups.reduce((a, s) => a + s.amount, 0)
  return (
    <>
      <header className="ahead"><div><h1>Sign-ups and payments</h1><p className="muted">People who signed up and paid on the website are added to an open batch by email.</p></div></header>
      <div className="kpis">
        {[['Sign-ups this week', store.signups.length], ['Collected this week', '₹' + total.toLocaleString('en-IN')], ['Course fee', '₹' + PRICE.toLocaleString('en-IN')], ['Open batches', open.length]].map(([l, v]) => <div key={l} className="kpi"><small>{l}</small><b>{v}</b></div>)}
      </div>
      <section className="card">
        <h2>Open for sign-up</h2>
        <p className="muted small">New paid learners go to the first open batch with free seats. Open or close a batch from its page.</p>
        <ul className="people">
          {open.map(b => { const n = store.students.filter(s => s.batch === b.id).length; return <li key={b.id}><span className="who"><span><b>{b.name}</b><small>{durationOf(b.duration).label} · starts {fmtDate(parseISO(b.start), { day: 'numeric', month: 'short', year: 'numeric' })}</small></span></span><span className="tprog"><Bar value={(n / b.seats) * 100} color="var(--sky)" /><small>{n}/{b.seats}</small></span></li> })}
          {!open.length && <li className="muted">No batch is open. Web sign-ups will wait until one opens.</li>}
        </ul>
      </section>
      <section className="card">
        <h2>Recent payments</h2>
        <div className="scroll"><table className="tbl stack">
          <thead><tr><th>Name</th><th>Email</th><th>Batch</th><th>Amount</th><th>Status</th></tr></thead>
          <tbody>{store.signups.map((s, i) => (
            <tr key={i}><td>{s.name}</td><td>{s.email}</td>
              <td><select aria-label={`Batch for ${s.name}`} value={s.batch} onChange={e => act.moveSignup(i, e.target.value)}>{store.batches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></td>
              <td>₹{s.amount.toLocaleString('en-IN')}</td><td><Pill tone="good">Paid</Pill></td></tr>
          ))}</tbody>
        </table></div>
        <p className="small muted">Sample payments. A real payment gateway gets connected later.</p>
      </section>
    </>
  )
}

// Live mode: payments are not on yet, so web sign-ups wait here as requests.
function LiveSignups({ ctx }) {
  const { store, act } = ctx
  const [pick, setPick] = useState({})
  const [busy, setBusy] = useState(null)
  const [msg, setMsg] = useState(null)
  const open = store.batches.filter(b => b.open && b.status !== 'ended')
  const pending = store.signups.filter(s => s.status === 'pending')
  const done = store.signups.filter(s => s.status !== 'pending')
  const fallback = (open[0] || store.batches[0])?.id || ''
  const add = async r => {
    setBusy(r.id); setMsg(null)
    const res = await act.approveSignup(r, pick[r.id] || r.batch || fallback)
    setBusy(null)
    if (res) setMsg(res.map(x => `${x.email}: ${RESULT[x.status] || x.status}${x.message ? ` (${x.message})` : ''}`).join(' · '))
  }
  const when = at => new Date(at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
  return (
    <>
      <header className="ahead"><div><h1>Sign-ups</h1><p className="muted">People who signed up on the website. Payments are not switched on yet, so add each person to a batch yourself. They then get an invite email.</p></div></header>
      <div className="kpis">
        {[['Waiting', pending.length], ['Added', done.filter(s => s.status === 'added').length], ['Open batches', open.length], ['Course fee (later)', '₹' + PRICE.toLocaleString('en-IN')]].map(([l, v]) => <div key={l} className="kpi"><small>{l}</small><b>{v}</b></div>)}
      </div>
      {msg && <p className="notice">{msg}</p>}
      <section className="card">
        <h2>Waiting to be added</h2>
        <div className="scroll"><table className="tbl stack">
          <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Asked</th><th>Batch</th><th></th></tr></thead>
          <tbody>{pending.map(r => (
            <tr key={r.id}><td>{r.name}</td><td>{r.email}</td><td>{r.phone || '-'}</td><td>{when(r.at)}</td>
              <td><select aria-label={`Batch for ${r.name}`} value={pick[r.id] || r.batch || fallback} onChange={e => setPick(p => ({ ...p, [r.id]: e.target.value }))}>{store.batches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></td>
              <td><span className="row-btns"><button className="btn primary sm" disabled={busy === r.id || !store.batches.length} onClick={() => add(r)}>{busy === r.id ? 'Adding…' : 'Add and invite'}</button>
                <button className="btn ghost sm" disabled={busy === r.id} onClick={() => act.declineSignup(r)}>Decline</button></span></td></tr>
          ))}</tbody>
        </table></div>
        {!pending.length && <p className="muted">No sign-ups waiting.</p>}
      </section>
      {!!done.length && <section className="card">
        <h2>Handled</h2>
        <div className="scroll"><table className="tbl stack">
          <thead><tr><th>Name</th><th>Email</th><th>Batch</th><th>Status</th></tr></thead>
          <tbody>{done.slice(0, 50).map(r => <tr key={r.id}><td>{r.name}</td><td>{r.email}</td><td>{batchOf(store, r.batch)?.name || '-'}</td><td><Pill tone={r.status === 'added' ? 'good' : 'muted'}>{r.status === 'added' ? 'Added' : 'Declined'}</Pill></td></tr>)}</tbody>
        </table></div>
      </section>}
    </>
  )
}
