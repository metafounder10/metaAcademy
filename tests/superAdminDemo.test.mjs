// Intern list parsing and the demo's super admin rules (the same rules the database enforces).
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseInterns } from '../src/interns.js'
import { makeMockActions } from '../src/mockApi.js'
import { seed } from '../src/data.js'

test('parseInterns reads CSV, pasted lists, quotes and headers', () => {
  const { rows, bad, dupes } = parseInterns([
    'Email,Name',
    'asha.k@example.com,Asha K',
    '"Ravi, M",ravi.m@example.com',
    'Nila S <NILA.S@example.com>',
    'mailto:arun@example.com',
    'asha.k@example.com,Asha again',
    'no email on this line',
    '',
  ].join('\r\n'))
  assert.deepEqual(rows, [
    { email: 'asha.k@example.com', name: 'Asha K' },
    { email: 'ravi.m@example.com', name: 'Ravi, M' },
    { email: 'nila.s@example.com', name: 'Nila S' },
    { email: 'arun@example.com', name: '' },
  ])
  assert.equal(dupes, 1)
  assert.deepEqual(bad, ['no email on this line'])
})

// A tiny stand-in for React's setState.
function demo(role = 'super_admin') {
  let store = seed()
  const setStore = f => { store = typeof f === 'function' ? f(store) : f }
  const me = store.people.find(p => p.role === role)
  const act = makeMockActions(setStore, () => me)
  return { act, me, get store() { return store } }
}

test('demo keeps at least one super admin and logs role changes', async () => {
  const d = demo()
  await assert.rejects(d.act.setRole(d.me.id, 'admin'), /at least one super admin/)
  await assert.rejects(d.act.setSignIn(d.me.id, false), /your own sign-in/)
  const rahul = d.store.people.find(p => p.role === 'admin')
  await d.act.setRole(rahul.id, 'super_admin')
  assert.equal(d.store.audit[0].action, 'role_changed')
  assert.equal(d.store.audit[0].actorEmail, d.me.email)
  assert.deepEqual(d.store.audit[0].details, { from: 'admin', to: 'super_admin' })
  // With a second super admin, the first may step down.
  await d.act.setRole(d.me.id, 'admin')
  assert.equal(d.store.people.find(p => p.id === d.me.id).role, 'admin')
})

test('demo sign-in off keeps progress and blocks reset links', async () => {
  const d = demo()
  const learner = d.store.students.find(s => s.status === 'Active' && s.done > 3)
  await d.act.setSignIn(learner.userId, false)
  const after = d.store.students.find(s => s.id === learner.id)
  assert.equal(after.signInOff, true)
  assert.equal(after.done, learner.done)
  await assert.rejects(d.act.sendReset(learner.userId), /switched off/)
  await d.act.setSignIn(learner.userId, true)
  await d.act.sendReset(learner.userId)
  assert.deepEqual(d.store.audit.slice(0, 3).map(a => a.action), ['password_reset_sent', 'sign_in_on', 'sign_in_off'])
})

test('demo import skips people in another batch and respects seats', async () => {
  const d = demo()
  const other = d.store.students.find(s => s.batch === 'b2')
  const b5 = d.store.batches.find(b => b.id === 'b5')
  const free = b5.seats - d.store.students.filter(s => s.batch === 'b5').length
  const rows = [{ email: other.email, name: 'X' }, ...Array.from({ length: free + 2 }, (_, i) => ({ email: `intern${i}@example.com`, name: `Intern ${i}` }))]
  const res = await d.act.importLearners('b5', rows)
  assert.equal(res[0].status, 'skipped')
  assert.equal(res.filter(r => r.status === 'added').length, free)
  assert.equal(d.store.students.filter(s => s.batch === 'b5').length, b5.seats)
  assert.equal(d.store.students.find(s => s.email === 'intern0@example.com').name, 'Intern 0')
  assert.equal(d.store.audit[0].action, 'learners_imported')
  assert.deepEqual({ added: d.store.audit[0].details.added, skipped: d.store.audit[0].details.skipped }, { added: free, skipped: 3 })
})

test('staff invite adds an account with the role', async () => {
  const d = demo()
  const r = await d.act.inviteStaff('new.mentor@example.com', 'mentor', 'New Mentor')
  assert.equal(r.invited, true)
  assert.equal(d.store.people.find(p => p.email === 'new.mentor@example.com').role, 'mentor')
  assert.deepEqual(d.store.audit.slice(0, 2).map(a => a.action), ['staff_invited', 'role_changed'])
})
