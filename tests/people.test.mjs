// Run: npm test. Supabase is faked; the database's own checks are in tests/db (npm run test:db).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { handlePeople } from '../lib/people.js'
import { requireRole } from '../lib/serverAuth.js'

const SA = { id: '00000000-0000-0000-0000-0000000000a1', email: 'sa@metadatum.example', role: 'super_admin', disabled_at: null }
const U = '00000000-0000-0000-0000-0000000000d1'
const SITE = 'https://academy.example'

// A fake Supabase client that records calls. `rpcErr` makes a named database function fail.
function fakeSb({ profiles = {}, rpcErr = {}, banErr = null, inviteErr = null, users = {} } = {}) {
  const calls = []
  const sb = {
    calls,
    rpc: async (name, args) => { calls.push(['rpc', name, args]); return { error: rpcErr[name] || null } },
    from: table => ({
      select: () => ({
        eq: (col, val) => ({
          maybeSingle: async () => ({ data: table === 'profiles' ? Object.values(profiles).find(p => p[col] === val) || null : null }),
        }),
      }),
    }),
    auth: {
      getUser: async token => ({ data: users[token] ? { user: users[token] } : null, error: users[token] ? null : { message: 'bad token' } }),
      resetPasswordForEmail: async (email, opts) => { calls.push(['reset', email, opts.redirectTo]); return { error: null } },
      admin: {
        updateUserById: async (id, attrs) => { calls.push(['ban', id, attrs.ban_duration]); return { error: banErr } },
        inviteUserByEmail: async (email, opts) => {
          calls.push(['invite', email, opts.redirectTo, opts.data])
          return inviteErr ? { error: inviteErr } : { data: { user: { id: '00000000-0000-0000-0000-0000000000e1' } }, error: null }
        },
      },
    },
  }
  return sb
}

test('only super admins pass the server check', async () => {
  const profiles = { a: SA, b: { id: 'b', role: 'admin', disabled_at: null }, c: { id: 'c', role: 'super_admin', disabled_at: '2026-12-18T00:00:00Z' } }
  const sb = fakeSb({ profiles, users: { ta: { id: SA.id }, tb: { id: 'b' }, tc: { id: 'c' } } })
  assert.equal((await requireRole(sb, '', ['super_admin'])).status, 401)
  assert.equal((await requireRole(sb, 'nope', ['super_admin'])).status, 401)
  assert.equal((await requireRole(sb, 'tb', ['super_admin'], 'manage people')).error, 'Only a super admin can manage people.')
  assert.equal((await requireRole(sb, 'tc', ['super_admin'])).error, 'Your sign-in is switched off.')
  assert.equal((await requireRole(sb, 'tb', ['admin', 'super_admin'])).me.id, 'b')
  assert.equal((await requireRole(sb, 'ta', ['super_admin'])).me.id, SA.id)
})

test('set_role checks input and passes the caller to the database', async () => {
  const sb = fakeSb()
  assert.equal((await handlePeople(sb, SA, { action: 'set_role', userId: 'x', role: 'admin' }, SITE)).status, 400)
  assert.equal((await handlePeople(sb, SA, { action: 'set_role', userId: U, role: 'owner' }, SITE)).status, 400)
  const r = await handlePeople(sb, SA, { action: 'set_role', userId: U, role: 'mentor' }, SITE)
  assert.equal(r.status, 200)
  assert.deepEqual(sb.calls, [['rpc', 'server_set_role', { p_actor: SA.id, p_user: U, p_role: 'mentor' }]])
})

test('the database refusing to remove the last super admin reaches the screen', async () => {
  const sb = fakeSb({ rpcErr: { server_set_role: { code: 'P0001', message: 'metaAcademy needs at least one super admin whose sign-in is on.' } } })
  const r = await handlePeople(sb, SA, { action: 'set_role', userId: SA.id, role: 'admin' }, SITE)
  assert.equal(r.status, 400)
  assert.match(r.body.error, /at least one super admin/)
})

test('switching off: database first, then the Supabase ban; nothing banned if the database refuses', async () => {
  let sb = fakeSb()
  let r = await handlePeople(sb, SA, { action: 'sign_in', userId: U, on: false }, SITE)
  assert.equal(r.status, 200)
  assert.deepEqual(sb.calls.map(c => c.slice(0, 2)), [['rpc', 'server_set_sign_in'], ['ban', U]])
  assert.equal(sb.calls[1][2], '876000h')

  sb = fakeSb({ rpcErr: { server_set_sign_in: { code: '42501', message: "You can't switch off your own sign-in." } } })
  r = await handlePeople(sb, SA, { action: 'sign_in', userId: SA.id, on: false }, SITE)
  assert.equal(r.status, 400)
  assert.equal(sb.calls.filter(c => c[0] === 'ban').length, 0)

  sb = fakeSb({ banErr: { message: 'down' } })
  r = await handlePeople(sb, SA, { action: 'sign_in', userId: U, on: false }, SITE)
  assert.equal(r.status, 200)
  assert.match(r.body.warning, /could not block the sign-in/)
})

test('switching on: lift the ban first, then the database', async () => {
  const sb = fakeSb()
  const r = await handlePeople(sb, SA, { action: 'sign_in', userId: U, on: true }, SITE)
  assert.equal(r.status, 200)
  assert.deepEqual(sb.calls.map(c => c.slice(0, 3)), [['ban', U, 'none'], ['rpc', 'server_set_sign_in', { p_actor: SA.id, p_user: U, p_on: true }]])
  assert.equal((await handlePeople(fakeSb(), SA, { action: 'sign_in', userId: U, on: 'yes' }, SITE)).status, 400)
})

test('password reset sends Supabase\'s email, never a password, and is logged', async () => {
  const profiles = { l: { id: U, email: 'l@example.com', role: 'learner', disabled_at: null }, m: { id: 'm', email: 'm@metadatum.example', role: 'mentor', disabled_at: null } }
  let sb = fakeSb({ profiles })
  let r = await handlePeople(sb, SA, { action: 'reset_password', userId: U }, SITE)
  assert.equal(r.status, 200)
  assert.equal(JSON.stringify(r.body).includes('password":'), false)
  assert.deepEqual(sb.calls[0], ['reset', 'l@example.com', 'https://academy.example/'])
  assert.deepEqual(sb.calls[1][1], 'server_log')
  assert.equal(sb.calls[1][2].p_action, 'password_reset_sent')

  profiles.l.disabled_at = '2026-12-18T00:00:00Z'
  sb = fakeSb({ profiles })
  r = await handlePeople(sb, SA, { action: 'reset_password', userId: U }, SITE)
  assert.equal(r.status, 400)
  assert.equal(sb.calls.length, 0)
})

test('invite_staff: new person gets an invite to /admin, then the role; existing person just the role', async () => {
  let sb = fakeSb()
  let r = await handlePeople(sb, SA, { action: 'invite_staff', email: ' New.Mentor@Example.com ', role: 'mentor', name: 'New Mentor' }, SITE)
  assert.equal(r.status, 200)
  assert.equal(r.body.invited, true)
  assert.deepEqual(sb.calls[0], ['invite', 'new.mentor@example.com', 'https://academy.example/admin', { full_name: 'New Mentor' }])
  assert.equal(sb.calls[1][1], 'server_set_role')
  assert.equal(sb.calls[2][2].p_action, 'staff_invited')

  sb = fakeSb({ profiles: { x: { id: U, email: 'x@example.com', role: 'learner', disabled_at: null } } })
  r = await handlePeople(sb, SA, { action: 'invite_staff', email: 'x@example.com', role: 'admin' }, SITE)
  assert.equal(r.body.invited, false)
  assert.equal(sb.calls.some(c => c[0] === 'invite'), false)

  assert.equal((await handlePeople(fakeSb(), SA, { action: 'invite_staff', email: 'x@example.com', role: 'learner' }, SITE)).status, 400)
  assert.equal((await handlePeople(fakeSb(), SA, { action: 'invite_staff', email: 'not-an-email', role: 'admin' }, SITE)).status, 400)
  assert.equal((await handlePeople(fakeSb(), SA, { action: 'drop_tables' }, SITE)).status, 400)
})
