#!/usr/bin/env node
// Copies the shared sources in packages/core into each host package.
// Usage: node scripts/materialize.mjs [--check]
// Removes tracked copies of files that are no longer in core. Untracked ones are only reported.
// --check exits 1 when a copy is missing, differs from its source, or has no source, without writing.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const core = join(root, 'packages/core')
const shared = ['src', 'ios', 'android/src/main/java']
// Files in the shared directories that belong to the host, not to core. A trailing slash covers a directory.
const hostOwned = {
  'react-native': [
    'src/__tests__/',
    'src/specs/__tests__/',
    'src/index.ts',
    'src/NitroWebView.tsx',
    'src/specs/NitroWebView.nitro.ts',
    'ios/HybridNitroWebView.swift',
    'android/src/main/java/com/margelo/nitro/nitrowebview/HybridNitroWebView.kt',
    'android/src/main/java/io/github/l2hyunwoo/nitro/webview/HybridNitroWebView.kt',
    'android/src/main/java/io/github/l2hyunwoo/nitro/webview/NitroWebviewPackage.kt',
  ],
  'nitro-ui': [
    'src/index.ts',
    'src/NitroWebView.ts',
    'src/specs/NitroWebView.nitro.ts',
    'ios/HybridNitroWebView.swift',
    'android/src/main/java/com/margelo/nitro/nitrowebview/HybridNitroWebView.kt',
  ],
}
const hosts = Object.keys(hostOwned)

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path) : [path]
  })
}

const sources = shared.flatMap((d) => files(join(core, d)))
const coreFiles = new Set(sources.map((source) => relative(core, source)))

// Files in the shared directories of a host that are neither in core nor in hostOwned.
// Files that git ignores are not listed.
function orphans(host, ...flags) {
  const dir = join(root, 'packages', host)
  const owned = (rel) => hostOwned[host].some((p) => (p.endsWith('/') ? rel.startsWith(p) : rel === p))
  return execFileSync('git', ['ls-files', '-z', ...flags, '--', ...shared], { cwd: dir, encoding: 'utf8' })
    .split('\0')
    .filter((rel) => rel && !coreFiles.has(rel) && !owned(rel) && existsSync(join(dir, rel)))
    .map((rel) => relative(root, join(dir, rel)))
}

const check = process.argv.includes('--check')
const stale = []
// Remove before copying: after a case-only rename, both names are the same file on macOS.
const tracked = hosts.flatMap((host) => orphans(host))
const untracked = hosts.flatMap((host) => orphans(host, '--others', '--exclude-standard'))
if (!check) for (const file of tracked) rmSync(join(root, file))
for (const source of sources) {
  const rel = relative(core, source)
  const expected = readFileSync(source)
  for (const host of hosts) {
    const target = join(root, 'packages', host, rel)
    if (existsSync(target) && readFileSync(target).equals(expected)) continue
    if (check) stale.push(relative(root, target))
    else {
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, expected)
    }
  }
}
const hint = 'List a host-only file in hostOwned in scripts/materialize.mjs.'
if (tracked.length) {
  const title = check ? 'Not in packages/core (run node scripts/materialize.mjs to remove)' : 'Removed, not in packages/core'
  console.error(`${title}:\n${tracked.join('\n')}\n${hint}`)
}
if (untracked.length) {
  console.error(`Not in packages/core and not tracked by git, remove by hand:\n${untracked.join('\n')}\n${hint}`)
}
if (stale.length) {
  console.error(`Out of sync with packages/core (run node scripts/materialize.mjs):\n${stale.join('\n')}`)
}
if (check && (stale.length || tracked.length || untracked.length)) process.exit(1)
if (check) execFileSync(process.execPath, [join(core, 'android/sync-forwarding.mjs')], { stdio: 'inherit' })
