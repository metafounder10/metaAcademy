// Shared by the server functions in functions/api/ (Cloudflare Pages Functions): who is calling, and may they do this?
// Settings come from Cloudflare, which hands each request its settings and secrets as `env`.
import { createClient } from '@supabase/supabase-js'

export const ADMIN_ROLES = ['admin', 'super_admin']
export const SUPER_ADMIN = ['super_admin']

// Supabase client with the service role key (server only). Returns null if the server isn't set up.
export function serverClient(env = {}) {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) return null
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false, flowType: 'implicit' } })
}
export const NOT_SET_UP = 'The server is missing SUPABASE_SERVICE_ROLE_KEY or the Supabase URL. See the README setup steps.'

// The token after "Bearer " in the Authorization header. `headers` is a Headers object or a plain object.
export const bearer = headers => {
  const h = typeof headers?.get === 'function' ? headers.get('authorization') : headers?.authorization
  return String(h || '').replace(/^Bearer\s+/i, '')
}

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

// The request's JSON body as an object ({} if it is missing or not JSON).
export async function readJson(request) {
  try {
    const body = await request.json()
    return body && typeof body === 'object' && !Array.isArray(body) ? body : {}
  } catch {
    return {}
  }
}

// The app's own address, for links in emails: SITE_URL if set, otherwise the address the request came in on.
export const siteOf = (env = {}, url = '') => (env.SITE_URL || new URL(url).origin).replace(/\/$/, '')

// A positive whole number from a setting, or the default.
export const numberSetting = (v, dflt, max = 1000) => {
  const n = Math.floor(Number(v))
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : dflt
}
