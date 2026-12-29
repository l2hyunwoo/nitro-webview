// Smoke runner for scripts/smoke.sh, bundled through index.smoke.js.
import { useEffect, useRef, useState } from 'react'
import { Platform, StyleSheet, Text, View } from 'react-native'
import {
  callback,
  createOriginWhitelistGuard,
  NitroWebView,
} from '@nitro-webview/react-native'
import type {
  Cookie,
  NitroWebViewErrorEvent,
  NitroWebViewMethods,
  WebViewLoadEvent,
  WebViewSource,
} from '@nitro-webview/react-native'
import {
  eventProps,
  recordError,
  recordLoad,
  runEvents,
} from '../../scripts/smoke-events'

type Member = Extract<keyof NitroWebViewMethods, string>

const CALL_TIMEOUT_MS = 5000
const LOAD_TIMEOUT_MS = 20000
// Keeps each log line below the iOS unified-log and logcat truncation limits.
const CHUNK = 800
// Inline HTML with a base URL: nothing is fetched, so results do not depend on the network.
const BASE_URL = 'https://example.com/'
const SOURCE: WebViewSource = {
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
  const start = Date.now()
  let value: unknown
  try {
    value = fn.apply(view, MEMBERS[name] as unknown[])
  } catch (e) {
    report(name, 'sync', false, Date.now() - start, {
      error: errorMessage(e),
    })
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
    report(name, 'async', false, Date.now() - start, {
      error: errorMessage(e),
    })
  }
}

export default function SmokeApp() {
  const [done, setDone] = useState(false)
  const [source, setSource] = useState(SOURCE)
  const [changedProps, setChangedProps] = useState({})
  const [mounted, setMounted] = useState(true)
  const view = useRef<NitroWebViewMethods | null>(null)
  // onLoad fires only after a successful main-document load; onLoadEnd also fires on failure.
  const loaded = useRef<(event: WebViewLoadEvent) => void>(() => {})
  const failed = useRef<(event: NitroWebViewErrorEvent) => void>(() => {})
  const loadPromise = useRef(
    new Promise<WebViewLoadEvent>((resolve, reject) => {
      loaded.current = resolve
      failed.current = (event) =>
        reject(new Error(`onError ${stableJson(event.nativeEvent)}`))
    })
  ).current
  const mountedAt = useRef(Date.now()).current

  useEffect(() => {
    ;(async () => {
      // The `load` item: the inline page fires onLoad and the ref is set.
      try {
        const event = await withTimeout(loadPromise, LOAD_TIMEOUT_MS)
        const { url, title } = event.nativeEvent
        report('load', 'async', !!view.current, Date.now() - mountedAt, {
          url,
          title,
          ref: !!view.current,
        })
      } catch (e) {
        report('load', 'async', false, Date.now() - mountedAt, {
          error: errorMessage(e),
        })
      }
      if (view.current) {
        for (const name of Object.keys(MEMBERS) as Member[]) {
          await callMember(view.current, name)
        }
        await runEvents(
          Platform.OS,
          view.current,
          setSource,
          report,
          (action) => console.log(`SMOKE rn host ${action}`),
          createOriginWhitelistGuard,
          (name, value) =>
            setChangedProps((props) => ({ ...props, [name]: value })),
          () => setMounted(false)
        )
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
      {mounted && (
        <NitroWebView
          style={styles.webview}
          {...eventProps}
          {...changedProps}
          source={source}
          hybridRef={callback((value: NitroWebViewMethods) => {
            view.current = value
          })}
          onLoad={callback((event: WebViewLoadEvent) => {
            recordLoad(event)
            loaded.current(event)
          })}
          onError={callback((event: NitroWebViewErrorEvent) => {
            recordError(event)
            failed.current(event)
          })}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingTop: 80 },
  label: { textAlign: 'center' },
  webview: { flex: 1 },
})
