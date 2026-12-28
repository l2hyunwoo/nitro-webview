# Events

이벤트 prop에는 함수를 넘깁니다. 대부분은 `event.nativeEvent`에 값이 들어 있지만 `onNavigationStateChange`와 `onShouldStartLoadWithRequest`는 payload를 바로 받습니다.

## 로드 수명 {#load-lifecycle}

| 결과 | 순서 |
| --- | --- |
| 성공 | `onLoadStart` → `onLoad` → `onLoadEnd` |
| 네트워크 실패 | `onLoadStart` → `onError` → `onLoadEnd` |
| 최상위 페이지의 HTTP 4xx/5xx | `onLoadStart` → `onHttpError` → `onLoadEnd`. `onLoad`는 오지 않음. Android에서는 `onHttpError`가 `onLoadStart`보다 먼저 올 수 있음 |

HTML을 직접 넣어 열면 이벤트의 `url`은 iOS에서 `baseUrl`, Android에서 `about:blank`입니다.

페이지를 여는 중에 다른 페이지를 열기 시작하면 iOS에서는 domain이 `NSURLErrorDomain`이고 code가 `-999`인 `onError`가 옵니다. Android에서는 오류가 오지 않습니다.

iOS에서 열던 페이지가 HTTP(S) 다운로드로 바뀌면 `onLoadStart` 다음에 `onLoadEnd`가 오고, `onLoad`와 `onError`는 오지 않습니다.

`onLoadProgress`는 얼마나 열렸는지를 0부터 1 사이로 어림해 알려 줍니다. 중간 값을 건너뛰기도 하고, 1이 되어도 성공했다는 뜻은 아닙니다. 성공했는지는 `onLoad`로 확인하세요. `onLoad`와 `onLoadEnd`에서 `loading`은 `false`입니다.

## 탐색 상태 {#navigation-state}

`onNavigationStateChange`는 `url`, `title`, `loading`, `canGoBack`, `canGoForward`가 든 `WebViewNavigationState`를 받습니다. SPA가 `history.pushState()` 등으로 방문 기록을 바꿀 때도 호출됩니다.

`onShouldStartLoadWithRequest`는 `nativeEvent` wrapper 없이 `ShouldStartLoadRequest`를 받습니다. 공개 반환 타입은 `boolean | Promise<boolean>`입니다. `mainDocumentURL`과 `hasTargetFrame`은 iOS에서만 제공하고, Android의 `navigationType`은 항상 `'other'`입니다. [탐색 제어](../guides/navigation.md)를 참고하세요.

## 메시지와 새 창 {#messages-and-windows}

`WebViewMessageEvent`에는 문자열 `data`와 최상위 페이지의 `url`이 들어 있습니다. `sourceOrigin`과 `isMainFrame`은 네이티브 코드가 알려 주는 값으로, 누가 메시지를 보냈는지 나타냅니다. 오래된 Android WebView에서는 이 두 값이 없습니다. 메시지를 처리하기 전에 [누가 보냈는지 확인하세요](../guides/messaging.md).

`OpenWindowEvent.nativeEvent.url`은 요청한 목적지입니다. 핸들러를 등록하면 기본 in-place 로드를 생략합니다. Boolean 반환값으로 결정하지 않습니다.

## 오류 domain {#error-domains}

| Domain·이벤트 | 의미 |
| --- | --- |
| `NitroWebViewSource` | `source`와 헤더의 조합이 잘못됨. code는 `-1` |
| `NitroWebViewConfiguration` | 설정이나 `allowedMessageOrigins`가 잘못됐거나 지원하지 않음 |
| `NitroWebViewDownload` | blob 다운로드 실패. code는 `-1`. 페이지는 열린 상태 그대로임 |
| `onError`의 그 밖의 domain | 페이지를 여는 동안 iOS나 Android에서 난 오류. `code`와 `description`을 확인 |
| `onHttpError` | 최상위 페이지의 응답이 HTTP 4xx/5xx임. `statusCode`, `url`, `description`이 들어 있음 |

설정이나 `source` 오류는 `onLoadStart`보다 먼저 올 수 있으니 `onLoadStart`를 기다리지 말고 처리하세요. HTTP 오류가 나도 서버가 보낸 오류 페이지는 화면에 나올 수 있습니다. 리다이렉트를 거치면 `onHttpError`가 여러 번 올 수도 있습니다.

## Renderer와 스크롤 {#renderer-and-scrolling}

`onRenderProcessGone`은 웹 페이지 프로세스(renderer)가 죽으면 호출됩니다. Android에서는 API 26 이상이어야 하고, `nativeEvent.didCrash`로 충돌 때문에 죽었는지 알 수 있습니다. iOS에서 `didCrash`는 `undefined`입니다. 복구하는 방법은 [문제 해결](../guides/troubleshooting.md#renderer-recovery)에 있습니다.

`onScroll`은 호출 횟수를 줄이지 않으므로, 오래 걸리는 작업은 핸들러에서 직접 줄여야 합니다. iOS에서는 모든 필드에 값이 있습니다. Android에서는 `contentOffset`만 쓰세요. `contentSize`는 항상 0이고 나머지 필드는 `undefined`입니다.

이벤트마다 어떤 필드가 있는지는 [Types](./types.md)에 있습니다.
