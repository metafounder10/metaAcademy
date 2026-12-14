// Demo mode: every action changes the sample data kept in the browser. Nothing leaves the page.
import { UNITS, PRICE, isoOf, today } from './data.js'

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
      setStore(s => ({ ...s, batches: [...s.batches, { ...f, id }] }))
      return ok(id)
    },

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
