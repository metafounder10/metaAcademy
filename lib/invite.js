// Adding learners to a batch by email (functions/api/invite.js).
// Each new learner gets a Supabase invite email: one click signs them in. After that they sign in with
// their email and a one-time code; there are no passwords. Someone who already has an account gets a sign-in email instead.
//
// Body: { batchId, emails: [..], names?: { email: name }, requestId?, source?: 'admin' | 'web' | 'import' (super admin only), part?, parts? }
// Reply: { results: [{ email, status, message }] }
//   status: invited | existing (had an account; sign-in email sent) | resent (already in this batch; sign-in email sent)
//           | added_no_email (added, but the email failed) | skipped (not added; see message)
//
// Cloudflare's free plan lets one request make at most 50 calls to other services, and each email needs up to 4
// (Supabase reads, the database, the invite). So one request takes at most `max` addresses (8 by default);
// the app sends bigger lists in groups of that size.

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const DEFAULT_PER_REQUEST = 8

const bad = (status, error) => ({ status, body: { error } })

export async function handleInvite(sb, me, body, site, { max = DEFAULT_PER_REQUEST } = {}) {
  const { batchId, names = {}, requestId, source = 'admin' } = body || {}
  // Bulk import of an intern list (CSV or pasted) is a super admin job, and is written to the audit log.
  const importing = source === 'import'
  if (importing && me.role !== 'super_admin') return bad(403, 'Only a super admin can import interns.')
  const emails = [...new Set((Array.isArray(body?.emails) ? body.emails : []).map(e => String(e).trim().toLowerCase()).filter(e => EMAIL.test(e)))]
  if (!UUID.test(String(batchId || ''))) return bad(400, 'Pick a batch first.')
  if (!emails.length) return bad(400, 'No valid email addresses.')
  if (emails.length > max) return bad(400, `Send at most ${max} addresses at a time.`)
  if (requestId && !UUID.test(String(requestId))) return bad(400, 'Bad sign-up request id.')

  const { data: batch } = await sb.from('batches').select('id, name, seats, status').eq('id', batchId).maybeSingle()
  if (!batch) return bad(404, 'That batch no longer exists.')
  if (batch.status === 'ended') return bad(400, `${batch.name} has ended. Reopen it, or add these learners to another batch.`)
  const { count } = await sb.from('enrolments').select('id', { count: 'exact', head: true }).eq('batch_id', batchId)
  let taken = count || 0

  const redirectTo = `${site}/`
  // A sign-in email for someone who already has an account. It carries a one-time code (and a link, if the email template has one).
  const sendCode = email => sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirectTo } })

  const results = []
  for (const email of emails) {
    const { data: existing } = await sb.from('enrolments').select('id, batch_id, user_id').eq('email', email).maybeSingle()
    if (existing && existing.batch_id !== batchId) {
      results.push({ email, status: 'skipped', message: 'Already in another batch. Move them from their learner page.' })
      continue
    }
    if (existing) {
      // Already in this batch: send a fresh sign-in email if they have not signed in yet.
      const { data: p } = existing.user_id ? await sb.from('profiles').select('last_active_at').eq('id', existing.user_id).maybeSingle() : { data: null }
      if (p?.last_active_at) { results.push({ email, status: 'skipped', message: 'Already in this batch and signed in before.' }); continue }
      const { error } = existing.user_id ? await sendCode(email) : await sb.auth.admin.inviteUserByEmail(email, { redirectTo })
      results.push(error ? { email, status: 'added_no_email', message: error.message } : { email, status: 'resent', message: 'Already in this batch; sent a new sign-in email.' })
      continue
    }
    if (taken >= batch.seats) { results.push({ email, status: 'skipped', message: `${batch.name} is full.` }); continue }

    const { error: insErr } = await sb.rpc('server_add_enrolment', { p_actor: me.id, p_batch: batchId, p_email: email, p_source: source === 'web' ? 'web' : 'admin' })
    if (insErr) { results.push({ email, status: 'skipped', message: insErr.message }); continue }
    taken++

    const name = typeof names[email] === 'string' ? names[email].slice(0, 120) : undefined
    const { error: invErr } = await sb.auth.admin.inviteUserByEmail(email, { redirectTo, data: name ? { full_name: name } : undefined })
    if (!invErr) { results.push({ email, status: 'invited' }); continue }
    if (invErr.code === 'email_exists' || /already (been )?registered/i.test(invErr.message)) {
      // They have an account already (for example an admin, or someone removed earlier). The database linked it; send a sign-in email.
      const { error } = await sendCode(email)
      results.push(error ? { email, status: 'added_no_email', message: error.message } : { email, status: 'existing', message: 'Had an account already; sent a sign-in email.' })
      continue
    }
    results.push({ email, status: 'added_no_email', message: invErr.message })
  }

  if (importing) {
    // A long list arrives in several requests; each is one audit entry, numbered "part n of m".
    const added = results.filter(r => r.status !== 'skipped').length
    const details = { batch_id: batchId, batch: batch.name, added, skipped: results.length - added }
    const part = Number(body.part), parts = Number(body.parts)
    if (Number.isInteger(part) && Number.isInteger(parts) && parts > 1 && part >= 1 && part <= parts) Object.assign(details, { part, parts })
    await sb.rpc('server_log', { p_actor: me.id, p_action: 'learners_imported', p_target: null, p_details: details })
  }

  if (requestId && results.some(r => r.status !== 'skipped')) {
    await sb.from('signup_requests').update({ status: 'added', batch_id: batchId }).eq('id', requestId)
  }
  return { status: 200, body: { results } }
}
