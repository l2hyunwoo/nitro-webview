import test from 'node:test'
import assert from 'node:assert/strict'

import { evaluate, iosBridgeScript } from './native-scripts.ts'

const BRIDGE_NAME = 'ReactNativeWebView'

interface IosBridgeSandbox {
  webkit?: {
    messageHandlers?: {
      [BRIDGE_NAME]?: { postMessage(data: unknown): void }
    }
  }
  [BRIDGE_NAME]?: {
    postMessage?: (data: unknown) => void
    [key: string]: unknown
  }
}

function createSpy() {
  const calls: unknown[] = []
  const postMessage = (data: unknown): void => {
    calls.push(data)
  }
  return { postMessage, calls }
}

function makeIosSandbox(spy: ReturnType<typeof createSpy>): IosBridgeSandbox {
  return {
    webkit: {
      messageHandlers: {
        [BRIDGE_NAME]: { postMessage: spy.postMessage },
      },
    },
  }
}

test("iOS: evaluate script in JS sandbox, call window.ReactNativeWebView.postMessage('x'), assert correct native handler invocation", () => {
  const spy = createSpy()
  const sandbox = makeIosSandbox(spy)

  evaluate(iosBridgeScript, sandbox)

  const bridge = sandbox[BRIDGE_NAME]
  assert.ok(
    bridge,
    'evaluation must install `window.ReactNativeWebView` on the sandbox'
  )
  assert.equal(
    typeof bridge?.postMessage,
    'function',
    '`window.ReactNativeWebView.postMessage` must be a function the page can call'
  )

  bridge?.postMessage?.('x')

  assert.equal(
    spy.calls.length,
    1,
    'the iOS WKScriptMessageHandler spy must receive exactly one postMessage call'
  )
  assert.equal(
    spy.calls[0],
    'x',
    "the iOS native handler must receive the literal string 'x'"
  )
})

test('string payload is forwarded verbatim (no trimming, no parsing, no transformation)', () => {
  const cases: string[] = [
    '',
    '  leading and trailing whitespace  ',
    '{"k":"v","n":42}',
    '漢字 🎉 \n multiline\t tab',
    '</script><script>alert(1)</script>',
  ]

  for (const raw of cases) {
    const spy = createSpy()
    const sandbox = makeIosSandbox(spy)
    evaluate(iosBridgeScript, sandbox)
    sandbox[BRIDGE_NAME]?.postMessage?.(raw)
    assert.equal(spy.calls.length, 1)
    assert.equal(
      spy.calls[0],
      raw,
      `payload must be forwarded byte-for-byte (case: ${JSON.stringify(raw)})`
    )
  }
})

test('non-string payloads are string-coerced before routing', () => {
  // The onMessage contract requires `nativeEvent.data: string`. Without this,
  // iOS would deliver an NSNumber body that breaks downstream consumers.
  type Case = { input: unknown; expected: string }
  const cases: Case[] = [
    { input: 123, expected: '123' },
    { input: true, expected: 'true' },
    { input: null, expected: 'null' },
    { input: { a: 1 }, expected: '[object Object]' },
  ]

  for (const { input, expected } of cases) {
    const spy = createSpy()
    const sandbox = makeIosSandbox(spy)
    evaluate(iosBridgeScript, sandbox)
    sandbox[BRIDGE_NAME]?.postMessage?.(input)
    assert.equal(spy.calls.length, 1)
    assert.equal(
      spy.calls[0],
      expected,
      `non-string input ${JSON.stringify(input)} must be coerced to ${JSON.stringify(expected)}`
    )
    assert.equal(
      typeof spy.calls[0],
      'string',
      'coerced payload must be a string'
    )
  }
})

test('N successive postMessage calls produce N native dispatches (no coalescing)', () => {
  const spy = createSpy()
  const sandbox = makeIosSandbox(spy)
  evaluate(iosBridgeScript, sandbox)

  const messages = ['one', 'two', 'three']
  for (const m of messages) {
    sandbox[BRIDGE_NAME]?.postMessage?.(m)
  }

  assert.equal(spy.calls.length, messages.length)
  assert.deepEqual(spy.calls, messages)
})

test('re-evaluating the script does NOT replace the postMessage function reference (idempotent install)', () => {
  // Idempotence preserves any page-author shim and any captured function
  // references if the script runs again.
  const spy = createSpy()
  const sandbox = makeIosSandbox(spy)

  evaluate(iosBridgeScript, sandbox)
  const wiredOnce = sandbox[BRIDGE_NAME]?.postMessage
  assert.equal(typeof wiredOnce, 'function')

  evaluate(iosBridgeScript, sandbox)
  assert.equal(
    sandbox[BRIDGE_NAME]?.postMessage,
    wiredOnce,
    're-evaluation must NOT replace the postMessage function reference'
  )

  sandbox[BRIDGE_NAME]?.postMessage?.('after-reinject')
  assert.equal(spy.calls.length, 1)
  assert.equal(spy.calls[0], 'after-reinject')
})

test('page-author preinstalled postMessage is preserved verbatim', () => {
  const authorSpy = createSpy()
  const nativeSpy = createSpy()

  const authorPostMessage = (d: unknown) => authorSpy.postMessage(d)

  const sandbox: IosBridgeSandbox = {
    webkit: {
      messageHandlers: {
        [BRIDGE_NAME]: { postMessage: nativeSpy.postMessage },
      },
    },
    [BRIDGE_NAME]: { postMessage: authorPostMessage },
  }

  evaluate(iosBridgeScript, sandbox)

  assert.equal(
    sandbox[BRIDGE_NAME]?.postMessage,
    authorPostMessage,
    "the script must NOT replace the page-author's postMessage shim"
  )

  sandbox[BRIDGE_NAME]?.postMessage?.('routed-to-author')
  assert.equal(authorSpy.calls.length, 1)
  assert.equal(authorSpy.calls[0], 'routed-to-author')
  assert.equal(
    nativeSpy.calls.length,
    0,
    'native sink must NOT be hit when a page-author shim owns postMessage'
  )
})

test('pre-existing window.ReactNativeWebView object (page-author config) is preserved when postMessage is missing', () => {
  // The bridge must augment — not replace — when the page author has
  // attached config to the object before injection.
  const spy = createSpy()
  const sandbox: IosBridgeSandbox & {
    [BRIDGE_NAME]: { customConfig: number; postMessage?: never }
  } = {
    webkit: {
      messageHandlers: {
        [BRIDGE_NAME]: { postMessage: spy.postMessage },
      },
    },
    [BRIDGE_NAME]: { customConfig: 42 },
  }

  evaluate(iosBridgeScript, sandbox)

  assert.equal(
    sandbox[BRIDGE_NAME].customConfig,
    42,
    'page-author config on window.ReactNativeWebView must be preserved'
  )
  assert.equal(
    typeof (sandbox[BRIDGE_NAME] as { postMessage?: unknown }).postMessage,
    'function',
    'the missing postMessage must be installed alongside the preserved config'
  )
  ;(sandbox[BRIDGE_NAME] as { postMessage: (d: string) => void }).postMessage(
    'cfg'
  )
  assert.equal(spy.calls.length, 1)
  assert.equal(spy.calls[0], 'cfg')
})

test('iOS: a missing window.webkit chain is silently absorbed (no page-side TypeError)', () => {
  const sandbox: IosBridgeSandbox = {}
  evaluate(iosBridgeScript, sandbox)

  assert.doesNotThrow(() => {
    sandbox[BRIDGE_NAME]?.postMessage?.('x')
  }, 'a missing native sink must NOT throw into the page')
})
