# 첫 WebView

페이지를 열고, 페이지가 보낸 메시지를 받고, 앱에서 페이지를 새로 고쳐 봅니다.

## 페이지 열기 {#render-a-page}

WebView의 크기와 열 페이지(`source`)를 정합니다. 이벤트에는 함수를 넘기면 됩니다.

```tsx
import { NitroWebView } from '@nitro-webview/react-native'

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

`onLoadEnd`는 페이지를 여는 데 실패했을 때도 호출됩니다. 성공했을 때만 할 일은 `onLoad`에 넣으세요.

## 페이지가 보낸 메시지 받기 {#send-a-page-message}

페이지에서 `window.ReactNativeWebView.postMessage()`를 호출하면 앱의 `onMessage`로 문자열이 옵니다. 버튼 하나가 있는 HTML로 확인해 보세요.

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

버튼을 누르면 콘솔에 `Page said: hello from the web`이 찍힙니다. 직접 만든 웹 페이지에서도 같은 함수를 호출하면 됩니다.

여러 값을 보낼 때는 JSON 문자열로 바꿔 보내고, 앱에서는 받은 값의 형태가 맞는지 확인한 뒤에 쓰세요. 메시지를 받아 결제나 로그인 같은 중요한 일을 한다면 [메시지와 origin](../guides/messaging.md)을 먼저 읽어 보세요.

## 앱에서 WebView의 메서드 호출하기 {#capture-the-hybrid-ref}

`reload()` 같은 메서드는 `hybridRef`로 받은 객체에 있습니다. React의 `ref`로는 네이티브 뷰만 받을 수 있고 이 메서드는 없습니다.

```tsx
import { useRef } from 'react'
import { Button, View } from 'react-native'
import {
  NitroWebView,
  type NitroWebViewType,
} from '@nitro-webview/react-native'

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

메서드는 WebView가 마운트되어 있는 동안에만 호출하세요. WebView를 화면에서 없앴거나 Android에서 웹 페이지 프로세스가 죽었다면 보관해 둔 객체를 `null`로 비워야 합니다.

## 앱에서 만든 HTML 보여 주기 {#use-inline-html}

```tsx
<NitroWebView
  style={{ flex: 1 }}
  source={{
    html: '<h1>Hello, Nitro</h1>',
    baseUrl: 'https://app.example.com',
  }}
/>
```

HTML 안에 `/logo.png` 같은 상대 주소가 있으면 `baseUrl`을 기준으로 찾습니다. `baseUrl`을 적어도 HTML은 그 서버가 아니라 앱에서 온 것이므로, 내용과 메시지를 얼마나 믿을지는 직접 정해야 합니다.
