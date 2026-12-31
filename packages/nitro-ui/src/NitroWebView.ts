import {
  createElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type Ref,
} from 'react'
import { Platform } from 'nitro-ui-core'
import {
  registerView,
  viewPropsSetters,
  type SharedViewProps,
} from 'nitro-ui-renderer'
import {
  NitroWebView as NativeNitroWebView,
  type NitroWebViewProps as NativeProps,
} from './specs/NitroWebView.nitro'
import type { OnShouldStartLoadWithRequest } from './originWhitelist'
import { createShouldStartLoadBridge } from './shouldStartLoadBridge'
import { patchAndroidPostMessage } from './bridgeScript'

/** WebView props. Event handlers are plain functions. */
export interface NitroWebViewProps extends Omit<
  NativeProps,
  'onShouldStartLoadWithRequest'
> {
  onShouldStartLoadWithRequest?: OnShouldStartLoadWithRequest
}

/** The ref value: imperative methods, props and the NitroUI view API. */
export type NitroWebViewType = Omit<NativeNitroWebView, 'dropView'>

type HostProps = Partial<NativeProps> & Omit<SharedViewProps, 'children'>

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    NitroWebView: { view: NativeNitroWebView; props: HostProps }
  }
}

// Record<keyof NativeProps, true> makes TypeScript reject a missing or unknown prop.
const nativeProps: Record<keyof NativeProps, true> = {
  allowedMessageOrigins: true,
  mediaCapturePermissionOrigins: true,
  geolocationPermissionOrigins: true,
  source: true,
  defaultHeaders: true,
  userAgent: true,
  javaScriptEnabled: true,
  domStorageEnabled: true,
  cacheEnabled: true,
  incognito: true,
  scrollEnabled: true,
  bounces: true,
  scalesPageToFit: true,
  mediaPlaybackRequiresUserAction: true,
  allowsInlineMediaPlayback: true,
  allowsBackForwardNavigationGestures: true,
  allowFileAccess: true,
  thirdPartyCookiesEnabled: true,
  sharedCookiesEnabled: true,
  injectedJavaScript: true,
  injectedJavaScriptBeforeContentLoaded: true,
  onLoadStart: true,
  onLoad: true,
  onLoadProgress: true,
  onLoadEnd: true,
  onNavigationStateChange: true,
  onMessage: true,
  onError: true,
  onShouldStartLoadWithRequest: true,
  interceptSubframeNavigation: true,
  onOpenWindow: true,
  onFileDownload: true,
  onHttpError: true,
  onRenderProcessGone: true,
  onScroll: true,
}

const NitroWebViewHost = registerView(
  'NitroWebView',
  () => new NativeNitroWebView(),
  {
    ...viewPropsSetters,
    ...Object.fromEntries(
      Object.keys(nativeProps).map((name) => [
        name,
        (view: Record<string, unknown>, value: unknown) => {
          view[name] = value
        },
      ])
    ),
  }
)

type ComponentProps = NitroWebViewProps &
  Omit<SharedViewProps, 'children'> & {
    ref?: Ref<NitroWebViewType>
  }

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') ref(value)
  else if (ref) ref.current = value
}

/** NitroUI component for the Nitro-backed WebView. The ref is the native view. */
export function NitroWebView({
  ref,
  onShouldStartLoadWithRequest,
  ...props
}: ComponentProps) {
  const instance = useRef<NativeNitroWebView | null>(null)
  const setRef = useCallback(
    (view: NativeNitroWebView | null) => {
      instance.current = view
      if (view && Platform.OS === 'android') patchAndroidPostMessage(view)
      assignRef(ref, view)
    },
    [ref]
  )
  // NitroUI never drops views itself; release the WebView when the component unmounts.
  useEffect(() => {
    const view = instance.current
    return () => view?.dropView()
  }, [])
  const nativeShouldStart = useMemo(
    () =>
      onShouldStartLoadWithRequest &&
      createShouldStartLoadBridge(onShouldStartLoadWithRequest),
    [onShouldStartLoadWithRequest]
  )
  return createElement(NitroWebViewHost, {
    ...props,
    ref: setRef,
    onShouldStartLoadWithRequest: nativeShouldStart,
  })
}
