# Your first WebView

Open a page, receive a message from it, and reload it from your app.

## Render a page

Give the WebView a size and a `source`, then pass a function to each event you want to handle. The examples need version 0.2.2 or later.

```tsx
import { NitroWebView } from 'nitro-webview'

export default function Screen() {
  return (
    <NitroWebView
      style={{ flex: 1 }}
      source={{ uri: 'https://example.com' }}
      onLoadEnd={({ nativeEvent }) => {
        console.log('Finished:', nativeEvent.url)
      }}
    />
  )
}
```

`onLoadEnd` also fires when the page fails to load. For work that needs a loaded page, use `onLoad`.

## Receive a message from the page {#send-a-page-message}

When a page calls `window.ReactNativeWebView.postMessage()`, your app gets the string in `onMessage`. Try it with a page that has one button:

```tsx
<NitroWebView
  style={{ flex: 1 }}
  source={{
    html: `
      <meta name="viewport" content="width=device-width">
      <button onclick="
        window.ReactNativeWebView.postMessage('hello from the web')
      ">Say hello</button>
    `,
  }}
  onMessage={({ nativeEvent }) => {
    console.log('Page said:', nativeEvent.data)
  }}
/>
```

Tap the button, and the console prints `Page said: hello from the web`. Your own web pages call the same function.

To send several values, send a JSON string, and check its shape in your app before you use it. If a message can start something important, such as a payment or a login, read [messages and origins](../guides/messaging.md) first.

## Call a method on the WebView {#capture-the-hybrid-ref}

Methods such as `reload()` are on the object that `hybridRef` gives you. The React `ref` gives you only the native view, without these methods.

```tsx
import { useRef } from 'react'
import { Button, View } from 'react-native'
import {
  NitroWebView,
  type NitroWebViewType,
} from 'nitro-webview'

export default function Browser() {
  const webview = useRef<NitroWebViewType | null>(null)
  return (
    <View style={{ flex: 1 }}>
      <Button title="Reload" onPress={() => webview.current?.reload()} />
      <NitroWebView
        style={{ flex: 1 }}
        source={{ uri: 'https://example.com' }}
        hybridRef={(view) => { webview.current = view }}
      />
    </View>
  )
}
```

Call methods only while the WebView is mounted. Set the stored object to `null` when you remove the WebView, or when its web page process ends on Android.

## Use inline HTML

```tsx
<NitroWebView
  style={{ flex: 1 }}
  source={{
    html: '<h1>Hello, Nitro</h1>',
    baseUrl: 'https://app.example.com',
  }}
/>
```

Relative URLs in the HTML, such as `/logo.png`, are resolved against `baseUrl`. The HTML still comes from your app and not from that server, so decide for yourself how far to trust its content and its messages.
