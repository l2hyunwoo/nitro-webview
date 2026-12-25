import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { compileFunction } from 'node:vm'

import { originMatches } from '../originWhitelist.ts'

// The example declares the Babel preset that compiles React Native's Flow sources.
const exampleRequire = createRequire(
  new URL('../../../../example/package.json', import.meta.url)
)

function loadReactNativeURL(): typeof URL {
  const babel = exampleRequire('@babel/core')
  const root = path.dirname(exampleRequire.resolve('react-native/package.json'))
  const load = (name: string): Record<string, unknown> => {
    if (name === './NativeBlobModule')
      return { __esModule: true, default: null }
    if (!name.startsWith('./')) return exampleRequire(name)
    const filename = path.join(root, 'Libraries/Blob', `${name}.js`)
    const { code } = babel.transformSync(readFileSync(filename, 'utf8'), {
      filename,
      babelrc: false,
      configFile: false,
      presets: [exampleRequire.resolve('@react-native/babel-preset')],
    })
    const exports = {}
    compileFunction(code, ['require', 'exports'])(load, exports)
    return exports
  }
  return load('./URL').URL as typeof URL
}

// Node's URL hides differences from the URL that React Native installs in apps.
describe('originMatches with the React Native URL', () => {
  const nodeURL = globalThis.URL
  before(() => {
    globalThis.URL = loadReactNativeURL()
  })
  after(() => {
    globalThis.URL = nodeURL
  })

  for (const [url, expected] of [
    ['https://evil.com/@api.example.com', false],
    ['https://evil.com/?next=@api.example.com', false],
    ['https://evil.com/#@api.example.com', false],
    ['https://api.example.com/', true],
    ['https://api.example.com/@evil.com', true],
    ['https://api.example.com/?t=a:99', true],
  ] as const) {
    it(`checks the real host of ${url}`, () => {
      assert.equal(originMatches(url, ['https://*.example.com']), expected)
    })
  }
})
