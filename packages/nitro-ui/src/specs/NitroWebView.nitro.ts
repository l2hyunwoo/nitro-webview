import { Android, iOS } from 'nitro-core'
import type { View } from 'nitro-ui-renderer/hybrids'

import type { WebViewSource } from './WebViewSource'
import type {
  ShouldStartLoadRequest,
  ShouldStartLoadDecision,
  WebViewNavigationState,
  WebViewLoadEvent,
  WebViewLoadProgressEvent,
  WebViewMessageEvent,
  NitroWebViewErrorEvent,
  NitroWebViewHttpErrorEvent,
  NitroWebViewRenderProcessGoneEvent,
  NitroWebViewScrollEvent,
  NitroWebViewMethods,
  Cookie,
  FileDownloadEvent,
  OpenWindowEvent,
} from './WebViewTypes'

export type { HtmlSource, UriSource, WebViewSource } from './WebViewSource'
export type {
  WebViewNavigationType,
  ShouldStartLoadRequest,
  ShouldStartLoadDecision,
  WebViewNavigationState,
  WebViewLoadEvent,
  WebViewLoadProgressNativeEvent,
  WebViewLoadProgressEvent,
  WebViewMessageNativeEvent,
  WebViewMessageEvent,
  NitroWebViewErrorNativeEvent,
  NitroWebViewErrorEvent,
  WebViewErrorEvent,
  WebViewPoint,
  NitroWebViewHttpErrorNativeEvent,
  NitroWebViewHttpErrorEvent,
  NitroWebViewRenderProcessGoneNativeEvent,
  NitroWebViewRenderProcessGoneEvent,
  NitroWebViewScrollNativeEvent,
  NitroWebViewScrollEvent,
  NitroWebViewMethods,
  Cookie,
  FileDownload,
  FileDownloadEvent,
  OpenWindowNativeEvent,
  OpenWindowEvent,
} from './WebViewTypes'

/**
 * The native NitroUI view behind `NitroWebView`. Props, events and methods
 * match `@nitro-webview/react-native`; see its documentation for each member.
 */
@iOS({ language: 'swift', implementation: { className: 'HybridNitroWebView' } })
@Android({
  language: 'kotlin',
  implementation: { className: 'HybridNitroWebView' },
})
export declare class NitroWebView extends View implements NitroWebViewMethods {
  public constructor()
  allowedMessageOrigins?: string[]
  mediaCapturePermissionOrigins?: string[]
  geolocationPermissionOrigins?: string[]
  source: WebViewSource
  defaultHeaders?: Record<string, string>
  userAgent?: string
  javaScriptEnabled?: boolean
  domStorageEnabled?: boolean
  cacheEnabled?: boolean
  incognito?: boolean
  scrollEnabled?: boolean
  bounces?: boolean
  scalesPageToFit?: boolean
  mediaPlaybackRequiresUserAction?: boolean
  allowsInlineMediaPlayback?: boolean
  allowsBackForwardNavigationGestures?: boolean
  allowFileAccess?: boolean
  thirdPartyCookiesEnabled?: boolean
  sharedCookiesEnabled?: boolean
  injectedJavaScript?: string
  injectedJavaScriptBeforeContentLoaded?: string
  onLoadStart?: (event: WebViewLoadEvent) => void
  onLoad?: (event: WebViewLoadEvent) => void
  onLoadProgress?: (event: WebViewLoadProgressEvent) => void
  onLoadEnd?: (event: WebViewLoadEvent) => void
  onNavigationStateChange?: (state: WebViewNavigationState) => void
  onMessage?: (event: WebViewMessageEvent) => void
  onError?: (event: NitroWebViewErrorEvent) => void
  onShouldStartLoadWithRequest?: (
    event: ShouldStartLoadRequest,
    decision: ShouldStartLoadDecision
  ) => void
  interceptSubframeNavigation?: boolean
  onOpenWindow?: (event: OpenWindowEvent) => void
  onFileDownload?: (event: FileDownloadEvent) => void
  onHttpError?: (event: NitroWebViewHttpErrorEvent) => void
  onRenderProcessGone?: (event: NitroWebViewRenderProcessGoneEvent) => void
  onScroll?: (event: NitroWebViewScrollEvent) => void
  goBack(): void
  goForward(): void
  reload(): void
  stopLoading(): void
  evaluateJavaScript(code: string): Promise<string>
  injectJavaScript(code: string): void
  postMessage(data: string): void
  getCookies(url: string): Promise<Cookie[]>
  setCookie(url: string, cookie: Cookie): Promise<void>
  clearCookies(): Promise<void>
  clearCache(): Promise<void>
  clearHistory(): Promise<void>
  requestFocus(): Promise<void>
  /** Releases the WebView. The component calls it on unmount; the view is unusable after it. */
  dropView(): void
}

/** Props of the native view, matching the props type nitrogen generates for React Native. */
export type NitroWebViewProps = Omit<
  NitroWebView,
  keyof View | keyof NitroWebViewMethods | 'dropView'
>

export * from '#nitro/NitroWebView'
