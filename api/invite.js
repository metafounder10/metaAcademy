// Vercel serverless function: POST /api/invite
// Adds learners to a batch by email and sends each a Supabase invite email.
// Runs on the server because sending invites needs the Supabase service role key,
// which must never reach the browser. Only signed-in admins may call it.
//
// Body: { batchId, emails: [..], names?: { email: name }, requestId?, source?: 'admin' | 'web' }
// Reply: { results: [{ email, status, message }] }
//   status: invited | existing (had an account; sign-in link sent) | resent (already in this batch; sign-in link sent)
//           | added_no_email (added, but the email failed) | skipped (not added; see message)
import { createClient } from '@supabase/supabase-js'

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' })
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) return res.status(500).json({ error: 'The server is missing SUPABASE_SERVICE_ROLE_KEY or the Supabase URL. See the README setup steps.' })

  const sb = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

  // Who is calling? Must be a signed-in admin.
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  if (!token) return res.status(401).json({ error: 'Please sign in again.' })
  const { data: who, error: whoErr } = await sb.auth.getUser(token)
  if (whoErr || !who?.user) return res.status(401).json({ error: 'Please sign in again.' })
  const { data: me } = await sb.from('profiles').select('role').eq('id', who.user.id).maybeSingle()
  if (me?.role !== 'admin') return res.status(403).json({ error: 'Only admins can add learners.' })

  let body = req.body
  if (typeof body === 'string') { try { body = JSON.parse(body) } catch { body = {} } }
  const { batchId, names = {}, requestId, source = 'admin' } = body || {}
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

  const site = (process.env.SITE_URL || `https://${req.headers['x-forwarded-host'] || req.headers.host}`).replace(/\/$/, '')
  const redirectTo = `${site}/`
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

    const { error: insErr } = await sb.from('enrolments').insert({ batch_id: batchId, email, source: source === 'web' ? 'web' : 'admin' })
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

  if (requestId && results.some(r => r.status !== 'skipped')) {
    await sb.from('signup_requests').update({ status: 'added', batch_id: batchId }).eq('id', requestId)
  }
  return res.status(200).json({ results })
}
