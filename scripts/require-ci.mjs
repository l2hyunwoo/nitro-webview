// Waits until CI passes for the commit being published. The publish job needs this.
// Usage: GH_TOKEN=... GITHUB_REPOSITORY=... GITHUB_SHA=... node scripts/require-ci.mjs
//
// Only the latest attempt of the newest CI run for a push of this exact commit to next counts.
// The script exits 1 when a job failed or was cancelled, or when CI does not finish in time.
import { appendFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

const branch = 'next'
const workflow = '.github/workflows/ci.yml'
// It only repeats the results of the other jobs.
const gateJob = 'CI gate'
// Every other job of ci.yml. A push runs all of them, so a missing or skipped job is an error.
export const requiredJobs = [
  'Detect changed paths',
  'Validate (lint, typecheck, TS tests)',
  'Public API matches main',
  'Packed consumer (react-native, lower)',
  'Packed consumer (react-native, latest 0.88)',
  'Packed consumer (react-native, upper)',
  'Packed consumer (nitro-ui, lower)',
  'Packed consumer (nitro-ui, upper)',
  'Android unit tests (Robolectric)',
  'Example app compile (Android assembleDebug)',
  'iOS (Swift tests, example and NitroUI compile)',
  'NitroUI example compile (Android)',
]
// rerun-unacquired-jobs.yml on the default branch reruns attempts 1 and 2.
const lastAttempt = 3

const pass = (reason) => ({ state: 'pass', reason })
const wait = (reason) => ({ state: 'wait', reason })
const fail = (reason) => ({ state: 'fail', reason })

export function selectRun(runs, { repository, sha }) {
  return runs
    .filter(
      (run) =>
        run.head_sha === sha &&
        run.event === 'push' &&
        run.head_branch === branch &&
        run.path.split('@')[0] === workflow &&
        run.head_repository?.full_name === repository
    )
    .sort((a, b) => b.run_number - a.run_number)[0]
}

// A person can also cancel a job before it starts, so this alone does not mean "no runner".
const neverStarted = (job) =>
  job.conclusion === 'cancelled' && !job.runner_name && job.steps.length === 0

export function judge(run, jobs, messages = {}) {
  if (!run) return wait('CI has not started for this commit')

  const unacquired = []
  for (const job of jobs) {
    if (job.name === gateJob || job.status !== 'completed') continue
    if (job.conclusion === 'success') continue
    if (
      neverStarted(job) &&
      messages[job.id]?.some((text) => text.includes('not acquired by Runner'))
    )
      unacquired.push(job.name)
    else return fail(`${job.name}: ${job.conclusion}`)
  }
  if (unacquired.length > 0) {
    const reason = `${unacquired.join(', ')}: no runner picked up the job`
    return run.run_attempt < lastAttempt
      ? wait(`${reason}, waiting for a rerun`)
      : fail(reason)
  }
  if (run.status !== 'completed') {
    const open = jobs.filter((job) => job.status !== 'completed')
    return wait(
      open.map((job) => `${job.name}: ${job.status}`).join(', ') ||
        `CI is ${run.status}`
    )
  }
  if (run.conclusion !== 'success') return fail(`CI: ${run.conclusion}`)
  const missing = requiredJobs.filter(
    (name) => !jobs.some((job) => job.name === name)
  )
  if (missing.length > 0)
    return fail(`Not in the CI run: ${missing.join(', ')}`)
  return pass('Every CI job passed')
}

async function check(api, target) {
  const { workflow_runs: runs } = await api(
    `actions/workflows/ci.yml/runs?head_sha=${target.sha}&event=push&branch=${branch}&per_page=100`
  )
  const run = selectRun(runs, target)
  if (!run) return judge()
  // Name the attempt: during a rerun the default list can still hold jobs of the previous one.
  const jobs = []
  for (let page = 1; ; page++) {
    const response = await api(
      `actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100&page=${page}`
    )
    jobs.push(...response.jobs)
    if (response.jobs.length === 0 || jobs.length >= response.total_count) break
  }
  const messages = {}
  for (const job of jobs.filter(neverStarted)) {
    const annotations = await api(`check-runs/${job.id}/annotations`)
    messages[job.id] = annotations.map((annotation) => annotation.message)
  }
  return { ...judge(run, jobs, messages), url: run.html_url }
}

export async function requireCi(
  api,
  target,
  {
    timeout = 90 * 60_000,
    interval = 60_000,
    now = Date.now,
    sleep = delay,
    log = console.log,
  } = {}
) {
  const deadline = now() + timeout
  let last
  for (;;) {
    let result
    try {
      result = await check(api, target)
    } catch (error) {
      if (!error.retry) throw error
      result = wait(error.message)
    }
    if (result.reason !== last) log(`${result.state}: ${result.reason}`)
    last = result.reason
    if (result.state !== 'wait') return result
    if (now() + interval > deadline)
      return { ...result, ...fail(`Timed out. ${result.reason}`) }
    await sleep(interval)
  }
}

export function githubApi(repository, token, request = fetch) {
  return async (path) => {
    let response
    try {
      response = await request(
        `https://api.github.com/repos/${repository}/${path}`,
        {
          headers: {
            'Accept': 'application/vnd.github+json',
            'Authorization': `Bearer ${token}`,
            'X-GitHub-Api-Version': '2022-11-28',
          },
          signal: AbortSignal.timeout(30_000),
        }
      )
      if (response.ok) return await response.json()
    } catch (error) {
      throw Object.assign(new Error(`GitHub API: ${error.message}`), {
        retry: true,
      })
    }
    const limited =
      response.status === 429 ||
      response.headers.get('x-ratelimit-remaining') === '0' ||
      response.headers.has('retry-after')
    throw Object.assign(new Error(`GitHub API: HTTP ${response.status}`), {
      retry: response.status >= 500 || limited,
    })
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { GH_TOKEN, GITHUB_REPOSITORY, GITHUB_SHA, GITHUB_STEP_SUMMARY } =
    process.env
  const result = await requireCi(githubApi(GITHUB_REPOSITORY, GH_TOKEN), {
    repository: GITHUB_REPOSITORY,
    sha: GITHUB_SHA,
  })
  const summary = `${result.reason} (commit ${GITHUB_SHA}, ${result.url ?? 'no CI run'})`
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `${summary}\n`)
  if (result.state !== 'pass') {
    console.log(
      `::error title=CI has not passed::${summary}. See .github/CONTRIBUTING.md to continue the release.`
    )
    process.exitCode = 1
  }
}
