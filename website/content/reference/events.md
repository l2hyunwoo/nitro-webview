# Events

Pass plain functions. Most payloads use `event.nativeEvent`; `onNavigationStateChange` and `onShouldStartLoadWithRequest` receive their payload directly.

## Load lifecycle

| Outcome | Sequence |
| --- | --- |
| Success | `onLoadStart` → `onLoad` → `onLoadEnd` |
| Transport failure | `onLoadStart` → `onError` → `onLoadEnd` |
| Main-frame HTTP 4xx/5xx | `onLoadStart` → `onHttpError` → `onLoadEnd`; no `onLoad` |

`onLoadProgress` is an estimate from 0 to 1. Updates can skip values, and reaching 1 does not prove success. Terminal load events have `loading: false`.

For inline HTML, the event `url` is `baseUrl` on iOS and `about:blank` on Android.

When a new load interrupts the current one, iOS emits `onError` with domain `NSURLErrorDomain` and code `-999`. Android emits no error.

::: warning Known problems on Android
In `@nitro-webview/nitro-ui`, `onShouldStartLoadWithRequest` cannot block a navigation. JavaScript runs on the thread that waits for the answer, so the wait always ends after 250 ms and the page loads.

If `source` changes while another load is running, `onLoad` and `onLoadEnd` might not fire for the new page.
:::

## Navigation state

`WebViewNavigationState` contains `url`, `title`, `loading`, `canGoBack`, and `canGoForward`. Navigation changes include SPA history updates.

`onShouldStartLoadWithRequest` receives `ShouldStartLoadRequest`, not a `nativeEvent` wrapper. Its public return type is `boolean | Promise<boolean>`. `mainDocumentURL` and `hasTargetFrame` are iOS-only, and `navigationType` is always `'other'` on Android. See [navigation](../guides/navigation.md).

## Messages and windows

`WebViewMessageEvent` contains string `data`, top-level `url`, and optional native `sourceOrigin`/`isMainFrame`. See [sender policy](../guides/messaging.md).

`OpenWindowEvent.nativeEvent.url` is the requested destination. Installing a handler suppresses the default in-place load; returning a boolean does not decide it.

## Error domains

| Domain/event | Meaning |
| --- | --- |
| `NitroWebViewSource` | Invalid source/header combination; code `-1` |
| `NitroWebViewConfiguration` | Invalid or unsupported setting/policy |
| `NitroWebViewDownload` | Blob operation failure; code `-1`; does not fail the page load |
| Platform domain in `onError` | Native navigation/transport error; inspect code and description |
| `onHttpError` | Main-frame HTTP status with `statusCode`, `url`, and `description` |

Configuration/source errors can happen before loading. Do not require a load-start event before handling them. HTTP response bodies can still display. HTTP errors may repeat across redirects; they are not deduplicated.

## Renderer and scrolling

`onRenderProcessGone.nativeEvent.didCrash` is Android-only on API 26+. iOS leaves it undefined. See [recovery](../guides/troubleshooting.md#renderer-recovery).

`onScroll` is not throttled. iOS provides all geometry fields. Android provides `contentOffset`, a zero `contentSize`, and undefined iOS-only fields. Throttle expensive JS work when needed.

Full payload signatures: [types](./types.md).
