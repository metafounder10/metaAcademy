import React, { useEffect, useMemo, useRef, useState } from 'react'
import { seed, demoStaffFor } from './data.js'
import { Student, StudentSignIn } from './Student.jsx'
import { Admin, AdminSignIn } from './Admin.jsx'
import { PublicSite } from './Public.jsx'
import { makeMockActions } from './mockApi.js'

const KEY = 'metaacademy-demo-v2'
const load = () => { try { const s = JSON.parse(localStorage.getItem(KEY)); return s && s.batches && s.people ? s : null } catch { return null } }

const ROLES = [
  { id: 'student', label: 'Learner' },
  { id: 'admin', label: 'Admin' },
  { id: 'public', label: 'New visitor' },
]

export default function App() {
  const [store, setStore] = useState(() => load() || seed())
  const [role, setRole] = useState(() => (['student', 'admin', 'public'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'student'))
  const [authed, setAuthed] = useState({ student: false, admin: false })
  // Which demo staff member is signed in to admin (super admin, admin or mentor). Their actions go in the audit log.
  const [staffRole, setStaffRole] = useState('super_admin')
  const me = demoStaffFor(staffRole)
  const meRef = useRef(me)
  meRef.current = me
  const act = useMemo(() => makeMockActions(setStore, () => meRef.current), [])

  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(store)) } catch { /* storage off: demo still works */ } }, [store])
  useEffect(() => { try { history.replaceState(null, '', '#' + role) } catch { /* ignore */ } window.scrollTo(0, 0) }, [role])

  const signIn = (r, asRole) => { if (asRole) setStaffRole(asRole); setAuthed(a => ({ ...a, [r]: true })) }
  const signOut = r => setAuthed(a => ({ ...a, [r]: false }))
  const reset = () => { setStore(seed()); setAuthed({ student: false, admin: false }) }

  return (
    <>
      <div className="demobar">
        <span className="demotag">Demo</span>
        <div className="seg" role="tablist" aria-label="View the app as">
          {ROLES.map(r => (
            <button key={r.id} role="tab" aria-selected={role === r.id} className={role === r.id ? 'on' : ''} onClick={() => setRole(r.id)}>{r.label}</button>
          ))}
        </div>
        <span className="demonote">Sample data only. Nothing is sent or charged.</span>
        <button className="linkbtn" onClick={reset}>Reset demo</button>
      </div>
      {role === 'student' && (authed.student
        ? <Student store={store} act={act} onSignOut={() => signOut('student')} />
        : <StudentSignIn onSignIn={() => signIn('student')} onJoin={() => setRole('public')} />)}
      {role === 'admin' && (authed.admin
        ? <Admin key={staffRole} store={store} act={act} onSignOut={() => signOut('admin')} who={me.email} role={staffRole} meId={me.id} />
        : <AdminSignIn onSignIn={r => signIn('admin', r)} />)}
      {role === 'public' && <PublicSite store={store} act={act} onGoSignIn={() => setRole('student')} />}
    </>
  )
}
