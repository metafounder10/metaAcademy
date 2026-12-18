// Super admin actions on people (api/people.js). The database functions check the caller's role again
// and keep at least one super admin; this file adds what needs Supabase Auth: switching a sign-in off
// (a ban, so they can't sign in at all), password reset emails and staff invites.
//
// Every function takes the service-role Supabase client `sb`, the caller's profile `me`
// (already checked to be a super admin) and returns { status, body }.

export const ROLES = ['learner', 'mentor', 'admin', 'super_admin']
export const STAFF_ROLES = ['mentor', 'admin', 'super_admin']
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// Supabase has no "forever" ban; 100 years does the job. "none" lifts it.
const BAN_FOREVER = '876000h'

const ok = body => ({ status: 200, body })
const bad = (status, error) => ({ status, body: { error } })
// Database errors that are meant for people (our own messages) pass through; others get a plain wrapper.
const dbError = (error, what) => {
  const code = error?.code
  if (code === '42501' || code === 'P0001' || code === 'P0002' || code === '22023') return bad(code === 'P0002' ? 404 : 400, error.message)
  return bad(500, `${what} failed: ${error?.message || 'unknown error'}`)
}

async function profileOf(sb, userId) {
  const { data } = await sb.from('profiles').select('id, email, role, disabled_at').eq('id', userId).maybeSingle()
  return data
}

export async function setRole(sb, me, { userId, role }) {
  if (!UUID.test(String(userId || ''))) return bad(400, 'Pick a person first.')
  if (!ROLES.includes(role)) return bad(400, 'Pick a role: learner, mentor, admin or super admin.')
  const { error } = await sb.rpc('server_set_role', { p_actor: me.id, p_user: userId, p_role: role })
  if (error) return dbError(error, 'Changing the role')
  return ok({ userId, role })
}

export async function setSignIn(sb, me, { userId, on }) {
  if (!UUID.test(String(userId || ''))) return bad(400, 'Pick a person first.')
  if (typeof on !== 'boolean') return bad(400, 'Say whether to switch the sign-in on or off.')
  if (on) {
    // Lift the ban first: if that fails, the database still says off, which matches.
    const { error: banErr } = await sb.auth.admin.updateUserById(userId, { ban_duration: 'none' })
    if (banErr) return bad(502, `Supabase could not switch the sign-in back on: ${banErr.message}`)
    const { error } = await sb.rpc('server_set_sign_in', { p_actor: me.id, p_user: userId, p_on: true })
    if (error) return dbError(error, 'Switching the sign-in on')
    return ok({ userId, on: true })
  }
  // Off: the database first. It locks their data straight away, and refuses if it would leave no super admin.
  const { error } = await sb.rpc('server_set_sign_in', { p_actor: me.id, p_user: userId, p_on: false })
  if (error) return dbError(error, 'Switching the sign-in off')
  const { error: banErr } = await sb.auth.admin.updateUserById(userId, { ban_duration: BAN_FOREVER })
  if (banErr) return ok({ userId, on: false, warning: `Their data is locked, but Supabase could not block the sign-in itself (${banErr.message}). Try again.` })
  return ok({ userId, on: false })
}

export async function sendPasswordReset(sb, me, { userId }, site) {
  if (!UUID.test(String(userId || ''))) return bad(400, 'Pick a person first.')
  const p = await profileOf(sb, userId)
  if (!p) return bad(404, 'That account no longer exists.')
  if (p.disabled_at) return bad(400, 'Their sign-in is switched off. Switch it on first, then send the reset link.')
  // Supabase emails them a one-time link to set a new password. Nobody else sees the link or the password.
  const redirectTo = `${site}${STAFF_ROLES.includes(p.role) ? '/admin' : '/'}`
  const { error } = await sb.auth.resetPasswordForEmail(p.email, { redirectTo })
  if (error) return bad(502, `Supabase could not send the reset email: ${error.message}`)
  const { error: logErr } = await sb.rpc('server_log', { p_actor: me.id, p_action: 'password_reset_sent', p_target: userId, p_details: {} })
  if (logErr) return dbError(logErr, 'Recording the reset')
  return ok({ userId, email: p.email, sent: true })
}

// Give someone a staff role. If they have no account yet, Supabase emails them an invite first.
export async function inviteStaff(sb, me, { email, role, name }, site) {
  const addr = String(email || '').trim().toLowerCase()
  if (!EMAIL.test(addr)) return bad(400, 'That email address does not look right.')
  if (!STAFF_ROLES.includes(role)) return bad(400, 'Pick a role: mentor, admin or super admin.')
  const { data: existing } = await sb.from('profiles').select('id, role, disabled_at').eq('email', addr).maybeSingle()
  let userId = existing?.id, invited = false
  if (!userId) {
    const full = typeof name === 'string' && name.trim() ? name.trim().slice(0, 120) : undefined
    const { data, error } = await sb.auth.admin.inviteUserByEmail(addr, { redirectTo: `${site}/admin`, data: full ? { full_name: full } : undefined })
    if (error) return bad(502, `Supabase could not send the invite: ${error.message}`)
    userId = data?.user?.id
    if (!userId) return bad(502, 'Supabase sent no account back for the invite.')
    invited = true
  }
  const r = await setRole(sb, me, { userId, role })
  if (r.status !== 200) return r
  const { error: logErr } = await sb.rpc('server_log', { p_actor: me.id, p_action: 'staff_invited', p_target: userId, p_details: { role, new_account: invited } })
  if (logErr) return dbError(logErr, 'Recording the invite')
  return ok({ userId, email: addr, role, invited, signInOff: !!existing?.disabled_at })
}

export async function handlePeople(sb, me, body, site) {
  switch (body?.action) {
    case 'set_role': return setRole(sb, me, body)
    case 'sign_in': return setSignIn(sb, me, body)
    case 'reset_password': return sendPasswordReset(sb, me, body, site)
    case 'invite_staff': return inviteStaff(sb, me, body, site)
    default: return bad(400, 'Unknown action.')
  }
}
