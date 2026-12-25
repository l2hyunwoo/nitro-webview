// Compiled against the packed package by scripts/check-package.mjs.
import { createRef } from 'react'
import {
  NitroWebView,
  createOriginWhitelistGuard,
  type NitroWebViewMethods,
  type NitroWebViewProps,
  type NitroWebViewType,
  type OnShouldStartLoadWithRequest,
} from '@nitro-webview/nitro-ui'

const decide: OnShouldStartLoadWithRequest = async (event) =>
  event.url.startsWith('https:')

const view = createRef<NitroWebViewType>()
export const methods = view.current satisfies NitroWebViewMethods | null

export const props: NitroWebViewProps = {
  source: { uri: 'https://example.com' },
  onShouldStartLoadWithRequest: createOriginWhitelistGuard(undefined, decide),
}

export const views = [
  <NitroWebView
    key="events"
    {...props}
    ref={view}
    onLoad={(event) => {
      event.nativeEvent.url satisfies string
    }}
    onMessage={(event) => {
      event.nativeEvent.data satisfies string
    }}
    onError={(event) => {
      event.nativeEvent.description satisfies string
    }}
  />,
  <NitroWebView
    key="wrong event"
    {...props}
    // @ts-expect-error - A callback must receive the documented event.
    onMessage={(event: number) => {
      event.toFixed()
    }}
  />,
  <NitroWebView
    key="wrong decision"
    {...props}
    // @ts-expect-error - Navigation decisions must resolve to booleans.
    onShouldStartLoadWithRequest={async () => 'allow'}
  />,
]
