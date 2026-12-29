import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { parse } from 'yaml'

import { publishedFrom } from '../report-late-failure.mjs'
import { requireCi, requiredJobs } from '../require-ci.mjs'
import {
  expectedFrom,
  fetchEvidence,
  iosJob,
  pinnedFiles,
  refusal,
  sha256,
  sign,
  steps,
} from './evidence.mjs'
import { cleanEnv, describe, redact } from './local.mjs'

const repository = 'l2hyunwoo/nitro-webview'
const root = fileURLToPath(new URL('../../', import.meta.url))
const read = (path) => readFileSync(join(root, path), 'utf8')
const work = mkdtempSync(join(tmpdir(), 'local-ci-test-'))
after(() => rmSync(work, { recursive: true }))

// These keys live only for the test. The release accepts only a hardware key type.
const keyType = 'ssh-ed25519'
function createKey(name) {
  const path = join(work, name)
  execFileSync('ssh-keygen', [
    '-q',
    '-t',
    'ed25519',
    '-N',
    '',
    '-C',
    '',
    '-f',
    path,
  ])
  return { path, publicKey: readFileSync(`${path}.pub`, 'utf8') }
}
const owner = createKey('owner')
const other = createKey('other')

// A repository with the pinned files, and an origin with the ci-evidence branch.
const checkout = join(work, 'checkout')
const git = (...args) =>
  execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args],
    {
      cwd: checkout,
      encoding: 'utf8',
    }
  ).trim()
for (const file of [...pinnedFiles, 'packages/react-native/package.json']) {
  mkdirSync(dirname(join(checkout, file)), { recursive: true })
  cpSync(join(root, file), join(checkout, file))
}
git('init', '--quiet', '-b', 'next')
git('add', '.')
git('commit', '--quiet', '-m', 'Test')
const expected = expectedFrom(checkout, repository)

const minute = 60_000
const created = Date.parse('2026-01-01T00:00:00Z')
const at = (minutes) => new Date(created + minutes * minute).toISOString()
const waiting = {
  id: 7,
  name: iosJob,
  status: 'queued',
  conclusion: null,
  runner_name: '',
  steps: [],
  created_at: at(0),
  started_at: at(0),
}
const log = gzipSync('the log')
const passedResult = {
  format: 1,
  ...expected,
  job: iosJob,
  replaces: { runId: 1, jobId: 7 },
  startedAt: at(12),
  finishedAt: at(40),
  exitCode: 0,
  cleanTree: true,
  steps: steps.map((name) => ({ name, exitCode: 0, seconds: 1 })),
  logSha256: sha256(log),
}
function item(change = {}, key = owner) {
  const data = Buffer.from(JSON.stringify({ ...passedResult, ...change }))
  return { path: 'result.json', data, signature: sign(data, key.path), log }
}
const context = (change = {}) => ({
  expected,
  jobs: [waiting],
  messages: {},
  now: created + 41 * minute,
  publicKey: owner.publicKey,
  keyType,
  ...change,
})

test('accepts a signed result only while the GitHub job waits', () => {
  assert.equal(refusal(item(), context()), undefined)
  const late = {
    ...waiting,
    status: 'in_progress',
    runner_name: 'r',
    started_at: at(30),
  }
  assert.match(
    refusal(item(), context({ jobs: [late] })),
    /did not wait 10 minutes/
  )
})

test('refuses a key that is not in hardware', () => {
  assert.equal(
    refusal(item(), context({ keyType: undefined })),
    'the signature is not valid'
  )
})

test('refuses a missing or wrong signature', () => {
  assert.equal(
    refusal({ ...item(), signature: undefined }, context()),
    'it is not signed'
  )
  assert.equal(
    refusal(item({}, other), context()),
    'the signature is not valid'
  )
  const changed = item({ exitCode: 1 })
  changed.data = item().data
  assert.equal(refusal(changed, context()), 'the signature is not valid')
  const namespace = item()
  namespace.signature = execFileSync(
    'ssh-keygen',
    ['-Y', 'sign', '-f', owner.path, '-n', 'git'],
    { input: namespace.data, stdio: ['pipe', 'pipe', 'ignore'] }
  )
  assert.equal(refusal(namespace, context()), 'the signature is not valid')
})

test('refuses another commit, repository, version, script or log', () => {
  const zero = '0'.repeat(40)
  assert.equal(
    refusal(item({ commit: zero }), context()),
    'the commit is different'
  )
  assert.equal(
    refusal(item({ tree: zero }), context()),
    'the tree is different'
  )
  assert.equal(
    refusal(item({ version: '0.0.1' }), context()),
    'the version is different'
  )
  assert.equal(
    refusal(item({ repository: 'someone/nitro-webview' }), context()),
    'the repository is different'
  )
  for (const file of pinnedFiles)
    assert.equal(
      refusal(
        item({ files: { ...expected.files, [file]: sha256('x') } }),
        context()
      ),
      `${file} is different`
    )
  assert.equal(
    refusal({ ...item(), log: gzipSync('another log') }, context()),
    'the log was changed'
  )
  assert.equal(
    refusal({ ...item(), log: undefined }, context()),
    'the log was changed'
  )
})

test('refuses checks that failed, are missing or changed a tracked file', () => {
  const failed = structuredClone(passedResult.steps)
  failed[4].exitCode = 65
  for (const change of [
    { exitCode: 1 },
    { cleanTree: false },
    { steps: failed },
    { steps: passedResult.steps.slice(1) },
  ])
    assert.equal(refusal(item(change), context()), 'the checks did not pass')
})

test('refuses a result for another job or outside the allowed time', () => {
  assert.equal(
    refusal(item({ replaces: null }), context()),
    'it does not replace a job of this commit'
  )
  assert.equal(
    refusal(item({ job: requiredJobs[0] }), context()),
    'the job is different'
  )
  const quick = {
    ...waiting,
    status: 'in_progress',
    runner_name: 'r',
    started_at: at(9),
  }
  assert.match(
    refusal(item(), context({ jobs: [quick] })),
    /did not wait 10 minutes/
  )
  assert.match(
    refusal(item({ startedAt: at(-1) }), context()),
    /before the GitHub job/
  )
  assert.match(
    refusal(item({ finishedAt: at(50) }), context()),
    /times are wrong/
  )
  assert.match(
    refusal(item(), context({ now: created + (12 + 24 * 60 + 1) * minute })),
    /older than 24 hours/
  )
})

// Runs the whole gate against one CI run in which only the iOS job has no result.
async function gate(
  items,
  { ios = waiting, earlier = [], linux = 'success', ...options } = {}
) {
  const run = {
    id: 1,
    run_number: 1,
    run_attempt: earlier.length + 1,
    head_sha: expected.commit,
    head_branch: 'next',
    event: 'push',
    path: '.github/workflows/ci.yml',
    status: 'in_progress',
    conclusion: null,
    head_repository: { full_name: repository },
  }
  const others = requiredJobs
    .filter((name) => name !== iosJob)
    .map((name, id) => ({
      id: id + 100,
      name,
      status: 'completed',
      conclusion: 'success',
      steps: [{}],
    }))
  others[0].conclusion = linux
  if (!linux) others[0].status = 'in_progress'
  const attempts = [...earlier, ios].map((job) => [...others, job])
  let clock = created + 41 * minute
  const logs = []
  const result = await requireCi(
    async (path) => {
      if (path.startsWith('actions/workflows/')) return { workflow_runs: [run] }
      if (path.startsWith('check-runs/'))
        return [
          { message: 'The job was not acquired by Runner of type hosted' },
        ]
      const jobs = attempts[/attempts\/(\d+)/.exec(path)[1] - 1]
      return { jobs, total_count: jobs.length }
    },
    { repository, sha: expected.commit },
    {
      now: () => clock,
      sleep: async (ms) => {
        clock += ms
      },
      log: (line) => logs.push(line),
      local: {
        publicKey: owner.publicKey,
        keyType,
        expected,
        results: () => items,
      },
      ...options,
    }
  )
  return { ...result, logs: logs.join('\n') }
}
const failedJob = {
  ...waiting,
  status: 'completed',
  conclusion: 'failure',
  runner_name: 'r',
  steps: [{}],
  started_at: at(30),
}

test('the release continues with a signed result and says so', async () => {
  const result = await gate([item({ exitCode: 1 }), item()])
  assert.equal(result.state, 'pass')
  assert.match(result.reason, /maintainer's Mac: result\.json$/)
  assert.match(result.logs, /does not count: the checks did not pass/)
})

test('a result also replaces a job that no runner picked up, after its rerun was created', async () => {
  const unacquired = {
    ...waiting,
    status: 'completed',
    conclusion: 'cancelled',
  }
  assert.equal((await gate([item()], { ios: unacquired })).state, 'pass')
  const rerun = { ...waiting, id: 8, created_at: at(39), started_at: at(39) }
  const result = await gate([item()], { ios: rerun, earlier: [unacquired] })
  assert.equal(result.state, 'pass')
})

test('a failure on GitHub wins over a signed result, also after a rerun started', async () => {
  assert.equal((await gate([item()], { ios: failedJob })).state, 'fail')
  const rerun = { ...waiting, id: 8 }
  const result = await gate([item()], { ios: rerun, earlier: [failedJob] })
  assert.equal(result.state, 'fail')
  assert.match(result.logs, /Local results do not count: job 7 is failure/)
})

test('a failure in a middle attempt also wins over a signed result', async () => {
  const unacquired = {
    ...waiting,
    status: 'completed',
    conclusion: 'cancelled',
  }
  const options = { ios: { ...waiting, id: 9 } }
  // The result replaces the job of the first attempt, so only the second attempt can refuse it.
  const without = await gate([item()], {
    ...options,
    earlier: [unacquired, { ...unacquired, id: 8 }],
  })
  assert.equal(without.state, 'pass')
  const result = await gate([item()], {
    ...options,
    earlier: [unacquired, { ...failedJob, id: 8 }],
  })
  assert.equal(result.state, 'fail')
  assert.match(result.logs, /Local results do not count: job 8 is failure/)
})

test('other CI jobs must pass on GitHub', async () => {
  assert.equal((await gate([item()], { linux: 'failure' })).state, 'fail')
  assert.match((await gate([item()], { linux: null })).reason, /^Timed out/)
})

test('without a valid result the gate keeps waiting for GitHub', async () => {
  for (const items of [[], [{ ...item(), signature: undefined }]])
    assert.match((await gate(items)).reason, /^Timed out\. iOS .*: queued/)
})

test('the check before npm publish catches failures', async () => {
  const options = { recheck: true, local: undefined }
  assert.equal((await gate([], options)).state, 'pass')
  assert.equal((await gate([], { ...options, ios: failedJob })).state, 'fail')
  const rerun = { ...waiting, id: 8 }
  const hidden = await gate([], {
    ...options,
    ios: rerun,
    earlier: [failedJob],
  })
  assert.equal(hidden.state, 'fail')
})

test('reads the results of one commit from the ci-evidence branch', () => {
  const origin = join(work, 'origin')
  mkdirSync(origin)
  const run = (...args) =>
    execFileSync(
      'git',
      ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args],
      { cwd: origin }
    )
  assert.throws(() => fetchEvidence(checkout, expected.commit, origin))
  run('init', '--quiet', '-b', 'ci-evidence')
  const signed = item()
  for (const commit of [expected.commit, '0'.repeat(40)]) {
    const directory = join(origin, commit, 'build-ios/2026-01-01T00-12-00Z')
    mkdirSync(directory, { recursive: true })
    writeFileSync(join(directory, 'result.json'), signed.data)
    writeFileSync(join(directory, 'result.json.sig'), signed.signature)
    writeFileSync(join(directory, 'log.txt.gz'), log)
  }
  run('add', '.')
  run('commit', '--quiet', '-m', 'Results')
  const results = fetchEvidence(checkout, expected.commit, origin)
  assert.equal(results.length, 1)
  assert.equal(refusal(results[0], context()), undefined)
})

test('upload stops before it uses the network when a result must not be public', () => {
  const bin = join(work, 'upload-bin')
  const calls = join(work, 'upload-calls')
  mkdirSync(bin)
  // Reading the local git settings is allowed. Every other call is recorded and fails.
  const stub = `#!/bin/sh\n[ "$1" = config ] && exit 1\necho "$0 $*" >> '${calls}'\nexit 1\n`
  for (const name of ['git', 'gh'])
    writeFileSync(join(bin, name), stub, { mode: 0o755 })
  const upload = (name, text, { signed = true } = {}) => {
    const directory = join(work, name)
    mkdirSync(directory)
    const compressed = gzipSync(text)
    const { data, signature } = item({ logSha256: sha256(compressed) })
    writeFileSync(join(directory, 'result.json'), data)
    if (signed) writeFileSync(join(directory, 'result.json.sig'), signature)
    writeFileSync(join(directory, 'log.txt.gz'), compressed)
    writeFileSync(calls, '')
    const { status, stderr } = spawnSync(
      process.execPath,
      [join(root, 'scripts/ci/local.mjs'), 'upload', directory],
      {
        encoding: 'utf8',
        env: { PATH: `${bin}:/usr/bin:/bin`, HOME: '/Users/jane' },
      }
    )
    assert.equal(status, 1)
    return { stderr, calls: readFileSync(calls, 'utf8') }
  }

  const personal = upload('personal', 'cd /Users/jane/project')
  assert.match(personal.stderr, /The log contains personal details/)
  assert.equal(personal.calls, '')
  const unsigned = upload('unsigned', 'the log', { signed: false })
  assert.match(unsigned.stderr, /Sign the result first/)
  assert.equal(unsigned.calls, '')
  // An acceptable result reaches git, so the stubs do see the upload.
  assert.match(upload('acceptable', 'the log').calls, /git clone/)
})

test('the signing summary shows what is signed', () => {
  const text = describe(item({ version: '1.0.0\u001b[2J' }).data)
  for (const value of [repository, expected.commit, 'PASSED', ...steps])
    assert.ok(text.includes(value), value)
  assert.ok(!text.includes('\u001b'))
  assert.match(describe(item({ exitCode: 1 }).data), /Result +FAILED/)
})

test('the environment has only allowed variables and the log has no personal values', () => {
  const env = cleanEnv('/work', {
    GH_TOKEN: 'secret',
    HOME: '/Users/jane',
    DEVELOPER_DIR: '/x',
  })
  assert.ok(!JSON.stringify(env).match(/secret|jane/))
  assert.equal(env.DEVELOPER_DIR, '/x')
  assert.equal(
    redact('-I/Users/jane/a janet jane@example.com Jane l2jane', [
      ['jane', '<user>'],
      ['/Users/jane', '<home>'],
      ['jane@example.com', '<email>'],
      ['', '<name>'],
    ]),
    '-I<home>/a janet <email> <user> l2jane'
  )
})

test('CI and the local run use the same steps and versions', () => {
  const script = read('scripts/ci/ios.sh')
  const known = [...script.matchAll(/^ {2}([a-z-]+)\)$/gm)].map(
    ([, name]) => name
  )
  assert.deepEqual(known, steps)
  const ci = parse(read('.github/workflows/ci.yml'))
  const used = ci.jobs['build-ios'].steps
    .map((step) => /^scripts\/ci\/ios\.sh (.+)$/.exec(step.run ?? '')?.[1])
    .filter(Boolean)
  assert.deepEqual(used, steps)
  assert.match(
    read('scripts/ci/.tool-versions'),
    /^nodejs \S+\nbun \S+\nxcode \S+\n$/
  )
})

test('ios.sh names the file to change when a version is missing or different', () => {
  const directory = join(work, 'versions')
  cpSync(join(root, 'scripts/ci'), join(directory, 'scripts/ci'), {
    recursive: true,
  })
  const bin = join(directory, 'bin')
  mkdirSync(bin)
  writeFileSync(join(bin, 'node'), '#!/bin/sh\necho v1.2.3\n', { mode: 0o755 })
  const install = () => {
    try {
      execFileSync(join(directory, 'scripts/ci/ios.sh'), ['install'], {
        env: { PATH: `${bin}:/usr/bin:/bin` },
        stdio: 'pipe',
      })
    } catch (error) {
      return error.stderr.toString()
    }
  }
  assert.match(
    install(),
    /nodejs is 1\.2\.3, but scripts\/ci\/\.tool-versions needs/
  )
  writeFileSync(join(directory, 'scripts/ci/.tool-versions'), 'bun 1.0.0\n')
  assert.match(install(), /\.tool-versions has no version for nodejs/)
})

test('reports a late failure only for the commit that is on npm', async () => {
  const pkg = { name: 'x', version: '1.0.0' }
  const from = (...commits) =>
    publishedFrom(pkg, 'a', {
      read: async () => (commits.length > 1 ? commits.shift() : commits[0]),
      wait: async () => {},
    })
  assert.equal(await from('a'), true)
  assert.equal(await from('b'), false)
  assert.equal(await from(undefined, 'a'), true)
  assert.equal(await from(undefined), false)
})
