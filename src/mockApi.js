// Demo mode: every action changes the sample data kept in the browser. Nothing leaves the page.
import { UNITS, PRICE, isoOf, today, opened } from './data.js'

// Same rule as the database's normalize_repo(): owner/name or a github.com link. undefined = not valid, null = cleared.
export function normRepo(v) {
  let r = String(v || '').trim()
  if (!r) return null
  r = r.replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '').replace(/(\.git)?\/*$/, '')
  const [o, n] = r.split('/')
  if (!o || !n) return undefined
  r = `${o}/${n}`
  return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/.test(r) ? r : undefined
}

const nameFromEmail = e => e.split('@')[0].replace(/[._0-9-]+/g, ' ').trim().replace(/\b\w/g, c => c.toUpperCase())

// Demo audit log entry, newest first. `who` is the signed-in demo staff member.
let seq = 0
const logged = (s, who, action, target, details = {}) => ({
  ...s,
  audit: [{ id: `a${Date.now()}${seq++}`, at: new Date().toISOString(), actorId: who?.id || null, actorEmail: who?.email || null, action,
    targetId: target?.id || null, targetEmail: target?.email || null, details }, ...(s.audit || [])],
})
const activeSupers = s => (s.people || []).filter(p => p.role === 'super_admin' && !p.signInOff)
const LAST_SUPER = 'metaAcademy needs at least one super admin whose sign-in is on. Make someone else super admin first.'

// Synchronous check-then-update on the demo store: runs fn(s) inside setStore and resolves with its result.
const change = (setStore, fn) => new Promise((resolve, reject) => {
  setStore(s => {
    try { const [next, out] = fn(s); resolve(out); return next } catch (e) { reject(e); return s }
  })
})

// actor(): the signed-in demo staff member, { id, email }, for the audit log.
export function makeMockActions(setStore, actor = () => null) {
  const ok = v => Promise.resolve(v)
  const bname = (s, id) => s.batches.find(b => b.id === id)?.name
  // Adds learners (with optional names) to a batch the way api/invite.js does: skips people in another batch and stops when it is full.
  const addRows = (bid, rows, source) => change(setStore, s => {
    const b = s.batches.find(x => x.id === bid)
    let taken = s.students.filter(x => x.batch === bid).length
    const results = [], students = [...s.students], people = [...(s.people || [])]
    let next = s
    for (const { email, name } of rows) {
      const cur = students.find(x => x.email.toLowerCase() === email)
      if (cur && cur.batch !== bid) { results.push({ email, status: 'skipped', message: 'Already in another batch. Move them from their learner page.' }); continue }
      if (cur) { results.push({ email, status: 'skipped', message: 'Already in this batch.' }); continue }
      if (taken >= b.seats) { results.push({ email, status: 'skipped', message: `${b.name} is full.` }); continue }
      taken++
      const id = `${bid}-n${Date.now()}${results.length}`
      students.push({ id, userId: 'p-' + id, batch: bid, name: name || nameFromEmail(email), email, done: 0, status: 'Invited', access: true, lastActive: null, quiz: null })
      if (!people.some(p => p.email === email)) people.push({ id: 'p-' + id, email, name: name || nameFromEmail(email), role: 'learner', signInOff: false, lastActive: null, batch: bid })
      next = logged(next, actor(), 'learner_added', { id: 'p-' + id, email }, { batch_id: bid, batch: b.name, source: 'admin' })
      results.push({ email, status: 'added' })
    }
    if (source === 'import') {
      const added = results.filter(r => r.status !== 'skipped').length
      next = logged(next, actor(), 'learners_imported', null, { batch_id: bid, batch: b.name, added, skipped: results.length - added })
    }
    return [{ ...next, students, people }, results]
  })
  return {
    live: false,

    toggleUnit: (id) => {
      setStore(s => {
        const myDone = s.myDone.includes(id) ? s.myDone.filter(x => x !== id) : [...s.myDone, id]
        const students = s.students.map(x => (x.id === 'me' ? { ...x, done: myDone.length, lastActive: isoOf(today()) } : x))
        return { ...s, myDone, students }
      })
      return ok()
    },

    createBatch: f => {
      const id = 'b' + Date.now()
      setStore(s => ({ ...s, batches: [...s.batches, { ...f, id, status: 'upcoming' }] }))
      return ok(id)
    },

    startBatch: (id, start) => { setStore(s => ({ ...s, batches: s.batches.map(x => (x.id === id ? { ...x, status: 'running', start } : x)) })); return ok() },
    endBatch: id => { setStore(s => ({ ...s, batches: s.batches.map(x => (x.id === id ? { ...x, status: 'ended' } : x)) })); return ok() },
    reopenBatch: id => { setStore(s => ({ ...s, batches: s.batches.map(x => (x.id === id ? { ...x, status: 'running' } : x)) })); return ok() },

    // Demo: a linked repo starts with no results; "Check repos now" finds milestones for topics the learner finished.
    setRepo: (sid, repo) => {
      const r = normRepo(repo)
      if (r === undefined) return Promise.reject(new Error("That does not look like a GitHub repo. Use owner/name or the repo's github.com link."))
      setStore(s => ({ ...s, students: s.students.map(x => (x.id === sid ? { ...x, repo: r, scan: null, ms: {} } : x)) }))
      return ok(r)
    },
    setMyRepo: repo => makeMockActions(setStore).setRepo('me', repo),

    // Resolves once the update has run, so the summary counts are real.
    scanNow: ({ enrolmentId, batchId } = {}) => new Promise(resolve => {
      setStore(s => {
        const at = new Date().toISOString()
        const summary = { checked: 0, milestonesFound: 0, failed: 0 }
        const students = s.students.map(x => {
          const b = s.batches.find(y => y.id === x.batch)
          if (!x.repo || !x.access || b?.status !== 'running' || (enrolmentId && x.id !== enrolmentId) || (batchId && x.batch !== batchId)) return x
          const done = doneIdsOf(s, x), ms = { ...(x.ms || {}) }
          for (const u of UNITS.slice(0, opened(b)).filter(u => u.check)) {
            if (ms[u.id]?.done) continue
            const hit = done.has(u.id)
            if (hit) summary.milestonesFound++
            ms[u.id] = hit ? { done: true, doneAt: at, detail: null } : { done: false, doneAt: null, detail: 'Not found in the repo yet' }
          }
          summary.checked++
          if (x.scan && !x.scan.ok) summary.failed++
          return { ...x, ms, scan: { ...(x.scan || { ok: true, commits: 1 }), checkedAt: at, lastCommitAt: x.scan?.lastCommitAt || at, lastCommitMsg: x.scan?.lastCommitMsg || 'Initial commit' } }
        })
        resolve(summary)
        return { ...s, students, lastScanAt: at }
      })
    }),

    updateBatch: (id, patch) => { setStore(s => ({ ...s, batches: s.batches.map(x => (x.id === id ? { ...x, ...patch } : x)) })); return ok() },

    setAccess: (sid, v) => change(setStore, s => {
      const st = s.students.find(x => x.id === sid)
      const next = logged(s, actor(), v ? 'access_on' : 'access_off', { id: st?.userId, email: st?.email }, { batch_id: st?.batch, batch: bname(s, st?.batch) })
      return [{ ...next, students: s.students.map(x => (x.id === sid ? { ...x, access: v } : x)) }]
    }),

    moveLearner: (sid, bid) => change(setStore, s => {
      const st = s.students.find(x => x.id === sid)
      const next = logged(s, actor(), 'learner_moved', { id: st?.userId, email: st?.email }, { from_batch_id: st?.batch, from: bname(s, st?.batch), batch_id: bid, to: bname(s, bid) })
      return [{ ...next, students: s.students.map(x => (x.id === sid ? { ...x, batch: bid } : x)), people: (s.people || []).map(p => (p.id === st?.userId ? { ...p, batch: bid } : p)) }]
    }),

    addLearners: (bid, emails) => addRows(bid, emails.map(email => ({ email })), 'admin'),
    importLearners: (bid, rows) => addRows(bid, rows, 'import'),

    // Super admin actions. Same rules as the database: keep one super admin whose sign-in is on; nobody switches off their own sign-in.
    setRole: (userId, role) => change(setStore, s => {
      const p = (s.people || []).find(x => x.id === userId)
      if (!p) throw new Error('That account no longer exists.')
      if (p.role === role) return [s, { userId, role }]
      if (p.role === 'super_admin' && !p.signInOff && activeSupers(s).length <= 1) throw new Error(LAST_SUPER)
      const next = logged(s, actor(), 'role_changed', p, { from: p.role, to: role })
      return [{ ...next, people: s.people.map(x => (x.id === userId ? { ...x, role } : x)) }, { userId, role }]
    }),
    setSignIn: (userId, on) => change(setStore, s => {
      const p = (s.people || []).find(x => x.id === userId)
      if (!p) throw new Error('That account no longer exists.')
      if (!on && userId === actor()?.id) throw new Error("You can't switch off your own sign-in.")
      if (!on && p.role === 'super_admin' && !p.signInOff && activeSupers(s).length <= 1) throw new Error(LAST_SUPER)
      if (p.signInOff === !on) return [s, { userId, on }]
      const next = logged(s, actor(), on ? 'sign_in_on' : 'sign_in_off', p)
      return [{ ...next, people: s.people.map(x => (x.id === userId ? { ...x, signInOff: !on } : x)), students: s.students.map(x => (x.userId === userId ? { ...x, signInOff: !on } : x)) }, { userId, on }]
    }),
    sendReset: userId => change(setStore, s => {
      const p = (s.people || []).find(x => x.id === userId)
      if (!p) throw new Error('That account no longer exists.')
      if (p.signInOff) throw new Error('Their sign-in is switched off. Switch it on first, then send the reset link.')
      return [logged(s, actor(), 'password_reset_sent', p), { userId, email: p.email, sent: true }]
    }),
    inviteStaff: (email, role, name) => change(setStore, s => {
      const addr = email.trim().toLowerCase()
      const cur = (s.people || []).find(x => x.email.toLowerCase() === addr)
      if (cur?.role === 'super_admin' && role !== 'super_admin' && !cur.signInOff && activeSupers(s).length <= 1) throw new Error(LAST_SUPER)
      const p = cur || { id: 'st-' + Date.now(), email: addr, name: name || nameFromEmail(addr), role: 'learner', signInOff: false, lastActive: null, batch: null }
      let next = cur ? s : { ...s, people: [...(s.people || []), p] }
      if (p.role !== role) next = logged(next, actor(), 'role_changed', p, { from: p.role, to: role })
      next = logged(next, actor(), 'staff_invited', p, { role, new_account: !cur })
      return [{ ...next, people: next.people.map(x => (x.id === p.id ? { ...x, role } : x)) }, { userId: p.id, email: addr, role, invited: !cur, signInOff: !!cur?.signInOff }]
    }),

    moveSignup: (i, bid) => {
      setStore(st => {
        const email = st.signups[i].email
        return { ...st, signups: st.signups.map((x, j) => (j === i ? { ...x, batch: bid } : x)), students: st.students.map(x => (x.email === email ? { ...x, batch: bid } : x)) }
      })
      return ok()
    },

    submitSignup: (form, b) => {
      const email = form.email.trim().toLowerCase()
      setStore(s => ({
        ...s,
        students: [...s.students, { id: 'w' + Date.now(), batch: b.id, name: form.name.trim(), email, done: 0, status: 'Invited', access: true, lastActive: null, quiz: null }],
        signups: [{ name: form.name.trim(), email, batch: b.id, amount: PRICE, mins: 0 }, ...s.signups],
      }))
      return ok(true)
    },
  }
}

// Topic ids a learner has finished. Sample learners finish topics in order; the signed-in learner has a real list.
export const doneIdsOf = (store, s) => {
  if (store.doneBy && store.doneBy[s.id]) return new Set(store.doneBy[s.id])
  if (s.id === 'me' && store.myDone) return new Set(store.myDone)
  return new Set(UNITS.slice(0, s.done).map(u => u.id))
}
