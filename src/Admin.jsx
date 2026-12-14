import React, { useMemo, useState } from 'react'
import { PHASES, UNITS, DURATIONS, SEATS, PRICE, schedule, durationOf, fmtDate, parseISO, today, isoOf, pct, paceOf, milestoneOf, currentUnit } from './data.js'
import { Icon, Logo, Ring, Bar, Avatar, Pill, Modal, ago } from './ui.jsx'

export function AdminSignIn({ onSignIn }) {
  return (
    <div className="auth admin-auth">
      <form className="admin-box" onSubmit={e => { e.preventDefault(); onSignIn() }}>
        <Logo sub="Admin" />
        <h1>Admin sign-in</h1>
        <p className="muted">For metadatum staff who run batches.</p>
        <label htmlFor="a-email">Work email</label>
        <input id="a-email" type="email" defaultValue="admin@metadatum.example" required />
        <label htmlFor="a-pw">Password</label>
        <input id="a-pw" type="password" defaultValue="demo-password" required />
        <button className="btn primary block" type="submit"><Icon n="shield" />Sign in to admin</button>
        <p className="muted small">Demo: any details work.</p>
      </form>
    </div>
  )
}

const NAV = [['dash', 'Dashboard', 'chart'], ['batches', 'Batches', 'layers'], ['learners', 'Learners', 'users'], ['signups', 'Sign-ups and payments', 'card']]

export function Admin({ store, setStore, onSignOut }) {
  const [view, setView] = useState({ v: 'dash' })
  const [learner, setLearner] = useState(null)
  const go = v => { setView(v); window.scrollTo(0, 0) }
  const ctx = { store, setStore, go, showLearner: setLearner }
  return (
    <div className="admin">
      <aside className="side">
        <Logo sub="Admin" />
        <nav>
          {NAV.map(([id, l, ic]) => (
            <button key={id} className={view.v === id || (id === 'batches' && view.v === 'batch') ? 'on' : ''} onClick={() => go({ v: id })}><Icon n={ic} />{l}</button>
          ))}
        </nav>
        <button className="side-out" onClick={onSignOut}><Icon n="out" />Sign out</button>
      </aside>
      <main className="amain">
        {view.v === 'dash' && <Dashboard ctx={ctx} />}
        {view.v === 'batches' && <Batches ctx={ctx} create={view.create} />}
        {view.v === 'batch' && <BatchDetail ctx={ctx} id={view.id} />}
        {view.v === 'learners' && <Learners ctx={ctx} />}
        {view.v === 'signups' && <Signups ctx={ctx} />}
      </main>
      {learner && <LearnerModal ctx={ctx} id={learner} onClose={() => setLearner(null)} />}
    </div>
  )
}

const batchOf = (store, id) => store.batches.find(b => b.id === id)
const statusOf = b => {
  const s = parseISO(b.start), e = schedule(b.start, b.duration).at(-1), t = today()
  return t < s ? 'Starts soon' : t > e ? 'Finished' : 'Running'
}

export function Dashboard({ ctx }) {
  const { store, go, showLearner } = ctx
  const active = store.students.filter(s => s.status === 'Active')
  const running = store.batches.filter(b => statusOf(b) === 'Running')
  const inRunning = active.filter(s => running.some(b => b.id === s.batch))
  const avg = inRunning.length ? Math.round(inRunning.reduce((a, s) => a + pct(s.done), 0) / inRunning.length) : 0
  const behind = inRunning.filter(s => paceOf(s, batchOf(store, s.batch)).label === 'Behind')
  const byPhase = PHASES.map(ph => ({ ph, n: inRunning.filter(s => s.done < UNITS.length && currentUnit(s.done).phase === ph.id).length }))
  const maxP = Math.max(1, ...byPhase.map(x => x.n))
  const revenue = store.students.filter(s => batchOf(store, s.batch).kind === 'Public').length * PRICE
  const recent = [...inRunning].filter(s => s.done > 0).sort((a, b) => (b.lastActive || '').localeCompare(a.lastActive || '') || b.done - a.done).slice(0, 6)
  return (
    <>
      <header className="ahead"><div><h1>Dashboard</h1><p className="muted">{fmtDate(today(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
        <button className="btn primary" onClick={() => go({ v: 'batches', create: true })}><Icon n="plus" />New batch</button></header>
      <div className="kpis">
        {[['Active learners', active.length, `${inRunning.length} in running batches`],
          ['Batches running', running.length, `${store.batches.length} in total`],
          ['Average progress', `${avg}%`, 'Running batches'],
          ['Behind schedule', behind.length, '3 or more topics behind', 'hot'],
          ['Fees collected', '₹' + (revenue / 100000).toFixed(1) + 'L', `${store.signups.length} sign-ups this week`]].map(([l, v, s, hot]) => (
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
          <p className="muted small">Learners 3 or more topics behind their batch schedule</p>
          <ul className="people">
            {behind.slice(0, 6).map(s => (
              <li key={s.id}><button onClick={() => showLearner(s.id)}><Avatar name={s.name} s={30} /><span><b>{s.name}</b><small>{batchOf(store, s.batch).name} · Day {s.done + 1}</small></span><Pill tone="bad">Behind</Pill></button></li>
            ))}
            {!behind.length && <li className="muted">Everyone is on track.</li>}
          </ul>
        </section>
      </div>
      <section>
        <h2 className="sec">Batches</h2>
        <div className="bgrid">{store.batches.map(b => <BatchCard key={b.id} b={b} store={store} onOpen={() => go({ v: 'batch', id: b.id })} />)}</div>
      </section>
      <div className="two">
        <section className="card">
          <h2>Recent activity</h2>
          <ul className="feed">
            {recent.map(s => (
              <li key={s.id}><Avatar name={s.name} s={28} /><span><b>{s.name}</b> completed <b>Day {s.done}: {UNITS[s.done - 1].title}</b><small>{batchOf(store, s.batch).name} · {ago(s.lastActive)}</small></span></li>
            ))}
          </ul>
        </section>
        <section className="card">
          <h2>New web sign-ups</h2>
          <ul className="feed">
            {store.signups.slice(0, 5).map((s, i) => (
              <li key={i}><Avatar name={s.name} s={28} /><span><b>{s.name}</b> paid ₹{s.amount.toLocaleString('en-IN')} and joined <b>{batchOf(store, s.batch).name}</b><small>{s.mins < 60 ? `${s.mins} min ago` : `${Math.round(s.mins / 60)} h ago`}</small></span></li>
            ))}
          </ul>
          <button className="linkbtn" onClick={() => go({ v: 'signups' })}>See all sign-ups</button>
        </section>
      </div>
    </>
  )
}

function BatchCard({ b, store, onOpen }) {
  const ss = store.students.filter(s => s.batch === b.id)
  const act = ss.filter(s => s.status === 'Active')
  const avg = act.length ? Math.round(act.reduce((a, s) => a + pct(s.done), 0) / act.length) : 0
  const dates = schedule(b.start, b.duration), st = statusOf(b)
  return (
    <button className="bcard" onClick={onOpen}>
      <span className="bc-top"><Pill tone={b.kind === 'Public' ? 'accent' : 'sky'}>{b.kind}</Pill><Pill tone={st === 'Running' ? 'good' : 'muted'}>{st}</Pill>{b.open && <Pill tone="ok">Open for sign-up</Pill>}</span>
      <b className="bc-name">{b.name}</b>
      <small>{durationOf(b.duration).label} · {fmtDate(dates[0])} to {fmtDate(dates.at(-1), { day: 'numeric', month: 'short', year: 'numeric' })}</small>
      <span className="bc-row"><span>Seats</span><Bar value={(ss.length / b.seats) * 100} color="var(--sky)" /><em>{ss.length}/{b.seats}</em></span>
      <span className="bc-row"><span>Progress</span><Bar value={avg} color="var(--accent)" /><em>{avg}%</em></span>
    </button>
  )
}

export function Batches({ ctx, create }) {
  const { store, setStore, go } = ctx
  const [creating, setCreating] = useState(!!create)
  return (
    <>
      <header className="ahead"><div><h1>Batches</h1><p className="muted">Up to {SEATS} learners per batch. Each batch runs the same course over the length you choose.</p></div>
        <button className="btn primary" onClick={() => setCreating(true)}><Icon n="plus" />New batch</button></header>
      <div className="bgrid">{store.batches.map(b => <BatchCard key={b.id} b={b} store={store} onOpen={() => go({ v: 'batch', id: b.id })} />)}</div>
      {creating && <NewBatch onClose={() => setCreating(false)} onCreate={b => { setStore(s => ({ ...s, batches: [...s.batches, b] })); setCreating(false); go({ v: 'batch', id: b.id }) }} />}
    </>
  )
}

function DurationPicker({ value, onChange, start }) {
  return (
    <div className="durs" role="radiogroup" aria-label="Programme length">
      {DURATIONS.map(d => {
        const end = schedule(start, d.id).at(-1)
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
  const [f, setF] = useState({ name: 'Public cohort 3', kind: 'Public', start: isoOf(new Date(t.getFullYear(), t.getMonth() + 1, 1)), duration: 'm2', seats: SEATS, open: true })
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  return (
    <Modal title="New batch" onClose={onClose} wide>
      <form className="form" onSubmit={e => { e.preventDefault(); onCreate({ ...f, id: 'b' + Date.now(), seats: Number(f.seats) || SEATS }) }}>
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
        <div className="mfoot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" type="submit">Create batch</button></div>
      </form>
    </Modal>
  )
}

export function BatchDetail({ ctx, id }) {
  const { store, setStore, go, showLearner } = ctx
  const b = batchOf(store, id)
  const [q, setQ] = useState('')
  const [inviting, setInviting] = useState(false)
  const [plan, setPlan] = useState(false)
  const ss = store.students.filter(s => s.batch === id)
  const list = ss.filter(s => (s.name + s.email).toLowerCase().includes(q.toLowerCase()))
  const dates = schedule(b.start, b.duration)
  const upd = patch => setStore(s => ({ ...s, batches: s.batches.map(x => (x.id === id ? { ...x, ...patch } : x)) }))
  const setAccess = (sid, v) => setStore(s => ({ ...s, students: s.students.map(x => (x.id === sid ? { ...x, access: v } : x)) }))
  const act = ss.filter(s => s.status === 'Active')
  const avg = act.length ? Math.round(act.reduce((a, s) => a + pct(s.done), 0) / act.length) : 0
  return (
    <>
      <button className="back" onClick={() => go({ v: 'batches' })}><Icon n="back" />All batches</button>
      <header className="ahead">
        <div><h1>{b.name}</h1><p className="muted">{b.kind} batch · {statusOf(b)} · {fmtDate(dates[0], { day: 'numeric', month: 'short', year: 'numeric' })} to {fmtDate(dates.at(-1), { day: 'numeric', month: 'short', year: 'numeric' })}</p></div>
        <button className="btn primary" onClick={() => setInviting(true)}><Icon n="mail" />Add learners by email</button>
      </header>
      <div className="kpis">
        {[['Seats filled', `${ss.length}/${b.seats}`], ['Active', act.length], ['Invited, not started', ss.length - act.length], ['Average progress', `${avg}%`]].map(([l, v]) => <div key={l} className="kpi"><small>{l}</small><b>{v}</b></div>)}
      </div>
      <section className="card">
        <div className="card-head"><h2>Programme length</h2>
          <label className="toggle"><input type="checkbox" checked={!!b.open} onChange={e => upd({ open: e.target.checked })} /> Open for web sign-ups</label></div>
        <p className="muted small">Same {UNITS.length} topics; the length sets how far apart they are scheduled.</p>
        <DurationPicker value={b.duration} onChange={v => upd({ duration: v })} start={b.start} />
        <button className="linkbtn" onClick={() => setPlan(p => !p)}>{plan ? 'Hide' : 'Show'} the day-by-day plan</button>
        {plan && <div className="planlist">{UNITS.map((u, i) => <div key={u.id}><small>{fmtDate(dates[i], { weekday: 'short', day: 'numeric', month: 'short' })}</small><span>Day {u.n} · {u.title}</span></div>)}</div>}
      </section>
      <section className="card">
        <div className="card-head"><h2>Learners</h2>
          <div className="search"><Icon n="search" s={16} /><input aria-label="Search learners" placeholder="Search name or email" value={q} onChange={e => setQ(e.target.value)} /></div></div>
        <LearnerTable list={list} store={store} onOpen={showLearner} onAccess={setAccess} />
      </section>
      {inviting && <Invite b={b} free={b.seats - ss.length} onClose={() => setInviting(false)} onAdd={emails => {
        setStore(s => ({ ...s, students: [...s.students, ...emails.map((e, i) => ({ id: `${id}-n${Date.now()}${i}`, batch: id, name: e.split('@')[0].replace(/[._]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()), email: e, done: 0, status: 'Invited', access: true, lastActive: null, quiz: null }))] }))
      }} />}
    </>
  )
}

function LearnerTable({ list, store, onOpen, onAccess, showBatch }) {
  const [n, setN] = useState(25)
  return (
    <>
      <div className="scroll">
        <table className="tbl stack">
          <thead><tr><th>Learner</th>{showBatch && <th>Batch</th>}<th>Progress</th><th>Current topic</th><th>Milestone</th><th>Pace</th><th>Last active</th>{onAccess && <th>Access</th>}</tr></thead>
          <tbody>
            {list.slice(0, n).map(s => {
              const b = batchOf(store, s.batch), pc = paceOf(s, b), cu = currentUnit(s.done)
              return (
                <tr key={s.id}>
                  <td><button className="who" onClick={() => onOpen(s.id)}><Avatar name={s.name} s={30} /><span><b>{s.name}</b><small>{s.email}</small></span></button></td>
                  {showBatch && <td>{b.name}</td>}
                  <td><span className="tprog"><Bar value={pct(s.done)} color="var(--accent)" /><small>{pct(s.done)}%</small></span></td>
                  <td>{s.done >= UNITS.length ? 'Finished' : `Day ${cu.n}: ${cu.title}`}</td>
                  <td>{milestoneOf(s.done)}</td>
                  <td><Pill tone={pc.tone}>{pc.label}</Pill></td>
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

function Invite({ b, free, onClose, onAdd }) {
  const [txt, setTxt] = useState('')
  const [done, setDone] = useState(null)
  const emails = [...new Set(txt.split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)))]
  return (
    <Modal title={`Add learners to ${b.name}`} onClose={onClose}>
      {done ? (
        <div className="form"><p><b>{done} learners added</b> with course access. They show as Invited until they first sign in.</p>
          <p className="muted small">In this demo no invite emails go out.</p>
          <div className="mfoot"><button className="btn primary" onClick={onClose}>Done</button></div></div>
      ) : (
        <form className="form" onSubmit={e => { e.preventDefault(); const add = emails.slice(0, free); onAdd(add); setDone(add.length) }}>
          <label htmlFor="inv">Email addresses</label>
          <textarea id="inv" rows="6" value={txt} onChange={e => setTxt(e.target.value)} placeholder={'one per line, or separated by commas\nasha.k@example.com\nravi.m@example.com'} />
          <p className="small muted">{emails.length} valid {emails.length === 1 ? 'address' : 'addresses'} · {free} seats free{emails.length > free ? `. Only the first ${free} will be added.` : ''}</p>
          <div className="mfoot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" type="submit" disabled={!emails.length || free <= 0}>Give access</button></div>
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
          <select aria-label="Pace" value={pf} onChange={e => setPf(e.target.value)}>{['all', 'Ahead', 'On track', 'Behind', 'Finished', 'Invited'].map(x => <option key={x} value={x}>{x === 'all' ? 'Any pace' : x}</option>)}</select>
          <span className="muted small">{list.length} shown</span>
        </div>
        <LearnerTable list={list} store={store} onOpen={showLearner} showBatch />
      </section>
    </>
  )
}

export function LearnerModal({ ctx, id, onClose }) {
  const { store, setStore } = ctx
  const s = store.students.find(x => x.id === id)
  const b = batchOf(store, s.batch), pc = paceOf(s, b), dates = schedule(b.start, b.duration)
  const move = bid => setStore(st => ({ ...st, students: st.students.map(x => (x.id === id ? { ...x, batch: bid } : x)) }))
  const doneIds = s.id === 'me' ? new Set(store.myDone) : new Set(UNITS.slice(0, s.done).map(u => u.id))
  return (
    <Modal title="Learner" onClose={onClose} wide>
      <div className="lm">
        <div className="lm-head"><Avatar name={s.name} s={52} /><div><h2>{s.name}</h2><p className="muted">{s.email}</p></div><Ring value={pct(doneIds.size)} size={84} stroke={9} /></div>
        <div className="lm-facts">
          <div><small>Batch</small><select aria-label="Move to batch" value={s.batch} onChange={e => move(e.target.value)}>{store.batches.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
          <div><small>Pace</small><Pill tone={pc.tone}>{pc.label}</Pill></div>
          <div><small>Current milestone</small><b>{milestoneOf(doneIds.size)}</b></div>
          <div><small>Final assessment</small><b>{s.quiz ? `${s.quiz}%` : 'Not taken'}</b></div>
          <div><small>Last active</small><b>{ago(s.lastActive)}</b></div>
        </div>
        <h3>Day by day</h3>
        <div className="daygrid">
          {UNITS.map((u, i) => {
            const d = doneIds.has(u.id), late = !d && dates[i] < today()
            return <span key={u.id} className={d ? 'd' : late ? 'l' : ''} title={`Day ${u.n}: ${u.title}`}>{u.n}</span>
          })}
        </div>
        <p className="small muted legend"><span className="d" />Done <span className="l" />Past its scheduled day <span />Upcoming</p>
      </div>
    </Modal>
  )
}

export function Signups({ ctx }) {
  const { store, setStore } = ctx
  const open = store.batches.filter(b => b.open)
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
              <td><select aria-label={`Batch for ${s.name}`} value={s.batch} onChange={e => setStore(st => ({ ...st, signups: st.signups.map((x, j) => (j === i ? { ...x, batch: e.target.value } : x)), students: st.students.map(x => (x.email === s.email ? { ...x, batch: e.target.value } : x)) }))}>{store.batches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></td>
              <td>₹{s.amount.toLocaleString('en-IN')}</td><td><Pill tone="good">Paid</Pill></td></tr>
          ))}</tbody>
        </table></div>
        <p className="small muted">Sample payments. A real payment gateway gets connected later.</p>
      </section>
    </>
  )
}
