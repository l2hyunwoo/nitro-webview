import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { originMatches } from '../originWhitelist.ts'

/**
 * Compares origins with the WHATWG URL parser, which browsers follow, on
 * generated URLs. A URL that the browser opens on one origin must never pass
 * the allowlist of another origin.
 *
 *   ORIGIN_URLS=700000 ORIGIN_SEED=2 yarn test     Wider check
 */
const COUNT = Number(process.env.ORIGIN_URLS ?? 60_000)
const SEED = Number(process.env.ORIGIN_SEED ?? 1)

// prettier-ignore
const parts = {
  before: ['', '', '', '', '', ' ', '\t', '\0', '\ufeff'],
  scheme: ['http', 'https', 'HTTP', 'HtTpS', 'http', 'https', 'ftp', 'ws', 'javascript', 'data', 'file', 'about', 'blob:https'],
  separator: ['://', '://', '://', '://', ':/', ':', ':\\\\', ':///', '://\\', ':/\\', '://\t', ':\n//', ':////'],
  host: ['example.com', 'EXAMPLE.com', 'api.example.com', 'evil.test', 'example.com.', '127.0.0.1', '127.1', '0x7f.1', '2130706433', '[::1]', '[0:0:0:0:0:0:0:1]', '[::ffff:127.0.0.1]', 'localhost', 'xn--bcher-kva.de', 'bücher.de', 'faß.de', '', 'a_b'],
  insert: ['@', '/', '\\', '#', '?', ':', '%2f', '%23', '%40', '%2e', '%00', '.', '\u3002', '\uff0f', '\uff20', '\uff0e', '\u00ad', '\u200d', '\u2044', '\u212a', '\u0130', '\ufeff', '\t', '\n', '\r', ' ', '\0', '\x7f', '\x85', '\u2028', '*', '[', ']', '|', '<', '"', 'user:pw@', 'user@', '@evil.test', '.example.com', 'example.com', 'evil.test', 'ſ', 'ⅷ', '\ud800', '😀', '&', ';', '%', '^'],
  port: ['', '', '', ':80', ':443', ':8080', ':0', ':00443', ':65535', ':65536', ':99999999999999999999999', ':', ':a', ':-1', ':+80', ':4 43', ':８０'],
  after: ['', '/', '/path', '?q', '#f', '/@example.com', '?@example.com', '#@example.com', '\\@example.com', '/..//example.com'],
}
const patterns = [
  'http://example.com',
  'https://example.com',
  'http://*.example.com',
  'https://*.example.com',
  'https://example.com:8080',
  'http://127.0.0.1',
  'http://localhost',
  'http://[::1]',
  'http://*',
  'https://*',
]

/* eslint-disable no-bitwise */
function createRandom(seed: number) {
  // mulberry32: every seed gives 2^32 values before it repeats.
  return (limit: number) => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) % limit
  }
}
/* eslint-enable no-bitwise */

function* generatedUrls(count: number, seed: number) {
  const random = createRandom(seed)
  const pick = (values: string[]) => values[random(values.length)]!
  for (let i = 0; i < count; i++) {
    let host = pick(parts.host)
    for (let changes = random(4); changes > 0; changes--) {
      const at = random(3) === 0 ? random(host.length + 1) : host.length
      host = host.slice(0, at) + pick(parts.insert) + host.slice(at)
    }
    yield pick(parts.before) +
      pick(parts.scheme) +
      pick(parts.separator) +
      host +
      pick(parts.port) +
      pick(parts.after)
  }
}

function browserOrigin(url: string): string | null {
  try {
    const { origin, protocol, host } = new URL(url)
    return origin === 'null' ? `${protocol}//${host}` : origin
  } catch {
    return null
  }
}

function patternAllows(pattern: string, origin: string) {
  const [before, after] = pattern.split('*')
  return after === undefined
    ? origin === pattern
    : origin.length >= pattern.length - 1 &&
        origin.startsWith(before!) &&
        origin.endsWith(after)
}

describe('originMatches — generated URLs', () => {
  it('never allows a URL that the browser opens on another origin', () => {
    const seen = new Set<string>()
    let allowed = 0
    for (const url of generatedUrls(COUNT, SEED)) {
      seen.add(url)
      const origin = browserOrigin(url)
      // The browser does not load a URL that it cannot parse.
      if (origin === null) continue
      for (const pattern of patterns) {
        if (!originMatches(url, [pattern])) continue
        allowed++
        assert.ok(
          patternAllows(pattern, origin),
          `${pattern} allows ${JSON.stringify(url)}, which opens ${origin}`
        )
      }
    }
    assert.ok(seen.size > COUNT * 0.9, 'the generator repeats itself')
    assert.ok(allowed > COUNT / 100, 'too few URLs reach the comparison')
  })

  it('allows every web origin that the browser reports, by its own name', () => {
    for (const url of generatedUrls(COUNT, SEED)) {
      const origin = browserOrigin(url)
      if (origin === null || !/^https?:/.test(origin)) continue
      assert.equal(originMatches(origin, [origin]), true, origin)
      assert.equal(originMatches(`${origin}/path`, [origin]), true, origin)
    }
  })
})

describe('message origins that the native tests read', () => {
  it('have the origin that the browser gives them', () => {
    const cases: [string, string | null][] = JSON.parse(
      readFileSync(
        new URL(
          '../../android/src/test/resources/message-origins.json',
          import.meta.url
        ),
        'utf8'
      )
    )
    assert.ok(cases.length > 100)
    for (const [value, origin] of cases) {
      assert.equal(browserOrigin(value), origin, JSON.stringify(value))
    }
  })
})
