// Vercel serverless function: GET or POST /api/scan-repos
// Checks each learner's GitHub project repo for the milestones that have opened for them,
// and saves what it finds. Reads GitHub only; never changes a learner's repo.
//
// Who may call it:
//   - Vercel Cron, once a day (see "crons" in vercel.json). Vercel sends "Authorization: Bearer <CRON_SECRET>".
//   - A signed-in admin, from the "Check repos now" buttons. Body: { enrolmentId?, batchId? } to check just one learner or batch.
//
// Server settings it needs: SUPABASE_SERVICE_ROLE_KEY, the Supabase URL, GITHUB_TOKEN (read-only), CRON_SECRET.
import { createClient } from '@supabase/supabase-js'
import { makeGitHub, runScan } from '../lib/repoScan.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'Use GET or POST' })
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) return res.status(500).json({ error: 'The server is missing SUPABASE_SERVICE_ROLE_KEY or the Supabase URL. See the README setup steps.' })
  const sb = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

  // Cron or admin?
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  const cronSecret = process.env.CRON_SECRET
  const isCron = !!(cronSecret && token && token === cronSecret)
  if (!isCron) {
    if (!token) return res.status(401).json({ error: 'Please sign in again.' })
    const { data: who, error } = await sb.auth.getUser(token)
    if (error || !who?.user) return res.status(401).json({ error: 'Please sign in again.' })
    const { data: me } = await sb.from('profiles').select('role').eq('id', who.user.id).maybeSingle()
    if (me?.role !== 'admin') return res.status(403).json({ error: 'Only admins can check repos.' })
  }

  let body = req.body
  if (typeof body === 'string') { try { body = JSON.parse(body) } catch { body = {} } }
  const enrolmentId = !isCron && UUID.test(String(body?.enrolmentId || '')) ? body.enrolmentId : null
  const batchId = !isCron && UUID.test(String(body?.batchId || '')) ? body.batchId : null

  const { data: targets, error: tErr } = await sb.rpc('repo_scan_targets', { p_enrolment: enrolmentId, p_batch: batchId })
  if (tErr) return res.status(500).json({ error: 'Could not load learners to check: ' + tErr.message })

  const gh = makeGitHub({ token: process.env.GITHUB_TOKEN })
  const summary = await runScan({
    targets,
    gh,
    record: async r => { const { error } = await sb.rpc('record_repo_scan', { p: r }); if (error) throw new Error(error.message) },
  })
  if (!process.env.GITHUB_TOKEN) summary.note = 'No GITHUB_TOKEN is set, so GitHub allows only about 60 requests an hour. Add a token (see README).'
  return res.status(200).json(summary)
}
