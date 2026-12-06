import { useEffect, useRef, useState } from 'react'
import { Text, View } from 'nitro-ui-renderer'
import {
  NitroWebView,
  type NitroWebViewErrorEvent,
  type NitroWebViewType,
  type WebViewLoadEvent,
  type WebViewMessageEvent,
} from '@nitro-webview/nitro-ui'
import {
  LOAD_TIMEOUT_MS,
  SOURCE,
  errorMessage,
  report,
  runMembers,
  withTimeout,
} from './smoke'

export function App() {
  const [status, setStatus] = useState('running')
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
      if (view.current) setStatus(await runMembers(view.current))
      else setStatus('SMOKE DONE without a ref')
    })()
  }, [loadPromise, mountedAt])

  const onMessage = (event: WebViewMessageEvent) => {
    console.info(`NITROUI_MESSAGE ${event.nativeEvent.data}`)
    setStatus(event.nativeEvent.data)
  }

  return (
    <View layout={{ flex: 1, paddingTop: 80 }}>
      <Text>{status}</Text>
      <NitroWebView
        layout={{ flex: 1 }}
        ref={view}
        source={SOURCE}
        onLoad={(event) => loaded.current(event)}
        onError={(event) => failed.current(event)}
        onMessage={onMessage}
      />
    </View>
  )
}
