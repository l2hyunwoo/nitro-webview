import test from 'node:test'
import assert from 'node:assert/strict'

import { isHtmlSource, isUriSource } from '../sourceGuards.ts'
import type { WebViewSource } from '../specs/WebViewSource.ts'

const uri: WebViewSource = { uri: 'https://example.com' }
const html: WebViewSource = { html: '<p>hi</p>', baseUrl: 'https://x.test' }

test('isUriSource accepts only a source with a non-empty uri', () => {
  assert.equal(isUriSource(uri), true)
  assert.equal(isUriSource(html), false)
  assert.equal(isUriSource({ uri: '' }), false)
  assert.equal(isUriSource({} as WebViewSource), false)
})

test('isHtmlSource accepts only a source with a string html', () => {
  assert.equal(isHtmlSource(html), true)
  assert.equal(isHtmlSource({ html: '' }), true)
  assert.equal(isHtmlSource(uri), false)
  assert.equal(isHtmlSource({ html: 42 } as unknown as WebViewSource), false)
  assert.equal(isHtmlSource({} as WebViewSource), false)
})
