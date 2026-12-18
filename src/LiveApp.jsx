// The real app: Supabase sign-in, data from the database.
// Addresses:  /        learner sign-in and course
//             /admin   admin sign-in and admin screens
//             /join    public landing page and sign-up (no real payment yet)
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { sb, ARRIVED_BY, ARRIVAL_ERROR, loadCurriculum, loadProfile, loadLearnerStore, loadAdminStore, loadPublicStore, makeLiveActions, isStaff } from './live.js'
import { Student } from './Student.jsx'
import { Admin } from './Admin.jsx'
import { PublicSite } from './Public.jsx'
import { Icon, Logo, Bar } from './ui.jsx'
import { UNITS } from './data.js'

const routeOf = () => {
  const p = location.pathname.replace(/\/+$/, '')
  return p === '/admin' ? 'admin' : p === '/join' ? 'public' : 'learn'
}

// Any failed action shows a message instead of breaking the screen. A failed action returns undefined.
const safe = (act, notify) => Object.fromEntries(Object.entries(act).map(([k, f]) => [k,
  typeof f !== 'function' ? f : async (...a) => { try { return await f(...a) } catch (e) { notify(e.message || String(e), true); return undefined } }]))

export default function LiveApp() {
  const [route, setRoute] = useState(routeOf)
  const [ready, setReady] = useState(false)
  const [session, setSession] = useState(undefined) // undefined while checking
  const [needPw, setNeedPw] = useState(ARRIVED_BY === 'invite' || ARRIVED_BY === 'recovery')
  const [toast, setToast] = useState(null)
  const notify = useCallback((text, bad = false) => setToast({ text, bad, at: Date.now() }), [])

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), toast.bad ? 9000 : 4000); return () => clearTimeout(t) }, [toast])
  useEffect(() => { loadCurriculum().catch(e => notify(e.message, true)).finally(() => setReady(true)) }, [notify])
  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = sb.auth.onAuthStateChange((ev, s) => { setSession(s); if (ev === 'PASSWORD_RECOVERY') setNeedPw(true) })
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => { const f = () => setRoute(routeOf()); addEventListener('popstate', f); return () => removeEventListener('popstate', f) }, [])

  const nav = p => { history.pushState(null, '', p); setRoute(routeOf()); scrollTo(0, 0) }
  const signOut = async () => { await sb.auth.signOut(); setNeedPw(false) }
  const userId = session?.user?.id, email = session?.user?.email

  let body
  if (!ready || session === undefined) body = <Loading />
  else if (route === 'public') body = <PublicLive notify={notify} onGoSignIn={() => nav('/')} />
  else if (!session) body = <SignIn admin={route === 'admin'} onJoin={() => nav('/join')} />
  else if (needPw) body = <SetPassword email={email} invited={ARRIVED_BY === 'invite'} onDone={() => { setNeedPw(false); notify('Password saved.') }} />
  else if (route === 'admin') body = <AdminLive key={userId} userId={userId} email={email} notify={notify} onSignOut={signOut} nav={nav} />
  else body = <LearnerLive key={userId} userId={userId} notify={notify} onSignOut={signOut} nav={nav} />

  return (
    <>
      {body}
      {toast && <div className={`toast${toast.bad ? ' bad' : ''}`} role="status"><span>{toast.text}</span><button onClick={() => setToast(null)} aria-label="Close"><Icon n="x" s={16} /></button></div>}
    </>
  )
}

const Loading = ({ text = 'Loading…' }) => <div className="loading"><Logo /><span>{text}</span></div>

function Gate({ title, children, onSignOut }) {
  return (
    <div className="auth admin-auth">
      <div className="admin-box">
        <Logo />
        <h1>{title}</h1>
        {children}
        {onSignOut && <button className="btn ghost block" onClick={onSignOut}><Icon n="out" />Sign out</button>}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Signing in
// ---------------------------------------------------------------------------
function SignIn({ admin, onJoin }) {
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [mode, setMode] = useState('password') // password | link | reset
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(ARRIVAL_ERROR ? { bad: true, text: `That email link did not work (${ARRIVAL_ERROR}). Ask for a new one below.` } : null)
  const back = location.origin + location.pathname

  const submit = async e => {
    e.preventDefault(); setBusy(true); setMsg(null)
    const addr = email.trim().toLowerCase()
    let error
    if (mode === 'password') ({ error } = await sb.auth.signInWithPassword({ email: addr, password: pw }))
    else if (mode === 'link') {
      ({ error } = await sb.auth.signInWithOtp({ email: addr, options: { shouldCreateUser: false, emailRedirectTo: back } }))
      if (!error) setMsg({ text: `Check ${addr} for a sign-in link. It works once.` })
    } else {
      ({ error } = await sb.auth.resetPasswordForEmail(addr, { redirectTo: back }))
      if (!error) setMsg({ text: `If ${addr} has an account, a link to set a new password is on its way.` })
    }
    if (error) {
      const t = /banned/i.test(error.message) ? 'Your sign-in is switched off. Please contact the metaAcademy team.'
        : /invalid login/i.test(error.message) ? 'That email and password do not match. Try again, or get a sign-in link by email.'
        : /signups not allowed|not found|user not found/i.test(error.message) ? 'We could not find an account for that email. Ask the metaAcademy team to add you.'
        : error.message
      setMsg({ bad: true, text: t })
    }
    setBusy(false)
  }

  const form = (
    <form onSubmit={submit} className={admin ? 'admin-box' : undefined}>
      {admin && <Logo sub="Admin" />}
      <h1>{admin ? 'Admin sign-in' : mode === 'reset' ? 'Set a new password' : 'Sign in to your course'}</h1>
      <p className="muted">{admin ? 'For metadatum staff who run batches.' : 'Use the email your batch invite was sent to.'}</p>
      <label htmlFor="l-email">{admin ? 'Work email' : 'Email'}</label>
      <input id="l-email" type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" />
      {mode === 'password' && <>
        <label htmlFor="l-pw">Password</label>
        <input id="l-pw" type="password" value={pw} onChange={e => setPw(e.target.value)} required autoComplete="current-password" />
      </>}
      {msg && <p className={`notice${msg.bad ? ' bad' : ''}`}>{msg.text}</p>}
      <button className="btn primary block" type="submit" disabled={busy}>
        {admin && <Icon n="shield" />}{busy ? 'Please wait…' : mode === 'password' ? (admin ? 'Sign in to admin' : 'Sign in') : mode === 'link' ? 'Email me a sign-in link' : 'Email me a reset link'}
      </button>
      <p className="small">
        {mode !== 'password' && <button type="button" className="linkbtn" onClick={() => { setMode('password'); setMsg(null) }}>Sign in with password</button>}
        {mode !== 'link' && <>{mode !== 'password' && ' · '}<button type="button" className="linkbtn" onClick={() => { setMode('link'); setMsg(null) }}>Email me a sign-in link</button></>}
        {mode !== 'reset' && <> · <button type="button" className="linkbtn" onClick={() => { setMode('reset'); setMsg(null) }}>Forgot password?</button></>}
      </p>
      {!admin && <p className="small">New here? <button type="button" className="linkbtn" onClick={onJoin}>Join a batch</button></p>}
    </form>
  )

  if (admin) return <div className="auth admin-auth">{form}</div>
  return (
    <div className="auth learner">
      <section className="auth-art" aria-hidden="true">
        <Logo />
        <div className="art-stack">
          <div className="art-card a1"><span className="dot" style={{ background: '#16a3a0' }} /><b>Git and GitHub</b><small>Day 8 · Completed</small><Icon n="check" /></div>
          <div className="art-card a2"><span className="dot" style={{ background: '#e8a21a' }} /><b>ETL pipelines</b><small>Day 13 · Up next</small><Bar value={35} color="#ff7a1a" /></div>
          <div className="art-card a3"><Icon n="award" s={28} /><b>Certificate</b><small>Unlocks at 100%</small></div>
        </div>
        <h2>Learn by building a real app, one day at a time.</h2>
      </section>
      <section className="auth-form">{form}</section>
    </div>
  )
}

function SetPassword({ email, invited, onDone }) {
  const [a, setA] = useState(''), [b, setB] = useState('')
  const [busy, setBusy] = useState(false), [err, setErr] = useState(null)
  const submit = async e => {
    e.preventDefault(); setErr(null)
    if (a.length < 8) return setErr('Use at least 8 characters.')
    if (a !== b) return setErr('The two passwords do not match.')
    setBusy(true)
    const { error } = await sb.auth.updateUser({ password: a })
    setBusy(false)
    if (error) setErr(error.message); else onDone()
  }
  return (
    <div className="auth admin-auth">
      <form className="admin-box" onSubmit={submit}>
        <Logo />
        <h1>{invited ? 'Welcome to metaAcademy' : 'Set a new password'}</h1>
        <p className="muted">{invited ? `Choose a password for ${email} so you can sign in next time.` : `New password for ${email}.`}</p>
        <label htmlFor="np1">New password</label>
        <input id="np1" type="password" value={a} onChange={e => setA(e.target.value)} required autoComplete="new-password" minLength={8} />
        <label htmlFor="np2">Type it again</label>
        <input id="np2" type="password" value={b} onChange={e => setB(e.target.value)} required autoComplete="new-password" minLength={8} />
        {err && <p className="notice bad">{err}</p>}
        <button className="btn primary block" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
        <p className="small muted">You can also skip this and sign in with an email link each time.</p>
        <button type="button" className="linkbtn" onClick={onDone}>Skip for now</button>
      </form>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Learner, admin and public screens on live data
// ---------------------------------------------------------------------------
function LearnerLive({ userId, notify, onSignOut, nav }) {
  const [state, setState] = useState({ loading: true })
  const [store, setStore] = useState(null)
  const load = useCallback(async () => {
    const profile = await loadProfile(userId)
    if (!profile) return setState({ gate: 'no-profile' })
    if (profile.disabled_at) return setState({ gate: 'off', profile })
    if (isStaff(profile.role)) return setState({ gate: 'staff', profile })
    const st = await loadLearnerStore(profile)
    if (st.gate) return setState({ gate: st.gate, profile, info: st })
    setStore(st); setState({ profile })
    sb.rpc('touch_last_active').then(() => {})
  }, [userId])
  useEffect(() => { load().catch(e => setState({ error: e.message })) }, [load])
  const act = useMemo(() => safe(makeLiveActions({ reload: load, setStore, userId }), notify), [load, setStore, userId, notify])

  if (state.loading) return <Loading text="Loading your course…" />
  if (state.error) return <Gate title="Something went wrong" onSignOut={onSignOut}><p className="notice bad">{state.error}</p><button className="btn primary block" onClick={() => location.reload()}>Try again</button></Gate>
  if (state.gate === 'ended') return (
    <Gate title="Your batch has ended" onSignOut={onSignOut}>
      <p className="muted">{state.info.batch.name} ended{state.info.batch.endedAt ? ` on ${new Date(state.info.batch.endedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}. You finished {state.info.done} of {UNITS.length} topics.</p>
      <p className="muted">Course access is closed now. If you need more time, please contact the metaAcademy team.</p>
    </Gate>
  )
  if (state.gate === 'off') return <Gate title="Your sign-in is switched off" onSignOut={onSignOut}><p className="muted">Your progress is kept. Please contact the metaAcademy team to switch it back on.</p></Gate>
  if (state.gate === 'paused') return <Gate title="Your access is paused" onSignOut={onSignOut}><p className="muted">Your course access is switched off for now. Please contact the metaAcademy team.</p></Gate>
  if (state.gate) return (
    <Gate title={state.gate === 'staff' ? 'This is a staff account' : 'You are not in a batch yet'} onSignOut={onSignOut}>
      {state.gate === 'staff'
        ? <><p className="muted">Staff accounts (super admins, admins and mentors) are not enrolled in a course.</p><button className="btn primary block" onClick={() => nav('/admin')}>Go to admin</button></>
        : <p className="muted">Your account is set up, but no batch has been assigned. Please ask the metaAcademy team to add you.</p>}
    </Gate>
  )
  return <Student store={store} act={act} onSignOut={onSignOut} />
}

function AdminLive({ userId, email, notify, onSignOut, nav }) {
  const [state, setState] = useState({ loading: true })
  const [store, setStore] = useState(null)
  const [role, setRole] = useState(null)
  const reload = useCallback(async () => {
    // Read the role again each time, so a role change by a super admin shows up at the next refresh.
    const profile = await loadProfile(userId)
    if (!profile || profile.disabled_at || !isStaff(profile.role)) { setState({ gate: profile?.disabled_at ? 'off' : 'none' }); return }
    setRole(profile.role)
    setStore(await loadAdminStore(profile.role))
  }, [userId])
  useEffect(() => { reload().then(() => setState(s => (s.gate ? s : {}))).catch(e => setState({ error: e.message })) }, [reload])
  const act = useMemo(() => safe(makeLiveActions({ reload, setStore, userId }), notify), [reload, userId, notify])

  if (state.loading) return <Loading text="Loading admin…" />
  if (state.error) return <Gate title="Something went wrong" onSignOut={onSignOut}><p className="notice bad">{state.error}</p><button className="btn primary block" onClick={() => location.reload()}>Try again</button></Gate>
  if (state.gate === 'off') return <Gate title="Your sign-in is switched off" onSignOut={onSignOut}><p className="muted">Please contact a metaAcademy super admin.</p></Gate>
  if (state.gate) return (
    <Gate title="No admin access" onSignOut={onSignOut}>
      <p className="muted">{email} is not an admin. If you are a learner, go to your course.</p>
      <button className="btn primary block" onClick={() => nav('/')}>Go to my course</button>
    </Gate>
  )
  return <Admin store={store} act={act} onSignOut={onSignOut} who={email} role={role} meId={userId} />
}

function PublicLive({ notify, onGoSignIn }) {
  const [store, setStore] = useState(null)
  useEffect(() => { loadPublicStore().then(setStore).catch(e => { notify(e.message, true); setStore({ batches: [], students: [], signups: [], myDone: [] }) }) }, [notify])
  const act = useMemo(() => safe(makeLiveActions({ reload: async () => {}, setStore, userId: null }), notify), [notify])
  if (!store) return <Loading />
  return <PublicSite store={store} act={act} onGoSignIn={onGoSignIn} />
}
