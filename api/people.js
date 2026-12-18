// Vercel serverless function: POST /api/people. Super admins only.
// Body: { action: 'set_role', userId, role }
//     | { action: 'sign_in', userId, on }            switch a sign-in off or on (progress is kept)
//     | { action: 'reset_password', userId }         Supabase emails them a link to set a new password
//     | { action: 'invite_staff', email, role, name? } mentor, admin or super admin; invites them if they have no account
// The database functions it calls check the caller is a super admin again, keep at least one
// super admin, and write the audit log.
import { serverClient, NOT_SET_UP, bearer, requireRole, readBody, siteOf, SUPER_ADMIN } from '../lib/serverAuth.js'
import { handlePeople } from '../lib/people.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' })
  const sb = serverClient()
  if (!sb) return res.status(500).json({ error: NOT_SET_UP })
  const who = await requireRole(sb, bearer(req), SUPER_ADMIN, 'manage people')
  if (who.error) return res.status(who.status).json({ error: who.error })
  const { status, body } = await handlePeople(sb, who.me, readBody(req), siteOf(req))
  return res.status(status).json(body)
}
