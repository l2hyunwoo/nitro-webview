import type { Cookie, NitroWebViewMethods } from '@nitro-webview/nitro-ui'

// Same inputs and verdict rules as the React Native smoke (example/src/smoke.tsx).
type Member = Extract<keyof NitroWebViewMethods, string>

const CALL_TIMEOUT_MS = 5000
export const LOAD_TIMEOUT_MS = 20000
// Keeps each log line below the iOS unified-log and logcat truncation limits.
const CHUNK = 800
// Inline HTML with a base URL: nothing is fetched, so results do not depend on the network.
// The file inputs are for the manual file chooser and camera checks; the smoke does not touch them.
const BASE_URL = 'https://example.com/'
const ON_PICK =
  "window.ReactNativeWebView.postMessage('picked:' + this.files[0].name + ' ' + this.files[0].size)"
export const SOURCE = {
  html:
    '<!doctype html><html><head><title>smoke</title><meta name="viewport" content="width=device-width"></head>' +
    `<body><p>smoke</p><input id="file" type="file" onchange="${ON_PICK}">` +
    `<p><input id="photo" type="file" accept="image/*" capture onchange="${ON_PICK}"></p></body></html>`,
  baseUrl: BASE_URL,
}
const COOKIE: Cookie = { name: 'smoke', value: '1', path: '/' }

// Every ref method, called once in this order with these fixed arguments.
// setCookie runs before getCookies so the read is deterministic; reload runs last.
const MEMBERS: Record<Member, readonly unknown[]> = {
  clearCookies: [],
  setCookie: [BASE_URL, COOKIE],
  getCookies: [BASE_URL],
  evaluateJavaScript: ['document.title'],
  injectJavaScript: ['window.__smoke = 1; true;'],
  postMessage: ['smoke'],
  clearCache: [],
  clearHistory: [],
  goBack: [],
  goForward: [],
  requestFocus: [],
  stopLoading: [],
  reload: [],
}

function stableJson(value: unknown): string {
  return (
    JSON.stringify(value, (_key, v) =>
      v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, v[k]])
          )
        : v
    ) ?? 'null'
  )
}

let pass = 0
let fail = 0

export function report(
  item: string,
  mode: 'sync' | 'async',
  ok: boolean,
  ms: number,
  payload: unknown
) {
  if (ok) pass++
  else fail++
  const json = stableJson(payload)
  console.info(
    `SMOKE nitro-ui ${item} ${mode} ${ok ? 'ok' : 'fail'} ${ms.toFixed(2)} ${json.slice(0, CHUNK)}`
  )
  for (let i = CHUNK; i < json.length; i += CHUNK) {
    console.info(`SMOKE+ nitro-ui ${item} ${json.slice(i, i + CHUNK)}`)
  }
}

// First line only: Android errors carry a stack trace.
export const errorMessage = (e: unknown) =>
  (e instanceof Error ? e.message : String(e)).split('\n')[0]!

export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`timeout after ${ms}ms`)), ms)
    }),
  ]).finally(() => clearTimeout(timer))
}

async function callMember(view: NitroWebViewMethods, name: Member) {
  const fn = view[name] as (...a: unknown[]) => unknown
  const start = Date.now()
  let value: unknown
  try {
    value = fn.apply(view, MEMBERS[name] as unknown[])
  } catch (e) {
    report(name, 'sync', false, Date.now() - start, { error: errorMessage(e) })
    return
  }
  // A blocked JS thread can delay the timeout timer, so check the elapsed time too.
  const reportOk = (mode: 'sync' | 'async', result: unknown) => {
    const ms = Date.now() - start
    report(name, mode, ms <= CALL_TIMEOUT_MS, ms, { value: result })
  }
  if (!(value instanceof Promise)) {
    reportOk('sync', value)
    return
  }
  try {
    reportOk('async', await withTimeout(value, CALL_TIMEOUT_MS))
  } catch (e) {
    report(name, 'async', false, Date.now() - start, { error: errorMessage(e) })
  }
}

export async function runMembers(view: NitroWebViewMethods) {
  for (const name of Object.keys(MEMBERS) as Member[]) {
    await callMember(view, name)
  }
}

export function summary(): string {
  const done = `SMOKE DONE pass=${pass} fail=${fail}`
  console.info(done)
  return done
}
