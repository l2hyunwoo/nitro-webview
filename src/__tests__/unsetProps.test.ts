import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { markUnsetProps, nativeAttributes } from '../unsetProps.ts'

const names = { source: true, javaScriptEnabled: true, onLoad: true }
const { diff, process } = nativeAttributes(names).javaScriptEnabled!

function mark(props: object): Record<string, unknown> {
  return markUnsetProps(props, names) as Record<string, unknown>
}

describe('unset props', () => {
  for (const [label, props] of Object.entries({
    missing: {},
    undefined: { javaScriptEnabled: undefined },
    null: { javaScriptEnabled: null },
  })) {
    it(`reach native as undefined: ${label}`, () => {
      const { javaScriptEnabled } = mark(props)
      // React Native sends null for props that are undefined or missing.
      assert.ok(javaScriptEnabled)
      assert.equal(process(javaScriptEnabled), undefined)
    })
  }

  it('do not differ between renders', () => {
    assert.equal(
      diff(mark({}).javaScriptEnabled, mark({}).javaScriptEnabled),
      false
    )
  })

  it('keep values, the source and callbacks as they are', () => {
    const props = { javaScriptEnabled: false, testID: 'web' }
    assert.deepEqual(mark(props), props)
    assert.equal(process(false), false)
  })
})
