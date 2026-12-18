// Cloudflare Pages Function: POST /api/invite. Adds learners to a batch by email and sends each a sign-in email.
// Runs on the server because it needs the Supabase service role key, which must never reach the browser.
// Only signed-in admins and super admins whose sign-in is on may call it. The logic is in lib/invite.js.
import { serverClient, NOT_SET_UP, bearer, requireRole, readJson, siteOf, numberSetting, ADMIN_ROLES } from '../../lib/serverAuth.js'
import { handleInvite, DEFAULT_PER_REQUEST } from '../../lib/invite.js'
import { endpoint } from '../../lib/http.js'

export const onRequest = endpoint(['POST'], async ({ request, env }) => {
  const sb = serverClient(env)
  if (!sb) return { status: 500, body: { error: NOT_SET_UP } }
  const who = await requireRole(sb, bearer(request.headers), ADMIN_ROLES, 'add learners')
  if (who.error) return { status: who.status, body: { error: who.error } }
  return handleInvite(sb, who.me, await readJson(request), siteOf(env, request.url),
    { max: numberSetting(env.EMAILS_PER_REQUEST, DEFAULT_PER_REQUEST, 200) })
})
