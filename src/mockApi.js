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

export function makeMockActions(setStore) {
  const ok = v => Promise.resolve(v)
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

    setAccess: (sid, v) => { setStore(s => ({ ...s, students: s.students.map(x => (x.id === sid ? { ...x, access: v } : x)) })); return ok() },

    moveLearner: (sid, bid) => { setStore(s => ({ ...s, students: s.students.map(x => (x.id === sid ? { ...x, batch: bid } : x)) })); return ok() },

    addLearners: (bid, emails) => {
      setStore(s => ({ ...s, students: [...s.students, ...emails.map((e, i) => ({ id: `${bid}-n${Date.now()}${i}`, batch: bid, name: nameFromEmail(e), email: e, done: 0, status: 'Invited', access: true, lastActive: null, quiz: null }))] }))
      return ok(emails.map(email => ({ email, status: 'added' })))
    },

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
