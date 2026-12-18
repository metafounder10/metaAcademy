// Vercel serverless function: POST /api/invite
// Adds learners to a batch by email and sends each a Supabase invite email.
// Runs on the server because sending invites needs the Supabase service role key,
// which must never reach the browser. Only signed-in admins and super admins may call it.
// The audit log records the admin as the person who added each learner.
//
// Body: { batchId, emails: [..], names?: { email: name }, requestId?, source?: 'admin' | 'web' | 'import' (super admin only) }
// Reply: { results: [{ email, status, message }] }
//   status: invited | existing (had an account; sign-in link sent) | resent (already in this batch; sign-in link sent)
//           | added_no_email (added, but the email failed) | skipped (not added; see message)
import { serverClient, NOT_SET_UP, bearer, requireRole, readBody, siteOf, ADMIN_ROLES } from '../lib/serverAuth.js'

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' })
  const sb = serverClient()
  if (!sb) return res.status(500).json({ error: NOT_SET_UP })

  // Who is calling? Must be a signed-in admin or super admin whose sign-in is on.
  const who = await requireRole(sb, bearer(req), ADMIN_ROLES, 'add learners')
  if (who.error) return res.status(who.status).json({ error: who.error })

  const body = readBody(req)
  const { batchId, names = {}, requestId, source = 'admin' } = body || {}
  // Bulk import of an intern list (CSV or pasted) is a super admin job, and is written to the audit log as one entry too.
  const importing = source === 'import'
  if (importing && who.me.role !== 'super_admin') return res.status(403).json({ error: 'Only a super admin can import interns.' })
  const emails = [...new Set((Array.isArray(body?.emails) ? body.emails : []).map(e => String(e).trim().toLowerCase()).filter(e => EMAIL.test(e)))]
  if (!UUID.test(String(batchId || ''))) return res.status(400).json({ error: 'Pick a batch first.' })
  if (!emails.length) return res.status(400).json({ error: 'No valid email addresses.' })
  if (emails.length > 200) return res.status(400).json({ error: 'Add at most 200 addresses at a time.' })
  if (requestId && !UUID.test(String(requestId))) return res.status(400).json({ error: 'Bad sign-up request id.' })

  const { data: batch } = await sb.from('batches').select('id, name, seats, status').eq('id', batchId).maybeSingle()
  if (!batch) return res.status(404).json({ error: 'That batch no longer exists.' })
  if (batch.status === 'ended') return res.status(400).json({ error: `${batch.name} has ended. Reopen it, or add these learners to another batch.` })
  const { count } = await sb.from('enrolments').select('id', { count: 'exact', head: true }).eq('batch_id', batchId)
  let taken = count || 0

  const redirectTo = `${siteOf(req)}/`
  const sendLink = email => sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirectTo } })

  const results = []
  for (const email of emails) {
    const { data: existing } = await sb.from('enrolments').select('id, batch_id, user_id').eq('email', email).maybeSingle()
    if (existing && existing.batch_id !== batchId) {
      results.push({ email, status: 'skipped', message: 'Already in another batch. Move them from their learner page.' })
      continue
    }
    if (existing) {
      // Already in this batch: send a fresh sign-in link if they have not signed in yet.
      const { data: p } = existing.user_id ? await sb.from('profiles').select('last_active_at').eq('id', existing.user_id).maybeSingle() : { data: null }
      if (p?.last_active_at) { results.push({ email, status: 'skipped', message: 'Already in this batch and signed in before.' }); continue }
      const { error } = existing.user_id ? await sendLink(email) : await sb.auth.admin.inviteUserByEmail(email, { redirectTo })
      results.push(error ? { email, status: 'added_no_email', message: error.message } : { email, status: 'resent', message: 'Already in this batch; sent a new sign-in email.' })
      continue
    }
    if (taken >= batch.seats) { results.push({ email, status: 'skipped', message: `${batch.name} is full.` }); continue }

    const { error: insErr } = await sb.rpc('server_add_enrolment', { p_actor: who.me.id, p_batch: batchId, p_email: email, p_source: source === 'web' ? 'web' : 'admin' })
    if (insErr) { results.push({ email, status: 'skipped', message: insErr.message }); continue }
    taken++

    const name = typeof names[email] === 'string' ? names[email].slice(0, 120) : undefined
    const { error: invErr } = await sb.auth.admin.inviteUserByEmail(email, { redirectTo, data: name ? { full_name: name } : undefined })
    if (!invErr) { results.push({ email, status: 'invited' }); continue }
    if (invErr.code === 'email_exists' || /already (been )?registered/i.test(invErr.message)) {
      // They have an account already (for example an admin, or someone removed earlier). The database linked it; send a sign-in link.
      const { error } = await sendLink(email)
      results.push(error ? { email, status: 'added_no_email', message: error.message } : { email, status: 'existing', message: 'Had an account already; sent a sign-in email.' })
      continue
    }
    results.push({ email, status: 'added_no_email', message: invErr.message })
  }

  if (importing) {
    const added = results.filter(r => r.status !== 'skipped').length
    await sb.rpc('server_log', { p_actor: who.me.id, p_action: 'learners_imported', p_target: null,
      p_details: { batch_id: batchId, batch: batch.name, added, skipped: results.length - added } })
  }

  if (requestId && results.some(r => r.status !== 'skipped')) {
    await sb.from('signup_requests').update({ status: 'added', batch_id: batchId }).eq('id', requestId)
  }
  return res.status(200).json({ results })
}
