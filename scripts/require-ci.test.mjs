import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from 'yaml'

import {
  githubApi,
  judge,
  requireCi,
  requiredJobs,
  ignoredJobs,
  selectRuns,
} from './require-ci.mjs'

// GitHub API responses of real CI runs on next, reduced to the fields the script reads.
// Each job keeps only its first step.
const recorded = JSON.parse(
  readFileSync(new URL('./fixtures/ci-runs.json', import.meta.url), 'utf8')
)
const repository = 'l2hyunwoo/nitro-webview'
const ios = 'iOS (Swift tests, example and NitroUI compile)'
const sha = recorded.success.run.head_sha

// The recorded iOS job was cancelled by a person. The message comes from another recorded job.
const unacquired = structuredClone(recorded.cancelledByUser)
for (const id of Object.keys(unacquired.messages))
  unacquired.messages[id] = recorded.unacquiredMessages

// Serves one recorded state per poll, and the last one from then on.
function fakeApi(...states) {
  let polls = 0
  let state
  return async (path) => {
    if (path.startsWith('actions/workflows/ci.yml/runs?')) {
      state = states[Math.min(polls++, states.length - 1)]
      if (state instanceof Error) throw state
      return { workflow_runs: state.runs ?? [state.run] }
    }
    const jobs = /^actions\/runs\/(\d+)\/attempts\/(\d+)\/jobs\?/.exec(path)
    if (jobs) {
      assert.equal(Number(jobs[1]), state.run.id)
      assert.equal(Number(jobs[2]), state.run.run_attempt)
      return { total_count: state.jobs.length, jobs: state.jobs }
    }
    const annotations = /^check-runs\/(\d+)\/annotations$/.exec(path)
    assert.ok(annotations, path)
    return state.messages[annotations[1]].map((message) => ({ message }))
  }
}

async function run(states, commit = states.at(-1).run?.head_sha ?? sha) {
  let clock = 0
  const result = await requireCi(
    fakeApi(...states),
    { repository, sha: commit },
    {
      now: () => clock,
      sleep: async (ms) => {
        clock += ms
      },
      log: () => {},
    }
  )
  return { ...result, minutes: clock / 60_000 }
}

test('passes when every job of the commit passed', async () => {
  const result = await run([recorded.success])
  assert.equal(result.state, 'pass')
  assert.equal(result.minutes, 0)
  assert.equal(result.url, recorded.success.run.html_url)
})

test('refuses a failed job, also while other jobs still run', async () => {
  const result = await run([recorded.failure])
  assert.equal(result.state, 'fail')
  assert.match(result.reason, /Android assembleDebug\): failure/)

  const early = structuredClone(recorded.inProgress)
  Object.assign(
    early.jobs.find((job) => job.status !== 'completed'),
    { status: 'completed', conclusion: 'failure' }
  )
  assert.equal((await run([early])).state, 'fail')
  assert.equal((await run([early])).minutes, 0)
})

test('refuses a job that a person cancelled before it started', async () => {
  const result = await run([recorded.cancelledByUser])
  assert.equal(result.state, 'fail')
  assert.equal(result.reason, `${ios}: cancelled`)
})

test('refuses a run that a newer push replaced', async () => {
  const result = await run([recorded.superseded])
  assert.equal(result.state, 'fail')
  assert.equal(result.reason, 'CI: cancelled')
})

test('waits for the rerun of a job that no runner picked up', async () => {
  const result = await run([unacquired, unacquired, recorded.rerun])
  assert.equal(result.state, 'pass')
  assert.equal(result.minutes, 2)

  const never = await run([unacquired])
  assert.equal(never.state, 'fail')
  assert.match(never.reason, /^Timed out\. .*no runner picked up the job/)
})

test('a failure next to an unacquired job is still a failure', () => {
  const { run: ci, jobs, messages } = structuredClone(unacquired)
  jobs.find((job) => job.name === requiredJobs[1]).conclusion = 'failure'
  assert.equal(judge(ci, jobs, messages).state, 'fail')
})

test('waits for a run in progress and stops after 90 minutes', async () => {
  const later = await run(
    [recorded.inProgress, recorded.success],
    recorded.inProgress.run.head_sha
  )
  // The passing run belongs to another commit, so it must not end the wait.
  assert.equal(later.state, 'fail')
  assert.equal(later.minutes, 90)

  const result = await run([recorded.inProgress])
  assert.equal(result.state, 'fail')
  assert.equal(result.minutes, 90)
  assert.match(result.reason, /^Timed out\. .*iOS .*: in_progress/)
})

test('waits for a run that does not exist yet', async () => {
  const result = await run([{ runs: [] }, recorded.success])
  assert.equal(result.state, 'pass')
  assert.equal(result.minutes, 1)
  const none = await run([{ runs: [] }])
  assert.equal(none.state, 'fail')
  assert.match(none.reason, /^Timed out\. CI has not started/)
})

test('uses only a push of this commit to next in this repository', () => {
  const good = recorded.success.run
  const target = { repository, sha }
  assert.equal(selectRuns([good], target)[0], good)
  for (const change of [
    { head_sha: recorded.failure.run.head_sha },
    { event: 'pull_request' },
    { event: 'workflow_dispatch' },
    { head_branch: 'main' },
    { path: '.github/workflows/documentation.yml' },
    { head_repository: { full_name: 'someone/nitro-webview' } },
  ])
    assert.equal(selectRuns([{ ...good, ...change }], target).length, 0)
  const newer = { ...good, run_number: good.run_number + 1 }
  assert.equal(selectRuns([good, newer], target)[0], newer)
})

test('a rerun replaces the result of the previous attempt', async () => {
  const failed = structuredClone(recorded.rerun)
  failed.jobs[0].conclusion = 'failure'
  assert.equal((await run([failed])).state, 'fail')
  const rerun = structuredClone(recorded.rerun)
  rerun.run.run_attempt = 3
  rerun.run.status = 'in_progress'
  rerun.run.conclusion = null
  rerun.jobs = []
  const done = structuredClone(recorded.rerun)
  done.run.run_attempt = 3
  const result = await run([rerun, done])
  assert.equal(result.state, 'pass')
  assert.equal(result.minutes, 1)
})

test('refuses a skipped or missing job in a successful run', () => {
  const { run: ci, jobs } = recorded.success
  const skipped = jobs.map((job) =>
    job.name === ios ? { ...job, conclusion: 'skipped' } : job
  )
  assert.equal(judge(ci, skipped).state, 'fail')
  const missing = judge(
    ci,
    jobs.filter((job) => job.name !== ios)
  )
  assert.equal(missing.reason, `Not in the CI run: ${ios}`)
})

test('retries a temporary API error and stops on a permanent one', async () => {
  const respond = (status, headers) =>
    githubApi(
      repository,
      'token',
      async () => new Response('{}', { status, headers })
    )
  const error = (api) => api('path').then(assert.fail, (reason) => reason)
  assert.equal((await error(respond(502))).retry, true)
  assert.equal((await error(respond(429))).retry, true)
  const limited = respond(403, { 'x-ratelimit-remaining': '0' })
  assert.equal((await error(limited)).retry, true)
  assert.equal((await error(respond(403))).retry, false)
  assert.equal((await error(respond(404))).retry, false)

  const temporary = await error(respond(502))
  assert.equal((await run([temporary, recorded.success])).state, 'pass')
  const permanent = await error(respond(404))
  await assert.rejects(run([permanent, recorded.success]), /HTTP 404/)
})

test('the required jobs are all jobs of ci.yml', () => {
  const ci = parse(
    readFileSync(
      new URL('../.github/workflows/ci.yml', import.meta.url),
      'utf8'
    )
  )
  const names = Object.entries(ci.jobs)
    .filter(([, job]) => !ignoredJobs.includes(job.name))
    .flatMap(([, job]) =>
      (job.strategy?.matrix.include ?? [{}]).map((row) =>
        job.name.replace(/\$\{\{ matrix\.(\w+) \}\}/g, (_, key) => row[key])
      )
    )
  assert.deepEqual(names.sort(), [...requiredJobs].sort())
  assert.deepEqual(
    [ci.jobs['ci-gate'].name, ci.jobs['report-late-failure'].name],
    ignoredJobs
  )
})
