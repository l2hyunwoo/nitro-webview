# 메시지와 origin

페이지는 앱에 문자열을 보냅니다. WebView 안에 있는 페이지와 iframe은 모두 메시지를 보낼 수 있으니, 누가 보냈는지 확인한 뒤에 처리하세요.

## 메시지 받기 {#receive-a-message}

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

origin은 `https://app.example.com`처럼 프로토콜과 호스트, 포트로 이루어진 주소입니다. `sourceOrigin`과 `isMainFrame`은 네이티브 코드가 알려 주는 값이라 페이지가 속일 수 없습니다. 보낸 쪽을 확인할 때 `nativeEvent.url`을 쓰면 안 됩니다. iframe이 보낸 메시지에도 **최상위 페이지의 URL**이 들어 있기 때문입니다. 메시지 안에 적힌 origin도 믿을 수 없습니다.

그다음 메시지의 타입과 필드가 맞는지, 이 페이지가 요청해도 되는 일인지 확인하세요.

## 메시지를 받을 origin 정하기 {#configure-exact-origins}

`allowedMessageOrigins`로 앱에 들어올 메시지를 정합니다.

- 적지 않으면 모든 메시지를 받습니다.
- `[]`를 넣으면 하나도 받지 않습니다.
- HTTP(S) origin을 배열로 넣으면 그 origin에서 보낸 메시지만 받습니다.

origin은 `https://app.example.com`처럼 적습니다. 끝에 `/`를 붙여도 되지만 경로, 사용자 이름과 비밀번호, 와일드카드, 쿼리, `#` 뒤의 값, 포트 0은 쓸 수 없습니다. 잘못 적은 항목이 하나라도 있으면 모든 메시지를 막고, `onError`에 domain이 `NitroWebViewConfiguration`인 오류를 보냅니다.

목록에 있는 origin이라면 iframe이 보낸 메시지도 받습니다. 페이지가 직접 보낸 것만 받으려면 `isMainFrame`을 확인하세요. `baseUrl` 없이 연 HTML처럼 origin이 없는 문서는 `"null"`로 표시되고, 목록의 어떤 항목과도 맞지 않습니다.

Android에서는 기기의 WebView가 `WEB_MESSAGE_LISTENER`를 지원해야 누가 보냈는지 알 수 있습니다. 지원하지 않는 오래된 WebView에서는 `sourceOrigin`과 `isMainFrame` 없이 메시지만 옵니다. 이런 기기에서 `allowedMessageOrigins`를 넣으면 메시지를 모두 막고 설정 오류를 보냅니다.

## 페이지에 메시지 보내기 {#send-a-message-to-the-page}

[`hybridRef`로 받은 객체](../start/quick-start.md#capture-the-hybrid-ref)에서 `postMessage('hello from native')`를 호출합니다. iOS와 Android는 메시지를 서로 다른 곳에 전달하므로 웹 페이지에서는 두 곳에 모두 리스너를 등록하세요.

```js
function receive(event) {
  console.log(event.data)
}
window.addEventListener('message', receive)   // iOS
document.addEventListener('message', receive) // Android
```

페이지에 리스너가 없을 때 보낸 메시지는 사라지고 오류도 나지 않습니다. 보내기 전에 리스너부터 등록하세요. JavaScript도 켜져 있어야 합니다.
