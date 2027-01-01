// Waits until CI passes for the commit being published. The publish job needs this.
// Usage: GH_TOKEN=... GITHUB_REPOSITORY=... GITHUB_SHA=... node scripts/require-ci.mjs [--recheck]
//
// Only the latest attempt of the newest CI run for a push of this exact commit to next counts.
// The script exits 1 when a job failed or was cancelled, or when CI does not finish in time.
// LOCAL_CI_PUBLIC_KEY lets a signed result from a maintainer's Mac replace the iOS job while
// that job has no result. A failure on GitHub always wins.
// --recheck runs right before npm publish and also waits if iOS picked up a runner.
import { appendFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'

import {
  expectedFrom,
  fetchEvidence,
  iosJob,
  isReplaceable,
  isUnacquired,
  neverStarted,
  refusal,
} from './ci/evidence.mjs'

const branch = 'next'
const workflow = '.github/workflows/ci.yml'
// The first repeats the results of the other jobs. The second runs only after iOS failed.
export const ignoredJobs = ['CI gate', 'Report a failure after publishing']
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
  iosJob,
  'NitroUI example compile (Android)',
]

const pass = (reason) => ({ state: 'pass', reason })
const wait = (reason) => ({ state: 'wait', reason })
const fail = (reason) => ({ state: 'fail', reason })

// Newest first. The first run decides; the others only show earlier failures.
export function selectRuns(runs, { repository, sha }) {
  return runs
    .filter(
      (run) =>
        run.head_sha === sha &&
        run.event === 'push' &&
        run.head_branch === branch &&
        run.path.split('@')[0] === workflow &&
        run.head_repository?.full_name === repository
    )
    .sort((a, b) => b.run_number - a.run_number)
}

export function judge(run, jobs, messages = {}) {
  if (!run) return wait('CI has not started for this commit')

  const unacquired = []
  for (const job of jobs) {
    if (ignoredJobs.includes(job.name) || job.status !== 'completed') continue
    if (job.conclusion === 'success') continue
    if (isUnacquired(job, messages)) unacquired.push(job.name)
    else return fail(`${job.name}: ${job.conclusion}`)
  }
  // rerun-unacquired-jobs.yml on the default branch reruns these, and a local result can replace iOS.
  if (unacquired.length > 0)
    return wait(`${unacquired.join(', ')}: no runner picked up the job`)
  // The run and its jobs come from separate requests, so a finished run can still list an open job.
  const open = jobs.filter(
    (job) => job.status !== 'completed' && !ignoredJobs.includes(job.name)
  )
  if (run.status !== 'completed' || open.length > 0) {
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

export async function readAttempt(api, run, attempt) {
  // Name the attempt: during a rerun the default list can still hold jobs of the previous one.
  const jobs = []
  for (let page = 1; ; page++) {
    const response = await api(
      `actions/runs/${run.id}/attempts/${attempt}/jobs?per_page=100&page=${page}`
    )
    jobs.push(...response.jobs)
    if (response.jobs.length === 0 || jobs.length >= response.total_count) break
  }
  const messages = {}
  for (const job of jobs.filter(neverStarted)) {
    const annotations = await api(`check-runs/${job.id}/annotations`)
    messages[job.id] = annotations.map((annotation) => annotation.message)
  }
  return { jobs, messages }
}

export async function readRuns(api, target) {
  const { workflow_runs: runs } = await api(
    `actions/workflows/ci.yml/runs?head_sha=${target.sha}&event=push&branch=${branch}&per_page=100`
  )
  return selectRuns(runs, target)
}

// Every iOS job of the commit. A rerun can hide an earlier failure, so all attempts are read.
export async function readIosJobs(api, runs, latest) {
  const jobs = []
  const messages = {}
  for (const run of runs)
    for (let attempt = 1; attempt <= run.run_attempt; attempt++) {
      const read =
        run === runs[0] && attempt === run.run_attempt && latest
          ? latest
          : await readAttempt(api, run, attempt)
      for (const job of read.jobs)
        if (job.name === iosJob) jobs.push({ ...job, runId: run.id })
      Object.assign(messages, read.messages)
    }
  return { jobs, messages }
}

export const iosFailure = ({ jobs, messages }) =>
  jobs.find(
    (job) =>
      job.conclusion &&
      job.conclusion !== 'success' &&
      !isUnacquired(job, messages)
  )

async function judgeLocal(api, runs, latest, local, now, log) {
  const othersPassed = requiredJobs.every(
    (name) =>
      name === iosJob ||
      latest.jobs.some(
        (job) => job.name === name && job.conclusion === 'success'
      )
  )
  if (!othersPassed) return undefined
  const ios = await readIosJobs(api, runs, latest)
  const failed = iosFailure(ios)
  if (failed) {
    log(`Local results do not count: job ${failed.id} is ${failed.conclusion}`)
    return undefined
  }
  for (const item of local.results()) {
    const reason = refusal(item, { ...ios, ...local, now })
    if (!reason)
      return pass(
        `Every other CI job passed, and ${iosJob} passed on a maintainer's Mac: ${item.path}`
      )
    log(`Local result ${item.path} does not count: ${reason}`)
  }
  return undefined
}

async function check(api, target, { local, recheck, now, log }) {
  const runs = await readRuns(api, target)
  const [run] = runs
  if (!run) return judge()
  const latest = await readAttempt(api, run, run.run_attempt)
  let result = judge(run, latest.jobs, latest.messages)
  if (result.state === 'wait' && (local || recheck)) {
    const ios = latest.jobs.find((job) => job.name === iosJob)
    const passed = recheck && ios?.conclusion === 'success'
    if (!passed && (!ios || !isReplaceable(ios, latest.messages, now())))
      return { ...result, url: run.html_url }
  }
  if (result.state === 'wait' && local)
    result = (await judgeLocal(api, runs, latest, local, now(), log)) ?? result
  if (result.state === 'wait' && recheck) {
    const failed = iosFailure(await readIosJobs(api, runs, latest))
    result = failed
      ? fail(`${iosJob}: ${failed.conclusion} in an earlier attempt`)
      : pass('No CI job has failed since the check')
  }
  return { ...result, url: run.html_url }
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
    local,
    recheck = false,
  } = {}
) {
  const deadline = now() + timeout
  const seen = new Set()
  const logOnce = (text) => {
    if (!seen.has(text)) log(text)
    seen.add(text)
  }
  for (;;) {
    let result
    try {
      const options = { local, recheck, now, log: logOnce }
      result = await check(api, target, options)
    } catch (error) {
      if (!error.retry) throw error
      result = wait(error.message)
    }
    logOnce(`${result.state}: ${result.reason}`)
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
  const {
    GH_TOKEN,
    GITHUB_REPOSITORY,
    GITHUB_SHA,
    GITHUB_STEP_SUMMARY,
    LOCAL_CI_PUBLIC_KEY,
  } = process.env
  const recheck = process.argv.includes('--recheck')
  const root = fileURLToPath(new URL('..', import.meta.url))
  const local = LOCAL_CI_PUBLIC_KEY && {
    publicKey: LOCAL_CI_PUBLIC_KEY,
    expected: expectedFrom(root, GITHUB_REPOSITORY),
    results() {
      try {
        return fetchEvidence(root, GITHUB_SHA)
      } catch (error) {
        console.log(`Cannot read local results: ${error.message}`)
        return []
      }
    },
  }
  const result = await requireCi(
    githubApi(GITHUB_REPOSITORY, GH_TOKEN),
    { repository: GITHUB_REPOSITORY, sha: GITHUB_SHA },
    recheck ? { recheck, timeout: 5 * 60_000, interval: 15_000 } : { local }
  )
  const summary = `${result.reason} (commit ${GITHUB_SHA}, ${result.url ?? 'no CI run'})`
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, `${summary}\n`)
  if (result.state !== 'pass') {
    console.log(
      `::error title=CI has not passed::${summary}. See .github/CONTRIBUTING.md to continue the release.`
    )
    process.exitCode = 1
  }
}
