// The real app: Supabase sign-in, data from the database.
// Addresses:  /        learner sign-in and course
//             /admin   admin sign-in and admin screens
//             /join    public landing page and sign-up (no real payment yet)
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { sb, ARRIVED_BY, ARRIVAL_ERROR, loadCurriculum, loadProfile, loadLearnerStore, loadAdminStore, loadPublicStore, makeLiveActions, isStaff } from './live.js'
import { Student } from './Student.jsx'
import { Admin } from './Admin.jsx'
import { PublicSite } from './Public.jsx'
import { Icon, Logo } from './ui.jsx'
import { CodeForm, LearnerAuth, AdminAuth } from './SignIn.jsx'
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
  const [toast, setToast] = useState(null)
  const notify = useCallback((text, bad = false) => setToast({ text, bad, at: Date.now() }), [])

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), toast.bad ? 9000 : 4000); return () => clearTimeout(t) }, [toast])
  useEffect(() => { loadCurriculum().catch(e => notify(e.message, true)).finally(() => setReady(true)) }, [notify])
  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = sb.auth.onAuthStateChange((ev, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => { const f = () => setRoute(routeOf()); addEventListener('popstate', f); return () => removeEventListener('popstate', f) }, [])

  const nav = p => { history.pushState(null, '', p); setRoute(routeOf()); scrollTo(0, 0) }
  const signOut = () => sb.auth.signOut()
  // Arrived from an invite email: say how signing in works from now on.
  useEffect(() => { if (ARRIVED_BY === 'invite' && session) notify('Welcome to metaAcademy. Next time, sign in with your email and the code we send you.') }, [session && session.user.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const userId = session?.user?.id, email = session?.user?.email

  let body
  if (!ready || session === undefined) body = <Loading />
  else if (route === 'public') body = <PublicLive notify={notify} onGoSignIn={() => nav('/')} />
  else if (!session) body = <SignIn admin={route === 'admin'} onJoin={() => nav('/join')} />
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
// Email, then the one-time code Supabase emails. shouldCreateUser: false, so only people the team has added can sign in.
const sendCode = async email => {
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } })
  return { error: error?.message }
}
const verifyCode = async (email, token) => {
  const { error } = await sb.auth.verifyOtp({ email, token, type: 'email' })
  return { error: error?.message }
}

function SignIn({ admin, onJoin }) {
  const initialMsg = ARRIVAL_ERROR ? { bad: true, text: `That email link did not work (${ARRIVAL_ERROR}). Sign in with a code instead.` } : null
  const form = <CodeForm admin={admin} sendCode={sendCode} verifyCode={verifyCode} onJoin={onJoin} initialMsg={initialMsg} />
  return admin ? <AdminAuth>{form}</AdminAuth> : <LearnerAuth>{form}</LearnerAuth>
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
