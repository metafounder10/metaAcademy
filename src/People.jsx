// Super admin screens: people and roles, sign-ins, password resets, intern import and the audit log.
// The server (api/people.js, api/invite.js) and the database check every one of these again.
import React, { useMemo, useState } from 'react'
import { Icon, Avatar, Pill, Modal, ago } from './ui.jsx'
import { parseInterns } from './interns.js'

export const ROLE_LABEL = { super_admin: 'Super admin', admin: 'Admin', mentor: 'Mentor', learner: 'Learner' }
export const ROLE_NOTE = {
  super_admin: 'Everything an admin does, plus people and roles, sign-ins, password resets, intern import and the audit log.',
  admin: 'Runs batches and learners: adds learners by email, starts and ends batches, handles sign-ups.',
  mentor: 'Sees every batch, learner, progress and repo, but cannot change anything.',
  learner: 'Takes the course in their batch.',
}
const ROLE_TONE = { super_admin: 'accent', admin: 'sky', mentor: 'ok', learner: 'muted' }
const ROLE_ORDER = ['super_admin', 'admin', 'mentor', 'learner']
const STAFF = ['super_admin', 'admin', 'mentor']
const when = iso => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })

export const RolePill = ({ role }) => <Pill tone={ROLE_TONE[role] || 'muted'}>{ROLE_LABEL[role] || role}</Pill>

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------
export function People({ ctx }) {
  const { store, act, meId } = ctx
  const people = store.people || []
  const [q, setQ] = useState(''), [rf, setRf] = useState('staff'), [sf, setSf] = useState('all')
  const [confirm, setConfirm] = useState(null) // { kind: 'role' | 'off' | 'on' | 'reset', p, role? }
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  const [msg, setMsg] = useState(null)
  const batchName = id => store.batches.find(b => b.id === id)?.name
  const list = useMemo(() => people
    .filter(p => (rf === 'all' || (rf === 'staff' ? STAFF.includes(p.role) : p.role === rf))
      && (sf === 'all' || (sf === 'off' ? p.signInOff : !p.signInOff))
      && (p.name + ' ' + p.email).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || a.name.localeCompare(b.name)), [people, q, rf, sf])
  const count = r => people.filter(p => p.role === r && !p.signInOff).length
  const supers = count('super_admin')
  const [n, setN] = useState(50)

  const done = async (p, kind, r) => {
    setConfirm(null)
    if (!r) return
    if (kind === 'role') setMsg({ text: `${p.name} is now ${ROLE_LABEL[r.role].toLowerCase()}.` })
    if (kind === 'off') setMsg(r.warning ? { bad: true, text: r.warning } : { text: `${p.name}'s sign-in is off. Their progress is kept.` })
    if (kind === 'on') setMsg({ text: `${p.name}'s sign-in is back on.` })
    if (kind === 'reset') setMsg({ text: act.live ? `A reset link is on its way to ${p.email}. It lets them set a new password once.` : `Demo: no email goes out. In the live app ${p.email} would get a one-time reset link.` })
  }

  return (
    <>
      <header className="ahead"><div><h1>People</h1><p className="muted">Staff roles, sign-ins and password resets. Only super admins see this page.</p></div>
        <div className="row-btns">
          <button className="btn ghost" onClick={() => setImporting(true)}><Icon n="upload" />Import interns</button>
          <button className="btn primary" onClick={() => setAdding(true)}><Icon n="plus" />Add staff</button>
        </div></header>
      <div className="kpis">
        {[['Super admins', supers, 'Sign-in on'], ['Admins', count('admin'), 'Sign-in on'], ['Mentors', count('mentor'), 'Sign-in on'],
          ['Learners with an account', people.filter(p => p.role === 'learner').length, 'Signed in at least once or invited'],
          ['Sign-ins off', people.filter(p => p.signInOff).length, 'Progress kept', 'hot']].map(([l, v, s, hot]) => (
          <div key={l} className={`kpi${hot ? ' hot' : ''}`}><small>{l}</small><b>{v}</b><em>{s}</em></div>
        ))}
      </div>
      {supers === 1 && <p className="notice">There is one super admin. metaAcademy always keeps at least one, so make a second person super admin before that one can step down or be switched off.</p>}
      {msg && <p className={`notice${msg.bad ? ' bad' : ''}`} role="status">{msg.text}</p>}
      <section className="card">
        <div className="filters">
          <div className="search"><Icon n="search" s={16} /><input aria-label="Search people" placeholder="Search name or email" value={q} onChange={e => setQ(e.target.value)} /></div>
          <select aria-label="Role" value={rf} onChange={e => setRf(e.target.value)}>
            <option value="staff">All staff</option><option value="all">Everyone</option>
            {ROLE_ORDER.map(r => <option key={r} value={r}>{ROLE_LABEL[r]}s</option>)}
          </select>
          <select aria-label="Sign-in" value={sf} onChange={e => setSf(e.target.value)}><option value="all">Any sign-in</option><option value="on">Sign-in on</option><option value="off">Sign-in off</option></select>
          <span className="muted small">{list.length} shown</span>
        </div>
        <div className="scroll">
          <table className="tbl stack">
            <thead><tr><th>Person</th><th>Role</th><th>Batch</th><th>Last active</th><th>Sign-in</th><th>Password</th></tr></thead>
            <tbody>
              {list.slice(0, n).map(p => {
                const me = p.id === meId
                return (
                  <tr key={p.id}>
                    <td><span className="who"><Avatar name={p.name} s={30} /><span><b>{p.name}{me ? ' (you)' : ''}</b><small>{p.email}</small></span></span></td>
                    <td><select aria-label={`Role for ${p.name}`} value={p.role} onChange={e => setConfirm({ kind: 'role', p, role: e.target.value })}>
                      {ROLE_ORDER.map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></td>
                    <td>{batchName(p.batch) || <span className="muted">-</span>}</td>
                    <td>{ago(p.lastActive)}</td>
                    <td>{me ? <small className="muted">Yours stays on</small>
                      : <label className="switch"><input type="checkbox" checked={!p.signInOff} onChange={e => setConfirm({ kind: e.target.checked ? 'on' : 'off', p })} aria-label={`Sign-in for ${p.name}`} /><span /></label>}</td>
                    <td><button className="btn ghost sm" disabled={p.signInOff} title={p.signInOff ? 'Switch their sign-in on first' : undefined} onClick={() => setConfirm({ kind: 'reset', p })}><Icon n="key" s={15} />Send reset link</button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {list.length > n && <button className="btn ghost" onClick={() => setN(n + 100)}>Show more ({list.length - n} left)</button>}
        {!list.length && <p className="muted">No one matches.</p>}
      </section>
      {confirm && <PersonConfirm {...confirm} me={confirm.p.id === meId} supers={supers} live={act.live} onClose={() => setConfirm(null)}
        onDo={async () => {
          const { kind, p, role } = confirm
          try {
            const r = kind === 'role' ? await act.setRole(p.id, role) : kind === 'reset' ? await act.sendReset(p.id) : await act.setSignIn(p.id, kind === 'on')
            await done(p, kind, r && (kind === 'role' ? { role } : r))
          } catch (e) { setConfirm(null); setMsg({ bad: true, text: e.message }) }
        }} />}
      {adding && <AddStaff ctx={ctx} onClose={() => setAdding(false)} onDone={t => { setAdding(false); setMsg({ text: t }) }} />}
      {importing && <ImportInterns ctx={ctx} onClose={() => setImporting(false)} />}
    </>
  )
}

function PersonConfirm({ kind, p, role, me, supers, live, onClose, onDo }) {
  const [busy, setBusy] = useState(false)
  const lastSuper = p.role === 'super_admin' && !p.signInOff && supers <= 1
  const title = kind === 'role' ? `Make ${p.name} ${ROLE_LABEL[role].toLowerCase()}?`
    : kind === 'off' ? `Switch off ${p.name}'s sign-in?` : kind === 'on' ? `Switch ${p.name}'s sign-in back on?` : `Send ${p.name} a password reset link?`
  const blocked = (kind === 'role' && role !== 'super_admin' && lastSuper) || (kind === 'off' && lastSuper)
  return (
    <Modal title={title} onClose={onClose}>
      <form className="form" onSubmit={async e => { e.preventDefault(); setBusy(true); await onDo(); setBusy(false) }}>
        {kind === 'role' && <>
          <p><RolePill role={p.role} /> <Icon n="arrow" s={14} /> <RolePill role={role} /></p>
          <p className="small">{ROLE_NOTE[role]}</p>
          {me && role !== 'super_admin' && !blocked && <p className="notice">This is your own account. You lose this page as soon as you save.</p>}
          {role === 'learner' && p.role !== 'learner' && <p className="small muted">They keep their account but lose the admin screens. Add them to a batch if they should take the course.</p>}
        </>}
        {kind === 'off' && <p>{p.name} can't sign in or see any course data until you switch it back on. Their progress, repo and batch place are kept, and nothing is emailed to them.</p>}
        {kind === 'on' && <p>{p.name} can sign in again with their old password, and picks up where they left off.</p>}
        {kind === 'reset' && <>
          <p>Supabase emails {p.email} a one-time link to set a new password. Nobody else sees the link or the password, and their current password keeps working until they change it.</p>
          {!live && <p className="small muted">Demo: no email goes out.</p>}
        </>}
        {blocked && <p className="notice bad">{p.name} is the only super admin whose sign-in is on. Make someone else super admin first.</p>}
        <div className="mfoot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" type="submit" disabled={busy || blocked}>{busy ? 'Saving…' : kind === 'role' ? 'Change role' : kind === 'off' ? 'Switch off' : kind === 'on' ? 'Switch on' : 'Send reset link'}</button></div>
      </form>
    </Modal>
  )
}

function AddStaff({ ctx, onClose, onDone }) {
  const { store, act } = ctx
  const [f, setF] = useState({ email: '', name: '', role: 'admin' })
  const [busy, setBusy] = useState(false)
  const email = f.email.trim().toLowerCase()
  const ok = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
  const existing = (store.people || []).find(p => p.email.toLowerCase() === email)
  return (
    <Modal title="Add staff" onClose={onClose}>
      <form className="form" onSubmit={async e => {
        e.preventDefault(); setBusy(true)
        const r = await act.inviteStaff(email, f.role, f.name.trim())
        setBusy(false)
        if (r) onDone(r.invited ? `Invite sent to ${email} as ${ROLE_LABEL[f.role].toLowerCase()}.` : `${email} is now ${ROLE_LABEL[f.role].toLowerCase()}.${r.signInOff ? ' Their sign-in is still off; switch it on from the list.' : ''}`)
      }}>
        <label htmlFor="st-email">Email</label>
        <input id="st-email" type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} placeholder="name@metadatum.example" required />
        {!existing && <><label htmlFor="st-name">Name (optional)</label>
          <input id="st-name" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></>}
        <label>Role</label>
        <div className="durs" role="radiogroup" aria-label="Role">
          {STAFF.map(r => (
            <button type="button" key={r} role="radio" aria-checked={f.role === r} className={f.role === r ? 'on' : ''} onClick={() => setF({ ...f, role: r })}>
              <b>{ROLE_LABEL[r]}</b><small>{ROLE_NOTE[r]}</small>
            </button>
          ))}
        </div>
        <p className="small muted">{existing ? `${existing.name} already has an account (${ROLE_LABEL[existing.role].toLowerCase()}). This changes their role; no email is sent.` : act.live ? 'They get an invite email to set their password, then sign in at /admin.' : 'Demo: no email goes out.'}</p>
        <div className="mfoot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" type="submit" disabled={busy || !ok}>{busy ? 'Saving…' : existing ? 'Change role' : 'Send invite'}</button></div>
      </form>
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// Intern import: a CSV file or pasted lines with an email and, optionally, a name.
// ---------------------------------------------------------------------------
const RESULT = { added: 'Added', invited: 'Invite sent', existing: 'Sign-in email sent', resent: 'Sign-in email sent again', added_no_email: 'Added, email failed', skipped: 'Not added' }

function ImportInterns({ ctx, onClose }) {
  const { store, act } = ctx
  const usable = store.batches.filter(b => b.status !== 'ended')
  const [bid, setBid] = useState((usable.find(b => b.kind === 'Intern' && b.status === 'upcoming') || usable.find(b => b.kind === 'Intern') || usable[0])?.id || '')
  const [txt, setTxt] = useState('')
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState(null)
  const b = store.batches.find(x => x.id === bid)
  const { rows, bad, dupes } = useMemo(() => parseInterns(txt), [txt])
  const where = useMemo(() => new Map(store.students.map(s => [s.email.toLowerCase(), s.batch])), [store.students])
  const elsewhere = rows.filter(r => where.has(r.email) && where.get(r.email) !== bid)
  const already = rows.filter(r => where.get(r.email) === bid)
  const fresh = rows.length - elsewhere.length - already.length
  const free = b ? b.seats - store.students.filter(s => s.batch === bid).length : 0
  const readFile = async e => { const f = e.target.files?.[0]; if (!f) return; setFile(f.name); setTxt(await f.text()) }
  const added = results ? results.filter(r => r.status !== 'skipped').length : 0
  return (
    <Modal title="Import interns" onClose={onClose} wide>
      {results ? (
        <div className="form">
          <p><b>{added} of {results.length} added</b> to {b?.name}. They show as Invited until they first sign in.</p>
          {!act.live && <p className="muted small">Demo: no invite emails go out.</p>}
          <ul className="results">{results.filter(r => !act.live ? r.status === 'skipped' : true).map(r => <li key={r.email}><span>{r.email}{r.message && <><br /><small>{r.message}</small></>}</span><Pill tone={r.status === 'skipped' || r.status === 'added_no_email' ? 'bad' : 'good'}>{RESULT[r.status] || r.status}</Pill></li>)}</ul>
          <div className="mfoot"><button className="btn primary" onClick={onClose}>Done</button></div>
        </div>
      ) : (
        <form className="form" onSubmit={async e => {
          e.preventDefault(); setBusy(true)
          const r = await act.importLearners(bid, rows)
          setBusy(false)
          if (r) setResults(r)
        }}>
          <label htmlFor="im-batch">Batch</label>
          <select id="im-batch" value={bid} onChange={e => setBid(e.target.value)}>
            {usable.map(x => <option key={x.id} value={x.id}>{x.name} ({x.kind}, {x.status})</option>)}
          </select>
          <label htmlFor="im-file">CSV file</label>
          <input id="im-file" type="file" accept=".csv,.txt,text/csv,text/plain" onChange={readFile} />
          <label htmlFor="im-text">Or paste the list</label>
          <textarea id="im-text" rows="8" value={txt} onChange={e => { setTxt(e.target.value); setFile(null) }} placeholder={'One intern per line: email, then name. A header line is fine.\nemail,name\nasha.k@example.com,Asha K\nravi.m@example.com,Ravi M'} />
          {file && <p className="small muted">Read {file}.</p>}
          <ul className="small import-sum">
            <li><b>{rows.length}</b> intern{rows.length === 1 ? '' : 's'} found{dupes ? `, ${dupes} repeated line${dupes === 1 ? '' : 's'} left out` : ''}</li>
            {!!bad.length && <li className="bad-text">{bad.length} line{bad.length === 1 ? ' has' : 's have'} no email and will be left out: {bad.slice(0, 3).join(' · ')}{bad.length > 3 ? ' …' : ''}</li>}
            {!!elsewhere.length && <li className="bad-text">{elsewhere.length} already in another batch and will be left out. Move them from their learner page.</li>}
            {!!already.length && <li>{already.length} already in this batch{act.live ? '; anyone who has not signed in yet gets a fresh sign-in email' : ''}</li>}
            <li>{fresh} new · {Math.max(0, free)} seats free{fresh > free ? `. Only the first ${Math.max(0, free)} new interns fit.` : ''}</li>
          </ul>
          {act.live && <p className="small muted">Each new intern gets an invite email to set their password. Names go on their profile.</p>}
          <div className="mfoot"><button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
            <button className="btn primary" type="submit" disabled={busy || !rows.length || !b}>{busy ? 'Importing…' : `Import ${rows.length} intern${rows.length === 1 ? '' : 's'}`}</button></div>
        </form>
      )}
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// Audit log
// ---------------------------------------------------------------------------
const roleWord = r => (ROLE_LABEL[r] || r || 'none').toLowerCase()
export function auditText(a) {
  const d = a.details || {}
  switch (a.action) {
    case 'role_changed': return `Role changed from ${roleWord(d.from)} to ${roleWord(d.to)}`
    case 'sign_in_off': return 'Sign-in switched off'
    case 'sign_in_on': return 'Sign-in switched back on'
    case 'account_deleted': return `Account deleted (was ${roleWord(d.role)})`
    case 'learner_added': return `Added to ${d.batch || 'a batch'}${d.source === 'web' ? ' from a web sign-up' : ''}`
    case 'learner_removed': return `Removed from ${d.batch || 'a batch'}`
    case 'learner_moved': return `Moved from ${d.from || 'a batch'} to ${d.to || 'a batch'}`
    case 'access_off': return `Course access paused in ${d.batch || 'their batch'}`
    case 'access_on': return `Course access switched on in ${d.batch || 'their batch'}`
    case 'password_reset_sent': return 'Password reset link sent'
    case 'staff_invited': return `Invited as ${roleWord(d.role)}${d.new_account ? '' : ' (had an account)'}`
    case 'learners_imported': return `Imported ${d.added ?? 0} intern${d.added === 1 ? '' : 's'} into ${d.batch || 'a batch'}${d.skipped ? `, ${d.skipped} left out` : ''}`
    default: return a.action
  }
}
const KINDS = [
  ['all', 'Everything'],
  ['roles', 'Roles and staff', ['role_changed', 'staff_invited', 'account_deleted']],
  ['signin', 'Sign-ins and passwords', ['sign_in_off', 'sign_in_on', 'password_reset_sent']],
  ['learners', 'Learners and batches', ['learner_added', 'learner_removed', 'learner_moved', 'access_off', 'access_on', 'learners_imported']],
]

export function AuditLog({ ctx }) {
  const { store } = ctx
  const all = store.audit || []
  const [q, setQ] = useState(''), [k, setK] = useState('all'), [n, setN] = useState(50)
  const kind = KINDS.find(x => x[0] === k)
  const list = all.filter(a => (!kind[2] || kind[2].includes(a.action))
    && `${a.actorEmail || ''} ${a.targetEmail || ''} ${auditText(a)}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <>
      <header className="ahead"><div><h1>Audit log</h1><p className="muted">Who added, changed or removed whom, and when. Entries can't be edited or deleted, even by super admins.</p></div></header>
      <section className="card">
        <div className="filters">
          <div className="search"><Icon n="search" s={16} /><input aria-label="Search the audit log" placeholder="Search by email or change" value={q} onChange={e => setQ(e.target.value)} /></div>
          <select aria-label="Kind of change" value={k} onChange={e => setK(e.target.value)}>{KINDS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>
          <span className="muted small">{list.length} shown{all.length >= 500 ? ' · newest 500' : ''}</span>
        </div>
        <div className="scroll">
          <table className="tbl stack">
            <thead><tr><th>When</th><th>Who did it</th><th>What changed</th><th>For whom</th></tr></thead>
            <tbody>{list.slice(0, n).map(a => (
              <tr key={a.id}>
                <td>{when(a.at)}</td>
                <td>{a.actorEmail || <span className="muted" title="Changed directly in the database, for example in the Supabase dashboard">Supabase dashboard</span>}</td>
                <td>{auditText(a)}</td>
                <td>{a.targetEmail || <span className="muted">-</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {list.length > n && <button className="btn ghost" onClick={() => setN(n + 100)}>Show more ({list.length - n} left)</button>}
        {!list.length && <p className="muted">Nothing logged yet.</p>}
      </section>
    </>
  )
}
