// Cloudflare Pages Function: POST /api/people. Super admins only.
// Body: { action: 'set_role', userId, role }
//     | { action: 'sign_in', userId, on }            switch a sign-in off or on (progress is kept)
//     | { action: 'invite_staff', email, role, name? } mentor, admin or super admin; invites them if they have no account
// The database functions it calls check the caller is a super admin again, keep at least one
// super admin, and write the audit log. The logic is in lib/people.js.
import { serverClient, NOT_SET_UP, bearer, requireRole, readJson, siteOf, SUPER_ADMIN } from '../../lib/serverAuth.js'
import { handlePeople } from '../../lib/people.js'
import { endpoint } from '../../lib/http.js'

export const onRequest = endpoint(['POST'], async ({ request, env }) => {
  const sb = serverClient(env)
  if (!sb) return { status: 500, body: { error: NOT_SET_UP } }
  const who = await requireRole(sb, bearer(request.headers), SUPER_ADMIN, 'manage people')
  if (who.error) return { status: who.status, body: { error: who.error } }
  return handlePeople(sb, who.me, await readJson(request), siteOf(env, request.url))
})
