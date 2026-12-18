// The repo check endpoint (functions/api/scan-repos.js): checks learners' GitHub repos for their milestones.
//
// One request checks at most `limit` repos (6 by default), because Cloudflare's free plan lets one request make
// at most 50 calls to other services and each repo needs up to 5 (4 to GitHub, 1 to save). The reply says where
// to carry on: `next` is the last learner checked, or null when everyone is done. The nightly job (workers/scan-cron)
// and the admin's "Check repos now" button call again with { after: next } until next is null.
import { makeGitHub, runScan } from './repoScan.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const DEFAULT_REPOS_PER_REQUEST = 6
const uuidOr = v => (UUID.test(String(v || '')) ? String(v).toLowerCase() : null)

// Targets after the cursor, in the database's order (by enrolment id).
export function pageOf(targets, after, limit) {
  const all = [...(targets || [])].sort((a, b) => (a.enrolment_id < b.enrolment_id ? -1 : a.enrolment_id > b.enrolment_id ? 1 : 0))
  const rest = after ? all.filter(t => t.enrolment_id > after) : all
  const page = rest.slice(0, limit)
  return { page, total: all.length, done: all.length - rest.length, next: rest.length > limit ? page[page.length - 1].enrolment_id : null }
}

// isCron: the nightly job, which may only check everyone. Admins may narrow it to one learner or batch.
export async function handleScan(sb, { isCron, body = {}, githubToken, limit = DEFAULT_REPOS_PER_REQUEST, fetchImpl }) {
  const enrolmentId = isCron ? null : uuidOr(body.enrolmentId)
  const batchId = isCron ? null : uuidOr(body.batchId)
  const after = uuidOr(body.after)

  const { data: targets, error: tErr } = await sb.rpc('repo_scan_targets', { p_enrolment: enrolmentId, p_batch: batchId })
  if (tErr) return { status: 500, body: { error: 'Could not load learners to check: ' + tErr.message } }

  const { page, total, done, next } = pageOf(targets, after, limit)
  const gh = makeGitHub({ token: githubToken, ...(fetchImpl ? { fetchImpl } : {}) })
  const summary = await runScan({
    targets: page,
    gh,
    record: async r => { const { error } = await sb.rpc('record_repo_scan', { p: r }); if (error) throw new Error(error.message) },
  })
  // Stopped by GitHub's rate limit: no point carrying on until it resets.
  summary.next = summary.stoppedEarly ? null : next
  summary.total = total
  summary.before = done
  if (!githubToken) summary.note = 'No GITHUB_TOKEN is set, so GitHub allows only about 60 requests an hour. Add a token (see README).'
  return { status: 200, body: summary }
}

// Adds up the replies of several requests into one summary for the screen or the nightly log.
export function addUp(parts) {
  const out = { repos: 0, checked: 0, failed: 0, milestonesFound: 0, stoppedEarly: null, requests: parts.length }
  for (const p of parts) {
    out.checked += p.checked || 0
    out.failed += p.failed || 0
    out.milestonesFound += p.milestonesFound || 0
    out.repos = Math.max(out.repos, p.total ?? p.repos ?? 0)
    if (p.stoppedEarly) out.stoppedEarly = p.stoppedEarly
    if (p.saveError) out.saveError = p.saveError
    if (p.note) out.note = p.note
  }
  return out
}
