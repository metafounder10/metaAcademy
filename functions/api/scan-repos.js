// Cloudflare Pages Function: POST /api/scan-repos
// Checks learners' GitHub project repos for the milestones that have opened for them, and saves what it finds.
// Reads GitHub only; never changes a learner's repo. The logic is in lib/scan.js and lib/repoScan.js.
//
// Who may call it:
//   - The nightly job (workers/scan-cron), which sends "Authorization: Bearer <CRON_SECRET>".
//   - A signed-in admin, from the "Check repos now" buttons. Body: { enrolmentId?, batchId? } to check just one learner or batch.
// Each request checks a few repos and replies with `next`; call again with { after: next } until it is null.
//
// Server settings it needs: SUPABASE_SERVICE_ROLE_KEY, the Supabase URL, GITHUB_TOKEN (read-only), CRON_SECRET.
import { serverClient, NOT_SET_UP, bearer, requireRole, readJson, numberSetting, ADMIN_ROLES } from '../../lib/serverAuth.js'
import { handleScan, DEFAULT_REPOS_PER_REQUEST } from '../../lib/scan.js'
import { endpoint } from '../../lib/http.js'

// Compares two secrets without stopping at the first different character.
export function sameSecret(a, b) {
  if (!a || !b || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export const onRequest = endpoint(['POST'], async ({ request, env }) => {
  const sb = serverClient(env)
  if (!sb) return { status: 500, body: { error: NOT_SET_UP } }
  const token = bearer(request.headers)
  const isCron = sameSecret(token, env.CRON_SECRET || '')
  if (!isCron) {
    const who = await requireRole(sb, token, ADMIN_ROLES, 'check repos')
    if (who.error) return { status: who.status, body: { error: who.error } }
  }
  return handleScan(sb, {
    isCron,
    body: await readJson(request),
    githubToken: env.GITHUB_TOKEN,
    limit: numberSetting(env.REPOS_PER_REQUEST, DEFAULT_REPOS_PER_REQUEST, 500),
  })
})
