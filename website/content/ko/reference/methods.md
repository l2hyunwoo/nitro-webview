# Methods

[`hybridRef`로 받은 객체](../start/quick-start.md#capture-the-hybrid-ref)에서 호출합니다. 이 객체의 타입은 `NitroWebViewType`입니다. 0.2.2부터는 `hybridRef`에 함수를 바로 넘기면 됩니다. 0.2.1에서는 `hybridRef={callback(handler)}`로 감싸야 하고, 이 방법은 지금도 쓸 수 있습니다.

| Method | Return | 동작 |
| --- | --- | --- |
| `goBack()` | `void` | 방문 기록에서 뒤로 갑니다. |
| `goForward()` | `void` | 방문 기록에서 앞으로 갑니다. |
| `reload()` | `void` | 현재 페이지를 새로 고칩니다. HTML을 직접 넣은 경우, iOS는 `baseUrl`에 HTTP 또는 HTTPS 주소를 지정했을 때만 해당 주소로 페이지를 요청할 수 있습니다. Android는 같은 HTML을 다시 보여 줍니다. |
| `stopLoading()` | `void` | 로드 중단. iOS는 대기 중인 탐색 결정과 공유 쿠키 가져오기를 기다리는 source도 취소. |
| `evaluateJavaScript(code: string)` | `Promise<string>` | 코드를 실행하고 결과를 JSON 문자열로 받습니다. `JSON.parse`로 한 번 풀어 쓰세요. iOS에서는 코드가 실패하거나 결과를 JSON으로 바꿀 수 없으면 Promise가 거부됩니다. Android에서는 코드가 실패해도 결과가 `null`일 때와 똑같이 `"null"`이 옵니다. |
| `injectJavaScript(code: string)` | `void` | 결과 없이 코드만 실행합니다. 언제 끝났는지, 성공했는지는 알 수 없습니다. |
| `postMessage(data: string)` | `void` | 페이지에 메시지를 한 번 보냅니다. 페이지에서는 iOS라면 `window`, Android라면 `document`로 받습니다. |
| `getCookies(url: string)` | `Promise<Cookie[]>` | URL의 쿠키를 읽습니다. URL은 `https://`나 `http://`로 시작하는 전체 주소를 적으세요. Android에서는 이름과 값만 받습니다. iOS에서는 이 WebView가 쓰는 쿠키 저장소에서 읽습니다. |
| `setCookie(url: string, cookie: Cookie)` | `Promise<void>` | 이 WebView가 쓰는 쿠키 저장소에 저장합니다. `expires`는 밀리초로 넣습니다. |
| `clearCookies()` | `Promise<void>` | 쿠키 저장소에 있는 모든 사이트의 쿠키를 지웁니다. 저장소를 함께 쓰는 다른 WebView의 쿠키도 사라집니다. |
| `clearCache()` | `Promise<void>` | 캐시한 파일만 지웁니다. 쿠키와 DOM storage, 방문 기록은 그대로 남습니다. 캐시를 함께 쓰는 다른 WebView에도 영향을 줍니다. Android에서는 앱의 모든 WebView가, iOS에서는 같은 저장소를 쓰는 WebView가 여기에 해당합니다. |
| `clearHistory()` | `Promise<void>` | Android에서 현재 페이지만 남기고 방문 기록을 지웁니다. iOS에서는 효과가 없습니다. |
| `requestFocus()` | `Promise<void>` | WebView에 포커스를 요청합니다. Promise가 완료되어도 WebView나 페이지 안의 입력란이 포커스를 받았다고 보장할 수 없습니다. |

## 수명과 오류 {#lifecycle-and-failures}

Android에서는 웹 페이지 프로세스(renderer)가 죽을 수 있습니다. 그 뒤에 전에 받은 객체로 `void` 메서드를 호출하면 아무 일도 일어나지 않고, Promise를 돌려주는 메서드는 `NitroWebViewState` 오류로 거부됩니다. 다시 시도하려면 WebView를 다시 마운트하고 새로 받은 객체를 쓰세요. 이미 시작한 쿠키와 캐시 작업은 끝까지 실행될 수 있습니다.

iOS에서는 WebView를 화면에서 없앤 뒤에 쿠키나 캐시 메서드를 호출하면 Promise가 거부됩니다. 기본 저장소를 대신 쓰지 않습니다.

자세한 내용은 [JavaScript 실행](../guides/javascript.md), [쿠키와 세션](../guides/cookies.md), [문제 해결](../guides/troubleshooting.md)에 있습니다.
