# JavaScript 실행

결과를 받아야 하면 `evaluateJavaScript`를, 결과가 필요 없으면 `injectJavaScript`를 쓰세요. 페이지를 열 때마다 실행할 코드는 prop으로 넘깁니다.

예제의 `webview`는 [`hybridRef`로 받은 객체](../start/quick-start.md#capture-the-hybrid-ref)입니다.

## 실행하고 결과 받기 {#evaluate-and-read-a-result}

```ts
const json = await webview.evaluateJavaScript('({ title: document.title })')
const result = JSON.parse(json)
console.log(result.title)
```

`evaluateJavaScript`는 두 플랫폼에서 모두 결과를 **JSON 문자열**로 돌려주므로 `JSON.parse`로 한 번 풀어 쓰면 됩니다. 실행하는 코드는 JSON으로 나타낼 수 있는 값을 돌려줘야 합니다. `undefined`와 `null`은 둘 다 문자열 `"null"`이 됩니다.

| 코드의 결과 | 받는 문자열 |
| --- | --- |
| `2` | `2` |
| `'hello'` | `"hello"` |
| `({ a: 1 })` | `{"a":1}` |
| `undefined`, `null` | `null` |

iOS에서는 코드가 실패하거나 결과를 JSON으로 바꿀 수 없으면 Promise가 거부됩니다. Android에서는 코드가 실패해도 결과가 `null`일 때와 똑같이 `"null"`이 옵니다. JSON의 공백과 키 순서는 달라질 수 있으니 문자열을 그대로 비교하지 마세요.

## 결과 없이 실행만 하기 {#run-a-side-effect}

```ts
webview.injectJavaScript("document.body.dataset.theme = 'dark'")
```

아무것도 돌려주지 않으므로 코드가 끝났는지, 성공했는지 알 수 없습니다. 확인해야 한다면 `evaluateJavaScript`를 쓰고, 코드가 `null`이 아닌 값을 돌려주게 하세요.

## 페이지를 열 때마다 실행하기 {#run-on-every-navigation}

`injectedJavaScript`는 iOS에서는 HTML을 다 읽은 뒤에, Android에서는 페이지를 다 연 뒤에 실행됩니다. `injectedJavaScriptBeforeContentLoaded`는 페이지의 스크립트보다 먼저 실행되며, iframe 안에서는 실행되지 않습니다. 오래된 Android WebView는 예외이며 아래에서 설명합니다.

```tsx
<NitroWebView
  source={{ uri: 'https://app.example.com' }}
  injectedJavaScriptBeforeContentLoaded="window.APP_PLATFORM = 'native';"
/>
```

iOS에서는 언제나 페이지의 스크립트보다 먼저 실행됩니다. Android에서는 WebView가 `DOCUMENT_START_SCRIPT`를 지원할 때 그렇습니다. 지원하지 않는 오래된 WebView는 페이지를 여는 동안 한 번 실행하므로 **페이지의 첫 인라인 스크립트가 먼저 실행될 수도 있습니다.**

두 prop을 바꾸면 다음에 여는 페이지부터 새 코드가 실행됩니다. 이미 열린 페이지에서는 다시 실행되지 않습니다.

## JavaScript 끄기 {#disable-javascript}

`javaScriptEnabled={false}`를 넣으면 페이지의 JavaScript가 꺼집니다. 메시지를 주고받거나 코드를 넣을 수도 없고, `history.pushState()`로 바뀐 주소도 `onNavigationStateChange`로 오지 않습니다. iOS에서는 WebView를 만들 때만 적용되므로 나중에 바꾸려면 React `key`를 바꿔 다시 마운트하세요.

JavaScript를 끈 상태에서 메서드는 지금 다음과 같이 동작합니다. [실험 단계(experimental)](../reference/stability.md)인 동작이라 바뀔 수 있습니다.

| 메서드 | iOS | Android |
| --- | --- | --- |
| `evaluateJavaScript` | Promise가 거부됨 | 코드를 실행하지 않고 `"null"`을 돌려줌 |
| `injectJavaScript`, `postMessage` | 아무 일도 하지 않음 | 아무 일도 하지 않음 |

나머지 메서드는 평소처럼 동작합니다.
