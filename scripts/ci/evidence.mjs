// Signed results of the iOS checks that ran on a maintainer's Mac.
// local.mjs writes them to the ci-evidence branch and require-ci.mjs checks them.
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const evidenceBranch = 'ci-evidence'
export const iosJob = 'iOS (Swift tests, example and NitroUI compile)'
export const steps = [
  'swift-tests',
  'install',
  'nitrogen',
  'swift-packages',
  'example-build',
  'nitro-ui-package',
  'nitro-ui-example',
  'nitro-ui-build',
]
// A result is valid only when these files are the same as in the commit being published.
export const pinnedFiles = [
  'scripts/ci/ios.sh',
  'scripts/ci/.tool-versions',
  'scripts/ci/local.mjs',
  'scripts/ci/evidence.mjs',
]
const namespace = 'nitro-webview-ci'
const signer = 'release'
// The private part of this key type stays in the Secure Enclave or a security key.
// A key file that any process can read has another type and is refused.
const hardwareKey = 'sk-ecdsa-sha2-nistp256@openssh.com'
const maxAge = 24 * 60 * 60_000
const queueLimit = 10 * 60_000

export const sha256 = (data) => createHash('sha256').update(data).digest('hex')

export const hashFiles = (root) =>
  Object.fromEntries(
    pinnedFiles.map((file) => [file, sha256(readFileSync(join(root, file)))])
  )

export function expectedFrom(root, repository) {
  const git = (...args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  return {
    repository,
    commit: git('rev-parse', 'HEAD'),
    tree: git('rev-parse', 'HEAD^{tree}'),
    version: JSON.parse(
      readFileSync(join(root, 'packages/react-native/package.json'), 'utf8')
    ).version,
    files: hashFiles(root),
  }
}

const unassigned = (job) =>
  (job.runner_name === '' || job.runner_name === null) &&
  (job.runner_id == null || job.runner_id === 0) &&
  Array.isArray(job.steps) &&
  job.steps.length === 0

// A person can also cancel a job before it starts, so this alone does not mean "no runner".
export const neverStarted = (job) =>
  job.status === 'completed' &&
  job.conclusion === 'cancelled' &&
  unassigned(job)

export const isUnacquired = (job, messages) =>
  neverStarted(job) &&
  Boolean(
    messages[job.id]?.some((text) => text.includes('not acquired by Runner'))
  )

export function isReplaceable(job, messages, now) {
  return (
    now - Date.parse(job.created_at) >= queueLimit &&
    (isUnacquired(job, messages) ||
      (job.status === 'queued' && job.conclusion === null && unassigned(job)))
  )
}

export function verifySignature(
  data,
  signature,
  publicKey,
  type = hardwareKey
) {
  const [keyType, key] = publicKey.trim().split(/\s+/)
  if (keyType !== type || !/^[A-Za-z0-9+/]+=*$/.test(key ?? '')) return false
  const directory = mkdtempSync(join(tmpdir(), 'ci-evidence-'))
  try {
    writeFileSync(
      join(directory, 'signers'),
      `${signer} namespaces="${namespace}" ${keyType} ${key}\n`
    )
    writeFileSync(join(directory, 'signature'), signature)
    const { status } = spawnSync(
      'ssh-keygen',
      // prettier-ignore
      ['-Y', 'verify', '-f', 'signers', '-I', signer, '-n', namespace, '-s', 'signature'],
      { cwd: directory, input: data }
    )
    return status === 0
  } finally {
    rmSync(directory, { recursive: true })
  }
}

export function sign(data, keyPath, { env = process.env } = {}) {
  return execFileSync(
    '/usr/bin/ssh-keygen',
    ['-Y', 'sign', '-f', keyPath, '-n', namespace],
    { input: data, env, stdio: ['pipe', 'pipe', 'inherit'] }
  )
}

// Returns why a result cannot replace the GitHub job, or undefined when it can.
// `jobs` are the iOS jobs of every attempt for this commit.
export function refusal(
  { data, signature, log },
  { expected, jobs, messages, now, publicKey, keyType }
) {
  if (!signature) return 'it is not signed'
  if (!verifySignature(data, signature, publicKey, keyType))
    return 'the signature is not valid'
  const result = JSON.parse(data)
  if (result.format !== 1) return 'the format is unknown'
  for (const field of ['repository', 'commit', 'tree', 'version'])
    if (result[field] !== expected[field]) return `the ${field} is different`
  if (result.job !== iosJob) return 'the job is different'
  for (const file of pinnedFiles)
    if (result.files?.[file] !== expected.files[file])
      return `${file} is different`
  if (!log || sha256(log) !== result.logSha256) return 'the log was changed'
  const passed =
    result.exitCode === 0 &&
    result.cleanTree === true &&
    result.steps?.length === steps.length &&
    steps.every(
      (name, index) =>
        result.steps[index].name === name && result.steps[index].exitCode === 0
    )
  if (!passed) return 'the checks did not pass'
  const job = jobs.find(({ id }) => id === result.replaces?.jobId)
  if (!job) return 'it does not replace a job of this commit'
  if (!isReplaceable(job, messages, now))
    return 'the GitHub job was assigned or did not wait 10 minutes for a runner'
  const started = Date.parse(result.startedAt)
  const finished = Date.parse(result.finishedAt)
  if (!(Date.parse(job.created_at) <= started))
    return 'it started before the GitHub job'
  if (!(started <= finished && finished <= now)) return 'the times are wrong'
  if (now - started > maxAge) return 'it is older than 24 hours'
  return undefined
}

// Reads every result of the commit from the ci-evidence branch.
export function fetchEvidence(root, commit, remote = 'origin') {
  const git = (...args) =>
    execFileSync('git', args, {
      cwd: root,
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  const ref = 'refs/ci-evidence/latest'
  git(
    'fetch',
    '--quiet',
    '--depth=1',
    '--no-tags',
    remote,
    `+refs/heads/${evidenceBranch}:${ref}`
  )
  const folder = `${commit}/build-ios/`
  const paths = git('ls-tree', '-r', '--name-only', '-z', ref, '--', folder)
    .toString()
    .split('\0')
  const read = (path) =>
    paths.includes(path) ? git('cat-file', 'blob', `${ref}:${path}`) : undefined
  return paths
    .filter((path) =>
      /^[0-9a-f]{40}\/build-ios\/[0-9TZ-]+\/result\.json$/.test(path)
    )
    .map((path) => ({
      path,
      data: read(path),
      signature: read(`${path}.sig`),
      log: read(path.replace(/result\.json$/, 'log.txt.gz')),
    }))
}
