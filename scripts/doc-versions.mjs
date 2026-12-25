// Keeps the package version and peer ranges in the docs equal to package.json.
// Checks by default; --write updates the docs.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = new URL('../', import.meta.url)
const { version, peerDependencies } = JSON.parse(
  readFileSync(new URL('package.json', root), 'utf8')
)
const peers = {
  'React Native': peerDependencies['react-native'],
  'React': peerDependencies.react,
  'Nitro Modules': peerDependencies['react-native-nitro-modules'],
}

// These files describe only the current release: every full version in them is
// the package version, unless it is a peer range such as "React `^1.2.3`".
const files = {
  'README.md': Object.keys(peers),
  'website/content/start/installation.md': Object.keys(peers),
  'website/content/ko/start/installation.md': Object.keys(peers),
  'website/.vitepress/theme/Layout.vue': [],
}

let stale = false
for (const [file, requiredPeers] of Object.entries(files)) {
  const path = fileURLToPath(new URL(file, root))
  const current = readFileSync(path, 'utf8')
  const expected = current
    .replace(/(?<![\w.~^])\d+\.\d+\.\d+(?:-[a-z]+\.\d+)?/g, version)
    .replace(
      /(React Native|React|Nitro Modules) `[\d~^<>=*][^`]*`/g,
      (_, name) => `${name} \`${peers[name]}\``
    )

  assert(expected.includes(version), `${file} must state the package version`)
  for (const name of requiredPeers)
    assert(
      expected.includes(`${name} \`${peers[name]}\``),
      `${file} must state the peer range as: ${name} \`${peers[name]}\``
    )

  if (current === expected) continue
  if (process.argv.includes('--write')) {
    writeFileSync(path, expected)
    console.log(`Updated ${file}`)
    continue
  }
  stale = true
  const expectedLines = expected.split('\n')
  current.split('\n').forEach((line, index) => {
    if (line !== expectedLines[index])
      console.error(
        `${file}:${index + 1}\n  - ${line.trim()}\n  + ${expectedLines[index].trim()}`
      )
  })
}

if (stale) {
  console.error('Run `node scripts/doc-versions.mjs --write` to update.')
  process.exitCode = 1
}
