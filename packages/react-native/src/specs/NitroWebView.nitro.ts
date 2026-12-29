import { Android, Apple, type HybridView } from 'react-native-nitro-modules'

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

@Apple({
  language: 'swift',
  implementation: { className: 'HybridNitroWebView' },
})
@Android({
  language: 'kotlin',
  implementation: { className: 'HybridNitroWebView' },
})
export declare class NitroWebView
  extends HybridView
  implements NitroWebViewMethods
{
  /** Exact HTTP(S) sender origins allowed to deliver onMessage. Omit to allow all;
   * [] denies all. Paths, credentials and wildcards are rejected. This is independent
   * of navigation. Android requires WEB_MESSAGE_LISTENER; unsupported or invalid
   * configuration emits NitroWebViewConfiguration and denies messages.
   */
  allowedMessageOrigins?: string[]

  /** Android only: exact HTTP(S) origins allowed to request camera/microphone.
   * Default denies all. No wildcards or paths. Android runtime consent is still required.
   * iOS ignores this prop and retains WKWebView's system permission prompts.
   */
  mediaCapturePermissionOrigins?: string[]
  /** Android only: exact HTTP(S) origins allowed to request location.
   * Default denies all; grants are not remembered by WebView. Accepts approximate location.
   * iOS ignores this prop and retains system permission prompts.
   */
  geolocationPermissionOrigins?: string[]

  /**
   * Content source for the WebView.
   * @see {@linkcode WebViewSource}
   */
  source: WebViewSource

  /**
   * Default HTTP headers applied to every main-frame navigation request
   * triggered by a `source` change. Per-request headers supplied via
   * `source.headers` override these on key conflict (case-insensitive on
   * both platforms). Duplicate logical keys within either map emit
   * NitroWebViewSource (-1) and prevent loading.
   *
   * Scope and limitations:
   *   - Only applied on main-frame navigation initiated by a `source`
   *     update. Redirects, link clicks, sub-frames, and sub-resource
   *     requests do not re-apply these headers.
   *   - Changing `defaultHeaders` alone does not trigger a navigation;
   *     update `source` to issue a new request with the new headers.
   *   - Header values are forwarded as-is to the underlying platform
   *     loader (WKWebView `URLRequest` / Android `WebView.loadUrl(url,
   *     additionalHttpHeaders)`).
   */
  defaultHeaders?: Record<string, string>

  /**
   * Overrides the User-Agent header for every request issued by the
   * WebView, including main-frame navigation, sub-frames, and
   * sub-resource fetches. Leaving this unset (or setting it to
   * `undefined` / empty string) keeps the platform default WebKit /
   * Chromium UA string.
   *
   * Forwarded to `WKWebView.customUserAgent` on iOS and
   * `WebSettings.userAgentString` on Android. Both platforms apply the
   * value immediately — subsequent navigations use it without
   * requiring a `source` update.
   */
  userAgent?: string

  /**
   * Enable JavaScript execution. Defaults to `true` (the file chooser needs
   * it; react-native-webview also defaults JS on).
   *
   *   - iOS: captured before the first load using allowsContentJavaScript.
   *     Remount with a new key to change it. When false, bridge/history/user
   *     scripts are not installed, evaluation rejects and injection is ignored.
   *   - Android (WebSettings): `WebSettings.javaScriptEnabled`, mutable
   *     anytime.
   *
   * Turning JS off disables the `window.ReactNativeWebView` message bridge,
   * `injectedJavaScript`, and the `<input type="file">` chooser.
   */
  javaScriptEnabled?: boolean

  /**
   * Enable DOM storage (`localStorage` / `sessionStorage`). Defaults to
   * `true`.
   *
   *   - Android (WebSettings): `WebSettings.domStorageEnabled`, mutable.
   *   - iOS (WKWebView): always on, no toggle - accepted for cross-platform
   *     source parity and ignored (no-op).
   */
  domStorageEnabled?: boolean

  /**
   * Enable the HTTP resource cache.
   *
   *   - Android (WebSettings): `true` → `WebSettings.cacheMode =
   *     LOAD_DEFAULT`; `false` → `LOAD_NO_CACHE`. Mutable anytime.
   *   - iOS (WKWebView): consumed as `URLRequest.cachePolicy` on the next
   *     `source`-triggered navigation - `false` uses
   *     `.reloadIgnoringLocalCacheData`, otherwise `.useProtocolCachePolicy`.
   *     WKWebView has no global cache switch, so this only affects
   *     `source`-initiated loads.
   */
  cacheEnabled?: boolean

  /**
   * Use a new, non-persistent data store on iOS. Defaults to false.
   * Captured before the first load; remount with a new key to change it.
   * Cannot be combined with sharedCookiesEnabled.
   * Android does not support isolated sessions: true emits a configuration
   * error and prevents source loading without clearing shared cookies.
   */
  incognito?: boolean

  /**
   * iOS-only. Enable user scrolling of the WebView contents. Defaults to
   * `true`.
   *
   *   - iOS (WKWebView): `webView.scrollView.isScrollEnabled`, mutable.
   *   - Android: no-op. react-native-webview does not implement scroll
   *     disabling on Android (an `OnTouchListener` that ate touch-move
   *     events would regress link taps / the file chooser), so this prop is
   *     accepted for source parity and ignored there.
   */
  scrollEnabled?: boolean

  /**
   * iOS-only. Control the bounce (rubber-band) effect when scrolling past
   * the content edges. Defaults to `true`.
   *
   *   - iOS (WKWebView): `webView.scrollView.bounces`, mutable.
   *   - Android: no-op (Android WebView uses overscroll glow, not bounce).
   */
  bounces?: boolean

  /**
   * Android-only. Legacy overview-mode / wide-viewport scaling. Defaults to
   * `false`.
   *
   *   - Android (WebSettings): sets both `WebSettings.loadWithOverviewMode`
   *     and `WebSettings.useWideViewPort` to the prop value.
   *   - iOS (WKWebView): no-op - WKWebView honors the page's own
   *     `<meta name="viewport">` and exposes no global scale toggle.
   */
  scalesPageToFit?: boolean

  /**
   * Require a user gesture before HTML5 media can play. Defaults to `true`
   * (react-native-webview parity - block autoplay).
   *
   *   - iOS (WKWebView): applied before the first page loads. This is an
   *     initial-only setting; change the component `key` to apply a new value.
   *   - Android (WebSettings): `WebSettings.mediaPlaybackRequiresUserGesture`,
   *     mutable anytime.
   */
  mediaPlaybackRequiresUserAction?: boolean

  /**
   * iOS-only. Play HTML5 video inline instead of forcing the native
   * fullscreen player. Defaults to `false` (WKWebView default).
   *
   *   - iOS (WKWebView): applied before the first page loads. The HTML video
   *     must also have `playsinline`. Change the component `key` to apply a
   *     new value after mounting.
   *   - Android: no-op (Android WebView already plays video inline).
   */
  allowsInlineMediaPlayback?: boolean

  /**
   * iOS-only. Enable the horizontal swipe gestures that navigate
   * back/forward in history. Defaults to `false` (WKWebView default).
   *
   *   - iOS (WKWebView): `webView.allowsBackForwardNavigationGestures`,
   *     mutable anytime.
   *   - Android: no-op (no system back/forward swipe on Android WebView).
   */
  allowsBackForwardNavigationGestures?: boolean

  /**
   * Android-only. Allow the WebView to open `file://` URLs. Defaults to
   * `false`. Applies to the next load.
   *
   *   - Android (WebSettings): `WebSettings.allowFileAccess`. App assets and
   *     resources (`file:///android_asset`, `file:///android_res`), file
   *     inputs and downloads work either way.
   *   - iOS (WKWebView): no-op - WKWebView has no such setting.
   */
  allowFileAccess?: boolean

  /**
   * Android-only. Accept third-party (cross-site) cookies for this WebView.
   *
   *   - Android (CookieManager): `CookieManager.setAcceptThirdPartyCookies(
   *     webView, value)` - scoped to THIS WebView, mutable anytime.
   *   - iOS (WKWebView): no-op - the third-party cookie policy is governed
   *     by the website data store / Intelligent Tracking Prevention, not a
   *     per-WebView boolean.
   */
  thirdPartyCookiesEnabled?: boolean

  /**
   * iOS-only. Import non-expired HTTPCookieStorage cookies into the chosen
   * WebView store once, before its first load. Same name/domain/path cookies
   * are overwritten by the imported cookies. Defaults to false. This is a
   * one-way import, not continuous synchronization. Remount to change it.
   * Cannot be combined with incognito. Android ignores this prop.
   */
  sharedCookiesEnabled?: boolean

  /** JavaScript auto-injected on every page load (fire-and-forget). */
  injectedJavaScript?: string

  /**
   * JavaScript injected **before** the page's own content/scripts run, on
   * every main-frame load (fire-and-forget). Use this for shims a page
   * expects to exist at startup (feature detection, `window` globals).
   * `injectedJavaScript` (above) runs at document-END instead.
   *
   * Timing guarantee (differs by platform — read carefully):
   *   - iOS (WKWebView): injected as a `WKUserScript` with
   *     `injectionTime = .atDocumentStart`, `forMainFrameOnly = true`.
   *     WebKit runs it after the document element exists but BEFORE any
   *     page script — a hard ordering guarantee.
   *   - Android (android.webkit.WebView): when the device's WebView supports
   *     the `DOCUMENT_START_SCRIPT` feature, injected via
   *     `WebViewCompat.addDocumentStartJavaScript` before `loadUrl` — the
   *     same before-any-page-script guarantee as iOS. On older WebViews
   *     lacking that feature it falls back to `WebView.evaluateJavascript`
   *     inside `WebViewClient.onPageStarted`, which is "early enough" for
   *     shim installation in practice but is NOT a strict
   *     before-first-script guarantee — a page whose very first inline
   *     `<script>` runs synchronously during initial parse can race it.
   *
   * Applied to the main frame only on both platforms. Changing this prop
   * takes effect on the next navigation (it is not re-run against the
   * currently-loaded page).
   */
  injectedJavaScriptBeforeContentLoaded?: string

  /** Fired when the WebView begins loading content. */
  onLoadStart?: (event: WebViewLoadEvent) => void

  /** Fired once on successful main-document completion, before onLoadEnd.
   * Transport failures and HTTP 4xx/5xx responses do not fire onLoad.
   */
  onLoad?: (event: WebViewLoadEvent) => void

  /** Native progress estimate (0..1). Updates may skip values; 1 is not success. */
  onLoadProgress?: (event: WebViewLoadProgressEvent) => void

  /** Fired once when the main-document load completes, including failures. */
  onLoadEnd?: (event: WebViewLoadEvent) => void

  /** Fired when navigation state changes (URL, title, back/forward, loading). */
  onNavigationStateChange?: (state: WebViewNavigationState) => void

  /** Fired when the web page calls `window.ReactNativeWebView.postMessage(...)`. */
  onMessage?: (event: WebViewMessageEvent) => void

  /** Navigation/configuration failures, or blob operational errors (domain NitroWebViewDownload, code -1). */
  onError?: (event: NitroWebViewErrorEvent) => void

  /**
   * Internal resolver bridge for requests delivered by the platform navigation
   * hook. The public component accepts boolean or Promise<boolean> and calls
   * `decision.resolve` after settlement. Only `true` allows the request:
   * a thrown/rejected callback or another result resolves `false`, and both
   * platforms block `undefined`. The completion object avoids nested function-parameter conversion in Nitrogen 0.35.9.
   *
   *   - iOS (WKWebView): wired through
   *     `webView(_:decidePolicyFor:decisionHandler:)`. The native
   *     `decisionHandler` is stored under a unique decision ID. There is no
   *     library timeout: an unresolved Promise can keep navigation pending
   *     while the view is active. `stopLoading()`, removing the callback, view removal
   *     and content process termination cancel pending decisions exactly once. Late
   *     results are ignored. Another navigation does not cancel pending
   *     iframe decisions.
   *   - Android (WebViewClient): wired through
   *     `shouldOverrideUrlLoading(WebView, WebResourceRequest)`. The native
   *     side waits only while JavaScript runs the callback, for about 250 ms at
   *     most. A later result is applied too: the navigation is canceled first,
   *     and a late `true` opens the URL again. There is no library timeout, so
   *     an unresolved Promise keeps the page closed. A late result for an iframe
   *     request blocks it. A newer navigation, `stopLoading()`, removing the
   *     callback and view removal drop the pending decision.
   *
   * When the prop is unset every navigation is allowed (allow-all default).
   * Blocked navigations are silently cancelled and do not emit onError.
   *
   * Sub-frame (iframe) navigations surface here with `isTopFrame: false`;
   * on Android that only happens when
   * {@linkcode NitroWebViewProps.interceptSubframeNavigation} is `true`
   * for requests delivered by the platform hook. Android app-initiated
   * `source` loads and POST requests do not trigger this hook. Subresources
   * are outside its contract. Neither this callback nor the origin allowlist
   * helpers provide a complete network security boundary.
   * SPA `history.pushState` / `replaceState` route changes do NOT surface
   * here. The platform cannot veto them, so they surface via
   * {@linkcode NitroWebViewProps.onNavigationStateChange} instead.
   * `target=_blank` / `window.open` surfaces via
   * {@linkcode NitroWebViewProps.onOpenWindow}.
   *
   * Out of scope for the MVP: per-request `originWhitelist` override.
   */
  onShouldStartLoadWithRequest?: (
    event: ShouldStartLoadRequest,
    decision: ShouldStartLoadDecision
  ) => void

  /**
   * Opt-in: intercept sub-frame (iframe) navigations through
   * {@linkcode NitroWebViewProps.onShouldStartLoadWithRequest} too, not just
   * main-frame navigations. Default `false`.
   *
   * Android note: each intercepted sub-frame navigation waits while JavaScript
   * runs the callback (see `onShouldStartLoadWithRequest`), and a late result
   * blocks it. On an iframe-heavy page these waits
   * stack serially and risk jank / ANR — which is why sub-frame
   * interception is off by default on Android. Main-frame navigation is
   * unaffected by this flag within the platform hook's coverage.
   *
   * iOS has no such cost: `decidePolicyFor` parks its decision handler
   * asynchronously per navigation action, so sub-frame navigations already
   * reach the handler and this flag has no effect there.
   */
  interceptSubframeNavigation?: boolean

  /**
   * Fired when the page requests a new window — `window.open(...)` or a
   * `<a target="_blank">` / `target="_new"` link activation.
   *
   * The WebView NEVER spawns a second native web view. `nativeEvent.url`
   * carries the URL the page asked to open; JS decides what to do with it
   * (open the system browser, load it in-place via a `source` update, or
   * ignore it).
   *
   * Default behavior when the prop is UNSET:
   *   - iOS: the request is loaded in the current WebView (a `_blank`
   *     link's new-window request collapses into an in-place navigation);
   *     no second `WKWebView` is created.
   *   - Android: nothing opens, and `onShouldStartLoadWithRequest` does not
   *     run.
   *
   * When the prop IS set, nothing opens by itself on either
   * platform — the event fires and nothing loads unless JS acts. The
   * callback is notify-only; its return value does not gate loading (the
   * native window-creation callbacks are synchronous and cannot await a JS
   * Promise, unlike `onShouldStartLoadWithRequest`). To load the URL
   * in-place, JS updates `source`.
   */
  onOpenWindow?: (event: OpenWindowEvent) => void

  /**
   * Fired when the WebView detects a navigation that should be treated as a
   * file download instead of a page load.
   *
   * Detection rules (MVP):
   *   - iOS (WKWebView): in `decidePolicyFor navigationResponse` the policy
   *     resolves to `.cancel` whenever the response is **not** displayable
   *     in the WebView (i.e. `navigationResponse.canShowMIMEType == false`),
   *     and a {@linkcode FileDownloadEvent} is emitted with fields populated
   *     from the `HTTPURLResponse` headers.
   *   - Android (android.webkit.WebView): bound via
   *     `WebView.setDownloadListener` — every `onDownloadStart` invocation
   *     emits HTTP(S) download metadata. Blob requests emit success or onError.
   *
   * The WebView itself never persists a normal (http/https) download to
   * disk: JS is solely responsible for handling the download metadata.
   *
   * Blob downloads (`blob:`) DO surface an `onFileDownload` event, resolved
   * to a local reference in `nativeEvent.url` (iOS: a `file://` URL written
   * natively via `WKDownloadDelegate`; Android: a `data:` URL read in-page
   * and bridged back). See {@linkcode FileDownload.url} for the platform
   * distinction. Android accepts one blob reader per view, up to 8 MiB,
   * with a 30-second timeout. Navigation/source replacement cancels the reader.
   * Both platforms cancel active blob downloads on disposal. Failures use
   * onError with domain NitroWebViewDownload and do not fail the page load.
   * Consumers own successful iOS temporary files and their UUID directories.
   * Move the file to persistent storage, or delete the file and directory after use.
   */
  onFileDownload?: (event: FileDownloadEvent) => void

  /**
   * Fired when the WebView receives an HTTP error status (4xx/5xx) for a
   * **main-frame** navigation. Sub-resource failures (images, scripts,
   * iframes) never surface here — Android's `onReceivedHttpError` fires per
   * sub-resource and is filtered to main-frame only.
   *
   * Transport failures (DNS/TLS/reset/timeout) use {@linkcode onError}.
   * HTTP status codes from server responses use onHttpError.
   * Configuration and blob-download operations also use onError.
   *
   *   - iOS (WKWebView): read from `HTTPURLResponse.statusCode` inside
   *     `decidePolicyFor navigationResponse`. A server-rendered 404 body
   *     still displays — the event fires but the navigation is not
   *     cancelled.
   *   - Android (WebViewClient): `onReceivedHttpError`, filtered to
   *     `request.isForMainFrame`.
   *
   * May fire more than once per navigation (redirect hops); it is NOT
   * deduped natively and does not suppress `onLoadEnd` / `onPageFinished`.
   */
  onHttpError?: (event: NitroWebViewHttpErrorEvent) => void

  /**
   * Fired when the WebView's renderer process is gone — a crash or an OS
   * reclaim. Recovery depends on the platform.
   *
   *   - Android (`onRenderProcessGone`, API 26+): `nativeEvent.didCrash`
   *     mirrors `RenderProcessGoneDetail.didCrash()` (`false` = the OS
   *     reclaimed the renderer to free memory, not a crash). The native side
   *     cleans up and destroys this WebView before delivering the event once.
   *     It returns `true` so the host app survives. Clear the old hybrid ref
   *     and remount with a new React `key` after an explicit retry action.
   *     Old void methods do nothing. Old Promise methods reject with
   *     `NitroWebViewState`. API < 26 never emits.
   *   - iOS (`webViewWebContentProcessDidTerminate`): `nativeEvent.didCrash`
   *     is always `undefined` — WebKit exposes no crash-vs-reclaim
   *     discriminator. Fires on the main thread. Call `reload()` to recover.
   *
   * Android remounts lose history and page input. Do not automatically
   * replay POST sources. Choose the retry data and timing in the app.
   */
  onRenderProcessGone?: (event: NitroWebViewRenderProcessGoneEvent) => void

  /**
   * Fired continuously as the WebView scrolls. High-frequency and NOT
   * throttled natively (react-native-webview parity) — throttle in JS if
   * needed. NOT deduped: every scroll tick is a distinct event.
   *
   *   - iOS (`UIScrollViewDelegate.scrollViewDidScroll`): all fields
   *     populated (`contentOffset`, `contentSize`, `contentInset`,
   *     `layoutMeasurement`, `zoomScale`).
   *   - Android (`View.OnScrollChangeListener`): only `contentOffset` is
   *     populated; `contentSize` is a zero point and the iOS-only fields
   *     are `undefined`. Android's `computeVerticalScrollRange()` /
   *     `computeHorizontalScrollRange()` are protected and unreachable from
   *     the listener lambda without subclassing `WebView`, which this
   *     library avoids everywhere.
   */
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
}

export * from '#nitro/NitroWebView'
