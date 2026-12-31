# 탐색 제어

앱이 시작하는 로드는 `source`로 지정합니다. 플랫폼의 탐색 가로채기 훅에 전달된 요청은 콜백으로 허용하거나 취소합니다.

## 요청 허용·취소 {#allow-or-cancel-a-request}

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

공개 핸들러는 `ShouldStartLoadRequest`를 받아 `boolean | Promise<boolean>`을 반환합니다. `true`일 때만 페이지를 엽니다. `false`나 다른 값은 요청을 취소합니다. 핸들러가 예외를 던지거나 거부된 Promise를 반환해도 취소합니다. Android는 핸들러를 호출하지 못했을 때도 취소합니다. 취소한 요청은 `onError`를 보내지 않습니다.

### 응답 시간 {#timing}

| 플랫폼 | 동작 |
| --- | --- |
| Android | 응답이 늦으면 먼저 탐색을 취소하고, `true`가 오면 다시 엽니다. [Android의 늦은 응답](#late-answers)을 확인하세요. |
| iOS | 라이브러리의 시간 제한이 없습니다. 미완료 Promise는 탐색을 계속 대기시킬 수 있습니다. `stopLoading()`, 핸들러 제거, 뷰 제거, 콘텐츠 프로세스 종료 시 대기 결정을 취소합니다. |

### Android의 늦은 응답 {#late-answers}

Android는 `boolean` 응답을 바로 적용합니다. `createOriginWhitelistGuard`처럼 타이머·네트워크·네이티브 코드를 기다리지 않는 Promise도 바로 적용합니다.

React Native는 JavaScript를 다른 스레드에서 실행하므로 핸들러가 실행되는 동안 메인 스레드가 기다립니다. 이 대기는 약 250ms 뒤에 끝납니다. JavaScript가 바빠서 응답이 그보다 늦으면 늦은 응답으로 처리합니다. 핸들러를 짧게 유지하세요.

응답이 더 늦으면 WebView가 먼저 탐색을 취소합니다. `true`가 오면 같은 URL을 다시 열고, `false`거나 Promise가 거부되면 아무것도 하지 않습니다. 응답이 오지 않으면 페이지는 열리지 않습니다.

- 새 탐색, `source` 변경, `goBack()`, `goForward()`, `reload()`, `stopLoading()`, 핸들러 제거, 뷰 제거가 일어나면 기다리던 응답을 버립니다.
- 페이지가 `location.href`로 URL을 다시 엽니다. 사용자 제스처는 유지되지 않고, `location.replace()`도 히스토리 항목을 추가합니다.
- 앱의 `source` 로드가 리다이렉트됐거나 `javaScriptEnabled`가 `false`면 앱이 URL을 로드합니다. 이 요청에는 `Referer`와 `source` 헤더가 없고, `SameSite=Strict` 쿠키가 포함될 수 있습니다.
- iframe은 다시 열 수 없습니다. `interceptSubframeNavigation`을 켰을 때 응답이 늦으면 iframe 요청을 항상 막습니다.

가능하면 `boolean`을 반환하세요.

### 적용 범위 {#coverage}

Android의 앱 주도 `source` 로드와 POST 요청에는 이 훅이 호출되지 않습니다. 하위 리소스 요청도 적용 대상이 아닙니다. Android iframe은 `interceptSubframeNavigation`으로 활성화하며, iOS는 이 설정 없이도 iframe 요청을 전달합니다.

탐색 유틸리티는 전체 네트워크 보안 경계가 아닙니다. 메시지·미디어 origin 정책을 별도로 설정하세요.

## 새 창 {#new-windows}

`target="_blank"`와 `window.open()`은 `onOpenWindow`로 전달됩니다. 두 번째 네이티브 WebView는 만들지 않습니다.

`onOpenWindow`가 없을 때:

- **iOS:** 현재 뷰에서 목적지를 로드합니다. 먼저 `onShouldStartLoadWithRequest`를 부르며, 여기서 막을 수 있습니다. 더 새로운 탐색이 요청된 뒤에 응답하면 목적지를 열지 않습니다. `#fragment` 링크도 여기에 들어가지만, `history.pushState()`, `history.replaceState()`, 같은 문서 안의 `history.back()`은 들어가지 않습니다.
- **Android:** 아무것도 열리지 않고 `onShouldStartLoadWithRequest`도 부르지 않습니다.

`onOpenWindow`가 있으면 두 플랫폼 모두 스스로 열지 않습니다. 현재 뷰에서 열려면 `source`를 바꾸세요. 콜백의 반환값은 사용하지 않습니다.

주소는 페이지가 보낸 값이고, 다른 사이트의 iframe이 보냈을 수도 있습니다. 같은 뷰에서 열 때도 사용하기 전에 확인하세요.

```tsx
onOpenWindow={({ nativeEvent }) => {
  if (originMatches(nativeEvent.url, ['https://app.example.com'])) {
    setSource({ uri: nativeEvent.url })
  }
}}
```

`source.uri`에는 `javascript:` 주소를 쓸 수 없습니다. WebView는 지금 페이지를 유지하고 `onError`를 부릅니다.

## 히스토리와 SPA {#history-and-spa-routes}

Hybrid ref의 `goBack()`, `goForward()`를 호출합니다. `onNavigationStateChange`의 `canGoBack`, `canGoForward`로 이동 가능 여부를 확인합니다.

SPA의 `pushState`, `replaceState`, `popstate`는 탐색 상태에 반영됩니다. 가로채기 콜백에는 전달되지 않으며 이 콜백으로 취소할 수 없습니다.

## POST와 헤더 {#post-and-headers}

```tsx
<NitroWebView source={{
  uri: 'https://app.example.com/submit',
  method: 'POST',
  body: 'name=Nitro&source=app',
}} />
```

POST는 HTTP(S) URL이 필요합니다. GET에 body를 지정할 수 없습니다. Android POST는 비어 있지 않은 `source.headers`, `defaultHeaders`를 허용하지 않습니다.

헤더를 지원하는 source 로드에서는 source 헤더가 기본 헤더보다 우선하며 이름의 대소문자를 구분하지 않습니다. 한 map 안의 중복 논리 이름은 `NitroWebViewSource` 오류입니다. 리다이렉트·링크·iframe·하위 리소스에 헤더를 다시 적용하지 않습니다.
