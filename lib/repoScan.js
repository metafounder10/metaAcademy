// GitHub milestone checks: reads each learner's project repo and decides which milestones are met.
// Used by lib/scan.js (functions/api/scan-repos.js): the nightly Worker and the admin's "Check repos now" button.
// Only reads from GitHub; never writes to a learner's repo.

const API = 'https://api.github.com'
const REPO = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/

// A small GitHub client. `fetchImpl` is swappable so tests can run without the network.
export function makeGitHub({ token, fetchImpl = fetch, base = API } = {}) {
  return async path => {
    const res = await fetchImpl(base + path, {
      headers: {
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': 'metaAcademy-repo-check',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    })
    let json = null
    try { json = await res.json() } catch { /* empty body */ }
    return { status: res.status, json, link: res.headers.get('link') || '', remaining: res.headers.get('x-ratelimit-remaining') }
  }
}

export class RateLimited extends Error {}

// "Page N of per_page=1" in the Link header is the total count.
const countFrom = r => {
  const m = /[?&]page=(\d+)>;\s*rel="last"/.exec(r.link)
  return m ? Number(m[1]) : Array.isArray(r.json) ? r.json.length : 0
}

const enc = s => s.split('/').map(encodeURIComponent).join('/')

function check(r, what) {
  if (r.status === 403 && (r.remaining === '0' || /rate limit/i.test(r.json?.message || ''))) throw new RateLimited('GitHub rate limit reached')
  if (r.status === 429) throw new RateLimited('GitHub rate limit reached')
  if (r.status === 404) throw new Error('Repo not found. Check the name, or make the repo public (or give the checker access).')
  if (r.status === 401) throw new Error('GitHub refused the token. Check GITHUB_TOKEN in the server settings.')
  if (r.status >= 400) throw new Error(`${what}: GitHub said ${r.status}${r.json?.message ? ` (${r.json.message})` : ''}`)
}

// Glob for repo paths: "*" stays inside one folder, "**" crosses folders, a trailing "/" means a non-empty folder.
export function pathMatches(pattern, paths) {
  const p = String(pattern).trim().replace(/^\.?\/+/, '')
  if (!p) return false
  if (p.endsWith('/')) return paths.some(x => x.startsWith(p))
  if (!p.includes('*')) return paths.includes(p)
  const rx = new RegExp('^' + p.split(/(\*\*\/?|\*)/).map(part =>
    part === '**/' ? '(?:.*/)?' : part === '**' ? '.*' : part === '*' ? '[^/]*' : part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('') + '$')
  return paths.some(x => rx.test(x))
}

// Is one milestone met, given what the repo holds? Returns { done, detail } where detail says what is missing.
export function evaluate(spec = {}, facts) {
  const missing = []
  for (const f of Array.isArray(spec.files) ? spec.files : []) if (!pathMatches(f, facts.paths)) missing.push(f)
  const needC = Number(spec.min_commits) || 0, needP = Number(spec.min_pull_requests) || 0
  const parts = []
  if (missing.length) parts.push(`Missing ${missing.join(', ')}`)
  if (facts.commits < needC) parts.push(`${facts.commits} of ${needC} commits`)
  if (needP && (facts.pulls ?? 0) < needP) parts.push(`${facts.pulls ?? 0} of ${needP} pull requests`)
  if (facts.truncated && missing.length) parts.push('repo too large to list every file')
  return { done: parts.length === 0, detail: parts.length ? parts.join('; ') : null }
}

// Read one repo and check its pending milestones.
// target: { enrolment_id, repo, milestones: [{ topic_id, check }] }
export async function scanRepo(target, gh) {
  const { repo } = target
  const out = { enrolment_id: target.enrolment_id, repo, ok: false, milestones: [] }
  try {
    if (!REPO.test(repo || '')) throw new Error('Not a valid owner/name repo')
    const info = await gh(`/repos/${enc(repo)}`); check(info, 'Reading the repo')
    const branch = info.json.default_branch
    out.default_branch = branch

    const commits = await gh(`/repos/${enc(repo)}/commits?sha=${encodeURIComponent(branch)}&per_page=1`)
    let empty = false
    if (commits.status === 409) empty = true // a repo with no commits yet
    else check(commits, 'Reading commits')
    const head = empty ? null : commits.json?.[0]
    out.commit_count = empty ? 0 : countFrom(commits)
    out.last_commit_at = head?.commit?.committer?.date || head?.commit?.author?.date || null
    out.last_commit_sha = head?.sha || null
    out.last_commit_message = head ? String(head.commit?.message || '').split('\n')[0] : null

    const specs = target.milestones || []
    let paths = [], truncated = false, pulls = null
    if (!empty && specs.some(m => (m.check?.files || []).length)) {
      const tree = await gh(`/repos/${enc(repo)}/git/trees/${encodeURIComponent(branch)}?recursive=1`)
      check(tree, 'Listing files')
      paths = (tree.json.tree || []).filter(x => x.type === 'blob').map(x => x.path)
      truncated = !!tree.json.truncated
    }
    if (specs.some(m => Number(m.check?.min_pull_requests) > 0)) {
      const pr = await gh(`/repos/${enc(repo)}/pulls?state=all&per_page=1`)
      check(pr, 'Reading pull requests')
      pulls = countFrom(pr)
    }
    const facts = { paths, commits: out.commit_count, pulls, truncated }
    out.milestones = specs.map(m => ({ topic_id: m.topic_id, ...evaluate(m.check || {}, facts) }))
    out.ok = true
  } catch (e) {
    if (e instanceof RateLimited) throw e
    out.error = e.message || String(e)
  }
  return out
}

// Check every target, a few at a time, and save each result as it comes in.
// Stops early (and says so) if GitHub's rate limit runs out.
export async function runScan({ targets, gh, record, concurrency = 6 }) {
  const summary = { repos: targets.length, checked: 0, failed: 0, milestonesFound: 0, stoppedEarly: null }
  let i = 0
  const worker = async () => {
    while (i < targets.length && !summary.stoppedEarly) {
      const t = targets[i++]
      let r
      try { r = await scanRepo(t, gh) } catch (e) { summary.stoppedEarly = e.message; return }
      try { await record(r) } catch (e) { summary.saveError = e.message || String(e) }
      summary.checked++
      if (!r.ok) summary.failed++
      summary.milestonesFound += r.milestones.filter(m => m.done).length
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, targets.length) }, worker))
  return summary
}
