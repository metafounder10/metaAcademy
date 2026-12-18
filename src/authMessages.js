// Sign-in by emailed code: what a code looks like, and Supabase's messages in plain words. Used by SignIn.jsx.
export const CODE = /^\d{6,10}$/
export const RESEND_AFTER = 60 // seconds; Supabase refuses a new code sooner than this

// Supabase's messages, in plain words for the person signing in.
export function friendlyAuthError(message = '', stage = 'send') {
  const m = String(message)
  if (/banned/i.test(m)) return 'Your sign-in is switched off. Please contact the metaAcademy team.'
  if (/signups? not allowed|user not found|not found|otp_disabled/i.test(m)) return 'We could not find an account for that email. Ask the metaAcademy team to add you.'
  if (stage === 'verify' && /expired|invalid/i.test(m)) return 'That code is wrong or has expired. Check the newest email, or send a new code.'
  if (stage === 'send' && /invalid|validate email/i.test(m)) return 'That email address does not look right.'
  if (/email rate limit/i.test(m)) return 'Too many sign-in emails went out in the last hour. Please try again later.'
  if (/security purposes|only request this after/i.test(m)) return 'Please wait a minute before asking for another code.'
  return m || 'Something went wrong. Please try again.'
}

