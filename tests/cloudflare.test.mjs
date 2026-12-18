// Cloudflare hosting: the Pages Functions, the nightly Worker, and how big jobs are split into small requests.
// Supabase and GitHub are faked; nothing goes over the network.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { onRequest as invite } from '../functions/api/invite.js'
import { onRequest as people } from '../functions/api/people.js'
import { onRequest as scan, sameSecret } from '../functions/api/scan-repos.js'
import { handleInvite, DEFAULT_PER_REQUEST } from '../lib/invite.js'
import { handleScan, pageOf, addUp } from '../lib/scan.js'
import { siteOf, bearer, numberSetting } from '../lib/serverAuth.js'
import { scanAll, MAX_CALLS } from '../workers/scan-cron/index.js'
import { groupsOf, scanInParts, EMAILS_PER_REQUEST } from '../src/batching.js'
import { friendlyAuthError, CODE } from '../src/authMessages.js'

const ctx = (method, { env = {}, body, auth } = {}) => ({
  env,
  request: new Request('https://academy.example/api/x', {
    method,
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${auth}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }),
})

test('each function takes POST only and answers with security headers', async () => {
  for (const fn of [invite, people, scan]) {
    const res = await fn(ctx('GET'))
    assert.equal(res.status, 405)
    assert.equal(res.headers.get('allow'), 'POST')
    assert.equal(res.headers.get('x-frame-options'), 'DENY')
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(res.headers.get('cache-control'), 'no-store')
  }
})

test('without the service key the functions say the server is not set up', async () => {
  for (const fn of [invite, people, scan]) {
    const res = await fn(ctx('POST', { body: {}, env: { VITE_SUPABASE_URL: 'https://x.supabase.co' } }))
    assert.equal(res.status, 500)
    assert.match((await res.json()).error, /SUPABASE_SERVICE_ROLE_KEY/)
  }
})

test('server code reads settings from Cloudflare, never process.env, and keeps the service key out of the screens', () => {
  const files = ['lib/serverAuth.js', 'lib/invite.js', 'lib/scan.js', 'lib/people.js', 'lib/http.js', 'workers/scan-cron/index.js',
    ...readdirSync('functions/api').map(f => `functions/api/${f}`)]
  for (const f of files) assert.equal(/process\.env/.test(readFileSync(f, 'utf8')), false, f)
  for (const f of readdirSync('src')) assert.equal(/SERVICE_ROLE/.test(readFileSync(`src/${f}`, 'utf8')), false, f)
})

test('small helpers: bearer, siteOf, numberSetting, sameSecret', () => {
  assert.equal(bearer(new Headers({ authorization: 'Bearer abc' })), 'abc')
  assert.equal(bearer({ authorization: 'bearer xyz' }), 'xyz')
  assert.equal(siteOf({}, 'https://metaacademy.pages.dev/api/invite'), 'https://metaacademy.pages.dev')
  assert.equal(siteOf({ SITE_URL: 'https://academy.example/' }, 'https://x.pages.dev/api'), 'https://academy.example')
  assert.equal(numberSetting(undefined, 8), 8)
  assert.equal(numberSetting('20', 8), 20)
  assert.equal(numberSetting('-3', 8), 8)
  assert.equal(numberSetting('9999', 8, 200), 200)
  assert.equal(sameSecret('s3cret-value', 's3cret-value'), true)
  assert.equal(sameSecret('s3cret-value', 's3cret-valuX'), false)
  assert.equal(sameSecret('', ''), false)
})

// ---------------------------------------------------------------------------
// Invites in small groups
// ---------------------------------------------------------------------------
const BATCH = '00000000-0000-0000-0000-00000000ba01'
const ADMIN = { id: '00000000-0000-0000-0000-0000000000b1', role: 'admin' }
const SUPER = { id: '00000000-0000-0000-0000-0000000000a1', role: 'super_admin' }

function inviteSb({ enrolled = {}, seats = 100 } = {}) {
  const calls = []
  const chain = (table, result) => {
    const q = { eq: () => q, maybeSingle: async () => result(), then: (ok, bad) => Promise.resolve(result()).then(ok, bad) }
    return q
  }
  let lastEmail = null
  const sb = {
    calls,
    from: table => ({
      select: (cols, opts) => {
        if (table === 'batches') return chain(table, () => ({ data: { id: BATCH, name: 'Interns Jan', seats, status: 'running' } }))
        if (opts?.head) return chain(table, () => ({ count: 0 }))
        if (table === 'enrolments') {
          const q = { eq: (c, v) => { lastEmail = v; return q }, maybeSingle: async () => ({ data: enrolled[lastEmail] || null }) }
          return q
        }
        return chain(table, () => ({ data: null }))
      },
      update: row => ({ eq: async () => { calls.push(['update', table, row]); return { error: null } } }),
    }),
    rpc: async (name, args) => { calls.push(['rpc', name, args]); return { error: null } },
    auth: {
      signInWithOtp: async ({ email }) => { calls.push(['otp', email]); return { error: null } },
      admin: { inviteUserByEmail: async (email, opts) => { calls.push(['invite', email, opts.redirectTo]); return { error: null } } },
    },
  }
  return sb
}

test('one invite request takes at most 8 addresses, so it fits Cloudflare\'s free plan', async () => {
  assert.equal(DEFAULT_PER_REQUEST, 8)
  assert.equal(EMAILS_PER_REQUEST, DEFAULT_PER_REQUEST)
  const emails = Array.from({ length: 9 }, (_, i) => `i${i}@example.com`)
  const r = await handleInvite(inviteSb(), ADMIN, { batchId: BATCH, emails }, 'https://academy.example')
  assert.equal(r.status, 400)
  assert.match(r.body.error, /at most 8/)
  const ok = await handleInvite(inviteSb(), ADMIN, { batchId: BATCH, emails: emails.slice(0, 8) }, 'https://academy.example')
  assert.equal(ok.status, 200)
  assert.equal(ok.body.results.length, 8)
  assert.ok(ok.body.results.every(x => x.status === 'invited'))
})

test('invites land on the app; existing accounts get a sign-in code email, never a password', async () => {
  const sb = inviteSb({ enrolled: { 'old@example.com': { id: 'e1', batch_id: BATCH, user_id: 'u1' } } })
  const r = await handleInvite(sb, ADMIN, { batchId: BATCH, emails: ['New@Example.com', 'old@example.com'] }, 'https://academy.example')
  assert.deepEqual(r.body.results.map(x => x.status), ['invited', 'resent'])
  assert.deepEqual(sb.calls.find(c => c[0] === 'invite'), ['invite', 'new@example.com', 'https://academy.example/'])
  assert.deepEqual(sb.calls.find(c => c[0] === 'otp'), ['otp', 'old@example.com'])
})

test('an import in parts writes one audit entry per part, numbered', async () => {
  const sb = inviteSb()
  await handleInvite(sb, SUPER, { batchId: BATCH, emails: ['a@example.com'], source: 'import', part: 2, parts: 3 }, 'https://academy.example')
  const log = sb.calls.find(c => c[1] === 'server_log')
  assert.equal(log[2].p_action, 'learners_imported')
  assert.equal(log[2].p_details.part, 2)
  assert.equal(log[2].p_details.parts, 3)
  const denied = await handleInvite(inviteSb(), ADMIN, { batchId: BATCH, emails: ['a@example.com'], source: 'import' }, 'https://academy.example')
  assert.equal(denied.status, 403)
})

test('the app sends long lists in groups of 8', () => {
  const groups = groupsOf(Array.from({ length: 19 }, (_, i) => i), EMAILS_PER_REQUEST)
  assert.deepEqual(groups.map(g => g.length), [8, 8, 3])
  assert.deepEqual(groupsOf([], 8), [])
})

// ---------------------------------------------------------------------------
// Repo check in pages
// ---------------------------------------------------------------------------
const id = n => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const targets = n => Array.from({ length: n }, (_, i) => ({ enrolment_id: id(n - i), repo: `learner${i}/app`, milestones: [] }))

test('pageOf walks the learners in order and says where to carry on', () => {
  const t = targets(14)
  const p1 = pageOf(t, null, 6)
  assert.deepEqual(p1.page.map(x => x.enrolment_id), [1, 2, 3, 4, 5, 6].map(id))
  assert.equal(p1.next, id(6))
  const p3 = pageOf(t, id(12), 6)
  assert.deepEqual(p3.page.map(x => x.enrolment_id), [id(13), id(14)])
  assert.equal(p3.next, null)
  assert.equal(pageOf(t, null, 14).next, null)
})

function scanSb(all) {
  const recorded = []
  return {
    recorded,
    rpc: async (name, args) => {
      if (name === 'repo_scan_targets') return { data: all.filter(t => !args.p_batch || t.batch === args.p_batch), error: null }
      if (name === 'record_repo_scan') { recorded.push(args.p.enrolment_id); return { error: null } }
      return { error: null }
    },
  }
}
// A GitHub that knows every repo: one commit, no files.
const fakeGitHub = async url => {
  const json = /\/commits\?/.test(url) ? [{ sha: 'abc', commit: { message: 'start', committer: { date: '2026-12-18T00:00:00Z' } } }]
    : /\/git\/trees\//.test(url) ? { tree: [], truncated: false } : { default_branch: 'main' }
  return new Response(JSON.stringify(json), { status: 200, headers: { 'content-type': 'application/json' } })
}

test('a scan request checks a few repos and the next one carries on', async () => {
  const sb = scanSb(targets(10))
  const r1 = await handleScan(sb, { isCron: true, body: {}, githubToken: 't', limit: 6, fetchImpl: fakeGitHub })
  assert.equal(r1.body.checked, 6)
  assert.equal(r1.body.total, 10)
  assert.equal(r1.body.next, id(6))
  const r2 = await handleScan(sb, { isCron: true, body: { after: r1.body.next }, githubToken: 't', limit: 6, fetchImpl: fakeGitHub })
  assert.equal(r2.body.checked, 4)
  assert.equal(r2.body.next, null)
  assert.equal(new Set(sb.recorded).size, 10)
})

test('the nightly job checks everyone; only admins may narrow it to a batch', async () => {
  const all = targets(4).map((t, i) => ({ ...t, batch: i < 2 ? 'b1' : 'b2' }))
  const asCron = await handleScan(scanSb(all), { isCron: true, body: { batchId: id(999) }, githubToken: 't', fetchImpl: fakeGitHub })
  assert.equal(asCron.body.total, 4)
})

test('the admin button and the nightly Worker keep calling until next is empty', async () => {
  const sb = scanSb(targets(15))
  const call = async body => (await handleScan(sb, { isCron: false, body, githubToken: 't', limit: 6, fetchImpl: fakeGitHub })).body
  const sum = await scanInParts(call)
  assert.equal(sum.checked, 15)
  assert.equal(sum.repos, 15)
  assert.equal(sum.requests, 3)

  const sb2 = scanSb(targets(13))
  const seen = []
  const fakeFetch = async (url, init) => {
    assert.equal(url, 'https://academy.example/api/scan-repos')
    assert.equal(init.headers.authorization, 'Bearer cron-secret')
    const body = JSON.parse(init.body)
    seen.push(body.after || null)
    const r = await handleScan(sb2, { isCron: true, body, githubToken: 't', limit: 6, fetchImpl: fakeGitHub })
    return new Response(JSON.stringify(r.body), { status: r.status })
  }
  const night = await scanAll({ SITE_URL: 'https://academy.example/', CRON_SECRET: 'cron-secret' }, fakeFetch)
  assert.equal(night.checked, 13)
  assert.deepEqual(seen, [null, id(6), id(12)])
  await assert.rejects(scanAll({}, fakeFetch), /SITE_URL and CRON_SECRET/)
  assert.ok(MAX_CALLS < 50)
})

test('the nightly Worker stops with an error the logs show when the app refuses it', async () => {
  const refuse = async () => new Response(JSON.stringify({ error: 'Please sign in again.' }), { status: 401 })
  await assert.rejects(scanAll({ SITE_URL: 'https://a.example', CRON_SECRET: 'x' }, refuse), /401.*sign in again/)
})

test('addUp keeps a rate-limit stop', () => {
  const s = addUp([{ checked: 6, total: 20 }, { checked: 2, total: 20, stoppedEarly: 'GitHub rate limit reached' }])
  assert.equal(s.checked, 8)
  assert.equal(s.stoppedEarly, 'GitHub rate limit reached')
})

// ---------------------------------------------------------------------------
// Sign-in by code
// ---------------------------------------------------------------------------
test('sign-in codes and Supabase messages in plain words', () => {
  assert.ok(CODE.test('123456'))
  assert.ok(CODE.test('12345678'))
  assert.equal(CODE.test('12345'), false)
  assert.equal(CODE.test('12a456'), false)
  assert.match(friendlyAuthError('Signups not allowed for otp'), /could not find an account/)
  assert.match(friendlyAuthError('User is banned'), /switched off/)
  assert.match(friendlyAuthError('Token has expired or is invalid', 'verify'), /wrong or has expired/)
  assert.match(friendlyAuthError('Unable to validate email address: invalid format', 'send'), /does not look right/)
  assert.match(friendlyAuthError('For security purposes, you can only request this after 42 seconds.'), /wait a minute/)
  assert.match(friendlyAuthError('Email rate limit exceeded'), /Too many sign-in emails/)
})
