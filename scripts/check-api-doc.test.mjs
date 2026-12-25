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
const apis = [{ ...api, callback: {}, helper: {}, Helper: {} }, api]
const doc = `
## Exports

| Export | Reason | Grade |
| --- | --- | --- |
| \`callback\` | old | deprecated |
| \`helper\`, \`Helper\` | not for apps | internal |

## Props

| \`source\` | yes | stable |

## Events

| \`onLoad\` | yes | experimental |

## Methods

| \`reload\` | yes | internal |
`

test('accepts a complete document, with stable exports left out', () => {
  assert.deepEqual(findProblems(doc, apis), [])
})

for (const [from, to, problem] of [
  [/\| `source`.*\n/, '', 'Props: source is missing'],
  ['`onLoad`', '`onGone`', 'Events: onGone is not in the public API'],
  [
    '| yes | internal |',
    '| yes | maybe |',
    'Methods: reload has no valid grade',
  ],
  ['`Helper`', '`Gone`', 'Exports: Gone is not in the public API'],
  [
    '| not for apps | internal |',
    '| x | ? |',
    'Exports: Helper has no valid grade',
  ],
  ['## Methods', '## Other', 'Methods: the table is missing'],
  [/(\| `reload`.*\n)/, '$1$1', 'Methods: reload is listed twice'],
])
  test(`reports "${problem}"`, () => {
    assert.ok(findProblems(doc.replace(from, to), apis).includes(problem))
  })
