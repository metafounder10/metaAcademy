// Cloudflare Worker with a Cron Trigger: the nightly repo check.
// Cloudflare Pages can't run scheduled jobs, so this small Worker does: once a night it calls the app's
// /api/scan-repos, a few repos per request, until every learner's repo has been checked.
// It holds no Supabase or GitHub key; only the app's address (SITE_URL) and CRON_SECRET, which the app checks.
import { addUp } from '../../lib/scan.js'

// Cloudflare's free plan allows 50 outgoing requests per run, so stop well before that.
export const MAX_CALLS = 45

export async function scanAll(env, fetchImpl = fetch) {
  const site = String(env.SITE_URL || '').replace(/\/$/, '')
  if (!site || !env.CRON_SECRET) throw new Error('Set SITE_URL and CRON_SECRET on the scan-cron Worker (see README).')
  const parts = []
  let after = null
  for (let i = 0; i < MAX_CALLS; i++) {
    const res = await fetchImpl(`${site}/api/scan-repos`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${env.CRON_SECRET}` },
      body: JSON.stringify(after ? { after } : {}),
    })
    const out = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(`Repo check failed (${res.status}): ${out.error || 'no details'}`)
    parts.push(out)
    after = out.next
    if (!after) break
  }
  const summary = addUp(parts)
  if (after) summary.unfinished = `Stopped after ${MAX_CALLS} requests; the rest are checked tomorrow or with "Check repos now".`
  return summary
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(scanAll(env).then(s => console.log('repo check', JSON.stringify(s)), e => { console.error(e.message); throw e }))
  },
}
