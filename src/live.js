// Live mode: Supabase sign-in and database. Used when VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set.
import { createClient } from '@supabase/supabase-js'
import { PHASES, UNITS, isoOf } from './data.js'
import { EMAILS_PER_REQUEST, groupsOf, scanInParts } from './batching.js'

const URL_ = import.meta.env.VITE_SUPABASE_URL
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY
export const LIVE = !!(URL_ && KEY)
export const sb = LIVE ? createClient(URL_, KEY, { auth: { flowType: 'implicit', persistSession: true, detectSessionInUrl: true } }) : null

// An invite link lands with "type=invite" in the address (sign-in links with "type=magiclink").
// Read it before the Supabase client tidies the address away.
export const ARRIVED_BY = typeof location !== 'undefined' ? (/[#&?]type=(invite|magiclink|signup)/.exec(location.hash + location.search)?.[1] || null) : null

// An expired or used email link comes back with an error in the address instead.
export const ARRIVAL_ERROR = typeof location !== 'undefined'
  ? (new URLSearchParams((location.hash || '').replace(/^#/, '') || location.search).get('error_description') || null)
  : null

const fail = (error, what) => { if (error) throw new Error(`${what}: ${error.message}`) }
const dayOf = ts => (ts ? isoOf(new Date(ts)) : null)
const nameFromEmail = e => e.split('@')[0].replace(/[._0-9-]+/g, ' ').trim().replace(/\b\w/g, c => c.toUpperCase())

// Supabase returns at most 1,000 rows per request, so read big tables page by page.
async function fetchAll(build, what) {
  const out = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().range(from, from + 999)
    fail(error, what)
    out.push(...data)
    if (data.length < 1000) return out
  }
}

// Replace the built-in curriculum with the one in the database, keeping the same arrays the screens use.
export async function loadCurriculum() {
  const [ph, tp] = await Promise.all([
    sb.from('phases').select('id, name, color, position').order('position'),
    sb.from('topics').select('id, phase_id, position, title, summary, minutes, kinds, milestone, milestone_check, video_url, resources').order('position'),
  ])
  fail(ph.error, 'Loading phases'); fail(tp.error, 'Loading topics')
  if (!ph.data.length || !tp.data.length) return // nothing seeded yet: keep the built-in list
  PHASES.splice(0, PHASES.length, ...ph.data.map(p => ({ id: p.id, name: p.name, color: p.color })))
  UNITS.splice(0, UNITS.length, ...tp.data.map((t, i) => ({
    id: t.id, n: i + 1, phase: t.phase_id, title: t.title, summary: t.summary, mins: t.minutes,
    kinds: t.kinds?.length ? t.kinds : ['read'], milestone: t.milestone || undefined,
    video: t.video_url || null, resources: Array.isArray(t.resources) ? t.resources : [],
    check: t.milestone && t.milestone_check ? t.milestone_check : null,
  })))
}

const mapBatch = b => ({ id: b.id, name: b.name, kind: b.kind, start: b.start_date, duration: b.duration, seats: b.seats, open: b.open_for_signup, status: b.status || 'upcoming', startedAt: b.started_at || null, endedAt: b.ended_at || null })

const mapScan = r => (r ? { checkedAt: r.checked_at, ok: r.ok, error: r.error, commits: r.commit_count, lastCommitAt: r.last_commit_at, lastCommitSha: r.last_commit_sha, lastCommitMsg: r.last_commit_message } : null)
const mapMs = rows => Object.fromEntries(rows.map(m => [m.topic_id, { done: m.done, doneAt: m.done_at, detail: m.detail, checkedAt: m.checked_at }]))

// ---------------------------------------------------------------------------
// Loading data
// ---------------------------------------------------------------------------
export async function loadProfile(userId) {
  const { data, error } = await sb.from('profiles').select('id, email, full_name, role, last_active_at, disabled_at').eq('id', userId).maybeSingle()
  fail(error, 'Loading your profile')
  return data
}

// What a signed-in learner needs: their batch, their completions and their batch's average.
export async function loadLearnerStore(profile) {
  const { data: enr, error } = await sb.from('enrolments').select('id, batch_id, access, final_score, github_repo').eq('user_id', profile.id).maybeSingle()
  fail(error, 'Loading your enrolment')
  if (!enr) return { gate: 'no-batch' }
  if (!enr.access) return { gate: 'paused' }
  const [b, c, st, rs, ms] = await Promise.all([
    sb.from('batches').select('*').eq('id', enr.batch_id).single(),
    sb.from('completions').select('topic_id').eq('user_id', profile.id),
    sb.rpc('my_batch_stats'),
    sb.from('repo_scans').select('*').eq('enrolment_id', enr.id).maybeSingle(),
    sb.from('milestone_results').select('topic_id, done, done_at, detail, checked_at').eq('enrolment_id', enr.id),
  ])
  fail(b.error, 'Loading your batch'); fail(c.error, 'Loading your progress'); fail(st.error, 'Loading batch progress')
  fail(rs.error, 'Loading your repo check'); fail(ms.error, 'Loading your milestones')
  const myDone = c.data.map(x => x.topic_id).filter(id => UNITS.some(u => u.id === id))
  const stats = st.data?.[0]
  const batch = mapBatch(b.data)
  if (batch.status === 'ended') return { gate: 'ended', batch, done: myDone.length }
  return {
    batches: [batch],
    students: [{ id: 'me', batch: enr.batch_id, name: profile.full_name || nameFromEmail(profile.email), email: profile.email, done: myDone.length, status: 'Active', access: true, lastActive: dayOf(profile.last_active_at), quiz: enr.final_score,
      repo: enr.github_repo, scan: mapScan(rs.data), ms: mapMs(ms.data) }],
    myDone,
    batchAvg: stats && stats.learners ? Math.round((Number(stats.avg_done) / UNITS.length) * 100) : null,
    signups: [],
  }
}

export const STAFF_ROLES = ['mentor', 'admin', 'super_admin']
export const isStaff = role => STAFF_ROLES.includes(role)

// Everything the admin screens show, from live tables. Super admins also get every account and the audit log.
export async function loadAdminStore(role = 'admin') {
  const superAdmin = role === 'super_admin'
  const [batches, enrolments, profiles, completions, requests, scans, results] = await Promise.all([
    fetchAll(() => sb.from('batches').select('*').order('start_date', { ascending: false }), 'Loading batches'),
    fetchAll(() => sb.from('enrolments').select('id, batch_id, email, user_id, access, final_score, created_at, github_repo').order('created_at'), 'Loading learners'),
    fetchAll(() => sb.from('profiles').select('id, email, full_name, role, last_active_at, disabled_at, created_at'), 'Loading profiles'),
    fetchAll(() => sb.from('completions').select('user_id, topic_id, completed_at'), 'Loading progress'),
    fetchAll(() => sb.from('signup_requests').select('*').order('created_at', { ascending: false }), 'Loading sign-ups'),
    fetchAll(() => sb.from('repo_scans').select('*').order('enrolment_id'), 'Loading repo checks'),
    fetchAll(() => sb.from('milestone_results').select('enrolment_id, topic_id, done, done_at, detail, checked_at').order('enrolment_id').order('topic_id'), 'Loading milestones'),
  ])
  let audit = []
  if (superAdmin) {
    const { data, error } = await sb.from('audit_log').select('*').order('at', { ascending: false }).limit(500)
    fail(error, 'Loading the audit log')
    audit = data.map(a => ({ id: a.id, at: a.at, actorId: a.actor_id, actorEmail: a.actor_email, action: a.action, targetId: a.target_id, targetEmail: a.target_email, details: a.details || {} }))
  }
  const scanBy = new Map(scans.map(r => [r.enrolment_id, r]))
  const msBy = new Map()
  for (const m of results) { if (!msBy.has(m.enrolment_id)) msBy.set(m.enrolment_id, []); msBy.get(m.enrolment_id).push(m) }
  const lastScanAt = scans.reduce((a, r) => (r.checked_at > a ? r.checked_at : a), '') || null
  const prof = new Map(profiles.map(p => [p.id, p]))
  const byUser = new Map()
  for (const c of completions) {
    if (!UNITS.some(u => u.id === c.topic_id)) continue
    if (!byUser.has(c.user_id)) byUser.set(c.user_id, [])
    byUser.get(c.user_id).push(c.topic_id)
  }
  const doneBy = {}
  const students = enrolments.map(e => {
    const p = e.user_id ? prof.get(e.user_id) : null
    const done = (e.user_id && byUser.get(e.user_id)) || []
    doneBy[e.id] = done
    return {
      id: e.id, userId: e.user_id, batch: e.batch_id,
      name: p?.full_name || nameFromEmail(e.email), email: e.email,
      done: done.length, status: p?.last_active_at ? 'Active' : 'Invited', access: e.access, signInOff: !!p?.disabled_at,
      lastActive: dayOf(p?.last_active_at), quiz: e.final_score,
      repo: e.github_repo, scan: mapScan(scanBy.get(e.id)), ms: mapMs(msBy.get(e.id) || []),
    }
  })
  const signups = requests.map(r => ({ id: r.id, name: r.full_name, email: r.email, phone: r.phone, batch: r.batch_id, status: r.status, at: r.created_at }))
  const enrolledBy = new Map(enrolments.filter(e => e.user_id).map(e => [e.user_id, e.batch_id]))
  const people = superAdmin ? profiles.map(p => ({ id: p.id, email: p.email, name: p.full_name || nameFromEmail(p.email), role: p.role, signInOff: !!p.disabled_at, lastActive: dayOf(p.last_active_at), batch: enrolledBy.get(p.id) || null })) : []
  return { batches: batches.map(mapBatch), students, doneBy, signups, myDone: [], lastScanAt, people, audit }
}

// Open batches for the public sign-up page.
export async function loadPublicStore() {
  const { data, error } = await sb.rpc('open_batches')
  fail(error, 'Loading open batches')
  return { batches: data.map(b => ({ ...mapBatch({ ...b, open_for_signup: true }), status: 'upcoming', taken: b.taken })), students: [], signups: [], myDone: [] }
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------
async function callApi(path, body, what) {
  const { data: { session } } = await sb.auth.getSession()
  if (!session) throw new Error('Your session ended. Please sign in again.')
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(body),
  })
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(out.error || `${what} failed (${res.status})`)
  return out
}
const callInvite = async body => (await callApi('/api/invite', body, 'Invite')).results || []
const callPeople = body => callApi('/api/people', body, 'Saving')

// reload: fetches the screen's data again after a change. setStore: for instant updates.
export function makeLiveActions({ reload, setStore, userId }) {
  const run = async (p, what) => { const { error } = await p; fail(error, what); await reload() }
  return {
    live: true,

    // Instant tick on screen, then saved; put back if saving fails.
    toggleUnit: async (id, wasDone) => {
      const flip = add => setStore(s => {
        const myDone = add ? [...new Set([...s.myDone, id])] : s.myDone.filter(x => x !== id)
        return { ...s, myDone, students: s.students.map(x => (x.id === 'me' ? { ...x, done: myDone.length, lastActive: isoOf(new Date()) } : x)) }
      })
      flip(!wasDone)
      const { error } = wasDone
        ? await sb.from('completions').delete().eq('user_id', userId).eq('topic_id', id)
        : await sb.from('completions').insert({ user_id: userId, topic_id: id })
      if (error && error.code !== '23505') { // 23505: already saved, e.g. from another tab
        flip(wasDone)
        throw new Error('Could not save your progress: ' + error.message)
      }
      sb.rpc('touch_last_active').then(() => {})
    },

    createBatch: async f => {
      const { data, error } = await sb.from('batches').insert({
        name: f.name.trim(), kind: f.kind, start_date: f.start, duration: f.duration, seats: Number(f.seats) || 100, open_for_signup: !!f.open,
      }).select('id').single()
      fail(error, 'Creating the batch')
      await reload()
      return data.id
    },

    updateBatch: (id, patch) => {
      const row = {}
      if ('open' in patch) row.open_for_signup = patch.open
      if ('duration' in patch) row.duration = patch.duration
      if ('name' in patch) row.name = patch.name
      if ('start' in patch) row.start_date = patch.start
      if ('seats' in patch) row.seats = patch.seats
      return run(sb.from('batches').update(row).eq('id', id), 'Saving the batch')
    },

    // Batch status. Starting sets day 1 (the start date); ending locks learners out until it is reopened.
    startBatch: (id, start) => run(sb.from('batches').update({ status: 'running', start_date: start }).eq('id', id), 'Starting the batch'),
    endBatch: id => run(sb.from('batches').update({ status: 'ended' }).eq('id', id), 'Ending the batch'),
    reopenBatch: id => run(sb.from('batches').update({ status: 'running' }).eq('id', id), 'Reopening the batch'),

    // Project repos. The database cleans up the address and clears old results when it changes.
    setRepo: async (sid, repo) => {
      const { data, error } = await sb.from('enrolments').update({ github_repo: repo?.trim() || null }).eq('id', sid).select('github_repo').single()
      fail(error, 'Saving the repo'); await reload(); return data.github_repo
    },
    setMyRepo: async repo => {
      const { data, error } = await sb.rpc('set_my_repo', { p_repo: repo?.trim() || null })
      fail(error, 'Saving your repo'); await reload(); return data
    },
    // Runs the GitHub check now (server side, see functions/api/scan-repos.js). Pass { enrolmentId } or { batchId } to check fewer.
    scanNow: async (opts = {}) => { const out = await scanInParts(b => callApi('/api/scan-repos', b, 'Repo check'), opts); await reload(); return out },

    setAccess: (sid, v) => run(sb.from('enrolments').update({ access: v }).eq('id', sid), 'Changing access'),

    moveLearner: (sid, bid) => run(sb.from('enrolments').update({ batch_id: bid }).eq('id', sid), 'Moving the learner'),

    // Adds each email to the batch and sends a Supabase invite email (server side, see functions/api/invite.js).
    addLearners: async (bid, emails) => {
      const out = []
      for (const part of groupsOf(emails, EMAILS_PER_REQUEST)) out.push(...await callInvite({ batchId: bid, emails: part }))
      await reload(); return out
    },

    // Interns from a list (CSV or pasted), with names. Sent in small groups; each group is one audit entry ("part n of m").
    importLearners: async (bid, rows) => {
      const out = []
      const groups = groupsOf(rows, EMAILS_PER_REQUEST)
      for (const [i, part] of groups.entries()) {
        out.push(...await callInvite({ batchId: bid, emails: part.map(r => r.email), names: Object.fromEntries(part.filter(r => r.name).map(r => [r.email, r.name])), source: 'import', part: i + 1, parts: groups.length }))
      }
      await reload(); return out
    },

    // Super admin only (functions/api/people.js checks again, and so does the database).
    setRole: async (userId, role) => { const r = await callPeople({ action: 'set_role', userId, role }); await reload(); return r },
    setSignIn: async (userId, on) => { const r = await callPeople({ action: 'sign_in', userId, on }); await reload(); return r },
    inviteStaff: async (email, role, name) => { const r = await callPeople({ action: 'invite_staff', email, role, name }); await reload(); return r },

    // A web sign-up request: add that person to the chosen batch and invite them.
    approveSignup: async (req, bid) => {
      const r = await callInvite({ batchId: bid, emails: [req.email], names: { [req.email]: req.name }, requestId: req.id, source: 'web' })
      await reload(); return r
    },
    declineSignup: req => run(sb.from('signup_requests').update({ status: 'declined' }).eq('id', req.id), 'Declining the request'),

    // Public page: no payment yet, so the sign-up is saved as a request for an admin to approve.
    // No .select() here: visitors may add a request but not read requests back.
    submitSignup: async (form, b) => {
      const { error } = await sb.from('signup_requests').insert({
        full_name: form.name.trim(), email: form.email.trim().toLowerCase(), phone: form.phone?.trim() || null, batch_id: b?.id || null,
      })
      fail(error, 'Sending your sign-up')
      return true
    },
  }
}
