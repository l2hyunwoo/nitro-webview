// Opens an issue when the iOS job fails for a commit that is already on npm. This can happen
// after a signed local result replaced the job. It changes nothing on npm and moves no tag.
// Usage: GH_TOKEN=... GITHUB_REPOSITORY=... GITHUB_SHA=... RUN_URL=... node scripts/report-late-failure.mjs
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

import { githubApi, iosFailure, readIosJobs, readRuns } from './require-ci.mjs'

async function readCommit(name, version) {
  const response = await fetch(
    `https://registry.npmjs.org/${encodeURIComponent(name)}/${version}`,
    { signal: AbortSignal.timeout(30_000) }
  )
  if (response.status === 404) return undefined
  if (!response.ok) throw new Error(`npm: HTTP ${response.status}`)
  return (await response.json()).gitHead ?? 'unknown'
}

// The publish job can still be running, so a version that is not on npm yet is read again.
export async function publishedFrom(
  { name, version },
  sha,
  { read = readCommit, wait = delay, attempts = 20 } = {}
) {
  for (let attempt = 1; ; attempt++) {
    const commit = await read(name, version)
    if (commit) return commit === sha
    if (attempt === attempts) return false
    await wait(30_000)
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { GH_TOKEN, GITHUB_REPOSITORY, GITHUB_SHA, RUN_URL } = process.env
  const manifest = JSON.parse(
    readFileSync('packages/react-native/package.json', 'utf8')
  )
  const gh = (...args) =>
    execFileSync('gh', [...args, '--repo', GITHUB_REPOSITORY], {
      encoding: 'utf8',
    })
  const title = `iOS checks failed after ${manifest.version} was published`
  const api = githubApi(GITHUB_REPOSITORY, GH_TOKEN)
  const target = { repository: GITHUB_REPOSITORY, sha: GITHUB_SHA }
  const ios = await readIosJobs(api, await readRuns(api, target))
  if (!iosFailure(ios)) {
    console.log('No runner picked up the iOS job, so it did not fail')
  } else if (!(await publishedFrom(manifest, GITHUB_SHA))) {
    console.log(`${manifest.version} was not published from this commit`)
  } else if (
    JSON.parse(
      gh('issue', 'list', '--state', 'all', '--limit', '200', '--json', 'title')
    ).some((issue) => issue.title === title)
  ) {
    console.log('The issue already exists')
  } else {
    const body = [
      `- Version: ${manifest.version}`,
      `- Commit: ${GITHUB_SHA}`,
      `- Failed CI run: ${RUN_URL}`,
      '',
      'Nothing was changed on npm. A maintainer decides whether to publish a fix or to deprecate the version.',
    ].join('\n')
    console.log(gh('issue', 'create', '--title', title, '--body', body))
  }
}
