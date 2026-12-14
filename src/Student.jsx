import React, { useMemo, useState } from 'react'
import { PHASES, UNITS, schedule, durationOf, fmtDate, today, isoOf, pct, paceOf, paceNote, opened, dayOf, endOf, parseISO, milestonesOf, describeCheck } from './data.js'
import { Icon, Logo, Ring, Bar, Avatar, Pill, KIND, kindIcon } from './ui.jsx'

export function StudentSignIn({ onSignIn, onJoin }) {
  const [email, setEmail] = useState('kavya.raman@example.com')
  const [pw, setPw] = useState('demo-password')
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
      <section className="auth-form">
        <form onSubmit={e => { e.preventDefault(); onSignIn() }}>
          <h1>Sign in to your course</h1>
          <p className="muted">Use the email your batch invite was sent to.</p>
          <label htmlFor="s-email">Email</label>
          <input id="s-email" type="email" value={email} onChange={e => setEmail(e.target.value)} required />
          <label htmlFor="s-pw">Password</label>
          <input id="s-pw" type="password" value={pw} onChange={e => setPw(e.target.value)} required />
          <button className="btn primary block" type="submit">Sign in</button>
          <button className="btn ghost block" type="button" onClick={onSignIn}>Continue with Google</button>
          <p className="muted small">Demo: any details work. Sample learner Kavya Raman.</p>
          <p className="small">New here? <button type="button" className="linkbtn" onClick={onJoin}>Join a batch</button></p>
        </form>
      </section>
    </div>
  )
}

export function Student({ store, act, onSignOut }) {
  const me = store.students.find(s => s.id === 'me')
  const batch = store.batches.find(b => b.id === me.batch)
  const [tab, setTab] = useState('course')
  const [open, setOpen] = useState(null)
  const doneSet = useMemo(() => new Set(store.myDone), [store.myDone])
  const dates = useMemo(() => schedule(batch.start, batch.duration), [batch])
  const n = opened(batch) // topics open today
  const running = batch.status === 'running'

  const toggle = id => act.toggleUnit(id, doneSet.has(id))

  const go = t => { setTab(t); setOpen(null); window.scrollTo(0, 0) }
  const ctx = { me, batch, doneSet, dates, n, running, toggle, act, openUnit: id => { setOpen(id); window.scrollTo(0, 0) } }

  return (
    <div className="app learner">
      <header className="topbar">
        <Logo />
        <nav>
          {[['course', 'My course'], ['progress', 'Progress'], ['cert', 'Certificate']].map(([id, l]) => (
            <button key={id} className={tab === id && !open ? 'on' : ''} onClick={() => go(id)}>{l}</button>
          ))}
        </nav>
        <div className="me"><Avatar name={me.name} s={32} /><span>{me.name.split(' ')[0]}</span>
          <button className="icon-btn" onClick={onSignOut} aria-label="Sign out" title="Sign out"><Icon n="out" /></button></div>
      </header>
      {open ? <Topic id={open} ctx={ctx} onBack={() => setOpen(null)} />
        : tab === 'course' ? <Course ctx={ctx} />
        : tab === 'progress' ? <Progress ctx={ctx} store={store} />
        : <Certificate ctx={ctx} />}
    </div>
  )
}

// The first open topic not done yet; when everything open is done, the next topic to open.
const nextUnit = (doneSet, n = UNITS.length) => UNITS.slice(0, n).find(u => !doneSet.has(u.id)) || UNITS.find(u => !doneSet.has(u.id)) || UNITS[UNITS.length - 1]
const dayFmt = { weekday: 'short', day: 'numeric', month: 'short' }
const phaseOf = id => PHASES.find(p => p.id === id)

export function Course({ ctx }) {
  const { me, batch, doneSet, dates, openUnit, n, running } = ctx
  const nu = nextUnit(doneSet, n), p = pct(doneSet.size)
  const nuOpen = nu.n <= n
  const ms = [...UNITS].reverse().find(u => u.milestone && doneSet.has(u.id))
  const dur = durationOf(batch.duration)
  const hour = new Date().getHours()
  const pace = paceOf(me, batch), day = dayOf(batch)
  const lede = batch.status === 'upcoming'
    ? `Your batch starts on ${fmtDate(parseISO(batch.start), { weekday: 'long', day: 'numeric', month: 'long' })}. The first topic opens that day, then one more on each scheduled day.`
    : !nuOpen && doneSet.size < UNITS.length
      ? `You're up to date: all ${n} open topics are done. Day ${nu.n} opens on ${fmtDate(dates[nu.n - 1], dayFmt)}.`
      : `You have finished ${doneSet.size} of ${UNITS.length} topics. ${pace.gap ? `Your batch is on Day ${Math.min(pace.due, UNITS.length)}, so you are ${pace.gap} topic${pace.gap > 1 ? 's' : ''} behind.` : 'You are on schedule.'}`
  return (
    <main>
      <section className="band hero-l">
        <div className="wrap hero-grid">
          <div>
            <p className="eyebrow">{batch.name} · {dur.label} plan{day ? ` · Day ${day}` : ''}</p>
            <h1>Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, {me.name.split(' ')[0]}</h1>
            <p className="lede">{lede}</p>
            <button className="continue" onClick={() => nuOpen && openUnit(nu.id)} disabled={!nuOpen}>
              <span className="cdot" style={{ background: phaseOf(nu.phase).color }} />
              <span><small>{nuOpen ? `Continue · Day ${nu.n}` : `Opens ${fmtDate(dates[nu.n - 1], dayFmt)} · Day ${nu.n}`}</small><b>{nu.title}</b><em>{nu.summary}</em></span>
              <Icon n={nuOpen ? 'arrow' : 'lock'} s={22} />
            </button>
          </div>
          <div className="hero-stat">
            <Ring value={p} size={150} stroke={14} label="complete" />
            {running && <Pill tone={pace.tone}>{pace.label}</Pill>}
            <div className="ms"><Icon n="git" /><span><small>Current milestone</small><b>{ms ? ms.milestone : 'Not started yet'}</b></span></div>
            <div className="ms"><Icon n="clock" /><span><small>Batch ends</small><b>{fmtDate(endOf(batch), { day: 'numeric', month: 'short', year: 'numeric' })}</b></span></div>
          </div>
        </div>
      </section>
      <section className="wrap course">
        <div className="phase-strip scroll" aria-label="Phases">
          {PHASES.map(ph => {
            const us = UNITS.filter(u => u.phase === ph.id), d = us.filter(u => doneSet.has(u.id)).length
            return <a key={ph.id} href={'#ph-' + ph.id} onClick={e => { e.preventDefault(); document.getElementById('ph-' + ph.id)?.scrollIntoView({ behavior: 'smooth' }) }}>
              <span className="dot" style={{ background: ph.color }} />{ph.name}<small>{d}/{us.length}</small></a>
          })}
        </div>
        {PHASES.map(ph => (
          <div key={ph.id} id={'ph-' + ph.id} className="phase">
            <h2><span className="dot lg" style={{ background: ph.color }} />{ph.name}</h2>
            <div className="units">
              {UNITS.filter(u => u.phase === ph.id).map(u => {
                const done = doneSet.has(u.id), cur = u.id === nu.id && !done && nuOpen, locked = u.n > n
                return (
                  <button key={u.id} className={`unit${done ? ' done' : ''}${cur ? ' cur' : ''}${locked ? ' locked' : ''}`} onClick={() => !locked && openUnit(u.id)} disabled={locked} aria-label={locked ? `Day ${u.n}: ${u.title}, opens ${fmtDate(dates[u.n - 1], dayFmt)}` : undefined}>
                    <span className="day" style={{ '--c': ph.color }}>{done ? <Icon n="check" w={3} /> : locked ? <Icon n="lock" s={16} /> : u.n}</span>
                    <span className="ubody">
                      <b>{u.title}</b>
                      <em>{u.summary}</em>
                      <span className="meta">
                        {u.kinds.map(k => <span key={k}><Icon n={kindIcon(k)} s={14} />{KIND[k]}</span>)}
                        <span><Icon n="clock" s={14} />{u.mins} min</span>
                        {u.milestone && <span className="git"><Icon n="git" s={14} />Project milestone</span>}
                      </span>
                    </span>
                    <span className="uside">
                      <small>Day {u.n} · {fmtDate(dates[u.n - 1])}</small>
                      {done ? <Pill tone="good">Completed</Pill> : locked ? <Pill>Opens {fmtDate(dates[u.n - 1])}</Pill> : cur ? <Pill tone="accent">Up next</Pill> : u.n < nu.n || u.n <= n ? <Pill tone="ok">Open</Pill> : <Pill>Not started</Pill>}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </section>
    </main>
  )
}

export function Topic({ id, ctx, onBack }) {
  const { me, doneSet, dates, toggle, openUnit, n, running } = ctx
  const u = UNITS.find(x => x.id === id), ph = phaseOf(u.phase), done = doneSet.has(u.id)
  const prev = UNITS[u.n - 2], next = UNITS[u.n] && UNITS[u.n].n <= n ? UNITS[u.n] : null
  const mr = me.ms?.[u.id]
  const steps = u.kinds.includes('quiz')
    ? ['Answer 40 multiple-choice questions', 'Score 60% or more to pass', 'See your score straight away']
    : ['Go through the material below', u.kinds.includes('do') ? 'Do the hands-on exercise' : 'Note down two things you learned', u.milestone ? 'Push your work to your project repo' : 'Mark this topic complete']
  return (
    <main className="wrap topic">
      <button className="back" onClick={onBack}><Icon n="back" />All topics</button>
      <div className="topic-grid">
        <article>
          <p className="eyebrow"><span className="dot" style={{ background: ph.color }} />{ph.name} · Day {u.n} · {fmtDate(dates[u.n - 1], { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1>{u.title}</h1>
          <p className="lede">{u.summary}</p>
          {u.kinds.includes('quiz') ? (
            <div className="player quiz"><Icon n="quiz" s={40} /><b>Assessment opens on your scheduled day</b><small>Question bank will be attached here</small></div>
          ) : u.video ? <Video url={u.video} title={u.title} /> : (
            <div className="player" style={{ '--c': ph.color }}>
              <span className="play"><Icon n="play" s={30} /></span>
              <b>Video lesson</b><small>A free course video will be linked here</small>
            </div>
          )}
          <h3>What you will do</h3>
          <ol className="steps">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
          <h3>Material</h3>
          <ul className="res">
            {u.resources?.length ? u.resources.map((r, i) => (
              <li key={i}><span className="ri"><Icon n={r.kind ? kindIcon(r.kind) : 'read'} /></span><span><b><a href={r.url} target="_blank" rel="noopener noreferrer">{r.label || r.url}</a></b><small>{r.note || 'Opens in a new tab'}</small></span>{r.mins ? <Pill>{r.mins} min</Pill> : null}</li>
            )) : u.kinds.map(k => (
              <li key={k}><span className="ri"><Icon n={kindIcon(k)} /></span><span><b>{KIND[k]}: {u.title}</b><small>Link to be added</small></span><Pill>{Math.round(u.mins / u.kinds.length)} min</Pill></li>
            ))}
          </ul>
        </article>
        <aside>
          <div className={`complete-card${done ? ' is-done' : ''}`}>
            {done ? <><span className="big-check"><Icon n="check" s={30} w={3} /></span><b>Completed</b><small>Nice work. This counts toward your certificate.</small>
              {running && <button className="btn ghost block" onClick={() => toggle(u.id)}>Mark as not done</button>}</>
              : running ? <><b>Finished this topic?</b><small>Mark it complete to move your progress on.</small>
                <button className="btn primary block" onClick={() => toggle(u.id)}><Icon n="check" />Mark as complete</button></>
              : <><b>Not open yet</b><small>You can mark topics complete once your batch has started.</small></>}
          </div>
          {u.milestone && (
            <div className="side-card">
              <p className="small muted">Project milestone</p>
              <b><Icon n="git" s={16} /> {u.milestone}</b>
              <div className="check-row"><span className={mr?.done ? 'ok' : 'wait'} />{mr?.done ? 'Found in your repo' : !me.repo ? 'Link your repo first' : mr ? 'Not found yet' : 'Waiting for the next check'}</div>
              {u.check && <p className="small muted">The app looks for {describeCheck(u.check)} on your repo's main branch.</p>}
              {mr && !mr.done && mr.detail && <p className="small">{mr.detail}</p>}
              <p className="small muted">{me.repo ? <>Checked every night{me.scan?.checkedAt ? `; last on ${new Date(me.scan.checkedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}. Your repo: {me.repo}</> : 'Add your GitHub repo on the Progress page.'}</p>
            </div>
          )}
          <div className="side-card">
            <p className="small muted">Time needed</p><b>About {u.mins} minutes</b>
          </div>
        </aside>
      </div>
      <nav className="pager">
        {prev ? <button className="btn ghost" onClick={() => openUnit(prev.id)}><Icon n="back" />Day {prev.n}: {prev.title}</button> : <span />}
        {next && <button className="btn ghost" onClick={() => openUnit(next.id)}>Day {next.n}: {next.title}<Icon n="arrow" /></button>}
      </nav>
    </main>
  )
}

export function Progress({ ctx, store }) {
  const { me, batch, doneSet, running } = ctx
  const p = pct(doneSet.size), pace = paceOf(me, batch)
  const peers = store.students.filter(s => s.batch === batch.id && s.status === 'Active')
  const avg = store.batchAvg != null ? store.batchAvg : peers.length ? Math.round(peers.reduce((a, s) => a + pct(s.done), 0) / peers.length) : p
  const mins = UNITS.filter(u => doneSet.has(u.id)).reduce((a, u) => a + u.mins, 0)
  const left = Math.max(0, Math.round((endOf(batch) - today()) / 864e5))
  const m = milestonesOf(me, batch)
  return (
    <main className="wrap progress">
      <h1>Your progress</h1>
      <div className="prog-top">
        <div className="card ring-card"><Ring value={p} size={170} stroke={16} label="of the course" /><Pill tone={pace.tone}>{pace.label}</Pill>{running && paceNote(pace) && <small className="muted">{paceNote(pace)}</small>}</div>
        <div className="stats">
          {[['Topics done', `${doneSet.size} / ${UNITS.length}`], ['Learning time', `${Math.round(mins / 60)} h`], ['Days left in batch', left], ['Batch average', `${avg}%`]].map(([l, v]) => (
            <div className="stat" key={l}><small>{l}</small><b>{v}</b></div>
          ))}
        </div>
      </div>
      <div className="two">
        <section className="card">
          <h2>By phase</h2>
          {PHASES.map(ph => {
            const us = UNITS.filter(u => u.phase === ph.id), d = us.filter(u => doneSet.has(u.id)).length
            return <div className="prow" key={ph.id}><span>{ph.name}</span><Bar value={(d / us.length) * 100} color={ph.color} /><small>{d}/{us.length}</small></div>
          })}
          <h2 className="mt">You against your batch</h2>
          <div className="prow"><span>You</span><Bar value={p} color="var(--accent)" /><small>{p}%</small></div>
          <div className="prow"><span>Batch average</span><Bar value={avg} color="var(--sky)" /><small>{avg}%</small></div>
        </section>
        <section className="card">
          <h2>Project milestones</h2>
          <MyRepo ctx={ctx} />
          <p className="small muted">{m.found.length} of {m.due.length} due milestones found in your repo.</p>
          <ul className="timeline">
            {m.all.map(u => {
              const r = me.ms?.[u.id], isDue = m.due.includes(u)
              return (
                <li key={u.id} className={r?.done ? 'ok' : ''}><span className="tdot">{r?.done && <Icon n="check" s={12} w={3} />}</span>
                  <span><b>{u.milestone}</b><small>Day {u.n} · {r?.done ? 'Found in your repo' : isDue ? (r?.detail || 'Not found yet') : `Looks for ${describeCheck(u.check)}`}</small></span></li>
              )
            })}
          </ul>
        </section>
      </div>
    </main>
  )
}

// The learner links (or changes) their own GitHub project repo.
function MyRepo({ ctx }) {
  const { me, act, batch } = ctx
  const [edit, setEdit] = useState(!me.repo)
  const [val, setVal] = useState(me.repo || '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const save = async e => {
    e.preventDefault(); setBusy(true); setErr('')
    let r
    try { r = await act.setMyRepo(val) } catch (x) { setErr(x.message) }
    setBusy(false); if (r !== undefined) setEdit(false)
  }
  if (batch.status === 'ended') return me.repo ? <p className="small">Repo: {me.repo}</p> : null
  return edit ? (
    <form className="repo-form" onSubmit={save}>
      <label htmlFor="my-repo">Your GitHub project repo</label>
      <div className="repo-row">
        <input id="my-repo" placeholder="your-username/client-hub" value={val} onChange={e => setVal(e.target.value)} required />
        <button className="btn primary sm" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        {me.repo && <button type="button" className="btn ghost sm" onClick={() => { setEdit(false); setVal(me.repo); setErr('') }}>Cancel</button>}
      </div>
      {err && <small className="bad-text">{err}</small>}
      <small className="muted">Paste the repo's GitHub link or type owner/name. Keep it public so the nightly check can read it. Changing it starts the checks again.</small>
    </form>
  ) : (
    <div className="repo-line">
      <a href={`https://github.com/${me.repo}`} target="_blank" rel="noopener noreferrer"><Icon n="git" s={16} />{me.repo}</a>
      <button className="linkbtn" onClick={() => setEdit(true)}>Change</button>
      <small className="muted">{me.scan ? (me.scan.ok ? `Checked ${new Date(me.scan.checkedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}${me.scan.lastCommitAt ? ` · last commit ${new Date(me.scan.lastCommitAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ''}` : me.scan.error) : 'Not checked yet. It is read every night.'}</small>
    </div>
  )
}

export function Certificate({ ctx }) {
  const { me, batch, doneSet } = ctx
  const p = pct(doneSet.size), ready = p === 100
  return (
    <main className="wrap certp">
      <h1>Certificate</h1>
      <p className="lede">{ready ? 'You finished every topic. Your certificate is ready.' : `Finish all ${UNITS.length} topics and pass the final assessment to unlock it. You are at ${p}%.`}</p>
      <div className={`cert${ready ? '' : ' locked'}`}>
        <Logo />
        <small>Certificate of completion</small>
        <h2>{me.name}</h2>
        <p>has completed the metaAcademy programme in data engineering and building with AI, {batch.name}.</p>
        <div className="cert-foot"><span><b>metadatum</b><small>Issued by</small></span><Icon n="award" s={44} w={1.5} /><span><b>{ready ? fmtDate(today(), { day: 'numeric', month: 'long', year: 'numeric' }) : 'Date on completion'}</b><small>Date</small></span></div>
        {!ready && <div className="lock"><Icon n="lock" s={26} /><b>{UNITS.length - doneSet.size} topics to go</b></div>}
      </div>
    </main>
  )
}

// A YouTube link plays in the page; any other link opens in a new tab.
function Video({ url, title }) {
  const m = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/.exec(url)
  if (m) return <div className="vframe"><iframe src={`https://www.youtube-nocookie.com/embed/${m[1]}`} title={title} allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen loading="lazy" /></div>
  return <a className="player" href={url} target="_blank" rel="noopener noreferrer"><span className="play"><Icon n="play" s={30} /></span><b>Open the lesson</b><small>Opens in a new tab</small></a>
}
