// Splitting big jobs into small server requests (the live app only; no Supabase here, so tests can load it).
import { addUp } from '../lib/scan.js'

// The server takes a few addresses per request (Cloudflare's free plan limits how much one request can do),
// so longer lists go in groups. See lib/invite.js.
export const EMAILS_PER_REQUEST = 8
export const groupsOf = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n))

// The repo check runs a few repos per request and says where to carry on (`next`). See lib/scan.js.
export async function scanInParts(call, opts = {}, maxCalls = 200) {
  const parts = []
  let after = null
  for (let i = 0; i < maxCalls; i++) {
    const out = await call(after ? { ...opts, after } : opts)
    parts.push(out)
    after = out.next
    if (!after) break
  }
  return addUp(parts)
}
