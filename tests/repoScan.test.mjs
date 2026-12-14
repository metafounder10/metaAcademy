// Run: npm test   (no network: GitHub is faked)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathMatches, evaluate, scanRepo, runScan, makeGitHub } from '../lib/repoScan.js'

const PATHS = ['README.md', 'docs/plan.md', 'data/clients.csv', 'src/app/main.py', 'pipeline/load.py']

test('path patterns', () => {
  assert.ok(pathMatches('README.md', PATHS))
  assert.ok(pathMatches('./docs/plan.md', PATHS))
  assert.ok(pathMatches('data/*.csv', PATHS))
  assert.ok(!pathMatches('*.csv', PATHS))            // * stays in one folder
  assert.ok(pathMatches('**/*.csv', PATHS))
  assert.ok(pathMatches('src/**/*.py', PATHS))
  assert.ok(pathMatches('src/', PATHS))
  assert.ok(!pathMatches('tests/', PATHS))
  assert.ok(!pathMatches('docs/plan.md.bak', PATHS))
  assert.ok(!pathMatches('README.m?', PATHS))        // no ? wildcard: treated as text
})

test('evaluate says what is missing', () => {
  const facts = { paths: PATHS, commits: 4, pulls: 0 }
  assert.deepEqual(evaluate({ files: ['README.md'], min_commits: 1 }, facts), { done: true, detail: null })
  assert.deepEqual(evaluate({ files: ['db/schema.sql', 'docs/plan.md'], min_commits: 8, min_pull_requests: 1 }, facts),
    { done: false, detail: 'Missing db/schema.sql; 4 of 8 commits; 0 of 1 pull requests' })
})

// A fake GitHub with three repos.
const REPOS = {
  'asha/hub': { branch: 'main', commits: 7, pulls: 2, files: PATHS, last: { sha: 'abc123', msg: 'Add pipeline\n\nlong body', at: '2026-12-14T09:30:00Z' } },
  'ravi/empty': { branch: 'main', empty: true, pulls: 0 },
  'big/repo': { branch: 'trunk', commits: 1, pulls: 0, files: ['README.md'], truncated: true, last: { sha: 'f00', msg: 'init', at: '2026-12-01T00:00:00Z' } },
}
let calls = []
function fakeFetch(url) {
  const u = new URL(url); calls.push(u.pathname + u.search)
  const m = /^\/repos\/([^/]+\/[^/]+)(\/.*)?$/.exec(u.pathname)
  const r = m && REPOS[decodeURIComponent(m[1])]
  const send = (status, json, link = '') => Promise.resolve({ status, json: async () => json, headers: { get: h => (h === 'link' ? link : h === 'x-ratelimit-remaining' ? '4999' : null) } })
  if (!r) return send(404, { message: 'Not Found' })
  const rest = m[2] || ''
  const last = n => `<https://api.github.com${u.pathname}?per_page=1&page=${n}>; rel="last"`
  if (!rest) return send(200, { default_branch: r.branch })
  if (rest === '/commits') return r.empty ? send(409, { message: 'Git Repository is empty.' })
    : send(200, [{ sha: r.last.sha, commit: { message: r.last.msg, committer: { date: r.last.at } } }], r.commits > 1 ? last(r.commits) : '')
  if (rest.startsWith('/git/trees/')) return send(200, { tree: r.files.map(path => ({ path, type: 'blob' })).concat([{ path: 'src', type: 'tree' }]), truncated: !!r.truncated })
  if (rest === '/pulls') return send(200, r.pulls ? [{}] : [], r.pulls > 1 ? last(r.pulls) : '')
  return send(404, {})
}
const gh = makeGitHub({ token: 'test', fetchImpl: fakeFetch })
const M = (topic_id, check) => ({ topic_id, check })

test('scans a repo with work in it', async () => {
  calls = []
  const r = await scanRepo({ enrolment_id: 'e1', repo: 'asha/hub', milestones: [M('u8', { files: ['README.md'], min_commits: 1 }), M('u9', { min_pull_requests: 1 }), M('u11', { files: ['db/schema.sql'] })] }, gh)
  assert.equal(r.ok, true)
  assert.equal(r.commit_count, 7)
  assert.equal(r.last_commit_message, 'Add pipeline')
  assert.equal(r.last_commit_sha, 'abc123')
  assert.deepEqual(r.milestones.map(m => [m.topic_id, m.done]), [['u8', true], ['u9', true], ['u11', false]])
  assert.equal(r.milestones[2].detail, 'Missing db/schema.sql')
  assert.ok(calls.every(c => !/POST|PUT|DELETE/.test(c)))
})

test('empty repo, missing repo, truncated tree, no milestones due', async () => {
  const e = await scanRepo({ enrolment_id: 'e2', repo: 'ravi/empty', milestones: [M('u8', { files: ['README.md'], min_commits: 1 })] }, gh)
  assert.equal(e.ok, true); assert.equal(e.commit_count, 0); assert.equal(e.milestones[0].done, false)
  assert.equal(e.milestones[0].detail, 'Missing README.md; 0 of 1 commits')
  const x = await scanRepo({ enrolment_id: 'e3', repo: 'nobody/here', milestones: [] }, gh)
  assert.equal(x.ok, false); assert.match(x.error, /not found/i)
  const b = await scanRepo({ enrolment_id: 'e4', repo: 'big/repo', milestones: [M('u10', { files: ['docs/plan.md'] })] }, gh)
  assert.match(b.milestones[0].detail, /too large/)
  calls = []
  const n = await scanRepo({ enrolment_id: 'e5', repo: 'asha/hub', milestones: [] }, gh)
  assert.equal(n.ok, true); assert.equal(calls.length, 2) // repo + last commit only
})

test('runScan saves each result and stops on rate limit', async () => {
  const saved = []
  const s = await runScan({ gh, targets: [{ enrolment_id: 'a', repo: 'asha/hub', milestones: [M('u8', { files: ['README.md'] })] }, { enrolment_id: 'b', repo: 'nobody/here', milestones: [] }], record: async r => saved.push(r) })
  assert.deepEqual([s.checked, s.failed, s.milestonesFound, s.stoppedEarly], [2, 1, 1, null])
  assert.equal(saved.length, 2)
  const limited = makeGitHub({ fetchImpl: () => Promise.resolve({ status: 403, json: async () => ({ message: 'API rate limit exceeded' }), headers: { get: h => (h === 'x-ratelimit-remaining' ? '0' : null) } }) })
  const s2 = await runScan({ gh: limited, targets: [{ enrolment_id: 'a', repo: 'asha/hub', milestones: [] }, { enrolment_id: 'b', repo: 'asha/hub', milestones: [] }], record: async () => {}, concurrency: 1 })
  assert.equal(s2.checked, 0); assert.match(s2.stoppedEarly, /rate limit/)
})
