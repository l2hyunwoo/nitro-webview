// Smoke runner for scripts/smoke.sh. Metro serves this instead of App when
// started with NITRO_SMOKE=1 (see metro.config.js); the normal app is unchanged.
import { useEffect, useRef, useState } from 'react'
import { Platform, StyleSheet, Text, View } from 'react-native'
import { callback, NitroWebView } from 'nitro-webview'
import type {
  Cookie,
  NitroWebViewMethods,
  WebViewLoadEvent,
} from 'nitro-webview'

type Member = Extract<keyof NitroWebViewMethods, string>

const CALL_TIMEOUT_MS = 5000
const LOAD_TIMEOUT_MS = 20000
// Keeps each log line below the iOS unified-log and logcat truncation limits.
const CHUNK = 800
// Inline HTML with a base URL: nothing is fetched, so results do not depend on the network.
const BASE_URL = 'https://example.com/'
const SOURCE = {
  html: '<!doctype html><html><head><title>smoke</title></head><body><p>smoke</p></body></html>',
  baseUrl: BASE_URL,
}
const COOKIE: Cookie = { name: 'smoke', value: '1', path: '/' }

// Every ref method, called once in this order with these fixed arguments.
// Record<Member, ...> makes TypeScript reject a missing or unknown member.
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

function report(
  item: string,
  mode: 'sync' | 'async',
  ok: boolean,
  ms: number,
  payload: unknown
) {
  if (ok) pass++
  else fail++
  const json = stableJson(payload)
  console.log(
    `SMOKE rn ${item} ${mode} ${ok ? 'ok' : 'fail'} ${ms.toFixed(2)} ${json.slice(0, CHUNK)}`
  )
  for (let i = CHUNK; i < json.length; i += CHUNK) {
    console.log(`SMOKE+ rn ${item} ${json.slice(i, i + CHUNK)}`)
  }
}

// First line only: Android errors carry a stack trace.
const errorMessage = (e: unknown) =>
  (e instanceof Error ? e.message : String(e)).split('\n')[0]!

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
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
  const start = performance.now()
  let value: unknown
  try {
    value = fn.apply(view, MEMBERS[name] as unknown[])
  } catch (e) {
    report(name, 'sync', false, performance.now() - start, {
      error: errorMessage(e),
    })
    return
  }
  if (!(value instanceof Promise)) {
    report(name, 'sync', true, performance.now() - start, { value })
    return
  }
  try {
    const resolved = await withTimeout(value, CALL_TIMEOUT_MS)
    report(name, 'async', true, performance.now() - start, { value: resolved })
  } catch (e) {
    report(name, 'async', false, performance.now() - start, {
      error: errorMessage(e),
    })
  }
}

export default function SmokeApp() {
  const [done, setDone] = useState(false)
  const view = useRef<NitroWebViewMethods | null>(null)
  const loaded = useRef<(event: WebViewLoadEvent) => void>(() => {})
  const loadPromise = useRef(
    new Promise<WebViewLoadEvent>((resolve) => {
      loaded.current = resolve
    })
  ).current
  const mountedAt = useRef(performance.now()).current

  useEffect(() => {
    ;(async () => {
      // The `load` item: the inline page reaches onLoadEnd and the ref is set.
      try {
        const event = await withTimeout(loadPromise, LOAD_TIMEOUT_MS)
        const { url, title } = event.nativeEvent
        report('load', 'async', !!view.current, performance.now() - mountedAt, {
          url,
          title,
          ref: !!view.current,
        })
      } catch (e) {
        report('load', 'async', false, performance.now() - mountedAt, {
          error: errorMessage(e),
        })
      }
      if (view.current) {
        for (const name of Object.keys(MEMBERS) as Member[]) {
          await callMember(view.current, name)
        }
      }
      console.log(`SMOKE DONE pass=${pass} fail=${fail}`)
      setDone(true)
    })()
  }, [loadPromise, mountedAt])

  return (
    <View style={styles.root}>
      <Text style={styles.label}>
        SMOKE {Platform.OS} {done ? 'done' : 'running'}
      </Text>
      <NitroWebView
        style={styles.webview}
        source={SOURCE}
        hybridRef={callback((value: NitroWebViewMethods) => {
          view.current = value
        })}
        onLoadEnd={callback((event: WebViewLoadEvent) => loaded.current(event))}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingTop: 80 },
  label: { textAlign: 'center' },
  webview: { flex: 1 },
})
