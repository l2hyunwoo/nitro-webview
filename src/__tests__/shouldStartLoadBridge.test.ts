import assert from 'node:assert/strict'
import { describe, it, mock } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { createShouldStartLoadBridge } from '../shouldStartLoadBridge.ts'
import { createOriginWhitelistGuard } from '../originWhitelist.ts'
import type { OnShouldStartLoadWithRequest } from '../originWhitelist.ts'
import type { ShouldStartLoadRequest } from '../specs/NitroWebView.nitro.ts'

const request: ShouldStartLoadRequest = {
  url: 'https://example.com/page',
  navigationType: 'click',
  isTopFrame: true,
  mainDocumentURL: 'https://example.com',
  hasTargetFrame: true,
}

describe('createShouldStartLoadBridge', () => {
  for (const value of [true, false]) {
    for (const async of [false, true]) {
      it(`forwards ${async ? 'async' : 'sync'} ${value} once with the original request`, async () => {
        let calls = 0
        const decisions: (boolean | undefined)[] = []
        const bridge = createShouldStartLoadBridge((event) => {
          calls += 1
          assert.equal(event, request)
          return async ? Promise.resolve(value) : value
        })
        await new Promise<void>((resolve) => {
          const result = bridge(request, {
            resolve(allow) {
              decisions.push(allow)
              resolve()
            },
          })
          assert.equal(result, undefined)
        })
        await setImmediate()
        assert.equal(calls, 1)
        assert.deepEqual(decisions, [value])
      })
    }
  }

  for (const failure of ['throw', 'reject']) {
    it(`blocks exactly once for a callback ${failure}`, async () => {
      const error = new Error('callback failed')
      const decisions: (boolean | undefined)[] = []
      const bridge = createShouldStartLoadBridge(() => {
        if (failure === 'throw') throw error
        return Promise.reject(error)
      })
      await new Promise<void>((resolve) => {
        bridge(request, {
          resolve(allow) {
            decisions.push(allow)
            resolve()
          },
        })
      })
      await setImmediate()
      assert.deepEqual(decisions, [false])
    })
  }

  it('keeps a pending JS Promise pending until it settles', async () => {
    let settle!: (value: boolean) => void
    const pending = new Promise<boolean>((resolve) => {
      settle = resolve
    })
    const decisions: (boolean | undefined)[] = []
    createShouldStartLoadBridge(() => pending)(request, {
      resolve(allow) {
        decisions.push(allow)
      },
    })
    await setImmediate()
    assert.deepEqual(decisions, [])
    settle(false)
    await setImmediate()
    assert.deepEqual(decisions, [false])
  })

  it('forwards an origin guard denial through the native resolver', async () => {
    const guard = createOriginWhitelistGuard(['https://allowed.example'])
    const allow = await new Promise<boolean | undefined>((resolve) => {
      createShouldStartLoadBridge(guard)(request, { resolve })
    })
    assert.equal(allow, false)
  })

  it('allows a listed origin through an origin guard', async () => {
    for (const inner of [undefined, () => true, async () => true]) {
      const guard = createOriginWhitelistGuard(['https://example.com'], inner)
      const allow = await new Promise<boolean | undefined>((resolve) => {
        createShouldStartLoadBridge(guard)(request, { resolve })
      })
      assert.equal(allow, true)
    }
  })

  it('blocks when the handler inside an origin guard throws', async () => {
    const guard = createOriginWhitelistGuard(['https://example.com'], () => {
      throw new Error('callback failed')
    })
    const allow = await new Promise<boolean | undefined>((resolve) => {
      createShouldStartLoadBridge(guard)(request, { resolve })
    })
    assert.equal(allow, false)
  })

  for (const value of [undefined, null, 0, 1, 'true', {}, []]) {
    it(`blocks a runtime ${JSON.stringify(value)} result`, async () => {
      const handler = (() => value) as unknown as OnShouldStartLoadWithRequest
      const allow = await new Promise<boolean | undefined>((resolve) => {
        createShouldStartLoadBridge(handler)(request, { resolve })
      })
      assert.equal(allow, false)
    })
  }

  it('blocks an async result that is not a boolean', async () => {
    for (const value of [undefined, 'true']) {
      const handler = (() =>
        Promise.resolve(value)) as unknown as OnShouldStartLoadWithRequest
      const allow = await new Promise<boolean | undefined>((resolve) => {
        createShouldStartLoadBridge(handler)(request, { resolve })
      })
      assert.equal(allow, false)
    }
  })

  it('settles the native resolver once even when a thenable settles repeatedly', async () => {
    const handler = (() => ({
      then(resolve: (value: boolean) => void, reject: (error: Error) => void) {
        resolve(false)
        resolve(true)
        reject(new Error('late rejection'))
      },
    })) as unknown as OnShouldStartLoadWithRequest
    const decisions: (boolean | undefined)[] = []
    createShouldStartLoadBridge(handler)(request, {
      resolve(allow) {
        decisions.push(allow)
      },
    })
    await setImmediate()
    assert.deepEqual(decisions, [false])
  })

  describe('development warnings', () => {
    const failure = new Error('callback failed')
    const cases: [string, () => unknown, RegExp | null][] = [
      ['true', () => true, null],
      ['false', async () => false, null],
      ['no value', () => undefined, /gave undefined instead of a boolean/],
      ['null', () => null, /gave null instead of a boolean/],
      ['an async string', async () => 'true', /gave string instead of/],
      ['a rejection', () => Promise.reject(failure), /rejected Promise/],
      [
        'a throw',
        () => {
          throw failure
        },
        /threw an error/,
      ],
    ]
    for (const dev of [true, false, undefined]) {
      for (const [name, handler, expected] of cases) {
        it(`${dev && expected ? 'warns once' : 'does not warn'} for ${name} when __DEV__ is ${dev}`, async () => {
          const scope = globalThis as { __DEV__?: boolean }
          scope.__DEV__ = dev
          const warn = mock.method(console, 'warn', () => {})
          try {
            createShouldStartLoadBridge(
              handler as OnShouldStartLoadWithRequest
            )(request, { resolve() {} })
            await setImmediate()
            const calls = warn.mock.calls.map((call) => call.arguments)
            assert.equal(calls.length, dev && expected ? 1 : 0)
            if (calls[0] && expected) {
              assert.match(calls[0][0], expected)
              assert.ok(calls[0][0].includes(request.url))
              assert.doesNotMatch(calls[0][0], /blocked/i)
              if (/throw|rejection/.test(name))
                assert.equal(calls[0][1], failure)
            }
          } finally {
            warn.mock.restore()
            delete scope.__DEV__
          }
        })
      }
    }

    const urls: [string, string][] = [
      [
        'https://user:pw@a.test:8443/cb?code=SECRET&x=1#access_token=TOK',
        'https://a.test:8443/cb',
      ],
      ['https://a.test?code=SECRET', 'https://a.test'],
      ['https://a.test#TOK', 'https://a.test'],
      ['https://a.test/@name?next=https://b.test', 'https://a.test/@name'],
      ['https://user@pw@a.test/', 'https://a.test/'],
      ['myapp://callback?token=SECRET', 'myapp://callback'],
      ['data:text/html,<p>SECRET</p>', 'a data: URL'],
      ['mailto:user@a.test', 'a mailto: URL'],
      ['SECRET', 'an unknown URL'],
    ]
    for (const [url, shown] of urls) {
      it(`shows ${shown} for ${url}`, async () => {
        const scope = globalThis as { __DEV__?: boolean }
        scope.__DEV__ = true
        const warn = mock.method(console, 'warn', () => {})
        try {
          createShouldStartLoadBridge(
            (() => undefined) as unknown as OnShouldStartLoadWithRequest
          )({ ...request, url }, { resolve() {} })
          await setImmediate()
          assert.deepEqual(
            warn.mock.calls.map((call) => call.arguments),
            [
              [
                `[NitroWebView] onShouldStartLoadWithRequest gave undefined instead of a boolean for ${shown}. Return true to open the page or false to block it.`,
              ],
            ]
          )
        } finally {
          warn.mock.restore()
          delete scope.__DEV__
        }
      })
    }
  })
})
