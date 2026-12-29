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

The public handler accepts `ShouldStartLoadRequest` and returns `boolean | Promise<boolean>`. Only `true` opens the page: `false` or any other value cancels silently. A handler that throws or returns a rejected Promise also cancels the request. So does Android when it cannot call the handler. Blocked requests do not emit `onError`.

### Timing

| Platform | Behavior |
| --- | --- |
| Android | A late answer cancels the navigation first and opens it again after `true`. See [late answers on Android](#late-answers). |
| iOS | No library timeout. An unresolved Promise can keep navigation pending. `stopLoading()`, removing the handler, view removal, or content-process termination cancel pending decisions. |

### Late answers on Android {#late-answers}

Android applies a `boolean` immediately. The same is true for a Promise that does not wait for a timer, the network, or native code, such as the one from `createOriginWhitelistGuard`.

React Native runs JavaScript on another thread, so the main thread waits while your handler runs. The wait ends after about 250 ms. An answer after that, for example because JavaScript is busy, is a late answer. Keep the handler fast.

For a later answer, the WebView cancels the navigation first. `true` opens the URL again, and `false` does nothing. A rejection also does nothing. Without an answer, the page does not open.

- A new navigation, a `source` change, `goBack()`, `goForward()`, `reload()`, `stopLoading()`, removing the handler, or view removal discards the pending answer.
- The page opens the URL again with `location.href`. The user gesture is lost, and `location.replace()` adds a history entry.
- If the app's own `source` load was redirected, or `javaScriptEnabled` is `false`, the app loads the URL instead. The request then has no `Referer` or `source` headers, and it can include `SameSite=Strict` cookies.
- An iframe cannot be opened again. With `interceptSubframeNavigation`, a late answer always blocks the iframe request.

Return a `boolean` when you can.

### Coverage

Android app-initiated `source` loads and POST requests do not enter this hook. Subresources are outside its contract. Android iframe interception is opt-in with `interceptSubframeNavigation`; iOS delivers iframe requests without this flag.

Navigation helpers are not a complete network security boundary. Configure message and media-origin policies separately.

## New windows

`target="_blank"` and `window.open()` surface through `onOpenWindow`. No second native WebView is created.

Without `onOpenWindow`:

- **iOS:** the destination loads in the current view. `onShouldStartLoadWithRequest` runs first and can block it. If its answer comes after a newer navigation was requested, the destination does not open. This includes a link to a `#fragment`, but not `history.pushState()`, `history.replaceState()`, or `history.back()` within the same document.
- **Android:** nothing opens, and `onShouldStartLoadWithRequest` does not run.

With `onOpenWindow`, nothing opens by itself on either platform. To load in place, update `source`. The callback's return value has no effect.

The URL comes from the page and can come from an iframe of another site. Check it before you use it, also when you load it in the same view:

```tsx
onOpenWindow={({ nativeEvent }) => {
  if (originMatches(nativeEvent.url, ['https://app.example.com'])) {
    setSource({ uri: nativeEvent.url })
  }
}}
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
