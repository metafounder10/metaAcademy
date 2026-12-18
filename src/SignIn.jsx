// Sign-in for everyone (learners and staff): email, then a one-time code from the email. No passwords.
// The live app passes Supabase's signInWithOtp / verifyOtp; the demo passes stand-ins.
import React, { useEffect, useState } from 'react'
import { Icon, Logo, Bar } from './ui.jsx'
import { CODE, RESEND_AFTER, friendlyAuthError } from './authMessages.js'

// sendCode(email) and verifyCode(email, code) resolve to { error } (a message) or {}.
// `extra` shows under the email field on the first step (the demo's role picker uses it).
export function CodeForm({ admin, sendCode, verifyCode, onSignedIn, onJoin, demo, initialEmail = '', initialMsg = null, extra }) {
  const [email, setEmail] = useState(initialEmail)
  const [code, setCode] = useState('')
  const [step, setStep] = useState('email') // email | code
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(initialMsg)
  const [wait, setWait] = useState(0)
  useEffect(() => { if (!wait) return; const t = setTimeout(() => setWait(w => w - 1), 1000); return () => clearTimeout(t) }, [wait])
  const addr = email.trim().toLowerCase()

  const send = async () => {
    setBusy(true); setMsg(null)
    const { error } = await sendCode(addr)
    setBusy(false)
    if (error) return setMsg({ bad: true, text: friendlyAuthError(error) })
    setStep('code'); setCode(''); setWait(RESEND_AFTER)
    setMsg({ text: demo ? 'Demo: no email goes out. Type any 6 digits.' : `We emailed a code to ${addr}. It works once.` })
  }
  const verify = async () => {
    const c = code.replace(/\s+/g, '')
    if (!CODE.test(c)) return setMsg({ bad: true, text: 'Type the code from the email: 6 digits or more, numbers only.' })
    setBusy(true); setMsg(null)
    const { error } = await verifyCode(addr, c)
    setBusy(false)
    if (error) return setMsg({ bad: true, text: friendlyAuthError(error, 'verify') })
    onSignedIn?.()
  }

  return (
    <form className={admin ? 'admin-box' : undefined} onSubmit={e => { e.preventDefault(); step === 'email' ? send() : verify() }}>
      {admin && <Logo sub="Admin" />}
      <h1>{admin ? 'Admin sign-in' : step === 'code' ? 'Check your email' : 'Sign in to your course'}</h1>
      <p className="muted">{step === 'code' ? `Enter the code we sent to ${addr}.` : admin ? 'For metadatum staff who run batches. We email you a code; there is no password.' : 'Use the email your batch invite was sent to. We email you a code; there is no password.'}</p>
      {step === 'email' ? <>
        <label htmlFor="l-email">{admin ? 'Work email' : 'Email'}</label>
        <input id="l-email" type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" autoFocus={!demo} />
        {extra}
      </> : <>
        <label htmlFor="l-code">Sign-in code</label>
        <input id="l-code" className="code-input" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={12}
          value={code} onChange={e => setCode(e.target.value)} required autoFocus placeholder="123456" />
      </>}
      {msg && <p className={`notice${msg.bad ? ' bad' : ''}`} role="status">{msg.text}</p>}
      <button className="btn primary block" type="submit" disabled={busy}>
        {admin && <Icon n="shield" />}{busy ? 'Please wait…' : step === 'email' ? 'Email me a code' : admin ? 'Sign in to admin' : 'Sign in'}
      </button>
      {step === 'code' && <p className="small">
        <button type="button" className="linkbtn" disabled={busy || wait > 0} onClick={send}>{wait > 0 ? `Send a new code (${wait}s)` : 'Send a new code'}</button>
        {' · '}<button type="button" className="linkbtn" onClick={() => { setStep('email'); setMsg(null); setCode('') }}>Use a different email</button>
      </p>}
      {!admin && onJoin && <p className="small">New here? <button type="button" className="linkbtn" onClick={onJoin}>Join a batch</button></p>}
    </form>
  )
}

// The learner sign-in page: a picture on one side, the form on the other.
export function LearnerAuth({ children }) {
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
      <section className="auth-form">{children}</section>
    </div>
  )
}

export const AdminAuth = ({ children }) => <div className="auth admin-auth">{children}</div>
