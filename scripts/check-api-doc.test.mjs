import test from 'node:test'
import assert from 'node:assert/strict'
import { findProblems } from './check-api-doc.mjs'

const api = {
  '(referenced)': {},
  'NitroWebViewProps': {
    interface: { properties: { source: '', onLoad: '' } },
  },
  'NitroWebViewMethods': { interface: { members: { reload: '' } } },
}
const apis = { 'react-native': { ...api, callback: {} }, 'nitro-ui': api }
const doc = `
## Exports

| Name | Package | Grade |
| --- | --- | --- |
| \`NitroWebViewProps\` | both | stable |
| \`NitroWebViewMethods\` | both | stable |
| \`callback\` | React Native | stable |

## Props

| \`source\` | yes | stable |

## Events

| \`onLoad\` | yes | experimental |

## Methods

| \`reload\` | yes | internal |
`

test('accepts a complete document', () => {
  assert.deepEqual(findProblems(doc, apis), [])
})

for (const [from, to, problem] of [
  [/\| `source`.*\n/, '', 'Props: source is missing'],
  ['`onLoad`', '`onGone`', 'Events: onGone is not in the public API'],
  ['| internal |', '| maybe |', 'Methods: reload has no valid grade'],
  ['| React Native |', '| both |', 'Exports: callback names the wrong package'],
  [/(\| `reload`.*\n)/, '$1$1', 'Methods: reload is listed twice'],
])
  test(`reports "${problem}"`, () => {
    assert.ok(findProblems(doc.replace(from, to), apis).includes(problem))
  })
