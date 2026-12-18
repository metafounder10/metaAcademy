// Shared by the Vercel functions in api/: who is calling, and may they do this?
import { createClient } from '@supabase/supabase-js'

export const ADMIN_ROLES = ['admin', 'super_admin']
export const SUPER_ADMIN = ['super_admin']

// Supabase client with the service role key (server only). Returns null if the server isn't set up.
export function serverClient() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) return null
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false, flowType: 'implicit' } })
}
export const NOT_SET_UP = 'The server is missing SUPABASE_SERVICE_ROLE_KEY or the Supabase URL. See the README setup steps.'

export const bearer = req => String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '')

// The signed-in caller's profile, if their role is one of `roles` and their sign-in is on.
// Returns { me } or { status, error }.
export async function requireRole(sb, token, roles, what = 'do this') {
  if (!token) return { status: 401, error: 'Please sign in again.' }
  const { data: who, error } = await sb.auth.getUser(token)
  if (error || !who?.user) return { status: 401, error: 'Please sign in again.' }
  const { data: me } = await sb.from('profiles').select('id, email, role, disabled_at').eq('id', who.user.id).maybeSingle()
  if (!me || me.disabled_at) return { status: 403, error: 'Your sign-in is switched off.' }
  if (!roles.includes(me.role)) {
    return { status: 403, error: roles.length === 1 && roles[0] === 'super_admin' ? `Only a super admin can ${what}.` : `Only admins can ${what}.` }
  }
  return { me }
}

export function readBody(req) {
  let body = req.body
  if (typeof body === 'string') { try { body = JSON.parse(body) } catch { body = {} } }
  return body && typeof body === 'object' ? body : {}
}

// The app's own address, for links in emails.
export const siteOf = req => (process.env.SITE_URL || `https://${req.headers?.['x-forwarded-host'] || req.headers?.host}`).replace(/\/$/, '')
