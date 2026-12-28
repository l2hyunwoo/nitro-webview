# 쿠키와 세션

쿠키 메서드는 이 WebView가 쓰는 쿠키 저장소를 읽고 씁니다. Android에서는 앱 전체가 저장소 하나를 함께 씁니다. iOS에서는 WebView들이 기본 저장소를 함께 쓰고, 비공개 세션을 켠 WebView에는 저장소가 따로 생깁니다.

예제의 `webview`는 [`hybridRef`로 받은 객체](../start/quick-start.md#capture-the-hybrid-ref)입니다.

## 쿠키 저장하고 읽기 {#write-and-read}

```ts
await webview.setCookie('https://app.example.com', {
  name: 'session',
  value: 'example-token',
  path: '/',
  secure: true,
  httpOnly: true,
})
const cookies = await webview.getCookies('https://app.example.com')
```

URL은 `https://`나 `http://`로 시작하는 전체 주소를 적으세요. `expires`에는 Unix epoch부터 센 시간을 초가 아니라 **밀리초**로 넣습니다. 적지 않으면 세션 쿠키가 됩니다.

Android의 `setCookie`는 이름, 값, domain, path에 `;`나 탭이 아닌 제어 문자가 있으면 거부합니다. iOS에서는 그대로 저장할 수 없는 `httpOnly` 쿠키를 거부합니다. 예를 들어 `;`가 있거나, 쉼표 뒤가 다른 쿠키로 읽히거나, 앞뒤에 공백이 있는 경우입니다. 두 플랫폼 모두 먼 `expires` 날짜를 400일 등으로 줄일 수 있습니다.

iOS에서 `httpOnly` 쿠키를 바꾸려면 `httpOnly: true`를 다시 넣으세요. 넣지 않으면 옛 쿠키가 남고 `setCookie`가 실패합니다. 지난 `expires` 날짜를 넣으면 두 경우 모두 쿠키를 지웁니다.

iOS에서 페이지가 `document.cookie`로 이미 읽은 쿠키는 `httpOnly` 쿠키로 바꾼 뒤에도 옛 값이 보일 수 있습니다. 새로 고쳐도 마찬가지입니다. 전에 스크립트가 읽을 수 있던 쿠키라면 저장한 뒤 새 `key`를 주는 등으로 새 WebView를 여세요. 스크립트가 로그인 값을 읽었을 수 있다면 서버에서 새 값도 발급하세요.

Android에서는 `getCookies()`로 이름과 값만 받을 수 있습니다. iOS에서는 호스트와 경로, `secure` 설정이 URL과 맞는 쿠키를 찾아 `domain`, `path`, `expires`, `secure`, `httpOnly`까지 돌려줍니다.

## 쿠키 저장소의 범위 {#store-scope}

| 설정 | 범위 |
| --- | --- |
| iOS 기본값 | WebKit의 기본 저장소. 이 저장소를 쓰는 모든 WebView가 함께 씀 |
| iOS `incognito` | WebView가 마운트될 때마다 새로 만드는 임시 저장소 |
| Android | 앱 프로세스 전체가 함께 쓰는 `CookieManager` |

**`clearCookies()`는 저장소에 있는 쿠키를 모두 지웁니다.** 저장소를 함께 쓰는 다른 WebView의 쿠키도 사라집니다. Android에서는 앱의 모든 WebView가, iOS에서는 기본 저장소를 쓰는 WebView가 여기에 해당합니다. 한 사이트에서만 로그아웃하려는 것이라면 쓰지 마세요.

`clearCache()`는 캐시한 파일만 지웁니다. 쿠키와 localStorage, 방문 기록은 그대로 남습니다.

## iOS 비공개 세션 {#private-sessions-on-ios}

```tsx
<NitroWebView
  key={`private-${sessionId}`}
  incognito
  source={{ uri: 'https://app.example.com' }}
/>
```

iOS에서 `incognito`와 `sharedCookiesEnabled`는 WebView를 만들 때만 적용됩니다. 나중에 바꾸려면 React `key`를 바꿔 다시 마운트하세요. 둘을 함께 켜면 설정 오류가 납니다.

Android는 비공개 세션을 지원하지 않습니다. `incognito={true}`를 넣으면 페이지를 열지 않고 `onError`로 설정 오류를 보냅니다. 함께 쓰는 쿠키는 그대로 둡니다.

## 앱 쿠키 가져오기 {#import-app-cookies}

iOS에서 `sharedCookiesEnabled`를 켜면 첫 페이지를 열기 전에 앱의 `HTTPCookieStorage`에 있는 쿠키를 WebView로 한 번 복사합니다. 만료된 쿠키는 빼고, 이름과 domain, path가 같은 쿠키는 덮어씁니다. 그 뒤에 바뀐 쿠키는 **복사하지 않습니다.** Android는 이 prop을 무시합니다.

WebView 없이 쿠키를 다루려면 [Nitro Cookies](https://l2hyunwoo.github.io/react-native-nitro-cookies/)를 쓰세요. 이때 WebView와 같은 저장소를 골라야 합니다. `incognito`를 켠 WebView의 저장소에는 다른 모듈에서 접근할 수 없습니다.
