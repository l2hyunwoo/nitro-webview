// Gives the publish check every combination of the states below and compares its answer with
// rules written from the release policy, not from the code. No commit with a missing or failed
// check may be published, and a commit that passed must not be refused.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { gzipSync } from 'node:zlib'

import { iosJob, pinnedFiles, sha256, sign, steps } from './ci/evidence.mjs'
import { ignoredJobs, requireCi, requiredJobs } from './require-ci.mjs'

const work = mkdtempSync(join(tmpdir(), 'require-ci-states-'))
after(() => rmSync(work, { recursive: true }))
// These keys live only for the test. The release accepts only a hardware key type.
const [owner, stranger] = ['owner', 'stranger'].map((name) => {
  const path = join(work, name)
  // prettier-ignore
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', '', '-f', path])
  return { path, publicKey: readFileSync(`${path}.pub`, 'utf8') }
})

const minute = 60_000
const created = Date.parse('2026-01-01T00:00:00Z')
const now = created + 60 * minute
const at = (minutes) => new Date(created + minutes * minute).toISOString()
const repository = 'owner/repository'
const expected = {
  repository,
  commit: 'a'.repeat(40),
  tree: 'b'.repeat(40),
  version: '1.0.0',
  files: Object.fromEntries(pinnedFiles.map((file) => [file, sha256(file)])),
}

const ended = (conclusion) => ({
  status: 'completed',
  conclusion,
  runner_name: 'runner',
  steps: [{}],
  started_at: at(1),
})
const noRunner = { ...ended('cancelled'), runner_name: '', steps: [] }
const open = (status, change) => ({
  status,
  conclusion: null,
  runner_name: '',
  steps: [],
  ...change,
})
const jobStates = {
  'success': ended('success'),
  'failure': ended('failure'),
  'cancelled': ended('cancelled'),
  'skipped': ended('skipped'),
  'cancelled before start': noRunner,
  'no runner': noRunner,
  'queued 60 min': open('queued'),
  'queued 5 min': open('queued', { created_at: at(55) }),
  'running, got a runner after 1 min': open('in_progress', {
    runner_name: 'runner',
    started_at: at(1),
  }),
  'running, got a runner after 30 min': open('in_progress', {
    runner_name: 'runner',
    started_at: at(30),
  }),
}
const failed = ['failure', 'cancelled', 'skipped', 'cancelled before start']
const replaceable = [
  'no runner',
  'queued 60 min',
  'running, got a runner after 30 min',
]

const dimensions = {
  ios: [...Object.keys(jobStates), 'missing'],
  earlierIos: ['none', 'success', 'failure', 'no runner'],
  earlierIn: ['attempt', 'run'],
  // One of the other required jobs. The rest passed.
  other: ['success', ...failed, 'no runner', 'queued 60 min', 'missing'],
  gate: ['success', 'failure', 'queued 60 min'],
  run: ['in_progress', 'success', 'failure'],
  local: ['none', 'for latest', 'for earlier', 'by a stranger', 'failed'],
  recheck: [false, true],
}
function* combinations([[name, values], ...rest]) {
  for (const value of values) {
    if (!rest.length) yield { [name]: value }
    else
      for (const other of combinations(rest)) yield { [name]: value, ...other }
  }
}

const latestId = 7
const earlierId = 8
const job = (id, name, state) => ({
  id,
  name,
  created_at: at(0),
  ...jobStates[state],
})
const log = gzipSync('the log')
const signed = (jobId, key, exitCode = 0) => {
  const data = Buffer.from(
    JSON.stringify({
      format: 1,
      ...expected,
      job: iosJob,
      replaces: { runId: 1, jobId },
      startedAt: at(20),
      finishedAt: at(50),
      exitCode,
      cleanTree: true,
      steps: steps.map((name) => ({ name, exitCode, seconds: 1 })),
      logSha256: sha256(log),
    })
  )
  return { path: 'result.json', data, signature: sign(data, key.path), log }
}
const localResults = {
  'none': [],
  'for latest': [signed(latestId, owner)],
  'for earlier': [signed(earlierId, owner)],
  'by a stranger': [signed(latestId, stranger)],
  'failed': [signed(latestId, owner, 1)],
}

function api(state) {
  const latest = requiredJobs
    .filter((name) => name !== iosJob)
    .map((name, index) =>
      job(100 + index, name, index ? 'success' : state.other)
    )
    .concat(
      job(latestId, iosJob, state.ios),
      job(99, ignoredJobs[0], state.gate)
    )
    .filter(({ status }) => status)
  const earlier =
    state.earlierIos === 'none'
      ? []
      : [job(earlierId, iosJob, state.earlierIos)]
  const again = earlier.length > 0 && state.earlierIn === 'attempt'
  const run = {
    id: 2,
    run_number: 2,
    run_attempt: again ? 2 : 1,
    head_sha: expected.commit,
    event: 'push',
    head_branch: 'next',
    path: '.github/workflows/ci.yml',
    head_repository: { full_name: repository },
    status: state.run === 'in_progress' ? 'in_progress' : 'completed',
    conclusion: state.run === 'in_progress' ? null : state.run,
  }
  const runs = [run]
  if (earlier.length && !again)
    runs.push({ ...run, id: 1, run_number: 1, run_attempt: 1 })
  const noRunnerIds = new Set()
  if (state.ios === 'no runner') noRunnerIds.add(latestId)
  if (state.earlierIos === 'no runner') noRunnerIds.add(earlierId)
  if (state.other === 'no runner') noRunnerIds.add(100)
  return async (path) => {
    if (path.startsWith('actions/workflows/')) return { workflow_runs: runs }
    const [, id, attempt] = /runs\/(\d)\/attempts\/(\d)/.exec(path) ?? []
    if (id) {
      const jobs =
        Number(id) === 2 && Number(attempt) === run.run_attempt
          ? latest
          : earlier
      return { total_count: jobs.length, jobs }
    }
    const checked = Number(/check-runs\/(\d+)/.exec(path)[1])
    return noRunnerIds.has(checked)
      ? [{ message: 'The job was not acquired by Runner of type hosted' }]
      : []
  }
}

// The release policy.
function rules(state) {
  const { ios, earlierIos, other, local, recheck } = state
  const othersPassed = other === 'success'
  const replaced = { 'for latest': ios, 'for earlier': earlierIos }[local]
  const localCounts =
    replaceable.includes(replaced) &&
    !failed.includes(ios) &&
    !failed.includes(earlierIos)
  const mayPublish = recheck
    ? !failed.includes(ios) && !failed.includes(other)
    : othersPassed && (ios === 'success' || localCounts)
  const mustPublish =
    othersPassed &&
    ((ios === 'success' && state.run === 'success') ||
      (!recheck && localCounts && replaceable.includes(ios)))
  return { mayPublish, mustPublish }
}

test('the publish check follows the release policy in every state', async () => {
  let count = 0
  let passed = 0
  for (const state of combinations(Object.entries(dimensions))) {
    if (state.earlierIos === 'none' && state.earlierIn === 'run') continue
    const { state: answer, reason } = await requireCi(
      api(state),
      { repository, sha: expected.commit },
      {
        timeout: 0,
        now: () => now,
        log: () => {},
        recheck: state.recheck,
        local: state.recheck
          ? undefined
          : {
              expected,
              publicKey: owner.publicKey,
              keyType: 'ssh-ed25519',
              results: () => localResults[state.local],
            },
      }
    )
    const { mayPublish, mustPublish } = rules(state)
    const text = `${JSON.stringify(state)}: ${reason}`
    if (answer === 'pass') assert.ok(mayPublish, `published ${text}`)
    else assert.ok(!mustPublish, `refused ${text}`)
    count++
    if (answer === 'pass') passed++
  }
  // The rules mean nothing if every state gets the same answer.
  assert.ok(passed > 0 && passed < count)
  console.log(`${count} states, ${passed} published`)
})
