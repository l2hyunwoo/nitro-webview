# Messages and origins

A page sends your app strings. Any page or iframe in the WebView can send them, so check who sent a message before you act on it.

## Receive a message

```tsx
import { NitroWebView } from '@nitro-webview/react-native'

<NitroWebView
  source={{ uri: 'https://app.example.com' }}
  allowedMessageOrigins={['https://app.example.com']}
  onMessage={({ nativeEvent }) => {
    if (nativeEvent.sourceOrigin !== 'https://app.example.com') return
    if (nativeEvent.isMainFrame !== true) return
    console.log(nativeEvent.data)
  }}
/>
```

An origin is the scheme, host, and port of a URL, such as `https://app.example.com`. `sourceOrigin` and `isMainFrame` come from native code, so a page cannot fake them. Do not use `nativeEvent.url` to identify the sender: it is the **URL of the top-level page**, even when an iframe sent the message. An origin written inside the message proves nothing either.

Then check the type and the fields of the message, and that this page is allowed to ask for that action.

## Configure exact origins

`allowedMessageOrigins` decides which messages reach your app:

- Without it, your app gets every message.
- With `[]`, it gets none.
- With a list of HTTP(S) origins, it gets only the messages from those origins.

Write each origin like `https://app.example.com`. A `/` at the end is fine. A path, a user name or password, a wildcard, a query string, a fragment, or port 0 makes the entry invalid. If one entry is invalid, the whole list blocks every message, and `onError` reports the domain `NitroWebViewConfiguration`.

The list also lets iframes from those origins send messages. If only the page itself should, check `isMainFrame`. Some documents have no origin, such as HTML without a `baseUrl`. Their origin is `"null"`, and it matches nothing in the list.

On Android, the sender information needs a WebView that supports `WEB_MESSAGE_LISTENER`. On an older WebView, messages arrive without `sourceOrigin` and `isMainFrame`. If you set `allowedMessageOrigins` there, every message is blocked, and you get a configuration error.

## Send a message to the page

Call `postMessage('hello from native')` on the [object from `hybridRef`](../start/quick-start.md#capture-the-hybrid-ref). iOS and Android deliver the message to different targets, so listen on both in the web page:

```js
function receive(event) {
  console.log(event.data)
}
window.addEventListener('message', receive)   // iOS
document.addEventListener('message', receive) // Android
```

A message sent before the page has a listener is lost, and you get no error. Add the listener first. JavaScript must be on.
