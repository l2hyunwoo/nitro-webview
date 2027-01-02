# Navigation

Use `source` for app-initiated loads. Use the navigation callback for requests delivered by the platform's interception hook.

## Allow or cancel a request

```tsx
import {
  NitroWebView, callback, createOriginWhitelistGuard,
} from 'nitro-webview'

export default function Browser() {
  return (
    <NitroWebView
      style={{ flex: 1 }}
      source={{ uri: 'https://app.example.com' }}
      onShouldStartLoadWithRequest={callback(
        createOriginWhitelistGuard(['https://app.example.com'])
      )}
    />
  )
}
```

The public handler accepts `ShouldStartLoadRequest` and returns `boolean | Promise<boolean>`. Only `true` opens the page: `false` or any other value, such as `undefined` from a handler without a `return`, cancels silently. Blocked requests do not emit `onError`.

If the handler throws or returns a rejected Promise, both platforms block the request. This includes a handler passed to `createOriginWhitelistGuard` or `wrapWithOriginWhitelist`. Android also blocks the request when calling the handler from native code throws an error. In a development build, a console warning gives the reason. To open the page after an error, catch the error and return `true`. On Android, the answer must arrive within the wait budget below.

### Timing

| Platform | Behavior |
| --- | --- |
| Android | Nominal 250 ms monotonic wait budget. Timeout and an interrupted wait allow the request. Late results are ignored. |
| iOS | No library timeout. An unresolved Promise can keep navigation pending. `stopLoading()`, view removal, or content-process termination cancel pending decisions. |

Android cannot preempt callback execution or OS scheduling. **250 ms is not a maximum UI delay.** Keep the callback fast and resolve every Promise.

### Coverage

Android app-initiated `source` loads and POST requests do not enter this hook. Subresources are outside its contract. Android iframe interception is opt-in with `interceptSubframeNavigation`; iOS delivers iframe requests without this flag.

Navigation helpers are not a complete network security boundary. Configure message and media-origin policies separately.

## New windows

`target="_blank"` and `window.open()` surface through `onOpenWindow`. No second native WebView is created.

Without `onOpenWindow`, both iOS and Android open the destination in the current view. If you set `onOpenWindow`, the page stays put and your handler gets the URL. To load it in the current view, update `source`. The callback's return value has no effect.

The URL comes from the page and can come from an iframe of another site. Check it before you use it, also when you load it in the same view:

```tsx
onOpenWindow={callback(({ nativeEvent }) => {
  if (originMatches(nativeEvent.url, ['https://app.example.com'])) {
    setSource({ uri: nativeEvent.url })
  }
})}
```

`source.uri` does not accept `javascript:` URLs. The WebView keeps its page and calls `onError`.

## History and SPA routes

Call `goBack()` or `goForward()` through the hybrid ref. Read `canGoBack` and `canGoForward` from `onNavigationStateChange`.

SPA `pushState`, `replaceState`, and `popstate` changes update navigation state. They do not enter the interception callback and cannot be vetoed there.

## POST and headers

```tsx
<NitroWebView source={{
  uri: 'https://app.example.com/submit',
  method: 'POST',
  body: 'name=Nitro&source=app',
}} />
```

POST requires HTTP(S). A GET source cannot have a body. Android POST cannot use nonempty `source.headers` or `defaultHeaders`.

For supported source loads, source headers override defaults case-insensitively. Duplicate logical names within either map fail with `NitroWebViewSource`. These headers are not reapplied to redirects, links, iframes, or subresources.
