// Keeps the versions and peer ranges in the docs equal to the package manifests.
// Checks by default; --write updates the docs. Also checks the "lower" rows in ci.yml.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'

const manifest = (name) =>
  JSON.parse(readFileSync(`packages/${name}/package.json`, 'utf8'))
const rn = manifest('react-native')
const nitroUi = manifest('nitro-ui')

const rnRange = rn.peerDependencies['react-native']
const rnMinimum = rnRange.match(/^>=(\d+\.\d+)\.0$/)?.[1]
assert(rnMinimum, `The docs cannot state the react-native range ${rnRange}`)
const versionLine = rn.version.replace(/(-next)\.\d+$/, '$1')

const homeInstall = [
  [
    'react-native-nitro-modules@{} \\\n',
    rn.peerDependencies['react-native-nitro-modules'],
  ],
  ['nitro-core@{}\n', rn.peerDependencies['nitro-core']],
]

// `{}` marks the value in each sentence. A reworded sentence must be updated here too.
const facts = {
  'packages/react-native/README.md': [
    ['requires React Native {} or later', rnMinimum],
  ],
  'packages/nitro-ui/README.md': [
    ['`nitro-core` `{}`', nitroUi.dependencies['nitro-core']],
    ['`nitro-ui-core` `{}`', nitroUi.peerDependencies['nitro-ui-core']],
    ['`nitro-ui-renderer` `{}`', nitroUi.peerDependencies['nitro-ui-renderer']],
  ],
  'website/content/index.md': homeInstall,
  'website/content/ko/index.md': homeInstall,
  'website/content/start/installation.md': [
    ['describe the `{}` versions', versionLine],
    ['React Native **{}** or later', rnMinimum],
  ],
  'website/content/ko/start/installation.md': [
    ['`@nitro-webview/react-native`의 `{}` 버전', versionLine],
    ['React Native **{}** 이상', rnMinimum],
  ],
  'website/content/reference/platforms.md': [
    ['React Native peer range is `{}`', rnRange],
  ],
  'website/content/ko/reference/platforms.md': [
    ['React Native의 peer 범위는 `{}`', rnRange],
  ],
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

let stale = false
for (const [file, entries] of Object.entries(facts)) {
  let text = readFileSync(file, 'utf8')
  for (const [sentence, value] of entries) {
    const [before, after] = sentence.split('{}')
    const pattern = new RegExp(
      `(?<=${escape(before)})[\\w.^~<>=* -]+(?=${escape(after)})`
    )
    const found = text.match(pattern)?.[0]
    assert(found, `${file} must contain: ${sentence}`)
    if (found === value) continue
    stale = true
    console.log(`${file}: ${sentence.replace('{}', `${found} -> ${value}`)}`)
    text = text.replace(pattern, () => value)
  }
  if (process.argv.includes('--write')) writeFileSync(file, text)
}

// CI must test the oldest version in each peer range.
const ci = readFileSync('.github/workflows/ci.yml', 'utf8')
for (const [name, range] of [
  ['react-native', rnRange],
  ['nitro-ui', nitroUi.peerDependencies['nitro-ui-core']],
]) {
  const minimum = range.match(/\d+\.\d+\.\d+/)[0]
  assert(
    ci.includes(
      `- package: ${name}\n            label: lower\n            host: ${minimum}\n`
    ),
    `The "lower" ${name} row in ci.yml must have "host: ${minimum}", the oldest version in the peer range`
  )
}

if (stale && !process.argv.includes('--write')) {
  console.error('Run `node scripts/doc-versions.mjs --write` to update.')
  process.exitCode = 1
}
