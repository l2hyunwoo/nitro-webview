// Data types shared by every host package. Each host spec re-exports them.
/**
 * Enumerates the navigation kinds surfaced to JS through the
 * {@linkcode NitroWebViewProps.onShouldStartLoadWithRequest} hook. Mirrors
 * the string-literal union exposed by react-native-webview so existing RNW
 * call-sites compile unchanged.
 *
 * Platform mapping:
 *   - iOS (WKWebView): derived from `WKNavigationAction.navigationType`
 *     (`.linkActivated` → `'click'`, `.formSubmitted` → `'formsubmit'`,
 *     `.backForward` → `'backforward'`, `.reload` → `'reload'`,
 *     `.formResubmitted` → `'formresubmit'`, `.other` → `'other'`).
 *   - Android (WebViewClient.shouldOverrideUrlLoading): always `'other'`
 *     because Android does not surface a navigation-type discriminator at
 *     interception time.
 */
export type WebViewNavigationType =
  | 'click'
  | 'formsubmit'
  | 'backforward'
  | 'reload'
  | 'formresubmit'
  | 'other'

/**
 * Payload delivered to {@linkcode NitroWebViewProps.onShouldStartLoadWithRequest}
 * before the platform commits to a navigation.
 *
 * The public handler returns `boolean | Promise<boolean>`: `true` allows the
 * navigation and `false` silently cancels it. A handler that throws,
 * rejects, or gives another value also cancels it. The React component settles the
 * result through an internal decision bridge. The payload has no public
 * `lockIdentifier` or decision command.
 *
 * Optional iOS-only fields:
 *   - `mainDocumentURL` — `WKNavigationAction.request.mainDocumentURL`.
 *   - `isTopFrame`      — true when the navigation targets the main frame
 *                         (derived from `targetFrame?.isMainFrame`).
 *   - `hasTargetFrame`  — true when `WKNavigationAction.targetFrame` is not
 *                         nil (a `target=_blank` / new-window navigation
 *                         surfaces as `false`).
 *
 * Android leaves all three optional fields `undefined` because
 * `WebViewClient.shouldOverrideUrlLoading` does not expose them.
 */
export interface ShouldStartLoadRequest {
  /** Absolute URL the WebView is about to navigate to. */
  url: string
  /** Navigation kind. Always `'other'` on Android. */
  navigationType: WebViewNavigationType
  /** iOS-only: main-document URL associated with the navigation. */
  mainDocumentURL?: string
  /**
   * True when the navigation targets the main frame; false for iframe /
   * sub-frame navigations (which now also surface to this handler).
   *
   *   - iOS (WKWebView): derived from `targetFrame?.isMainFrame`. Sub-frame
   *     navigations always reach the handler.
   *   - Android (WebViewClient): derived from
   *     `WebResourceRequest.isForMainFrame`. Sub-frame navigations only
   *     reach the handler when
   *     {@linkcode NitroWebViewProps.interceptSubframeNavigation} is `true`
   *     (main-frame navigations always do).
   *
   * Previously always `undefined`; now populated on both platforms.
   */
  isTopFrame?: boolean
  /**
   * iOS-only: true when the navigation has a target frame (false for
   * `target=_blank` / new-window navigations).
   */
  hasTargetFrame?: boolean
}

/** Internal completion object; native owns the pending navigation decision. */
export interface ShouldStartLoadDecision {
  resolve: (allow: boolean | undefined) => void
}

/** Read-only navigation state surfaced to JS via callbacks. */
export interface WebViewNavigationState {
  url: string
  title: string
  loading: boolean
  canGoBack: boolean
  canGoForward: boolean
}

/** Payload of load lifecycle events (onLoadStart / onLoad / onLoadEnd). */
export interface WebViewLoadEvent {
  nativeEvent: WebViewNavigationState
}

/** Native loading estimate, normalized to 0..1; not a byte count. */
export interface WebViewLoadProgressNativeEvent extends WebViewNavigationState {
  progress: number
}

export interface WebViewLoadProgressEvent {
  nativeEvent: WebViewLoadProgressNativeEvent
}

/** Inner payload of `WebViewMessageEvent.nativeEvent`. */
export interface WebViewMessageNativeEvent {
  data: string
  /** Top-level page URL; never use this to authenticate the sender. */
  url: string
  /** Native sender origin, or "null" for an opaque origin. Absent on legacy Android WebViews. */
  sourceOrigin?: string
  /** Native frame identity. Absent when Android's WEB_MESSAGE_LISTENER is unavailable. */
  isMainFrame?: boolean
}

/**
 * Payload of an `onMessage` event. `nativeEvent.data` is the literal string
 * passed to `window.ReactNativeWebView.postMessage(...)` inside the page.
 */
export interface WebViewMessageEvent {
  nativeEvent: WebViewMessageNativeEvent
}

/**
 * Payload of navigation, configuration, or blob-download failures.
 * Blob operational errors use domain NitroWebViewDownload and code -1.
 * They do not change page-load success or emit load lifecycle events.
 *
 * Field mapping:
 *   - `code`        — `NSError.code` (iOS) / `WebResourceError.getErrorCode()` (Android).
 *   - `description` — `NSError.localizedDescription` (iOS) /
 *                     `WebResourceError.getDescription().toString()` (Android),
 *                     or an operational/configuration failure description.
 *   - `url`         — Target URL at failure time. Always a string; empty
 *                     when neither the platform error metadata nor the
 *                     delegate had one in hand.
 *   - `domain`      — `NSError.domain` (iOS) / a stable string mirror (Android).
 */
/** Inner payload of `NitroWebViewErrorEvent.nativeEvent`. */
export interface NitroWebViewErrorNativeEvent {
  code: number
  description: string
  url: string
  domain: string
}

export interface NitroWebViewErrorEvent {
  nativeEvent: NitroWebViewErrorNativeEvent
}

/** Alias for {@linkcode NitroWebViewErrorEvent}. */
export type WebViewErrorEvent = NitroWebViewErrorEvent

/** A 2D point exchanged across the JS/native boundary (scroll geometry). */
export interface WebViewPoint {
  x: number
  y: number
}

/**
 * Inner payload of {@linkcode NitroWebViewHttpErrorEvent}.
 *
 * Field mapping:
 *   - `statusCode`  — `HTTPURLResponse.statusCode` (iOS) /
 *                     `WebResourceResponse.getStatusCode()` (Android).
 *   - `url`         — Failing URL. `navigationResponse.response.url` (iOS) /
 *                     `WebResourceRequest.getUrl()` (Android).
 *   - `description` — Human-readable reason. `HTTPURLResponse
 *                     .localizedString(forStatusCode:)` (iOS) /
 *                     `WebResourceResponse.getReasonPhrase()` (Android).
 */
export interface NitroWebViewHttpErrorNativeEvent {
  statusCode: number
  url: string
  description: string
}

export interface NitroWebViewHttpErrorEvent {
  nativeEvent: NitroWebViewHttpErrorNativeEvent
}

/**
 * Inner payload of {@linkcode NitroWebViewRenderProcessGoneEvent}.
 * `didCrash` is Android-only (`RenderProcessGoneDetail.didCrash()`); it is
 * always `undefined` on iOS.
 */
export interface NitroWebViewRenderProcessGoneNativeEvent {
  didCrash?: boolean
}

export interface NitroWebViewRenderProcessGoneEvent {
  nativeEvent: NitroWebViewRenderProcessGoneNativeEvent
}

/**
 * Inner payload of {@linkcode NitroWebViewScrollEvent}.
 *
 *   - `contentOffset`     — current scroll position (both platforms).
 *   - `contentSize`       — scrollable content size. iOS: real value.
 *                           Android: zero point (unreachable without
 *                           subclassing WebView).
 *   - `contentInset`      — iOS-only; `undefined` on Android.
 *   - `layoutMeasurement` — iOS-only viewport size; `undefined` on Android.
 *   - `zoomScale`         — iOS-only; `undefined` on Android.
 */
export interface NitroWebViewScrollNativeEvent {
  contentOffset: WebViewPoint
  contentSize: WebViewPoint
  contentInset?: WebViewPoint
  layoutMeasurement?: WebViewPoint
  zoomScale?: number
}

export interface NitroWebViewScrollEvent {
  nativeEvent: NitroWebViewScrollNativeEvent
}

export interface NitroWebViewMethods {
  /** Navigate back in history. */
  goBack(): void
  /** Navigate forward in history. */
  goForward(): void
  /** Reload the current page. */
  reload(): void
  /** Stop the current load. On iOS, also cancel current pending navigation decisions. */
  stopLoading(): void
  /**
   * Evaluate arbitrary JavaScript inside the WebView and resolve with the
   * JSON string result. Use JSON.parse once to recover the value.
   * Undefined and null return "null". Only JSON-compatible values are
   * supported. iOS rejects native evaluation/serialization errors. Android
   * cannot distinguish a page exception from a null result.
   */
  evaluateJavaScript(code: string): Promise<string>

  /**
   * Fire-and-forget JavaScript execution inside the WebView's main frame.
   * Unlike {@linkcode evaluateJavaScript}, this returns nothing and never
   * awaits a result — use it when you only need a side effect.
   *
   *   - iOS: `WKWebView.evaluateJavaScript(code, completionHandler: nil)`.
   *   - Android: `WebView.evaluateJavascript(code, null)`.
   *
   * `code` runs in the page's JS context at call time; if no page is
   * loaded yet the call is a no-op. No value, error, or completion signal
   * is surfaced to JS (react-native-webview `injectJavaScript` parity).
   */
  injectJavaScript(code: string): void

  /**
   * Push a string from native INTO the page. The page receives it as a
   * DOM `message` event whose `event.data` is `data` verbatim.
   *
   * Page-side contract (react-native-webview drop-in — platform-asymmetric,
   * so register on BOTH targets to be portable):
   *   - iOS delivers via `window.dispatchEvent(new MessageEvent('message', {data}))`
   *     → listen with `window.addEventListener('message', e => e.data)`.
   *   - Android delivers via `document.dispatchEvent(new MessageEvent('message', {data}))`
   *     → listen with `document.addEventListener('message', e => e.data)`.
   *
   * Delivery is fire-and-forget and synchronous-at-eval: it dispatches
   * once, immediately. A listener the page registers AFTER this call will
   * NOT receive the message (no buffering / replay). `data` may contain
   * any characters — quotes, newlines, `</script>`, and unicode are
   * escaped safely before injection (see native `postMessage` escaping).
   */
  postMessage(data: string): void

  /**
   * Return cookies for an absolute HTTP(S) URL; invalid URLs reject.
   *
   *   - iOS: queries this instance's selected store and filters host, path
   *     and secure scope. Unmounted instances reject, without a default fallback.
   *   - Android: parses the value returned by
   *     `CookieManager.getInstance().getCookie(url)` into individual
   *     `Cookie` objects (name/value only; `httpOnly`, `secure`, `expires`,
   *     `domain`, and `path` are not recoverable from the document cookie
   *     header on Android).
   *
   * Resolves with an empty array when no cookies are stored for the origin.
   */
  getCookies(url: string): Promise<Cookie[]>

  /**
   * Persist a cookie into this instance's store (process-shared on Android). `url`
   * scopes the cookie and is also used to derive the default `domain`/`path`
   * when those fields are omitted from `cookie`.
   *
   *   - iOS: builds an `HTTPCookie` via `HTTPCookie(properties:)` and calls
   *     the selected store's `httpCookieStore.setCookie(_:)`.
   *   - Android: serialises `cookie` into a `Set-Cookie`-style string and
   *     calls `CookieManager.getInstance().setCookie(url, value)` followed
   *     by `flush()`.
   */
  setCookie(url: string, cookie: Cookie): Promise<void>

  /**
   * Remove every cookie from this instance's selected store on iOS, or the
   * process-wide CookieManager on Android. Persistent iOS views share the
   * default store; clearing it also affects other views using that store.
   * Private iOS stores are isolated. Unmounted iOS instances reject.
   * Resolves only after the platform completion callback (and Android flush).
   */
  clearCookies(): Promise<void>

  /**
   * Clear the WebView's resource cache (in-memory + on-disk fetched
   * responses). Does NOT clear cookies (use {@linkcode clearCookies}),
   * localStorage, or the back/forward history.
   *
   *   - iOS (WKWebView): removes only the cache-shaped record types from the
   *     view's `configuration.websiteDataStore` —
   *     `WKWebsiteDataTypeDiskCache` and `WKWebsiteDataTypeMemoryCache` — via
   *     `removeData(ofTypes:modifiedSince:)` with `modifiedSince:
   *     .distantPast`. Cookies and localStorage are left intact because their
   *     record types are excluded from the set (do NOT use
   *     `allWebsiteDataTypes()`, which would also wipe them).
   *   - Android (android.webkit.WebView): `WebView.clearCache(true)` on the
   *     UI thread (`true` also purges the on-disk cache files, not just the
   *     RAM cache).
   *
   * Resolves once the platform reports the removal is complete.
   */
  clearCache(): Promise<void>

  /**
   * Clear the WebView's back/forward navigation list.
   *
   *   - Android (android.webkit.WebView): `WebView.clearHistory()` on the UI
   *     thread. Clears the list except the current page.
   *   - iOS (WKWebView): **NO-OP.** WKWebView exposes no public API to mutate
   *     `backForwardList` (it is read-only with no clear/prune method). This
   *     method resolves WITHOUT clearing on iOS rather than reloading
   *     `about:blank` — a reload would change the current URL and drop
   *     forward entries as a side effect, which is surprising for a "clear
   *     history" call. Callers needing a pristine stack on iOS should
   *     remount the component with a new React `key`. Mirrors react-native-webview,
   *     which exposes `clearHistory` on Android only.
   */
  clearHistory(): Promise<void>

  /**
   * Move keyboard/input focus to the WebView so the next key event (or a
   * focused form field inside the page) receives input without a user tap.
   *
   *   - iOS (WKWebView): `becomeFirstResponder()` on the main thread. The
   *     Promise resolves regardless of the responder's own return value (a
   *     `false` return just means the view was already first responder or the
   *     window is not key — not an error).
   *   - Android (android.webkit.WebView): `WebView.requestFocus()` on the UI
   *     thread.
   */
  requestFocus(): Promise<void>
}

/**
 * Structured cookie object exchanged across the JS/native boundary.
 *
 * Field semantics:
 *   - `name`     — Cookie name. Required.
 *   - `value`    — Cookie value. Required.
 *   - `domain`   — Cookie domain (e.g. `.example.com`). Optional; when
 *                  omitted the platform derives it from the supplied URL.
 *   - `path`     — Cookie path (e.g. `/`). Optional; defaults to `/`.
 *   - `expires`  — Expiry as milliseconds since the Unix epoch
 *                  (`Date.now()`-compatible). Optional; omitted means a
 *                  session cookie. Encoded as a JS `number` for Nitro
 *                  codegen compatibility (no `Date` / `bigint`).
 *   - `secure`   — When true, restrict to HTTPS. Optional; default false.
 *   - `httpOnly` — When true, hide from JavaScript `document.cookie`.
 *                  Optional; default false.
 */
export interface Cookie {
  name: string
  value: string
  domain?: string
  path?: string
  expires?: number
  secure?: boolean
  httpOnly?: boolean
}

/**
 * Metadata describing a file download intercepted by the WebView before the
 * native client handles the request. Surfaced to JS via `onFileDownload`.
 * HTTP(S) downloads return metadata. Blob downloads return resolved bytes
 * on Android or a temporary file owned by the consumer on iOS.
 *
 * Field semantics:
 *   - `url`           — Absolute download URL. Required. For a normal
 *                       download this is the remote URL (http/https). For a
 *                       `blob:` download the field carries a resolved local
 *                       reference instead, and the shape differs by platform:
 *                       iOS delivers a local `file://` URL (the blob is
 *                       streamed to a temp file natively via
 *                       `WKDownloadDelegate`), while Android delivers a
 *                       `data:` URL (the blob is read in-page to a data URL
 *                       and bridged back). Either form can be `fetch()`-ed /
 *                       saved by the consumer. Android caps blobs at 8 MiB.
 *                       iOS consumers must move the file or delete it and its
 *                       parent UUID directory after use. The library retains
 *                       successful files after disposal, but the OS can purge them.
 *   - `mimeType`      — MIME type reported by the platform. Optional;
 *                       absent when neither the navigation response nor the
 *                       Android `DownloadListener` provided one.
 *   - `fileName`      — Suggested file name. Optional. On iOS derived from
 *                       `URLResponse.suggestedFilename`; on Android derived
 *                       from `Content-Disposition` via
 *                       `DownloadUtils.guessFileName` (from
 *                       `org.mozilla.components:support-utils`).
 *   - `contentLength` — Reported byte length. Optional; `-1` or absent when
 *                       the platform did not supply a length.
 *   - `userAgent`     — User agent associated with the download (Android
 *                       `DownloadListener` parameter). Optional; typically
 *                       absent on iOS.
 */
export interface FileDownload {
  url: string
  mimeType?: string
  fileName?: string
  contentLength?: number
  userAgent?: string
}

/**
 * React-Native-style event wrapper for {@linkcode FileDownload}. The native
 * payload is delivered under `nativeEvent` to mirror the shape of other
 * NitroWebView events (`onLoadStart`, `onLoadEnd`, `onMessage`, `onError`).
 */
export interface FileDownloadEvent {
  nativeEvent: FileDownload
}

/**
 * Inner payload of an {@linkcode OpenWindowEvent}.
 *
 * Field mapping:
 *   - `url` — Absolute URL the page asked to open in a new window.
 *     iOS: `WKNavigationAction.request.url.absoluteString` (from
 *     `webView(_:createWebViewWith:for:windowFeatures:)` or the
 *     new-window branch of `decidePolicyForNavigationAction`).
 *     Android: the URL observed by a throwaway child-WebView's
 *     `shouldOverrideUrlLoading` inside `WebChromeClient.onCreateWindow`.
 */
export interface OpenWindowNativeEvent {
  url: string
}

/**
 * React-Native-style event wrapper for {@linkcode OpenWindowNativeEvent}.
 * Surfaced to JS via the {@linkcode NitroWebViewProps.onOpenWindow} prop.
 */
export interface OpenWindowEvent {
  nativeEvent: OpenWindowNativeEvent
}
