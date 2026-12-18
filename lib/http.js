// Turns a { status, body } result into a Cloudflare Pages Functions response.
// public/_headers covers the screens; Cloudflare doesn't apply it to Functions, so the same headers are set here.
export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
}

export const json = (status, body, extra = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SECURITY_HEADERS, ...extra },
})

// One Pages Function per address. `methods` lists the HTTP methods it takes; `run(context)` returns { status, body }.
// Any unexpected error becomes a plain 500 instead of Cloudflare's error page.
export const endpoint = (methods, run) => async context => {
  const { request } = context
  if (!methods.includes(request.method)) return json(405, { error: `Use ${methods.join(' or ')}` }, { allow: methods.join(', ') })
  try {
    const { status, body } = await run(context)
    return json(status, body)
  } catch (e) {
    return json(500, { error: `Something went wrong on the server: ${e?.message || e}` })
  }
}
