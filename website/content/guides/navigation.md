# Navigation

Use `source` for app-initiated loads. Use the navigation callback for requests delivered by the platform's interception hook.

## Allow or cancel a request

```tsx
import {
  NitroWebView, createOriginWhitelistGuard,
} from '@nitro-webview/react-native'

export default function Browser() {
  return (
    <NitroWebView
      style={{ flex: 1 }}
      source={{ uri: 'https://app.example.com' }}
      onShouldStartLoadWithRequest={createOriginWhitelistGuard([
        'https://app.example.com',
      ])}
    />
  )
}
```

The public handler accepts `ShouldStartLoadRequest` and returns `boolean | Promise<boolean>`. `false` cancels silently. Blocked requests do not emit `onError`.

### Timing

| Platform | Behavior |
| --- | --- |
| Android, `@nitro-webview/react-native` | Nominal 250 ms monotonic wait budget. Timeout, rejection, interruption, and recoverable callback failures allow the request. Late results are ignored. |
| Android, `@nitro-webview/nitro-ui` | No wait and no library timeout. See [late answers in NitroUI](#late-answers-in-nitroui). |
| iOS | No library timeout. An unresolved Promise can keep navigation pending. `stopLoading()`, view removal, or content-process termination cancel pending decisions. |

On Android, `@nitro-webview/react-native` cannot preempt callback execution or OS scheduling. **250 ms is not a maximum UI delay.** Keep the callback fast and resolve every Promise. The wait stops the main thread, and React Native timers run there. A Promise that needs `setTimeout` or `fetch` always misses the 250 ms, so the request is allowed.

### Late answers in NitroUI

On Android, `@nitro-webview/nitro-ui` applies a `boolean` immediately. The same is true for a Promise that does not wait for a timer, the network, or native code, such as the one from `createOriginWhitelistGuard`.

For a later answer, the WebView cancels the navigation first. `true` opens the URL again, and `false` does nothing. Exceptions and rejections allow the request. Without an answer, the page does not open.

- A new navigation, a `source` change, `goBack()`, `goForward()`, `reload()`, `stopLoading()`, or view removal discards the pending answer.
- The page opens the URL again with `location.href`. The user gesture is lost, and `location.replace()` adds a history entry.
- If the app's own `source` load was redirected, or `javaScriptEnabled` is `false`, the app loads the URL instead. The request then has no `Referer` or `source` headers, and it can include `SameSite=Strict` cookies.
- An iframe cannot be opened again. With `interceptSubframeNavigation`, a late answer always blocks the iframe request.

Return a `boolean` when you can.

### Coverage

Android app-initiated `source` loads and POST requests do not enter this hook. Subresources are outside its contract. Android iframe interception is opt-in with `interceptSubframeNavigation`; iOS delivers iframe requests without this flag.

Navigation helpers are not a complete network security boundary. Configure message and media-origin policies separately.

## New windows

`target="_blank"` and `window.open()` surface through `onOpenWindow`. No second native WebView is created.

Without a handler, the destination loads in the current view. With a handler, the fallback is suppressed. Update `source` to load in place, or validate the URL before opening it elsewhere. The callback's return value has no effect.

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
