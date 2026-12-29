// Runs the iOS checks on this Mac when GitHub has no macOS runner for a release commit.
//
//   node scripts/ci/local.mjs run <commit> [--slot <command>] [--queue <directory>]
//   node scripts/ci/local.mjs sign <result directory> --key <key file>
//   node scripts/ci/local.mjs upload <result directory>
//
// `run` never signs. A maintainer runs `sign` by hand in a terminal.
// See .github/CONTRIBUTING.md.
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { homedir, hostname, tmpdir, userInfo } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { gunzipSync, gzipSync } from 'node:zlib'

import {
  githubApi,
  iosFailure,
  readAttempt,
  readIosJobs,
  readRuns,
} from '../require-ci.mjs'
import {
  evidenceBranch,
  expectedFrom,
  hashFiles,
  iosJob,
  isReplaceable,
  sha256,
  sign,
  steps,
} from './evidence.mjs'

const repository = 'l2hyunwoo/nitro-webview'
const branch = 'next'
const script = fileURLToPath(import.meta.url)
const root = resolve(dirname(script), '../..')

const output = (command, args, options) =>
  execFileSync(command, args, { encoding: 'utf8', ...options }).trim()

// Only these variables reach the checks, so tokens and personal settings stay out of the log.
export function cleanEnv(work, source = process.env) {
  const env = {
    PATH: `${work}/tools/bin:/usr/bin:/bin:/usr/sbin:/sbin`,
    HOME: `${work}/home`,
    CFFIXED_USER_HOME: `${work}/home`,
    TMPDIR: `${work}/tmp/`,
    USER: 'ci',
    LOGNAME: 'ci',
    LANG: 'en_US.UTF-8',
    CI: 'true',
    COREPACK_ENABLE_DOWNLOAD_PROMPT: '0',
  }
  if (source.DEVELOPER_DIR) env.DEVELOPER_DIR = source.DEVELOPER_DIR
  return env
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Whole words only, so the public repository name stays readable.
// A path can follow a compiler flag without a space, as in -I/path.
export function redact(text, secrets) {
  return secrets
    .filter(([value]) => value)
    .sort(([a], [b]) => b.length - a.length)
    .reduce(
      (result, [value, label]) =>
        result.replace(
          new RegExp(
            `${value.startsWith('/') ? '' : '(?<![\\p{L}\\p{N}])'}${escape(value)}(?![\\p{L}\\p{N}])`,
            'giu'
          ),
          label
        ),
      text
    )
}

export function personalValues(work) {
  const optional = (command, args) => {
    try {
      return output(command, args, { stdio: ['ignore', 'pipe', 'ignore'] })
    } catch {
      return ''
    }
  }
  return [
    [work, '<work>'],
    // Some tools print the temporary directory without /private.
    [work.replace(/^\/private/, ''), '<work>'],
    [homedir(), '<home>'],
    [userInfo().username, '<user>'],
    [optional('id', ['-F']), '<name>'],
    [optional('git', ['config', '--global', 'user.name']), '<name>'],
    [optional('git', ['config', '--global', 'user.email']), '<email>'],
    [hostname(), '<host>'],
    [hostname().split('.')[0], '<host>'],
    [optional('scutil', ['--get', 'ComputerName']), '<host>'],
  ]
}

function toolVersions(checkout) {
  const file = join(checkout, 'scripts/ci/.tool-versions')
  return Object.fromEntries(
    readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .map((line) => line.split(/\s+/))
  )
}

// The same official builds that setup-node and setup-bun install on GitHub.
function installTools(work, { nodejs, bun }) {
  const tools = join(work, 'tools')
  mkdirSync(join(tools, 'bin'), { recursive: true })
  const download = (url, file) =>
    execFileSync('curl', ['-fsSL', '--retry', '3', '-o', file, url])
  const node = `node-v${nodejs}-darwin-arm64`
  download(
    `https://nodejs.org/dist/v${nodejs}/${node}.tar.gz`,
    `${work}/node.tgz`
  )
  execFileSync('tar', ['-xzf', `${work}/node.tgz`, '-C', tools])
  download(
    `https://github.com/oven-sh/bun/releases/download/bun-v${bun}/bun-darwin-aarch64.zip`,
    `${work}/bun.zip`
  )
  execFileSync('unzip', ['-q', `${work}/bun.zip`, '-d', tools])
  copyFileSync(`${tools}/bun-darwin-aarch64/bun`, `${tools}/bin/bun`)
  const env = cleanEnv(work)
  env.PATH = `${tools}/${node}/bin:${env.PATH}`
  execFileSync('corepack', ['enable', '--install-directory', `${tools}/bin`], {
    env,
  })
  return env
}

// Runs every step in a new checkout and writes result.json and log.txt.gz.
export function execute({
  commit,
  replaces,
  results = join(root, 'build/local-ci'),
}) {
  const work = realpathSync(mkdtempSync(join(tmpdir(), 'local-ci-')))
  const checkout = join(work, 'checkout')
  const startedAt = new Date()
  try {
    for (const name of ['checkout', 'home', 'tmp']) mkdirSync(join(work, name))
    const git = (...args) => output('git', args, { cwd: checkout })
    git('init', '--quiet')
    git('remote', 'add', 'origin', `https://github.com/${repository}.git`)
    git('fetch', '--quiet', '--depth=1', 'origin', commit)
    git('checkout', '--quiet', '--detach', 'FETCH_HEAD')
    if (git('rev-parse', 'HEAD') !== commit)
      throw new Error(`The checkout is not ${commit}`)
    if (JSON.stringify(hashFiles(root)) !== JSON.stringify(hashFiles(checkout)))
      throw new Error(
        `scripts/ci differs from ${commit}. Check out that commit first.`
      )

    const env = installTools(work, toolVersions(checkout))
    const logFile = join(work, 'log.txt')
    const log = openSync(logFile, 'a')
    const finished = []
    for (const name of steps) {
      console.log(`${new Date().toISOString()} ${name}`)
      writeFileSync(log, `\n==> ${name}\n`)
      const start = Date.now()
      // Like the GitHub job, a failed step does not skip the steps after it.
      const { status } = spawnSync('scripts/ci/ios.sh', [name], {
        cwd: checkout,
        env,
        stdio: ['ignore', log, log],
      })
      const seconds = Math.round((Date.now() - start) / 1000)
      finished.push({ name, exitCode: status ?? 1, seconds })
    }
    const changes = git('status', '--porcelain', '--untracked-files=no')
    writeFileSync(log, `\n==> changed tracked files\n${changes || 'none'}\n`)

    const failed =
      finished.some((step) => step.exitCode !== 0) || changes !== ''
    const text = redact(readFileSync(logFile, 'utf8'), personalValues(work))
    const compressed = gzipSync(text)
    const result = {
      format: 1,
      ...expectedFrom(checkout, repository),
      job: iosJob,
      replaces,
      startedAt: startedAt.toISOString(),
      finishedAt: new Date().toISOString(),
      exitCode: failed ? 1 : 0,
      cleanTree: changes === '',
      steps: finished,
      machine: {
        model: output('sysctl', ['-n', 'hw.model']),
        macos: `${output('sw_vers', ['-productVersion'])} (${output('sw_vers', ['-buildVersion'])})`,
        ...toolVersions(checkout),
      },
      ranBy: output('gh', ['api', 'user', '-q', '.login']),
      logSha256: sha256(compressed),
    }
    const time = result.startedAt.replace(/\.\d+/, '').replaceAll(':', '-')
    const directory = join(results, commit, time)
    mkdirSync(directory, { recursive: true })
    writeFileSync(
      join(directory, 'result.json'),
      `${JSON.stringify(result, null, 2)}\n`
    )
    writeFileSync(join(directory, 'log.txt.gz'), compressed)
    return { directory, failed }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

export async function findJob(api, commit) {
  const { status } = await api(`compare/${branch}...${commit}`)
  if (status !== 'behind' && status !== 'identical')
    throw new Error(`${commit} is not on ${branch}`)
  const runs = await readRuns(api, { repository, sha: commit })
  const [run] = runs
  if (!run) return { job: undefined, done: false }
  const latest = await readAttempt(api, run, run.run_attempt)
  const ios = await readIosJobs(api, runs, latest)
  const failed = iosFailure(ios)
  if (failed)
    throw new Error(
      `The GitHub job is ${failed.conclusion}: ${failed.html_url}`
    )
  const current = latest.jobs.find((each) => each.name === iosJob)
  const job =
    current && isReplaceable(current, latest.messages, Date.now())
      ? { ...current, runId: run.id }
      : undefined
  return { job, done: ios.jobs.some((each) => each.conclusion === 'success') }
}

export function stopReason({ job, done }, replaces) {
  if (done) return 'The GitHub job already passed'
  if (!job) return 'The latest iOS job is not eligible for local checks'
  if (replaces && (job.id !== replaces.jobId || job.runId !== replaces.runId))
    return 'The iOS job changed while waiting for a slot'
}

const apiForRepo = () => githubApi(repository, output('gh', ['auth', 'token']))

async function run(commit, { slot, queue }) {
  if (!/^[0-9a-f]{40}$/.test(commit ?? ''))
    throw new Error('Give the full commit SHA')
  const api = apiForRepo()
  const found = await findJob(api, commit)
  const reason = stopReason(found)
  if (reason) throw new Error(reason)
  const { job } = found
  const replaces = { runId: job.runId, jobId: job.id }

  if (queue && existsSync(queue))
    console.log(`Builds waiting for a slot: ${readdirSync(queue).length}`)
  const directory = mkdtempSync(join(tmpdir(), 'local-ci-start-'))
  const started = join(directory, 'started')
  const command = [
    ...(slot ? slot.split(/\s+/) : []),
    process.execPath,
    script,
    'execute',
    commit,
    JSON.stringify(replaces),
    started,
  ]
  const child = spawn(command[0], command.slice(1), { stdio: 'inherit' })
  let exitCode
  const exited = new Promise((done, reject) => {
    child.on('error', reject)
    child.on('exit', (code) => {
      exitCode = code ?? 1
      done()
    })
  })
  try {
    // While the build waits for a slot, GitHub can still finish first.
    while (exitCode === undefined && !existsSync(started)) {
      await Promise.race([exited, delay(60_000)])
      if (exitCode !== undefined || existsSync(started)) break
      const reason = await findJob(api, commit).then(
        (found) => stopReason(found, replaces),
        (error) => /^The GitHub job is/.test(error.message) && error.message
      )
      if (reason && !existsSync(started)) {
        child.kill()
        throw new Error(`Stopped before the build started. ${reason}`)
      }
    }
    await exited
    return exitCode
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

const printable = (value) =>
  String(value ?? 'missing').replace(/[^\x20-\x7e]/g, '?')

// Everything shown comes from the same bytes that are signed.
export function describe(data) {
  const result = JSON.parse(data)
  const rows = [
    ['Repository', result.repository],
    ['Commit', result.commit],
    ['Version', result.version],
    ['Result', result.exitCode === 0 ? 'PASSED' : 'FAILED'],
    ...(result.steps ?? []).map((step) => [
      `  ${step.name}`,
      step.exitCode === 0
        ? `passed, ${step.seconds}s`
        : `FAILED (${step.exitCode})`,
    ]),
    ['Started', result.startedAt],
    ['Finished', result.finishedAt],
    [
      'Machine',
      `${result.machine?.model}, macOS ${result.machine?.macos}, Xcode ${result.machine?.xcode}`,
    ],
    ['Replaces job', result.replaces?.jobId],
    ['Log SHA-256', result.logSha256],
  ]
  return rows
    .map(([name, value]) => `${printable(name).padEnd(20)}${printable(value)}`)
    .join('\n')
}

async function signResult(directory, { key }) {
  if (!key) throw new Error('Give the key file with --key')
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw new Error('Run this command yourself in a terminal')
  if (!readFileSync(`${key}.pub`, 'utf8').startsWith('sk-ecdsa-'))
    throw new Error(`${key} is not a Secure Enclave key`)
  const data = readFileSync(join(directory, 'result.json'))
  const result = JSON.parse(data)
  if (sha256(readFileSync(join(directory, 'log.txt.gz'))) !== result.logSha256)
    throw new Error('log.txt.gz does not match result.json')

  console.log(`${describe(data)}\n`)
  console.log(
    'The Touch ID window does not show these details. Approve only the window that opens right after you confirm here.'
  )
  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout,
  })
  const short = printable(result.commit).slice(0, 7)
  const answer = await prompt.question(
    `Type ${short} to sign, or press Enter to stop: `
  )
  prompt.close()
  if (answer.trim() !== short) throw new Error('Not signed')
  const signature = sign(data, key, {
    env: { ...process.env, SSH_SK_PROVIDER: '/usr/lib/ssh-keychain.dylib' },
  })
  writeFileSync(join(directory, 'result.json.sig'), signature)
  console.log(`Signed. Next: node scripts/ci/local.mjs upload ${directory}`)
}

function upload(directory) {
  const data = readFileSync(join(directory, 'result.json'))
  const { commit, exitCode, startedAt, logSha256 } = JSON.parse(data)
  const signature = join(directory, 'result.json.sig')
  if (exitCode === 0 && !existsSync(signature))
    throw new Error('Sign the result first')
  const log = readFileSync(join(directory, 'log.txt.gz'))
  if (sha256(log) !== logSha256)
    throw new Error('log.txt.gz does not match result.json')
  const text = gunzipSync(log).toString()
  if (redact(text, personalValues('')) !== text)
    throw new Error('The log contains personal details')

  const time = startedAt.replace(/\.\d+/, '').replaceAll(':', '-')
  const path = `${commit}/build-ios/${time}`
  const clone = mkdtempSync(join(tmpdir(), 'ci-evidence-'))
  try {
    const git = (...args) => output('git', args, { cwd: clone })
    git(
      'clone',
      '--quiet',
      '--depth=1',
      '--branch',
      evidenceBranch,
      `https://github.com/${repository}.git`,
      '.'
    )
    cpSync(directory, join(clone, path), { recursive: true })
    const [login, id] = output('gh', [
      'api',
      'user',
      '-q',
      '.login, .id',
    ]).split('\n')
    git('add', '--', path)
    // The commit is public, so it uses the GitHub address instead of the local git identity.
    git(
      '-c',
      `user.name=${login}`,
      '-c',
      `user.email=${id}+${login}@users.noreply.github.com`,
      'commit',
      '--quiet',
      '-m',
      `iOS checks for ${commit}`
    )
    git('push', '--quiet', 'origin', `HEAD:refs/heads/${evidenceBranch}`)
  } finally {
    rmSync(clone, { recursive: true, force: true })
  }
  // For readers only. Anyone with write access can set a status, so the release never reads it.
  output('gh', [
    'api',
    '--method',
    'POST',
    `repos/${repository}/statuses/${commit}`,
    '-f',
    `state=${exitCode === 0 ? 'success' : 'failure'}`,
    '-f',
    'context=macOS (local)',
    '-f',
    `target_url=https://github.com/${repository}/tree/${evidenceBranch}/${path}`,
  ])
  console.log(`Uploaded ${path}`)
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      key: { type: 'string' },
      slot: { type: 'string' },
      queue: { type: 'string' },
    },
  })
  const [command, target, ...rest] = positionals
  try {
    if (command === 'run') process.exitCode = await run(target, values)
    else if (command === 'execute') {
      writeFileSync(rest[1], '')
      const replaces = JSON.parse(rest[0])
      const reason = stopReason(await findJob(apiForRepo(), target), replaces)
      if (reason) throw new Error(reason)
      const { directory, failed } = execute({ commit: target, replaces })
      console.log(
        failed
          ? `The checks FAILED. Log: ${directory}`
          : `The checks passed. To sign, run this yourself:\nnode scripts/ci/local.mjs sign ${directory} --key <key file>`
      )
      process.exitCode = failed ? 1 : 0
    } else if (command === 'sign' && target) await signResult(target, values)
    else if (command === 'upload' && target) upload(target)
    else
      throw new Error('Use run, sign or upload. See .github/CONTRIBUTING.md.')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
