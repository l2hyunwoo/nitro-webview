# 마이그레이션

익숙한 WebView 개념을 사용하지만 API와 동작을 확인하고 변경해야 합니다.

## react-native-webview에서 전환 {#from-react-native-webview}

| 기존 패턴 | Nitro WebView |
| --- | --- |
| `WebView` import | Named export인 `NitroWebView` |
| 일반 이벤트 함수 | 일반 함수 |
| React `ref`의 WebView 메서드 | `hybridRef={handler}` |
| `originWhitelist` prop | 탐색 콜백에 `createOriginWhitelistGuard` 적용 |
| 동기 가로채기 가정 | 공개 `boolean \| Promise<boolean>`과 플랫폼별 대기 동작 |
| 페이지의 `ReactNativeWebView.postMessage` | 같은 문자열 계약 |

문서에 있는 prop만 구현합니다. react-native-webview의 모든 prop에 대응하는 기능이 있는 것은 아닙니다. [Props](../reference/props.md)와 [플랫폼 지원](../reference/platforms.md)을 확인하세요.

## 0.x에서 1.0으로 전환 {#from-0-x-to-1-0}

1.0은 패키지 이름이 바뀌고 Nitro Modules 1.0을 사용합니다. Prop, 메서드, 이벤트, payload의 이름과 타입은 그대로입니다. 달라지는 점은 다음과 같습니다.

- `nitro-webview` 대신 `@nitro-webview/react-native`를 설치하고 import를 모두 바꿉니다.
- Nitro Modules peer가 1.0 사전 배포 버전 하나로 고정되고 `nitro-core`가 새로 필요합니다. 함께 쓰는 다른 Nitro 라이브러리도 Nitro Modules 1.0을 지원해야 합니다.
- iOS에서는 CocoaPods 대신 Swift Package Manager로 연결합니다. `npx react-native spm add --deintegrate`로 앱을 전환하세요. 자세한 내용은 [설치](../start/installation.md#ios)에 있습니다. 최소 버전은 iOS 16입니다.
- `callback()`은 deprecated이며 받은 인자를 그대로 반환합니다. 이벤트 prop은 Nitro Modules 0.x의 `{ f }` 객체를 더 이상 받지 않습니다. Nitro Modules 1.0에는 `callback`이 없으니 `react-native-nitro-modules`에서 가져오던 코드는 지우세요.
- `NitroWebViewType`과 `NitroWebViewMethods`는 Nitro Modules 0.x의 `HybridView` 타입을 더 이상 확장하지 않습니다.
- 컴포넌트가 내부에서 쓰던 helper는 더 이상 export하지 않습니다. [제거된 export](#removed-exports)를 확인하세요.
- Android에서 `setTimeout`, `fetch`, 네이티브 코드를 기다린 탐색 응답도 적용됩니다. 0.x는 250ms 뒤에 탐색을 허용했습니다. 1.0은 응답이 올 때까지 탐색을 막으므로, 끝나지 않는 Promise는 페이지를 열지 않습니다. [늦은 응답](./navigation.md#late-answers)을 확인하세요.
- 탐색 핸들러가 예외를 던지거나 거부된 Promise를 반환하면 두 플랫폼 모두 요청을 막습니다. Android는 핸들러를 호출하지 못했을 때도 막습니다. 0.x는 이런 요청을 허용했습니다. 이전처럼 허용하려면 핸들러에서 오류를 잡아 `true`를 반환하세요.
- 탐색 핸들러의 최종 값이 `true`일 때만 페이지를 엽니다. 최종 값은 핸들러가 반환한 값이거나 Promise가 끝난 값입니다. `return`이 없는 핸들러의 `undefined`처럼 다른 값이면 두 플랫폼 모두 요청을 막습니다. 0.x는 boolean이 아닌 값을 허용했습니다. 페이지를 열어야 하는 모든 경로에서 `true`를 반환하세요.
- Android에서 `file://` URL은 기본으로 열리지 않고 `onError`로 알립니다. 내려받은 HTML처럼 기기의 파일을 여는 WebView에는 `allowFileAccess`를 `true`로 지정하세요. 직접 관리하지 않는 페이지를 보여주는 WebView에서는 켜지 마세요. 앱 asset(`file:///android_asset/`), 파일 입력, 다운로드는 바꿀 것이 없습니다.

`nitro-webview` 0.x는 별도 릴리스 라인으로 계속 제공합니다.

### 제거된 export {#removed-exports}

0.x에서 export했지만 컴포넌트를 쓰는 데는 필요 없던 helper와 타입입니다.

| 제거된 항목 | 대신 쓸 것 |
| --- | --- |
| `buildPostMessageScript`, `encodeJsStringLiteral` | Ref의 [`postMessage()`](../reference/methods.md) |
| `BRIDGE_NAME` | 문자열 `'ReactNativeWebView'` |
| `ANDROID_NATIVE_BRIDGE_NAME`, `buildBridgeScript`, `evaluateBridgeScript`, `BridgePlatform`, `IosBridgeSandbox`, `AndroidBridgeSandbox`, `AndroidNativeBridge`, `WebKitMessageHandler` | 없음. 페이지 bridge는 컴포넌트가 설치합니다 |
| `createLoadStartDispatcher`, `createLoadDispatcher`, `createLoadEndDispatcher`, `LoadStartDispatcher`, `LoadDispatcher`, `LoadEndDispatcher`, `LoadEndOutcome`, `NativeLoadStartPayload`, `NativeLoadPayload`, `NativeLoadEndPayload` | `onLoadStart`, `onLoad`, `onLoadEnd` prop |
| `OnLoadStart`, `OnLoad`, `OnLoadEnd` | `NonNullable<NitroWebViewProps['onLoadStart']>`. 나머지 prop도 같은 방식입니다 |
| `sourceToCommand`, `normalizeHtmlSource`, `NativeViewCommand`, `LoadUrlCommand`, `LoadHtmlCommand` | `source` prop. Source 종류는 `isUriSource`, `isHtmlSource`로 구분합니다 |
| `BlobDownloadRequest`, `BlobDownloadResult` | `onFileDownload` prop |

## 0.3.0에서 0.3.2로 전환 {#from-0-3-0-to-0-3-2}

0.3.2에는 Nitro Modules `^0.37.2`가 필요합니다. `nitro-webview`와 `react-native-nitro-modules`를 함께 올린 뒤 Android/iOS 네이티브 앱을 다시 빌드하세요. React Native peer 범위는 `>=0.88.0 <0.90.0`으로 넓어져 0.88을 유지해도 되고 0.89로 올려도 됩니다. React 범위는 `^19.3.0` 그대로입니다.

iOS에서 0.x는 여전히 CocoaPods로만 연결합니다. React Native 0.89로 만든 새 앱은 Swift Package Manager를 기본으로 사용합니다. 앱이 Swift Package Manager를 쓴다면 먼저 [CocoaPods로 전환](https://l2hyunwoo.github.io/nitro-webview/ko/start/installation.html#ios)하세요.

Prop·메서드·TypeScript 타입은 같습니다. 달라지는 동작은 다음과 같습니다.

- `originMatches`, `createOriginWhitelistGuard`, `wrapWithOriginWhitelist`가 origin을 엄격하게 해석합니다. 0.3.0까지는 조작된 URL의 origin이 허용 목록에 없어도 검사를 통과할 수 있었습니다. 자세한 내용은 [보안 권고](https://github.com/l2hyunwoo/nitro-webview/security/advisories/GHSA-qx5m-h9qm-mhp9)에 있습니다. `http`와 `https` origin 패턴은 바꾸지 않아도 됩니다. Custom scheme은 이제 host까지 origin으로 비교하므로, 모든 host를 허용하려면 `myapp://` 대신 `myapp://*`로 쓰세요. Nitro Modules를 아직 올릴 수 없다면 `nitro-webview@0.3.1`을 사용하세요. 이 수정이 들어 있고 peer 범위는 0.3.0과 같습니다.
- Android에서 페이지를 로드하는 중에 `source`가 바뀌면, 로드에 성공한 새 페이지의 `onLoadStart`, `onLoad`, `onLoadEnd`가 이 순서로 한 번씩 발생합니다. 중단된 페이지의 이벤트에 새 페이지의 URL이 들어가지 않습니다.
- 53, 58 같은 오래된 Android System WebView에서도 `injectedJavaScriptBeforeContentLoaded`가 페이지마다 한 번 실행되고, `onNavigationStateChange`가 `history.pushState`와 `history.replaceState`를 알립니다. 다만 스크립트가 [페이지 자체 스크립트보다 늦게 실행](./javascript.md#run-on-every-navigation)될 수 있고, 라이브러리 스크립트가 실행되기 전의 history 호출은 알리지 않습니다. HTML `source`를 `reload()`할 때도 로드 이벤트가 발생하고 `injectedJavaScript`가 다시 실행됩니다.

Android에서 빠진 이벤트나 스크립트를 앱에서 따로 처리했다면 같은 작업이 두 번 실행되지 않는지 확인하세요. 오래된 WebView에서 스크립트가 늦게 실행되는 경우에 대비한 코드는 남겨 두세요.

## 0.2.2에서 0.3.0으로 전환 {#from-0-2-2-to-0-3-0}

0.3.0의 peer 범위는 React Native `~0.88.0`, React `^19.3.0`, Nitro Modules `^0.37.1`입니다. 세 의존성을 함께 올린 뒤 Android/iOS 네이티브 앱을 다시 빌드하세요. React Native 0.85를 유지해야 한다면 `nitro-webview@0.2.2`를 사용하세요.

Prop·메서드·이벤트와 그 동작은 같습니다. TypeScript에서 일반 React `ref`의 타입은 React Native의 `HostInstance`로 바뀝니다. Android Gradle Plugin 9에 내장된 Kotlin을 사용하는 앱에서도 라이브러리를 빌드할 수 있습니다.

## 0.2.1에서 0.2.2로 전환 {#from-0-2-1-to-0-2-2}

이벤트 prop과 `hybridRef`에 일반 함수를 전달할 수 있습니다. 기존 `callback(fn)`과 비동기 탐색 핸들러도 계속 지원합니다. 핸들러를 제거하려면 `undefined`를 전달하세요. 컴포넌트가 네이티브 콜백 형식을 처리하며, 이벤트 payload와 탐색 대기 동작은 같습니다. 일반 React `ref`는 WebView 메서드가 아닌 host view를 제공합니다.

## 0.2.0에서 0.2.1로 전환 {#from-0-2-0-to-0-2-1}

업그레이드 후 Android/iOS 네이티브 앱을 다시 빌드하세요. 공개 메서드 시그니처와 의존성 범위는 같습니다.
source 값이 같으면 페이지를 유지합니다. source 헤더 변경 시 로드하는 기존 동작은 유지하며,
`defaultHeaders`만 바뀌면 탐색하지 않습니다. 메시지·탐색 콜백을 제거해도 페이지를 유지합니다.
Android 초기 스크립트는 main frame에서 실행하며 prop 배치당 한 번 갱신합니다.
메시지 origin 검사는 유지하고 컴파일한 허용 목록을 재사용합니다.

iOS는 메시지를 WebKit 함수 인자로 전달합니다. Android는 JNI 호출 전에 전달 스크립트를 이스케이프해
NUL을 보존하고 UI 스레드의 치환 작업을 줄입니다. 네이티브 코드도 바뀌므로
Metro 새로고침이나 JavaScript OTA 업데이트만으로 업그레이드할 수 없습니다.

## 0.1.0에서 0.2.0으로 전환 {#from-0-1-to-the-0-2-candidate}

`0.2.0`에 적용되는 변경사항입니다. JavaScript 패키지·생성 바인딩과 맞는 네이티브 앱을 다시 빌드하세요.
출시된 버전의 동작은 설치한 패키지의 README와 비교하세요.

### 의존성과 네이티브 아키텍처 {#dependencies-and-native-architecture}

0.2.0은 제한이 없던 peer 범위를 React Native `~0.85.3`, React `19.2.3`, Nitro Modules `^0.35.9`로 좁힙니다.
범위 밖의 소비자는 peer 의존성 충돌을 받습니다. 검증 기준에 따른 정책이며 다른 React Native 버전이 호환되지 않는다는 뜻은 아닙니다.
네이티브 뷰에는 New Architecture가 필요합니다. 개발용 Nitro Modules와 Nitrogen은 `0.35.9`로 고정합니다.
[설치 요구사항](../start/installation.md#requirements)을 확인하세요.

### JavaScript 평가 결과는 JSON 텍스트 {#javascript-evaluation-returns-json}

`evaluateJavaScript()`는 여전히 `Promise<string>`을 반환하며, 두 플랫폼의 성공 결과는 JSON 문자열입니다.
값이 필요하면 `JSON.parse()`를 한 번 적용하세요.

```ts
const title = JSON.parse(await ref.evaluateJavaScript('document.title'))
```

문자열 결과에는 JSON 따옴표가 포함됩니다. 객체와 배열은 JSON 구문을 사용하며 `null`과 `undefined`는 문자열 `'null'`입니다.
이전 iOS의 `String(describing:)` 출력이나, 값이 없을 때 빈 문자열을 기대하지 마세요.
반환 문자열 자체를 인코딩할 목적이 아니라면 `JSON.stringify()`를 추가로 적용하지 마세요.
계약은 JSON으로 표현할 수 있는 값에 한정하며 객체 키 순서와 공백은 보장하지 않습니다.
네이티브 평가 오류는 Promise를 거부할 수 있습니다. Android는 예외와 null 결과를 구분하지 못하면 `'null'`을 반환할 수 있습니다.

### Origin 유틸리티의 두 조건 적용 {#origin-helpers-apply-both-decisions}

`wrapWithOriginWhitelist(handler, patterns)`는 origin이 일치하는 이벤트에도 핸들러 결과를 적용합니다.
기본 패턴 상수와 복사한 배열은 같은 정책을 사용합니다. 핸들러의 `false`는 기본 패턴과 일치하는 URL도 차단하며, `true`도 패턴 밖의 URL을 허용하지 않습니다.
예외와 Promise 거부는 네이티브 탐색의 fallback으로 전달됩니다.
이 유틸리티는 전달받은 탐색 이벤트만 검사합니다. 모든 네트워크 요청, Android 초기 source·POST 요청, 메시지 origin을 필터링하지 않습니다.
`onMessage.nativeEvent.url`은 최상위 페이지를 나타내며 메시지를 보낸 프레임의 신원을 증명하지 않습니다.

### Android renderer 복구에는 재마운트 필요 {#renderer-recovery-requires-an-android-remount}

Android API 26 이상에서 renderer가 종료되면 해당 WebView를 정리·파괴한 뒤 `onRenderProcessGone`을 한 번 발생시킵니다.
활성 hybrid ref를 비우고 복구 화면을 표시하세요. 사용자가 재시도를 선택하면 React `key`를 바꾸고 `hybridRef`로 새 ref를 받으세요.
이전 ref의 void 메서드는 아무 동작도 하지 않습니다. Promise 메서드와 대기 중인 JavaScript 평가는 `NitroWebViewState`로 거부됩니다.
이미 플랫폼에 제출된 cookie·cache 작업은 완료될 수 있습니다.
재마운트하면 페이지 이력과 입력이 사라집니다. POST source를 자동 재전송하지 마세요. 앱에서 재시도 데이터와 시점을 정하세요.
iOS에서는 `reload()`로 content process를 복구합니다.

### iOS 세션과 초기 설정 {#ios-sessions-and-initial-settings}

iOS의 `incognito`, `javaScriptEnabled`, `sharedCookiesEnabled`는 마운트 시 적용됩니다. 변경하려면 React `key`를 바꾸세요.
이후 변경은 `NitroWebViewConfiguration`을 발생시키고 같은 props 배치의 source 갱신을 차단합니다.
`incognito=true`와 `sharedCookiesEnabled=true`를 함께 사용하면 설정 오류입니다.
비공개 iOS 인스턴스마다 별도 비영구 store를 사용하며 cookie·cache 메서드도 해당 store에 적용됩니다.
`sharedCookiesEnabled`는 첫 로드 전에 앱 cookie를 한 번 가져오며 이후 계속 동기화하지 않습니다.
JavaScript를 끄면 라이브러리 bridge, history shim, script injection도 꺼집니다.
Android는 `incognito=true`에 `NitroWebViewConfiguration`을 보고하고 source를 로드하지 않습니다. 일반 세션에는 `false`를 쓰거나 prop을 생략하세요.
Android cookie는 프로세스 전체에서 공유합니다. 공유 cookie store를 지우면 같은 store를 쓰는 다른 WebView에도 영향을 줍니다.
Cookie URL 메서드에는 유효한 HTTP(S) URL이 필요합니다.

### 탐색 대기와 공개 콜백 {#navigation-timing-and-public-callbacks}

0.2.0과 0.2.1의 공개 탐색 콜백은 `boolean | Promise<boolean>`을 받으며, 컴포넌트 prop에서는 `callback(...)`으로 감싸야 합니다.
컴포넌트가 내부 decision resolver로 결과를 전달하므로 네이티브 앱을 다시 빌드해야 합니다.
콜백은 React props로 설정하세요. Hybrid ref에 직접 대입하면 bridge를 우회하므로 공개 타입에서 허용하지 않습니다.
Android의 명목상 대기 예산은 250 ms이며 시간 초과·거부·중단 시 허용하는 fallback을 유지합니다.
이 예산은 느린 콜백을 중단하지 않으며 최대 지연을 보장하지 않습니다. Subframe 가로채기는 opt-in이며 iframe이 많으면 대기 시간이 늘어날 수 있습니다.
iOS에는 라이브러리 timeout이 없으며 뷰가 활성인 동안 Promise가 끝날 때까지 기다립니다.
콜백의 throw나 거부는 두 플랫폼 모두 허용하는 fallback을 유지합니다.
Unmount, content process 종료, `stopLoading()`은 대기 중인 결정을 취소합니다. 늦은 결과로 이미 끝난 탐색을 재실행하거나 취소하지 않습니다.
Android 플랫폼 hook은 앱의 `loadUrl` 호출과 POST 요청을 다루지 않습니다.

### 헤더·이력·컴포넌트 ref {#headers-history-and-component-refs}

헤더 병합은 이름의 대소문자를 구분하지 않으며 source 헤더가 기본 헤더보다 우선합니다.
한 입력 map 안에 대소문자만 다른 중복 키가 있으면 오류입니다. Android POST는 비어 있지 않은 사용자 헤더를 계속 거부합니다.
`clearHistory()`는 iOS에서 성공하지만 이력을 지우지 않습니다. 새 이력이 필요하면 새 `key`로 마운트하세요.
명령형 메서드는 React `ref` 대신 `hybridRef`를 사용합니다.
`NitroWebViewType`과 추론된 hybrid ref는 읽기 전용 메서드와 Nitro 수명주기 API를 제공하며 뷰 props는 제공하지 않습니다.
Prop 읽기는 앱 상태로, 대입은 React props로 옮기세요. 메서드 호출과 표준 React ref는 그대로 사용할 수 있습니다.
`react-native-webview`에서 전환할 때는 변경이 필요합니다. 지원하지 않는 prop의 대응 기능이 이 릴리스에 추가되지는 않습니다.

### Blob 다운로드와 고급 bridge 유틸리티 {#blob-downloads-and-advanced-bridge-helpers}

Android는 WebView당 blob 하나를 읽으며 최대 8 MiB, timeout 30초를 적용합니다.
Blob 실패는 domain `NitroWebViewDownload`, code `-1`인 `onError`로 전달하며 페이지 로드 실패로 처리하지 않습니다.
탐색과 source 교체는 Android reader를 취소합니다. 뷰 해제는 두 플랫폼의 활성 다운로드를 취소하고 iOS 미완성 파일을 삭제합니다.
성공한 iOS 임시 파일과 UUID 디렉터리는 소비자가 이동하거나 삭제해야 합니다.
고급 `parseBlobEnvelope(raw, pending)` 호출자는 두 번째 인수를 명시해야 합니다.
대기 중인 네이티브 요청이 있으면 `{ requestId, url, fileName }`을, 없으면 `undefined`를 전달하세요.
검증된 성공 payload, `error`를 포함한 결과, 또는 일치하지 않는 메시지에 대해 `null`을 반환합니다.
`BlobDownloadRequest`와 `BlobDownloadResult`가 프로토콜을 정의합니다.
연결되지 않은 이전 envelope는 더 이상 다운로드를 생성하지 않습니다. Request ID는 네이티브에서 생성하고 소유합니다.
