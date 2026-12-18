import React, { useState } from 'react'
import { PHASES, UNITS, PRICE, durationOf, schedule, fmtDate, parseISO, isoOf, today } from './data.js'
import { Icon, Logo, Bar, Pill } from './ui.jsx'

const rupees = n => '₹' + n.toLocaleString('en-IN')

export function PublicSite({ store, act, onGoSignIn }) {
  const [step, setStep] = useState('home')
  const [form, setForm] = useState({ name: '', email: '', phone: '', batch: '' })
  const [paid, setPaid] = useState(null)
  const takenOf = b => b.taken ?? store.students.filter(s => s.batch === b.id).length
  const openB = store.batches.filter(b => b.open && takenOf(b) < b.seats)
  const go = s => { setStep(s); window.scrollTo(0, 0) }

  const pay = async () => {
    const b = openB.find(x => x.id === form.batch) || openB[0]
    const ok = await Promise.resolve(act.submitSignup(form, b)).catch(() => false)
    if (ok) { setPaid(b); go('done') }
    return ok
  }

  return (
    <div className="pub">
      <header className="pnav">
        <button className="logo-btn" onClick={() => go('home')} aria-label="metaAcademy home"><Logo /></button>
        <nav><button className="linkbtn" onClick={onGoSignIn}>Sign in</button>
          {step === 'home' && <button className="btn primary sm" onClick={() => go('form')}>Join a batch</button>}</nav>
      </header>
      {step === 'home' && <Home onJoin={() => go('form')} openB={openB} store={store} />}
      {step === 'form' && <SignupForm form={form} setForm={setForm} openB={openB} takenOf={takenOf} onNext={() => go('pay')} />}
      {step === 'pay' && <Pay form={form} batch={openB.find(x => x.id === form.batch) || openB[0]} live={act.live} onBack={() => go('form')} onPay={pay} />}
      {step === 'done' && paid && <Done form={form} batch={paid} live={act.live} onGoSignIn={onGoSignIn} />}
      <footer className="pfoot"><Logo /><small>{act.live ? 'A metadatum programme.' : 'A metadatum programme. Sample page for a demo; prices and dates are placeholders.'}</small></footer>
    </div>
  )
}

function Home({ onJoin, openB }) {
  const next = openB[0]
  return (
    <main>
      <section className="band phero">
        <div className="wrap phero-grid">
          <div>
            <h1>Learn data engineering and AI by building a real app</h1>
            <p className="lede">{UNITS.length} hands-on topics, from your first command line to a working app built with Claude. Learn with a batch of up to 100 people and finish with a certificate.</p>
            <div className="cta-row">
              <button className="btn primary lg" onClick={onJoin}>Join the next batch<Icon n="arrow" /></button>
              <span className="price"><b>{rupees(PRICE)}</b><small>one-time fee</small></span>
            </div>
            {next && <p className="small">Next batch: <b>{next.name}</b>, {durationOf(next.duration).label}, starts {fmtDate(parseISO(next.start), { day: 'numeric', month: 'long' })}</p>}
          </div>
          <div className="device" aria-hidden="true">
            <div className="dv-bar"><span /><span /><span /></div>
            <div className="dv-body">
              <div className="dv-hello"><b>Day 13 of 22</b><small>ETL pipelines</small></div>
              <div className="dv-ring"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="32" stroke="#e4eef6" strokeWidth="9" fill="none" /><circle cx="40" cy="40" r="32" stroke="#ff7a1a" strokeWidth="9" fill="none" strokeLinecap="round" strokeDasharray="201" strokeDashoffset="90" transform="rotate(-90 40 40)" /></svg><b>55%</b></div>
              {PHASES.slice(1, 5).map((p, i) => (
                <div className="dv-row" key={p.id}><span className="dot" style={{ background: p.color }} /><span>{p.name}</span><Bar value={[100, 100, 40, 0][i]} color={p.color} /></div>
              ))}
            </div>
          </div>
        </div>
      </section>
      <section className="wrap how">
        <h2>How it works</h2>
        <div className="steps3">
          {[['card', 'Sign up and pay', 'Pay once online. Your email is added to the next open batch.'],
            ['users', 'Learn with your batch', 'Up to 100 people. Each day opens a new topic with videos and a hands-on task.'],
            ['award', 'Build and get certified', 'Build your own app step by step, pass the final quiz and get your certificate.']].map(([ic, t, d]) => (
            <div key={t}><span className="si"><Icon n={ic} s={22} /></span><b>{t}</b><p>{d}</p></div>
          ))}
        </div>
      </section>
      <section className="band curr">
        <div className="wrap">
          <h2>What you will cover</h2>
          <div className="currgrid">
            {PHASES.map(p => (
              <div key={p.id} style={{ '--c': p.color }}><b>{p.name}</b>
                <ul>{UNITS.filter(u => u.phase === p.id).map(u => <li key={u.id}>{u.title}</li>)}</ul></div>
            ))}
          </div>
        </div>
      </section>
      <section className="wrap paces">
        <h2>Go at the pace of your batch</h2>
        <p className="muted">The same course runs full time over 22 days, or part time over 2 or 3 months.</p>
        <div className="pace-row">
          {['d22', 'm2', 'm3'].map(id => { const d = durationOf(id); return <div key={id}><b>{d.label}</b><small>{d.note}</small></div> })}
        </div>
        <button className="btn primary lg" onClick={onJoin}>Join the next batch<Icon n="arrow" /></button>
      </section>
    </main>
  )
}

function SignupForm({ form, setForm, openB, takenOf, onNext }) {
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const chosen = form.batch || openB[0]?.id
  return (
    <main className="wrap narrow">
      <Steps at={1} />
      <h1>Create your account</h1>
      {!openB.length ? <p className="lede">All batches are full right now. Please check back soon.</p> : (
        <form className="form" onSubmit={e => { e.preventDefault(); setForm(f => ({ ...f, batch: chosen })); onNext() }}>
          <label htmlFor="p-name">Full name</label><input id="p-name" value={form.name} onChange={e => set('name', e.target.value)} required autoComplete="name" />
          <div className="frow">
            <div><label htmlFor="p-email">Email</label><input id="p-email" type="email" value={form.email} onChange={e => set('email', e.target.value)} required autoComplete="email" /></div>
            <div><label htmlFor="p-phone">Phone</label><input id="p-phone" type="tel" value={form.phone} onChange={e => set('phone', e.target.value)} autoComplete="tel" /></div>
          </div>
          <label>Your batch</label>
          <div className="durs">
            {openB.map(b => {
              const n = takenOf(b), end = schedule(b.start, b.duration).at(-1)
              return (
                <button type="button" key={b.id} className={chosen === b.id ? 'on' : ''} aria-pressed={chosen === b.id} onClick={() => set('batch', b.id)}>
                  <b>{b.name}</b><small>{durationOf(b.duration).label} · {fmtDate(parseISO(b.start), { day: 'numeric', month: 'short' })} to {fmtDate(end, { day: 'numeric', month: 'short', year: 'numeric' })}</small><em>{b.seats - n} seats left</em>
                </button>
              )
            })}
          </div>
          <label className="toggle"><input type="checkbox" required /> I agree to the course terms</label>
          <button className="btn primary block lg" type="submit">Continue to payment<Icon n="arrow" /></button>
        </form>
      )}
    </main>
  )
}

function Pay({ form, batch, live, onBack, onPay }) {
  const [m, setM] = useState('upi')
  const [busy, setBusy] = useState(false)
  return (
    <main className="wrap narrow">
      <Steps at={2} />
      <button className="back" onClick={onBack}><Icon n="back" />Back</button>
      <h1>Payment</h1>
      <div className="pay-grid">
        <form className="form card" onSubmit={e => { e.preventDefault(); setBusy(true); setTimeout(async () => { if (!(await onPay())) setBusy(false) }, live ? 300 : 1100) }}>
          <div className="seg wide" role="tablist" aria-label="Payment method">
            {[['upi', 'UPI'], ['card', 'Card'], ['nb', 'Net banking']].map(([id, l]) => <button type="button" role="tab" aria-selected={m === id} key={id} className={m === id ? 'on' : ''} onClick={() => setM(id)}>{l}</button>)}
          </div>
          {m === 'upi' && <><label htmlFor="upi">UPI ID</label><input id="upi" placeholder="name@bank" /></>}
          {m === 'card' && <p className="muted small">Card details are entered on the payment provider's secure page once a gateway is connected.</p>}
          {m === 'nb' && <><label htmlFor="bank">Bank</label><select id="bank"><option>Choose your bank</option><option>State Bank of India</option><option>HDFC Bank</option><option>ICICI Bank</option><option>Indian Bank</option></select></>}
          <button className="btn primary block lg" type="submit" disabled={busy}>{busy ? 'Processing…' : `Pay ${rupees(PRICE)}`}</button>
          <p className="small muted"><Icon n="shield" s={14} /> {live ? 'Test payment: online payment is not switched on yet, so nothing is charged. The team will confirm your place.' : 'Demo only. No money is taken.'}</p>
        </form>
        <div className="card summary">
          <small className="muted">Order summary</small>
          <b>metaAcademy course</b>
          <p className="small">{batch.name} · {durationOf(batch.duration).label} · starts {fmtDate(parseISO(batch.start), { day: 'numeric', month: 'long', year: 'numeric' })}</p>
          <p className="small">For {form.name || 'you'} ({form.email || 'your email'})</p>
          <div className="sum-row"><span>Course fee</span><span>{rupees(PRICE)}</span></div>
          <div className="sum-row tot"><span>Total</span><span>{rupees(PRICE)}</span></div>
        </div>
      </div>
    </main>
  )
}

function Done({ form, batch, live, onGoSignIn }) {
  const s = parseISO(batch.start)
  return (
    <main className="wrap narrow done-p">
      <Steps at={3} />
      <span className="big-check"><Icon n="check" s={40} w={3} /></span>
      {live ? <>
        <h1>Thanks, {form.name.split(' ')[0] || 'welcome'}</h1>
        <p className="lede">We have your request for <b>{batch.name}</b>. Once the team adds you, an invite arrives at <b>{form.email}</b>. One click signs you in, and after that you sign in with a code we email you.</p>
        <p className="small muted">Nothing was charged.</p>
      </> : <>
      <h1>You're in, {form.name.split(' ')[0] || 'welcome'}</h1>
      <p className="lede">We added <b>{form.email}</b> to <b>{batch.name}</b>. {s > today() ? `Your course opens on ${fmtDate(s, { weekday: 'long', day: 'numeric', month: 'long' })}.` : 'Your batch has started, so you can begin today.'}</p>
      <div className="card summary"><div className="sum-row"><span>Payment</span><Pill tone="good">Paid {rupees(PRICE)}</Pill></div><div className="sum-row"><span>Programme length</span><span>{durationOf(batch.duration).label}</span></div></div>
      <button className="btn primary lg" onClick={onGoSignIn}>Go to sign in<Icon n="arrow" /></button>
      <p className="small muted">In the real app a welcome email with sign-in details is sent. The admin view now lists this sign-up.</p>
      </>}
    </main>
  )
}

const Steps = ({ at }) => (
  <ol className="psteps">{['Account', 'Payment', 'Done'].map((s, i) => <li key={s} className={i + 1 <= at ? 'on' : ''}><span>{i + 1 < at ? <Icon n="check" s={12} w={3} /> : i + 1}</span>{s}</li>)}</ol>
)
