# Events

Pass a function to each event prop. Most events put their values in `event.nativeEvent`, but `onNavigationStateChange` and `onShouldStartLoadWithRequest` receive their payload directly.

## Load lifecycle

| Outcome | Sequence |
| --- | --- |
| Success | `onLoadStart` → `onLoad` → `onLoadEnd` |
| Network failure | `onLoadStart` → `onError` → `onLoadEnd` |
| HTTP 4xx/5xx on the top-level page | `onLoadStart` → `onHttpError` → `onLoadEnd`; no `onLoad`. On Android, `onHttpError` can come before `onLoadStart` |

For inline HTML, the event `url` is `baseUrl` on iOS and `about:blank` on Android.

When a new load interrupts the current one, iOS emits `onError` with domain `NSURLErrorDomain` and code `-999`. Android emits no error.

When a page load on iOS turns into an HTTP(S) download, `onLoadEnd` follows `onLoadStart`, without `onLoad` or `onError`.

`onLoadProgress` estimates the progress from 0 to 1. Some values can be skipped, and 1 does not mean that the page loaded. Use `onLoad` to detect success. In `onLoad` and `onLoadEnd`, `loading` is `false`.

## Navigation state

`onNavigationStateChange` gets a `WebViewNavigationState` with `url`, `title`, `loading`, `canGoBack`, and `canGoForward`. It also fires when a single-page app changes the history, for example with `history.pushState()`.

`onShouldStartLoadWithRequest` receives `ShouldStartLoadRequest`, not a `nativeEvent` wrapper. Its public return type is `boolean | Promise<boolean>`. `mainDocumentURL` and `hasTargetFrame` are iOS-only, and `navigationType` is always `'other'` on Android. See [navigation](../guides/navigation.md).

## Messages and windows

`WebViewMessageEvent` has the string `data` and the `url` of the top-level page. `sourceOrigin` and `isMainFrame` come from native code and tell you who sent the message. They are missing on older Android WebViews. Before you act on a message, [check who sent it](../guides/messaging.md).

`OpenWindowEvent.nativeEvent.url` is the requested destination. Installing a handler suppresses the default in-place load; returning a boolean does not decide it.

## Error domains

| Domain/event | Meaning |
| --- | --- |
| `NitroWebViewSource` | The combination of `source` and headers is invalid. Code `-1` |
| `NitroWebViewConfiguration` | A setting or `allowedMessageOrigins` is invalid or not supported |
| `NitroWebViewDownload` | A blob download failed. Code `-1`. The page stays loaded |
| Another domain in `onError` | An error from iOS or Android while the page loaded. Check `code` and `description` |
| `onHttpError` | The top-level page returned HTTP 4xx/5xx. Has `statusCode`, `url`, and `description` |

Configuration and source errors can arrive before `onLoadStart`, so do not wait for it before you handle them. After an HTTP error, the WebView can still show the page that the server sent. `onHttpError` can fire more than once if the request is redirected.

## Renderer and scrolling

`onRenderProcessGone` fires when the process that shows the page (the renderer) dies. On Android, it needs API 26 or later, and `nativeEvent.didCrash` tells you whether the process crashed. On iOS, `didCrash` is `undefined`. See [how to recover](../guides/troubleshooting.md#renderer-recovery).

`onScroll` is not throttled, so limit expensive work in the handler yourself. iOS fills in every field. On Android, use only `contentOffset`: `contentSize` is always 0, and the other fields are `undefined`.

[Types](./types.md) lists every field.
