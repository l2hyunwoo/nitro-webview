import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path: string): string =>
  readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

/** Page script stored in a `<name>: String = """..."""` literal of a native file. */
function literal(path: string, name: string): string {
  const script = read(path).match(
    new RegExp(`${name}: String =\\s*"""([\\s\\S]*?)"""`)
  )?.[1]
  assert.ok(script, `${name} must stay a plain string literal in ${path}`)
  return script
}

const swift = 'ios/WebViewEngine.swift'
const kotlin =
  'android/src/main/java/io/github/l2hyunwoo/nitro/webview/WebViewEngine.kt'

/** Android has no bridge script: the native object is `window.ReactNativeWebView` itself. */
export const iosBridgeScript = literal(swift, 'bridgeBootstrapScript')
export const historyShimScripts = {
  ios: literal(swift, 'historyShimScript'),
  android: literal(kotlin, 'HISTORY_SHIM_SCRIPT'),
}

/** Run a page script with `sandbox` as its `window`. */
export function evaluate(script: string, sandbox: object): void {
  // eslint-disable-next-line no-new-func
  new Function('window', script)(sandbox)
}
