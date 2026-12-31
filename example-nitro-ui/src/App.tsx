import { useEffect, useRef, useState } from 'react'
import { Platform } from 'nitro-ui-core'
import { Text, View } from 'nitro-ui-renderer'
import {
  NitroWebView,
  createOriginWhitelistGuard,
  type NitroWebViewErrorEvent,
  type NitroWebViewType,
  type WebViewLoadEvent,
  type WebViewMessageEvent,
  type WebViewSource,
} from '@nitro-webview/nitro-ui'
import {
  LOAD_TIMEOUT_MS,
  SOURCE,
  errorMessage,
  report,
  runMembers,
  summary,
  withTimeout,
} from './smoke'
import {
  eventProps,
  recordError,
  recordLoad,
  runEvents,
} from '../../scripts/smoke-events'

export function App() {
  const [status, setStatus] = useState('running')
  const [source, setSource] = useState<WebViewSource>(SOURCE)
  const [changedProps, setChangedProps] = useState({})
  const [mounted, setMounted] = useState(true)
  const view = useRef<NitroWebViewType | null>(null)
  // onLoad fires only after a successful main-document load; onLoadEnd also fires on failure.
  const loaded = useRef<(event: WebViewLoadEvent) => void>(() => {})
  const failed = useRef<(event: NitroWebViewErrorEvent) => void>(() => {})
  const loadPromise = useRef(
    new Promise<WebViewLoadEvent>((resolve, reject) => {
      loaded.current = resolve
      failed.current = (event) =>
        reject(new Error(`onError ${JSON.stringify(event.nativeEvent)}`))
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
        await runMembers(view.current)
        await runEvents(
          Platform.OS,
          view.current,
          setSource,
          report,
          (action) => console.info(`SMOKE nitro-ui host ${action}`),
          createOriginWhitelistGuard,
          (name, value) =>
            setChangedProps((props) => ({ ...props, [name]: value })),
          () => setMounted(false)
        )
      }
      setStatus(summary())
    })()
  }, [loadPromise, mountedAt])

  const onMessage = (event: WebViewMessageEvent) => {
    eventProps.onMessage(event)
    console.info(`NITROUI_MESSAGE ${event.nativeEvent.data}`)
    // A long label would push the WebView away from the tap that smoke.sh sends.
    setStatus(event.nativeEvent.data.slice(0, 80))
  }

  return (
    <View layout={{ flex: 1, paddingTop: 80 }}>
      <Text>{status}</Text>
      {mounted && (
        <NitroWebView
          layout={{ flex: 1 }}
          ref={view}
          {...eventProps}
          {...changedProps}
          source={source}
          onLoad={(event) => {
            recordLoad(event)
            loaded.current(event)
          }}
          onError={(event) => {
            recordError(event)
            failed.current(event)
          }}
          onMessage={onMessage}
        />
      )}
    </View>
  )
}
